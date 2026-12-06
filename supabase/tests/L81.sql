-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L81.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY, superuser)
-- Needs migrations up to 20270203000700, currencies EUR and USD and an approved system admin profile. NOT executed yet.
begin;

do $$
declare
  admin_id uuid := (select p.id from public.profiles p join public.roles r on r.id = p.role_id
                     where r.key = 'admin' and r.is_system and p.status = 'approved' limit 1);
  o jsonb;
  n int;
  base_net bigint;
begin
  if admin_id is null then
    raise exception 'needs an approved admin';
  end if;
  perform set_config('request.jwt.claims', json_build_object('sub', admin_id::text, 'role', 'authenticated')::text, true);
  set local role authenticated;

  o := public.report_overview(current_date - 30, current_date, null, null, null, null, null, null);
  if o ->> 'currency' <> 'EUR' or (o ->> 'costComparable')::boolean is not true then
    raise exception 'L81: default must be the base currency';
  end if;
  base_net := (o -> 'sales' ->> 'netCents')::bigint;
  if base_net is distinct from (select coalesce(sum(r.net_cents), 0) from public.report_series(current_date - 30, current_date, null, null, null, null, null, 'month', 'EUR') r) then
    raise exception 'L81: overview and series must agree for EUR';
  end if;

  o := public.report_overview(current_date - 30, current_date, null, null, null, null, null, 'USD');
  if o ->> 'currency' <> 'USD' or (o ->> 'costComparable')::boolean is not false then
    raise exception 'L81: USD must be reported apart and not comparable';
  end if;
  if o ? 'profit' or o -> 'supplierNetCents' <> 'null'::jsonb then
    raise exception 'L81: no profit or supplier flow outside the base currency';
  end if;
  if (o -> 'sales' ->> 'netCents')::bigint <> 0 and base_net = (o -> 'sales' ->> 'netCents')::bigint then
    null;
  end if;

  select count(*) into n from public.report_cashflow(current_date - 30, current_date, 'month', 'USD') where supplier_net_cents is not null;
  if n <> 0 then raise exception 'L81: supplier flow must not appear in USD cash flow'; end if;
  select count(*) into n from public.report_top_items(current_date - 30, current_date, null, null, null, null, null, 'product', 'revenue', 10, 0, 'USD') where cost_cents is not null;
  if n <> 0 then raise exception 'L81: cost must not appear in USD ranking'; end if;

  begin
    perform public.report_overview(current_date - 30, current_date, null, null, null, null, null, 'XXX');
    raise exception 'L81: expected currency_invalid';
  exception when others then
    if sqlerrm <> 'currency_invalid' then raise; end if;
  end;

  if not (public.report_filter_options() -> 'currencies') ? 'EUR' then
    raise exception 'L81: base currency must be offered';
  end if;
  select count(*) into n from public.sale_margin where currency <> 'EUR' and margin_cents is not null;
  if n <> 0 then raise exception 'L81: margin must be null outside the base currency'; end if;
end $$;

rollback;
