-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L80.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY, superuser)
-- Needs migrations up to 20270203000620 (incl. 20270203000510), the seeded PT market, the gelato provider, an approved admin and two active authorial variations of distinct products.
-- NOT executed yet: written against the SQL only. Expected vectors are hand-computed (see the comments next to each).
begin;
alter table public.shop_checkouts disable trigger shop_checkouts_a_account_trg;

create function pg_temp.expect(p_sql text, p_error text) returns void
language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlerrm like p_error || '%' then
      return;
    end if;
    raise;
  end;
  raise exception 'expected error %, got none: %', p_error, p_sql;
end $$;

create function pg_temp.as_role(p_role text) returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '', true);
  reset role;
  execute format('set local role %I', p_role);
end $$;

create function pg_temp.owner() returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '', true);
  reset role;
end $$;

create function pg_temp.as_user(p_user uuid) returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_user::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
end $$;

create function pg_temp.rev(p_hash bytea) returns int
language sql as $$ select revision from public.shop_carts where token_hash = p_hash $$;

create function pg_temp.mk(p_variant uuid, p_uid text) returns void
language plpgsql as $$
declare
  l uuid;
begin
  insert into public.pod_variant_links (variant_id, provider, product_uid, status, verified_by, verified_at)
  values (p_variant, 'gelato', p_uid, 'verified', gen_random_uuid(), now())
  returning id into l;
  insert into public.pod_variant_destinations
    (link_id, country_code, status, fulfillment_country, evidence, verified_by, verified_at)
  values (l, 'PT', 'verified', 'PT', 'evidence', gen_random_uuid(), now());
  insert into public.pod_cost_quotes
    (link_id, variant_id, provider, product_uid, country_code, currency, product_cents, shipping_cents,
     quoted_at, environment, source)
  values (l, p_variant, 'gelato', p_uid, 'PT', 'EUR', 1000, 500, now() - interval '1 minute', 'production', 'provider');
end $$;

create function pg_temp.quote_row(p_variant uuid, p_uid text, p_currency text, p_product int, p_ship int, p_age interval)
returns void
language plpgsql as $$
declare
  l uuid := (select id from public.pod_variant_links where variant_id = p_variant and product_uid = p_uid);
begin
  insert into public.pod_cost_quotes
    (link_id, variant_id, provider, product_uid, country_code, currency, product_cents, shipping_cents,
     quoted_at, environment, source)
  values (l, p_variant, 'gelato', p_uid, 'PT', p_currency, p_product, p_ship, now() - p_age, 'production', 'provider');
end $$;

create function pg_temp.lines(p_variant uuid, p_qty int) returns jsonb
language sql as $$
  select jsonb_build_array(jsonb_build_object('variantId', p_variant, 'quantity', p_qty))
$$;

do $$
declare
  vs uuid[] := array(
    select x.id from (
      select distinct on (pv.product_id) pv.id
        from public.product_variants pv
        join public.products pr on pr.id = pv.product_id
       where pv.status = 'active' and pr.status = 'active' and pr.offer = 'authorial'
         and not exists (select 1 from public.stock_items si
                           join public.stock_balances sb on sb.item_id = si.id
                          where si.variant_id = pv.id and (sb.physical <> 0 or sb.reserved <> 0))
       order by pv.product_id, pv.id
    ) x order by x.id limit 2);
  admin_id uuid := (select p.id from public.profiles p join public.roles r on r.id = p.role_id
                     where r.key = 'admin' and r.is_system and p.status = 'approved' limit 1);
  a uuid; b uuid;
  prod_a uuid;
  pt uuid := (select id from public.markets where country_code = 'PT');
  h1 bytea := decode(repeat('11', 32), 'hex');
  h2 bytea := decode(repeat('22', 32), 'hex');
  h3 bytea := decode(repeat('33', 32), 'hex');
  h4 bytea := decode(repeat('44', 32), 'hex');
  h5 bytea := decode(repeat('55', 32), 'hex');
  ship jsonb := '{"name":"Ana","line1":"Rua 1","city":"Lisboa","postalCode":"1000-001","country":"PT"}';
  cust jsonb := '{"email":"Ana@Example.pt","name":"Ana"}';
  terms uuid;
  eco jsonb;
  eco_null jsonb;
  eco_eur jsonb;
  got jsonb;
  rv int;
  d_b uuid;
  co public.shop_checkouts;
  cnt int;
begin
  if cardinality(vs) < 2 or pt is null or admin_id is null then
    raise exception 'needs two active authorial variations of distinct products, the seeded PT market and an approved admin';
  end if;
  a := vs[1]; b := vs[2];
  prod_a := (select product_id from public.product_variants where id = a);

  if to_regclass('public.payment_method_fees') is null then raise exception 'payment_method_fees missing'; end if;
  if not exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'market_variant_prices_active_uniq'
                    and indexdef like '%(market_id, variant_id, currency)%' and indexdef like '%active%') then
    raise exception 'active price key must include the currency';
  end if;
  if not exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'market_variant_prices_draft_uniq'
                    and indexdef like '%(market_id, variant_id, currency)%' and indexdef like '%draft%') then
    raise exception 'draft price key must include the currency';
  end if;
  if not exists (select 1 from information_schema.columns
                  where table_name = 'shop_carts' and column_name = 'currency' and is_nullable = 'NO') then
    raise exception 'shop_carts.currency must be not null';
  end if;
  if (select fx_buffer_bps from public.market_settings) is not null then
    raise exception 'fx_buffer_bps must start unset';
  end if;

  if public.market_fx_convert_cents(1000, 1100000, 200, true) <> 1122
     or public.market_fx_convert_cents(1001, 1100000, 0, true) <> 1102
     or public.market_fx_convert_cents(1001, 1100000, 0, false) <> 1101
     or public.market_fx_convert_cents(0, 1100000, 0, true) <> 0
     or public.market_fx_convert_cents(1, 1, 0, true) <> 1
     or public.market_fx_convert_cents(1, 1, 0, false) <> 0 then
    raise exception 'market_fx_convert_cents vectors failed';
  end if;
  if public.market_fx_convert_cents(200000000, 1000000, 0, true) is not null
     or public.market_fx_convert_cents(100000000, 1000000, 0, true) <> 100000000 then
    raise exception 'market_fx_convert_cents cap failed';
  end if;
  if public.market_fx_convert_cents(2147483647, 9000000000000, 10000, true) is not null then
    raise exception 'an absurd conversion must return null, not overflow';
  end if;
  perform pg_temp.expect('select public.market_fx_convert_cents(-1, 1100000, 0, true)', 'setting_invalid');
  perform pg_temp.expect('select public.market_fx_convert_cents(1, 0, 0, true)', 'setting_invalid');

  update public.product_variants set supply = 'external' where id in (a, b);
  update public.pod_providers set active = true, environment = 'production' where code = 'gelato';
  update public.payment_method_catalog set fee_bps = 150, fee_fixed_cents = 25, fee_currency = 'EUR' where code = 'card';
  update public.markets
     set tax_mode = 'not_collected', duty_mode = 'dap', shipping_mode = 'quoted', offers = '{authorial}',
         state = 'pilot', locales = '{pt-BR}', default_locale = 'pt-BR'
   where id = pt;
  update public.shop_margin_floors set min_cents = 352 where currency = 'EUR';
  insert into public.market_payment_methods (market_id, method, enabled) values (pt, 'card', true);
  perform pg_temp.mk(a, 'uid-l80-a');
  perform pg_temp.mk(b, 'uid-l80-b');
  update public.shop_settings set max_quantity_per_item = 10, max_cart_lines = 20;
  insert into public.market_variant_prices (market_id, variant_id, currency, price_cents, state, activated_at)
  values (pt, a, 'EUR', 1406, 'active', now()), (pt, b, 'EUR', 1900, 'active', now());
  insert into public.legal_document_versions (kind, locale, version_label, content_hash)
  values ('terms', 'pt-BR', 'l80-v1', repeat('a', 64)) returning id into terms;

  eco := public.market_unit_economics_calc(a, pt, 1406, true);
  eco_null := public.market_unit_economics_calc(a, pt, 1406, true, null);
  eco_eur := public.market_unit_economics_calc(a, pt, 1406, true, 'EUR');
  if eco is distinct from eco_null or eco is distinct from eco_eur then
    raise exception 'EUR economics must not depend on the signature: % / % / %', eco, eco_null, eco_eur;
  end if;
  if eco->>'status' <> 'ok' or eco->>'currency' <> 'EUR' or (eco->>'cost_cents')::int <> 1000
     or (eco->>'shipping_charged_cents')::int <> 500 or (eco->>'fee_cents')::int <> 54
     or (eco->>'margin_required_cents')::int <> 352 or (eco->>'margin_cents')::int <> 352
     or (eco->>'min_price_cents')::int <> 1406 or (eco->>'shortfall_cents')::int <> 0
     or eco ? 'cost_source' or eco ? 'fx_rate_micro' then
    raise exception 'EUR economics vector failed: %', eco;
  end if;
  if public.market_unit_economics_calc(a, pt, 1405, true)->>'status' <> 'below_minimum' then
    raise exception 'EUR 1405 must stay below the minimum';
  end if;

  if public.market_unit_economics_calc(a, pt, 1572, true, 'USD')->>'status' <> 'currency_not_released' then
    raise exception 'an inactive currency must be blocked';
  end if;
  perform pg_temp.expect(format('select public.market_unit_economics_calc(%L, %L, 1572, true, %L)', a, pt, 'ZZZ'),
    'currency_not_released');
  update public.currencies set active = true where code = 'USD';
  if public.market_unit_economics_calc(a, pt, 1572, true, 'USD')->>'status' <> 'multi_currency_not_ready' then
    raise exception 'USD must wait for multi_currency_ready';
  end if;
  update public.market_settings set multi_currency_ready = true;
  if public.market_unit_economics_calc(a, pt, 1572, true, 'USD')->>'status' <> 'fx_buffer_unknown' then
    raise exception 'USD must wait for fx_buffer_bps';
  end if;
  update public.market_settings set fx_buffer_bps = 200;
  if public.market_unit_economics_calc(a, pt, 1572, true, 'USD')->>'status' <> 'fx_rate_missing' then
    raise exception 'USD must wait for a reference rate';
  end if;
  perform public.fx_rate_insert('EUR', 'USD', 1100000, now(), 'l80', null);
  if public.market_unit_economics_calc(a, pt, 1572, true, 'USD')->>'status' <> 'fee_unknown' then
    raise exception 'USD must wait for a fee in USD';
  end if;
  insert into public.payment_method_fees (method, currency, fee_bps, fee_fixed_cents) values ('card', 'USD', 150, 30);

  eco := public.market_unit_economics_calc(a, pt, 1571, true, 'USD');
  if eco->>'status' <> 'below_minimum' or (eco->>'min_price_cents')::int <> 1572 or (eco->>'shortfall_cents')::int <> 1
     or eco->>'currency' <> 'USD' or (eco->>'margin_required_cents')::int <> 388 then
    raise exception 'USD 1571 vector failed: %', eco;
  end if;
  eco := public.market_unit_economics_calc(a, pt, 1572, true, 'USD');
  if eco->>'status' <> 'ok' or (eco->>'cost_cents')::int <> 1122 or (eco->>'shipping_charged_cents')::int <> 561
     or (eco->>'fee_cents')::int <> 62 or (eco->>'margin_cents')::int <> 388 or (eco->>'floor_cents')::int <> 388
     or eco->>'cost_source' <> 'converted' or (eco->>'fx_rate_micro')::bigint <> 1100000
     or (eco->>'fx_buffer_bps')::int <> 200 or eco->>'fx_as_of' is null then
    raise exception 'USD 1572 vector failed: %', eco;
  end if;
  if public.fx_rate_age_hours('EUR', 'USD') is null or public.fx_rate_age_hours('EUR', 'USD') > 1
     or public.fx_rate_age_hours('EUR', 'GBP') is not null then
    raise exception 'fx_rate_age_hours failed';
  end if;
  if public.market_unit_economics_calc(a, pt, 1406, true)->>'status' <> 'ok' then
    raise exception 'releasing USD must not change EUR';
  end if;

  perform pg_temp.quote_row(a, 'uid-l80-a', 'USD', 900, 400, interval '30 seconds');
  eco := public.market_unit_economics_calc(a, pt, 1343, true, 'USD');
  if eco->>'status' <> 'below_minimum' or (eco->>'min_price_cents')::int <> 1344 then
    raise exception 'USD direct quote 1343 vector failed: %', eco;
  end if;
  eco := public.market_unit_economics_calc(a, pt, 1344, true, 'USD');
  if eco->>'status' <> 'ok' or (eco->>'cost_cents')::int <> 900 or (eco->>'shipping_charged_cents')::int <> 400
     or (eco->>'fee_cents')::int <> 56 or eco->>'cost_source' <> 'provider'
     or (eco->'fx_buffer_bps') <> 'null'::jsonb then
    raise exception 'USD direct quote 1344 vector failed: %', eco;
  end if;
  if public.market_unit_economics_calc(a, pt, 1406, true)->>'status' <> 'currency_mismatch' then
    raise exception 'a EUR price must not use a USD-only quote';
  end if;
  perform pg_temp.quote_row(a, 'uid-l80-a', 'EUR', 1000, 500, interval '10 seconds');
  if public.market_unit_economics_calc(a, pt, 1406, true)->>'status' <> 'ok' then
    raise exception 'a newer EUR quote must restore EUR';
  end if;
  if public.market_unit_economics_calc(a, pt, 1572, true, 'USD')->>'cost_source' <> 'converted' then
    raise exception 'without a current USD quote the EUR quote must be converted';
  end if;

  insert into public.market_variant_prices (market_id, variant_id, currency, price_cents, state, activated_at)
  values (pt, a, 'USD', 2000, 'active', now());
  perform pg_temp.expect(format(
    $q$insert into public.market_variant_prices (market_id, variant_id, currency, price_cents, state, activated_at)
       values (%L, %L, 'USD', 2100, 'active', now())$q$, pt, a), 'duplicate key');
  perform pg_temp.expect(format(
    $q$insert into public.market_variant_prices (market_id, variant_id, currency, price_cents, state, activated_at)
       values (%L, %L, 'EUR', 1500, 'active', now())$q$, pt, a), 'duplicate key');
  select count(*) into cnt from public.market_variant_prices where market_id = pt and variant_id = a and state = 'active';
  if cnt <> 2 then raise exception 'EUR and USD active prices must coexist, got %', cnt; end if;

  if public.shop_variant_public_price(a, pt) is distinct from 1406
     or public.shop_variant_public_price(a, pt, 'EUR') is distinct from 1406
     or public.shop_variant_public_price(a, pt, 'USD') is distinct from 2000
     or public.shop_variant_public_price(b, pt, 'USD') is not null
     or public.shop_variant_public_price(a, pt, 'GBP') is not null then
    raise exception 'public price per currency failed';
  end if;

  got := public.shop_quote_calc(pt, 'PT', null, pg_temp.lines(a, 2));
  if got->>'status' <> 'ok' or got->>'currency' <> 'EUR' or (got->>'subtotalCents')::bigint <> 2812
     or (got->>'shippingCents')::bigint <> 1000 or (got->>'totalCents')::bigint <> 3812 then
    raise exception 'EUR quote must be unchanged: %', got;
  end if;
  got := public.shop_quote_calc(pt, 'PT', null, pg_temp.lines(a, 2), 'USD');
  if got->>'status' <> 'ok' or got->>'currency' <> 'USD' or (got->>'subtotalCents')::bigint <> 4000
     or (got->>'shippingCents')::bigint <> 1122 or (got->>'totalCents')::bigint <> 5122
     or got->'paymentMethods' <> '["card"]'::jsonb then
    raise exception 'USD quote failed: %', got;
  end if;
  got := public.shop_quote_calc(pt, 'PT', null, pg_temp.lines(b, 1), 'USD');
  if got->>'status' <> 'blocked' or got->'blockers' <> '["price_unavailable"]'::jsonb then
    raise exception 'a variant without a USD price must block in USD: %', got;
  end if;
  got := public.shop_quote_calc(pt, 'PT', null, pg_temp.lines(a, 1), 'GBP');
  if got->>'status' <> 'blocked' or got->'blockers' <> '["currency_not_released"]'::jsonb
     or got->'currency' <> 'null'::jsonb then
    raise exception 'an inactive currency must block the quote: %', got;
  end if;
  perform pg_temp.as_role('anon');
  got := public.shop_quote(pt, 'PT', null, pg_temp.lines(a, 1), 'USD');
  perform pg_temp.owner();
  if got->>'status' <> 'ok' or got->>'currency' <> 'USD' or (got->'lines'->0->>'unitPriceCents')::int <> 2000 then
    raise exception 'public USD quote failed: %', got;
  end if;
  perform pg_temp.as_role('anon');
  got := public.shop_quote(pt, 'PT', null, pg_temp.lines(a, 1));
  perform pg_temp.owner();
  if got->>'currency' <> 'EUR' or (got->'lines'->0->>'unitPriceCents')::int <> 1406 then
    raise exception 'public EUR quote must be unchanged: %', got;
  end if;

  got := public.shop_catalog(pt, null, 24, 0, 'USD');
  if got->>'status' <> 'ok' or got->>'currency' <> 'USD' or (got->>'total')::int <> 1
     or (got->'items'->0->>'fromPriceCents')::int <> 2000 then
    raise exception 'USD catalog failed: %', got;
  end if;
  got := public.shop_catalog(pt, null, 24, 0);
  if got->>'currency' <> 'EUR' or (got->>'total')::int < 2 then
    raise exception 'EUR catalog must be unchanged: %', got;
  end if;
  perform pg_temp.expect(format('select public.shop_catalog(%L, null, 24, 0, %L)', pt, 'GBP'), 'currency_not_released');
  got := public.shop_product(pt, prod_a, 'USD');
  if got->>'status' <> 'ok' or got->>'currency' <> 'USD'
     or not exists (select 1 from jsonb_array_elements(got->'product'->'variants') e where (e->>'priceCents')::int = 2000) then
    raise exception 'USD product failed: %', got;
  end if;
  got := public.shop_product(pt, prod_a);
  if got->>'currency' <> 'EUR'
     or not exists (select 1 from jsonb_array_elements(got->'product'->'variants') e where (e->>'priceCents')::int = 1406) then
    raise exception 'EUR product must be unchanged: %', got;
  end if;
  perform pg_temp.expect(format('select public.shop_product(%L, %L, %L)', pt, prod_a, 'GBP'), 'currency_not_released');

  got := public.shop_cart_create(h1, pt);
  if got->>'currency' <> 'EUR' then raise exception 'default cart currency must be the market currency: %', got; end if;
  got := public.shop_cart_create(h2, pt, 'USD');
  if got->>'currency' <> 'USD' then raise exception 'USD cart failed: %', got; end if;
  perform pg_temp.expect(format('select public.shop_cart_create(%L, %L, %L)', h3, pt, 'GBP'), 'currency_not_released');
  insert into public.shop_carts (token_hash, market_id, country_code, expires_at)
  values (h4, pt, 'PT', now() + interval '1 day');
  if (select currency from public.shop_carts where token_hash = h4) <> 'EUR' then
    raise exception 'a cart inserted without currency must default to the market currency';
  end if;
  perform pg_temp.expect(format('update public.shop_carts set currency = %L where token_hash = %L', 'GBP', h4),
    'currency_not_released');
  got := public.shop_cart_add(h2, pt, a, 1);
  if got->'items'->0->>'unitPriceCents' <> '2000' or got->>'currency' <> 'USD' then
    raise exception 'USD cart must price in USD: %', got;
  end if;
  if (select i.added_price_cents from public.shop_cart_items i join public.shop_carts c on c.id = i.cart_id
       where c.token_hash = h2 and i.variant_id = a) <> 2000 then
    raise exception 'the added price snapshot must be in the cart currency';
  end if;
  perform pg_temp.expect(format('select public.shop_cart_add(%L, %L, %L, 1)', h2, pt, b), 'item_unavailable');
  perform public.shop_cart_add(h1, pt, a, 1);
  rv := pg_temp.rev(h1);
  got := public.shop_cart_set_currency(h1, 'USD');
  if got->>'currency' <> 'USD' or got->'items'->0->>'unitPriceCents' <> '2000' or pg_temp.rev(h1) <= rv then
    raise exception 'changing the cart currency must re-price and bump the revision: %', got;
  end if;
  got := public.shop_cart_set_currency(h1, 'EUR');
  if got->>'currency' <> 'EUR' or got->'items'->0->>'unitPriceCents' <> '1406' then
    raise exception 'back to EUR failed: %', got;
  end if;
  perform pg_temp.expect(format('select public.shop_cart_set_currency(%L, %L)', h1, 'GBP'), 'currency_not_released');
  perform pg_temp.expect(format('select public.shop_cart_set_currency(%L, %L)', h1, 'usd1'), 'currency_not_released');

  rv := pg_temp.rev(h2);
  got := public.shop_checkout_begin(h2, rv, 'l80-usd', ship, cust, terms, true);
  if got->>'status' <> 'ok' or (got->>'replayed')::boolean then
    raise exception 'USD checkout failed: %', got;
  end if;
  select * into co from public.shop_checkouts where id = (got->>'checkoutId')::uuid;
  if co.currency <> 'USD' or co.subtotal_cents <> 2000 or co.shipping_cents <> 561 or co.total_cents <> 2561 then
    raise exception 'USD checkout row differs: %', to_jsonb(co);
  end if;
  select count(*) into cnt from public.payment_sessions ps
   where ps.checkout_id = co.id and ps.kind = 'checkout' and ps.currency = 'USD' and ps.amount_cents = 2561
     and ps.allowed_methods = array['card']::text[];
  if cnt <> 1 then raise exception 'the payment session must carry the USD total and only card'; end if;
  got := public.shop_checkout_begin(h2, rv, 'l80-usd', ship, cust, terms, true);
  if not (got->>'replayed')::boolean then raise exception 'same key must replay'; end if;

  rv := pg_temp.rev(h1);
  got := public.shop_checkout_begin(h1, rv, 'l80-eur', ship, cust, terms, true);
  select * into co from public.shop_checkouts where id = (got->>'checkoutId')::uuid;
  if co.currency <> 'EUR' or co.total_cents <> 1906 then
    raise exception 'EUR checkout must be unchanged: %', to_jsonb(co);
  end if;
  perform pg_temp.expect(
    format($q$insert into public.shop_checkouts (cart_id, market_id, currency, lines, subtotal_cents, shipping_cents, tax_cents,
              tax_included, total_cents, ship_to, customer_email, customer_name, locale, terms_version_id, terms_accepted_at,
              idempotency_key, expires_at)
            select c.id, c.market_id, 'EUR', k.lines, k.subtotal_cents, k.shipping_cents, 0, false, k.total_cents, k.ship_to,
                   k.customer_email, k.customer_name, k.locale, k.terms_version_id, now(), 'l80-cart-cur', now() + interval '30 minutes'
              from public.shop_carts c, public.shop_checkouts k
             where c.token_hash = %L and k.idempotency_key = 'l80-usd'$q$, h2),
    'checkout_record_invalid');

  got := public.shop_cart_create(h5, pt, 'USD');
  perform public.shop_cart_add(h5, pt, a, 1);
  rv := pg_temp.rev(h5);
  update public.market_settings set fx_buffer_bps = null;
  perform pg_temp.expect(
    format('select public.shop_checkout_begin(%L, %s, %L, %L, %L, %L, true)', h5, rv, 'l80-nobuf', ship, cust, terms),
    'checkout_blocked');
  update public.market_settings set fx_buffer_bps = 200, multi_currency_ready = false;
  perform pg_temp.expect(
    format('select public.shop_checkout_begin(%L, %s, %L, %L, %L, %L, true)', h5, rv, 'l80-notready', ship, cust, terms),
    'checkout_blocked');
  update public.market_settings set multi_currency_ready = true;
  update public.currencies set active = false where code = 'USD';
  perform pg_temp.expect(
    format('select public.shop_checkout_begin(%L, %s, %L, %L, %L, %L, true)', h5, rv, 'l80-released', ship, cust, terms),
    'currency_not_released');
  update public.currencies set active = true where code = 'USD';
  select count(*) into cnt from public.shop_checkouts where idempotency_key in ('l80-nobuf', 'l80-notready', 'l80-released');
  if cnt <> 0 then raise exception 'a blocked checkout must leave no row'; end if;
  got := public.shop_checkout_begin(h5, rv, 'l80-usd-2', ship, cust, terms, true);
  if got->>'status' <> 'ok' then raise exception 'USD checkout must work again once released: %', got; end if;

  perform pg_temp.as_user(gen_random_uuid());
  perform pg_temp.expect('select public.payment_method_fee_currency_set(''card'', ''USD'', 160, 30, null)', 'forbidden');
  perform pg_temp.expect('select public.market_fx_buffer_set(100, ''r'')', 'forbidden');
  perform pg_temp.expect(format('select public.market_price_set(%L, %L, 1000, null, %L)', pt, a, 'USD'), 'forbidden');
  perform pg_temp.expect(format('select public.market_unit_economics(%L, %L, 1000, false, %L)', a, pt, 'USD'), 'forbidden');
  perform pg_temp.expect('select public.shop_cart_set_currency(''\x00''::bytea, ''USD'')', 'permission denied');
  perform pg_temp.expect('select public.payment_method_fee_resolve(''card'', ''USD'')', 'permission denied');
  perform pg_temp.expect('select public.market_fx_convert_cents(1, 1, 0, true)', 'permission denied');
  perform pg_temp.expect(format('select public.market_unit_economics_calc(%L, %L, 1, true, %L)', a, pt, 'USD'), 'permission denied');
  perform pg_temp.expect('update public.payment_method_fees set fee_bps = 1', 'permission denied');
  perform pg_temp.owner();
  perform pg_temp.as_role('anon');
  perform pg_temp.expect(format('select public.shop_cart_create(%L, %L, %L)', h3, pt, 'USD'), 'permission denied');
  perform pg_temp.expect(format('select public.shop_quote_calc(%L, %L, null, %L::jsonb, %L)', pt, 'PT', '[]', 'USD'), 'permission denied');
  perform pg_temp.owner();

  perform pg_temp.as_user(admin_id);
  perform pg_temp.expect('select public.payment_method_fee_currency_set(''card'', ''USD'', 160, 30, null)', 'version_conflict');
  perform pg_temp.expect('select public.payment_method_fee_currency_set(''card'', ''USD'', 160, 30, 9)', 'version_conflict');
  perform pg_temp.expect('select public.payment_method_fee_currency_set(''card'', ''EUR'', 160, 30, null)', 'setting_invalid');
  perform pg_temp.expect('select public.payment_method_fee_currency_set(''mb_way'', ''USD'', 1, 1, null)', 'setting_invalid');
  perform pg_temp.expect('select public.payment_method_fee_currency_set(''nope'', ''USD'', 1, 1, null)', 'payment_method_not_found');
  perform pg_temp.expect('select public.payment_method_fee_currency_set(''card'', ''US'', 1, 1, null)', 'setting_invalid');
  perform pg_temp.expect('select public.payment_method_fee_currency_set(''card'', ''USD'', 10001, 1, 1)', 'setting_invalid');
  perform public.payment_method_fee_currency_set('card', 'USD', 160, 30, 1);
  perform public.payment_method_fee_currency_set('card', 'USD', 150, 30, 2);
  perform public.payment_method_fee_currency_set('card', 'GBP', 150, 30, null);
  perform pg_temp.owner();
  select count(*) into cnt from public.payment_method_fee_log
   where method = 'card' and new_fee_currency = 'USD' and new_fee_bps in (160, 150);
  if cnt <> 2 then raise exception 'every per-currency fee change must be logged, got %', cnt; end if;
  if (select version from public.payment_method_fees where method = 'card' and currency = 'USD') <> 3 then
    raise exception 'the fee version must advance';
  end if;
  perform pg_temp.expect('delete from public.payment_method_fees', 'forbidden');
  perform pg_temp.expect('truncate public.payment_method_fees', 'forbidden');
  perform pg_temp.expect('insert into public.payment_method_fees (method, currency, fee_bps, fee_fixed_cents) values (''mb_way'', ''GBP'', 1, 1)',
    'new row for relation');
  if public.market_unit_economics_calc(a, pt, 1572, true, 'USD')->>'status' <> 'ok' then
    raise exception 'USD economics must be unchanged after restoring the fee';
  end if;

  perform pg_temp.as_user(admin_id);
  perform pg_temp.expect('select public.market_fx_buffer_set(100, '''')', 'reason_required');
  perform pg_temp.expect('select public.market_fx_buffer_set(10001, ''r'')', 'setting_invalid');
  perform pg_temp.expect('select public.market_fx_buffer_set(null, ''r'')', 'setting_invalid');
  perform public.market_fx_buffer_set(150, 'l80 test');
  perform public.market_fx_buffer_set(200, 'l80 restore');
  perform pg_temp.owner();
  if (select fx_buffer_bps from public.market_settings) <> 200 then raise exception 'buffer must be 200'; end if;
  select count(*) into cnt from public.shop_economics_log
   where field = 'fx_buffer_bps' and old_value = 200 and new_value = 150 and reason = 'l80 test';
  if cnt <> 1 then raise exception 'the buffer change must be logged'; end if;

  perform pg_temp.as_user(admin_id);
  d_b := public.market_price_set(pt, b, 1500, null, 'USD');
  if (select currency from public.market_variant_prices where id = d_b) <> 'USD' then
    raise exception 'the draft must be in USD';
  end if;
  perform pg_temp.expect(format('select public.market_price_set(%L, %L, 1600, null, %L)', pt, b, 'USD'), 'version_conflict');
  perform pg_temp.expect(format('select public.market_price_set(%L, %L, 1600, 1, %L)', pt, b, 'ZZZ'), 'setting_invalid');
  perform pg_temp.expect(format('select public.market_price_activate(%L, 1)', d_b), 'margin_below_minimum');
  perform public.market_price_set(pt, b, 2600, 1, 'USD');
  eco := public.market_price_activate(d_b, 2);
  if eco->>'status' <> 'ok' or eco->>'currency' <> 'USD' then raise exception 'USD activation failed: %', eco; end if;
  perform pg_temp.owner();
  select count(*) into cnt from public.market_variant_prices where market_id = pt and variant_id = b and state = 'active';
  if cnt <> 2 then raise exception 'EUR and USD must both stay active for b, got %', cnt; end if;
  if not exists (select 1 from public.market_variant_price_log where price_id = d_b and event = 'activate' and currency = 'USD') then
    raise exception 'the USD activation must be logged in USD';
  end if;
  perform pg_temp.as_user(admin_id);
  perform public.market_price_set(pt, b, 1900, null);
  perform pg_temp.owner();
  if (select count(*) from public.market_variant_prices where market_id = pt and variant_id = b and state = 'draft') <> 1 then
    raise exception 'the 4-argument market_price_set must create a draft in the market currency';
  end if;
  if exists (select 1 from public.market_variant_prices where market_id = pt and variant_id = b and state = 'draft' and currency <> 'EUR') then
    raise exception 'the 4-argument market_price_set must use the market currency';
  end if;

  update public.currencies set active = false where code = 'USD';
  perform public.market_active_prices_gate(pt, false);
  update public.currencies set active = true where code = 'USD';

  raise notice 'L80 passed';
end $$;

rollback;
