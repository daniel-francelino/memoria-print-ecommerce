-- L53 (T6.4): read-only ops panels per destination country. Nothing here is executed against a database yet.
--   * No table, column or policy changes. Only new functions; no existing function is replaced.
--   * Internal (no grants): ops_pod_attempts() = one row per POD attempt of a paid order, with the EXPECTED cost (latest
--     pod_cost_quotes at or before sent_at for the destination: sum(product_cents * quantity) + max(shipping_cents); null = unknown when a
--     line has no quote, a product or shipping quote is null, or a quote currency differs from pod_orders.currency), the ACTUAL cost
--     (pod_orders.billed_cents, write-once) and delivered_at (pod_shipments.delivered_at, else pod_orders.updated_at; only state delivered).
--     ops_order_margin_rows(since) = one row per order whose attempt was delivered at/after since (revenue recognized once, at delivery, DI):
--     revenue net of tax and duty (order_totals.current_cents minus order_charges tax/duty; shipping stays IN revenue, pending owner decision),
--     succeeded refunds and lost disputes in the order currency, and COGS of ALL attempts of the order (billed_cents when recorded,
--     otherwise the estimate for attempts that reached printed/shipped/delivered), so a resend does not hide cost.
--   * ops_panel_margin (M3), ops_panel_conversion (M4), ops_panel_quality (M5), ops_panel_cost_divergence: security definer, stable,
--     authenticated only, gated by has_action('shop.view') AND has_action('pod.view') (else 'forbidden'); p_days 1..365 (else
--     'ops_panel_invalid'). Money is integer cents; groups are keyed by currency and never summed across currencies. M3 reports billed and
--     estimated cost in separate columns plus counts, and in_production (not yet delivered) as a count only. margin_cents is null when
--     currencies differ, when no order was delivered or when any produced attempt has an unknown cost.
--   * Divergence: per destination and currency over ALL attempts with both costs; alert when diff >= p_min_cents and diff * 10000 >=
--     p_min_bps * expected (defaults 100 cents, 500 bps; the app passes its constants). Top 100 attempts by absolute diff are listed.
--   * GAP: no code records pod_orders.billed_cents yet (no Gelato invoice/actual-cost ingestion); the panel counts attempts without it.
--   * M4 visitors = distinct visitor_hash of 'market_selected' (consent only, country picked by the visitor); paid orders = site orders
--     created in the window, grouped by delivery country; the two countries can differ. M5 exceptions are limited to the window.
-- Error codes: forbidden (existing), ops_panel_invalid.

create function public.ops_pod_attempts()
returns table (
  pod_order_id uuid, order_id uuid, order_number text, country_code text, order_currency char(3), state text,
  attempt_no int, cost_currency char(3), billed_cents int, expected_cents bigint, sent_at timestamptz, delivered_at timestamptz
)
language sql stable security definer set search_path = public, pg_temp as $$
  select po.id, o.id, o.number, upper(btrim(po.ship_to ->> 'country')), o.currency, po.state, po.attempt_no, po.currency,
         po.billed_cents, e.expected, po.sent_at,
         case when po.state = 'delivered' then coalesce(
           (select max(s.delivered_at) from public.pod_shipments s where s.pod_order_id = po.id and s.state = 'delivered'),
           po.updated_at) end
    from public.pod_orders po
    join public.orders o on o.id = po.order_id
    left join lateral (
      select case
               when count(*) > 0 and count(*) = count(q.id) and bool_and(q.product_cents is not null)
                    and bool_and(q.shipping_cents is not null)
                    and count(distinct q.currency) = 1 and min(q.currency) = po.currency
               then sum(q.product_cents::bigint * x.quantity) + max(q.shipping_cents)
             end as expected
        from public.pod_order_items x
        join public.order_items oi on oi.id = x.order_item_id
        left join lateral (
          select pq.id, pq.currency, pq.product_cents, pq.shipping_cents
            from public.pod_cost_quotes pq
           where pq.variant_id = oi.variant_id and pq.provider = po.provider
             and pq.country_code = upper(btrim(po.ship_to ->> 'country')) and pq.quoted_at <= po.sent_at
           order by pq.quoted_at desc, pq.id desc
           limit 1
        ) q on true
       where x.pod_order_id = po.id
    ) e on true
   where public.pod_order_paid(o.id)
$$;

create function public.ops_order_margin_rows(p_since timestamptz)
returns table (
  order_id uuid, country_code text, order_currency char(3), cost_currency char(3), revenue_cents bigint, refunded_cents bigint,
  lost_dispute_cents bigint, billed_cents bigint, expected_cents bigint, has_estimate boolean, unknown_cost boolean
)
language sql stable security definer set search_path = public, pg_temp as $$
  select d.order_id, d.country_code, d.order_currency, d.cost_currency,
         t.current_cents - coalesce((select sum(c.amount_cents) from public.order_charges c
                                      where c.order_id = d.order_id and c.kind in ('tax', 'duty')), 0),
         coalesce((select sum(pr.amount_cents) from public.payment_refunds pr join public.receivables r on r.id = pr.receivable_id
                    where r.order_id = d.order_id and pr.state = 'succeeded' and pr.currency = d.order_currency), 0),
         coalesce((select sum(pd.amount_cents) from public.payment_disputes pd
                     join public.payments p on p.id = pd.payment_id join public.receivables r on r.id = p.receivable_id
                    where r.order_id = d.order_id and pd.state = 'lost' and pd.currency = d.order_currency), 0),
         coalesce(sum(a.billed_cents) filter (where a.cost_currency = d.cost_currency), 0)::bigint,
         coalesce(sum(a.expected_cents) filter (where a.billed_cents is null and a.cost_currency = d.cost_currency
                                                  and a.state in ('printed', 'shipped', 'delivered')), 0)::bigint,
         coalesce(bool_or(a.billed_cents is null and a.cost_currency = d.cost_currency
                          and a.state in ('printed', 'shipped', 'delivered')), false),
         coalesce(bool_or(a.billed_cents is null and a.state in ('printed', 'shipped', 'delivered')
                          and (a.expected_cents is null or a.cost_currency <> d.cost_currency)), false)
           or coalesce(bool_or(a.billed_cents is not null and a.cost_currency <> d.cost_currency), false)
    from (
      select x.order_id, x.country_code, x.order_currency, x.cost_currency
        from public.ops_pod_attempts() x where x.state = 'delivered' and x.delivered_at >= p_since
    ) d
    join public.order_totals t on t.order_id = d.order_id
    join public.ops_pod_attempts() a on a.order_id = d.order_id
   group by d.order_id, d.country_code, d.order_currency, d.cost_currency, t.current_cents
$$;

create function public.ops_panel_margin(p_days int default 30) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp set statement_timeout = '10s' as $$
declare
  v_since timestamptz;
begin
  if not (public.has_action('shop.view') and public.has_action('pod.view')) then
    raise exception 'forbidden';
  end if;
  if p_days is null or p_days not between 1 and 365 then
    raise exception 'ops_panel_invalid';
  end if;
  v_since := now() - make_interval(days => p_days);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'country_code', g.country_code, 'order_currency', g.order_currency, 'cost_currency', g.cost_currency,
             'delivered_orders', g.delivered_orders, 'in_production', g.in_production,
             'revenue_cents', g.revenue_cents, 'refunded_cents', g.refunded_cents, 'lost_dispute_cents', g.lost_dispute_cents,
             'billed_cents', g.billed_cents, 'expected_cents', g.expected_cents,
             'estimated_orders', g.estimated_orders, 'unknown_cost_orders', g.unknown_cost_orders,
             'margin_cents', case when g.order_currency = g.cost_currency and g.delivered_orders > 0 and g.unknown_cost_orders = 0
                                  then g.revenue_cents - g.refunded_cents - g.lost_dispute_cents - g.billed_cents - g.expected_cents end)
           order by g.country_code, g.order_currency, g.cost_currency)
      from (
        select u.country_code, u.order_currency, u.cost_currency,
               sum(u.delivered)::int as delivered_orders, sum(u.production)::int as in_production,
               sum(u.revenue_cents)::bigint as revenue_cents, sum(u.refunded_cents)::bigint as refunded_cents,
               sum(u.lost_dispute_cents)::bigint as lost_dispute_cents, sum(u.billed_cents)::bigint as billed_cents,
               sum(u.expected_cents)::bigint as expected_cents, sum(u.estimated)::int as estimated_orders,
               sum(u.unknown)::int as unknown_cost_orders
          from (
            select r.country_code, r.order_currency, r.cost_currency, 1 as delivered, 0 as production, r.revenue_cents, r.refunded_cents,
                   r.lost_dispute_cents, r.billed_cents, r.expected_cents, case when r.has_estimate then 1 else 0 end as estimated,
                   case when r.unknown_cost then 1 else 0 end as unknown
              from public.ops_order_margin_rows(v_since) r
            union all
            select a.country_code, a.order_currency, a.cost_currency, 0, 1, 0::bigint, 0::bigint, 0::bigint, 0::bigint, 0::bigint, 0, 0
              from public.ops_pod_attempts() a
             where a.state in ('submitted', 'accepted', 'printed', 'shipped') and a.sent_at >= v_since
          ) u
         group by u.country_code, u.order_currency, u.cost_currency
      ) g
  ), '[]'::jsonb);
end $$;

create function public.ops_panel_conversion(p_days int default 30) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_since timestamptz;
begin
  if not (public.has_action('shop.view') and public.has_action('pod.view')) then
    raise exception 'forbidden';
  end if;
  if p_days is null or p_days not between 1 and 365 then
    raise exception 'ops_panel_invalid';
  end if;
  v_since := now() - make_interval(days => p_days);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'country_code', c.country_code, 'visitors', coalesce(v.visitors, 0), 'paid_orders', coalesce(p.paid_orders, 0))
           order by c.country_code)
      from (
        select f.country_code::text as country_code from public.shop_funnel_events f
         where f.country_code is not null and f.created_at >= v_since
        union
        select upper(btrim(o.delivery_address ->> 'country')) from public.orders o
         where o.channel = 'site' and o.created_at >= v_since and o.delivery_address ->> 'country' is not null
      ) c
      left join (
        select f.country_code::text as country_code, count(distinct f.visitor_hash)::int as visitors
          from public.shop_funnel_events f
         where f.event = 'market_selected' and f.country_code is not null and f.visitor_hash is not null
           and f.created_at >= v_since
         group by f.country_code
      ) v on v.country_code = c.country_code
      left join (
        select upper(btrim(o.delivery_address ->> 'country')) as country_code, count(*)::int as paid_orders
          from public.orders o
         where o.channel = 'site' and o.created_at >= v_since and public.pod_order_paid(o.id)
         group by 1
      ) p on p.country_code = c.country_code
  ), '[]'::jsonb);
end $$;

create function public.ops_panel_quality(p_days int default 30) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_since timestamptz;
begin
  if not (public.has_action('shop.view') and public.has_action('pod.view')) then
    raise exception 'forbidden';
  end if;
  if p_days is null or p_days not between 1 and 365 then
    raise exception 'ops_panel_invalid';
  end if;
  v_since := now() - make_interval(days => p_days);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'country_code', g.country_code, 'orders', g.orders, 'problem_orders', g.problem_orders,
             'reprints', g.reprints, 'exceptions', g.exceptions)
           order by g.country_code)
      from (
        select upper(btrim(po.ship_to ->> 'country')) as country_code,
               count(distinct po.order_id)::int as orders,
               count(distinct po.order_id) filter (
                 where po.attempt_no > 1
                    or exists (select 1 from public.pod_exceptions e where e.order_id = po.order_id and e.opened_at >= v_since)
               )::int as problem_orders,
               count(distinct po.order_id) filter (where po.attempt_no > 1)::int as reprints,
               count(distinct po.order_id) filter (
                 where exists (select 1 from public.pod_exceptions e where e.order_id = po.order_id and e.opened_at >= v_since)
               )::int as exceptions
          from public.pod_orders po
         where po.sent_at >= v_since
           and po.state not in ('pending', 'canceled')
         group by 1
      ) g
  ), '[]'::jsonb);
end $$;

create function public.ops_panel_cost_divergence(p_days int default 30, p_min_bps int default 500, p_min_cents int default 100)
returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp set statement_timeout = '10s' as $$
declare
  v_since timestamptz;
  v_rows jsonb;
  v_destinations jsonb;
  v_without_actual int;
  v_without_quote int;
begin
  if not (public.has_action('shop.view') and public.has_action('pod.view')) then
    raise exception 'forbidden';
  end if;
  if p_days is null or p_days not between 1 and 365 or p_min_bps is null or p_min_bps < 0
     or p_min_cents is null or p_min_cents < 0 then
    raise exception 'ops_panel_invalid';
  end if;
  v_since := now() - make_interval(days => p_days);
  select count(*) filter (where a.billed_cents is null and a.state in ('printed', 'shipped', 'delivered'))::int,
         count(*) filter (where a.expected_cents is null)::int
    into v_without_actual, v_without_quote
    from public.ops_pod_attempts() a
   where a.state in ('submitted', 'accepted', 'printed', 'shipped', 'delivered') and a.sent_at >= v_since;
  select coalesce(jsonb_agg(x.j), '[]'::jsonb) into v_rows from (
    select jsonb_build_object(
             'order_number', a.order_number, 'attempt_no', a.attempt_no, 'country_code', a.country_code, 'currency', a.cost_currency,
             'expected_cents', a.expected_cents, 'billed_cents', a.billed_cents,
             'diff_cents', a.billed_cents - a.expected_cents) as j
      from public.ops_pod_attempts() a
     where a.billed_cents is not null and a.expected_cents is not null and a.sent_at >= v_since
     order by abs(a.billed_cents - a.expected_cents) desc, a.order_number, a.attempt_no
     limit 100
  ) x;
  select coalesce(jsonb_agg(jsonb_build_object(
           'country_code', g.country_code, 'currency', g.currency, 'attempts', g.attempts,
           'expected_cents', g.expected_cents, 'billed_cents', g.billed_cents, 'diff_cents', g.billed_cents - g.expected_cents,
           'alert', g.billed_cents - g.expected_cents >= p_min_cents
                    and (g.billed_cents - g.expected_cents) * 10000 >= p_min_bps::bigint * g.expected_cents)
           order by g.country_code, g.currency), '[]'::jsonb)
    into v_destinations
    from (
      select a.country_code, a.cost_currency as currency, count(*)::int as attempts,
             sum(a.expected_cents)::bigint as expected_cents, sum(a.billed_cents)::bigint as billed_cents
        from public.ops_pod_attempts() a
       where a.billed_cents is not null and a.expected_cents is not null and a.sent_at >= v_since
       group by a.country_code, a.cost_currency
    ) g;
  return jsonb_build_object('rows', v_rows, 'destinations', v_destinations,
                            'without_actual', v_without_actual, 'without_quote', v_without_quote);
end $$;

revoke all on function public.ops_pod_attempts() from public, anon, authenticated, service_role;
revoke all on function public.ops_order_margin_rows(timestamptz) from public, anon, authenticated, service_role;
revoke all on function public.ops_panel_margin(int) from public, anon, service_role;
revoke all on function public.ops_panel_conversion(int) from public, anon, service_role;
revoke all on function public.ops_panel_quality(int) from public, anon, service_role;
revoke all on function public.ops_panel_cost_divergence(int, int, int) from public, anon, service_role;
grant execute on function public.ops_panel_margin(int) to authenticated;
grant execute on function public.ops_panel_conversion(int) to authenticated;
grant execute on function public.ops_panel_quality(int) to authenticated;
grant execute on function public.ops_panel_cost_divergence(int, int, int) to authenticated;
