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

create function pg_temp.expect_detail(p_sql text, p_error text, p_detail text) returns void
language plpgsql as $$
declare
  d text;
begin
  begin
    execute p_sql;
  exception when others then
    get stacked diagnostics d = pg_exception_detail;
    if sqlerrm = p_error and d is not distinct from p_detail then
      return;
    end if;
    raise;
  end;
  raise exception 'expected error % with detail %, got none: %', p_error, p_detail, p_sql;
end $$;

create function pg_temp.ver(p_id uuid) returns int
language sql stable as $$
  select version from public.market_variant_prices where id = p_id
$$;

create function pg_temp.cver(p_code text) returns int
language sql stable as $$
  select version from public.payment_method_catalog where code = p_code
$$;

create function pg_temp.mver(p_market uuid, p_method text) returns int
language sql stable as $$
  select version from public.market_payment_methods where market_id = p_market and method = p_method
$$;

create function pg_temp.rver(p_market uuid, p_zone text, p_method text) returns int
language sql stable as $$
  select version from public.market_shipping_rates where market_id = p_market and zone = p_zone and method = p_method
$$;

create function pg_temp.fver() returns int
language sql stable as $$
  select version from public.shop_margin_floors where currency = 'EUR'
$$;

create function pg_temp.eco(p_variant uuid, p_market uuid, p_price int, p_strict boolean default false) returns jsonb
language sql stable as $$
  select public.market_unit_economics(p_variant, p_market, p_price, p_strict)
$$;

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

create function pg_temp.set_role_actions(p_user uuid, p_key text, p_actions text[]) returns void
language plpgsql as $$
declare
  rid uuid;
begin
  insert into public.roles (key, name) values (p_key, p_key)
  on conflict (key) do update set name = excluded.name returning id into rid;
  delete from public.role_actions where role_id = rid;
  insert into public.role_actions (role_id, action_key) select rid, a from unnest(p_actions) a;
  update public.profiles set role_id = rid where id = p_user;
end $$;

create function pg_temp.quote_ok(p_variant uuid, p_link uuid, p_uid text, p_product int, p_ship int) returns void
language plpgsql as $$
begin
  perform public.pod_record_quote(p_variant, 'gelato', 'PT', null, 'EUR', p_product, p_ship, null, 3, 5,
                                  'q', null, p_uid, 'provider');
end $$;

do $$
declare
  admin_id uuid := (select p.id from public.profiles p join public.roles r on r.id = p.role_id
                     where r.key = 'admin' and r.is_system and p.status = 'approved' limit 1);
  admin_role uuid := (select p.role_id from public.profiles p where p.id = admin_id);
  vs uuid[] := array(
    select pv.id from public.product_variants pv
     where not exists (select 1 from public.stock_items si
                         join public.stock_balances sb on sb.item_id = si.id
                        where si.variant_id = pv.id and (sb.physical <> 0 or sb.reserved <> 0))
     order by pv.id
     limit 6);
  v1 uuid; v2 uuid; v3 uuid; v4 uuid; v5 uuid; v6 uuid;
  pt uuid := (select id from public.markets where country_code = 'PT');
  gb uuid := (select id from public.markets where country_code = 'GB');
  us uuid := (select id from public.markets where country_code = 'US');
  l1 uuid; l2 uuid; l3 uuid; l5 uuid; l6 uuid;
  p1 uuid; p2 uuid; p3 uuid; p4 uuid; p5 uuid; p6 uuid; p7 uuid; p8 uuid; p9 uuid;
  eco jsonb;
  n int;
begin
  if admin_id is null or cardinality(vs) < 6 or pt is null or gb is null or us is null then
    raise exception 'needs an approved admin, six product variants and the seeded markets';
  end if;
  v1 := vs[1]; v2 := vs[2]; v3 := vs[3]; v4 := vs[4]; v5 := vs[5]; v6 := vs[6];
  update public.product_variants set supply = 'external' where id in (v1, v2, v3, v5, v6);
  alter table public.profiles disable trigger profiles_guard_trg;

  select count(*) into n from public.market_variant_prices;
  if n <> 0 then raise exception 'no price may be seeded'; end if;
  select count(*) into n from public.market_shipping_rates;
  if n <> 0 then raise exception 'no shipping rate may be seeded'; end if;
  select count(*) into n from public.market_tax_rules;
  if n <> 0 then raise exception 'no tax rule may be seeded'; end if;
  select count(*) into n from public.market_payment_methods;
  if n <> 0 then raise exception 'no market payment method may be seeded'; end if;
  select count(*) into n from public.payment_method_catalog
   where fee_bps is not null or fee_fixed_cents is not null or fee_currency is not null;
  if n <> 0 then raise exception 'no payment fee may be seeded'; end if;
  select count(*) into n from public.payment_method_catalog;
  if n <> 5 then raise exception 'catalog must have the five seeded methods, got %', n; end if;
  select count(*) into n from public.payment_method_fee_log;
  if n <> 0 then raise exception 'fee log must start empty'; end if;
  select count(*) into n from public.markets where min_margin_kind is not null or min_margin_value is not null;
  if n <> 0 then raise exception 'minimum margin must stay null until the owner defines it'; end if;
  select count(*) into n from public.shop_margin_floors where currency = 'EUR' and min_cents = 1000 and version = 1;
  if n <> 1 then raise exception 'the EUR floor must be seeded at 1000 cents'; end if;
  select count(*) into n from public.shop_margin_floors;
  if n <> 1 then raise exception 'only the EUR floor may be seeded'; end if;
  select count(*) into n from public.shop_settings
   where daily_order_cap is null and weekly_order_cap is null and weekly_order_cap_default = 10 and not weekly_order_cap_active;
  if n <> 1 then raise exception 'store cap must be seeded off with no daily or weekly value'; end if;
  alter table public.shop_margin_floors disable trigger shop_margin_floors_no_delete_trg;
  delete from public.shop_margin_floors;
  alter table public.shop_margin_floors enable trigger shop_margin_floors_no_delete_trg;
  if (select quote_max_age_active or quote_max_age_days <> 7 from public.market_settings) then
    raise exception 'quote age limit must be seeded as 7 days and inactive';
  end if;
  if to_regprocedure('public.pod_record_quote(uuid,text,text,text,text,int,int,text,int,int,text,timestamptz)') is not null then
    raise exception 'the old pod_record_quote signature must be gone';
  end if;
  if not exists (select 1 from information_schema.columns
                  where table_name = 'pod_cost_quotes' and column_name = 'environment' and column_default like '%sandbox%') then
    raise exception 'environment must default to sandbox';
  end if;
  if not exists (select 1 from information_schema.columns
                  where table_name = 'pod_cost_quotes' and column_name = 'source' and column_default like '%manual%') then
    raise exception 'source must default to manual';
  end if;

  perform pg_temp.expect('truncate public.market_variant_price_log', 'forbidden');
  perform pg_temp.expect('truncate public.market_variant_prices cascade', 'forbidden');
  perform pg_temp.expect('truncate public.payment_method_fee_log', 'forbidden');
  perform pg_temp.expect('update public.markets set duty_mode = ''ddp''', 'new row for relation');
  perform pg_temp.expect('update public.payment_method_catalog set allowed_countries = array[''PT'', ''ES''] where code = ''mb_way''',
    'new row for relation');
  perform pg_temp.expect('update public.payment_method_catalog set allowed_countries = null where code = ''multibanco''',
    'new row for relation');
  perform pg_temp.expect('update public.payment_method_catalog set allowed_countries = null where code = ''mb_way''',
    'new row for relation');
  perform pg_temp.expect('update public.payment_method_catalog set allowed_currencies = array[''GBP''] where code = ''mb_way''',
    'new row for relation');
  perform pg_temp.expect(format(
    $q$insert into public.market_tax_rules (market_id, code, kind, active, notes) values (%L, 'x_rule', 'vat', true, '[confirmar]')$q$, pt),
    'new row for relation');
  perform pg_temp.expect(format(
    $q$insert into public.market_tax_rules (market_id, code, kind, duty_mode, notes) values (%L, 'x_rule', 'vat', 'ddp', '[confirmar]')$q$, pt),
    'new row for relation');
  perform pg_temp.expect(format(
    $q$insert into public.market_tax_rules (market_id, code, kind, notes) values (%L, 'x_rule', 'vat', 'sem marca')$q$, pt),
    'new row for relation');
  perform pg_temp.expect(format(
    $q$insert into public.market_payment_methods (market_id, method, enabled) values (%L, 'mb_way', true)$q$, gb),
    'payment_method_not_allowed');
  perform pg_temp.expect(format(
    $q$insert into public.market_variant_prices (market_id, variant_id, currency, price_cents) values (%L, %L, 'EUR', 0)$q$, pt, v1),
    'new row for relation');

  perform pg_temp.as_user(gen_random_uuid());
  perform pg_temp.expect(format($q$select public.market_price_set(%L, %L, 1000, null)$q$, pt, v1), 'forbidden');
  perform pg_temp.expect($q$select public.market_price_activate(gen_random_uuid(), 1)$q$, 'forbidden');
  perform pg_temp.expect($q$select public.market_price_retire(gen_random_uuid(), 1)$q$, 'forbidden');
  perform pg_temp.expect(format($q$select public.market_unit_economics(%L, %L, 1000)$q$, v1, pt), 'forbidden');
  perform pg_temp.expect(format($q$select public.market_shipping_rate_set(%L, 'default', 'standard', 'quoted', null, false, null)$q$, pt),
    'forbidden');
  perform pg_temp.expect(format($q$select public.market_payment_method_set(%L, 'card', false, 0, null)$q$, pt), 'forbidden');
  perform pg_temp.expect($q$select public.payment_method_fee_set('card', 1, 1, 'EUR', 1)$q$, 'forbidden');
  perform pg_temp.expect(format($q$select public.market_tax_rule_set(%L, 'x', 'vat', null, null, null, '[confirmar]', null)$q$, pt),
    'forbidden');
  perform pg_temp.expect('select public.market_fee_cents(1, 1, 1)', 'permission denied');
  perform pg_temp.expect('select public.market_margin_required_cents(1, ''percent_bps'', 1)', 'permission denied');
  perform pg_temp.expect('select public.market_price_meets(1, 0, 1, ''percent_bps'', 1, 1, 1)', 'permission denied');
  perform pg_temp.expect(format('select public.market_unit_economics_calc(%L, %L, 1, true)', v1, pt), 'permission denied');
  perform pg_temp.expect(format('select public.market_active_prices_gate(%L, true)', pt), 'permission denied');
  perform pg_temp.expect(format('select public.market_price_ready(%L, %L, true)', v1, pt), 'permission denied');
  perform pg_temp.expect('select public.market_economics_raise(''{}''::jsonb)', 'permission denied');
  perform pg_temp.expect(format('select public.market_variant_has_active_price(%L)', v1), 'permission denied');
  perform pg_temp.expect('insert into public.market_variant_prices (price_cents) values (1)', 'permission denied');
  perform pg_temp.expect('update public.market_variant_prices set price_cents = 1', 'permission denied');
  perform pg_temp.expect('delete from public.market_variant_prices', 'permission denied');
  perform pg_temp.expect('truncate public.market_variant_prices', 'permission denied');
  perform pg_temp.expect('truncate public.market_variant_price_log', 'permission denied');
  perform pg_temp.expect('update public.payment_method_catalog set fee_bps = 1', 'permission denied');
  perform pg_temp.expect('update public.market_tax_rules set notes = notes', 'permission denied');
  perform pg_temp.expect('insert into public.payment_method_fee_log (method, affected_active_prices) values (''card'', 0)',
    'permission denied');
  perform pg_temp.owner();

  perform pg_temp.as_user(admin_id);
  l1 := public.pod_link_variant(v1, 'gelato', 'uid-l10-1', '{}'::jsonb, null);
  l2 := public.pod_link_variant(v2, 'gelato', 'uid-l10-2', '{}'::jsonb, null);
  l3 := public.pod_link_variant(v3, 'gelato', 'uid-l10-3', '{}'::jsonb, null);
  l5 := public.pod_link_variant(v5, 'gelato', 'uid-l10-5', '{}'::jsonb, null);
  l6 := public.pod_link_variant(v6, 'gelato', 'uid-l10-6', '{}'::jsonb, null);
  perform public.pod_set_destination(l1, 'PT', 'verified', 'PT', 'evidence l1', null);
  perform public.pod_set_destination(l2, 'PT', 'verified', 'PT', 'evidence l2', null);
  perform public.pod_set_destination(l3, 'GB', 'verified', 'GB', 'evidence l3', null);
  perform public.pod_set_destination(l5, 'PT', 'verified', 'PT', 'evidence l5', null);
  perform public.pod_set_destination(l6, 'PT', 'verified', 'PT', 'evidence l6', null);
  perform public.pod_set_link_status(l1, 'verified', 1);
  perform public.pod_set_link_status(l2, 'verified', 1);
  perform public.pod_set_link_status(l3, 'verified', 1);
  perform public.pod_set_link_status(l5, 'verified', 1);
  perform public.pod_set_link_status(l6, 'verified', 1);

  perform pg_temp.expect(format($q$select public.market_price_set(%L, %L, 0, null)$q$, pt, v1), 'setting_invalid');
  perform pg_temp.expect(format($q$select public.market_price_set(%L, %L, 100000001, null)$q$, pt, v1), 'setting_invalid');
  perform pg_temp.expect(format($q$select public.market_price_set(%L, %L, null, null)$q$, pt, v1), 'setting_invalid');
  perform pg_temp.expect(format($q$select public.market_price_set(gen_random_uuid(), %L, 1000, null)$q$, v1), 'market_not_found');
  perform pg_temp.expect(format($q$select public.market_price_set(%L, gen_random_uuid(), 1000, null)$q$, pt), 'variant_not_found');
  perform pg_temp.expect(format($q$select public.market_price_set(%L, %L, 1000, 1)$q$, pt, v1), 'version_conflict');
  perform pg_temp.expect($q$select public.market_price_activate(gen_random_uuid(), 1)$q$, 'price_not_found');
  perform pg_temp.expect($q$select public.market_price_retire(gen_random_uuid(), 1)$q$, 'price_not_found');

  p4 := public.market_price_set(pt, v4, 2000, null);
  perform pg_temp.expect(format($q$select public.market_price_activate(%L, 1)$q$, p4), 'variant_not_external');
  p3 := public.market_price_set(pt, v3, 2000, null);
  perform pg_temp.expect(format($q$select public.market_price_activate(%L, 1)$q$, p3), 'pod_destination_not_verified');
  perform public.pod_set_link_status(l3, 'draft', 2);
  perform pg_temp.expect(format($q$select public.market_price_activate(%L, 1)$q$, p3), 'pod_link_not_verified');
  perform public.pod_set_link_status(l3, 'verified', 3);

  perform pg_temp.expect(format(
    $q$select public.pod_record_quote(%L, 'gelato', 'PT', null, 'EUR', 1000, 500, null, 3, 5, 'q', null, 'other-uid', 'provider')$q$, v1),
    'pod_product_uid_mismatch');
  perform pg_temp.expect(format(
    $q$select public.pod_record_quote(%L, 'gelato', 'PT', null, 'EUR', -1, 500, null, 3, 5, 'q', null, 'uid-l10-1', 'provider')$q$, v1),
    'setting_invalid');
  perform pg_temp.expect(format(
    $q$select public.pod_record_quote(%L, 'gelato', 'PT', null, 'EUR', 100000001, 500, null, 3, 5, 'q', null, 'uid-l10-1', 'provider')$q$, v1),
    'setting_invalid');
  perform pg_temp.expect(format(
    $q$select public.pod_record_quote(%L, 'gelato', 'PT', null, 'EUR', 1000, 100000001, null, 3, 5, 'q', null, 'uid-l10-1', 'provider')$q$, v1),
    'setting_invalid');
  perform pg_temp.expect(format(
    $q$select public.pod_record_quote(%L, 'gelato', 'PT', null, 'EUR', 1000, -5, null, 3, 5, 'q', null, 'uid-l10-1', 'provider')$q$, v1),
    'setting_invalid');
  perform pg_temp.expect(format(
    $q$select public.pod_record_quote(%L, 'gelato', 'PT', null, 'EUR', 1000, 500, null, 3, 400, 'q', null, 'uid-l10-1', 'provider')$q$, v1),
    'setting_invalid');
  perform pg_temp.expect(format(
    $q$select public.pod_record_quote(%L, 'gelato', 'PT', null, 'EUR', 1000, 500, null, 366, 366, 'q', null, 'uid-l10-1', 'provider')$q$, v1),
    'setting_invalid');
  perform pg_temp.expect(format(
    $q$select public.pod_record_quote(%L, 'gelato', 'PT', null, 'EUR', 1000, 500, null, 6, 5, 'q', null, 'uid-l10-1', 'provider')$q$, v1),
    'setting_invalid');
  perform pg_temp.expect(format(
    $q$select public.pod_record_quote(%L, 'gelato', 'PT', null, 'EUR', 1000, 500, null, 3, 5, 'q', null, 'uid-l10-1', 'other')$q$, v1),
    'setting_invalid');
  perform pg_temp.expect(format(
    $q$select public.pod_record_quote(%L, 'gelato', 'PT', null, 'EUR', 1000, 500, null, 3, 5, 'q', now() - interval '1 day', 'uid-l10-1', 'provider')$q$, v1),
    'setting_invalid');
  perform pg_temp.expect(format(
    $q$select public.pod_record_quote(%L, 'gelato', 'ZZ', null, 'EUR', 1000, 500, null, 3, 5, 'q', null, 'uid-l10-1', 'provider')$q$, v1),
    'setting_invalid');

  p1 := public.market_price_set(pt, v1, 1400, null);
  if pg_temp.ver(p1) <> 1 then raise exception 'new draft must start at version 1'; end if;
  perform pg_temp.expect(format($q$select public.market_price_set(%L, %L, 1500, null)$q$, pt, v1), 'version_conflict');
  perform pg_temp.expect(format($q$select public.market_price_set(%L, %L, 1500, 9)$q$, pt, v1), 'version_conflict');
  perform pg_temp.expect(format($q$select public.market_price_activate(%L, null)$q$, p1), 'version_conflict');
  perform pg_temp.expect(format($q$select public.market_price_activate(%L, 1)$q$, p1), 'cost_unknown');
  if pg_temp.eco(v1, pt, null)->>'status' <> 'cost_unknown'
     or (pg_temp.eco(v1, pt, null)->'cost_cents') <> 'null'::jsonb then
    raise exception 'unknown cost must be reported, never turned into zero';
  end if;

  perform public.pod_record_quote(v1, 'gelato', 'PT', null, 'EUR', 1000, 500, null, 3, 5, 'q1', null, 'uid-l10-1', 'provider');
  select count(*) into n from public.pod_cost_quotes
   where variant_id = v1 and environment = 'sandbox' and source = 'provider';
  if n <> 1 then raise exception 'quote must store the provider environment and the source'; end if;
  perform pg_temp.expect(format($q$select public.market_price_activate(%L, 1)$q$, p1), 'quote_sandbox');
  if pg_temp.eco(v1, pt, 1400)->>'status' <> 'margin_unset' then
    raise exception 'a sandbox quote must still serve drafts (not strict)';
  end if;

  perform pg_temp.owner();
  update public.pod_providers set active = true, environment = 'production' where code = 'gelato';
  perform pg_temp.as_user(admin_id);
  perform public.pod_record_quote(v1, 'gelato', 'PT', null, 'EUR', 1000, 500, null, 3, 5, 'q1m', null, 'uid-l10-1', 'manual');
  perform pg_temp.expect(format($q$select public.market_price_activate(%L, 1)$q$, p1), 'quote_manual');
  perform pg_temp.quote_ok(v1, l1, 'uid-l10-1', 1000, 500);
  perform pg_temp.expect(format($q$select public.market_price_activate(%L, 1)$q$, p1), 'margin_unset');
  perform pg_temp.expect($q$select public.shop_margin_floor_set('EUR', 350, 'floor', 1)$q$, 'version_conflict');
  perform public.shop_margin_floor_set('EUR', 350, 'floor', null);
  perform pg_temp.expect(format($q$select public.market_price_activate(%L, 1)$q$, p1), 'payment_method_missing');

  perform pg_temp.expect(format($q$select public.market_payment_method_set(%L, 'mb_way', true, 0, null)$q$, gb), 'payment_method_not_allowed');
  perform pg_temp.expect(format($q$select public.market_payment_method_set(%L, 'multibanco', true, 0, null)$q$, us), 'payment_method_not_allowed');
  perform pg_temp.expect(format($q$select public.market_payment_method_set(%L, 'unknown', true, 0, null)$q$, pt), 'payment_method_not_found');
  perform pg_temp.expect(format($q$select public.market_payment_method_set(%L, 'card', true, 0, 3)$q$, pt), 'version_conflict');
  perform public.market_payment_method_set(pt, 'mb_way', true, 1, null);
  perform public.market_payment_method_set(pt, 'mb_way', false, 1, 1);
  perform pg_temp.expect(format($q$select public.market_payment_method_set(%L, 'mb_way', false, 1, null)$q$, pt), 'version_conflict');
  perform public.market_payment_method_set(pt, 'card', true, 0, null);
  perform pg_temp.expect(format($q$select public.market_price_activate(%L, 1)$q$, p1), 'payment_fee_unknown');
  if pg_temp.eco(v1, pt, null)->>'status' <> 'fee_unknown' then raise exception 'null fee must block'; end if;

  perform pg_temp.expect($q$select public.payment_method_fee_set('card', 150, 25, null, 1)$q$, 'setting_invalid');
  perform pg_temp.expect($q$select public.payment_method_fee_set('card', 10001, 25, 'EUR', 1)$q$, 'setting_invalid');
  perform pg_temp.expect($q$select public.payment_method_fee_set('card', 150, 25, 'EUR', 5)$q$, 'version_conflict');
  perform pg_temp.expect($q$select public.payment_method_fee_set('nope', 150, 25, 'EUR', 1)$q$, 'payment_method_not_found');
  perform public.payment_method_fee_set('card', 150, 25, 'EUR', 1);

  eco := pg_temp.eco(v1, pt, null);
  if eco->>'status' <> 'below_minimum' or (eco->>'price_cents')::int <> 1400 or (eco->>'total_cents')::int <> 1900
     or (eco->>'fee_cents')::int <> 54 or (eco->>'margin_required_cents')::int <> 350
     or (eco->>'margin_cents')::int <> 346 or (eco->>'min_price_cents')::int <> 1404
     or (eco->>'shortfall_cents')::int <> 4 or (eco->>'cost_cents')::int <> 1000
     or (eco->>'shipping_charged_cents')::int <> 500 or eco->>'fee_method' <> 'card'
     or eco->>'tax_status' <> 'not_modeled' or (eco->'tax_cents') <> 'null'::jsonb
     or eco->>'shipping_mode' <> 'quoted' then
    raise exception 'economics vector 1400 failed: %', eco;
  end if;
  perform pg_temp.expect_detail(format($q$select public.market_price_activate(%L, 1)$q$, p1),
    'margin_below_minimum', 'shortfall_cents=4 min_price_cents=1404 currency=EUR');
  perform public.market_price_set(pt, v1, 1403, 1);
  perform pg_temp.expect_detail(format($q$select public.market_price_activate(%L, 2)$q$, p1),
    'margin_below_minimum', 'shortfall_cents=1 min_price_cents=1404 currency=EUR');
  select count(*) into n from public.market_variant_prices where id = p1 and state = 'active';
  if n <> 0 then raise exception 'a refused activation must leave the price a draft'; end if;
  perform public.market_price_set(pt, v1, 1404, 2);
  eco := pg_temp.eco(v1, pt, null);
  if eco->>'status' <> 'ok' or (eco->>'fee_cents')::int <> 54 or (eco->>'margin_cents')::int <> 350
     or (eco->>'shortfall_cents')::int <> 0 then
    raise exception 'economics vector 1404 failed: %', eco;
  end if;

  eco := public.market_price_activate(p1, 3);
  if eco->>'status' <> 'ok' then raise exception 'activation must return the economics snapshot'; end if;
  select count(*) into n from public.market_variant_prices
   where id = p1 and state = 'active' and activated_at is not null and price_cents = 1404;
  if n <> 1 then raise exception 'price must be active'; end if;
  perform pg_temp.expect(format($q$select public.market_price_activate(%L, 4)$q$, p1), 'setting_invalid');
  select count(*) into n from public.market_variant_price_log where price_id = p1 and event = 'set';
  if n <> 3 then raise exception 'three set events expected, got %', n; end if;
  select count(*) into n from public.market_variant_price_log
   where price_id = p1 and event = 'set' and previous_price_cents = 1400;
  if n <> 1 then raise exception 'the second set must keep the previous price'; end if;
  select count(*) into n from public.market_variant_price_log
   where price_id = p1 and event = 'activate' and economics->>'status' = 'ok';
  if n <> 1 then raise exception 'activation must log the economics snapshot'; end if;

  p2 := public.market_price_set(pt, v1, 1500, null);
  if p2 = p1 then raise exception 'a new price over an active one must be a new row'; end if;
  select count(*) into n from public.market_variant_prices where id = p1 and state = 'active' and price_cents = 1404;
  if n <> 1 then raise exception 'the active price must not change while a draft is edited'; end if;
  perform public.market_price_activate(p2, 1);
  select count(*) into n from public.market_variant_prices where id = p1 and state = 'retired' and price_cents = 1404;
  if n <> 1 then raise exception 'the old price must be retired, not deleted'; end if;
  select count(*) into n from public.market_variant_prices where market_id = pt and variant_id = v1 and state = 'active';
  if n <> 1 then raise exception 'exactly one active price per market and variation'; end if;
  select count(*) into n from public.market_variant_price_log where variant_id = v1 and event = 'retire';
  if n <> 1 then raise exception 'retirement must be logged'; end if;

  perform public.payment_method_fee_set('card', 200, 25, 'EUR', 2);
  eco := pg_temp.eco(v1, pt, 1406);
  if eco->>'status' <> 'below_minimum' or (eco->>'fee_cents')::int <> 63 or (eco->>'margin_cents')::int <> 343
     or (eco->>'min_price_cents')::int <> 1413 or (eco->>'shortfall_cents')::int <> 7 then
    raise exception 'fee rise vector failed: %', eco;
  end if;
  perform public.payment_method_fee_set('card', 150, 25, 'EUR', 3);
  select count(*) into n from public.payment_method_fee_log where method = 'card' and affected_active_prices = 0;
  if n <> 3 then raise exception 'every fee change must be logged, got %', n; end if;

  perform public.market_price_retire(p2, pg_temp.ver(p2));
  select count(*) into n from public.market_variant_prices where market_id = pt and variant_id = v1 and state = 'active';
  if n <> 0 then raise exception 'retire must leave no active price'; end if;
  perform pg_temp.expect(format($q$select public.market_price_retire(%L, %L)$q$, p2, pg_temp.ver(p2)), 'setting_invalid');
  perform pg_temp.expect(format($q$select public.market_price_retire(%L, 99)$q$, p1), 'version_conflict');

  perform public.pod_record_quote(v1, 'gelato', 'PT', null, 'EUR', 1000, 500, 'express', 3, 5, 'q-express', null, 'uid-l10-1', 'provider');
  perform public.pod_record_quote(v1, 'gelato', 'PT', null, 'EUR', null, 500, null, null, null, 'q-null', null, 'uid-l10-1', 'provider');
  eco := pg_temp.eco(v1, pt, 3000);
  if eco->>'status' <> 'cost_unknown' or (eco->'cost_cents') <> 'null'::jsonb then
    raise exception 'any live line without cost must block even with a complete line, got %', eco;
  end if;

  perform pg_temp.quote_ok(v2, l2, 'uid-l10-2', 1000, 0);
  eco := pg_temp.eco(v2, pt, null);
  if eco->>'status' <> 'price_unknown' or (eco->>'cost_cents')::int <> 1000 or (eco->>'shipping_cents')::int <> 0
     or (eco->>'shipping_charged_cents')::int <> 0 or (eco->>'min_price_cents')::int <> 1396 then
    raise exception 'zero shipping vector failed: %', eco;
  end if;
  perform public.shop_margin_floor_set('EUR', 300, 'floor 300', pg_temp.fver());
  eco := pg_temp.eco(v2, pt, 1345);
  if eco->>'status' <> 'ok' or (eco->>'min_price_cents')::int <> 1345 or (eco->>'margin_cents')::int <> 300
     or (eco->>'fee_cents')::int <> 45 then
    raise exception 'absolute margin vector failed: %', eco;
  end if;
  if pg_temp.eco(v2, pt, 1344)->>'status' <> 'below_minimum' then
    raise exception 'one cent below the absolute minimum must fail';
  end if;
  perform public.shop_margin_floor_set('EUR', 100000000, 'floor max', pg_temp.fver());
  if pg_temp.eco(v2, pt, 5000)->>'status' <> 'impossible' then
    raise exception 'a floor above the reachable price must be impossible';
  end if;
  perform public.shop_margin_floor_set('EUR', 350, 'floor 350', pg_temp.fver());

  perform public.payment_method_fee_set('google_pay', 290, 0, 'EUR', 1);
  perform public.market_payment_method_set(pt, 'google_pay', true, 2, null);
  perform pg_temp.quote_ok(v3, l3, 'uid-l10-3', 1000, 500);
  eco := pg_temp.eco(v3, pt, 1405);
  if eco->>'status' <> 'ok' or (eco->>'min_price_cents')::int <> 1405 or eco->>'fee_method' <> 'google_pay'
     or (eco->>'fee_cents')::int <> 55 then
    raise exception 'two method vector failed: %', eco;
  end if;
  if pg_temp.eco(v3, pt, 1404)->>'status' <> 'below_minimum' then
    raise exception 'the dearest method must set the minimum';
  end if;

  perform public.market_payment_method_set(pt, 'apple_pay', false, 3, null);
  perform public.market_payment_method_set(pt, 'apple_pay', true, 3, 1);
  perform public.market_payment_method_set(pt, 'apple_pay', false, 3, 2);

  perform pg_temp.expect(format(
    $q$select public.market_shipping_rate_set(%L, 'default', 'standard', 'fixed', null, false, null)$q$, pt), 'setting_invalid');
  perform pg_temp.expect(format(
    $q$select public.market_shipping_rate_set(%L, 'default', 'standard', 'quoted', 500, false, null)$q$, pt), 'setting_invalid');
  perform pg_temp.expect(format(
    $q$select public.market_shipping_rate_set(%L, 'default', 'standard', 'quoted', null, true, null)$q$, pt), 'setting_invalid');
  perform pg_temp.expect(format(
    $q$select public.market_shipping_rate_set(%L, 'default', 'standard', 'fixed', 0, true, null)$q$, pt), 'setting_invalid');
  perform pg_temp.expect(format(
    $q$select public.market_shipping_rate_set(%L, 'Bad Zone!', 'standard', 'quoted', null, false, null)$q$, pt), 'setting_invalid');
  perform public.market_shipping_rate_set(pt, 'default', 'standard', 'quoted', null, false, null);
  perform pg_temp.expect(format(
    $q$select public.market_shipping_rate_set(%L, 'default', 'standard', 'quoted', null, false, null)$q$, pt), 'version_conflict');
  select count(*) into n from public.market_shipping_rates where active;
  if n <> 0 then raise exception 'rates must be inactive by default'; end if;
  perform public.market_shipping_rate_set(pt, 'default', 'free', 'fixed', 0, false, null);
  select count(*) into n from public.market_shipping_rates where mode = 'fixed' and amount_cents = 0;
  if n <> 1 then raise exception 'a real zero freight must be a valid fixed rate'; end if;
  perform public.market_upsert(pt, '{"shipping_mode": "flat_zone"}'::jsonb, null);
  if pg_temp.eco(v3, pt, 2080)->>'status' <> 'shipping_unset' then
    raise exception 'flat zone without an active fixed rate must block';
  end if;
  perform public.market_shipping_rate_set(pt, 'default', 'free', 'fixed', 0, true, 1);
  eco := pg_temp.eco(v3, pt, 2080);
  if eco->>'status' <> 'ok' or (eco->>'min_price_cents')::int <> 1905 or (eco->>'shipping_charged_cents')::int <> 0
     or (eco->>'total_cents')::int <> 2080 or (eco->>'cost_cents')::int <> 1500
     or (eco->>'shipping_rate_cents')::int <> 0 or eco->>'shipping_mode' <> 'flat_zone'
     or (eco->>'fee_cents')::int <> 60 then
    raise exception 'flat zone vector failed: %', eco;
  end if;
  if pg_temp.eco(v3, pt, 1904)->>'status' <> 'below_minimum' then
    raise exception 'flat zone must use the quoted shipping as cost';
  end if;
  perform pg_temp.expect(format($q$select public.market_upsert(%L, '{"shipping_mode": "quoted"}'::jsonb, null)$q$, pt),
    'market_transition_invalid');
  perform public.market_shipping_rate_set(pt, 'default', 'free', 'fixed', 0, false, 2);
  perform public.market_upsert(pt, '{"shipping_mode": "quoted"}'::jsonb, null);

  perform public.market_tax_rule_set(pt, 'vat_pt', 'vat', null, null, null, 'Alíquota pendente [confirmar] com o contador.', null);
  select count(*) into n from public.market_tax_rules where active or rate_bps is not null or duty_mode <> 'dap';
  if n <> 0 then raise exception 'tax rules must be inactive, without rate and DAP by default'; end if;
  perform pg_temp.expect(format(
    $q$select public.market_tax_rule_set(%L, 'vat_x', 'vat', null, null, null, 'sem marca', null)$q$, pt), 'setting_invalid');
  perform pg_temp.expect(format(
    $q$select public.market_tax_rule_set(%L, 'vat_x', 'vat', null, null, 'ddp', '[confirmar]', null)$q$, pt), 'setting_invalid');
  perform pg_temp.expect(format(
    $q$select public.market_tax_rule_set(%L, 'vat_x', 'vat', 20000, null, null, '[confirmar]', null)$q$, pt), 'setting_invalid');
  perform pg_temp.expect(format(
    $q$select public.market_tax_rule_set(%L, 'vat_pt', 'vat', null, null, null, '[confirmar]', null)$q$, pt), 'version_conflict');
  perform public.market_tax_rule_set(pt, 'vat_pt', 'vat', null, 'inclusive', 'not_applicable', '[confirmar] dado de teste', 1);

  perform pg_temp.owner();
  update public.currencies set active = true where code = 'GBP';
  perform pg_temp.as_user(admin_id);
  perform public.pod_record_quote(v5, 'gelato', 'PT', null, 'GBP', 800, 300, null, 3, 5, 'q5', null, 'uid-l10-5', 'provider');
  eco := pg_temp.eco(v5, pt, 3000);
  if eco->>'status' <> 'currency_mismatch' then raise exception 'quote currency must match the market, got %', eco; end if;
  p5 := public.market_price_set(pt, v5, 3000, null);
  perform pg_temp.expect(format($q$select public.market_price_activate(%L, 1)$q$, p5), 'multi_currency_not_ready');
  perform pg_temp.owner();
  update public.currencies set active = false where code = 'GBP';
  perform pg_temp.as_user(admin_id);
  perform pg_temp.expect(format($q$select public.market_price_activate(%L, 1)$q$, p5), 'cost_currency_mismatch');

  perform pg_temp.owner();
  insert into public.pod_cost_quotes
    (link_id, variant_id, provider, product_uid, country_code, currency, product_cents, shipping_cents,
     quoted_at, environment, source)
  values (l6, v6, 'gelato', 'uid-l10-6', 'PT', 'EUR', 1000, 500, now() - interval '10 days', 'production', 'provider');
  perform pg_temp.as_user(admin_id);
  p8 := public.market_price_set(pt, v6, 3000, null);
  if pg_temp.eco(v6, pt, 3000, true)->>'status' <> 'ok' then
    raise exception 'an old quote is accepted while the age limit is inactive';
  end if;
  perform pg_temp.owner();
  update public.market_settings set quote_max_age_active = true;
  perform pg_temp.as_user(admin_id);
  if pg_temp.eco(v6, pt, 3000, true)->>'status' <> 'quote_stale' then
    raise exception 'a stale quote must block when strict';
  end if;
  if pg_temp.eco(v6, pt, 3000, false)->>'status' <> 'ok' then
    raise exception 'a stale quote still serves estimates';
  end if;
  perform pg_temp.expect(format($q$select public.market_price_activate(%L, 1)$q$, p8), 'quote_stale');
  perform pg_temp.owner();
  update public.market_settings set quote_max_age_active = false;
  perform pg_temp.as_user(admin_id);

  p6 := public.market_price_set(pt, v2, 3000, null);
  perform public.market_price_activate(p6, 1);

  perform pg_temp.expect(format($q$select public.market_upsert(%L, '{"shipping_mode": "flat_zone"}'::jsonb, null)$q$, pt),
    'market_transition_invalid');
  perform pg_temp.expect(format($q$select public.market_upsert(%L, '{"currency": "GBP"}'::jsonb, null)$q$, pt),
    'market_transition_invalid');
  perform pg_temp.expect(format($q$select public.market_upsert(%L, '{"duty_mode": "ddp"}'::jsonb, null)$q$, pt),
    'setting_invalid');
  perform pg_temp.expect(format($q$select public.pod_set_link_status(%L, 'draft', 2)$q$, l2), 'price_active_exists');
  perform pg_temp.expect(format($q$select public.pod_set_link_status(%L, 'retired', 2)$q$, l2), 'price_active_exists');
  perform pg_temp.expect(format($q$select public.pod_set_destination(%L, 'PT', 'unverified', null, null, 1)$q$, l2),
    'price_active_exists');
  perform pg_temp.expect(format($q$select public.pod_link_variant(%L, 'gelato', 'uid-l10-2b', '{}'::jsonb, 2)$q$, v2),
    'price_active_exists');
  perform public.pod_set_destination(l2, 'GB', 'verified', 'GB', 'other country is free to change', null);

  perform public.market_upsert(pt,
    '{"tax_mode": "inclusive", "duty_mode": "dap", "shipping_mode": "quoted"}'::jsonb, null);
  perform pg_temp.expect($q$select public.shop_margin_floor_set('EUR', 100000001, 'x', 5)$q$, 'setting_invalid');
  perform pg_temp.expect(format($q$select public.market_upsert(%L, '{"min_margin_kind": "absolute_cents", "min_margin_value": 100}'::jsonb, null)$q$, pt),
    'setting_invalid');
  perform pg_temp.expect(format($q$select public.market_upsert(%L, '{"weekly_order_cap": 10}'::jsonb, null)$q$, pt),
    'setting_invalid');
  perform public.market_set_criterion(pt, 'E1', 'met', 'evidence');
  perform public.market_set_criterion(pt, 'E2', 'met', 'evidence');
  perform public.market_set_criterion(pt, 'E3', 'met', 'evidence');
  perform public.market_set_criterion(pt, 'E4', 'met', 'evidence');
  perform public.market_set_criterion(pt, 'E5', 'met', 'evidence');
  perform public.market_set_criterion(pt, 'E6', 'met', 'evidence');
  perform public.market_set_criterion(pt, 'E7', 'met', 'evidence');
  perform public.market_set_criterion(pt, 'E8', 'met', 'evidence');
  perform public.market_set_criterion(pt, 'E9', 'met', 'evidence');
  perform public.market_set_criterion(pt, 'E10', 'met', 'evidence');
  perform public.market_set_criterion(pt, 'E11', 'not_applicable', 'evidence');

  perform pg_temp.expect(format($q$select public.market_set_state(%L, 'pilot', 'abrir', null)$q$, pt), 'tax_not_modeled');
  perform public.market_upsert(pt, '{"tax_mode": "not_collected"}'::jsonb, null);
  perform pg_temp.owner();
  update public.pod_providers set active = false where code = 'gelato';
  perform pg_temp.as_user(admin_id);
  perform pg_temp.expect(format($q$select public.market_set_state(%L, 'pilot', 'abrir', null)$q$, pt),
    'pod_provider_not_production');
  perform pg_temp.owner();
  update public.pod_providers set active = true, environment = 'sandbox' where code = 'gelato';
  perform pg_temp.as_user(admin_id);
  perform pg_temp.quote_ok(v2, l2, 'uid-l10-2', 1000, 0);
  perform pg_temp.owner();
  update public.pod_providers set environment = 'production' where code = 'gelato';
  perform pg_temp.as_user(admin_id);
  perform pg_temp.expect(format($q$select public.market_set_state(%L, 'pilot', 'abrir', null)$q$, pt), 'quote_sandbox');
  perform public.pod_record_quote(v2, 'gelato', 'PT', null, 'EUR', 1000, 0, null, 3, 5, 'q2m', null, 'uid-l10-2', 'manual');
  perform pg_temp.expect(format($q$select public.market_set_state(%L, 'pilot', 'abrir', null)$q$, pt), 'quote_manual');
  perform pg_temp.quote_ok(v2, l2, 'uid-l10-2', 1000, 0);

  perform public.market_payment_method_set(pt, 'card', false, 0, pg_temp.mver(pt, 'card'));
  perform public.market_payment_method_set(pt, 'google_pay', false, 2, pg_temp.mver(pt, 'google_pay'));
  perform pg_temp.expect(format($q$select public.market_set_state(%L, 'pilot', 'abrir', null)$q$, pt), 'payment_method_missing');
  perform public.market_payment_method_set(pt, 'card', true, 0, pg_temp.mver(pt, 'card'));
  perform public.market_payment_method_set(pt, 'google_pay', true, 2, pg_temp.mver(pt, 'google_pay'));
  select count(*) into n from public.markets where id = pt and state = 'closed';
  if n <> 1 then raise exception 'a refused opening must leave the market closed'; end if;

  perform public.market_set_state(pt, 'pilot', 'abrir piloto', null);
  select count(*) into n from public.markets where id = pt and state = 'pilot';
  if n <> 1 then raise exception 'market must be in pilot'; end if;

  p7 := public.market_price_set(pt, v2, 3100, null);
  perform pg_temp.expect(format($q$select public.market_price_activate(%L, 1)$q$, p7), 'market_transition_invalid');
  perform pg_temp.expect(format($q$select public.market_payment_method_set(%L, 'apple_pay', true, 3, 3)$q$, pt),
    'market_transition_invalid');
  perform public.market_payment_method_set(pt, 'google_pay', false, 2, pg_temp.mver(pt, 'google_pay'));
  perform pg_temp.expect(format($q$select public.market_payment_method_set(%L, 'card', false, 0, %L)$q$,
    pt, pg_temp.mver(pt, 'card')), 'market_transition_invalid');

  perform public.payment_method_fee_set('card', 9000, 25, 'EUR', pg_temp.cver('card'));
  select count(*) into n from public.payment_method_fee_log
   where method = 'card' and new_fee_bps = 9000 and affected_active_prices = 1;
  if n <> 1 then raise exception 'a real fee change must be saved and flag the affected active prices'; end if;
  if pg_temp.eco(v2, pt, 3000)->>'status' = 'ok' then raise exception 'the raised fee must break the gate'; end if;
  perform public.payment_method_fee_set('card', 150, 25, 'EUR', pg_temp.cver('card'));
  select count(*) into n from public.payment_method_fee_log
   where method = 'card' and new_fee_bps = 150 and affected_active_prices = 0;
  if n <> 3 then raise exception 'restored fee must be logged without affected prices, got %', n; end if;

  perform public.market_shipping_rate_set(pt, 'default', 'standard', 'quoted', null, false, pg_temp.rver(pt, 'default', 'standard'));
  perform public.market_tax_rule_set(pt, 'vat_pt', 'vat', null, 'inclusive', 'dap', '[confirmar] de novo', 2);

  perform public.market_price_retire(p6, pg_temp.ver(p6));
  perform public.market_price_activate(p7, 1);
  perform public.market_set_state(pt, 'open', 'abrir', null);
  p9 := public.market_price_set(pt, v2, 3200, null);
  perform pg_temp.expect(format($q$select public.market_price_activate(%L, 1)$q$, p9), 'market_transition_invalid');
  perform public.market_price_retire(p7, pg_temp.ver(p7));
  perform public.market_price_activate(p9, 1);

  select count(*) into n from public.market_variant_prices where market_id = pt and state = 'active';
  if n <> 1 then raise exception 'only one price may be active in the open market, got %', n; end if;

  perform pg_temp.owner();
  perform pg_temp.set_role_actions(admin_id, 'l10_view', array['markets.view']);
  perform pg_temp.as_user(admin_id);
  perform pg_temp.expect(format($q$select public.market_unit_economics(%L, %L, 1000)$q$, v2, pt), 'forbidden');
  select count(*) into n from public.market_variant_prices;
  if n < 5 then raise exception 'markets.view must see prices'; end if;
  select count(*) into n from public.market_variant_price_log;
  if n <> 0 then raise exception 'price log must be hidden without costs.view'; end if;
  select count(*) into n from public.payment_method_catalog;
  if n <> 0 then raise exception 'catalog fees must be hidden without costs.view'; end if;
  select count(*) into n from public.payment_method_fee_log;
  if n <> 0 then raise exception 'fee log must be hidden without costs.view'; end if;
  select count(*) into n from public.pod_cost_quotes;
  if n <> 0 then raise exception 'quotes must be hidden without costs.view'; end if;
  select count(*) into n from public.market_payment_methods;
  if n = 0 then raise exception 'markets.view must see the market methods'; end if;

  perform pg_temp.owner();
  perform pg_temp.set_role_actions(admin_id, 'l10_cfg', array['markets.view', 'markets.configure', 'costs.view', 'pod.view']);
  perform pg_temp.as_user(admin_id);
  perform pg_temp.expect(format($q$select public.market_price_set(%L, %L, 3300, null)$q$, pt, v3), 'forbidden');
  perform pg_temp.expect(format($q$select public.market_price_retire(%L, %L)$q$, p9, pg_temp.ver(p9)), 'forbidden');
  perform pg_temp.expect(format($q$select public.market_price_activate(%L, 1)$q$, p9), 'forbidden');
  perform pg_temp.expect($q$select public.payment_method_fee_set('card', 150, 25, 'EUR', 1)$q$, 'forbidden');
  perform pg_temp.expect(format($q$select public.market_set_state(%L, 'paused', 'x', null)$q$, pt), 'forbidden');
  perform public.market_shipping_rate_set(gb, 'default', 'standard', 'quoted', null, false, null);
  if pg_temp.eco(v2, pt, 3200)->>'status' <> 'ok' then raise exception 'costs.view must read the economics'; end if;
  select count(*) into n from public.market_variant_price_log;
  if n = 0 then raise exception 'costs.view must read the price log'; end if;
  select count(*) into n from public.payment_method_catalog;
  if n <> 5 then raise exception 'costs.view must read the catalog'; end if;
  select count(*) into n from public.pod_cost_quotes;
  if n = 0 then raise exception 'pod.view and costs.view must read the quotes'; end if;

  perform pg_temp.owner();
  perform pg_temp.set_role_actions(admin_id, 'l10_pod', array['pod.link', 'pod.view', 'markets.view']);
  perform pg_temp.as_user(admin_id);
  perform pg_temp.expect(format(
    $q$select public.pod_record_quote(%L, 'gelato', 'PT', null, 'EUR', 1000, 500, null, 3, 5, 'q', null, 'uid-l10-2', 'provider')$q$, v2),
    'forbidden');

  perform pg_temp.owner();
  update public.profiles set role_id = admin_role where id = admin_id;
  perform pg_temp.as_user(admin_id);
  select count(*) into n from public.market_variant_price_log;
  if n < 5 then raise exception 'admin must see the price log'; end if;
  select count(*) into n from public.market_tax_rules;
  if n <> 1 then raise exception 'admin must see tax rules'; end if;
  perform pg_temp.owner();

  perform pg_temp.expect(format('update public.market_variant_prices set price_cents = 1 where id = %L', p9), 'forbidden');
  perform pg_temp.expect(format('update public.market_variant_prices set state = ''draft'' where id = %L', p9), 'forbidden');
  perform pg_temp.expect(format('update public.market_variant_prices set state = ''active'' where id = %L', p6), 'forbidden');
  perform pg_temp.expect(format('update public.market_variant_prices set price_cents = 1 where id = %L', p1), 'forbidden');
  perform pg_temp.expect(format('delete from public.market_variant_prices where id = %L', p1), 'forbidden');
  perform pg_temp.expect('delete from public.market_variant_prices', 'forbidden');
  perform pg_temp.expect('update public.market_variant_price_log set price_cents = 1', 'forbidden');
  perform pg_temp.expect('delete from public.market_variant_price_log', 'forbidden');
  perform pg_temp.expect('truncate public.market_variant_price_log', 'forbidden');
  perform pg_temp.expect('truncate public.market_variant_prices cascade', 'forbidden');
  perform pg_temp.expect('update public.payment_method_fee_log set affected_active_prices = 0', 'forbidden');
  perform pg_temp.expect('delete from public.payment_method_fee_log', 'forbidden');
  perform pg_temp.expect('update public.pod_cost_quotes set product_cents = 1', 'forbidden');
  perform pg_temp.expect('delete from public.pod_cost_quotes', 'forbidden');
  perform pg_temp.expect('truncate public.pod_cost_quotes cascade', 'forbidden');
  perform pg_temp.expect(format(
    $q$insert into public.pod_cost_quotes (link_id, variant_id, provider, product_uid, country_code, currency, product_cents, environment, source)
       values (%L, %L, 'gelato', 'uid-l10-1', 'PT', 'EUR', -1, 'sandbox', 'manual')$q$, l1, v1), 'new row for relation');
  perform pg_temp.expect(format(
    $q$insert into public.pod_cost_quotes (link_id, variant_id, provider, product_uid, country_code, currency, product_cents, environment, source)
       values (%L, %L, 'gelato', 'uid-l10-1', 'PT', 'EUR', 100000001, 'sandbox', 'manual')$q$, l1, v1), 'new row for relation');
  perform pg_temp.expect(format(
    $q$insert into public.pod_cost_quotes (link_id, variant_id, provider, product_uid, country_code, currency, shipping_cents, environment, source)
       values (%L, %L, 'gelato', 'uid-l10-1', 'PT', 'EUR', 100000001, 'sandbox', 'manual')$q$, l1, v1), 'new row for relation');
  perform pg_temp.expect(format(
    $q$insert into public.pod_cost_quotes (link_id, variant_id, provider, product_uid, country_code, currency, eta_max_days, environment, source)
       values (%L, %L, 'gelato', 'uid-l10-1', 'PT', 'EUR', 366, 'sandbox', 'manual')$q$, l1, v1), 'new row for relation');
  perform pg_temp.expect(format(
    $q$insert into public.pod_cost_quotes (link_id, variant_id, provider, product_uid, country_code, currency, environment)
       values (%L, %L, 'gelato', 'uid-l10-1', 'PT', 'EUR', 'staging')$q$, l1, v1), 'new row for relation');
  select count(*) into n from public.market_tax_rules where active;
  if n <> 0 then raise exception 'no tax rule may be active'; end if;

  raise exception 'L10 rollback marker';
exception when others then
  if sqlerrm <> 'L10 rollback marker' then raise; end if;
end $$;

rollback;
