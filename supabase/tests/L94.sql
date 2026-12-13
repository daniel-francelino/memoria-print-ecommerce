-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L94.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY, superuser)
-- Needs migrations up to 20270205000500. Covers shop_analytics_purge over the five tables (13 months, batch limit shared, city table last, unchanged
-- error code), 100 sequential increments on one city key and the grant matrix of the replaced purge. Real parallelism (100 parallel calls on one key,
-- 30 parallel new cities never above 25 keys) is covered by supabase/tests/pgbench/city-concurrency.sh (local stack only).
begin;

create function pg_temp.expect(p_sql text, p_error text) returns void
language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlerrm like p_error || '%' then
      return;
    end if;
    raise;
  end;
  raise exception 'expected error %, got none: %', p_error, p_sql;
end $$;

create function pg_temp.ok(p_ok boolean, p_what text) returns void
language plpgsql as $$
begin
  if p_ok is not true then
    raise exception 'assertion failed: %', p_what;
  end if;
end $$;

do $$
declare
  today date := (now() at time zone 'utc')::date;
  cutoff date := (today - interval '13 months')::date;
  n int;
  sig text;
begin
  delete from public.shop_render_city_daily;
  delete from public.shop_render_daily;
  delete from public.shop_render_item_daily;
  delete from public.shop_bag_country_daily;
  delete from public.shop_analytics_daily;

  insert into public.shop_render_city_daily (day, country_code, actor, rule_version, cities)
  values (cutoff - 2, 'PT', 'likely_human', 1, '{"Lisboa": 1}'), (cutoff - 1, 'PT', 'likely_human', 1, '{"Lisboa": 1}'),
         (cutoff, 'PT', 'likely_human', 1, '{"Lisboa": 1}'), (today, 'PT', 'likely_human', 1, '{"Lisboa": 1}'),
         (cutoff - 1, 'BR', 'search_bot', 1, '{"Sao Paulo": 1}');
  insert into public.shop_render_daily (day, kind, country_code, actor, source_class, rule_version, total)
  values (cutoff - 1, 'home', 'PT', 'likely_human', 'direct', 1, 1);
  insert into public.shop_bag_country_daily (day, country_code, total) values (cutoff - 1, 'PT', 1);

  n := public.shop_analytics_purge(2);
  perform pg_temp.ok(n = 2, 'batch limit enforced across five tables');
  perform pg_temp.ok((select count(*) from public.shop_render_daily) = 0 and (select count(*) from public.shop_bag_country_daily) = 0
                     and (select count(*) from public.shop_render_city_daily) = 5, 'older tables are drained before the city table');

  n := public.shop_analytics_purge(2);
  perform pg_temp.ok(n = 2 and (select count(*) from public.shop_render_city_daily) = 3, 'city table takes the budget and removes the oldest day first');
  perform pg_temp.ok((select count(*) from public.shop_render_city_daily where day = cutoff - 2) = 0, 'oldest city row removed first');

  n := public.shop_analytics_purge(5000);
  perform pg_temp.ok(n = 1, 'last old city row removed');
  perform pg_temp.ok((select count(*) from public.shop_render_city_daily where day < cutoff) = 0, 'no city row older than 13 months');
  perform pg_temp.ok((select count(*) from public.shop_render_city_daily where day >= cutoff) = 2, 'cutoff day and newer kept');
  perform pg_temp.ok(public.shop_analytics_purge(10) = 0, 'purge is idempotent');
  perform pg_temp.expect('select public.shop_analytics_purge(0)', 'analytics_purge_invalid');
  perform pg_temp.expect('select public.shop_analytics_purge(5001)', 'analytics_purge_invalid');
  perform pg_temp.expect('select public.shop_analytics_purge(null)', 'analytics_purge_invalid');

  delete from public.shop_render_city_daily;
  update public.shop_settings set analytics_render_enabled = true, analytics_city_enabled = true;
  for n in 1..100 loop
    perform public.shop_city_count('PT', 'Lisboa', 'likely_human', 1::smallint);
  end loop;
  perform pg_temp.ok((select count(*) = 1 and bool_and((cities ->> 'Lisboa')::int = 100) from public.shop_render_city_daily), '100 increments on one city key give 100');
  delete from public.shop_render_city_daily;
  for n in 1..60 loop
    perform public.shop_city_count('PT', 'Town' || chr(65 + n % 26) || chr(65 + n / 26), 'likely_human', 1::smallint);
  end loop;
  perform pg_temp.ok((select count(*) from jsonb_object_keys((select cities from public.shop_render_city_daily)) k where k not like '~%') = 25
                     and (select (cities ->> '~other')::int from public.shop_render_city_daily) = 35, '60 distinct cities: 25 keys and 35 in ~other');

  foreach sig in array array['shop_analytics_purge(integer)', 'shop_city_count(text,text,text,smallint)'] loop
    perform pg_temp.ok(has_function_privilege('service_role', 'public.' || sig, 'execute'), sig || ' service_role');
    perform pg_temp.ok(not has_function_privilege('anon', 'public.' || sig, 'execute'), sig || ' not anon');
    perform pg_temp.ok(not has_function_privilege('authenticated', 'public.' || sig, 'execute'), sig || ' not authenticated');
    perform pg_temp.ok(not has_function_privilege('public', 'public.' || sig, 'execute'), sig || ' not public');
  end loop;
end $$;

rollback;
