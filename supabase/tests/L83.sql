-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L83.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY, superuser)
-- Needs migrations up to 20270203000900, the seeded PT market, the gelato provider, an approved admin and two active authorial variations of distinct products.
-- NOT executed yet: written against the SQL only. Expected vectors are hand-computed (EUR floor 352 -> USD floor 388 at 1.10; USD minimum price 1572 as in L80).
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

create function pg_temp.as_user(p_user uuid) returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_user::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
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
  pt uuid := (select id from public.markets where country_code = 'PT');
  pa uuid;
  rec record;
  n int;
  mv_user uuid := gen_random_uuid();
  cv_user uuid := gen_random_uuid();
  mv_role uuid;
  cv_role uuid;
  lk uuid;
begin
  if cardinality(vs) < 2 or pt is null or admin_id is null then
    raise exception 'needs two active authorial variations of distinct products, the seeded PT market and an approved admin';
  end if;
  a := vs[1]; b := vs[2];

  if public.market_price_round_up(1547, 90) <> 1590 or public.market_price_round_up(1590, 90) <> 1590
     or public.market_price_round_up(1591, 90) <> 1690 or public.market_price_round_up(1, 90) <> 90
     or public.market_price_round_up(1547, 99) <> 1599 or public.market_price_round_up(1547, 0) <> 1600
     or public.market_price_round_up(1600, 0) <> 1600 or public.market_price_round_up(99, 0) <> 100 then
    raise exception 'market_price_round_up vectors failed';
  end if;
  if public.market_price_round_up(1547, 100) is not null or public.market_price_round_up(1547, -1) is not null
     or public.market_price_round_up(null, 90) is not null or public.market_price_round_up(-1, 90) is not null then
    raise exception 'market_price_round_up must reject bad input with null';
  end if;

  update public.product_variants set supply = 'external' where id in (a, b);
  update public.pod_providers set active = true, environment = 'production' where code = 'gelato';
  update public.payment_method_catalog set fee_bps = 150, fee_fixed_cents = 25, fee_currency = 'EUR' where code = 'card';
  update public.markets
     set tax_mode = 'not_collected', duty_mode = 'dap', shipping_mode = 'quoted', offers = '{authorial}',
         state = 'pilot', locales = '{pt-BR}', default_locale = 'pt-BR'
   where id = pt;
  update public.shop_margin_floors set min_cents = 352 where currency = 'EUR';
  insert into public.market_payment_methods (market_id, method, enabled) values (pt, 'card', true);
  perform pg_temp.mk(a, 'uid-l83-a');
  perform pg_temp.mk(b, 'uid-l83-b');
  insert into public.market_variant_prices (market_id, variant_id, currency, price_cents, state, activated_at)
  values (pt, a, 'EUR', 1406, 'active', now()), (pt, b, 'EUR', 1300, 'active', now());

  insert into auth.users (id, email) values (mv_user, 'l83-markets-view@example.test'), (cv_user, 'l83-costs-view@example.test');
  insert into public.roles (key, name) values ('l83_markets_view', 'l83_markets_view') returning id into mv_role;
  insert into public.roles (key, name) values ('l83_costs_view', 'l83_costs_view') returning id into cv_role;
  insert into public.role_actions (role_id, action_key) values (mv_role, 'markets.view'), (cv_role, 'costs.view');
  update public.profiles set status = 'approved', role_id = mv_role where id = mv_user;
  update public.profiles set status = 'approved', role_id = cv_role where id = cv_user;

  perform pg_temp.as_user(gen_random_uuid());
  perform pg_temp.expect(format('select * from public.market_price_suggest(%L, %L, 90)', pt, 'USD'), 'forbidden');
  perform pg_temp.expect(format('select * from public.market_price_drift_report(%L, %L)', pt, 'USD'), 'forbidden');
  perform pg_temp.owner();

  perform pg_temp.as_user(mv_user);
  perform pg_temp.expect(format('select * from public.market_price_suggest(%L, %L, 90)', pt, 'USD'), 'forbidden');
  perform pg_temp.expect(format('select * from public.market_price_drift_report(%L, %L)', pt, 'USD'), 'forbidden');
  perform pg_temp.owner();

  perform pg_temp.as_user(cv_user);
  perform pg_temp.expect(format('select * from public.market_price_suggest(%L, %L, 90)', pt, 'USD'), 'forbidden');
  perform pg_temp.expect(format('select * from public.market_price_drift_report(%L, %L)', pt, 'USD'), 'forbidden');
  perform pg_temp.owner();

  perform set_config('request.jwt.claims', '', true);
  set local role anon;
  perform pg_temp.expect(format('select * from public.market_price_suggest(%L, %L, 90)', pt, 'USD'), 'permission denied');
  perform pg_temp.expect(format('select * from public.market_price_drift_report(%L, %L)', pt, 'USD'), 'permission denied');
  perform pg_temp.owner();

  perform pg_temp.as_user(admin_id);
  perform pg_temp.expect(format('select * from public.market_price_suggest(%L, %L, 90)', pt, 'EUR'), 'setting_invalid');
  perform pg_temp.expect(format('select * from public.market_price_suggest(%L, %L, 100)', pt, 'USD'), 'setting_invalid');
  perform pg_temp.expect(format('select * from public.market_price_suggest(%L, %L, 90)', pt, 'ZZZ'), 'setting_invalid');
  perform pg_temp.expect(format('select * from public.market_price_suggest(%L, %L, 90)', gen_random_uuid(), 'USD'), 'market_not_found');
  perform pg_temp.expect(format('select * from public.market_price_drift_report(%L, %L, 10001)', pt, 'USD'), 'setting_invalid');

  select s.status into rec from public.market_price_suggest(pt, 'USD', 90) s where s.variant_id = a;
  if rec.status <> 'currency_not_released' then
    raise exception 'USD must be currency_not_released, got %', rec.status;
  end if;
  perform pg_temp.owner();

  update public.currencies set active = true where code = 'USD';
  update public.market_settings set multi_currency_ready = true;
  perform pg_temp.as_user(admin_id);
  select s.status into rec from public.market_price_suggest(pt, 'USD', 90) s where s.variant_id = a;
  if rec.status <> 'fx_buffer_unknown' then
    raise exception 'expected fx_buffer_unknown, got %', rec.status;
  end if;
  perform pg_temp.owner();

  update public.market_settings set fx_buffer_bps = 200;
  perform pg_temp.as_user(admin_id);
  select * into rec from public.market_price_suggest(pt, 'USD', 90) s where s.variant_id = a;
  if rec.status <> 'fx_rate_missing' or rec.suggested_price_cents is not null or rec.differs then
    raise exception 'expected fx_rate_missing without suggestion, got %', rec;
  end if;
  perform pg_temp.owner();

  perform public.fx_rate_insert('EUR', 'USD', 1100000, now(), 'l83', null);
  insert into public.payment_method_fees (method, currency, fee_bps, fee_fixed_cents) values ('card', 'USD', 150, 30);

  perform pg_temp.as_user(admin_id);
  select * into rec from public.market_price_suggest(pt, 'USD', 90) s where s.variant_id = a;
  if rec.status <> 'ok' or rec.suggested_price_cents <> 1590 or rec.min_price_cents <> 1572 or rec.eur_price_cents <> 1406
     or rec.current_price_cents is not null or rec.current_state is not null or not rec.differs or rec.fx_as_of is null
     or rec.fx_rate_age_hours <> 0 or rec.quote_environment <> 'production' or rec.quote_source <> 'provider'
     or rec.quote_stale or rec.quote_age_hours is null then
    raise exception 'USD suggestion for a failed (1406 x 1.10 = 1546.6 -> 1547 -> 1590): %', rec;
  end if;
  select * into rec from public.market_price_suggest(pt, 'USD', 99) s where s.variant_id = a;
  if rec.suggested_price_cents <> 1599 then
    raise exception 'ending 99 must give 1599, got %', rec.suggested_price_cents;
  end if;
  select * into rec from public.market_price_suggest(pt, 'USD', 0) s where s.variant_id = a;
  if rec.suggested_price_cents <> 1600 then
    raise exception 'ending 0 must give 1600, got %', rec.suggested_price_cents;
  end if;
  select * into rec from public.market_price_suggest(pt, 'USD', 90) s where s.variant_id = b;
  if rec.status <> 'below_minimum' or rec.suggested_price_cents <> 1490 or rec.min_price_cents <> 1572
     or rec.shortfall_cents <> 82 then
    raise exception 'USD suggestion for b must be below the minimum (1300 x 1.10 = 1430 -> 1490): %', rec;
  end if;

  select count(*) into n from public.market_price_suggest(pt, 'USD', 90);
  if n <> 2 then
    raise exception 'one row per active EUR price expected, got %', n;
  end if;
  select count(*) into n from public.market_variant_prices where market_id = pt and currency = 'USD';
  if n <> 0 then
    raise exception 'suggestion must not write prices';
  end if;

  pa := public.market_price_set(pt, a, 1590, null, 'USD');
  select * into rec from public.market_price_suggest(pt, 'USD', 90) s where s.variant_id = a;
  if rec.current_state <> 'draft' or rec.current_price_cents <> 1590 or rec.current_version <> 1
     or rec.differs or rec.current_price_id <> pa then
    raise exception 'draft must be reported with its version and no difference: %', rec;
  end if;
  perform pg_temp.expect(format('select public.market_price_set(%L, %L, 1600, null, %L)', pt, a, 'USD'), 'version_conflict');
  perform public.market_price_set(pt, a, 1600, rec.current_version, 'USD');
  select * into rec from public.market_price_suggest(pt, 'USD', 90) s where s.variant_id = a;
  if rec.current_price_cents <> 1600 or rec.current_version <> 2 or not rec.differs then
    raise exception 'edited draft must differ from the suggestion: %', rec;
  end if;
  perform pg_temp.owner();

  insert into public.market_variant_prices (market_id, variant_id, currency, price_cents, state, activated_at)
  values (pt, a, 'USD', 1575, 'active', now()), (pt, b, 'USD', 1500, 'active', now());

  perform pg_temp.as_user(admin_id);
  select * into rec from public.market_price_drift_report(pt, 'USD') d where d.variant_id = a;
  if rec.band <> 'warning' or rec.status <> 'ok' or rec.margin_required_cents <> 388 or rec.margin_cents < 388
     or rec.margin_cents >= 388 + 39 or rec.suggested_price_cents is not null then
    raise exception 'USD 1575 must be in the warning band (floor 388, band 10 percent = 39): %', rec;
  end if;
  select * into rec from public.market_price_drift_report(pt, 'USD', 0) d where d.variant_id = a;
  if rec.band <> 'ok' then
    raise exception 'warning band 0 must report ok, got %', rec.band;
  end if;
  select * into rec from public.market_price_drift_report(pt, 'USD') d where d.variant_id = b;
  if rec.band <> 'blocked' or rec.status <> 'below_minimum' or rec.min_price_cents <> 1572 or rec.shortfall_cents <> 72
     or rec.suggested_price_cents <> 1590 or rec.fx_as_of is null then
    raise exception 'USD 1500 must be blocked with shortfall 72 and suggestion 1590: %', rec;
  end if;
  select * into rec from public.market_price_drift_report(pt, 'USD', 1000, 99) d where d.variant_id = b;
  if rec.suggested_price_cents <> 1599 then
    raise exception 'drift ending 99 must suggest 1599, got %', rec.suggested_price_cents;
  end if;
  perform pg_temp.owner();

  select l.id into lk from public.pod_variant_links l where l.variant_id = b and l.status = 'verified';
  insert into public.pod_cost_quotes
    (link_id, variant_id, provider, product_uid, country_code, currency, product_cents, shipping_cents,
     quoted_at, environment, source)
  values (lk, b, 'gelato', 'uid-l83-b', 'PT', 'EUR', 1000, 500, now(), 'sandbox', 'manual');

  perform pg_temp.as_user(admin_id);
  select * into rec from public.market_price_suggest(pt, 'USD', 90) s where s.variant_id = b;
  if rec.status <> 'below_minimum' or rec.quote_environment <> 'sandbox' or rec.quote_source <> 'manual' or rec.quote_stale then
    raise exception 'non-strict suggestion must still compute but expose the sandbox/manual quote: %', rec;
  end if;
  select * into rec from public.market_price_drift_report(pt, 'USD') d where d.variant_id = b;
  if rec.band <> 'blocked' or rec.quote_environment <> 'sandbox' or rec.quote_source <> 'manual' or rec.fx_rate_age_hours <> 0 then
    raise exception 'drift must expose the sandbox/manual quote: %', rec;
  end if;
  select * into rec from public.market_price_drift_report(pt, 'USD') d where d.variant_id = a;
  if rec.quote_environment <> 'production' or rec.quote_source <> 'provider' then
    raise exception 'drift must expose the production provider quote for a: %', rec;
  end if;
  perform pg_temp.owner();

  raise notice 'L83 passed';
end $$;

rollback;
