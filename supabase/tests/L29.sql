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

create function pg_temp.owner() returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '', true);
  reset role;
end $$;

create function pg_temp.as_anon() returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '', true);
  set local role anon;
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

create function pg_temp.price(p_market uuid, p_variant uuid, p_cents int) returns void
language plpgsql as $$
begin
  insert into public.market_variant_prices (market_id, variant_id, currency, price_cents, state, activated_at)
  values (p_market, p_variant, 'EUR', p_cents, 'active', now());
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
  pa uuid; pb uuid; pc uuid;
  pt uuid := (select id from public.markets where country_code = 'PT');
  gb uuid := (select id from public.markets where country_code = 'GB');
  got jsonb;
  cnt int;
begin
  if cardinality(vs) < 3 or pt is null or gb is null then
    raise exception 'needs three active authorial variations of distinct active products and the seeded markets';
  end if;
  a := vs[1]; b := vs[2]; c := vs[3];
  select product_id into pa from public.product_variants where id = a;
  select product_id into pb from public.product_variants where id = b;
  select product_id into pc from public.product_variants where id = c;
  if not exists (select 1 from public.pod_providers where code = 'gelato') then
    raise exception 'the gelato provider must be seeded';
  end if;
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

  perform pg_temp.mk(a, 'uid-l29-a', true);
  perform pg_temp.mk(b, 'uid-l29-b', false);
  perform pg_temp.mk(c, 'uid-l29-c', true);
  perform pg_temp.price(pt, a, 1406);
  perform pg_temp.price(pt, b, 1406);

  perform pg_temp.as_anon();
  got := public.shop_markets_public();
  if got <> '[]'::jsonb then raise exception 'closed markets must not be listed: %', got; end if;
  got := public.shop_catalog(pt, null, null, null);
  if got->>'status' <> 'market_not_open' or got->'items' <> '[]'::jsonb or got->'currency' <> 'null'::jsonb then
    raise exception 'a closed market must answer market_not_open only: %', got;
  end if;
  got := public.shop_product(pt, pa);
  if got->>'status' <> 'market_not_open' or got->'product' <> 'null'::jsonb then
    raise exception 'a closed market must hide products: %', got;
  end if;

  perform pg_temp.owner();
  update public.markets set state = 'pilot' where id = pt;
  perform pg_temp.as_anon();

  got := public.shop_markets_public();
  if jsonb_array_length(got) <> 1 or got->0->>'countryCode' <> 'PT' or got->0->>'currency' <> 'EUR'
     or (select count(*) from jsonb_object_keys(got->0)) <> 7 then
    raise exception 'only the pilot market with public fields must be listed: %', got;
  end if;

  got := public.shop_catalog(pt, null, null, null);
  if got->>'status' <> 'ok' or got->>'currency' <> 'EUR' or (got->>'total')::int <> 1
     or jsonb_array_length(got->'items') <> 1 or (got->'items'->0->>'id')::uuid <> pa
     or (got->'items'->0->>'fromPriceCents')::int <> 1406 or (got->'items'->0->>'variantCount')::int <> 1
     or (select count(*) from jsonb_object_keys(got->'items'->0)) <> 4 then
    raise exception 'only the ready product (price + production cost) must be listed: %', got;
  end if;
  if got::text ~ '"(cost|margin|pod|provider|gelato|quote|sandbox|blocker|created_by|updated_by)[A-Za-z_]*" *:' then
    raise exception 'the public catalog leaks an internal field: %', got;
  end if;

  got := public.shop_catalog(pt, (select left(name, 3) from public.products where id = pa), 1, 0);
  if (got->>'total')::int < 1 then raise exception 'search by name must find the product: %', got; end if;
  got := public.shop_catalog(pt, '%', 5, 0);
  if (got->>'total')::int <> 0 then raise exception 'wildcards in the search must be literal: %', got; end if;
  got := public.shop_catalog(pt, null, 5, 9000);
  if got->'items' <> '[]'::jsonb or (got->>'total')::int <> 1 then
    raise exception 'an offset past the end must be empty with the real total: %', got;
  end if;
  perform pg_temp.expect(format('select public.shop_catalog(%L, null, 49, 0)', pt), 'catalog_input_invalid');
  perform pg_temp.expect(format('select public.shop_catalog(%L, null, 0, 0)', pt), 'catalog_input_invalid');
  perform pg_temp.expect(format('select public.shop_catalog(%L, null, 10, -1)', pt), 'catalog_input_invalid');
  perform pg_temp.expect(format('select public.shop_catalog(%L, null, 10, 10001)', pt), 'catalog_input_invalid');
  perform pg_temp.expect(format('select public.shop_catalog(%L, %L, 10, 0)', pt, repeat('x', 81)), 'catalog_input_invalid');

  got := public.shop_product(pt, pa);
  if got->>'status' <> 'ok' or got->>'currency' <> 'EUR' or (got->'product'->>'id')::uuid <> pa
     or jsonb_array_length(got->'product'->'variants') <> 1
     or (got->'product'->'variants'->0->>'priceCents')::int <> 1406
     or (select count(*) from jsonb_object_keys(got->'product'->'variants'->0)) <> 5 then
    raise exception 'the ready product must show its ready variant and price: %', got;
  end if;
  if got::text ~ '"(cost|margin|pod|provider|gelato|quote|sandbox|blocker|created_by|updated_by)[A-Za-z_]*" *:' then
    raise exception 'the public product leaks an internal field: %', got;
  end if;
  got := public.shop_product(pt, pb);
  if got->>'status' <> 'item_unavailable' or got->'product' <> 'null'::jsonb then
    raise exception 'a product with a sandbox cost must be unavailable: %', got;
  end if;
  got := public.shop_product(pt, pc);
  if got->>'status' <> 'item_unavailable' then
    raise exception 'a product without an active price must be unavailable: %', got;
  end if;
  got := public.shop_product(pt, gen_random_uuid());
  if got->>'status' <> 'item_unavailable' then
    raise exception 'an unknown product must be unavailable: %', got;
  end if;
  got := public.shop_product(gb, pa);
  if got->>'status' <> 'market_not_open' then
    raise exception 'a closed market must not show the product: %', got;
  end if;

  perform pg_temp.owner();
  update public.products set status = 'draft' where id = pa;
  perform pg_temp.as_anon();
  if (public.shop_catalog(pt, null, null, null)->>'total')::int <> 0
     or public.shop_product(pt, pa)->>'status' <> 'item_unavailable' then
    raise exception 'a draft product must disappear';
  end if;

  perform pg_temp.owner();
  update public.products set status = 'active' where id = pa;
  update public.shop_settings set store_paused = true;
  perform pg_temp.as_anon();
  if public.shop_catalog(pt, null, null, null)->>'status' <> 'unavailable'
     or public.shop_markets_public() <> '[]'::jsonb
     or public.shop_product(pt, pa)->>'status' <> 'unavailable' then
    raise exception 'a paused store must answer unavailable and list nothing';
  end if;

  perform pg_temp.owner();
  update public.shop_settings set store_paused = false;
  update public.markets set state = 'closed' where id = pt;
  perform pg_temp.as_anon();
  if public.shop_catalog(pt, null, null, null)->>'status' <> 'market_not_open' then
    raise exception 'closing the market must hide the catalog';
  end if;

  perform pg_temp.owner();
  update public.markets set state = 'pilot' where id = pt;
  insert into public.market_tax_rules (market_id, code, kind, rate_bps, notes, active)
  values (pt, 'l29_vat', 'vat', 2300, '[confirmar] L29 test', true);
  perform pg_temp.as_anon();
  if public.shop_catalog(pt, null, null, null)->>'status' <> 'market_not_open'
     or public.shop_markets_public() <> '[]'::jsonb then
    raise exception 'an active tax rule must answer market_not_open and list nothing';
  end if;

  perform pg_temp.owner();
  delete from public.market_tax_rules where market_id = pt;
  perform set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid()::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  got := public.shop_catalog(pt, null, null, null);
  if got->>'status' <> 'ok' or (got->>'total')::int <> 1 then
    raise exception 'authenticated must see the same public catalog: %', got;
  end if;
  got := public.shop_product(pt, pa);
  if got->>'status' <> 'ok' then raise exception 'authenticated must see the public product: %', got; end if;
  perform pg_temp.as_anon();
  if (public.shop_catalog(pt, '   ', null, null)->>'total')::int <> 1
     or (public.shop_catalog(pt, '', null, null)->>'total')::int <> 1 then
    raise exception 'an empty or whitespace search must list everything';
  end if;

  perform pg_temp.owner();
  if not (select bool_and(provolatile = 's' and prosecdef
                 and exists (select 1 from unnest(proconfig) cfg where cfg like 'search_path=%'))
            from pg_proc
           where oid in ('public.shop_markets_public()'::regprocedure,
                         'public.shop_catalog(uuid,text,integer,integer)'::regprocedure,
                         'public.shop_product(uuid,uuid)'::regprocedure,
                         'public.shop_catalog_gate(uuid)'::regprocedure,
                         'public.shop_variant_public_price(uuid,uuid)'::regprocedure)) then
    raise exception 'the catalog functions must be stable, security definer, with a fixed search_path';
  end if;
  if not has_function_privilege('anon', 'public.shop_markets_public()', 'execute')
     or not has_function_privilege('anon', 'public.shop_catalog(uuid,text,integer,integer)', 'execute')
     or not has_function_privilege('anon', 'public.shop_product(uuid,uuid)', 'execute') then
    raise exception 'anon must run the three public functions';
  end if;
  if has_function_privilege('anon', 'public.shop_catalog_gate(uuid)', 'execute')
     or has_function_privilege('authenticated', 'public.shop_catalog_gate(uuid)', 'execute')
     or has_function_privilege('anon', 'public.shop_variant_public_price(uuid,uuid)', 'execute')
     or has_function_privilege('authenticated', 'public.shop_variant_public_price(uuid,uuid)', 'execute') then
    raise exception 'the internal helpers must not be callable by the API roles';
  end if;
  select count(*) into cnt
    from pg_proc fn, aclexplode(fn.proacl) acl
   where fn.oid in ('public.shop_markets_public()'::regprocedure,
                    'public.shop_catalog(uuid,text,integer,integer)'::regprocedure,
                    'public.shop_product(uuid,uuid)'::regprocedure,
                    'public.shop_catalog_gate(uuid)'::regprocedure,
                    'public.shop_variant_public_price(uuid,uuid)'::regprocedure)
     and acl.grantee = 0;
  if cnt <> 0 then raise exception 'PUBLIC must have no execute on any catalog function, got %', cnt; end if;

  raise exception 'L29 rollback marker';
exception when others then
  if sqlerrm <> 'L29 rollback marker' then raise; end if;
end $$;

rollback;
