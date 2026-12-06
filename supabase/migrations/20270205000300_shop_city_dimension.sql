-- Storefront analytics, visitor city (storefront-analytics.md section 21). Existing migrations are untouched. Nothing here is executed against a remote database.
--   * shop_settings.analytics_city_enabled (default false): second kill switch. City counting also needs analytics_render_enabled.
--   * shop_render_city_daily (new): one row per (day, country, actor, rule_version) with a jsonb object {city: count}. RLS on, no policy, all grants revoked,
--     written only by shop_city_count. Never shares a row with an item (D2). No total column: the sum of the values is the total.
--   * shop_city_count(country, city, actor, rule_version): service_role only. Normalises the city in SQL, keeps at most 25 non-sentinel keys per row (cap),
--     further new cities go to ~other. Sentinels: ~unknown (missing or invalid) and ~other (cap overflow).
--   * shop_analytics_purge(limit) is replaced (same signature and grants): the city table is the fifth batch step.
--   Error codes: analytics_invalid, analytics_purge_invalid (already exist).

alter table public.shop_settings
  add column analytics_city_enabled boolean not null default false;

create table public.shop_render_city_daily (
  day           date not null,
  country_code  char(2) not null check (country_code ~ '^[A-Z]{2}$' and country_code not in ('XX', 'ZZ')),
  actor         text not null check (actor in ('likely_human', 'search_bot', 'ai_crawler', 'ai_user_fetch', 'automated_unknown')),
  rule_version  smallint not null check (rule_version >= 1),
  cities        jsonb not null default '{}'::jsonb check (jsonb_typeof(cities) = 'object'),
  primary key (day, country_code, actor, rule_version)
);
create index shop_render_city_daily_day_idx on public.shop_render_city_daily (day);
alter table public.shop_render_city_daily enable row level security;
revoke all on table public.shop_render_city_daily from public, anon, authenticated, service_role;

create function public.shop_city_count(p_country text, p_city text, p_actor text, p_rule_version smallint) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_city text;
  v_day date := (now() at time zone 'utc')::date;
begin
  if not coalesce((select s.analytics_render_enabled and s.analytics_city_enabled from public.shop_settings s limit 1), false) then
    return;
  end if;
  if p_actor is null or p_actor not in ('likely_human', 'search_bot', 'ai_crawler', 'ai_user_fetch', 'automated_unknown')
     or p_rule_version is null or p_rule_version < 1 then
    raise exception 'analytics_invalid';
  end if;
  if p_country is null or p_country !~ '^[A-Z]{2}$' or p_country in ('XX', 'ZZ') then
    return;
  end if;
  v_city := normalize(btrim(regexp_replace(coalesce(p_city, ''), '\s+', ' ', 'g')), NFC);
  if char_length(v_city) not between 1 and 60 or v_city ~ '[[:cntrl:]0-9/\\<>@?:#~]' then
    v_city := '~unknown';
  end if;
  insert into public.shop_render_city_daily as d (day, country_code, actor, rule_version, cities)
  values (v_day, p_country, p_actor, p_rule_version, jsonb_build_object(v_city, 1))
  on conflict (day, country_code, actor, rule_version) do update set cities =
    case
      when d.cities ? v_city
        or v_city like '~%'
        or (select count(*) from jsonb_object_keys(d.cities) k where k not like '~%') < 25
      then d.cities || jsonb_build_object(v_city, coalesce((d.cities ->> v_city)::bigint, 0) + 1)
      else d.cities || jsonb_build_object('~other', coalesce((d.cities ->> '~other')::bigint, 0) + 1)
    end;
end $$;

create or replace function public.shop_analytics_purge(p_limit int) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  n int;
  m int;
  v_cutoff date := ((now() at time zone 'utc')::date - interval '13 months')::date;
begin
  if p_limit is null or p_limit not between 1 and 5000 then
    raise exception 'analytics_purge_invalid';
  end if;
  delete from public.shop_analytics_daily
   where ctid in (
     select d.ctid from public.shop_analytics_daily d
      where d.day < v_cutoff
      order by d.day limit p_limit
   );
  get diagnostics n = row_count;
  if n < p_limit then
    delete from public.shop_render_daily
     where ctid in (
       select r.ctid from public.shop_render_daily r
        where r.day < v_cutoff
        order by r.day limit (p_limit - n)
     );
    get diagnostics m = row_count;
    n := n + m;
  end if;
  if n < p_limit then
    delete from public.shop_render_item_daily
     where ctid in (
       select r.ctid from public.shop_render_item_daily r
        where r.day < v_cutoff
        order by r.day limit (p_limit - n)
     );
    get diagnostics m = row_count;
    n := n + m;
  end if;
  if n < p_limit then
    delete from public.shop_bag_country_daily
     where ctid in (
       select r.ctid from public.shop_bag_country_daily r
        where r.day < v_cutoff
        order by r.day limit (p_limit - n)
     );
    get diagnostics m = row_count;
    n := n + m;
  end if;
  if n < p_limit then
    delete from public.shop_render_city_daily
     where ctid in (
       select r.ctid from public.shop_render_city_daily r
        where r.day < v_cutoff
        order by r.day limit (p_limit - n)
     );
    get diagnostics m = row_count;
    n := n + m;
  end if;
  return n;
end $$;

revoke all on function public.shop_city_count(text, text, text, smallint) from public, anon, authenticated;
grant execute on function public.shop_city_count(text, text, text, smallint) to service_role;
revoke all on function public.shop_analytics_purge(int) from public, anon, authenticated;
grant execute on function public.shop_analytics_purge(int) to service_role;
