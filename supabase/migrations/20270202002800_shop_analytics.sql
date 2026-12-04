-- S9/S9b storefront analytics, aggregate only (implementation plan Q7/A8, storefront-analytics.md). Existing migrations are untouched. Nothing here is executed against a database yet.
--   * shop_analytics_daily: one row per (UTC day, event, country, product, language) holding a counter. NO cookie, IP, user agent, visitor,
--     session, cart, order or customer column exists, and none may be added. RLS on, no policy, no grants: only the definer functions touch it.
--   * Only two events are counted here: add_to_bag (server, after a successful cart add) and product_view (allowlisted, always 0: a client event before
--     a consent banner exists is not allowed, D21). Checkouts started and paid are NOT counters: they are derived from shop_checkouts, the source of truth.
--   * shop_analytics_count(event, market, product, language): service_role only, one upsert (counter + 1). Rejects an event outside the allowlist
--     and an unknown market (analytics_invalid). An unknown product becomes null; a language outside two letters becomes 'und'.
--   * shop_analytics_report(from, to): authenticated, has_action('shop.view'). Window = whole UTC days from..to, the same boundary for every number.
--     Returns {counters_since, rows:[{country_code, event, total}]}. add_to_bag and product_view come from the counters (counters_since = first add_to_bag
--     day). checkout_begin = shop_checkouts created in the window, by market country; paid = the same checkouts whose state is 'paid' now (a cohort: same
--     population for numerator and denominator, so paid <= started and no webhook, sweep or reprocess path can undercount). Abandoned = started minus paid
--     and includes checkouts still awaiting payment. from must not be older than the 13-month retention; to must not be after tomorrow (UTC).
--   * shop_analytics_purge(limit): service_role only, deletes counter rows older than 13 months (shop.purge job). shop_checkouts are never deleted
--     (a delete trigger blocks it and no job purges them), so the cohort has full history.
--   * ops_panel_conversion is redefined (same signature and grants): window = whole UTC days, today included (p_days days), for every column. checkouts and
--     paid_counted are the same cohort from shop_checkouts. visitors (consent only) and paid_orders are informational.
--   Error codes: analytics_invalid, analytics_purge_invalid.

create table public.shop_analytics_daily (
  day          date not null,
  event        text not null check (event in ('product_view', 'add_to_bag')),
  country_code char(2) not null check (country_code ~ '^[A-Z]{2}$'),
  product_id   uuid,
  language     text not null default 'und' check (language ~ '^([a-z]{2}|und)$'),
  total        bigint not null default 0 check (total >= 0)
);
create unique index shop_analytics_daily_key_uniq on public.shop_analytics_daily
  (day, event, country_code, (coalesce(product_id, '00000000-0000-0000-0000-000000000000'::uuid)), language);
create index shop_analytics_daily_day_idx on public.shop_analytics_daily (day);
alter table public.shop_analytics_daily enable row level security;
revoke all on table public.shop_analytics_daily from public, anon, authenticated, service_role;

create function public.shop_analytics_count(p_event text, p_market uuid, p_product uuid, p_language text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_country char(2);
  v_product uuid;
  v_language text;
begin
  if p_event is null or p_event not in ('product_view', 'add_to_bag') then
    raise exception 'analytics_invalid';
  end if;
  select m.country_code into v_country from public.markets m where m.id = p_market;
  if v_country is null then
    raise exception 'analytics_invalid';
  end if;
  select p.id into v_product from public.products p where p.id = p_product;
  v_language := case when p_language ~ '^[a-z]{2}$' then p_language else 'und' end;
  insert into public.shop_analytics_daily as d (day, event, country_code, product_id, language, total)
  values ((now() at time zone 'utc')::date, p_event, v_country, v_product, v_language, 1)
  on conflict (day, event, country_code, (coalesce(product_id, '00000000-0000-0000-0000-000000000000'::uuid)), language)
  do update set total = d.total + 1;
end $$;

create function public.shop_analytics_report(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_today date := (now() at time zone 'utc')::date;
  v_start timestamptz;
  v_end timestamptz;
begin
  if not public.has_action('shop.view') then
    raise exception 'forbidden';
  end if;
  if p_from is null or p_to is null or p_from > p_to
     or p_from < (v_today - interval '13 months')::date or p_to > v_today + 1 then
    raise exception 'analytics_invalid';
  end if;
  v_start := p_from::timestamp at time zone 'utc';
  v_end := (p_to + 1)::timestamp at time zone 'utc';
  return jsonb_build_object(
    'counters_since', (select min(a.day) from public.shop_analytics_daily a where a.event = 'add_to_bag'),
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object('country_code', g.country_code, 'event', g.event, 'total', g.total)
                       order by g.country_code, g.event)
        from (
          select a.country_code::text as country_code, a.event, sum(a.total)::bigint as total
            from public.shop_analytics_daily a
           where a.day between p_from and p_to
           group by a.country_code, a.event
          union all
          select m.country_code::text, 'checkout_begin', count(*)::bigint
            from public.shop_checkouts k
            join public.markets m on m.id = k.market_id
           where k.created_at >= v_start and k.created_at < v_end
           group by m.country_code
          union all
          select m.country_code::text, 'paid', count(*)::bigint
            from public.shop_checkouts k
            join public.markets m on m.id = k.market_id
           where k.created_at >= v_start and k.created_at < v_end and k.state = 'paid'
           group by m.country_code
        ) g
    ), '[]'::jsonb));
end $$;

create function public.shop_analytics_purge(p_limit int) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  n int;
begin
  if p_limit is null or p_limit not between 1 and 5000 then
    raise exception 'analytics_purge_invalid';
  end if;
  delete from public.shop_analytics_daily
   where ctid in (
     select d.ctid from public.shop_analytics_daily d
      where d.day < ((now() at time zone 'utc')::date - interval '13 months')::date
      order by d.day limit p_limit
   );
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function public.ops_panel_conversion(p_days int default 30) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_start timestamptz;
begin
  if not (public.has_action('shop.view') and public.has_action('pod.view')) then
    raise exception 'forbidden';
  end if;
  if p_days is null or p_days not between 1 and 365 then
    raise exception 'ops_panel_invalid';
  end if;
  v_start := ((now() at time zone 'utc')::date - (p_days - 1))::timestamp at time zone 'utc';
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'country_code', c.country_code, 'visitors', coalesce(v.visitors, 0), 'paid_orders', coalesce(p.paid_orders, 0),
             'checkouts', coalesce(a.checkouts, 0), 'paid_counted', coalesce(a.paid_counted, 0))
           order by c.country_code)
      from (
        select f.country_code::text as country_code from public.shop_funnel_events f
         where f.country_code is not null and f.created_at >= v_start
        union
        select upper(btrim(o.delivery_address ->> 'country')) from public.orders o
         where o.channel = 'site' and o.created_at >= v_start and o.delivery_address ->> 'country' is not null
        union
        select m.country_code::text from public.shop_checkouts k
          join public.markets m on m.id = k.market_id
         where k.created_at >= v_start
      ) c
      left join (
        select f.country_code::text as country_code, count(distinct f.visitor_hash)::int as visitors
          from public.shop_funnel_events f
         where f.event = 'market_selected' and f.country_code is not null and f.visitor_hash is not null
           and f.created_at >= v_start
         group by f.country_code
      ) v on v.country_code = c.country_code
      left join (
        select upper(btrim(o.delivery_address ->> 'country')) as country_code, count(*)::int as paid_orders
          from public.orders o
         where o.channel = 'site' and o.created_at >= v_start and public.pod_order_paid(o.id)
         group by 1
      ) p on p.country_code = c.country_code
      left join (
        select m.country_code::text as country_code,
               count(*)::int as checkouts,
               (count(*) filter (where k.state = 'paid'))::int as paid_counted
          from public.shop_checkouts k
          join public.markets m on m.id = k.market_id
         where k.created_at >= v_start
         group by m.country_code
      ) a on a.country_code = c.country_code
  ), '[]'::jsonb);
end $$;

revoke all on function public.shop_analytics_count(text, uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.shop_analytics_purge(int) from public, anon, authenticated;
revoke all on function public.shop_analytics_report(date, date) from public, anon, service_role;
grant execute on function public.shop_analytics_count(text, uuid, uuid, text) to service_role;
grant execute on function public.shop_analytics_purge(int) to service_role;
grant execute on function public.shop_analytics_report(date, date) to authenticated;
