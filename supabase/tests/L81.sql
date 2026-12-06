-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L81.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY, superuser)
-- Needs migrations up to 20270203000700, currencies EUR and USD and an approved system admin profile. NOT executed yet.
-- Fixtures sit in a date window with no real data (2031-01-10 .. 2031-01-20); expectations come from raw tables.
begin;

do $$
declare
  admin_id uuid := (select p.id from public.profiles p join public.roles r on r.id = p.role_id
                     where r.key = 'admin' and r.is_system and p.status = 'approved' limit 1);
  d0 constant date := date '2031-01-10';
  d1 constant date := date '2031-01-20';
  s_eur uuid;
  s_usd uuid;
  r_eur uuid;
  r_usd uuid;
  o jsonb;
  n int;
  eur_net bigint;
  expected_eur_net bigint;
  expected_eur_cash bigint;
  expected_eur_to_collect bigint;
begin
  if admin_id is null then
    raise exception 'needs an approved admin';
  end if;

  update public.market_settings set multi_currency_ready = true;
  update public.currencies set active = true where code = 'USD';

  insert into public.sales (channel, sale_date, subtotal_cents, total_cents)
  values ('direct', date '2031-01-12', 10000, 10000) returning id into s_eur;
  insert into public.sale_items (sale_id, line_no, sku, description, offer, quantity, unit_price_cents)
  values (s_eur, 1, 'L81-EUR', 'L81 eur line', 'authorial', 2, 5000);
  insert into public.sales (channel, sale_date, currency, subtotal_cents, total_cents)
  values ('direct', date '2031-01-13', 'USD', 7000, 7000) returning id into s_usd;
  insert into public.sale_items (sale_id, line_no, sku, description, offer, quantity, unit_price_cents)
  values (s_usd, 1, 'L81-USD', 'L81 usd line', 'authorial', 1, 7000);

  insert into public.receivables (sale_id, base_cents) values (s_eur, 10000) returning id into r_eur;
  insert into public.receivables (sale_id, base_cents, currency) values (s_usd, 7000, 'USD') returning id into r_usd;
  insert into public.payments (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id)
  values (r_eur, 'receipt', 'cash', 4000, 4000, date '2031-01-14', gen_random_uuid());
  insert into public.payments (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, currency)
  values (r_usd, 'receipt', 'cash', 3000, 3000, date '2031-01-14', gen_random_uuid(), 'USD');

  expected_eur_net := (select coalesce(sum(i.quantity::bigint * i.unit_price_cents - i.discount_cents), 0)
                         from public.sales s join public.sale_items i on i.sale_id = s.id
                        where s.status = 'confirmed' and s.currency = 'EUR' and s.sale_date between d0 and d1);
  expected_eur_cash := (select coalesce(sum(effect_cents), 0) from public.payments
                         where effective_date between d0 and d1 and currency = 'EUR');
  if expected_eur_net <> 10000 or expected_eur_cash <> 4000 then
    raise exception 'L81: fixture sanity failed (% / %)', expected_eur_net, expected_eur_cash;
  end if;

  perform set_config('request.jwt.claims', json_build_object('sub', admin_id::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  expected_eur_to_collect := (select coalesce(sum(to_collect_cents), 0) from public.receivable_balances where currency = 'EUR');

  o := public.report_overview(d0, d1, null, null, null, null, null, null);
  if o ->> 'currency' <> 'EUR' or (o ->> 'costComparable')::boolean is not true then
    raise exception 'L81: default must be the base currency';
  end if;
  eur_net := (o -> 'sales' ->> 'netCents')::bigint;
  if eur_net <> expected_eur_net or (o -> 'sales' ->> 'count')::int <> 1 then
    raise exception 'L81: EUR net must equal the EUR-only definition (% vs %)', eur_net, expected_eur_net;
  end if;
  if (o -> 'cash' ->> 'netCents')::bigint <> expected_eur_cash then
    raise exception 'L81: EUR cash must exclude USD';
  end if;
  if (o -> 'balances' ->> 'toCollectCents')::bigint <> expected_eur_to_collect then
    raise exception 'L81: EUR balances must equal the EUR-only definition';
  end if;
  if eur_net is distinct from (select coalesce(sum(r.net_cents), 0) from public.report_series(d0, d1, null, null, null, null, null, 'month', 'EUR') r) then
    raise exception 'L81: overview and series must agree for EUR';
  end if;
  if eur_net is distinct from (select coalesce(sum(r.net_cents), 0) from public.report_channels(d0, d1, null, null, null, null, 'EUR') r) then
    raise exception 'L81: overview and channels must agree for EUR';
  end if;
  if (select coalesce(sum(r.net_cents), 0) from public.report_cashflow(d0, d1, 'month', 'EUR') r) <> expected_eur_cash then
    raise exception 'L81: cash flow must equal the EUR-only definition';
  end if;

  o := public.report_overview(d0, d1, null, null, null, null, null, 'USD');
  if o ->> 'currency' <> 'USD' or (o ->> 'costComparable')::boolean is not false then
    raise exception 'L81: USD must be reported apart and not comparable';
  end if;
  if o ? 'profit' or o -> 'supplierNetCents' <> 'null'::jsonb then
    raise exception 'L81: no profit or supplier flow outside the base currency';
  end if;
  if (o -> 'sales' ->> 'netCents')::bigint <> 7000 or (o -> 'sales' ->> 'count')::int <> 1 then
    raise exception 'L81: USD net must be only the USD sale';
  end if;
  if (o -> 'cash' ->> 'netCents')::bigint <> 3000 then
    raise exception 'L81: USD cash must be only the USD payment';
  end if;
  if (o -> 'balances' ->> 'toCollectCents')::bigint <> (select coalesce(sum(to_collect_cents), 0) from public.receivable_balances where currency = 'USD') then
    raise exception 'L81: USD balances must be only USD receivables';
  end if;

  select count(*) into n from public.report_cashflow(d0, d1, 'month', 'USD') where supplier_net_cents is not null;
  if n <> 0 then raise exception 'L81: supplier flow must not appear in USD cash flow'; end if;
  select count(*) into n from public.report_top_items(d0, d1, null, null, null, null, null, 'product', 'revenue', 10, 0, 'USD') where cost_cents is not null;
  if n <> 0 then raise exception 'L81: cost must not appear in USD ranking'; end if;

  begin
    perform public.report_overview(d0, d1, null, null, null, null, null, 'XXX');
    raise exception 'L81: expected currency_invalid';
  exception when others then
    if sqlerrm <> 'currency_invalid' then raise; end if;
  end;
  begin
    perform public.report_overview(d0, d1, null, null, null, null, null, 'EURO');
    raise exception 'L81: expected currency_invalid for a long code';
  exception when others then
    if sqlerrm <> 'currency_invalid' then raise; end if;
  end;

  if not (public.report_filter_options() -> 'currencies') ? 'EUR' or not (public.report_filter_options() -> 'currencies') ? 'USD' then
    raise exception 'L81: base and used currencies must be offered';
  end if;

  select count(*) into n from public.sale_margin where sale_id = s_usd and (margin_cents is not null or cost_cents is not null);
  if n <> 0 then raise exception 'L81: USD sale must have no cost and no margin'; end if;
  select count(*) into n from public.sale_margin where sale_id = s_eur and margin_cents is not null and currency = 'EUR';
  if n <> 1 then raise exception 'L81: EUR sale must keep its margin'; end if;
  select count(*) into n from public.sale_margin where currency <> 'EUR' and (margin_cents is not null or cost_cents is not null);
  if n <> 0 then raise exception 'L81: margin and cost must be null outside the base currency'; end if;
end $$;

rollback;
