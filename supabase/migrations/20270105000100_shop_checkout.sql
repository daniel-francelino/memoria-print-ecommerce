-- L31 (Phase 3, T3.5): checkout begin, attach and expiry. Existing migrations are untouched. Nothing here is executed against a database yet.
--   * Only service_role may call shop_checkout_begin / shop_checkout_attach / shop_checkouts_expire_due. The server function passes the SHA-256 of the
--     cookie token and the cart revision it read; the browser never sends an amount, a price, a line or a currency. Lines, prices, shipping, tax and
--     methods are recomputed here from the database (shop_quote_calc), with the active price rows locked FOR SHARE so the snapshot uses the quoted rows.
--   * Begin refuses: cart changed since the revision read (cart_changed), store paused, market not pilot/open or with an active tax rule, destination
--     other than the cart country and region, empty cart, any quote blocker (public code checkout_blocked only, DI-30), no payment method, terms not
--     accepted or not the current terms version of the locale (market locales, else default_locale), control characters in the address or customer.
--   * One payable checkout per cart (cart lock): an open unexpired checkout with the same input hash, lines and total is reused (replay); any other open
--     one is expired with its session before the new one exists, and its gateway session ids come back in staleExternalIds so the caller can expire
--     them at the gateway (best effort). A session in processing blocks everything (checkout_in_progress).
--   * Weekly cap (DI-12, inactive by default): counts processing/paid/review checkouts and open unexpired ones of the last 7 days in the market against
--     markets.weekly_order_cap (or shop_settings.weekly_order_cap_default); at the cap the answer is { status: cap_reached } (no error).
--   * Idempotent by p_idem (advisory lock + unique key) and by request_hash: a replay returns the stored checkout, never a recomputed one; a replay with
--     other input or for another cart is checkout_idempotency_conflict; a replay of an open checkout after expiry is checkout_expired.
--   * Tax is not modeled (an active tax rule blocks the market), so tax_cents = 0 and tax_included = false. Shipping is charged only when the quote says
--     charged; flat_zone shipping is inside the price (DI-22).
--   * Attach stores the gateway session id and moves checkout created -> awaiting_payment. p_failed = true (definitive rejection) fails the created
--     session and the checkout in the same transaction.
--   * shop_checkouts_expire_due (hourly through the shop.purge job) expires due open checkouts and their created/open sessions; sessions in processing stay.
-- Answer shape: { status: ok, replayed, checkoutId, sessionId, sessionState, sessionExternalId, sessionIdempotencyKey, state, currency, subtotalCents,
--   shippingCents, taxCents, taxIncluded, totalCents, expiresAt, customerEmail, locale, allowedMethods, lines: [{ name, unitCents, quantity }],
--   staleExternalIds } or { status: cap_reached }.
-- New error codes: terms_not_accepted, checkout_ship_to_invalid, checkout_customer_invalid, checkout_blocked, checkout_expired,
--   checkout_idempotency_conflict, checkout_not_found, cart_changed, checkout_in_progress, checkout_sweep_invalid. Reused: cart_not_found, cart_empty,
--   store_paused, market_not_open, destination_not_served, legal_version_invalid, checkout_session_missing, gateway_record_invalid.

create function public.shop_checkout_view(p_checkout uuid) returns jsonb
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
    'currency', c.currency::text,
    'subtotalCents', c.subtotal_cents,
    'shippingCents', c.shipping_cents,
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

create function public.shop_checkout_expire_one(p_checkout uuid) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  s public.payment_sessions;
  v_ext text;
begin
  select * into s from public.payment_sessions
   where checkout_id = p_checkout and kind = 'checkout' and state in ('created', 'open', 'processing')
   order by created_at desc, id desc limit 1 for update;
  if found and s.state = 'processing' then
    raise exception 'checkout_in_progress';
  end if;
  if found then
    update public.payment_sessions set state = 'expired' where id = s.id;
    v_ext := case when s.state = 'open' then s.external_id end;
  end if;
  update public.shop_checkouts set state = 'expired' where id = p_checkout and state in ('created', 'awaiting_payment');
  return v_ext;
end $$;

create function public.shop_checkout_begin(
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
  c_week constant interval := interval '7 days';
  cart public.shop_carts;
  m public.markets;
  s public.shop_settings;
  lv public.legal_document_versions;
  prior public.shop_checkouts;
  o public.shop_checkouts;
  os public.payment_sessions;
  q jsonb;
  v_gate text;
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
  v_cap int;
  v_open int;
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
   where mp.market_id = cart.market_id and mp.state = 'active'
     and mp.variant_id in (select i.variant_id from public.shop_cart_items i where i.cart_id = cart.id)
     for share;
  q := public.shop_quote_calc(cart.market_id, cart.country_code, cart.region, v_cart_lines);
  if q->>'status' <> 'ok' or q->>'currency' is distinct from m.currency::text then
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
      on mp.market_id = cart.market_id and mp.variant_id = pv.id and mp.state = 'active'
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
       and o.total_cents = v_subtotal + v_shipping then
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
    perform pg_advisory_xact_lock(hashtextextended('shop_cap:' || cart.market_id::text, 0));
    v_cap := coalesce(m.weekly_order_cap, s.weekly_order_cap_default);
    select count(*) into v_open from public.shop_checkouts k
     where k.market_id = cart.market_id and k.created_at >= now() - c_week
       and (k.state in ('processing', 'paid', 'review')
            or (k.state in ('created', 'awaiting_payment') and k.expires_at > now()));
    if v_open >= v_cap then
      return jsonb_build_object('status', 'cap_reached');
    end if;
  end if;

  v_expires := now() + make_interval(mins => s.checkout_ttl_minutes);
  insert into public.shop_checkouts
    (cart_id, market_id, currency, lines, subtotal_cents, shipping_cents, tax_cents, tax_included, total_cents,
     ship_to, customer_email, customer_name, customer_phone, locale, terms_version_id, terms_accepted_at,
     request_hash, idempotency_key, expires_at, client_ip_hash)
  values (cart.id, m.id, m.currency, v_lines, v_subtotal, v_shipping, 0, false, v_subtotal + v_shipping,
          v_ship, v_email, v_name, v_phone, lv.locale, lv.id, now(), v_req, p_idem, v_expires, p_ip_hash)
  returning id into v_id;

  insert into public.payment_sessions
    (provider, kind, checkout_id, amount_cents, currency, allowed_methods, expires_at, idempotency_key)
  values ('stripe', 'checkout', v_id, v_subtotal + v_shipping, m.currency, v_methods, v_expires, 'checkout:' || v_id::text);

  return public.shop_checkout_view(v_id) || jsonb_build_object('replayed', false, 'staleExternalIds', v_stale);
end $$;

create function public.shop_checkout_attach(
  p_checkout uuid,
  p_external_id text default null,
  p_failed boolean default false
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c public.shop_checkouts;
  s public.payment_sessions;
  v_has boolean;
  v_ext text := btrim(coalesce(p_external_id, ''));
begin
  select * into c from public.shop_checkouts where id = p_checkout for update;
  if not found then
    raise exception 'checkout_not_found';
  end if;
  select * into s from public.payment_sessions
   where checkout_id = c.id and kind = 'checkout' and state in ('created', 'open', 'processing')
   order by created_at desc, id desc limit 1 for update;
  v_has := found;

  if coalesce(p_failed, false) then
    if v_has and s.state = 'created' and s.external_id is null then
      update public.payment_sessions set state = 'failed' where id = s.id;
      if c.state = 'created' then
        update public.shop_checkouts set state = 'failed' where id = c.id;
      end if;
    end if;
    return public.shop_checkout_view(c.id);
  end if;

  if c.state not in ('created', 'awaiting_payment') then
    return public.shop_checkout_view(c.id);
  end if;
  if not v_has then
    raise exception 'checkout_session_missing';
  end if;
  if char_length(v_ext) not between 1 and 200 or (s.external_id is not null and s.external_id <> v_ext) then
    raise exception 'gateway_record_invalid';
  end if;
  if c.expires_at <= now() then
    raise exception 'checkout_expired';
  end if;

  if s.external_id is null then
    update public.payment_sessions
       set external_id = v_ext, state = case when state = 'created' then 'open' else state end
     where id = s.id;
  end if;
  if c.state = 'created' then
    update public.shop_checkouts set state = 'awaiting_payment' where id = c.id;
  end if;
  return public.shop_checkout_view(c.id);
end $$;

create function public.shop_checkouts_expire_due(p_limit int) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  r record;
  n int := 0;
begin
  if p_limit is null or p_limit not between 1 and 5000 then
    raise exception 'checkout_sweep_invalid';
  end if;
  for r in
    select k.id from public.shop_checkouts k
     where k.state in ('created', 'awaiting_payment') and k.expires_at <= now()
       and not exists (select 1 from public.payment_sessions ps
                        where ps.checkout_id = k.id and ps.kind = 'checkout' and ps.state = 'processing')
     order by k.expires_at limit p_limit
     for update skip locked
  loop
    perform public.shop_checkout_expire_one(r.id);
    n := n + 1;
  end loop;
  return n;
end $$;

revoke all on function public.shop_checkout_view(uuid) from public, anon, authenticated, service_role;
revoke all on function public.shop_checkout_expire_one(uuid) from public, anon, authenticated, service_role;
revoke all on function public.shop_checkout_begin(bytea, int, text, jsonb, jsonb, uuid, boolean, bytea)
  from public, anon, authenticated;
revoke all on function public.shop_checkout_attach(uuid, text, boolean) from public, anon, authenticated;
revoke all on function public.shop_checkouts_expire_due(int) from public, anon, authenticated;
grant execute on function public.shop_checkout_begin(bytea, int, text, jsonb, jsonb, uuid, boolean, bytea) to service_role;
grant execute on function public.shop_checkout_attach(uuid, text, boolean) to service_role;
grant execute on function public.shop_checkouts_expire_due(int) to service_role;
