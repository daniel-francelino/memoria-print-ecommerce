-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L96.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY, superuser)
-- Needs migrations up to 20270211000200, the seeded PT and GB markets, the gelato provider, one active authorial product with exactly 3 variations and 18 other active authorial variations.
-- The test switches variations to external supply with triggers bypassed (session_replication_role), only inside this rolled-back transaction.
-- Covers the derived previous price (shop_variant_previous_price), the activated_at guard, the grants, the card/product JSON and that the charged price is untouched.
begin;
alter table public.shop_checkouts disable trigger shop_checkouts_a_account_trg;

create function pg_temp.ok(p_ok boolean, p_what text) returns void
language plpgsql as $$
begin
  if p_ok is not true then
    raise exception 'assertion failed: %', p_what;
  end if;
end $$;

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

create function pg_temp.hist(p_market uuid, p_variant uuid, p_currency text, p_price int, p_from_days numeric, p_to_days numeric)
returns void
language plpgsql as $$
begin
  perform set_config('session_replication_role', 'replica', true);
  insert into public.market_variant_prices (market_id, variant_id, currency, price_cents, state, activated_at, retired_at)
  values (p_market, p_variant, p_currency, p_price,
          case when p_to_days is null then 'active' else 'retired' end,
          now() - make_interval(secs => p_from_days * 86400),
          case when p_to_days is null then null else now() - make_interval(secs => p_to_days * 86400) end);
  perform set_config('session_replication_role', 'origin', true);
end $$;

create function pg_temp.prev(p_market uuid, p_variant uuid, p_currency text default 'EUR', p_at timestamptz default null)
returns int
language sql as $$
  select public.shop_variant_previous_price(p_variant, p_market, p_currency, coalesce(p_at, now()))
$$;

create function pg_temp.set_public_start(p_market uuid, p_at timestamptz) returns void
language plpgsql as $$
begin
  perform set_config('session_replication_role', 'replica', true);
  update public.market_state_log set created_at = p_at where market_id = p_market and to_state in ('pilot', 'open');
  perform set_config('session_replication_role', 'origin', true);
end $$;

create function pg_temp.lines(p_variant uuid, p_qty int) returns jsonb
language sql as $$
  select jsonb_build_array(jsonb_build_object('variantId', p_variant, 'quantity', p_qty))
$$;

do $$
declare
  multi uuid;
  mv uuid[];
  solo uuid[];
  pt uuid := (select id from public.markets where country_code = 'PT');
  gb uuid := (select id from public.markets where country_code = 'GB');
  v uuid[] := '{}';
  i int;
  got jsonb;
  item jsonb;
  prod jsonb;
  a_at timestamptz;
  q_a jsonb; q_b jsonb;
  e_a jsonb; e_b jsonb;
  c_a jsonb; c_b jsonb;
  pub_a int; pub_b int;
  h1 bytea := decode(repeat('a1', 32), 'hex');
  h2 bytea := decode(repeat('a2', 32), 'hex');
  d uuid;
  prod_id uuid;
  denied boolean;
begin
  select pv.product_id into multi from public.product_variants pv join public.products pr on pr.id = pv.product_id
   where pv.status = 'active' and pr.status = 'active' and pr.offer = 'authorial'
   group by pv.product_id having count(*) = 3
      and count(*) = (select count(*) from public.product_variants x where x.product_id = pv.product_id and x.status = 'active')
   limit 1;
  select array_agg(id order by id) into mv from public.product_variants where product_id = multi and status = 'active';
  select array_agg(x.id order by x.rn, x.id) into solo from (
    select y.id, y.rn from (
      select pv.id, row_number() over (partition by pv.product_id order by pv.id) as rn
        from public.product_variants pv join public.products pr on pr.id = pv.product_id
       where pv.status = 'active' and pr.status = 'active' and pr.offer = 'authorial' and pv.product_id <> multi) y
     order by y.rn, y.id limit 18) x;
  if pt is null or gb is null or multi is null or cardinality(solo) < 18 then
    raise exception 'needs PT and GB markets, a product with 3 active variations and 18 other active authorial variations';
  end if;

  perform set_config('session_replication_role', 'replica', true);
  update public.product_variants set supply = 'external' where id = any (solo || mv);
  perform set_config('session_replication_role', 'origin', true);
  update public.pod_providers set active = true, environment = 'production' where code = 'gelato';
  update public.payment_method_catalog set fee_bps = 150, fee_fixed_cents = 25, fee_currency = 'EUR' where code = 'card';
  update public.markets
     set tax_mode = 'not_collected', duty_mode = 'dap', shipping_mode = 'quoted', offers = '{authorial}',
         state = 'pilot', locales = '{pt-BR}', default_locale = 'pt-BR'
   where id = pt;
  perform set_config('session_replication_role', 'replica', true);
  delete from public.market_state_log where market_id = pt;
  insert into public.market_state_log (market_id, from_state, to_state, reason, created_at)
  values (pt, null, 'closed', 'l96 seed', now() - interval '500 days'),
         (pt, 'closed', 'pilot', 'l96', now() - interval '400 days');
  perform set_config('session_replication_role', 'origin', true);
  update public.shop_settings set previous_price_display = true;
  update public.shop_margin_floors set min_cents = 352 where currency = 'EUR';
  insert into public.market_payment_methods (market_id, method, enabled) values (pt, 'card', true);
  update public.shop_settings set max_quantity_per_item = 10, max_cart_lines = 20;
  for i in 1 .. 18 loop
    perform pg_temp.mk(solo[i], 'uid-l96-s' || i);
  end loop;
  for i in 1 .. 3 loop
    perform pg_temp.mk(mv[i], 'uid-l96-m' || i);
  end loop;

  -- 1. 30 for long, then 24.99 -> 30.00
  perform pg_temp.hist(pt, solo[1], 'EUR', 3000, 100, 5);
  perform pg_temp.hist(pt, solo[1], 'EUR', 2499, 5, null);
  perform pg_temp.ok(public.shop_variant_public_price(solo[1], pt, 'EUR') = 2499, 'fixture: variant 1 is publicly priced');
  perform pg_temp.ok(pg_temp.prev(pt, solo[1]) = 3000, '30 long then 24.99 gives 30.00');

  -- 2. 25 raised to 30 -> null
  perform pg_temp.hist(pt, solo[2], 'EUR', 2500, 100, 10);
  perform pg_temp.hist(pt, solo[2], 'EUR', 3000, 10, null);
  perform pg_temp.ok(pg_temp.prev(pt, solo[2]) is null, 'a raise shows nothing');

  -- 3. 25, 30, 24.99 -> 25
  perform pg_temp.hist(pt, solo[16], 'EUR', 2500, 100, 20);
  perform pg_temp.hist(pt, solo[16], 'EUR', 3000, 20, 5);
  perform pg_temp.hist(pt, solo[16], 'EUR', 2499, 5, null);
  perform pg_temp.ok(pg_temp.prev(pt, solo[16]) = 2500, '25, 30, 24.99 gives 25.00');

  -- 4. 25 for 40 days, 30 for 3 days, then 28 -> null
  perform pg_temp.hist(pt, solo[4], 'EUR', 2500, 43, 3);
  perform pg_temp.hist(pt, solo[4], 'EUR', 3000, 3, 1);
  perform pg_temp.hist(pt, solo[4], 'EUR', 2800, 1, null);
  perform pg_temp.ok(pg_temp.prev(pt, solo[4]) is null, 'raise then discount above the old low shows nothing');

  -- 5. 30, 24.99, back to 30, 24.99 within the window -> null
  perform pg_temp.hist(pt, solo[5], 'EUR', 3000, 100, 20);
  perform pg_temp.hist(pt, solo[5], 'EUR', 2499, 20, 15);
  perform pg_temp.hist(pt, solo[5], 'EUR', 3000, 15, 5);
  perform pg_temp.hist(pt, solo[5], 'EUR', 2499, 5, null);
  perform pg_temp.ok(pg_temp.prev(pt, solo[5]) is null, 'discount repeated inside the window shows nothing');

  -- 6. 30, 24.99, then 22 -> 24.99
  perform pg_temp.hist(pt, solo[6], 'EUR', 3000, 100, 20);
  perform pg_temp.hist(pt, solo[6], 'EUR', 2499, 20, 5);
  perform pg_temp.hist(pt, solo[6], 'EUR', 2200, 5, null);
  perform pg_temp.ok(pg_temp.prev(pt, solo[6]) = 2499, '30, 24.99, 22 gives 24.99');

  -- 7. coverage under 30 days -> null; exactly 30 days of cover -> value; one second short -> null
  perform pg_temp.hist(pt, solo[7], 'EUR', 3000, 20, 5);
  perform pg_temp.hist(pt, solo[7], 'EUR', 2499, 5, null);
  perform pg_temp.ok(pg_temp.prev(pt, solo[7]) is null, 'less than 30 days of history shows nothing');
  perform pg_temp.hist(pt, solo[8], 'EUR', 3000, 35, 5);
  perform pg_temp.hist(pt, solo[8], 'EUR', 2499, 5, null);
  perform pg_temp.ok(pg_temp.prev(pt, solo[8]) = 3000, 'exactly 30 days of cover shows the reference');
  perform pg_temp.hist(pt, solo[9], 'EUR', 3000, 35 + 1.0 / 86400, 5);
  perform pg_temp.hist(pt, solo[9], 'EUR', 2499, 5, null);
  perform pg_temp.ok(pg_temp.prev(pt, solo[9]) = 3000, 'one second more than 30 days of cover shows the reference');
  perform pg_temp.hist(pt, solo[10], 'EUR', 3000, 35 - 1.0 / 86400, 5);
  perform pg_temp.hist(pt, solo[10], 'EUR', 2499, 5, null);
  perform pg_temp.ok(pg_temp.prev(pt, solo[10]) is null, 'one second short of 30 days of cover shows nothing');

  -- 8. gap longer than 30 days -> null; gap that still leaves an overlapping row -> value
  perform pg_temp.hist(pt, solo[11], 'EUR', 3000, 100, 60);
  perform pg_temp.hist(pt, solo[11], 'EUR', 2499, 5, null);
  perform pg_temp.ok(pg_temp.prev(pt, solo[11]) is null, 'a gap covering the whole window shows nothing');
  perform pg_temp.hist(pt, solo[12], 'EUR', 3000, 100, 20);
  perform pg_temp.hist(pt, solo[12], 'EUR', 2499, 5, null);
  perform pg_temp.ok(pg_temp.prev(pt, solo[12]) = 3000, 'a gap is ignored when an earlier row overlaps the window');

  -- 9. re-activation of the same price does not reset the reduction
  perform pg_temp.hist(pt, solo[13], 'EUR', 3000, 100, 20);
  perform pg_temp.hist(pt, solo[13], 'EUR', 2499, 20, 12);
  perform pg_temp.hist(pt, solo[13], 'EUR', 2499, 10, null);
  perform pg_temp.ok(pg_temp.prev(pt, solo[13]) = 3000, 're-activating the same price keeps the run and the reference');
  perform pg_temp.ok(pg_temp.prev(pt, solo[13], 'EUR', now() + interval '9 days') = 3000, 'display limit counts from the run start (inside)');
  perform pg_temp.ok(pg_temp.prev(pt, solo[13], 'EUR', now() + interval '11 days') is null, 'display limit counts from the run start (outside)');

  -- 10. display limit boundary on variant 1 (run starts 5 days ago)
  select activated_at into a_at from public.market_variant_prices where variant_id = solo[1] and state = 'active';
  perform pg_temp.ok(pg_temp.prev(pt, solo[1], 'EUR', a_at + interval '30 days' - interval '1 second') = 3000, 'one second before the limit shows');
  perform pg_temp.ok(pg_temp.prev(pt, solo[1], 'EUR', a_at + interval '30 days') is null, 'at the limit shows nothing');
  perform pg_temp.ok(pg_temp.prev(pt, solo[1], 'EUR', a_at) = 3000, 'at the reduction shows');

  -- 11. prices applied before the market was public
  perform pg_temp.hist(pt, solo[14], 'EUR', 3000, 100, 5);
  perform pg_temp.hist(pt, solo[14], 'EUR', 2499, 5, null);
  perform pg_temp.set_public_start(pt, now() - interval '20 days');
  perform pg_temp.ok(pg_temp.prev(pt, solo[14]) is null, 'public for only 20 days shows nothing');
  perform pg_temp.ok(pg_temp.prev(pt, solo[1]) is null, 'the same holds for every variant of that market');
  perform pg_temp.set_public_start(pt, now() - interval '35 days');
  perform pg_temp.ok(pg_temp.prev(pt, solo[14]) = 3000, 'public for exactly 30 days before the reduction shows');
  perform pg_temp.set_public_start(pt, now() - interval '400 days');
  perform pg_temp.ok(pg_temp.prev(pt, solo[14]) = 3000, 'long public history shows');

  -- 12. market and currency isolation
  perform pg_temp.hist(pt, solo[15], 'EUR', 3000, 100, 5);
  perform pg_temp.hist(pt, solo[15], 'EUR', 2499, 5, null);
  perform pg_temp.hist(gb, solo[15], 'EUR', 1000, 100, 5);
  perform pg_temp.hist(gb, solo[15], 'EUR', 800, 5, null);
  perform pg_temp.hist(pt, solo[15], 'USD', 1000, 100, 5);
  perform pg_temp.hist(pt, solo[15], 'USD', 500, 5, null);
  perform pg_temp.ok(pg_temp.prev(pt, solo[15]) = 3000, 'other market and currency rows never contribute');
  perform pg_temp.ok(pg_temp.prev(gb, solo[15]) is null, 'an unpriced market shows nothing');
  perform pg_temp.ok(pg_temp.prev(pt, solo[15], 'USD') is null, 'an unreleased currency shows nothing');
  perform pg_temp.ok(pg_temp.prev(pt, solo[15], null) = 3000, 'null currency uses the market currency');
  perform pg_temp.ok(pg_temp.prev(pt, solo[15], 'eur') = 3000, 'currency is case insensitive');
  perform pg_temp.ok(public.shop_variant_previous_price(null, pt, 'EUR', now()) is null
                     and public.shop_variant_previous_price(solo[15], null, 'EUR', now()) is null
                     and public.shop_variant_previous_price(solo[15], pt, 'EUR', null) is null, 'null arguments give null');
  perform pg_temp.ok(pg_temp.prev(pt, solo[3]) is null, 'a variant without prices shows nothing');

  -- 13. the price is not public (no active price) -> null even with history
  perform pg_temp.hist(pt, solo[17], 'EUR', 3000, 100, 20);
  perform pg_temp.hist(pt, solo[17], 'EUR', 2499, 20, 5);
  perform pg_temp.ok(pg_temp.prev(pt, solo[17]) is null, 'no active row shows nothing');

  -- 14. activated_at guard
  select id into d from public.market_variant_prices where variant_id = solo[1] and state = 'active';
  perform pg_temp.expect(format('update public.market_variant_prices set activated_at = now() - interval ''200 days'' where id = %L', d), 'forbidden');
  perform pg_temp.expect(format('update public.market_variant_prices set activated_at = null where id = %L', d), 'forbidden');
  perform pg_temp.expect(format('update public.market_variant_prices set activated_at = activated_at + interval ''1 day'', state = ''retired'', retired_at = now() where id = %L', d), 'forbidden');
  perform pg_temp.expect(format('update public.market_variant_prices set activated_at = now() where id = (select id from public.market_variant_prices where variant_id = %L and state = ''retired'')', solo[1]), 'forbidden');
  insert into public.market_variant_prices (market_id, variant_id, currency, price_cents, state)
  values (pt, solo[18], 'EUR', 2000, 'draft') returning id into d;
  update public.market_variant_prices set state = 'active', activated_at = now() where id = d;
  update public.market_variant_prices set state = 'retired', retired_at = now() where id = d;
  perform pg_temp.ok((select state from public.market_variant_prices where id = d) = 'retired', 'draft activation and retire still work');
  perform pg_temp.ok(exists (select 1 from pg_indexes where indexname = 'market_variant_prices_history_idx'
                              and indexdef like '%(market_id, variant_id, currency, activated_at)%'), 'history index exists');

  -- 15. grants
  perform pg_temp.ok(not has_function_privilege('anon', 'public.shop_variant_previous_price(uuid, uuid, text, timestamptz)', 'execute')
                     and not has_function_privilege('authenticated', 'public.shop_variant_previous_price(uuid, uuid, text, timestamptz)', 'execute'),
                     'anon and authenticated cannot execute the function');
  denied := false;
  set local role anon;
  begin
    perform public.shop_variant_previous_price(solo[1], pt, 'EUR', now());
  exception when insufficient_privilege then
    denied := true;
  end;
  reset role;
  perform pg_temp.ok(denied, 'anon call is rejected');
  denied := false;
  set local role authenticated;
  begin
    perform public.shop_variant_previous_price(solo[1], pt, 'EUR', now());
  exception when insufficient_privilege then
    denied := true;
  end;
  reset role;
  perform pg_temp.ok(denied, 'authenticated call is rejected');
  perform pg_temp.ok(has_function_privilege('anon', 'public.shop_catalog(uuid, text, int, int, text, text)', 'execute')
                     and has_function_privilege('anon', 'public.shop_product(uuid, uuid, text, text)', 'execute')
                     and has_function_privilege('anon', 'public.shop_catalog(uuid, text, int, int, text)', 'execute')
                     and has_function_privilege('anon', 'public.shop_product(uuid, uuid, text)', 'execute'), 'shop readers keep their grants');
  prod_id := (select product_id from public.product_variants where id = solo[1]);
  set local role anon;
  got := public.shop_product(pt, prod_id, 'EUR', 'pt');
  reset role;
  perform pg_temp.ok(got->>'status' = 'ok', 'anon reads the product through the definer chain');

  -- 16. read models on a single-variant product (variant 1)
  got := public.shop_catalog(pt, null, 48, 0, 'EUR', 'pt');
  select e into item from jsonb_array_elements(got->'items') e
   where (e->>'id')::uuid = (select product_id from public.product_variants where id = solo[1]);
  perform pg_temp.ok((item->>'fromPriceCents')::int = 2499 and (item->>'previousPriceCents')::int = 3000, 'card carries previous price of the cheapest variant');
  perform pg_temp.ok(item ? 'previousPriceCents', 'card key is present');
  select e into item from jsonb_array_elements(got->'items') e
   where (e->>'id')::uuid = (select product_id from public.product_variants where id = solo[2]);
  perform pg_temp.ok(item ? 'previousPriceCents' and item->'previousPriceCents' = 'null'::jsonb, 'card without reduction has a null previous price');
  got := public.shop_catalog(pt, null, 48, 0);
  perform pg_temp.ok(jsonb_array_length(got->'items') > 0 and got->'items'->0 ? 'previousPriceCents', 'the 5 argument wrapper carries the key');
  got := public.shop_product(pt, (select product_id from public.product_variants where id = solo[1]), 'EUR', 'pt');
  perform pg_temp.ok((got->'product'->'variants'->0->>'priceCents')::int = 2499
                     and (got->'product'->'variants'->0->>'previousPriceCents')::int = 3000, 'product variant carries previous price');
  got := public.shop_product(pt, (select product_id from public.product_variants where id = solo[2]));
  perform pg_temp.ok(got->'product'->'variants'->0 ? 'previousPriceCents' and got->'product'->'variants'->0->'previousPriceCents' = 'null'::jsonb,
                     'the 3 argument wrapper carries a null previous price');

  -- 17. tied cheapest variants on a card (three variants of one product)
  perform pg_temp.hist(pt, mv[1], 'EUR', 3000, 100, 5);
  perform pg_temp.hist(pt, mv[1], 'EUR', 2499, 5, null);
  perform pg_temp.hist(pt, mv[2], 'EUR', 2800, 100, 5);
  perform pg_temp.hist(pt, mv[2], 'EUR', 2499, 5, null);
  got := public.shop_catalog(pt, null, 48, 0, 'EUR', 'pt');
  select e into item from jsonb_array_elements(got->'items') e where (e->>'id')::uuid = multi;
  perform pg_temp.ok((item->>'fromPriceCents')::int = 2499 and (item->>'previousPriceCents')::int = 2800, 'tied cheapest variants use the lowest reference');
  perform pg_temp.hist(pt, mv[3], 'EUR', 2499, 100, null);
  got := public.shop_catalog(pt, null, 48, 0, 'EUR', 'pt');
  select e into item from jsonb_array_elements(got->'items') e where (e->>'id')::uuid = multi;
  perform pg_temp.ok((item->>'fromPriceCents')::int = 2499 and item->'previousPriceCents' = 'null'::jsonb, 'tied cheapest with one missing reference gives null');
  got := public.shop_product(pt, multi, 'EUR', 'pt');
  perform pg_temp.ok((select count(*) from jsonb_array_elements(got->'product'->'variants') e where e->'previousPriceCents' <> 'null'::jsonb) = 2
                     and (select count(*) from jsonb_array_elements(got->'product'->'variants') e where e->'previousPriceCents' = 'null'::jsonb) = 1,
                     'product lists each variant with its own reference');

  -- 18. the charged price is untouched by the history (same variant, with and without history)
  perform pg_temp.hist(pt, solo[3], 'EUR', 2499, 5, null);
  pub_a := public.shop_variant_public_price(solo[3], pt, 'EUR');
  e_a := public.market_unit_economics_calc(solo[3], pt, 2499, true, 'EUR');
  q_a := public.shop_quote_calc(pt, 'PT', null, pg_temp.lines(solo[3], 2));
  got := public.shop_catalog(pt, null, 48, 0, 'EUR', 'pt');
  select e into item from jsonb_array_elements(got->'items') e
   where (e->>'id')::uuid = (select product_id from public.product_variants where id = solo[3]);
  perform public.shop_cart_create(h1, pt);
  c_a := public.shop_cart_add(h1, pt, solo[3], 2);
  perform pg_temp.ok(pg_temp.prev(pt, solo[3]) is null and item->'previousPriceCents' = 'null'::jsonb, 'no history gives no previous price');

  perform pg_temp.hist(pt, solo[3], 'EUR', 3000, 100, 5);
  pub_b := public.shop_variant_public_price(solo[3], pt, 'EUR');
  e_b := public.market_unit_economics_calc(solo[3], pt, 2499, true, 'EUR');
  q_b := public.shop_quote_calc(pt, 'PT', null, pg_temp.lines(solo[3], 2));
  perform public.shop_cart_create(h2, pt);
  c_b := public.shop_cart_add(h2, pt, solo[3], 2);
  perform pg_temp.ok(pg_temp.prev(pt, solo[3]) = 3000, 'history now yields a previous price');
  perform pg_temp.ok(pub_a = pub_b and pub_b = 2499, 'public price identical with and without history');
  perform pg_temp.ok(e_a = e_b and e_b->>'status' = 'ok', 'margin verdict identical with and without history');
  perform pg_temp.ok(q_a = q_b and q_b->>'status' = 'ok' and (q_b->>'subtotalCents')::bigint = 4998, 'quote identical with and without history');
  perform pg_temp.ok((c_a->'items'->0->>'unitPriceCents') = (c_b->'items'->0->>'unitPriceCents')
                     and c_a->>'currency' = c_b->>'currency' and c_a->'items'->0->'unitPriceCents' = '2499'::jsonb,
                     'cart price identical with and without history');
  perform pg_temp.ok((select i.added_price_cents from public.shop_cart_items i join public.shop_carts c on c.id = i.cart_id
                       where c.token_hash = h2) = 2499, 'cart snapshot is the charged price');
  perform pg_temp.ok(public.shop_variant_public_price(solo[3], pt, 'EUR') = 2499, 'the previous price function never alters the public price');
end $$;

rollback;
