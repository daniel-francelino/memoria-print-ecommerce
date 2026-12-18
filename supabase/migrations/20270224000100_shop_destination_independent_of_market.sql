-- Shop destination independent of market (docs/espacos/shop-destination-vs-market.md).
--   * The selling market (price, currency, payment methods) stays the cart's market; the shipping destination is the address country.
--   * shop_carts.ship_country holds the destination chosen at checkout (null = market country). Any country the provider quotes can be bought.
--   * Live path: the destination no longer needs a verified pod_variant_destinations row nor to equal the market country; the live quote is the authority.
--   * A quote that breaches the per-line margin floor no longer blocks the sale: it is stored with below_floor = true and surfaced to the ERP.
--   * Non-live (table-rate) markets keep the previous behaviour: destination = market country.
--   * Send gate: the market that must be open is the order's selling market, not the delivery country's market; verified destinations are
--     only required for orders without a live quote.

alter table public.shop_carts
  add column ship_country char(2) check (ship_country is null or ship_country ~ '^[A-Z]{2}$');

alter table public.shop_shipping_quotes
  add column below_floor boolean not null default false;

create or replace function public.shop_live_provider_lines(p_cart uuid, p_country text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_n int;
  v_provider text;
  v_lines jsonb;
begin
  select count(*) into v_n from public.shop_cart_items where cart_id = p_cart;
  if v_n = 0 then
    return null;
  end if;
  select l.provider::text into v_provider
    from public.shop_cart_items i
    join public.pod_variant_links l on l.variant_id = i.variant_id and l.status = 'verified'
    join public.pod_providers pr on pr.code = l.provider and pr.active and pr.environment = 'production'
   where i.cart_id = p_cart
   group by l.provider
  having count(distinct i.variant_id) = v_n
   order by l.provider
   limit 1;
  if v_provider is null then
    return null;
  end if;
  select jsonb_agg(jsonb_build_object('variantId', i.variant_id, 'quantity', i.quantity, 'productUid', l.product_uid)
                   order by i.created_at, i.variant_id)
    into v_lines
    from public.shop_cart_items i
    join public.pod_variant_links l on l.variant_id = i.variant_id and l.status = 'verified' and l.provider::text = v_provider
   where i.cart_id = p_cart;
  return jsonb_build_object('provider', v_provider, 'lines', v_lines);
end $$;

create or replace function public.shop_live_lines_calc(p_market uuid, p_country text, p_region text, p_lines jsonb, p_currency text)
returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp set statement_timeout = '3s' as $$
declare
  c_max_quantity constant int := 10;
  c_max_total constant bigint := 2147483647;
  c_uuid constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  m public.markets;
  r record;
  v_cur text;
  v_country text := upper(btrim(coalesce(p_country, '')));
  v_ok boolean := true;
  v_lines jsonb := '[]'::jsonb;
  v_subtotal bigint := 0;
  v_price int;
  v_qty int;
  v_status text;
  v_methods text[] := '{}'::text[];
begin
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) not between 1 and 20
     or exists (
       select 1 from jsonb_array_elements(p_lines) e
        where not coalesce(jsonb_typeof(e) = 'object' and jsonb_typeof(e->'variantId') = 'string' and (e->>'variantId') ~* c_uuid, false)) then
    raise exception 'quote_input_invalid';
  end if;
  select * into m from public.markets where id = p_market;
  if not found or m.state not in ('pilot', 'open') or v_country !~ '^[A-Z]{2}$' then
    return jsonb_build_object('status', 'blocked');
  end if;
  v_cur := coalesce(nullif(upper(btrim(coalesce(p_currency, ''))), ''), m.currency::text);
  if not exists (select 1 from public.currencies c where c.code = v_cur and c.active) then
    return jsonb_build_object('status', 'blocked');
  end if;
  if exists (select 1 from public.market_tax_rules where market_id = m.id and active) then
    return jsonb_build_object('status', 'blocked');
  end if;

  for r in
    select lower(t.e->>'variantId')::uuid as vid,
           sum((t.e->>'quantity')::numeric) as qty,
           bool_and(coalesce(jsonb_typeof(t.e->'quantity'), 'missing') = 'number'
                    and (t.e->>'quantity')::numeric = trunc((t.e->>'quantity')::numeric)
                    and (t.e->>'quantity')::numeric >= 1) as well_formed,
           min(t.ord) as first_ord
      from jsonb_array_elements(p_lines) with ordinality as t(e, ord)
     group by 1
     order by first_ord
  loop
    v_status := 'ok';
    v_qty := null;
    v_price := null;
    if not r.well_formed or r.qty > c_max_quantity then
      v_status := 'cart_quantity_invalid';
      v_ok := false;
    else
      v_qty := r.qty::int;
      select p.price_cents into v_price
        from public.market_variant_prices p
       where p.market_id = m.id and p.variant_id = r.vid and p.state = 'active' and p.currency = v_cur;
      if not found then
        v_status := 'price_unavailable';
        v_ok := false;
      elsif not exists (
        select 1
          from public.product_variants pv
          join public.pod_variant_links l on l.variant_id = pv.id and l.status = 'verified'
          join public.pod_providers pr on pr.code = l.provider and pr.active and pr.environment = 'production'
          join public.products prod on prod.id = pv.product_id and prod.status = 'active'
         where pv.id = r.vid and pv.supply = 'external' and pv.status = 'active'
      ) then
        v_status := 'variant_not_sellable';
        v_ok := false;
      else
        v_subtotal := v_subtotal + v_price::bigint * v_qty::bigint;
      end if;
    end if;
    v_lines := v_lines || jsonb_build_array(jsonb_build_object(
      'variantId', r.vid::text,
      'quantity', v_qty,
      'unitPriceCents', v_price,
      'lineTotalCents', case when v_status = 'ok' then v_price::bigint * v_qty::bigint end,
      'status', v_status
    ));
  end loop;

  select coalesce(array_agg(c.code order by mp.position, c.code collate "C"), '{}'::text[])
    into v_methods
    from public.market_payment_methods mp
    join public.payment_method_catalog c on c.code = mp.method
   where mp.market_id = m.id and mp.enabled and c.active
     and (c.allowed_countries is null or m.country_code = any (c.allowed_countries))
     and (c.allowed_currencies is null or v_cur = any (c.allowed_currencies));

  if not v_ok or cardinality(v_methods) = 0 or v_subtotal < 1 or v_subtotal > c_max_total then
    return jsonb_build_object('status', 'blocked');
  end if;
  return jsonb_build_object(
    'status', 'ok',
    'currency', v_cur,
    'lines', v_lines,
    'subtotalCents', v_subtotal,
    'paymentMethods', to_jsonb(v_methods)
  );
end $$;

drop function public.shop_live_option_ok(uuid, text, jsonb, jsonb, bigint);

create function public.shop_live_option_ok(
  p_market uuid, p_currency text, p_lines jsonb, p_costs jsonb, p_shipping bigint, p_enforce_floor boolean
) returns boolean
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  c_unit constant bigint := 1000000;
  m public.markets;
  st public.market_settings;
  meth record;
  v_base text := public.money_base_currency()::text;
  v_conv boolean;
  v_floor bigint;
  v_eur_floor int;
  v_fx bigint;
  v_buf int;
  v_ship_buf bigint;
  v_ship_extra bigint := 0;
  v_subtotal bigint;
  v_n int;
  v_bad int;
  v_matched int;
  v_fee bigint;
  v_count int := 0;
begin
  if p_shipping is null or p_shipping < 0 or p_lines is null or p_costs is null then
    return false;
  end if;
  if jsonb_typeof(p_lines) <> 'array' or jsonb_typeof(p_costs) <> 'array' then
    return false;
  end if;
  select * into m from public.markets where id = p_market;
  if not found then
    return false;
  end if;
  select * into st from public.market_settings;
  v_conv := p_currency is distinct from v_base;
  if v_conv then
    if not coalesce(st.multi_currency_ready, false) or st.fx_buffer_bps is null then
      return false;
    end if;
    v_buf := st.fx_buffer_bps;
    v_fx := public.fx_latest_rate_micro(v_base, p_currency);
    select f.min_cents into v_eur_floor from public.shop_margin_floors f where f.currency = v_base;
    if v_fx is null or v_eur_floor is null then
      return false;
    end if;
    v_floor := public.market_fx_convert_cents(v_eur_floor, v_fx, 0, true);
    v_ship_buf := public.market_fx_convert_cents(p_shipping, c_unit, v_buf, true);
    if v_ship_buf is null then
      return false;
    end if;
    v_ship_extra := greatest(v_ship_buf - p_shipping, 0);
  else
    select f.min_cents into v_floor from public.shop_margin_floors f where f.currency = p_currency;
  end if;
  if v_floor is null then
    return false;
  end if;

  select count(*),
         count(*) filter (where coalesce(jsonb_typeof(l->'lineTotalCents'), '') <> 'number'
                             or coalesce(jsonb_typeof(l->'quantity'), '') <> 'number'
                             or coalesce(jsonb_typeof(l->'variantId'), '') <> 'string'),
         coalesce(sum((l->>'lineTotalCents')::bigint), 0)
    into v_n, v_bad, v_subtotal
    from jsonb_array_elements(p_lines) l;
  if v_n < 1 or v_bad > 0 or v_subtotal < 1 or v_n <> jsonb_array_length(p_costs) then
    return false;
  end if;
  select count(*) into v_matched
    from jsonb_array_elements(p_lines) l
    join jsonb_array_elements(p_costs) k
      on lower(k->>'variantId') = lower(l->>'variantId') and coalesce(jsonb_typeof(k->'itemsCents'), '') = 'number';
  if v_matched <> v_n then
    return false;
  end if;

  for meth in
    select fee.fee_bps, fee.fee_fixed_cents
      from public.market_payment_methods mp
      join public.payment_method_catalog c on c.code = mp.method
      left join lateral public.payment_method_fee_resolve(c.code, p_currency) fee on true
     where mp.market_id = m.id and mp.enabled and c.active
       and (c.allowed_countries is null or m.country_code = any (c.allowed_countries))
       and (c.allowed_currencies is null or p_currency = any (c.allowed_currencies))
  loop
    v_count := v_count + 1;
    if meth.fee_bps is null or meth.fee_fixed_cents is null then
      return false;
    end if;
    v_fee := public.market_fee_cents(v_subtotal + p_shipping, meth.fee_bps, meth.fee_fixed_cents);
    if v_fee is null then
      return false;
    end if;
    if p_enforce_floor and exists (
      select 1
        from jsonb_array_elements(p_lines) l
        join jsonb_array_elements(p_costs) k on lower(k->>'variantId') = lower(l->>'variantId')
       where (l->>'lineTotalCents')::bigint
             - case when v_conv
                    then coalesce(public.market_fx_convert_cents((k->>'itemsCents')::bigint, c_unit, v_buf, true), 2147483647)
                    else (k->>'itemsCents')::bigint end
             - ceil(((v_fee + v_ship_extra)::numeric * (l->>'lineTotalCents')::numeric) / v_subtotal::numeric)::bigint
             < v_floor * (l->>'quantity')::bigint
    ) then
      return false;
    end if;
  end loop;
  return v_count > 0;
end $$;
revoke all on function public.shop_live_option_ok(uuid, text, jsonb, jsonb, bigint, boolean) from public, anon, authenticated, service_role;

create or replace function public.shop_live_quote_context(p_token_hash bytea, p_country text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  cart public.shop_carts;
  m public.markets;
  q jsonb;
  v_pl jsonb;
  v_lines jsonb;
  v_dest text;
begin
  cart := public.shop_cart_load(p_token_hash);
  select * into m from public.markets where id = cart.market_id;
  if not found
     or not (coalesce(m.shipping_method_choice, false) and coalesce(m.shipping_live_quote, false)
             and coalesce(m.shipping_mode, 'quoted') = 'quoted') then
    return jsonb_build_object('status', 'disabled');
  end if;
  v_dest := upper(btrim(coalesce(p_country, '')));
  if public.shop_catalog_gate(cart.market_id) is not null or v_dest !~ '^[A-Z]{2}$' then
    return jsonb_build_object('status', 'blocked');
  end if;
  if cart.ship_country is distinct from v_dest then
    update public.shop_carts set ship_country = v_dest where id = cart.id;
  end if;
  select jsonb_agg(jsonb_build_object('variantId', i.variant_id, 'quantity', i.quantity) order by i.created_at, i.variant_id)
    into v_lines from public.shop_cart_items i where i.cart_id = cart.id;
  if v_lines is null then
    return jsonb_build_object('status', 'blocked');
  end if;
  q := public.shop_live_lines_calc(cart.market_id, v_dest, cart.region, v_lines, cart.currency::text);
  v_pl := public.shop_live_provider_lines(cart.id, v_dest);
  if q->>'status' <> 'ok' or v_pl is null then
    return jsonb_build_object('status', 'blocked');
  end if;
  return jsonb_build_object(
    'status', 'ok',
    'cartHash', public.shop_live_cart_hash(cart.id),
    'currency', cart.currency::text,
    'country', v_dest,
    'provider', v_pl->>'provider',
    'lines', v_pl->'lines'
  );
end $$;

create or replace function public.shop_live_quote_record(
  p_token_hash bytea, p_cart_hash text, p_country text, p_postal text, p_provider text, p_currency text, p_options jsonb
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_max_options constant int := 3;
  c_max_input constant int := 20;
  c_ttl constant interval := interval '15 minutes';
  cart public.shop_carts;
  m public.markets;
  q jsonb;
  e jsonb;
  v_pl jsonb;
  v_lines jsonb;
  v_subtotal bigint;
  v_batch uuid := gen_random_uuid();
  v_expires timestamptz := now() + c_ttl;
  v_postal_hash text;
  v_rank int := 0;
  v_out jsonb := '[]'::jsonb;
  v_dest text;
  r record;
begin
  cart := public.shop_cart_load(p_token_hash);
  v_dest := coalesce(cart.ship_country, cart.country_code);
  select * into m from public.markets where id = cart.market_id;
  if not found
     or not (coalesce(m.shipping_method_choice, false) and coalesce(m.shipping_live_quote, false)
             and coalesce(m.shipping_mode, 'quoted') = 'quoted')
     or public.shop_catalog_gate(cart.market_id) is not null then
    raise exception 'checkout_blocked';
  end if;
  if p_cart_hash is distinct from public.shop_live_cart_hash(cart.id) then
    raise exception 'cart_changed';
  end if;
  if upper(btrim(coalesce(p_country, ''))) <> v_dest
     or p_currency is distinct from cart.currency::text
     or char_length(coalesce(p_postal, '')) > 15 then
    raise exception 'quote_input_invalid';
  end if;
  if p_options is null or jsonb_typeof(p_options) <> 'array' then
    raise exception 'quote_input_invalid';
  end if;
  if jsonb_array_length(p_options) not between 1 and c_max_input then
    raise exception 'quote_input_invalid';
  end if;

  select jsonb_agg(jsonb_build_object('variantId', i.variant_id, 'quantity', i.quantity) order by i.created_at, i.variant_id)
    into v_lines from public.shop_cart_items i where i.cart_id = cart.id;
  if v_lines is null then
    raise exception 'checkout_blocked';
  end if;
  q := public.shop_live_lines_calc(cart.market_id, v_dest, cart.region, v_lines, cart.currency::text);
  v_pl := public.shop_live_provider_lines(cart.id, v_dest);
  if q->>'status' <> 'ok' or v_pl is null or v_pl->>'provider' is distinct from p_provider then
    raise exception 'checkout_blocked';
  end if;
  for e in select x from jsonb_array_elements(p_options) x loop
    if not public.shop_live_option_valid(e, q->'lines') then
      raise exception 'quote_input_invalid';
    end if;
  end loop;
  v_subtotal := (q->>'subtotalCents')::bigint;
  v_postal_hash := public.shop_live_postal_hash(cart.id, p_postal);

  for r in
    select z.method, z.quote_ref, z.method_name, z.shipping_cents, z.items_cents, z.line_items, z.eta_min, z.eta_max, z.below_floor
      from (
        select t.*
          from (
            select d.*,
                   row_number() over (order by d.shipping_cents, coalesce(d.eta_max, 2147483647), d.method collate "C") as rc,
                   row_number() over (order by coalesce(d.eta_max, 2147483647), d.shipping_cents, d.method collate "C") as rf
              from (
                select distinct on (x->>'method')
                       x->>'method' as method, x->>'quoteRef' as quote_ref, nullif(btrim(coalesce(x->>'name', '')), '') as method_name,
                       (x->>'shippingCents')::bigint as shipping_cents, (x->>'itemsCents')::bigint as items_cents,
                       not public.shop_live_option_ok(cart.market_id, cart.currency::text, q->'lines', x->'lineItems', (x->>'shippingCents')::bigint, true) as below_floor,
                       (select jsonb_agg(jsonb_build_object('variantId', lower(li->>'variantId'), 'itemsCents', (li->>'itemsCents')::bigint)
                                         order by lower(li->>'variantId'))
                          from jsonb_array_elements(x->'lineItems') li) as line_items,
                       case when (x->>'etaMin') is not null and (x->>'etaMax') is not null
                            then least((x->>'etaMin')::int, (x->>'etaMax')::int) else (x->>'etaMin')::int end as eta_min,
                       case when (x->>'etaMin') is not null and (x->>'etaMax') is not null
                            then greatest((x->>'etaMin')::int, (x->>'etaMax')::int) else (x->>'etaMax')::int end as eta_max
                  from jsonb_array_elements(p_options) x
                 where public.shop_live_option_ok(cart.market_id, cart.currency::text, q->'lines', x->'lineItems', (x->>'shippingCents')::bigint, false)
                 order by x->>'method', (x->>'shippingCents')::bigint, coalesce((x->>'etaMax')::int, 2147483647)
              ) d
          ) t
         order by (t.rc = 1 or t.rf = 1) desc, t.rc
         limit c_max_options
      ) z
     order by z.shipping_cents, coalesce(z.eta_max, 2147483647), z.method collate "C"
  loop
    v_rank := v_rank + 1;
    insert into public.shop_shipping_quotes
      (batch_id, cart_id, cart_hash, market_id, country_code, postal_hash, provider, currency, method, quote_ref, method_name,
       shipping_cents, items_cents, line_items, eta_min, eta_max, rank, created_at, expires_at, below_floor)
    values (v_batch, cart.id, p_cart_hash, cart.market_id, v_dest, v_postal_hash, p_provider, cart.currency, r.method,
            r.quote_ref, r.method_name, r.shipping_cents, r.items_cents, r.line_items,
            r.eta_min, r.eta_max, v_rank, now(), v_expires, r.below_floor);
    v_out := v_out || jsonb_build_array(jsonb_build_object(
      'method', r.method, 'name', r.method_name, 'shippingCents', r.shipping_cents, 'etaMin', r.eta_min, 'etaMax', r.eta_max));
  end loop;
  if v_rank = 0 then
    return jsonb_build_object('status', 'unavailable');
  end if;
  return jsonb_build_object(
    'status', 'ok',
    'currency', cart.currency::text,
    'subtotalCents', v_subtotal,
    'expiresAt', to_char(v_expires at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
    'options', v_out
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
  v_dest text;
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
  v_dest := case when v_live then coalesce(cart.ship_country, cart.country_code) else cart.country_code end;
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
  if upper(btrim(p_ship_to->>'country')) <> v_dest
     or (cart.region is not null and v_dest = cart.country_code and lower(coalesce(v_region, '')) <> lower(cart.region)) then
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
    'country', v_dest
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
    q := public.shop_live_lines_calc(cart.market_id, v_dest, cart.region, v_cart_lines, v_cur);
  else
    q := public.shop_quote_calc(cart.market_id, v_dest, cart.region, v_cart_lines, v_cur, v_method);
  end if;
  if q->>'status' <> 'ok' or q->>'currency' is distinct from v_cur then
    raise exception 'checkout_blocked';
  end if;
  if v_live then
    v_hash := public.shop_live_cart_hash(cart.id);
    v_postal_hash := public.shop_live_postal_hash(cart.id, v_ship->>'postalCode');
    select * into v_snap
      from public.shop_shipping_quotes sq
     where sq.cart_id = cart.id and sq.cart_hash = v_hash and sq.country_code = v_dest and sq.currency = v_cur
       and sq.postal_hash is not distinct from v_postal_hash and sq.expires_at > now()
       and sq.method = v_method
     order by sq.created_at desc, sq.id desc
     limit 1;
    if not found then
      if exists (
        select 1 from public.shop_shipping_quotes sq
         where sq.cart_id = cart.id and sq.cart_hash = v_hash and sq.country_code = v_dest and sq.currency = v_cur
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
       or not public.shop_live_option_ok(cart.market_id, v_cur, q->'lines', v_snap.line_items, v_shipping, false) then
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

create or replace function public.shop_checkouts_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  s public.shop_settings;
  m public.markets;
  sq public.shop_shipping_quotes;
  cart_market uuid;
  cart_currency char(3);
  lv public.legal_document_versions;
  v_live boolean;
  frozen text[] := array['state', 'paid_at', 'order_id', 'cart_id', 'account_id', 'updated_at'];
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
    if new.shipping_live_quote_id is null and upper(coalesce(new.ship_to->>'country', '')) <> m.country_code then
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
    if new.shipment_method is not null and not exists (
         select 1 from jsonb_array_elements(new.shipping_options) o
          where o->>'method' = new.shipment_method and (o->>'shippingCents')::bigint = new.shipping_cents) then
      raise exception 'checkout_record_invalid';
    end if;
    if new.shipment_method is null and coalesce(m.shipping_method_choice, false)
       and coalesce(m.shipping_mode, 'quoted') = 'quoted' then
      raise exception 'checkout_record_invalid';
    end if;
    v_live := coalesce(m.shipping_method_choice, false) and coalesce(m.shipping_live_quote, false)
              and coalesce(m.shipping_mode, 'quoted') = 'quoted';
    if v_live and new.shipping_live_quote_id is null then
      raise exception 'checkout_record_invalid';
    end if;
    if new.shipping_live_quote_id is not null then
      select * into sq from public.shop_shipping_quotes where id = new.shipping_live_quote_id;
      if not v_live or not found
         or sq.cart_id is distinct from new.cart_id
         or sq.market_id <> new.market_id
         or sq.currency <> new.currency
         or sq.country_code <> upper(coalesce(new.ship_to->>'country', ''))
         or sq.method is distinct from new.shipment_method
         or sq.shipping_cents <> new.shipping_cents
         or sq.expires_at <= now()
         or new.shipping_quote_ids is not null then
        raise exception 'checkout_record_invalid';
      end if;
    end if;
    if new.expires_at <= now() or new.expires_at > now() + make_interval(mins => s.checkout_ttl_minutes) then
      raise exception 'checkout_record_invalid';
    end if;
    new.created_at := now();
    new.updated_at := new.created_at;
    return new;
  end if;

  if current_setting('app.checkout_scrub', true) = '1' and new.scrubbed_at is not null then
    if old.scrubbed_at is not null or old.state not in ('expired', 'failed') or old.paid_at is not null
       or new.state is distinct from old.state or new.paid_at is distinct from old.paid_at
       or new.order_id is distinct from old.order_id or new.cart_id is distinct from old.cart_id
       or new.account_id is distinct from old.account_id
       or (to_jsonb(new) - frozen - array['customer_email', 'customer_name', 'customer_phone', 'ship_to', 'client_ip_hash', 'scrubbed_at']) is distinct from (to_jsonb(old) - frozen - array['customer_email', 'customer_name', 'customer_phone', 'ship_to', 'client_ip_hash', 'scrubbed_at'])
       or new.customer_email is distinct from 'redacted+' || old.id::text || '@invalid'
       or new.customer_name is distinct from '-'
       or new.customer_phone is not null
       or new.client_ip_hash is not null
       or new.ship_to is distinct from jsonb_build_object('country', old.ship_to ->> 'country') then
      raise exception 'checkout_immutable';
    end if;
    new.updated_at := now();
    return new;
  end if;
  if new.scrubbed_at is distinct from old.scrubbed_at then
    raise exception 'checkout_immutable';
  end if;
  if (to_jsonb(new) - frozen) is distinct from (to_jsonb(old) - frozen)
     or (new.cart_id is distinct from old.cart_id and not (new.cart_id is null and old.cart_id is not null))
     or (new.account_id is distinct from old.account_id and not (new.account_id is null and old.account_id is not null))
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

create or replace function public.pod_send_hard_blockers(p_order uuid) returns text[]
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  o public.orders;
  r text[] := '{}';
  addr jsonb;
  country text;
  m_state text;
  v_reprint boolean := coalesce(current_setting('app.pod_reprint', true), '') = '1';
begin
  select * into o from public.orders where id = p_order;
  if not found then
    return array['order_not_found'];
  end if;

  if o.number is null then
    r := r || 'order_number_missing'::text;
  end if;
  if o.status <> all (array['confirmed', 'in_progress', 'ready'])
     and not (v_reprint and o.status = 'completed') then
    r := r || 'order_not_open'::text;
  end if;
  if not public.pod_order_paid(p_order) then
    r := r || 'no_payment'::text;
  end if;
  if exists (
       select 1 from public.payment_disputes d
         join public.payments p on p.id = d.payment_id
         join public.receivables rc on rc.id = p.receivable_id
        where rc.order_id = p_order and d.state in ('needs_response', 'under_review')) then
    r := r || 'payment_disputed'::text;
  end if;
  if exists (
       select 1 from public.payment_refunds pr
         join public.receivables rc on rc.id = pr.receivable_id
        where rc.order_id = p_order and pr.state in ('requested', 'pending')) then
    r := r || 'refund_pending'::text;
  end if;
  if exists (
       select 1 from public.payment_exceptions e
         join public.payment_sessions s on s.id = e.session_id
        where s.order_id = p_order and e.state = 'open')
     or exists (select 1 from public.pod_exceptions x where x.order_id = p_order and x.state = 'open') then
    r := r || 'review_hold'::text;
  end if;

  addr := case when jsonb_typeof(o.delivery_address) = 'object' then o.delivery_address else '{}'::jsonb end;
  country := upper(btrim(coalesce(addr ->> 'country', '')));
  if o.delivery_method <> 'shipping'
     or country !~ '^[A-Z]{2}$'
     or nullif(btrim(coalesce(addr ->> 'recipient', addr ->> 'name', '')), '') is null
     or nullif(btrim(coalesce(addr ->> 'line1', '')), '') is null
     or nullif(btrim(coalesce(addr ->> 'city', '')), '') is null
     or nullif(btrim(coalesce(addr ->> 'postalCode', '')), '') is null then
    r := r || 'address_incomplete'::text;
  end if;
  if country ~ '^[A-Z]{2}$' then
    select m.state into m_state from public.markets m
     where m.id = coalesce(
       (select k.market_id from public.shop_checkouts k where k.id = o.checkout_id),
       (select k.market_id from public.shop_checkouts k where k.order_id = p_order order by k.created_at desc limit 1),
       (select x.id from public.markets x where x.country_code = country));
    if m_state is null or m_state in ('closed', 'waitlist') then
      r := r || 'market_closed'::text;
    end if;
  end if;

  if exists (
       select 1 from public.order_items i
        where i.order_id = p_order and i.quantity - i.quantity_cancelled > 0
          and (i.art_approval or i.offer = 'custom') and not public.pod_art_approved(i.id)) then
    r := r || 'art_not_approved'::text;
  end if;
  return r;
end $$;

create or replace function public.pod_send_blockers(p_order uuid, p_manual boolean) returns text[]
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  c_order constant text[] := array[
    'order_not_found', 'manual_reason_required', 'order_not_open', 'no_payment', 'payment_disputed', 'refund_pending',
    'review_hold', 'market_closed', 'market_paused', 'address_incomplete', 'no_items', 'no_variant_link',
    'provider_mismatch', 'destination_unverified', 'print_file_invalid', 'art_not_approved', 'invoice_required',
    'already_sent'];
  o public.orders;
  r text[];
  country text;
  m_state text;
  it public.order_items;
  lk public.pod_variant_links;
  lines int := 0;
  providers text[] := '{}';
begin
  r := public.pod_send_hard_blockers(p_order);
  if r = array['order_not_found'] then
    return r;
  end if;
  select * into o from public.orders where id = p_order;

  if exists (select 1 from public.pod_orders where order_id = p_order and state not in ('superseded', 'canceled')) then
    r := r || 'already_sent'::text;
  end if;
  if not public.shop_order_invoice_ok(p_order) then
    r := r || 'invoice_required'::text;
  end if;

  country := upper(btrim(coalesce(case when jsonb_typeof(o.delivery_address) = 'object' then o.delivery_address ->> 'country' end, '')));
  if country ~ '^[A-Z]{2}$' then
    select m.state into m_state from public.markets m
     where m.id = coalesce(
       (select k.market_id from public.shop_checkouts k where k.id = o.checkout_id),
       (select k.market_id from public.shop_checkouts k where k.order_id = p_order order by k.created_at desc limit 1),
       (select x.id from public.markets x where x.country_code = country));
    if m_state = 'paused' and not coalesce(p_manual, false) then
      r := r || 'market_paused'::text;
    end if;
  end if;

  for it in
    select * from public.order_items where order_id = p_order and quantity - quantity_cancelled > 0 order by line_no
  loop
    lines := lines + 1;
    select * into lk from public.pod_variant_links where variant_id = it.variant_id and status = 'verified';
    if not found then
      r := r || 'no_variant_link'::text;
      continue;
    end if;
    providers := providers || lk.provider;
    if country ~ '^[A-Z]{2}$' and o.shipment_live_quote_id is null and not exists (
         select 1 from public.pod_variant_destinations d
          where d.link_id = lk.id and d.country_code = country and d.status = 'verified') then
      r := r || 'destination_unverified'::text;
    end if;
    if not exists (
         select 1 from public.print_files pf
          where pf.link_id = lk.id and pf.variant_id = it.variant_id and pf.status = 'ready'
            and case when it.art_approval or it.offer = 'custom'
                  then exists (select 1 from public.order_attachments oa
                                where oa.id = pf.order_attachment_id and oa.order_id = p_order)
                       and public.pod_art_file_ok(it.id, pf.order_attachment_id)
                  else pf.order_attachment_id is null or exists (
                         select 1 from public.order_attachments oa
                          where oa.id = pf.order_attachment_id and oa.order_id = p_order)
                end) then
      r := r || 'print_file_invalid'::text;
    end if;
  end loop;
  if lines = 0 then
    r := r || 'no_items'::text;
  end if;
  if (select count(distinct x) from unnest(providers) as x) > 1 then
    r := r || 'provider_mismatch'::text;
  end if;

  return coalesce((select array_agg(c order by ord) from unnest(c_order) with ordinality as t(c, ord) where c = any (r)), '{}');
end $$;

create function public.order_below_floor(p_order uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select case when public.has_action('costs.view')
              then coalesce((select q.below_floor from public.orders o
                               join public.shop_shipping_quotes q on q.id = o.shipment_live_quote_id
                              where o.id = p_order), false) end
$$;
revoke all on function public.order_below_floor(uuid) from public, anon, service_role;
grant execute on function public.order_below_floor(uuid) to authenticated;
