-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L31.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY)
-- Needs the migrations up to 20270105000100 (incl. 20270105000050), the seeded PT market, the gelato provider and two active authorial variations of distinct products.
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
  a uuid; b uuid;
  pt uuid := (select id from public.markets where country_code = 'PT');
  h1 bytea := decode(repeat('11', 32), 'hex');
  h2 bytea := decode(repeat('22', 32), 'hex');
  h3 bytea := decode(repeat('44', 32), 'hex');
  rv int;
  st text;
  ship jsonb := '{"name":"Ana","line1":"Rua 1","city":"Lisboa","postalCode":"1000-001","country":"PT"}';
  cust jsonb := '{"email":"Ana@Example.pt","name":"Ana"}';
  terms uuid;
  got jsonb;
  again jsonb;
  co public.shop_checkouts;
  cnt int;
begin
  if cardinality(vs) < 2 or pt is null then
    raise exception 'needs two active authorial variations of distinct products and the seeded PT market';
  end if;
  a := vs[1]; b := vs[2];

  update public.product_variants set supply = 'external' where id in (a, b);
  update public.pod_providers set active = true, environment = 'production' where code = 'gelato';
  update public.payment_method_catalog set fee_bps = 150, fee_fixed_cents = 25, fee_currency = 'EUR' where code = 'card';
  update public.markets
     set tax_mode = 'not_collected', duty_mode = 'dap', shipping_mode = 'quoted',
         offers = '{authorial}',
         state = 'pilot', locales = '{pt-BR}', default_locale = 'pt-BR'
   where id = pt;
  update public.shop_margin_floors set min_cents = 352 where currency = 'EUR';
  insert into public.market_payment_methods (market_id, method, enabled) values (pt, 'card', true);
  perform pg_temp.mk(a, 'uid-l31-a');
  perform pg_temp.mk(b, 'uid-l31-b');
  update public.shop_settings set max_quantity_per_item = 10, max_cart_lines = 20;
  insert into public.market_variant_prices (market_id, variant_id, currency, price_cents, state, activated_at)
  values (pt, a, 'EUR', 1406, 'active', now()), (pt, b, 'EUR', 1900, 'active', now());
  insert into public.legal_document_versions (kind, locale, version_label, content_hash)
  values ('terms', 'pt-BR', 'l31-v1', repeat('a', 64)) returning id into terms;

  -- grants
  perform pg_temp.as_role('anon');
  perform pg_temp.expect('select public.shop_checkout_attach(gen_random_uuid())', 'permission denied');
  perform pg_temp.expect('select public.shop_checkouts_expire_due(10)', 'permission denied');
  perform pg_temp.as_role('authenticated');
  perform pg_temp.expect('select public.shop_checkout_attach(gen_random_uuid())', 'permission denied');
  perform pg_temp.expect('select public.shop_checkouts_expire_due(10)', 'permission denied');
  perform pg_temp.expect(
    format('select public.shop_checkout_begin(%L, 1, %L, %L, %L, %L, true)', h1, 'k', ship, cust, terms), 'permission denied');
  perform pg_temp.as_role('service_role');
  perform pg_temp.expect('select public.shop_checkout_view(gen_random_uuid())', 'permission denied');
  perform pg_temp.expect('select public.shop_checkout_expire_one(gen_random_uuid())', 'permission denied');
  perform pg_temp.expect('select public.shop_checkouts_expire_due(0)', 'checkout_sweep_invalid');

  -- cart
  perform public.shop_cart_create(h1, pt);
  perform pg_temp.expect(
    format('select public.shop_checkout_begin(%L, %s, %L, %L, %L, %L, true)', h1, pg_temp.rev(h1), 'k-empty', ship, cust, terms),
    'cart_empty');
  perform public.shop_cart_add(h1, pt, a, 2);
  perform public.shop_cart_add(h1, pt, b, 1);
  rv := pg_temp.rev(h1);

  -- refusals
  perform pg_temp.expect(
    format('select public.shop_checkout_begin(%L, %s, %L, %L, %L, %L, false)', h1, rv, 'k-t', ship, cust, terms), 'terms_not_accepted');
  perform pg_temp.expect(
    format('select public.shop_checkout_begin(%L, %s, %L, %L, %L, %L, true)', h1, rv - 1, 'k-r', ship, cust, terms), 'cart_changed');
  perform pg_temp.expect(
    format('select public.shop_checkout_begin(%L, %s, %L, %L, %L, true)', h1, rv, 'k-t2', ship, cust), 'terms_not_accepted');
  perform pg_temp.expect(
    format('select public.shop_checkout_begin(%L, %s, %L, %L, %L, %L, true)', h1, rv, 'k-d', ship || '{"country":"GB"}', cust, terms),
    'destination_not_served');
  perform pg_temp.expect(
    format('select public.shop_checkout_begin(%L, %s, %L, %L, %L, %L, true)', h1, rv, 'k-g', ship || '{"region":"Norte"}', cust, terms),
    'destination_not_served');
  perform pg_temp.expect(
    format('select public.shop_checkout_begin(%L, %s, %L, %L, %L, %L, true)', h1, rv, 'k-s', '{"name":"Ana"}'::jsonb, cust, terms),
    'checkout_ship_to_invalid');
  perform pg_temp.expect(
    format('select public.shop_checkout_begin(%L, %s, %L, %L, %L, %L, true)', h1, rv, 'k-cc', ship || jsonb_build_object('line1', E'Rua\n1'), cust, terms),
    'checkout_ship_to_invalid');
  perform pg_temp.expect(
    format('select public.shop_checkout_begin(%L, %s, %L, %L, %L, %L, true)', h1, rv, 'k-c', ship, '{"email":"x","name":"A"}'::jsonb, terms),
    'checkout_customer_invalid');
  perform pg_temp.expect(
    format('select public.shop_checkout_begin(%L, %s, %L, %L, %L, %L, true)', h1, rv, 'k-cn', ship, jsonb_build_object('email', 'a@b.pt', 'name', E'A\tB'), terms),
    'checkout_customer_invalid');
  perform pg_temp.expect(
    format('select public.shop_checkout_begin(%L, %s, %L, %L, %L, %L, true)', h1, rv, 'k-l', ship, cust, gen_random_uuid()),
    'legal_version_invalid');
  perform pg_temp.expect(
    format('select public.shop_checkout_begin(%L, 1, %L, %L, %L, %L, true)', h2, 'k-n', ship, cust, terms), 'cart_not_found');
  perform pg_temp.owner();
  update public.shop_settings set store_paused = true;
  perform pg_temp.as_role('service_role');
  perform pg_temp.expect(
    format('select public.shop_checkout_begin(%L, %s, %L, %L, %L, %L, true)', h1, rv, 'k-p', ship, cust, terms), 'store_paused');
  perform pg_temp.owner();
  update public.shop_settings set store_paused = false;
  update public.markets set state = 'closed' where id = pt;
  perform pg_temp.as_role('service_role');
  perform pg_temp.expect(
    format('select public.shop_checkout_begin(%L, %s, %L, %L, %L, %L, true)', h1, rv, 'k-m', ship, cust, terms), 'market_not_open');
  perform pg_temp.owner();
  update public.markets set state = 'pilot' where id = pt;
  perform pg_temp.as_role('service_role');

  -- begin: server totals, immutable snapshot, session of the same total
  got := public.shop_checkout_begin(h1, rv, 'k-1', ship, cust, terms, true, decode(repeat('33', 32), 'hex'));
  if got->>'status' <> 'ok' or (got->>'replayed')::boolean or got->>'state' <> 'created'
     or got->>'sessionState' <> 'created' or got->>'customerEmail' <> 'ana@example.pt'
     or got->'staleExternalIds' <> '[]'::jsonb then
    raise exception 'unexpected begin answer: %', got;
  end if;
  if (got->>'subtotalCents')::bigint <> 2 * 1406 + 1900
     or (got->>'totalCents')::bigint <> (got->>'subtotalCents')::bigint + (got->>'shippingCents')::bigint
     or (got->>'taxCents')::bigint <> 0 or jsonb_array_length(got->'lines') <> 2 then
    raise exception 'totals must be recomputed by the server: %', got;
  end if;
  perform pg_temp.owner();
  select * into co from public.shop_checkouts where id = (got->>'checkoutId')::uuid;
  if co.total_cents <> (got->>'totalCents')::bigint or co.market_id <> pt or co.terms_version_id <> terms
     or co.expires_at <= now() or co.request_hash is null
     or exists (select 1 from jsonb_array_elements(co.lines) e where e->>'priceRowId' is null) then
    raise exception 'checkout row differs from the answer';
  end if;
  select count(*) into cnt from public.payment_sessions ps
   where ps.checkout_id = co.id and ps.kind = 'checkout' and ps.state = 'created'
     and ps.amount_cents = co.total_cents and ps.currency = co.currency and ps.expires_at = co.expires_at;
  if cnt <> 1 then raise exception 'exactly one matching created session expected'; end if;
  perform pg_temp.expect(format('update public.shop_checkouts set total_cents = 1 where id = %L', co.id), 'checkout_immutable');
  perform pg_temp.as_role('service_role');

  -- idempotent replay: same key and input returns the stored rows; other input is a conflict
  again := public.shop_checkout_begin(h1, rv, 'k-1', ship, cust, terms, true);
  if (again->>'replayed')::boolean is not true or again->>'checkoutId' <> got->>'checkoutId'
     or again->>'totalCents' <> got->>'totalCents' or again->>'sessionId' <> got->>'sessionId' then
    raise exception 'replay must return the stored checkout: %', again;
  end if;
  perform pg_temp.expect(
    format('select public.shop_checkout_begin(%L, %s, %L, %L, %L, %L, true)', h1, rv, 'k-1', ship || '{"line1":"Rua 2"}', cust, terms),
    'checkout_idempotency_conflict');
  again := public.shop_checkout_begin(h1, rv, 'k-1b', ship, cust, terms, true);
  if again->>'checkoutId' <> got->>'checkoutId' or (again->>'replayed')::boolean is not true then
    raise exception 'an identical open checkout must be reused: %', again;
  end if;
  perform pg_temp.owner();
  select count(*) into cnt from public.shop_checkouts where idempotency_key in ('k-1', 'k-1b');
  if cnt <> 1 then raise exception 'one checkout per cart and input'; end if;
  perform pg_temp.as_role('service_role');

  -- attach
  perform pg_temp.expect(format('select public.shop_checkout_attach(%L, '''')', got->>'checkoutId'), 'gateway_record_invalid');
  perform pg_temp.expect('select public.shop_checkout_attach(gen_random_uuid(), ''cs_test_1'')', 'checkout_not_found');
  again := public.shop_checkout_attach((got->>'checkoutId')::uuid, 'cs_test_1');
  if again->>'state' <> 'awaiting_payment' or again->>'sessionState' <> 'open' or again->>'sessionExternalId' <> 'cs_test_1' then
    raise exception 'attach must open the session and await payment: %', again;
  end if;
  again := public.shop_checkout_attach((got->>'checkoutId')::uuid, 'cs_test_1');
  if again->>'state' <> 'awaiting_payment' then raise exception 'attach must be repeatable'; end if;
  perform pg_temp.expect(format('select public.shop_checkout_attach(%L, ''cs_test_2'')', got->>'checkoutId'), 'gateway_record_invalid');

  -- a changed cart expires the open checkout and reports its gateway session
  perform public.shop_cart_add(h1, pt, a, 1);
  rv := pg_temp.rev(h1);
  again := public.shop_checkout_begin(h1, rv, 'k-2', ship, cust, terms, true);
  if again->>'checkoutId' = got->>'checkoutId' or again->'staleExternalIds' <> '["cs_test_1"]'::jsonb then
    raise exception 'the old checkout must be expired and reported: %', again;
  end if;
  perform pg_temp.owner();
  select state into st from public.shop_checkouts where id = (got->>'checkoutId')::uuid;
  if st <> 'expired' then raise exception 'old checkout must be expired, got %', st; end if;
  select count(*) into cnt from public.payment_sessions where checkout_id = (got->>'checkoutId')::uuid and state = 'expired';
  if cnt <> 1 then raise exception 'old session must be expired'; end if;
  perform pg_temp.as_role('service_role');

  -- a definitive gateway rejection fails the session and the checkout
  got := public.shop_checkout_attach((again->>'checkoutId')::uuid, null, true);
  if got->>'state' <> 'failed' or got->>'sessionState' <> 'failed' then
    raise exception 'a failed attach must fail the checkout: %', got;
  end if;

  -- a session in processing blocks a new checkout
  again := public.shop_checkout_begin(h1, rv, 'k-3', ship, cust, terms, true);
  perform public.shop_checkout_attach((again->>'checkoutId')::uuid, 'cs_test_3');
  perform pg_temp.owner();
  update public.payment_sessions set state = 'processing' where checkout_id = (again->>'checkoutId')::uuid;
  perform pg_temp.as_role('service_role');
  perform pg_temp.expect(
    format('select public.shop_checkout_begin(%L, %s, %L, %L, %L, %L, true)', h1, rv, 'k-4', ship || '{"line1":"Rua 3"}', cust, terms),
    'checkout_in_progress');

  -- expiry sweep: due open checkouts expire, processing ones stay
  perform pg_temp.owner();
  alter table public.shop_checkouts disable trigger shop_checkouts_b_guard_trg;
  update public.shop_checkouts set created_at = now() - interval '1 hour', expires_at = now() - interval '1 minute' where id = (again->>'checkoutId')::uuid;
  alter table public.shop_checkouts enable trigger shop_checkouts_b_guard_trg;
  perform pg_temp.as_role('service_role');
  if public.shop_checkouts_expire_due(100) <> 0 then raise exception 'processing checkout must not expire'; end if;
  perform pg_temp.owner();
  update public.payment_sessions set state = 'open' where checkout_id = (again->>'checkoutId')::uuid;
  perform pg_temp.as_role('service_role');
  if public.shop_checkouts_expire_due(100) <> 1 then raise exception 'one due checkout must expire'; end if;
  perform pg_temp.owner();
  select state into st from public.shop_checkouts where id = (again->>'checkoutId')::uuid;
  if st <> 'expired' then raise exception 'swept checkout must be expired, got %', st; end if;
  perform pg_temp.as_role('service_role');

  -- a key used by another cart
  perform public.shop_cart_create(h2, pt);
  perform public.shop_cart_add(h2, pt, b, 1);
  perform pg_temp.expect(
    format('select public.shop_checkout_begin(%L, %s, %L, %L, %L, %L, true)', h2, pg_temp.rev(h2), 'k-1', ship, cust, terms),
    'checkout_idempotency_conflict');

  -- global daily cap, enabled explicitly (off by default): expired and failed checkouts do not count; another cart's open one does
  perform pg_temp.owner();
  update public.shop_settings set weekly_order_cap_active = true, daily_order_cap = 1;
  perform pg_temp.as_role('service_role');
  got := public.shop_checkout_begin(h2, pg_temp.rev(h2), 'k-5', ship, cust, terms, true);
  if got->>'status' <> 'ok' then raise exception 'expired and failed checkouts must not count against the cap: %', got; end if;
  perform public.shop_cart_create(h3, pt);
  perform public.shop_cart_add(h3, pt, b, 1);
  got := public.shop_checkout_begin(h3, pg_temp.rev(h3), 'k-7', ship, cust, terms, true);
  if got->>'status' <> 'cap_reached' then raise exception 'cap must answer cap_reached: %', got; end if;
  perform pg_temp.owner();
  select count(*) into cnt from public.shop_checkouts where idempotency_key = 'k-7';
  if cnt <> 0 then raise exception 'no checkout may exist at the cap'; end if;
end $$;

rollback;
