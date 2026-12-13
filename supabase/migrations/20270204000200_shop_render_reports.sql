-- Storefront analytics MVP, WP1 (storefront-analytics.md 17.3). Read side of shop_render_daily. Existing migrations are untouched. Nothing here is executed against a remote database.
--   * shop_analytics_window(from, to): internal helper, granted to nobody. Same window rule as shop_analytics_report: whole UTC days, from not older than
--     13 months, to not after tomorrow (UTC), from <= to, at most 396 days. Raises analytics_invalid.
--   * shop_traffic_report, shop_sources_report, shop_items_report: authenticated, has_action('shop.view') else forbidden. Aggregates only. Ratios, exit step,
--     ranking, "< 5" and minimum volume are computed in TypeScript.
--   * shop_items_report checkouts: cohort of shop_checkouts created in the window, lines joined to product_variants by variantId, one count per checkout
--     and product, paid = state 'paid' now (review is not paid), so paid is never above started. Unknown variants are ignored.

create function public.shop_analytics_window(p_from date, p_to date) returns void
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_today date := (now() at time zone 'utc')::date;
begin
  if p_from is null or p_to is null or p_from > p_to
     or p_from < (v_today - interval '13 months')::date or p_to > v_today + 1
     or p_to - p_from + 1 > 396 then
    raise exception 'analytics_invalid';
  end if;
end $$;

create function public.shop_traffic_report(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not public.has_action('shop.view') then
    raise exception 'forbidden';
  end if;
  perform public.shop_analytics_window(p_from, p_to);
  return jsonb_build_object(
    'rule_versions', coalesce((
      select jsonb_agg(v.rule_version order by v.rule_version)
        from (select distinct r.rule_version from public.shop_render_daily r where r.day between p_from and p_to) v
    ), '[]'::jsonb),
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object('day', g.day, 'country_code', g.country_code, 'kind', g.kind, 'actor', g.actor, 'total', g.total)
                       order by g.day, g.country_code, g.kind, g.actor)
        from (
          select r.day, r.country_code::text as country_code, r.kind, r.actor, sum(r.total)::bigint as total
            from public.shop_render_daily r
           where r.day between p_from and p_to
           group by r.day, r.country_code, r.kind, r.actor
        ) g
    ), '[]'::jsonb));
end $$;

create function public.shop_sources_report(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not public.has_action('shop.view') then
    raise exception 'forbidden';
  end if;
  perform public.shop_analytics_window(p_from, p_to);
  return jsonb_build_object(
    'rule_versions', coalesce((
      select jsonb_agg(v.rule_version order by v.rule_version)
        from (select distinct r.rule_version from public.shop_render_daily r
               where r.day between p_from and p_to and r.actor = 'likely_human' and r.source_class <> 'internal') v
    ), '[]'::jsonb),
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object('country_code', g.country_code, 'source_class', g.source_class, 'ref_host', g.ref_host,
                                          'utm_source', g.utm_source, 'utm_medium', g.utm_medium, 'total', g.total)
                       order by g.country_code, g.source_class, g.ref_host, g.utm_source, g.utm_medium)
        from (
          select r.country_code::text as country_code, r.source_class, r.ref_host, r.utm_source, r.utm_medium, sum(r.total)::bigint as total
            from public.shop_render_daily r
           where r.day between p_from and p_to and r.actor = 'likely_human' and r.source_class <> 'internal'
           group by r.country_code, r.source_class, r.ref_host, r.utm_source, r.utm_medium
        ) g
    ), '[]'::jsonb));
end $$;

create function public.shop_items_report(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_start timestamptz;
  v_end timestamptz;
begin
  if not public.has_action('shop.view') then
    raise exception 'forbidden';
  end if;
  perform public.shop_analytics_window(p_from, p_to);
  v_start := p_from::timestamp at time zone 'utc';
  v_end := (p_to + 1)::timestamp at time zone 'utc';
  return jsonb_build_object(
    'rule_versions', coalesce((
      select jsonb_agg(v.rule_version order by v.rule_version)
        from (select distinct r.rule_version from public.shop_render_daily r where r.day between p_from and p_to) v
    ), '[]'::jsonb),
    'counters_since', (select min(a.day) from public.shop_analytics_daily a where a.event = 'add_to_bag'),
    'products', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name) order by p.name, p.id)
        from public.products p
       where p.id in (select r.product_id from public.shop_render_daily r where r.day between p_from and p_to and r.product_id is not null)
          or p.id in (select a.product_id from public.shop_analytics_daily a
                       where a.day between p_from and p_to and a.event = 'add_to_bag' and a.product_id is not null)
          or p.id in (select pv.product_id
                        from public.shop_checkouts k
                        cross join lateral jsonb_array_elements(k.lines) l
                        join public.product_variants pv
                          on pv.id = (case when l ->> 'variantId' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                                           then (l ->> 'variantId')::uuid end)
                       where k.created_at >= v_start and k.created_at < v_end)
    ), '[]'::jsonb),
    'collections', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'slug', c.slug, 'name', c.name) order by c.name, c.id)
        from public.collections c
       where c.id in (select r.collection_id from public.shop_render_daily r where r.day between p_from and p_to and r.collection_id is not null)
    ), '[]'::jsonb),
    'renders', coalesce((
      select jsonb_agg(jsonb_build_object('product_id', g.product_id, 'collection_id', g.collection_id, 'actor', g.actor, 'total', g.total)
                       order by g.product_id nulls first, g.collection_id nulls first, g.actor)
        from (
          select r.product_id, r.collection_id, r.actor, sum(r.total)::bigint as total
            from public.shop_render_daily r
           where r.day between p_from and p_to and (r.product_id is not null or r.collection_id is not null)
           group by r.product_id, r.collection_id, r.actor
        ) g
    ), '[]'::jsonb),
    'add_to_bag', coalesce((
      select jsonb_agg(jsonb_build_object('product_id', g.product_id, 'total', g.total) order by g.product_id)
        from (
          select a.product_id, sum(a.total)::bigint as total
            from public.shop_analytics_daily a
           where a.day between p_from and p_to and a.event = 'add_to_bag' and a.product_id is not null
           group by a.product_id
        ) g
    ), '[]'::jsonb),
    'checkouts', coalesce((
      select jsonb_agg(jsonb_build_object('product_id', g.product_id, 'started', g.started, 'paid', g.paid) order by g.product_id)
        from (
          select x.product_id, count(*)::bigint as started, (count(*) filter (where x.state = 'paid'))::bigint as paid
            from (
              select distinct pv.product_id, k.id, k.state
                from public.shop_checkouts k
                cross join lateral jsonb_array_elements(k.lines) l
                join public.product_variants pv
                  on pv.id = (case when l ->> 'variantId' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                                   then (l ->> 'variantId')::uuid end)
               where k.created_at >= v_start and k.created_at < v_end
            ) x
           group by x.product_id
        ) g
    ), '[]'::jsonb));
end $$;

revoke all on function public.shop_analytics_window(date, date) from public, anon, authenticated, service_role;
revoke all on function public.shop_traffic_report(date, date) from public, anon, service_role;
revoke all on function public.shop_sources_report(date, date) from public, anon, service_role;
revoke all on function public.shop_items_report(date, date) from public, anon, service_role;
grant execute on function public.shop_traffic_report(date, date) to authenticated;
grant execute on function public.shop_sources_report(date, date) to authenticated;
grant execute on function public.shop_items_report(date, date) to authenticated;
