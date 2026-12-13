create or replace function public.shop_checkouts_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  s public.shop_settings;
  m public.markets;
  cart_market uuid;
  cart_currency char(3);
  lv public.legal_document_versions;
  frozen text[] := array['state', 'paid_at', 'order_id', 'cart_id', 'updated_at'];
begin
  if tg_op = 'INSERT' then
    if new.state <> 'created' or new.paid_at is not null or new.order_id is not null then
      raise exception 'checkout_record_invalid';
    end if;
    select * into s from public.shop_settings;
    if s.store_paused then
      raise exception 'store_paused';
    end if;
    select * into m from public.markets where id = new.market_id;
    if not found or m.state not in ('pilot', 'open') then
      raise exception 'market_not_open';
    end if;
    if not exists (select 1 from public.currencies where code = new.currency and active) then
      raise exception 'currency_not_released';
    end if;
    if upper(coalesce(new.ship_to->>'country', '')) <> m.country_code then
      raise exception 'checkout_record_invalid';
    end if;
    if new.shipping_rate_id is not null and not exists (
         select 1 from public.market_shipping_rates r where r.id = new.shipping_rate_id and r.market_id = new.market_id) then
      raise exception 'checkout_record_invalid';
    end if;
    if new.cart_id is not null then
      select market_id, currency into cart_market, cart_currency from public.shop_carts where id = new.cart_id;
      if cart_market is distinct from new.market_id or cart_currency is distinct from new.currency then
        raise exception 'checkout_record_invalid';
      end if;
    end if;
    select * into lv from public.legal_document_versions where id = new.terms_version_id;
    if not found or lv.kind <> 'terms' or lv.locale <> new.locale then
      raise exception 'legal_version_invalid';
    end if;
    if new.terms_accepted_at > now() or new.terms_accepted_at < lv.published_at then
      raise exception 'checkout_record_invalid';
    end if;
    if not public.shop_checkouts_lines_valid(new.lines, new.subtotal_cents, s.max_quantity_per_item, s.max_cart_lines) then
      raise exception 'checkout_lines_invalid';
    end if;
    if new.expires_at <= now() or new.expires_at > now() + make_interval(mins => s.checkout_ttl_minutes) then
      raise exception 'checkout_record_invalid';
    end if;
    new.created_at := now();
    new.updated_at := new.created_at;
    return new;
  end if;

  if (to_jsonb(new) - frozen) is distinct from (to_jsonb(old) - frozen)
     or (new.cart_id is distinct from old.cart_id and not (new.cart_id is null and old.cart_id is not null))
     or (old.paid_at is not null and new.paid_at is distinct from old.paid_at)
     or (old.order_id is not null and new.order_id is distinct from old.order_id) then
    raise exception 'checkout_immutable';
  end if;
  if new.state <> old.state then
    if not ((old.state || '>' || new.state) = any (array[
         'created>awaiting_payment', 'created>expired', 'created>failed', 'awaiting_payment>processing',
         'awaiting_payment>paid', 'awaiting_payment>review', 'awaiting_payment>expired', 'awaiting_payment>failed',
         'processing>paid', 'processing>review', 'processing>expired', 'processing>failed', 'expired>paid',
         'expired>review', 'paid>review', 'review>paid'])) then
      raise exception 'checkout_state_transition_invalid';
    end if;
    if new.state = 'awaiting_payment' and not exists (
         select 1 from public.payment_sessions ps
          where ps.checkout_id = new.id and ps.kind = 'checkout' and ps.state in ('created', 'open', 'processing')
            and ps.amount_cents = new.total_cents and ps.currency = new.currency) then
      raise exception 'checkout_session_missing';
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;

create or replace function public.shop_checkout_begin(
  p_token_hash bytea,
  p_revision int,
  p_idem text,
  p_ship_to jsonb,
  p_customer jsonb,
  p_terms_version uuid,
  p_terms_accepted boolean,
  p_ip_hash bytea default null
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  cart public.shop_carts;
  m public.markets;
  s public.shop_settings;
  lv public.legal_document_versions;
  prior public.shop_checkouts;
  o public.shop_checkouts;
  os public.payment_sessions;
  q jsonb;
  v_gate text;
  v_cur text;
  v_cart_lines jsonb;
  v_lines jsonb;
  v_methods text[];
  v_locales text[];
  v_ship jsonb;
  v_region text;
  v_email text;
  v_name text;
  v_phone text;
  v_req bytea;
  v_subtotal bigint;
  v_shipping bigint;
  v_id uuid;
  v_reuse uuid;
  v_ext text;
  v_stale jsonb := '[]'::jsonb;
  v_expires timestamptz;
begin
  if p_idem is null or char_length(p_idem) not between 1 and 200 or p_revision is null then
    raise exception 'checkout_record_invalid';
  end if;
  if p_terms_accepted is distinct from true or p_terms_version is null then
    raise exception 'terms_not_accepted';
  end if;
  if p_ip_hash is not null and octet_length(p_ip_hash) <> 32 then
    raise exception 'checkout_record_invalid';
  end if;

  cart := public.shop_cart_load(p_token_hash);
  if cart.revision <> p_revision then
    raise exception 'cart_changed';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('shop_idem:' || p_idem, 0));
  v_gate := public.shop_catalog_gate(cart.market_id);
  if v_gate = 'unavailable' then
    raise exception 'store_paused';
  elsif v_gate is not null then
    raise exception 'market_not_open';
  end if;
  select * into m from public.markets where id = cart.market_id;
  select * into s from public.shop_settings;
  v_cur := cart.currency::text;
  if not exists (select 1 from public.currencies where code = v_cur and active) then
    raise exception 'currency_not_released';
  end if;

  if p_ship_to is null or jsonb_typeof(p_ship_to) <> 'object'
     or coalesce(jsonb_typeof(p_ship_to->'name'), '') <> 'string'
     or coalesce(jsonb_typeof(p_ship_to->'line1'), '') <> 'string'
     or coalesce(jsonb_typeof(p_ship_to->'city'), '') <> 'string'
     or coalesce(jsonb_typeof(p_ship_to->'postalCode'), '') <> 'string'
     or coalesce(jsonb_typeof(p_ship_to->'country'), '') <> 'string'
     or coalesce(jsonb_typeof(p_ship_to->'line2'), 'string') not in ('string', 'null')
     or coalesce(jsonb_typeof(p_ship_to->'region'), 'string') not in ('string', 'null')
     or char_length(btrim(p_ship_to->>'name')) not between 1 and 120
     or char_length(btrim(p_ship_to->>'line1')) not between 1 and 120
     or char_length(btrim(p_ship_to->>'city')) not between 1 and 80
     or char_length(btrim(p_ship_to->>'postalCode')) not between 1 and 20
     or char_length(coalesce(btrim(p_ship_to->>'line2'), '')) > 120
     or char_length(coalesce(btrim(p_ship_to->>'region'), '')) > 80
     or concat(p_ship_to->>'name', p_ship_to->>'line1', p_ship_to->>'line2', p_ship_to->>'city',
               p_ship_to->>'region', p_ship_to->>'postalCode', p_ship_to->>'country') ~ '[[:cntrl:]]' then
    raise exception 'checkout_ship_to_invalid';
  end if;
  v_region := nullif(btrim(coalesce(p_ship_to->>'region', '')), '');
  if upper(btrim(p_ship_to->>'country')) <> cart.country_code
     or lower(coalesce(v_region, '')) <> lower(coalesce(cart.region, '')) then
    raise exception 'destination_not_served';
  end if;
  v_ship := jsonb_strip_nulls(jsonb_build_object(
    'name', btrim(p_ship_to->>'name'),
    'line1', btrim(p_ship_to->>'line1'),
    'line2', nullif(btrim(coalesce(p_ship_to->>'line2', '')), ''),
    'city', btrim(p_ship_to->>'city'),
    'region', v_region,
    'postalCode', btrim(p_ship_to->>'postalCode'),
    'country', cart.country_code
  ));

  if p_customer is null or jsonb_typeof(p_customer) <> 'object'
     or coalesce(jsonb_typeof(p_customer->'email'), '') <> 'string'
     or coalesce(jsonb_typeof(p_customer->'name'), '') <> 'string'
     or coalesce(jsonb_typeof(p_customer->'phone'), 'string') not in ('string', 'null')
     or concat(p_customer->>'email', p_customer->>'name', p_customer->>'phone') ~ '[[:cntrl:]]' then
    raise exception 'checkout_customer_invalid';
  end if;
  v_email := lower(btrim(p_customer->>'email'));
  v_name := btrim(p_customer->>'name');
  v_phone := nullif(btrim(coalesce(p_customer->>'phone', '')), '');
  if char_length(v_email) > 254 or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+$'
     or char_length(v_name) not between 1 and 120
     or (v_phone is not null and char_length(v_phone) not between 3 and 40) then
    raise exception 'checkout_customer_invalid';
  end if;
  v_req := sha256(convert_to(jsonb_build_object(
    'ship', v_ship,
    'customer', jsonb_build_object('email', v_email, 'name', v_name, 'phone', v_phone),
    'terms', p_terms_version
  )::text, 'UTF8'));

  select * into prior from public.shop_checkouts where idempotency_key = p_idem;
  if found then
    if prior.cart_id is distinct from cart.id or prior.request_hash is distinct from v_req then
      raise exception 'checkout_idempotency_conflict';
    end if;
    if prior.state in ('created', 'awaiting_payment') and prior.expires_at <= now() then
      raise exception 'checkout_expired';
    end if;
    return public.shop_checkout_view(prior.id) || jsonb_build_object('replayed', true);
  end if;

  select * into lv from public.legal_document_versions where id = p_terms_version and kind = 'terms';
  v_locales := case when cardinality(m.locales) > 0 then m.locales
                    when m.default_locale is not null then array[m.default_locale]
                    else '{}'::text[] end;
  if not found
     or (cardinality(v_locales) > 0 and not (lv.locale = any (v_locales)))
     or exists (select 1 from public.legal_document_versions n
                 where n.kind = 'terms' and n.locale = lv.locale and n.published_at > lv.published_at) then
    raise exception 'legal_version_invalid';
  end if;

  select jsonb_agg(jsonb_build_object('variantId', i.variant_id, 'quantity', i.quantity) order by i.created_at, i.variant_id)
    into v_cart_lines
    from public.shop_cart_items i where i.cart_id = cart.id;
  if v_cart_lines is null then
    raise exception 'cart_empty';
  end if;

  perform 1 from public.market_variant_prices mp
   where mp.market_id = cart.market_id and mp.state = 'active' and mp.currency = v_cur
     and mp.variant_id in (select i.variant_id from public.shop_cart_items i where i.cart_id = cart.id)
     for share;
  q := public.shop_quote_calc(cart.market_id, cart.country_code, cart.region, v_cart_lines, v_cur);
  if q->>'status' <> 'ok' or q->>'currency' is distinct from v_cur then
    raise exception 'checkout_blocked';
  end if;
  select coalesce(array_agg(x.v order by x.ord), '{}'::text[]) into v_methods
    from jsonb_array_elements_text(q->'paymentMethods') with ordinality as x(v, ord);
  if cardinality(v_methods) = 0 then
    raise exception 'checkout_blocked';
  end if;

  select jsonb_agg(jsonb_build_object(
           'variantId', pv.id,
           'sku', pv.sku,
           'name', p.name,
           'unitCents', t.l->'unitPriceCents',
           'quantity', t.l->'quantity',
           'lineCents', t.l->'lineTotalCents',
           'priceRowId', mp.id,
           'priceRevision', mp.version
         ) order by t.ord)
    into v_lines
    from jsonb_array_elements(q->'lines') with ordinality as t(l, ord)
    join public.product_variants pv on pv.id = (t.l->>'variantId')::uuid
    join public.products p on p.id = pv.product_id
    join public.market_variant_prices mp
      on mp.market_id = cart.market_id and mp.variant_id = pv.id and mp.state = 'active' and mp.currency = v_cur
     and mp.price_cents = (t.l->>'unitPriceCents')::bigint;
  if v_lines is null or jsonb_array_length(v_lines) <> jsonb_array_length(q->'lines') then
    raise exception 'checkout_blocked';
  end if;
  v_subtotal := (q->>'subtotalCents')::bigint;
  v_shipping := case when q->>'shippingStatus' = 'charged' then (q->>'shippingCents')::bigint else 0 end;

  for o in
    select * from public.shop_checkouts
     where cart_id = cart.id and state in ('created', 'awaiting_payment')
     order by created_at, id for update
  loop
    select * into os from public.payment_sessions
     where checkout_id = o.id and kind = 'checkout' and state in ('created', 'open', 'processing')
     order by created_at desc, id desc limit 1;
    if found and os.state = 'processing' then
      raise exception 'checkout_in_progress';
    end if;
    if v_reuse is null and found and o.expires_at > now() and o.request_hash = v_req and o.lines = v_lines
       and o.total_cents = v_subtotal + v_shipping and o.currency::text = v_cur then
      v_reuse := o.id;
    else
      v_ext := public.shop_checkout_expire_one(o.id);
      if v_ext is not null then
        v_stale := v_stale || to_jsonb(v_ext);
      end if;
    end if;
  end loop;
  if v_reuse is not null then
    return public.shop_checkout_view(v_reuse) || jsonb_build_object('replayed', true, 'staleExternalIds', v_stale);
  end if;

  if s.weekly_order_cap_active then
    perform pg_advisory_xact_lock(hashtextextended('shop_cap:global', 0));
    if public.shop_cap_reached() then
      return jsonb_build_object('status', 'cap_reached');
    end if;
  end if;

  v_expires := now() + make_interval(mins => s.checkout_ttl_minutes);
  insert into public.shop_checkouts
    (cart_id, market_id, currency, lines, subtotal_cents, shipping_cents, tax_cents, tax_included, total_cents,
     ship_to, customer_email, customer_name, customer_phone, locale, terms_version_id, terms_accepted_at,
     request_hash, idempotency_key, expires_at, client_ip_hash)
  values (cart.id, m.id, v_cur, v_lines, v_subtotal, v_shipping, 0, false, v_subtotal + v_shipping,
          v_ship, v_email, v_name, v_phone, lv.locale, lv.id, now(), v_req, p_idem, v_expires, p_ip_hash)
  returning id into v_id;

  insert into public.payment_sessions
    (provider, kind, checkout_id, amount_cents, currency, allowed_methods, expires_at, idempotency_key)
  values ('stripe', 'checkout', v_id, v_subtotal + v_shipping, v_cur, v_methods, v_expires, 'checkout:' || v_id::text);

  return public.shop_checkout_view(v_id) || jsonb_build_object('replayed', false, 'staleExternalIds', v_stale);
end $$;
