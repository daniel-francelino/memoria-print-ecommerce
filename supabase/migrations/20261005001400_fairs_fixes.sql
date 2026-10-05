-- Fairs: corrections to two functions of 20261005001300_fairs.sql (kept apart because that migration
-- may already be applied; both are `create or replace`, so this is safe in any case).
--   * fair_balance: no leftover temporary table in a stable function; open orders read safely.
--   * notify_scan_fairs: the daily job runs without a user, so the packing check reads the tables
--     directly instead of the permission-filtered view.

create or replace function public.fair_balance(p_fair uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare
  f public.fairs;
  profit boolean := public.has_action('reports.view_profit') and public.has_action('costs.view');
  commercial boolean := public.has_action('sales.view') or public.has_action('reports.view');
  a record;
  during record;
  later record;
  oc int := null;
  oa bigint := null;
  exp bigint := null;
  exp_delivery bigint := null;
  state text;
  paid jsonb := null;
  top jsonb;
begin
  if not public.has_action('fairs.view') then
    raise exception 'forbidden';
  end if;
  select * into f from public.fairs where id = p_fair;
  if not found then
    raise exception 'fair_not_found';
  end if;
  if not commercial then
    return jsonb_build_object('commercial', false, 'status', f.status);
  end if;

  -- One row per sale (lines aggregated first), then split by origin and moment.
  select count(*)::int as sales, coalesce(sum(t.rev), 0)::bigint as net, coalesce(sum(t.units), 0)::bigint as units,
         sum(t.cost)::bigint as cost, coalesce(sum(t.missing), 0)::int as missing,
         coalesce(sum(t.estimated + t.partial), 0)::int as unfinished
    into a
    from (
      select s.id,
             (s.total_cents - coalesce((select sum(r.credit_cents) from public.sale_returns r where r.sale_id = s.id), 0))::bigint as rev,
             (select coalesce(sum(i.quantity), 0) - coalesce((select sum(ri.quantity) from public.sale_return_items ri
                                                              join public.sale_returns r2 on r2.id = ri.return_id
                                                             where r2.sale_id = s.id), 0)
                from public.sale_items i where i.sale_id = s.id) as units,
             (select sum(sc.cost_cents) from public.sale_items i join public.sale_item_costs sc on sc.sale_item_id = i.id where i.sale_id = s.id) as cost,
             (select count(*) from public.sale_items i left join public.sale_item_costs sc on sc.sale_item_id = i.id
               where i.sale_id = s.id and sc.cost_cents is null) as missing,
             (select count(*) from public.sale_items i join public.sale_item_costs sc on sc.sale_item_id = i.id
               where i.sale_id = s.id and sc.cost_cents is not null and sc.quality = 'estimated') as estimated,
             (select count(*) from public.sale_items i join public.sale_item_costs sc on sc.sale_item_id = i.id
               where i.sale_id = s.id and sc.cost_cents is not null and sc.quality = 'partial') as partial
        from public.sales s where s.fair_id = p_fair and s.status = 'confirmed'
    ) t;

  select count(*)::int as c,
         coalesce(sum(s.total_cents - coalesce((select sum(r.credit_cents) from public.sale_returns r where r.sale_id = s.id), 0)), 0)::bigint as net
    into during
    from public.sales s
   where s.fair_id = p_fair and s.status = 'confirmed' and s.order_id is null
     and (f.starts_on is null or f.ends_on is null or s.sale_date between f.starts_on and f.ends_on);

  select count(*)::int as c,
         coalesce(sum(s.total_cents - coalesce((select sum(r.credit_cents) from public.sale_returns r where r.sale_id = s.id), 0)), 0)::bigint as net
    into later from public.sales s where s.fair_id = p_fair and s.status = 'confirmed' and s.order_id is not null;

  if public.has_action('orders.view') then
    select count(*)::int, coalesce(sum(t.current_cents), 0)::bigint
      into oc, oa
      from public.orders o join public.order_totals t on t.order_id = o.id
     where o.fair_id = p_fair and o.status in ('confirmed', 'in_progress', 'ready', 'delivering');
  end if;

  if public.has_action('expenses.view') then
    select coalesce(sum(al.amount_cents) filter (where al.nature = 'fair'), 0)::bigint,
           coalesce(sum(al.amount_cents) filter (where al.nature = 'sale_delivery'), 0)::bigint
      into exp, exp_delivery
      from public.expense_allocations al join public.expenses e on e.id = al.expense_id
     where e.status = 'confirmed' and al.fair_id = p_fair;
  end if;

  if public.has_action('payments.view') then
    select jsonb_build_object('toCollectCents', coalesce(sum(b.to_collect_cents), 0), 'receivedCents', coalesce(sum(b.received_cents), 0))
      into paid
      from public.receivable_balances b join public.sales s on s.id = b.sale_id where s.fair_id = p_fair;
  end if;

  select coalesce(jsonb_agg(x order by x.units desc), '[]'::jsonb) into top from (
    select max(i.description) as label, sum(i.quantity)::int as units
      from public.sale_items i join public.sales s on s.id = i.sale_id
     where s.fair_id = p_fair and s.status = 'confirmed' group by i.variant_id order by sum(i.quantity) desc limit 5
  ) x;

  state := case when a.missing > 0 then 'pending' when a.unfinished > 0 then 'estimated' else 'definitive' end;

  return jsonb_build_object(
    'commercial', true, 'status', f.status, 'balanceClosedAt', f.balance_closed_at, 'generatedAt', now(),
    'sales', jsonb_build_object(
      'count', a.sales, 'netCents', a.net, 'units', a.units,
      'averageCents', case when a.sales > 0 then round(a.net::numeric / a.sales) end,
      'duringEventCount', during.c, 'duringEventCents', during.net,
      'fromOrdersCount', later.c, 'fromOrdersCents', later.net),
    'openOrders', case when oc is null then null else jsonb_build_object('count', oc, 'agreedCents', oa) end,
    'topItems', top,
    'payments', paid,
    'profit', case when profit then jsonb_build_object(
        'costCents', coalesce(a.cost, 0), 'costState', state,
        'marginCents', a.net - coalesce(a.cost, 0),
        'fairExpensesCents', exp, 'deliveryExpensesCents', exp_delivery,
        -- Provisional while orders are open or a cost is still missing.
        'resultCents', case when state = 'pending' or exp is null then null
                            else a.net - coalesce(a.cost, 0) - coalesce(exp, 0) - coalesce(exp_delivery, 0) end,
        'provisional', state <> 'definitive' or coalesce(oc, 0) > 0)
      else null end,
    'expensesCents', exp
  );
end $$;

create or replace function public.notify_scan_fairs() returns void
language plpgsql security definer set search_path = public as $$
declare
  f record;
  lead int;
  leads int[];
  pack_lead int;
begin
  select default_lead_days into leads from public.notification_kinds where kind = 'fair.upcoming';
  select coalesce(default_lead_days[1], 2) into pack_lead from public.notification_kinds where kind = 'fair.packing_pending';

  for f in select * from public.fairs where status in ('applied', 'confirmed') and starts_on is not null and starts_on >= current_date and not archived loop
    foreach lead in array coalesce(leads, '{}') loop
      if f.starts_on - current_date = lead then
        -- The date is part of the key: moving the fair starts a new cycle.
        perform public.notify_users('fair.upcoming', 'Feira a aproximar-se',
          f.name || coalesce(' — ' || f.edition, '') || ' começa a ' || to_char(f.starts_on, 'DD/MM/YYYY') || '.',
          '/admin/fairs/' || f.id, 'fair', f.id, 'fair.upcoming:' || f.id || ':' || f.starts_on || ':' || lead);
      end if;
    end loop;

    if f.status = 'confirmed' and f.starts_on - current_date <= pack_lead
       and (not exists (select 1 from public.fair_packing_items where fair_id = f.id)
            or exists (select 1 from public.fair_packing_items pi
                        where pi.fair_id = f.id
                          and not exists (select 1 from public.fair_stock_events e where e.packing_item_id = pi.id and e.kind = 'carry'))) then
      perform public.notify_users('fair.packing_pending', 'Lista da feira por fechar',
        f.name || ' começa a ' || to_char(f.starts_on, 'DD/MM/YYYY') || ' e a lista de artigos não está levada.',
        '/admin/fairs/' || f.id, 'fair', f.id, 'fair.packing_pending:' || f.id || ':' || f.starts_on);
    end if;
  end loop;
end $$;

revoke all on function public.fair_balance(uuid) from public, anon;
revoke all on function public.notify_scan_fairs() from public, anon, authenticated;
