create function public.shop_checkout_order_payload(c public.shop_checkouts) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_items jsonb;
  v_charges jsonb := '[]'::jsonb;
begin
  select jsonb_agg(jsonb_build_object(
           'variantId', t.e ->> 'variantId',
           'quantity', t.e -> 'quantity',
           'unitPriceCents', t.e -> 'unitCents',
           'sku', t.e ->> 'sku',
           'name', t.e ->> 'name') order by t.ord)
    into v_items
    from jsonb_array_elements(c.lines) with ordinality as t(e, ord);
  if c.shipping_cents > 0 then
    v_charges := v_charges || jsonb_build_array(
      jsonb_build_object('kind', 'shipping', 'amountCents', c.shipping_cents, 'label', 'Frete'));
  end if;
  if c.tax_cents > 0 and not c.tax_included then
    v_charges := v_charges || jsonb_build_array(
      jsonb_build_object('kind', 'tax', 'amountCents', c.tax_cents, 'label', 'Imposto'));
  end if;
  return jsonb_build_object('items', v_items, 'charges', v_charges);
end $$;
revoke all on function public.shop_checkout_order_payload(public.shop_checkouts) from public, anon, authenticated, service_role;

create or replace function public.orders_shipping_snapshot() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c public.shop_checkouts;
begin
  new.shipment_method := null;
  new.shipment_price_cents := null;
  new.shipment_eta_min_days := null;
  new.shipment_eta_max_days := null;
  new.shipment_options := null;
  new.shipment_quotes_valid_until := null;
  new.shipment_blocked_reason := null;
  new.shipment_blocked_at := null;
  new.shipment_override_method := null;
  new.shipment_override_reason := null;
  new.shipment_override_by := null;
  new.shipment_override_at := null;
  new.shipment_live_quote_id := null;
  if new.channel = 'site' and new.idempotency_key ~ '^checkout:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    select * into c from public.shop_checkouts where id = substr(new.idempotency_key, 10)::uuid;
    if found and c.shipment_method is not null and c.currency = new.currency
       and c.state in ('created', 'awaiting_payment', 'processing', 'paid', 'review', 'expired')
       and (c.order_id is null or c.order_id = new.id) then
      new.shipment_method := c.shipment_method;
      new.shipment_price_cents := c.shipping_cents;
      new.shipment_eta_min_days := c.shipping_eta_min;
      new.shipment_eta_max_days := c.shipping_eta_max;
      new.shipment_options := c.shipping_options;
      new.shipment_quotes_valid_until := c.shipping_quotes_valid_until;
      new.shipment_live_quote_id := c.shipping_live_quote_id;
    end if;
  end if;
  return new;
end $$;

create or replace function public.shop_checkout_view(p_checkout uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c public.shop_checkouts;
  s public.payment_sessions;
begin
  select * into c from public.shop_checkouts where id = p_checkout;
  select * into s from public.payment_sessions
   where checkout_id = c.id and kind = 'checkout'
   order by created_at desc, id desc limit 1;
  return jsonb_build_object(
    'status', 'ok',
    'checkoutId', c.id,
    'sessionId', s.id,
    'sessionState', s.state,
    'sessionExternalId', s.external_id,
    'sessionIdempotencyKey', s.idempotency_key,
    'state', c.state,
    'orderState', (select o.status from public.orders o where o.checkout_id = c.id),
    'currency', c.currency::text,
    'subtotalCents', c.subtotal_cents,
    'shippingCents', c.shipping_cents,
    'shipmentMethod', c.shipment_method,
    'shippingEtaMin', c.shipping_eta_min,
    'shippingEtaMax', c.shipping_eta_max,
    'shippingOptions', (select jsonb_agg(jsonb_build_object(
                          'method', o->'method', 'shippingCents', o->'shippingCents', 'etaMin', o->'etaMin', 'etaMax', o->'etaMax'))
                          from jsonb_array_elements(c.shipping_options) o),
    'taxCents', c.tax_cents,
    'taxIncluded', c.tax_included,
    'totalCents', c.total_cents,
    'expiresAt', c.expires_at,
    'customerEmail', c.customer_email,
    'locale', c.locale,
    'allowedMethods', to_jsonb(s.allowed_methods),
    'staleExternalIds', '[]'::jsonb,
    'lines', (select coalesce(jsonb_agg(jsonb_build_object(
                'name', t.e->>'name',
                'unitCents', (t.e->>'unitCents')::bigint,
                'quantity', (t.e->>'quantity')::int
              ) order by t.ord), '[]'::jsonb)
                from jsonb_array_elements(c.lines) with ordinality as t(e, ord))
  );
end $$;

create or replace function public.shop_checkout_begin(
  p_token_hash bytea,
  p_revision int,
  p_idem text,
  p_ship_to jsonb,
  p_customer jsonb,
  p_terms_version uuid,
  p_terms_accepted boolean,
  p_ip_hash bytea default null,
  p_shipment_method text default null,
  p_expected_shipping_cents bigint default null
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_awaiting_limit constant int := 5;
  c_max_lifetime_minutes constant int := 1435;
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
  v_first text;
  v_last text;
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
  v_choice boolean := false;
  v_method text := nullif(btrim(coalesce(p_shipment_method, '')), '');
  v_sel text;
  v_selopt jsonb;
  v_qids bigint[];
  v_live boolean := false;
  v_hash text;
  v_postal_hash text;
  v_snap public.shop_shipping_quotes;
  v_options jsonb;
  v_account uuid;
  v_awaiting int;
  v_ck public.shop_checkouts;
  v_payload jsonb;
  v_order uuid;
  v_total bigint;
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
  if v_method is not null and (char_length(v_method) > 200 or v_method ~ '[[:cntrl:]]') then
    raise exception 'shipping_method_invalid';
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
  select * into s from public.shop_settings for share;
  v_cur := cart.currency::text;
  if not exists (select 1 from public.currencies where code = v_cur and active) then
    raise exception 'currency_not_released';
  end if;

  v_choice := coalesce(m.shipping_method_choice, false) and coalesce(m.shipping_mode, 'quoted') = 'quoted';
  v_live := v_choice and coalesce(m.shipping_live_quote, false);
  if v_live then
    if v_method is null then
      raise exception 'shipping_method_invalid';
    end if;
    if p_expected_shipping_cents is null then
      raise exception 'shipping_price_changed';
    end if;
  end if;

  if p_ship_to is null or jsonb_typeof(p_ship_to) <> 'object'
     or coalesce(jsonb_typeof(p_ship_to->'firstName'), '') <> 'string'
     or coalesce(jsonb_typeof(p_ship_to->'lastName'), '') <> 'string'
     or coalesce(jsonb_typeof(p_ship_to->'line1'), '') <> 'string'
     or coalesce(jsonb_typeof(p_ship_to->'city'), '') <> 'string'
     or coalesce(jsonb_typeof(p_ship_to->'postalCode'), '') <> 'string'
     or coalesce(jsonb_typeof(p_ship_to->'country'), '') <> 'string'
     or coalesce(jsonb_typeof(p_ship_to->'line2'), 'string') not in ('string', 'null')
     or coalesce(jsonb_typeof(p_ship_to->'region'), 'string') not in ('string', 'null')
     or char_length(btrim(p_ship_to->>'firstName')) not between 1 and 25
     or char_length(btrim(p_ship_to->>'lastName')) not between 1 and 25
     or char_length(btrim(p_ship_to->>'line1')) not between 1 and 35
     or char_length(btrim(p_ship_to->>'city')) not between 1 and 30
     or char_length(btrim(p_ship_to->>'postalCode')) not between 1 and 15
     or char_length(coalesce(btrim(p_ship_to->>'line2'), '')) > 35
     or char_length(coalesce(btrim(p_ship_to->>'region'), '')) > 35
     or concat(p_ship_to->>'firstName', p_ship_to->>'lastName', p_ship_to->>'line1', p_ship_to->>'line2', p_ship_to->>'city',
               p_ship_to->>'region', p_ship_to->>'postalCode', p_ship_to->>'country') ~ '[[:cntrl:]]' then
    raise exception 'checkout_ship_to_invalid';
  end if;
  v_region := nullif(btrim(coalesce(p_ship_to->>'region', '')), '');
  if upper(btrim(p_ship_to->>'country')) in ('AU', 'CA', 'US') and v_region is null then
    raise exception 'checkout_ship_to_invalid';
  end if;
  if upper(btrim(p_ship_to->>'country')) <> cart.country_code
     or (cart.region is not null and lower(coalesce(v_region, '')) <> lower(cart.region)) then
    raise exception 'destination_not_served';
  end if;
  v_first := btrim(p_ship_to->>'firstName');
  v_last := btrim(p_ship_to->>'lastName');
  v_ship := jsonb_strip_nulls(jsonb_build_object(
    'name', v_first || ' ' || v_last,
    'firstName', v_first,
    'lastName', v_last,
    'line1', btrim(p_ship_to->>'line1'),
    'line2', nullif(btrim(coalesce(p_ship_to->>'line2', '')), ''),
    'city', btrim(p_ship_to->>'city'),
    'region', v_region,
    'postalCode', btrim(p_ship_to->>'postalCode'),
    'country', cart.country_code
  ));

  if p_customer is null or jsonb_typeof(p_customer) <> 'object'
     or coalesce(jsonb_typeof(p_customer->'email'), '') <> 'string'
     or coalesce(jsonb_typeof(p_customer->'phone'), 'string') not in ('string', 'null')
     or concat(p_customer->>'email', p_customer->>'phone') ~ '[[:cntrl:]]' then
    raise exception 'checkout_customer_invalid';
  end if;
  v_email := lower(btrim(p_customer->>'email'));
  v_name := v_first || ' ' || v_last;
  v_phone := nullif(btrim(coalesce(p_customer->>'phone', '')), '');
  if char_length(v_email) > 254 or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+$'
     or (v_phone is not null and char_length(v_phone) not between 3 and 25) then
    raise exception 'checkout_customer_invalid';
  end if;
  v_req := sha256(convert_to((jsonb_build_object(
    'ship', v_ship,
    'customer', jsonb_build_object('email', v_email, 'name', v_name, 'phone', v_phone),
    'terms', p_terms_version
  ) || case when v_choice then jsonb_build_object('shipment', v_method) else '{}'::jsonb end
    || case when v_live then jsonb_build_object('expected', p_expected_shipping_cents) else '{}'::jsonb end)::text, 'UTF8'));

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
  if v_live then
    q := public.shop_live_lines_calc(cart.market_id, cart.country_code, cart.region, v_cart_lines, v_cur);
  else
    q := public.shop_quote_calc(cart.market_id, cart.country_code, cart.region, v_cart_lines, v_cur, v_method);
  end if;
  if q->>'status' <> 'ok' or q->>'currency' is distinct from v_cur then
    raise exception 'checkout_blocked';
  end if;
  if v_live then
    v_hash := public.shop_live_cart_hash(cart.id);
    v_postal_hash := public.shop_live_postal_hash(cart.id, v_ship->>'postalCode');
    select * into v_snap
      from public.shop_shipping_quotes sq
     where sq.cart_id = cart.id and sq.cart_hash = v_hash and sq.country_code = cart.country_code and sq.currency = v_cur
       and sq.postal_hash is not distinct from v_postal_hash and sq.expires_at > now()
       and sq.method = v_method
     order by sq.created_at desc, sq.id desc
     limit 1;
    if not found then
      if exists (
        select 1 from public.shop_shipping_quotes sq
         where sq.cart_id = cart.id and sq.cart_hash = v_hash and sq.country_code = cart.country_code and sq.currency = v_cur
           and sq.postal_hash is not distinct from v_postal_hash and sq.expires_at > now()) then
        raise exception 'shipping_method_unavailable';
      end if;
      raise exception 'shipping_quote_stale';
    end if;
    select jsonb_agg(jsonb_build_object('method', sq.method, 'name', sq.method_name, 'shippingCents', sq.shipping_cents,
                                        'etaMin', sq.eta_min, 'etaMax', sq.eta_max)
                     order by sq.rank)
      into v_options
      from public.shop_shipping_quotes sq where sq.batch_id = v_snap.batch_id;
    v_sel := v_snap.method;
    v_selopt := jsonb_build_object('method', v_snap.method, 'shippingCents', v_snap.shipping_cents, 'etaMin', v_snap.eta_min,
                                   'etaMax', v_snap.eta_max,
                                   'validUntil', to_char(v_snap.expires_at at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'));
  elsif v_choice then
    if v_method is not null and coalesce((q->>'shippingMethodChanged')::boolean, false) then
      raise exception 'shipping_method_unavailable';
    end if;
    v_sel := q->>'shippingSelected';
    select opt into v_selopt from jsonb_array_elements(q->'shippingOptions') opt where opt->>'method' = v_sel limit 1;
    if v_sel is null or v_selopt is null
       or (v_selopt->>'shippingCents')::bigint is distinct from (q->>'shippingCents')::bigint then
      raise exception 'checkout_blocked';
    end if;
    select coalesce(array_agg(x::bigint order by x::bigint), '{}'::bigint[]) into v_qids
      from jsonb_array_elements_text(v_selopt->'quoteIds') x;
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
  if v_live then
    v_shipping := v_snap.shipping_cents;
    if v_subtotal + v_shipping > 2147483647
       or not public.shop_live_option_ok(cart.market_id, v_cur, q->'lines', v_snap.line_items, v_shipping) then
      raise exception 'checkout_blocked';
    end if;
  else
    v_shipping := case when q->>'shippingStatus' = 'charged' then (q->>'shippingCents')::bigint else 0 end;
  end if;

  if p_expected_shipping_cents is not null and p_expected_shipping_cents is distinct from v_shipping then
    raise exception 'shipping_price_changed';
  end if;

  begin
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
    if v_reuse is null and found and o.expires_at > now() + interval '31 minutes' and o.request_hash = v_req and o.lines = v_lines
       and o.total_cents = v_subtotal + v_shipping and o.currency::text = v_cur
       and o.shipment_method is not distinct from v_sel then
      v_reuse := o.id;
    else
      v_ext := public.shop_checkout_expire_one(o.id);
      if v_ext is not null then
        v_stale := v_stale || to_jsonb(v_ext);
      end if;
      update public.orders
         set status = 'expired', cancelled_at = now(), cancel_reason = 'payment_expired'
       where checkout_id = o.id and status = 'awaiting_payment'
      returning id into v_order;
      if v_order is not null then
        perform public.order_log(v_order, 'expired', 'awaiting_payment', 'expired', 'payment_expired');
      end if;
    end if;
  end loop;
  if v_reuse is not null then
    return public.shop_checkout_view(v_reuse) || jsonb_build_object('replayed', true, 'staleExternalIds', v_stale);
  end if;

  if s.order_before_payment_enabled then
    v_account := case when current_setting('app.checkout_account', true)
                           ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                      then current_setting('app.checkout_account', true)::uuid end;
    if v_account is null then
      raise exception 'account_required';
    end if;
    perform pg_advisory_xact_lock(hashtextextended('shop_awaiting:' || v_account::text, 0));
    select count(*) into v_awaiting
      from public.orders x
      join public.shop_checkouts k on k.id = x.checkout_id
     where k.account_id = v_account and x.status = 'awaiting_payment' and k.expires_at > now();
    if v_awaiting >= c_awaiting_limit then
      raise exception 'awaiting_limit';
    end if;
  end if;

  if s.weekly_order_cap_active then
    perform pg_advisory_xact_lock(hashtextextended('shop_cap:global', 0));
    if public.shop_cap_reached() then
      raise exception using errcode = 'CR001', message = 'cap_reached';
    end if;
  end if;
  exception when sqlstate 'CR001' then
    return jsonb_build_object('status', 'cap_reached');
  end;

  v_expires := now() + make_interval(mins => case when s.order_before_payment_enabled
                                                   then least(s.checkout_ttl_minutes, c_max_lifetime_minutes)
                                                   else s.checkout_ttl_minutes end);
  insert into public.shop_checkouts
    (cart_id, market_id, currency, lines, subtotal_cents, shipping_cents, tax_cents, tax_included, total_cents,
     ship_to, customer_email, customer_name, customer_phone, locale, terms_version_id, terms_accepted_at,
     request_hash, idempotency_key, expires_at, client_ip_hash, shipment_method, shipping_eta_min, shipping_eta_max,
     shipping_options, shipping_quote_ids, shipping_quotes_valid_until, shipping_live_quote_id)
  values (cart.id, m.id, v_cur, v_lines, v_subtotal, v_shipping, 0, false, v_subtotal + v_shipping,
          v_ship, v_email, v_name, v_phone, lv.locale, lv.id, now(), v_req, p_idem, v_expires, p_ip_hash,
          v_sel, (v_selopt->>'etaMin')::int, (v_selopt->>'etaMax')::int,
          case when v_live then v_options when v_choice then q->'shippingOptions' end,
          case when v_choice and not v_live then v_qids end,
          (v_selopt->>'validUntil')::timestamptz, v_snap.id)
  returning id into v_id;

  insert into public.payment_sessions
    (provider, kind, checkout_id, amount_cents, currency, allowed_methods, expires_at, idempotency_key)
  values ('stripe', 'checkout', v_id, v_subtotal + v_shipping, v_cur, v_methods, v_expires, 'checkout:' || v_id::text);

  if s.order_before_payment_enabled then
    select * into v_ck from public.shop_checkouts where id = v_id;
    v_payload := public.shop_checkout_order_payload(v_ck);
    v_order := public.shop_order_create(
      null, v_ck.currency, current_date,
      v_ck.ship_to || jsonb_build_object('recipient', v_ck.ship_to ->> 'name'),
      v_payload -> 'items', v_payload -> 'charges', 'checkout:' || v_id::text, null, true);
    select t.agreed_cents into v_total from public.order_totals t where t.order_id = v_order;
    if v_total is distinct from v_ck.total_cents then
      raise exception 'checkout_blocked';
    end if;
  end if;

  return public.shop_checkout_view(v_id) || jsonb_build_object('replayed', false, 'staleExternalIds', v_stale);
end $$;
