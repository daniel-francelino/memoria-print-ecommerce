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

create function pg_temp.as_user(p_user uuid) returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_user::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
end $$;

create function pg_temp.hidden(p_table text) returns void
language plpgsql as $$
declare
  seen bigint;
begin
  begin
    execute format('select count(*) from %s', p_table) into seen;
  exception when insufficient_privilege then
    return;
  end;
  if seen <> 0 then
    raise exception '% must be hidden from this role, saw % rows', p_table, seen;
  end if;
end $$;

create function pg_temp.ln(p_variant uuid, p_qty jsonb) returns jsonb
language sql immutable as $$
  select jsonb_build_object('variantId', p_variant, 'quantity', p_qty)
$$;

create function pg_temp.lt(p_variant text, p_qty jsonb) returns jsonb
language sql immutable as $$
  select jsonb_build_object('variantId', p_variant, 'quantity', p_qty)
$$;

create function pg_temp.chk(
  p_label text, got jsonb, p_status text, p_blockers jsonb, p_sub text, p_ship text, p_total text
) returns void
language plpgsql as $$
begin
  if got is null
     or got->>'status' is distinct from p_status
     or got->'blockers' is distinct from p_blockers
     or got->>'subtotalCents' is distinct from p_sub
     or got->>'shippingCents' is distinct from p_ship
     or got->>'totalCents' is distinct from p_total then
    raise exception 'vector % failed: %', p_label, got;
  end if;
  if got->'tax' is distinct from '{"status": "not_modeled", "cents": null}'::jsonb then
    raise exception 'vector %: tax must be not_modeled with null cents, got %', p_label, got->'tax';
  end if;
  if got->'quotedAt' is null or jsonb_typeof(got->'quotedAt') <> 'string' then
    raise exception 'vector %: quotedAt missing', p_label;
  end if;
  if (got->>'maxQuantityPerItem')::int <> 10 then
    raise exception 'vector %: the per-item ceiling must be 10', p_label;
  end if;
end $$;

create function pg_temp.chk_line(
  p_label text, got jsonb, p_idx int, p_qty text, p_unit text, p_total text, p_status text
) returns void
language plpgsql as $$
declare
  l jsonb := got->'lines'->p_idx;
begin
  if l is null
     or l->>'quantity' is distinct from p_qty
     or l->>'unitPriceCents' is distinct from p_unit
     or l->>'lineTotalCents' is distinct from p_total
     or l->>'status' is distinct from p_status then
    raise exception 'line vector % failed: %', p_label, got->'lines';
  end if;
end $$;

create function pg_temp.v(
  p_label text, p_market uuid, p_country text, p_lines jsonb, p_status text,
  p_internal jsonb, p_public jsonb, p_sub text, p_ship text, p_total text
) returns jsonb
language plpgsql as $$
declare
  i jsonb;
  p jsonb;
  k int;
  s text;
  expected text;
begin
  perform pg_temp.owner();
  perform pg_temp.as_user(current_setting('l11.admin')::uuid);
  i := public.shop_quote_diagnostics(p_market, p_country, null, p_lines);
  perform pg_temp.chk(p_label || '/diagnostics', i, p_status, p_internal, p_sub, p_ship, p_total);
  perform pg_temp.owner();
  perform pg_temp.as_anon();
  p := public.shop_quote(p_market, p_country, null, p_lines);
  if p->>'status' is distinct from p_status or p->'blockers' is distinct from p_public then
    raise exception 'public vector % failed: %', p_label, p;
  end if;
  if p->'tax' is distinct from '{"status": "not_modeled", "cents": null}'::jsonb
     or p->'currency' is distinct from i->'currency'
     or p->'maxQuantityPerItem' is distinct from i->'maxQuantityPerItem'
     or jsonb_array_length(p->'lines') <> jsonb_array_length(i->'lines') then
    raise exception 'public vector % differs from the diagnostics: % / %', p_label, p, i;
  end if;
  if p_status = 'ok' then
    if p->'subtotalCents' is distinct from i->'subtotalCents'
       or p->'shippingCents' is distinct from i->'shippingCents'
       or p->'totalCents' is distinct from i->'totalCents'
       or p->'paymentMethods' is distinct from i->'paymentMethods'
       or p->'shippingStatus' is distinct from i->'shippingStatus' then
      raise exception 'public vector % must show the same amounts: % / %', p_label, p, i;
    end if;
  elsif p->'subtotalCents' <> 'null'::jsonb or p->'shippingCents' <> 'null'::jsonb
        or p->'totalCents' <> 'null'::jsonb or p->>'shippingStatus' <> 'unavailable'
        or p->'paymentMethods' <> '[]'::jsonb then
    raise exception 'public vector % must hide the amounts of a blocked cart: %', p_label, p;
  end if;
  for k in 0 .. jsonb_array_length(i->'lines') - 1 loop
    s := i->'lines'->k->>'status';
    expected := case when s in ('ok', 'not_evaluated', 'cart_quantity_invalid', 'cart_quantity_too_large')
                     then s else 'item_unavailable' end;
    if p->'lines'->k->>'status' is distinct from expected
       or p->'lines'->k->'quantity' is distinct from i->'lines'->k->'quantity'
       or p->'lines'->k->>'variantId' is distinct from i->'lines'->k->>'variantId'
       or p->'lines'->k->'unitPriceCents'
          is distinct from (case when s = 'ok' then i->'lines'->k->'unitPriceCents' else 'null'::jsonb end)
       or p->'lines'->k->'lineTotalCents'
          is distinct from (case when s = 'ok' then i->'lines'->k->'lineTotalCents' else 'null'::jsonb end) then
      raise exception 'public line % of vector % failed: % / %', k, p_label, p->'lines'->k, i->'lines'->k;
    end if;
  end loop;
  if p::text ~ '(margin_|cost_|quote_|payment_|shipping_rate|price_|variant_not|tax_not|_stale|sandbox|_manual)' then
    raise exception 'public vector % leaks an internal reason: %', p_label, p;
  end if;
  return i;
end $$;

create function pg_temp.mk(
  p_variant uuid, p_uid text, p_product int, p_ship int, p_env text, p_src text, p_age interval, p_link boolean
) returns void
language plpgsql as $$
declare
  l uuid;
begin
  if not p_link then
    return;
  end if;
  insert into public.pod_variant_links (variant_id, provider, product_uid, status, verified_by, verified_at)
  values (p_variant, 'gelato', p_uid, 'verified', gen_random_uuid(), now())
  returning id into l;
  insert into public.pod_variant_destinations
    (link_id, country_code, status, fulfillment_country, evidence, verified_by, verified_at)
  values (l, 'PT', 'verified', 'PT', 'evidence', gen_random_uuid(), now());
  insert into public.pod_cost_quotes
    (link_id, variant_id, provider, product_uid, country_code, currency, product_cents, shipping_cents,
     quoted_at, environment, source)
  values (l, p_variant, 'gelato', p_uid, 'PT', 'EUR', p_product, p_ship, now() - p_age, p_env, p_src);
end $$;

create function pg_temp.price(p_market uuid, p_variant uuid, p_cents int, p_currency text) returns void
language plpgsql as $$
begin
  insert into public.market_variant_prices (market_id, variant_id, currency, price_cents, state, activated_at)
  values (p_market, p_variant, p_currency, p_cents, 'active', now());
end $$;

do $$
declare
  admin_id uuid := (select p.id from public.profiles p join public.roles r on r.id = p.role_id
                     where r.key = 'admin' and r.is_system and p.status = 'approved' limit 1);
  vs uuid[] := array(
    select x.id from (
      select distinct on (pv.product_id) pv.id
        from public.product_variants pv
        join public.products pr on pr.id = pv.product_id
       where pv.status = 'active' and pr.status = 'active'
         and not exists (select 1 from public.stock_items si
                           join public.stock_balances sb on sb.item_id = si.id
                          where si.variant_id = pv.id and (sb.physical <> 0 or sb.reserved <> 0))
       order by pv.product_id, pv.id
    ) x order by x.id limit 17);
  a uuid; b uuid; c uuid; d uuid; e uuid; f uuid; g uuid; h uuid; i uuid; j uuid; k uuid; l uuid;
  m uuid; n uuid; o uuid; p uuid; q uuid;
  pt uuid := (select id from public.markets where country_code = 'PT');
  gb uuid := (select id from public.markets where country_code = 'GB');
  got jsonb;
  cnt int;
  before_counts text;
  after_counts text;
begin
  if admin_id is null or cardinality(vs) < 17 or pt is null or gb is null then
    raise exception 'needs an approved admin, seventeen active variations of distinct active products and the seeded markets';
  end if;
  perform set_config('l11.admin', admin_id::text, true);
  a := vs[1]; b := vs[2]; c := vs[3]; d := vs[4]; e := vs[5]; f := vs[6]; g := vs[7]; h := vs[8];
  i := vs[9]; j := vs[10]; k := vs[11]; l := vs[12]; m := vs[13]; n := vs[14]; o := vs[15];
  p := vs[16]; q := vs[17];
  if not exists (select 1 from public.pod_providers where code = 'gelato') then
    raise exception 'the gelato provider must be seeded';
  end if;

  select count(*) into cnt from public.market_variant_prices;
  if cnt <> 0 then raise exception 'no price may be seeded'; end if;
  select count(*) into cnt from public.market_tax_rules where active;
  if cnt <> 0 then raise exception 'no tax rule may be active'; end if;

  update public.product_variants set supply = 'external' where id in (a, b, c, d, e, f, g, h, i, j, k, l, m, n, o, p, q);
  update public.pod_providers set active = true, environment = 'production' where code = 'gelato';
  update public.payment_method_catalog set fee_bps = 150, fee_fixed_cents = 25, fee_currency = 'EUR' where code = 'card';
  update public.markets
     set tax_mode = 'not_collected', duty_mode = 'dap', shipping_mode = 'quoted',
         min_margin_kind = 'percent_bps', min_margin_value = 2500, weekly_order_cap = 10, state = 'pilot'
   where id = pt;
  insert into public.market_payment_methods (market_id, method, enabled) values (pt, 'card', true);

  perform pg_temp.mk(a, 'uid-l11-a', 1000, 500, 'production', 'provider', interval '1 minute', true);
  perform pg_temp.mk(b, 'uid-l11-b', 1000, 0, 'production', 'provider', interval '1 minute', true);
  perform pg_temp.mk(c, 'uid-l11-c', 1000, 500, 'production', 'provider', interval '1 minute', true);
  perform pg_temp.mk(d, 'uid-l11-d', 1000, 500, 'sandbox', 'provider', interval '1 minute', true);
  perform pg_temp.mk(e, 'uid-l11-e', 1000, 500, 'production', 'manual', interval '1 minute', true);
  perform pg_temp.mk(f, 'uid-l11-f', 1000, 500, 'production', 'provider', interval '10 days', true);
  perform pg_temp.mk(g, 'uid-l11-g', 1000, 0, 'production', 'provider', interval '1 minute', true);
  perform pg_temp.mk(h, 'uid-l11-h', 1000, 500, 'production', 'provider', interval '1 minute', true);
  perform pg_temp.mk(i, 'uid-l11-i', 1000, 500, 'production', 'provider', interval '1 minute', true);
  perform pg_temp.mk(j, 'uid-l11-j', 1000, 500, 'production', 'provider', interval '1 minute', false);
  perform pg_temp.mk(k, 'uid-l11-k', 1000, 500, 'production', 'provider', interval '1 minute', true);
  perform pg_temp.mk(l, 'uid-l11-l', null, 500, 'production', 'provider', interval '1 minute', true);
  perform pg_temp.mk(m, 'uid-l11-m', 1000, 500, 'production', 'provider', interval '1 minute', true);
  perform pg_temp.mk(n, 'uid-l11-n', 1000, 500, 'production', 'provider', interval '1 minute', true);
  perform pg_temp.mk(o, 'uid-l11-o', 1000, 500, 'production', 'provider', interval '1 minute', true);
  perform pg_temp.mk(p, 'uid-l11-p', 1000, 500, 'production', 'provider', interval '1 minute', true);
  perform pg_temp.mk(q, 'uid-l11-q', 1000, 14747000, 'production', 'provider', interval '1 minute', true);

  perform pg_temp.price(pt, a, 1406, 'EUR');
  perform pg_temp.price(pt, b, 1395, 'EUR');
  perform pg_temp.price(pt, c, 2080, 'EUR');
  perform pg_temp.price(pt, d, 1406, 'EUR');
  perform pg_temp.price(pt, e, 1406, 'EUR');
  perform pg_temp.price(pt, f, 1406, 'EUR');
  perform pg_temp.price(pt, g, 8647, 'EUR');
  perform pg_temp.price(pt, h, 100000000, 'EUR');
  perform pg_temp.price(pt, j, 1406, 'EUR');
  perform pg_temp.price(pt, k, 1405, 'EUR');
  perform pg_temp.price(pt, l, 1406, 'EUR');
  perform pg_temp.price(pt, m, 1406, 'GBP');
  perform pg_temp.price(pt, n, 1406, 'EUR');
  perform pg_temp.price(pt, o, 1406, 'EUR');
  perform pg_temp.price(pt, p, 1406, 'EUR');
  perform pg_temp.price(pt, q, 100000000, 'EUR');

  select count(*) into cnt from public.market_variant_prices where state = 'active';
  if cnt <> 16 then raise exception 'sixteen active prices expected, got %', cnt; end if;

  update public.product_variants set status = 'inactive' where id = n;
  update public.products set status = 'draft' where id = (select product_id from public.product_variants where id = o);
  update public.products set status = 'archived' where id = (select product_id from public.product_variants where id = p);

  perform pg_temp.expect(format('select public.market_price_ready(%L, %L, false)', n, pt), 'variant_not_active');
  perform pg_temp.expect(format('select public.market_price_ready(%L, %L, false)', o, pt), 'variant_not_active');
  perform pg_temp.expect(format('select public.market_price_ready(%L, %L, false)', p, pt), 'variant_not_active');
  perform public.market_price_ready(a, pt, true);

  if not exists (select 1 from pg_proc where oid = 'public.shop_quote(uuid,text,text,jsonb)'::regprocedure
                  and provolatile = 's' and prosecdef
                  and exists (select 1 from unnest(proconfig) cfg where cfg like 'search_path=%')
                  and exists (select 1 from unnest(proconfig) cfg where cfg like 'statement_timeout=%')) then
    raise exception 'shop_quote must be stable, security definer, with a fixed search_path and a statement timeout';
  end if;
  if not exists (select 1 from pg_proc where oid = 'public.shop_quote_diagnostics(uuid,text,text,jsonb)'::regprocedure
                  and provolatile = 's' and prosecdef
                  and exists (select 1 from unnest(proconfig) cfg where cfg like 'search_path=%')
                  and exists (select 1 from unnest(proconfig) cfg where cfg like 'statement_timeout=%')) then
    raise exception 'shop_quote_diagnostics must be stable, security definer, with a fixed search_path and a timeout';
  end if;
  if not has_function_privilege('anon', 'public.shop_quote(uuid,text,text,jsonb)', 'execute')
     or not has_function_privilege('authenticated', 'public.shop_quote(uuid,text,text,jsonb)', 'execute') then
    raise exception 'anon and authenticated must run shop_quote';
  end if;
  if has_function_privilege('anon', 'public.shop_quote_diagnostics(uuid,text,text,jsonb)', 'execute')
     or not has_function_privilege('authenticated', 'public.shop_quote_diagnostics(uuid,text,text,jsonb)', 'execute') then
    raise exception 'only authenticated may run the diagnostics';
  end if;
  if has_function_privilege('anon', 'public.shop_quote_blocker_add(text[],text)', 'execute')
     or has_function_privilege('authenticated', 'public.shop_quote_blocker_add(text[],text)', 'execute')
     or has_function_privilege('anon', 'public.shop_quote_public_code(text)', 'execute')
     or has_function_privilege('authenticated', 'public.shop_quote_public_code(text)', 'execute')
     or has_function_privilege('anon', 'public.shop_quote_calc(uuid,text,text,jsonb)', 'execute')
     or has_function_privilege('authenticated', 'public.shop_quote_calc(uuid,text,text,jsonb)', 'execute') then
    raise exception 'the internal helpers must not be callable by the API roles';
  end if;
  select count(*) into cnt
    from pg_proc fn, aclexplode(fn.proacl) acl
   where fn.oid in ('public.shop_quote(uuid,text,text,jsonb)'::regprocedure,
                    'public.shop_quote_diagnostics(uuid,text,text,jsonb)'::regprocedure,
                    'public.shop_quote_calc(uuid,text,text,jsonb)'::regprocedure,
                    'public.shop_quote_blocker_add(text[],text)'::regprocedure,
                    'public.shop_quote_public_code(text)'::regprocedure)
     and acl.grantee = 0;
  if cnt <> 0 then raise exception 'PUBLIC must have no execute on any shop_quote function, got %', cnt; end if;

  select string_agg(tbl || ':' || total::text, ',' order by tbl) into before_counts
    from (
      select 'markets' as tbl, count(*) as total from public.markets
      union all select 'prices', count(*) from public.market_variant_prices
      union all select 'quotes', count(*) from public.pod_cost_quotes
      union all select 'log', count(*) from public.market_variant_price_log
      union all select 'states', count(*) from public.market_state_log
    ) x;

  got := pg_temp.v('V01', pt, 'PT', jsonb_build_array(pg_temp.ln(a, '1')), 'ok', '[]', '[]', '1406', '500', '1906');
  perform pg_temp.chk_line('V01', got, 0, '1', '1406', '1406', 'ok');
  if got->>'currency' <> 'EUR' or got->>'shippingStatus' <> 'charged' or got->'paymentMethods' <> '["card"]'::jsonb then
    raise exception 'V01 currency, shipping status or payment methods wrong: %', got;
  end if;
  perform pg_temp.as_anon();
  got := public.shop_quote(pt, 'PT', null, jsonb_build_array(pg_temp.ln(a, '1')));
  if (select array_agg(key order by key) from jsonb_object_keys(got) key)
     is distinct from array['blockers', 'currency', 'lines', 'maxQuantityPerItem', 'paymentMethods', 'quotedAt',
                            'shippingCents', 'shippingStatus', 'status', 'subtotalCents', 'tax', 'totalCents'] then
    raise exception 'public quote keys changed: %', got;
  end if;
  if (select array_agg(key order by key) from jsonb_object_keys(got->'lines'->0) key)
     is distinct from array['lineTotalCents', 'quantity', 'status', 'unitPriceCents', 'variantId'] then
    raise exception 'public line keys changed: %', got->'lines'->0;
  end if;

  got := pg_temp.v('V02', pt, 'PT', jsonb_build_array(pg_temp.ln(a, '2'), pg_temp.ln(b, '1')),
                   'ok', '[]', '[]', '4207', '1000', '5207');
  perform pg_temp.chk_line('V02a', got, 0, '2', '1406', '2812', 'ok');
  perform pg_temp.chk_line('V02b', got, 1, '1', '1395', '1395', 'ok');

  perform pg_temp.v('V03', pt, 'PT',
    jsonb_build_array(pg_temp.ln(a, '3'), pg_temp.ln(b, '2'), pg_temp.ln(g, '1')),
    'ok', '[]', '[]', '15655', '1500', '17155');

  perform pg_temp.v('V04', pt, 'PT', jsonb_build_array(pg_temp.ln(a, '10')), 'ok', '[]', '[]', '14060', '5000', '19060');

  got := pg_temp.v('V05', pt, 'PT', jsonb_build_array(pg_temp.ln(b, '1')), 'ok', '[]', '[]', '1395', '0', '1395');
  if got->>'shippingStatus' <> 'charged' then raise exception 'V05 real zero freight must be charged: %', got; end if;

  got := pg_temp.v('V07', pt, 'PT', jsonb_build_array(pg_temp.ln(d, '1')), 'blocked',
                   '["quote_sandbox"]', '["item_unavailable"]', '1406', null, null);
  perform pg_temp.chk_line('V07', got, 0, '1', '1406', '1406', 'quote_sandbox');
  perform pg_temp.v('V08', pt, 'PT', jsonb_build_array(pg_temp.ln(e, '1')), 'blocked',
                    '["quote_manual"]', '["item_unavailable"]', '1406', null, null);
  perform pg_temp.v('V09-age-limit-inactive', pt, 'PT', jsonb_build_array(pg_temp.ln(f, '1')), 'ok',
                    '[]', '[]', '1406', '500', '1906');
  perform pg_temp.owner();
  update public.market_settings set quote_max_age_active = true;
  perform pg_temp.v('V09', pt, 'PT', jsonb_build_array(pg_temp.ln(f, '1')), 'blocked',
                    '["quote_stale"]', '["item_unavailable"]', '1406', null, null);
  perform pg_temp.owner();
  update public.market_settings set quote_max_age_active = false;
  perform pg_temp.v('V10', pt, 'PT', jsonb_build_array(pg_temp.ln(l, '1')), 'blocked',
                    '["cost_unknown"]', '["item_unavailable"]', '1406', null, null);
  perform pg_temp.v('V11', pt, 'PT', jsonb_build_array(pg_temp.ln(k, '1')), 'blocked',
                    '["margin_below_minimum"]', '["item_unavailable"]', '1405', null, null);
  perform pg_temp.v('V11-boundary', pt, 'PT', jsonb_build_array(pg_temp.ln(a, '1')), 'ok', '[]', '[]', '1406', '500', '1906');

  got := pg_temp.v('V12', pt, 'PT', jsonb_build_array(pg_temp.ln(i, '1')), 'blocked',
                   '["price_unavailable"]', '["item_unavailable"]', null, null, null);
  perform pg_temp.chk_line('V12', got, 0, '1', null, null, 'price_unavailable');
  perform pg_temp.v('V12-unknown-variant', pt, 'PT', jsonb_build_array(pg_temp.ln(gen_random_uuid(), '1')),
                    'blocked', '["price_unavailable"]', '["item_unavailable"]', null, null, null);

  perform pg_temp.v('V13', pt, 'PT', jsonb_build_array(pg_temp.ln(j, '1')), 'blocked',
                    '["variant_not_sellable"]', '["item_unavailable"]', '1406', null, null);
  perform pg_temp.v('V14', pt, 'PT', jsonb_build_array(pg_temp.ln(n, '1')), 'blocked',
                    '["variant_not_sellable"]', '["item_unavailable"]', '1406', null, null);
  perform pg_temp.v('V15', pt, 'PT', jsonb_build_array(pg_temp.ln(o, '1')), 'blocked',
                    '["variant_not_sellable"]', '["item_unavailable"]', '1406', null, null);
  perform pg_temp.v('V16', pt, 'PT', jsonb_build_array(pg_temp.ln(p, '1')), 'blocked',
                    '["variant_not_sellable"]', '["item_unavailable"]', '1406', null, null);

  perform pg_temp.owner();
  update public.markets set state = 'open' where id = pt;
  perform pg_temp.v('V17-open', pt, 'PT', jsonb_build_array(pg_temp.ln(a, '1')), 'ok', '[]', '[]', '1406', '500', '1906');
  perform pg_temp.owner();
  update public.markets set state = 'closed' where id = pt;
  got := pg_temp.v('V17-closed', pt, 'PT', jsonb_build_array(pg_temp.ln(a, '1')), 'blocked',
                   '["market_not_open"]', '["market_not_open"]', null, null, null);
  perform pg_temp.chk_line('V17-closed', got, 0, '1', null, null, 'not_evaluated');
  if got->'currency' <> 'null'::jsonb or got->'paymentMethods' <> '[]'::jsonb then
    raise exception 'V17 a closed market must not expose currency or methods: %', got;
  end if;
  perform pg_temp.v('V17-closed-empty', pt, 'PT', '[]'::jsonb, 'blocked',
                    '["market_not_open"]', '["market_not_open"]', null, null, null);
  perform pg_temp.owner();
  update public.markets set state = 'waitlist' where id = pt;
  perform pg_temp.v('V17-waitlist', pt, 'PT', jsonb_build_array(pg_temp.ln(a, '1')), 'blocked',
                    '["market_not_open"]', '["market_not_open"]', null, null, null);
  perform pg_temp.owner();
  update public.markets set state = 'paused' where id = pt;
  perform pg_temp.v('V17-paused', pt, 'PT', jsonb_build_array(pg_temp.ln(a, '1')), 'blocked',
                    '["market_not_open"]', '["market_not_open"]', null, null, null);
  perform pg_temp.v('V17-unknown-market', gen_random_uuid(), 'PT', jsonb_build_array(pg_temp.ln(a, '1')), 'blocked',
                    '["market_not_open"]', '["market_not_open"]', null, null, null);
  perform pg_temp.v('V17-null-market', null, 'PT', jsonb_build_array(pg_temp.ln(a, '1')), 'blocked',
                    '["market_not_open"]', '["market_not_open"]', null, null, null);
  perform pg_temp.v('V17-seeded-closed-market', gb, 'GB', jsonb_build_array(pg_temp.ln(a, '1')), 'blocked',
                    '["market_not_open"]', '["market_not_open"]', null, null, null);
  perform pg_temp.owner();
  update public.markets set state = 'pilot' where id = pt;

  got := pg_temp.v('V18', pt, 'ES', jsonb_build_array(pg_temp.ln(a, '1')), 'blocked',
                   '["destination_not_served"]', '["destination_not_served"]', null, null, null);
  perform pg_temp.chk_line('V18', got, 0, '1', null, null, 'not_evaluated');
  perform pg_temp.v('V18-null-country', pt, null, jsonb_build_array(pg_temp.ln(a, '1')), 'blocked',
                    '["destination_not_served"]', '["destination_not_served"]', null, null, null);
  perform pg_temp.v('V18-lowercase-country', pt, ' pt ', jsonb_build_array(pg_temp.ln(a, '1')), 'ok',
                    '[]', '[]', '1406', '500', '1906');

  got := pg_temp.v('V19', pt, 'PT', jsonb_build_array(pg_temp.ln(m, '1')), 'blocked',
                   '["price_currency_mismatch"]', '["item_unavailable"]', null, null, null);
  if got->>'currency' <> 'EUR' then raise exception 'V19 currency must be the market currency'; end if;

  perform pg_temp.owner();
  select count(*) into cnt from public.market_tax_rules where active;
  if cnt <> 0 then raise exception 'V20 no tax rule may be active, so tax stays not_modeled with null cents'; end if;
  perform pg_temp.v('V20', pt, 'PT', jsonb_build_array(pg_temp.ln(a, '1'), pg_temp.ln(b, '1')), 'ok',
                    '[]', '[]', '2801', '500', '3301');

  perform pg_temp.v('V21-zero', pt, 'PT', jsonb_build_array(pg_temp.ln(a, '0')), 'blocked',
                    '["cart_quantity_invalid"]', '["cart_quantity_invalid"]', null, null, null);
  perform pg_temp.v('V21-negative', pt, 'PT', jsonb_build_array(pg_temp.ln(a, '-1')), 'blocked',
                    '["cart_quantity_invalid"]', '["cart_quantity_invalid"]', null, null, null);
  perform pg_temp.v('V21-fraction', pt, 'PT', jsonb_build_array(pg_temp.ln(a, '1.5')), 'blocked',
                    '["cart_quantity_invalid"]', '["cart_quantity_invalid"]', null, null, null);
  perform pg_temp.v('V21-string', pt, 'PT', jsonb_build_array(pg_temp.ln(a, '"2"')), 'blocked',
                    '["cart_quantity_invalid"]', '["cart_quantity_invalid"]', null, null, null);
  perform pg_temp.v('V21-null', pt, 'PT', jsonb_build_array(pg_temp.ln(a, 'null')), 'blocked',
                    '["cart_quantity_invalid"]', '["cart_quantity_invalid"]', null, null, null);
  perform pg_temp.v('V21-boolean', pt, 'PT', jsonb_build_array(pg_temp.ln(a, 'true')), 'blocked',
                    '["cart_quantity_invalid"]', '["cart_quantity_invalid"]', null, null, null);
  perform pg_temp.v('V21-missing', pt, 'PT', jsonb_build_array(jsonb_build_object('variantId', a)), 'blocked',
                    '["cart_quantity_invalid"]', '["cart_quantity_invalid"]', null, null, null);
  perform pg_temp.v('V21-minus-infinity', pt, 'PT', jsonb_build_array(pg_temp.ln(a, '-1e400')), 'blocked',
                    '["cart_quantity_invalid"]', '["cart_quantity_invalid"]', null, null, null);
  perform pg_temp.v('V21-11', pt, 'PT', jsonb_build_array(pg_temp.ln(a, '11')), 'blocked',
                    '["cart_quantity_too_large"]', '["cart_quantity_too_large"]', null, null, null);
  perform pg_temp.v('V21-999', pt, 'PT', jsonb_build_array(pg_temp.ln(a, '999')), 'blocked',
                    '["cart_quantity_too_large"]', '["cart_quantity_too_large"]', null, null, null);
  perform pg_temp.v('V21-1000', pt, 'PT', jsonb_build_array(pg_temp.ln(a, '1000')), 'blocked',
                    '["cart_quantity_too_large"]', '["cart_quantity_too_large"]', null, null, null);
  perform pg_temp.v('V21-1e30', pt, 'PT', jsonb_build_array(pg_temp.ln(a, '1e30')), 'blocked',
                    '["cart_quantity_too_large"]', '["cart_quantity_too_large"]', null, null, null);
  perform pg_temp.v('V21-infinity', pt, 'PT', jsonb_build_array(pg_temp.ln(a, '1e400')), 'blocked',
                    '["cart_quantity_too_large"]', '["cart_quantity_too_large"]', null, null, null);
  perform pg_temp.v('V21-integral-decimal', pt, 'PT', jsonb_build_array(pg_temp.ln(a, '1.0')), 'ok',
                    '[]', '[]', '1406', '500', '1906');

  perform pg_temp.v('V22-edge', pt, 'PT',
    jsonb_build_array(pg_temp.ln(h, '10'), pg_temp.ln(q, '10'), pg_temp.ln(g, '1')),
    'ok', '[]', '[]', '2000008647', '147475000', '2147483647');
  perform pg_temp.v('V22-over', pt, 'PT',
    jsonb_build_array(pg_temp.ln(h, '10'), pg_temp.ln(q, '10'), pg_temp.ln(g, '1'), pg_temp.ln(b, '1')),
    'blocked', '["total_too_large"]', '["total_too_large"]', '2000010042', '147475000', null);

  got := pg_temp.v('V23-sum', pt, 'PT', jsonb_build_array(pg_temp.ln(a, '1'), pg_temp.ln(a, '2')),
                   'ok', '[]', '[]', '4218', '1500', '5718');
  if jsonb_array_length(got->'lines') <> 1 then raise exception 'V23 duplicates must merge into one line'; end if;
  perform pg_temp.chk_line('V23-sum', got, 0, '3', '1406', '4218', 'ok');
  got := pg_temp.v('V23-case', pt, 'PT',
    jsonb_build_array(pg_temp.lt(upper(a::text), '1'), pg_temp.lt(lower(a::text), '1')),
    'ok', '[]', '[]', '2812', '1000', '3812');
  if jsonb_array_length(got->'lines') <> 1 then raise exception 'V23 the same UUID in upper and lower case must merge'; end if;
  perform pg_temp.chk_line('V23-case', got, 0, '2', '1406', '2812', 'ok');
  perform pg_temp.v('V23-ceiling-sum', pt, 'PT', jsonb_build_array(pg_temp.ln(a, '5'), pg_temp.ln(a, '5')),
                    'ok', '[]', '[]', '14060', '5000', '19060');
  got := pg_temp.v('V23-too-many', pt, 'PT', jsonb_build_array(pg_temp.ln(a, '6'), pg_temp.ln(a, '5')),
                   'blocked', '["cart_quantity_too_large"]', '["cart_quantity_too_large"]', null, null, null);
  perform pg_temp.chk_line('V23-too-many', got, 0, null, null, null, 'cart_quantity_too_large');
  perform pg_temp.v('V23-poisoned', pt, 'PT', jsonb_build_array(pg_temp.ln(a, '2'), pg_temp.ln(a, '0')),
                    'blocked', '["cart_quantity_invalid"]', '["cart_quantity_invalid"]', null, null, null);
  got := pg_temp.v('V23-order', pt, 'PT',
    jsonb_build_array(pg_temp.ln(b, '1'), pg_temp.ln(a, '1'), pg_temp.ln(b, '1')),
    'ok', '[]', '[]', '4196', '500', '4696');
  if got->'lines'->0->>'variantId' <> b::text or got->'lines'->1->>'variantId' <> a::text
     or jsonb_array_length(got->'lines') <> 2 then
    raise exception 'V23 lines must keep the order of first appearance: %', got->'lines';
  end if;

  perform pg_temp.v('V24', pt, 'PT', '[]'::jsonb, 'blocked', '["cart_empty"]', '["cart_empty"]', '0', null, null);

  got := pg_temp.v('V25', pt, 'PT', jsonb_build_array(
    jsonb_build_object('variantId', a, 'quantity', 1, 'unitPriceCents', 1, 'price', 1, 'priceCents', 1,
                       'lineTotalCents', 1, 'shippingCents', 0, 'totalCents', 1, 'currency', 'USD')),
    'ok', '[]', '[]', '1406', '500', '1906');
  perform pg_temp.chk_line('V25', got, 0, '1', '1406', '1406', 'ok');

  perform pg_temp.v('V26', pt, 'PT', jsonb_build_array(
      pg_temp.ln(i, '1'), pg_temp.ln(j, '1'), pg_temp.ln(gen_random_uuid(), '1'), pg_temp.ln(d, '1'), pg_temp.ln(e, '1')),
    'blocked', '["price_unavailable", "variant_not_sellable", "quote_sandbox", "quote_manual"]',
    '["item_unavailable"]', null, null, null);

  perform pg_temp.owner();
  update public.payment_method_catalog set fee_bps = 9000 where code = 'card';
  perform pg_temp.v('V27-fee-rise', pt, 'PT', jsonb_build_array(pg_temp.ln(a, '1')), 'blocked',
                    '["margin_impossible"]', '["item_unavailable"]', '1406', null, null);
  perform pg_temp.owner();
  update public.payment_method_catalog set fee_bps = null where code = 'card';
  perform pg_temp.v('V27-fee-unknown', pt, 'PT', jsonb_build_array(pg_temp.ln(a, '1')), 'blocked',
                    '["payment_fee_unknown"]', '["item_unavailable"]', '1406', null, null);
  perform pg_temp.owner();
  update public.payment_method_catalog set fee_bps = 150 where code = 'card';
  update public.market_payment_methods set enabled = false where market_id = pt;
  got := pg_temp.v('V27-no-method', pt, 'PT', jsonb_build_array(pg_temp.ln(a, '1')), 'blocked',
                   '["payment_method_missing"]', '["item_unavailable"]', '1406', null, null);
  if got->'paymentMethods' <> '[]'::jsonb then raise exception 'V27 payment methods must be empty'; end if;
  perform pg_temp.owner();
  update public.market_payment_methods set enabled = true where market_id = pt;
  update public.pod_providers set environment = 'sandbox' where code = 'gelato';
  perform pg_temp.v('V27-provider-sandbox', pt, 'PT', jsonb_build_array(pg_temp.ln(a, '1')), 'blocked',
                    '["variant_not_sellable"]', '["item_unavailable"]', '1406', null, null);
  perform pg_temp.owner();
  update public.pod_providers set environment = 'production' where code = 'gelato';

  update public.markets set shipping_mode = 'flat_zone' where id = pt;
  insert into public.market_shipping_rates (market_id, zone, method, mode, amount_cents, currency, active)
  values (pt, 'default', 'free', 'fixed', 0, 'EUR', true);
  got := pg_temp.v('V06', pt, 'PT', jsonb_build_array(pg_temp.ln(c, '1')), 'ok', '[]', '[]', '2080', '0', '2080');
  if got->>'shippingStatus' <> 'included' then raise exception 'V06 flat zone shipping must be embedded: %', got; end if;
  perform pg_temp.v('V06-two', pt, 'PT', jsonb_build_array(pg_temp.ln(c, '2')), 'ok', '[]', '[]', '4160', '0', '4160');
  perform pg_temp.v('V06-flat-cost-includes-shipping', pt, 'PT', jsonb_build_array(pg_temp.ln(a, '1')), 'blocked',
                    '["margin_below_minimum"]', '["item_unavailable"]', '1406', null, null);
  perform pg_temp.owner();
  update public.market_shipping_rates set active = false where market_id = pt;
  perform pg_temp.v('V06-no-rate', pt, 'PT', jsonb_build_array(pg_temp.ln(c, '1')), 'blocked',
                    '["shipping_rate_missing"]', '["item_unavailable"]', '2080', null, null);
  perform pg_temp.owner();
  update public.market_shipping_rates set active = true where market_id = pt;
  update public.markets set shipping_mode = 'quoted' where id = pt;
  update public.market_shipping_rates set active = false where market_id = pt;

  perform pg_temp.owner();
  perform pg_temp.as_anon();
  perform pg_temp.hidden('public.market_variant_prices');
  perform pg_temp.hidden('public.markets');
  perform pg_temp.hidden('public.market_payment_methods');
  perform pg_temp.hidden('public.pod_cost_quotes');
  perform pg_temp.hidden('public.market_shipping_rates');
  perform pg_temp.expect(format('select public.shop_quote_blocker_add(%L::text[], %L)', '{}', 'x'), 'permission denied');
  perform pg_temp.expect(format('select public.shop_quote_public_code(%L)', 'x'), 'permission denied');
  perform pg_temp.expect(format('select public.shop_quote_calc(%L, %L, null, %L::jsonb)', pt, 'PT', '[]'), 'permission denied');
  perform pg_temp.expect(format('select public.shop_quote_diagnostics(%L, %L, null, %L::jsonb)', pt, 'PT', '[]'), 'permission denied');
  perform pg_temp.expect(format('select public.market_unit_economics_calc(%L, %L, 1406, true)', a, pt), 'permission denied');
  perform pg_temp.expect(format('select public.market_unit_economics(%L, %L, 1406, true)', a, pt), 'permission denied');

  perform pg_temp.owner();
  select count(*) into cnt from public.market_variant_prices where state = 'active';
  if cnt <> 16 then raise exception 'rows must exist before the RLS check, got %', cnt; end if;
  select count(*) into cnt from public.markets;
  if cnt < 4 then raise exception 'markets must exist before the RLS check, got %', cnt; end if;
  select count(*) into cnt from public.pod_cost_quotes;
  if cnt < 17 then raise exception 'quotes must exist before the RLS check, got %', cnt; end if;
  select count(*) into cnt from public.market_payment_methods;
  if cnt < 1 then raise exception 'payment methods must exist before the RLS check'; end if;
  select count(*) into cnt from public.market_shipping_rates;
  if cnt < 1 then raise exception 'shipping rates must exist before the RLS check'; end if;
  perform pg_temp.as_user(gen_random_uuid());
  perform pg_temp.hidden('public.market_variant_prices');
  perform pg_temp.hidden('public.markets');
  perform pg_temp.hidden('public.market_payment_methods');
  perform pg_temp.hidden('public.pod_cost_quotes');
  perform pg_temp.hidden('public.market_shipping_rates');
  got := public.shop_quote(pt, 'PT', null, jsonb_build_array(pg_temp.ln(a, '1')));
  perform pg_temp.chk('V01-authenticated', got, 'ok', '[]', '1406', '500', '1906');
  got := public.shop_quote(pt, 'PT', null, jsonb_build_array(pg_temp.ln(d, '1')));
  perform pg_temp.chk('V07-authenticated', got, 'blocked', '["item_unavailable"]', null, null, null);
  perform pg_temp.expect(format('select public.shop_quote_diagnostics(%L, %L, null, %L::jsonb)', pt, 'PT', '[]'), 'forbidden');
  perform pg_temp.expect(format('select public.market_unit_economics_calc(%L, %L, 1406, true)', a, pt), 'permission denied');
  perform pg_temp.expect(format('select public.shop_quote_calc(%L, %L, null, %L::jsonb)', pt, 'PT', '[]'), 'permission denied');

  perform pg_temp.owner();
  perform pg_temp.as_anon();
  perform pg_temp.expect(format('select public.shop_quote(%L, %L, null, null)', pt, 'PT'), 'quote_input_invalid');
  perform pg_temp.expect(format($q$select public.shop_quote(%L, 'PT', null, '{}'::jsonb)$q$, pt), 'quote_input_invalid');
  perform pg_temp.expect(format($q$select public.shop_quote(%L, 'PT', null, '["x"]'::jsonb)$q$, pt), 'quote_input_invalid');
  perform pg_temp.expect(format($q$select public.shop_quote(%L, 'PT', null, '[null]'::jsonb)$q$, pt), 'quote_input_invalid');
  perform pg_temp.expect(format($q$select public.shop_quote(%L, 'PT', null, '[[]]'::jsonb)$q$, pt), 'quote_input_invalid');
  perform pg_temp.expect(format($q$select public.shop_quote(%L, 'PT', null, '[{"quantity": 1}]'::jsonb)$q$, pt), 'quote_input_invalid');
  perform pg_temp.expect(format($q$select public.shop_quote(%L, 'PT', null, '[{"variantId": 5, "quantity": 1}]'::jsonb)$q$, pt),
    'quote_input_invalid');
  perform pg_temp.expect(format($q$select public.shop_quote(%L, 'PT', null, '[{"variantId": "nope", "quantity": 1}]'::jsonb)$q$, pt),
    'quote_input_invalid');
  perform pg_temp.expect(format($q$select public.shop_quote(%L, 'PT', null, (select jsonb_agg(%L::jsonb) from generate_series(1, 21)))$q$,
    pt, pg_temp.ln(a, '1')::text), 'quote_input_invalid');
  perform pg_temp.expect(format($q$select public.shop_quote(%L, 'PT', repeat('x', 81), '[]'::jsonb)$q$, pt), 'quote_input_invalid');
  perform pg_temp.expect(format($q$select public.shop_quote(%L, 'ABCDEFGHI', null, '[]'::jsonb)$q$, pt), 'quote_input_invalid');
  perform pg_temp.v('V29-region-80', pt, 'PT', jsonb_build_array(pg_temp.ln(a, '1')), 'ok', '[]', '[]', '1406', '500', '1906');
  got := public.shop_quote(pt, 'PT', repeat('x', 80), jsonb_build_array(pg_temp.ln(a, '1')));
  perform pg_temp.chk('V29-region-80', got, 'ok', '[]', '1406', '500', '1906');
  got := public.shop_quote(pt, 'PT', ' Lisboa ', jsonb_build_array(pg_temp.ln(a, '1')));
  perform pg_temp.chk('V29-region-ignored', got, 'ok', '[]', '1406', '500', '1906');
  got := public.shop_quote(pt, 'ABCDEFGH', null, jsonb_build_array(pg_temp.ln(a, '1')));
  perform pg_temp.chk('V29-country-8', got, 'blocked', '["destination_not_served"]', null, null, null);
  got := public.shop_quote(pt, 'PT', null, (select jsonb_agg(pg_temp.ln(a, '1')) from generate_series(1, 20)));
  perform pg_temp.chk('V29-twenty-lines', got, 'blocked', '["cart_quantity_too_large"]', null, null, null);

  perform pg_temp.owner();
  perform pg_temp.as_user(gen_random_uuid());
  perform pg_temp.expect(format('select public.shop_quote_diagnostics(%L, %L, null, %L::jsonb)', pt, 'PT', '[]'), 'forbidden');

  perform pg_temp.owner();
  select string_agg(tbl || ':' || total::text, ',' order by tbl) into after_counts
    from (
      select 'markets' as tbl, count(*) as total from public.markets
      union all select 'prices', count(*) from public.market_variant_prices
      union all select 'quotes', count(*) from public.pod_cost_quotes
      union all select 'log', count(*) from public.market_variant_price_log
      union all select 'states', count(*) from public.market_state_log
    ) x;
  if after_counts is distinct from before_counts then
    raise exception 'shop_quote must have no side effect: % then %', before_counts, after_counts;
  end if;

  raise exception 'L11 rollback marker';
exception when others then
  if sqlerrm <> 'L11 rollback marker' then raise; end if;
end $$;

rollback;
