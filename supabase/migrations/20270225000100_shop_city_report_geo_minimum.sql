-- Storefront analytics, city report geo minimum. Forward migration: 20270205000500 is untouched.
--   * shop_city_report replaced (same signature and grants): every (city, column) cell with at least 1 visit is returned as is. The small-cell folding, the top-up and
--     the null totals are removed for this geographic report only; ~other keeps the overflow of the per-day city cap. The 7-day minimum window is kept.

create or replace function public.shop_city_report(p_from date, p_to date, p_country text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not public.has_action('shop.view') then
    raise exception 'forbidden';
  end if;
  perform public.shop_analytics_window(p_from, p_to);
  if p_to - p_from + 1 < 7 then
    raise exception 'analytics_invalid';
  end if;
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
      with raw as (
        select e.key as city,
               case when d.actor = 'likely_human' then 'person' else 'bots' end as col,
               sum(e.value::bigint)::bigint as total
          from public.shop_render_city_daily d
         cross join lateral jsonb_each_text(d.cities) e
         where d.day between p_from and p_to and d.country_code = p_country
         group by 1, 2
      )
      select jsonb_agg(jsonb_build_object('city', r.city, 'column', r.col, 'total', r.total) order by r.city, r.col)
        from raw r
       where r.total >= 1
    ), '[]'::jsonb));
end $$;

revoke all on function public.shop_city_report(date, date, text) from public, anon, service_role;
grant execute on function public.shop_city_report(date, date, text) to authenticated;
