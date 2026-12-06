-- Storefront analytics, visitor city (storefront-analytics.md 21.4). Read side. Existing migrations are untouched. Nothing here is executed against a remote database.
--   * shop_city_report(from, to, country): authenticated, has_action('shop.view') else forbidden. Raw counts per (city, actor) for one country; masking,
--     folding and ranking are computed in TypeScript. Sentinels are returned as stored.

create function public.shop_city_report(p_from date, p_to date, p_country text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not public.has_action('shop.view') then
    raise exception 'forbidden';
  end if;
  perform public.shop_analytics_window(p_from, p_to);
  if p_country is null or p_country !~ '^[A-Z]{2}$' or p_country in ('XX', 'ZZ') then
    raise exception 'analytics_invalid';
  end if;
  return jsonb_build_object(
    'enabled', coalesce((select s.analytics_city_enabled from public.shop_settings s limit 1), false),
    'cities_since', (select min(c.day) from public.shop_render_city_daily c),
    'rule_versions', coalesce((
      select jsonb_agg(v.rule_version order by v.rule_version)
        from (
          select distinct c.rule_version from public.shop_render_city_daily c
           where c.day between p_from and p_to and c.country_code = p_country
        ) v
    ), '[]'::jsonb),
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object('city', g.city, 'actor', g.actor, 'total', g.total) order by g.city, g.actor)
        from (
          select e.key as city, d.actor, sum(e.value::bigint)::bigint as total
            from public.shop_render_city_daily d
           cross join lateral jsonb_each_text(d.cities) e
           where d.day between p_from and p_to and d.country_code = p_country
           group by e.key, d.actor
        ) g
    ), '[]'::jsonb));
end $$;

revoke all on function public.shop_city_report(date, date, text) from public, anon, service_role;
grant execute on function public.shop_city_report(date, date, text) to authenticated;
