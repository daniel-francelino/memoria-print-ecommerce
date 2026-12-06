-- Phase C step 9 prerequisite: financial aggregates never add cents of different currencies.
-- Existing migrations are untouched. Nothing here is executed against a database yet. multi_currency_ready stays false.
--   * report_* functions take p_currency (null = base currency): every sum is limited to ONE currency and the result says which.
--     With only EUR rows, the numbers are the same as before.
--   * Costs, operating expenses, supplier payments and fair results are base-currency only (no FX conversion, D10 pending):
--     for another currency profit, result and supplier flow are not returned.
--   * report_filter_options lists the currencies that have data, so the app can offer a choice.
--   * sale_margin exposes the sale currency and returns no cost and no margin for a sale outside the base currency.
-- Error codes: currency_invalid (plus the existing forbidden, range_invalid, range_too_large, bucket_invalid, group_invalid).

create function public.report_currency(p_currency text) returns char(3)
language plpgsql stable security definer set search_path = public as $$
declare
  c text := coalesce(upper(nullif(btrim(p_currency), '')), public.money_base_currency());
begin
  if char_length(c) <> 3 or not exists (select 1 from public.currencies where code = c) then
    raise exception 'currency_invalid';
  end if;
  return c::char(3);
end $$;

drop function public.report_overview(date, date, text, text, uuid, uuid, uuid);
drop function public.report_series(date, date, text, text, uuid, uuid, uuid, text);
drop function public.report_top_items(date, date, text, text, uuid, uuid, uuid, text, text, int, int);
drop function public.report_channels(date, date, text, uuid, uuid, uuid);
drop function public.report_cashflow(date, date, text);
drop function public.report_sales_base(date, date, text, text, uuid, uuid, uuid, boolean);
drop function public.report_lines(date, date, text, text, uuid, uuid, uuid);

create function public.report_lines(
  p_from date, p_to date, p_channel text, p_offer text, p_category uuid, p_collection uuid, p_product uuid,
  p_currency char(3)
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
       and s2.currency = p_currency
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
     and s.currency = p_currency
     and s.sale_date between p_from and p_to
     and (p_channel is null or s.channel = p_channel)
     and (p_offer is null or i.offer = p_offer)
     and (p_category is null or i.category_id = p_category)
     and (p_collection is null or i.collection_id = p_collection)
     and (p_product is null or v.product_id = p_product)
$$;

create function public.report_sales_base(
  p_from date, p_to date, p_channel text, p_offer text, p_category uuid, p_collection uuid, p_product uuid,
  p_with_shipping boolean, p_currency char(3)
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
    from public.report_lines(p_from, p_to, p_channel, p_offer, p_category, p_collection, p_product, p_currency) l
    join public.sales s on s.id = l.sale_id
   group by l.sale_id, s.sale_date, s.channel, s.channel_ref, s.shipping_cents
$$;

create function public.report_overview(
  p_from date, p_to date, p_channel text, p_offer text, p_category uuid, p_collection uuid, p_product uuid,
  p_currency text
) returns jsonb
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare
  cur char(3);
  comparable boolean;
  filtered boolean := p_offer is not null or p_category is not null or p_collection is not null or p_product is not null;
  scoped boolean := filtered or p_channel is not null;
  profit boolean;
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
  cur := public.report_currency(p_currency);
  comparable := cur = public.money_base_currency();
  profit := public.has_action('reports.view_profit') and public.has_action('costs.view') and comparable;

  select count(*)::int as sales, coalesce(sum(revenue_cents), 0)::bigint as net, coalesce(sum(units), 0)::bigint as units,
         coalesce(sum(returned_credit_cents), 0)::bigint as returned, sum(cost_cents)::bigint as cost,
         coalesce(sum(lines), 0)::int as lines, coalesce(sum(missing_lines), 0)::int as missing,
         coalesce(sum(estimated_lines), 0)::int as estimated, coalesce(sum(partial_lines), 0)::int as partial,
         coalesce(sum(actual_lines), 0)::int as actual
    into a
    from public.report_sales_base(p_from, p_to, p_channel, p_offer, p_category, p_collection, p_product, not filtered, cur);

  if not filtered then
    select count(*)::int into ret_count
      from public.sale_returns rr join public.sales s on s.id = rr.sale_id
     where s.status = 'confirmed' and s.currency = cur and s.sale_date between p_from and p_to
       and (p_channel is null or s.channel = p_channel);
  end if;

  net := a.net;
  out := jsonb_build_object(
    'version', 'v1',
    'generatedAt', now(),
    'from', p_from, 'to', p_to,
    'currency', cur,
    'costComparable', comparable,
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

  if public.has_action('payments.view') then
    if not scoped then
      select jsonb_build_object(
               'netCents', coalesce(sum(effect_cents), 0),
               'receiptsCents', coalesce(sum(amount_cents) filter (where kind = 'receipt'), 0),
               'refundsCents', coalesce(sum(amount_cents) filter (where kind = 'refund'), 0),
               'reversalsCents', coalesce(sum(effect_cents) filter (where kind = 'reversal'), 0))
        into cash from public.payments where effective_date between p_from and p_to and currency = cur;
    end if;
    select jsonb_build_object(
             'toCollectCents', coalesce(sum(to_collect_cents), 0),
             'toRefundCents', coalesce(sum(to_refund_cents), 0),
             'overdueAccounts', count(*) filter (where overdue),
             'overdueCents', coalesce(sum(to_collect_cents) filter (where overdue), 0))
      into bal from public.receivable_balances where currency = cur;
  end if;

  if public.has_action('expenses.view') and not scoped and comparable then
    select coalesce(sum(case when kind = 'payment' then amount_cents else -amount_cents end), 0)::bigint into supplier
      from public.expense_payments where paid_on between p_from and p_to;
  end if;

  if public.has_action('orders.view') then
    select jsonb_build_object('count', count(*), 'agreedCents', coalesce(sum(t.current_cents), 0))
      into open_orders
      from public.orders o join public.order_totals t on t.order_id = o.id
     where o.status in ('confirmed', 'in_progress', 'ready', 'delivering') and o.currency = cur;
  end if;

  return out || jsonb_build_object('cash', cash, 'balances', bal, 'supplierNetCents', supplier, 'openOrders', open_orders);
end $$;

create function public.report_series(
  p_from date, p_to date, p_channel text, p_offer text, p_category uuid, p_collection uuid, p_product uuid,
  p_bucket text, p_currency text
) returns table (bucket date, sales int, net_cents bigint, units bigint, cost_cents bigint, currency char(3))
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare
  cur char(3);
  filtered boolean := p_offer is not null or p_category is not null or p_collection is not null or p_product is not null;
  profit boolean;
begin
  perform public.report_check_range(p_from, p_to);
  cur := public.report_currency(p_currency);
  profit := public.has_action('reports.view_profit') and public.has_action('costs.view') and cur = public.money_base_currency();
  if p_bucket not in ('day', 'week', 'month') then
    raise exception 'bucket_invalid';
  end if;
  if ((p_to - p_from) / case p_bucket when 'day' then 1 when 'week' then 7 else 28 end) + 2 > 400 then
    raise exception 'range_too_large';
  end if;

  return query
  with per as (
    select * from public.report_sales_base(p_from, p_to, p_channel, p_offer, p_category, p_collection, p_product, not filtered, cur)
  ),
  agg as (
    select date_trunc(p_bucket, per.sale_date::timestamp)::date as b,
           count(*)::int as c, sum(per.revenue_cents)::bigint as n, sum(per.units)::bigint as u, sum(per.cost_cents)::bigint as k
      from per group by 1
  )
  select g::date, coalesce(agg.c, 0), coalesce(agg.n, 0)::bigint, coalesce(agg.u, 0)::bigint,
         case when profit then agg.k end, cur
    from generate_series(date_trunc(p_bucket, p_from::timestamp), p_to::timestamp, ('1 ' || p_bucket)::interval) g
    left join agg on agg.b = g::date
   order by 1;
end $$;

create function public.report_top_items(
  p_from date, p_to date, p_channel text, p_offer text, p_category uuid, p_collection uuid, p_product uuid,
  p_group text, p_order text, p_limit int, p_offset int, p_currency text
) returns table (
  group_key text, label text, units bigint, revenue_cents bigint, cost_cents bigint, cost_missing boolean,
  total_rows bigint, currency char(3)
)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare
  cur char(3);
  profit boolean;
  lim int := least(greatest(coalesce(p_limit, 10), 1), 200);
  off int := greatest(coalesce(p_offset, 0), 0);
begin
  perform public.report_check_range(p_from, p_to);
  cur := public.report_currency(p_currency);
  profit := public.has_action('reports.view_profit') and public.has_action('costs.view') and cur = public.money_base_currency();
  if p_group not in ('product', 'variant', 'category', 'collection') then
    raise exception 'group_invalid';
  end if;

  return query
  with l as (
    select * from public.report_lines(p_from, p_to, p_channel, p_offer, p_category, p_collection, p_product, cur)
  ),
  agg as (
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
         count(*) over (), cur
    from agg
   order by (case when p_order = 'units' then agg.u else agg.r end) desc, agg.r desc, agg.k
   limit lim offset off;
end $$;

create function public.report_channels(
  p_from date, p_to date, p_offer text, p_category uuid, p_collection uuid, p_product uuid, p_currency text
) returns table (
  channel text, name text, sales int, net_cents bigint, units bigint, cost_cents bigint, cost_missing boolean, currency char(3)
)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare
  cur char(3);
  filtered boolean := p_offer is not null or p_category is not null or p_collection is not null or p_product is not null;
  profit boolean;
begin
  perform public.report_check_range(p_from, p_to);
  cur := public.report_currency(p_currency);
  profit := public.has_action('reports.view_profit') and public.has_action('costs.view') and cur = public.money_base_currency();
  return query
  select per.channel, coalesce(sc.name, per.channel), count(*)::int, sum(per.revenue_cents)::bigint,
         sum(per.units)::bigint, case when profit then sum(per.cost_cents)::bigint end,
         case when profit then bool_or(per.missing_lines > 0) end, cur
    from public.report_sales_base(p_from, p_to, null, p_offer, p_category, p_collection, p_product, not filtered, cur) per
    left join public.sales_channels sc on sc.key = per.channel
   group by per.channel, sc.name
   order by sum(per.revenue_cents) desc, per.channel;
end $$;

create or replace function public.report_fairs(p_from date, p_to date, p_limit int, p_offset int)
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
    select coalesce(sa.fair_id::text, lower(btrim(per.channel_ref))) as k,
           coalesce(max(f.name || coalesce(' — ' || f.edition, '')), min(per.channel_ref)) as label,
           count(*)::int as c, sum(per.revenue_cents)::bigint as n, sum(per.cost_cents)::bigint as k_cost,
           bool_or(per.missing_lines > 0) as missing
      from public.report_sales_base(p_from, p_to, 'fair', null, null, null, null, true, public.money_base_currency()) per
      join public.sales sa on sa.id = per.sale_id
      left join public.fairs f on f.id = sa.fair_id
     where sa.fair_id is not null or per.channel_ref is not null
     group by 1
  ),
  e as (
    select coalesce(al.fair_id::text, lower(btrim(al.target_label))) as k,
           coalesce(max(f.name || coalesce(' — ' || f.edition, '')), min(al.target_label)) as label,
           sum(al.amount_cents)::bigint as amt
      from public.expense_allocations al
      join public.expenses ex on ex.id = al.expense_id
      left join public.fairs f on f.id = al.fair_id
     where ex.status = 'confirmed' and al.nature = 'fair' and (al.fair_id is not null or al.target_label is not null)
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

create function public.report_cashflow(p_from date, p_to date, p_bucket text, p_currency text)
returns table (
  bucket date, receipts_cents bigint, refunds_cents bigint, reversals_cents bigint, net_cents bigint,
  supplier_net_cents bigint, currency char(3)
)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare
  cur char(3);
  see_suppliers boolean;
begin
  perform public.report_check_range(p_from, p_to);
  if not public.has_action('payments.view') then
    raise exception 'forbidden';
  end if;
  cur := public.report_currency(p_currency);
  see_suppliers := public.has_action('expenses.view') and cur = public.money_base_currency();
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
      from public.payments where effective_date between p_from and p_to and currency = cur group by 1
  ),
  sup as (
    select date_trunc(p_bucket, paid_on::timestamp)::date as b,
           sum(case when kind = 'payment' then amount_cents else -amount_cents end)::bigint as n
      from public.expense_payments where paid_on between p_from and p_to group by 1
  )
  select g::date, coalesce(pay.r, 0), coalesce(pay.f, 0), coalesce(pay.v, 0), coalesce(pay.n, 0),
         case when see_suppliers then coalesce(sup.n, 0) end, cur
    from generate_series(date_trunc(p_bucket, p_from::timestamp), p_to::timestamp, ('1 ' || p_bucket)::interval) g
    left join pay on pay.b = g::date
    left join sup on sup.b = g::date
   order by 1;
end $$;

create or replace function public.report_filter_options() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.has_action('reports.view') then
    raise exception 'forbidden';
  end if;
  return jsonb_build_object(
    'channels', coalesce((select jsonb_agg(jsonb_build_object('key', key, 'name', name) order by sort_order) from public.sales_channels), '[]'::jsonb),
    'categories', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name) order by name) from public.product_categories), '[]'::jsonb),
    'collections', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name) order by name) from public.collections), '[]'::jsonb),
    'baseCurrency', public.money_base_currency(),
    'currencies', coalesce((
      select jsonb_agg(c.code order by (c.code = public.money_base_currency()) desc, c.code)
        from public.currencies c
       where c.code = public.money_base_currency()
          or exists (select 1 from public.sales s where s.currency = c.code)
          or exists (select 1 from public.payments p where p.currency = c.code)
          or exists (select 1 from public.receivables r where r.currency = c.code)
          or exists (select 1 from public.orders o where o.currency = c.code)
    ), '[]'::jsonb)
  );
end $$;

create or replace view public.sale_margin as
  select s.id as sale_id, s.number, s.sale_date, s.channel, t.net_cents,
         case when s.currency = public.money_base_currency() then sum(sc.cost_cents)::bigint end as cost_cents,
         case when s.currency = public.money_base_currency()
              then (t.net_cents - coalesce(sum(sc.cost_cents), 0))::bigint end as margin_cents,
         (bool_or(sc.cost_cents is null) or bool_or(sc.quality <> 'actual')) as provisional,
         s.currency,
         public.money_base_currency() as cost_currency
    from public.sales s
    join public.sale_totals t on t.sale_id = s.id
    join public.sale_items i on i.sale_id = s.id
    left join public.sale_item_costs sc on sc.sale_item_id = i.id
   where s.status = 'confirmed' and public.has_action('costs.view')
   group by s.id, s.number, s.sale_date, s.channel, t.net_cents, s.currency;

revoke all on function public.report_currency(text) from public, anon, authenticated;
revoke all on function public.report_lines(date, date, text, text, uuid, uuid, uuid, char) from public, anon, authenticated;
revoke all on function public.report_sales_base(date, date, text, text, uuid, uuid, uuid, boolean, char) from public, anon, authenticated;
revoke all on function public.report_overview(date, date, text, text, uuid, uuid, uuid, text) from public, anon;
revoke all on function public.report_series(date, date, text, text, uuid, uuid, uuid, text, text) from public, anon;
revoke all on function public.report_top_items(date, date, text, text, uuid, uuid, uuid, text, text, int, int, text) from public, anon;
revoke all on function public.report_channels(date, date, text, uuid, uuid, uuid, text) from public, anon;
revoke all on function public.report_cashflow(date, date, text, text) from public, anon;
