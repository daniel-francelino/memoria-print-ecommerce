-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L30.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY)
-- Needs the migrations up to 20270104000100, the seeded PT and GB markets, the gelato provider and three active authorial variations of distinct products.
begin;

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

create function pg_temp.mk(p_variant uuid, p_uid text, p_ok boolean) returns void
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
  values (l, p_variant, 'gelato', p_uid, 'PT', 'EUR', 1000, 500, now() - interval '1 minute',
          case when p_ok then 'production' else 'sandbox' end, 'provider');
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
    ) x order by x.id limit 3);
  a uuid; b uuid; c uuid;
  pt uuid := (select id from public.markets where country_code = 'PT');
  gb uuid := (select id from public.markets where country_code = 'GB');
  h1 bytea := decode(repeat('11', 32), 'hex');
  h2 bytea := decode(repeat('22', 32), 'hex');
  got jsonb;
  cnt int;
begin
  if cardinality(vs) < 3 or pt is null or gb is null then
    raise exception 'needs three active authorial variations of distinct products and the seeded markets';
  end if;
  a := vs[1]; b := vs[2]; c := vs[3];
  select count(*) into cnt from public.market_variant_prices;
  if cnt <> 0 then raise exception 'no price may be seeded'; end if;
  select count(*) into cnt from public.market_tax_rules where active;
  if cnt <> 0 then raise exception 'no tax rule may be active'; end if;

  update public.product_variants set supply = 'external' where id in (a, b, c);
  update public.pod_providers set active = true, environment = 'production' where code = 'gelato';
  update public.payment_method_catalog set fee_bps = 150, fee_fixed_cents = 25, fee_currency = 'EUR' where code = 'card';
  update public.markets
     set tax_mode = 'not_collected', duty_mode = 'dap', shipping_mode = 'quoted',
         min_margin_kind = 'percent_bps', min_margin_value = 2500, weekly_order_cap = 10, offers = '{authorial}'
   where id = pt;
  insert into public.market_payment_methods (market_id, method, enabled) values (pt, 'card', true);
  perform pg_temp.mk(a, 'uid-l30-a', true);
  perform pg_temp.mk(b, 'uid-l30-b', false);
  perform pg_temp.mk(c, 'uid-l30-c', true);
  update public.shop_settings set max_quantity_per_item = 10, max_cart_lines = 2;
  insert into public.market_variant_prices (market_id, variant_id, currency, price_cents, state, activated_at)
  values (pt, a, 'EUR', 1406, 'active', now()), (pt, b, 'EUR', 1406, 'active', now()), (pt, c, 'EUR', 1406, 'active', now());

  -- grants: only service_role
  perform pg_temp.as_role('anon');
  perform pg_temp.expect('select public.shop_cart_get(decode(repeat(''11'', 32), ''hex''))', 'permission denied');
  perform pg_temp.expect('select public.shop_cart_create(decode(repeat(''11'', 32), ''hex''), ''' || pt || ''')', 'permission denied');
  perform pg_temp.as_role('authenticated');
  perform pg_temp.expect('select public.shop_cart_clear(decode(repeat(''11'', 32), ''hex''))', 'permission denied');
  perform pg_temp.expect('select public.shop_carts_purge_expired(10)', 'permission denied');
  perform pg_temp.expect('select public.rate_limit_hit(''k'', 1, ''1 minute'')', 'permission denied');
  perform pg_temp.expect('select * from public.shop_carts', 'permission denied');
  perform pg_temp.as_role('service_role');
  perform pg_temp.expect('select public.shop_cart_load(decode(repeat(''11'', 32), ''hex''))', 'permission denied');
  perform pg_temp.expect('select public.shop_cart_view(gen_random_uuid())', 'permission denied');
  perform pg_temp.expect('select public.shop_cart_touch(gen_random_uuid())', 'permission denied');
  perform pg_temp.expect(format('select public.shop_cart_gate(%L)', pt), 'permission denied');

  -- closed market
  perform pg_temp.expect(format('select public.shop_cart_create(%L, %L)', h1, pt), 'market_not_open');
  perform pg_temp.owner();
  update public.markets set state = 'pilot' where id = pt;
  perform pg_temp.owner();
  update public.shop_settings set store_paused = true;
  perform pg_temp.as_role('service_role');
  perform pg_temp.expect(format('select public.shop_cart_create(%L, %L)', h2, pt), 'store_paused');
  perform pg_temp.owner();
  update public.shop_settings set store_paused = false;
  perform pg_temp.as_role('service_role');

  -- create / get
  perform pg_temp.expect(format('select public.shop_cart_create(%L, %L)', decode('1234', 'hex'), pt), 'cart_not_found');
  got := public.shop_cart_create(h1, pt);
  if got->>'countryCode' <> 'PT' or got->>'currency' <> 'EUR' or got->'items' <> '[]'::jsonb
     or (select count(*) from jsonb_object_keys(got)) <> 6 then
    raise exception 'unexpected new cart view: %', got;
  end if;
  perform pg_temp.expect(format('select public.shop_cart_create(%L, %L)', h1, pt), 'duplicate key value');
  perform pg_temp.owner();
  alter table public.shop_carts disable trigger shop_carts_guard_trg;
  update public.shop_carts set created_at = now() - interval '5 days' where token_hash = h1;
  alter table public.shop_carts enable trigger shop_carts_guard_trg;
  perform pg_temp.as_role('service_role');
  perform pg_temp.expect(format('select public.shop_cart_get(%L)', h2), 'cart_not_found');
  perform pg_temp.expect(format('select public.shop_cart_get(%L)', decode('1234', 'hex')), 'cart_not_found');

  -- add: sum (DI-28), unavailable, invalid, market mismatch
  got := public.shop_cart_add(h1, pt, a, 2);
  got := public.shop_cart_add(h1, pt, a, 3);
  if jsonb_array_length(got->'items') <> 1 or (got->'items'->0->>'quantity')::int <> 5
     or (got->'items'->0->>'unitPriceCents')::int <> 1406 or (got->'items'->0->>'lineCents')::int <> 7030
     or (got->'items'->0->>'available')::boolean is not true then
    raise exception 'duplicate lines must sum and be repriced by the server: %', got;
  end if;
  if got::text ~ '"(cost|margin|pod|provider|gelato|quote|sandbox|blocker|reason|token|hash|added|status|missing)[A-Za-z_]*" *:' then
    raise exception 'the cart view leaks an internal field: %', got;
  end if;
  perform pg_temp.expect(format('select public.shop_cart_add(%L, %L, %L, 1)', h1, pt, b), 'item_unavailable');
  perform pg_temp.expect(format('select public.shop_cart_add(%L, %L, %L, 0)', h1, pt, a), 'cart_quantity_invalid');
  perform pg_temp.expect(format('select public.shop_cart_add(%L, %L, %L, 1000)', h1, pt, a), 'cart_quantity_invalid');
  perform pg_temp.expect(format('select public.shop_cart_add(%L, %L, %L, 1)', h1, gb, a), 'cart_market_mismatch');
  perform pg_temp.expect(format('select public.shop_cart_add(%L, %L, %L, 6)', h1, pt, a), 'cart_quantity_too_large');
  perform public.shop_cart_add(h1, pt, c, 1);
  perform pg_temp.expect(format('select public.shop_cart_add(%L, %L, %L, 1)', h1, pt, b), 'item_unavailable');
  perform pg_temp.owner();
  update public.shop_settings set max_cart_lines = 1;
  delete from public.shop_cart_items where variant_id = c;
  perform pg_temp.as_role('service_role');
  perform public.shop_cart_remove(h1, a);
  perform public.shop_cart_add(h1, pt, a, 5);
  perform pg_temp.expect(format('select public.shop_cart_add(%L, %L, %L, 1)', h1, pt, c), 'cart_too_many_lines');
  perform pg_temp.owner();
  update public.shop_settings set max_cart_lines = 2;
  perform pg_temp.as_role('service_role');

  -- offer gate
  perform pg_temp.owner();
  update public.markets set offers = '{}' where id = pt;
  perform pg_temp.as_role('service_role');
  perform pg_temp.expect(format('select public.shop_cart_add(%L, %L, %L, 1)', h1, pt, c), 'item_unavailable');
  perform pg_temp.owner();
  update public.markets set offers = '{authorial}' where id = pt;
  perform pg_temp.as_role('service_role');

  -- set / remove / clear
  got := public.shop_cart_set_quantity(h1, a, 10);
  if (got->'items'->0->>'quantity')::int <> 10 then raise exception 'set quantity failed: %', got; end if;
  perform pg_temp.expect(format('select public.shop_cart_set_quantity(%L, %L, 11)', h1, a), 'cart_quantity_too_large');
  perform pg_temp.expect(format('select public.shop_cart_set_quantity(%L, %L, 0)', h1, a), 'cart_quantity_invalid');
  perform pg_temp.expect(format('select public.shop_cart_set_quantity(%L, %L, 1)', h1, b), 'cart_item_not_found');
  got := public.shop_cart_remove(h1, a);
  if got->'items' <> '[]'::jsonb then raise exception 'remove failed: %', got; end if;
  perform pg_temp.expect(format('select public.shop_cart_remove(%L, %L)', h1, a), 'cart_item_not_found');
  perform public.shop_cart_add(h1, pt, a, 1);
  got := public.shop_cart_clear(h1);
  if got->'items' <> '[]'::jsonb or (got->>'revision')::int < 5 then raise exception 'clear failed: %', got; end if;

  -- paused store and price change
  perform public.shop_cart_add(h1, pt, a, 5);
  perform pg_temp.owner();
  update public.shop_settings set store_paused = true;
  perform pg_temp.as_role('service_role');
  perform pg_temp.expect(format('select public.shop_cart_add(%L, %L, %L, 1)', h1, pt, a), 'store_paused');
  perform public.shop_cart_set_quantity(h1, a, 2);
  perform pg_temp.expect(format('select public.shop_cart_set_quantity(%L, %L, 9)', h1, a), 'store_paused');
  perform pg_temp.owner();
  update public.shop_settings set store_paused = false;
  perform public.shop_cart_add(h1, pt, a, 1);
  update public.market_variant_prices set state = 'retired', retired_at = now() where variant_id = a and market_id = pt;
  perform pg_temp.as_role('service_role');
  got := public.shop_cart_get(h1);
  if (got->'items'->0->>'available')::boolean is not false or got->'items'->0->'unitPriceCents' <> 'null'::jsonb then
    raise exception 'an item without a price must show as unavailable without a price: %', got;
  end if;

  -- expiry and purge
  perform pg_temp.owner();
  update public.shop_carts set expires_at = now() - interval '1 hour' where token_hash = h1;
  perform pg_temp.as_role('service_role');
  perform pg_temp.expect(format('select public.shop_cart_get(%L)', h1), 'cart_not_found');
  perform pg_temp.expect(format('select public.shop_cart_add(%L, %L, %L, 1)', h1, pt, a), 'cart_not_found');
  if public.shop_carts_purge_expired(10) <> 0 then raise exception 'carts expired less than a day ago must stay'; end if;
  perform pg_temp.expect('select public.shop_carts_purge_expired(0)', 'cart_purge_invalid');
  perform pg_temp.owner();
  update public.shop_carts set expires_at = now() - interval '2 days' where token_hash = h1;
  perform pg_temp.as_role('service_role');
  if public.shop_carts_purge_expired(10) <> 1 then raise exception 'the long expired cart must be purged'; end if;

  -- rate limit
  got := public.rate_limit_hit('l30:test', 2, '1 minute');
  got := public.rate_limit_hit('l30:test', 2, '1 minute');
  if (got->>'allowed')::boolean is not true then raise exception 'two hits within the limit: %', got; end if;
  got := public.rate_limit_hit('l30:test', 2, '1 minute');
  if (got->>'allowed')::boolean is not false then raise exception 'the third hit must be refused: %', got; end if;

  perform pg_temp.owner();
  raise exception 'L30 rollback marker';
exception when others then
  if sqlerrm <> 'L30 rollback marker' then raise; end if;
end $$;

rollback;
