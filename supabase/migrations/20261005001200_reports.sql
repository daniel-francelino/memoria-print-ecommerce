-- Reports: read-only aggregation functions over sales, payments, expenses and costs.
-- See docs/modulos/relatorios.md.
--
-- Design for the Supabase limits (PostgREST returns at most 1000 rows per request):
--   * Every number is computed INSIDE the database; the app never downloads rows to add them up.
--   * Each function returns a handful of rows (a jsonb summary, one row per bucket, per channel)
--     or a page of a ranking (limit/offset, at most 200 rows, with the total row count).
--   * Periods are capped (about 5 years) and time series are capped at 400 buckets, so a response is
--     always small and the query bounded.
--   * There are no stored totals: everything reads the source tables, aggregating lines, returns,
--     payments and expenses separately before joining them per sale (never multiplying totals).
--   * Costs and margins are only returned to people with reports.view_profit and costs.view; cash needs
--     payments.view; supplier flow needs expenses.view. The checks run in the functions themselves.
--
-- Error codes raised (mapped to Portuguese in the app): forbidden, range_invalid, range_too_large,
-- bucket_invalid, group_invalid.
--
-- Dates are plain local dates (sale date, effective payment date, expense date), inclusive at both
-- ends, so daylight-saving changes in Lisbon cannot move a record between days.

-- Indexes for the filters and joins used below ---------------------------------------------------------

create index sales_status_date_idx on public.sales (status, sale_date);
create index sales_channel_date_idx on public.sales (channel, sale_date);
create index sale_items_variant_idx on public.sale_items (variant_id);
create index sale_items_category_idx on public.sale_items (category_id);
create index sale_items_collection_idx on public.sale_items (collection_id);
create index sale_return_items_item_idx on public.sale_return_items (sale_item_id);
create index expense_payments_date_idx on public.expense_payments (paid_on);
create index expense_allocations_nature_idx on public.expense_allocations (nature);

-- Internal helpers ---------------------------------------------------------------------------------------

create function public.report_check_range(p_from date, p_to date) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.has_action('reports.view') then
    raise exception 'forbidden';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 1830 then
    raise exception 'range_invalid';
  end if;
end $$;

-- Eligible sale lines in the period, net of commercial returns. Cost columns are only for callers that
-- may see them. A return puts the cost back only when the articles were received back into stock.
create function public.report_lines(
  p_from date, p_to date, p_channel text, p_offer text, p_category uuid, p_collection uuid, p_product uuid
) returns table (
  sale_id uuid, sale_item_id uuid, variant_id uuid, product_id uuid, category_id uuid, collection_id uuid,
  offer text, sku text, description text, quantity int, units_net int, revenue_cents bigint,
  returned_credit_cents bigint, cost_cents bigint, cost_quality text
)
language sql stable security definer set search_path = public as $$
  with ret as (
    select ri.sale_item_id,
           sum(ri.quantity)::int as qty,
           sum(ri.credit_cents)::bigint as credit,
           coalesce(sum(ri.quantity) filter (where r.restocked), 0)::int as restocked_qty
      from public.sale_return_items ri
      join public.sale_returns r on r.id = ri.return_id
      join public.sale_items i2 on i2.id = ri.sale_item_id
      join public.sales s2 on s2.id = i2.sale_id
     where s2.sale_date between p_from and p_to
     group by ri.sale_item_id
  )
  select i.sale_id, i.id, i.variant_id, v.product_id, i.category_id, i.collection_id,
         i.offer, i.sku, i.description, i.quantity,
         (i.quantity - coalesce(ret.qty, 0))::int,
         (i.quantity::bigint * i.unit_price_cents - i.discount_cents - coalesce(ret.credit, 0))::bigint,
         coalesce(ret.credit, 0)::bigint,
         case when sc.cost_cents is null then null
              else round(sc.cost_cents::numeric * (i.quantity - coalesce(ret.restocked_qty, 0)) / i.quantity)::bigint end,
         coalesce(sc.quality, 'missing')
    from public.sales s
    join public.sale_items i on i.sale_id = s.id
    left join public.product_variants v on v.id = i.variant_id
    left join ret on ret.sale_item_id = i.id
    left join public.sale_item_costs sc on sc.sale_item_id = i.id
   where s.status = 'confirmed'
     and s.sale_date between p_from and p_to
     and (p_channel is null or s.channel = p_channel)
     and (p_offer is null or i.offer = p_offer)
     and (p_category is null or i.category_id = p_category)
     and (p_collection is null or i.collection_id = p_collection)
     and (p_product is null or v.product_id = p_product)
$$;

-- One row per sale: lines aggregated first, then the sale-level amount (shipping) added once.
create function public.report_sales_base(
  p_from date, p_to date, p_channel text, p_offer text, p_category uuid, p_collection uuid, p_product uuid,
  p_with_shipping boolean
) returns table (
  sale_id uuid, sale_date date, channel text, channel_ref text, revenue_cents bigint, units bigint,
  returned_credit_cents bigint, cost_cents bigint, lines int, missing_lines int, estimated_lines int,
  partial_lines int, actual_lines int
)
language sql stable security definer set search_path = public as $$
  select l.sale_id, s.sale_date, s.channel, s.channel_ref,
         (sum(l.revenue_cents) + case when p_with_shipping then s.shipping_cents else 0 end)::bigint,
         sum(l.units_net)::bigint,
         sum(l.returned_credit_cents)::bigint,
         sum(l.cost_cents)::bigint,
         count(*)::int,
         (count(*) filter (where l.cost_cents is null))::int,
         (count(*) filter (where l.cost_cents is not null and l.cost_quality = 'estimated'))::int,
         (count(*) filter (where l.cost_cents is not null and l.cost_quality = 'partial'))::int,
         (count(*) filter (where l.cost_cents is not null and l.cost_quality = 'actual'))::int
    from public.report_lines(p_from, p_to, p_channel, p_offer, p_category, p_collection, p_product) l
    join public.sales s on s.id = l.sale_id
   group by l.sale_id, s.sale_date, s.channel, s.channel_ref, s.shipping_cents
$$;

-- Overview ---------------------------------------------------------------------------------------------------

create function public.report_overview(
  p_from date, p_to date, p_channel text, p_offer text, p_category uuid, p_collection uuid, p_product uuid
) returns jsonb
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare
  filtered boolean := p_offer is not null or p_category is not null or p_collection is not null or p_product is not null;
  scoped boolean := filtered or p_channel is not null;
  profit boolean := public.has_action('reports.view_profit') and public.has_action('costs.view');
  a record;
  ret_count int := null;
  opex bigint := 0;
  cost_state text;
  net bigint;
  cost bigint;
  out jsonb;
  cash jsonb := null;
  bal jsonb := null;
  supplier bigint := null;
  open_orders jsonb := null;
begin
  perform public.report_check_range(p_from, p_to);

  select count(*)::int as sales, coalesce(sum(revenue_cents), 0)::bigint as net, coalesce(sum(units), 0)::bigint as units,
         coalesce(sum(returned_credit_cents), 0)::bigint as returned, sum(cost_cents)::bigint as cost,
         coalesce(sum(lines), 0)::int as lines, coalesce(sum(missing_lines), 0)::int as missing,
         coalesce(sum(estimated_lines), 0)::int as estimated, coalesce(sum(partial_lines), 0)::int as partial,
         coalesce(sum(actual_lines), 0)::int as actual
    into a
    from public.report_sales_base(p_from, p_to, p_channel, p_offer, p_category, p_collection, p_product, not filtered);

  if not filtered then
    select count(*)::int into ret_count
      from public.sale_returns rr join public.sales s on s.id = rr.sale_id
     where s.status = 'confirmed' and s.sale_date between p_from and p_to and (p_channel is null or s.channel = p_channel);
  end if;

  net := a.net;
  out := jsonb_build_object(
    'version', 'v1',
    'generatedAt', now(),
    'from', p_from, 'to', p_to,
    'filtered', filtered, 'scoped', scoped,
    'sales', jsonb_build_object(
      'count', a.sales,
      'netCents', net,
      'units', a.units,
      'averageCents', case when a.sales > 0 then round(net::numeric / a.sales) end,
      'returnsCount', ret_count,
      'returnsCents', a.returned
    ),
    'quality', jsonb_build_object(
      'lines', a.lines, 'missing', a.missing, 'estimated', a.estimated, 'partial', a.partial, 'actual', a.actual
    )
  );

  if profit then
    cost := coalesce(a.cost, 0);
    cost_state := case when a.missing > 0 then 'pending' when a.estimated + a.partial > 0 then 'estimated' else 'definitive' end;
    if not scoped then
      select coalesce(sum(al.amount_cents), 0)::bigint into opex
        from public.expense_allocations al join public.expenses e on e.id = al.expense_id
       where e.status = 'confirmed' and e.occurred_on between p_from and p_to
         and al.nature in ('general', 'fair', 'sale_delivery');
    end if;
    out := out || jsonb_build_object('profit', jsonb_build_object(
      'costCents', cost,
      'costState', cost_state,
      'marginCents', net - cost,
      'marginPercent', case when net > 0 then round((net - cost)::numeric * 100 / net, 2) end,
      'operatingExpensesCents', case when scoped then null else opex end,
      'resultCents', case when scoped or cost_state = 'pending' then null else net - cost - opex end,
      'resultPercent', case when scoped or cost_state = 'pending' or net <= 0 then null
                            else round((net - cost - opex)::numeric * 100 / net, 2) end
    ));
  end if;

  -- Money and balances do not depend on article or channel filters: only shown without them.
  if public.has_action('payments.view') then
    if not scoped then
      select jsonb_build_object(
               'netCents', coalesce(sum(effect_cents), 0),
               'receiptsCents', coalesce(sum(amount_cents) filter (where kind = 'receipt'), 0),
               'refundsCents', coalesce(sum(amount_cents) filter (where kind = 'refund'), 0),
               'reversalsCents', coalesce(sum(effect_cents) filter (where kind = 'reversal'), 0))
        into cash from public.payments where effective_date between p_from and p_to;
    end if;
    select jsonb_build_object(
             'toCollectCents', coalesce(sum(to_collect_cents), 0),
             'toRefundCents', coalesce(sum(to_refund_cents), 0),
             'overdueAccounts', count(*) filter (where overdue),
             'overdueCents', coalesce(sum(to_collect_cents) filter (where overdue), 0))
      into bal from public.receivable_balances;
  end if;

  if public.has_action('expenses.view') and not scoped then
    select coalesce(sum(case when kind = 'payment' then amount_cents else -amount_cents end), 0)::bigint into supplier
      from public.expense_payments where paid_on between p_from and p_to;
  end if;

  if public.has_action('orders.view') then
    select jsonb_build_object('count', count(*), 'agreedCents', coalesce(sum(t.current_cents), 0))
      into open_orders
      from public.orders o join public.order_totals t on t.order_id = o.id
     where o.status in ('confirmed', 'in_progress', 'ready', 'delivering');
  end if;

  return out || jsonb_build_object('cash', cash, 'balances', bal, 'supplierNetCents', supplier, 'openOrders', open_orders);
end $$;

-- Time series -------------------------------------------------------------------------------------------------

create function public.report_series(
  p_from date, p_to date, p_channel text, p_offer text, p_category uuid, p_collection uuid, p_product uuid,
  p_bucket text
) returns table (bucket date, sales int, net_cents bigint, units bigint, cost_cents bigint)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare
  filtered boolean := p_offer is not null or p_category is not null or p_collection is not null or p_product is not null;
  profit boolean := public.has_action('reports.view_profit') and public.has_action('costs.view');
begin
  perform public.report_check_range(p_from, p_to);
  if p_bucket not in ('day', 'week', 'month') then
    raise exception 'bucket_invalid';
  end if;
  if ((p_to - p_from) / case p_bucket when 'day' then 1 when 'week' then 7 else 28 end) + 2 > 400 then
    raise exception 'range_too_large';
  end if;

  return query
  with per as (
    select * from public.report_sales_base(p_from, p_to, p_channel, p_offer, p_category, p_collection, p_product, not filtered)
  ),
  agg as (
    select date_trunc(p_bucket, per.sale_date::timestamp)::date as b,
           count(*)::int as c, sum(per.revenue_cents)::bigint as n, sum(per.units)::bigint as u, sum(per.cost_cents)::bigint as k
      from per group by 1
  )
  select g::date, coalesce(agg.c, 0), coalesce(agg.n, 0)::bigint, coalesce(agg.u, 0)::bigint,
         case when profit then agg.k end
    from generate_series(date_trunc(p_bucket, p_from::timestamp), p_to::timestamp, ('1 ' || p_bucket)::interval) g
    left join agg on agg.b = g::date
   order by 1;
end $$;

-- Ranking (paginated) -----------------------------------------------------------------------------------------

create function public.report_top_items(
  p_from date, p_to date, p_channel text, p_offer text, p_category uuid, p_collection uuid, p_product uuid,
  p_group text, p_order text, p_limit int, p_offset int
) returns table (
  group_key text, label text, units bigint, revenue_cents bigint, cost_cents bigint, cost_missing boolean,
  total_rows bigint
)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare
  profit boolean := public.has_action('reports.view_profit') and public.has_action('costs.view');
  lim int := least(greatest(coalesce(p_limit, 10), 1), 200);
  off int := greatest(coalesce(p_offset, 0), 0);
begin
  perform public.report_check_range(p_from, p_to);
  if p_group not in ('product', 'variant', 'category', 'collection') then
    raise exception 'group_invalid';
  end if;

  return query
  with l as (
    select * from public.report_lines(p_from, p_to, p_channel, p_offer, p_category, p_collection, p_product)
  ),
  agg as (
    -- Grouped by stable identifiers, never by name; archived products keep their history.
    select case p_group when 'product' then l.product_id::text
                        when 'variant' then l.variant_id::text
                        when 'category' then coalesce(l.category_id::text, 'none')
                        else coalesce(l.collection_id::text, 'none') end as k,
           max(l.sku) as sku, max(l.description) as description,
           sum(l.units_net)::bigint as u, sum(l.revenue_cents)::bigint as r, sum(l.cost_cents)::bigint as c,
           bool_or(l.cost_cents is null) as missing
      from l group by 1
  )
  select agg.k,
         case p_group
           when 'product' then coalesce((select p.name from public.products p where p.id::text = agg.k), agg.description)
           when 'variant' then agg.sku || ' · ' || agg.description
           when 'category' then coalesce((select c.name from public.product_categories c where c.id::text = agg.k), 'Sem classificação histórica')
           else coalesce((select c.name from public.collections c where c.id::text = agg.k), 'Sem coleção')
         end,
         agg.u, agg.r, case when profit then agg.c end, case when profit then agg.missing end,
         count(*) over ()
    from agg
   order by (case when p_order = 'units' then agg.u else agg.r end) desc, agg.r desc, agg.k
   limit lim offset off;
end $$;

-- Channels and fairs --------------------------------------------------------------------------------------------

create function public.report_channels(
  p_from date, p_to date, p_offer text, p_category uuid, p_collection uuid, p_product uuid
) returns table (channel text, name text, sales int, net_cents bigint, units bigint, cost_cents bigint, cost_missing boolean)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare
  filtered boolean := p_offer is not null or p_category is not null or p_collection is not null or p_product is not null;
  profit boolean := public.has_action('reports.view_profit') and public.has_action('costs.view');
begin
  perform public.report_check_range(p_from, p_to);
  return query
  select per.channel, coalesce(sc.name, per.channel), count(*)::int, sum(per.revenue_cents)::bigint,
         sum(per.units)::bigint, case when profit then sum(per.cost_cents)::bigint end,
         case when profit then bool_or(per.missing_lines > 0) end
    from public.report_sales_base(p_from, p_to, null, p_offer, p_category, p_collection, p_product, not filtered) per
    left join public.sales_channels sc on sc.key = per.channel
   group by per.channel, sc.name
   order by sum(per.revenue_cents) desc, per.channel;
end $$;

-- Fairs have no entity yet: sales of the "fair" channel are grouped by the reference given at sale time
-- and matched with the expense parcels labelled with the same fair.
create function public.report_fairs(p_from date, p_to date, p_limit int, p_offset int)
returns table (
  label text, sales int, net_cents bigint, cost_cents bigint, expenses_cents bigint, result_cents bigint,
  cost_missing boolean, total_rows bigint
)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare
  profit boolean := public.has_action('reports.view_profit') and public.has_action('costs.view');
  see_expenses boolean := public.has_action('expenses.view');
  lim int := least(greatest(coalesce(p_limit, 20), 1), 200);
  off int := greatest(coalesce(p_offset, 0), 0);
begin
  perform public.report_check_range(p_from, p_to);
  return query
  with s as (
    select lower(btrim(per.channel_ref)) as k, min(per.channel_ref) as label, count(*)::int as c,
           sum(per.revenue_cents)::bigint as n, sum(per.cost_cents)::bigint as k_cost,
           bool_or(per.missing_lines > 0) as missing
      from public.report_sales_base(p_from, p_to, 'fair', null, null, null, null, true) per
     where per.channel_ref is not null
     group by 1
  ),
  e as (
    select lower(btrim(al.target_label)) as k, min(al.target_label) as label, sum(al.amount_cents)::bigint as amt
      from public.expense_allocations al join public.expenses ex on ex.id = al.expense_id
     where ex.status = 'confirmed' and al.nature = 'fair' and al.target_label is not null
       and ex.occurred_on between p_from and p_to
     group by 1
  ),
  j as (
    select coalesce(s.label, e.label) as label, coalesce(s.c, 0) as c, coalesce(s.n, 0) as n, s.k_cost,
           e.amt, coalesce(s.missing, false) as missing
      from s full join e on e.k = s.k
  )
  select j.label, j.c, j.n,
         case when profit then j.k_cost end,
         case when see_expenses then coalesce(j.amt, 0) end,
         case when profit and see_expenses and not j.missing then j.n - coalesce(j.k_cost, 0) - coalesce(j.amt, 0) end,
         case when profit then j.missing end,
         count(*) over ()
    from j
   order by j.n desc, j.label
   limit lim offset off;
end $$;

-- Money ---------------------------------------------------------------------------------------------------------

create function public.report_cashflow(p_from date, p_to date, p_bucket text)
returns table (bucket date, receipts_cents bigint, refunds_cents bigint, reversals_cents bigint, net_cents bigint, supplier_net_cents bigint)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare
  see_suppliers boolean := public.has_action('expenses.view');
begin
  perform public.report_check_range(p_from, p_to);
  if not public.has_action('payments.view') then
    raise exception 'forbidden';
  end if;
  if p_bucket not in ('day', 'week', 'month') then
    raise exception 'bucket_invalid';
  end if;
  if ((p_to - p_from) / case p_bucket when 'day' then 1 when 'week' then 7 else 28 end) + 2 > 400 then
    raise exception 'range_too_large';
  end if;

  return query
  with pay as (
    select date_trunc(p_bucket, effective_date::timestamp)::date as b,
           coalesce(sum(amount_cents) filter (where kind = 'receipt'), 0)::bigint as r,
           coalesce(sum(amount_cents) filter (where kind = 'refund'), 0)::bigint as f,
           coalesce(sum(effect_cents) filter (where kind = 'reversal'), 0)::bigint as v,
           coalesce(sum(effect_cents), 0)::bigint as n
      from public.payments where effective_date between p_from and p_to group by 1
  ),
  sup as (
    select date_trunc(p_bucket, paid_on::timestamp)::date as b,
           sum(case when kind = 'payment' then amount_cents else -amount_cents end)::bigint as n
      from public.expense_payments where paid_on between p_from and p_to group by 1
  )
  select g::date, coalesce(pay.r, 0), coalesce(pay.f, 0), coalesce(pay.v, 0), coalesce(pay.n, 0),
         case when see_suppliers then coalesce(sup.n, 0) end
    from generate_series(date_trunc(p_bucket, p_from::timestamp), p_to::timestamp, ('1 ' || p_bucket)::interval) g
    left join pay on pay.b = g::date
    left join sup on sup.b = g::date
   order by 1;
end $$;

-- Filter options (small lists only; products are searched, never listed whole) ------------------------------

create function public.report_filter_options() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.has_action('reports.view') then
    raise exception 'forbidden';
  end if;
  return jsonb_build_object(
    'channels', coalesce((select jsonb_agg(jsonb_build_object('key', key, 'name', name) order by sort_order) from public.sales_channels), '[]'::jsonb),
    'categories', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name) order by name) from public.product_categories), '[]'::jsonb),
    'collections', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name) order by name) from public.collections), '[]'::jsonb)
  );
end $$;

create function public.report_search_products(p_search text) returns table (id uuid, name text)
language sql stable security definer set search_path = public as $$
  select p.id, p.name from public.products p
   where public.has_action('reports.view')
     and (nullif(btrim(p_search), '') is null or p.name ilike '%' || btrim(p_search) || '%')
   order by p.name limit 20
$$;

-- Permissions -----------------------------------------------------------------------------------------------------

revoke all on function public.report_check_range(date, date) from public, anon, authenticated;
revoke all on function public.report_lines(date, date, text, text, uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function public.report_sales_base(date, date, text, text, uuid, uuid, uuid, boolean) from public, anon, authenticated;
revoke all on function public.report_overview(date, date, text, text, uuid, uuid, uuid) from public, anon;
revoke all on function public.report_series(date, date, text, text, uuid, uuid, uuid, text) from public, anon;
revoke all on function public.report_top_items(date, date, text, text, uuid, uuid, uuid, text, text, int, int) from public, anon;
revoke all on function public.report_channels(date, date, text, uuid, uuid, uuid) from public, anon;
revoke all on function public.report_fairs(date, date, int, int) from public, anon;
revoke all on function public.report_cashflow(date, date, text) from public, anon;
revoke all on function public.report_filter_options() from public, anon;
revoke all on function public.report_search_products(text) from public, anon;
