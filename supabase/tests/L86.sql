-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L86.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY, superuser)
-- Needs migrations up to 20270204000200. Covers shop_analytics_purge (both tables, 13 months, shared batch limit), 100 increments on one key (sequential here:
-- real parallelism needs several sessions, e.g. pgbench -f with the same shop_render_count call, then compare total) and the grant matrix.
-- NOT executed yet: written against the SQL only.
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
  fn text;
begin
  delete from public.shop_render_daily;
  delete from public.shop_analytics_daily;

  insert into public.shop_analytics_daily (day, event, country_code, language, total)
  values (cutoff - 1, 'add_to_bag', 'PT', 'pt', 1), (cutoff, 'add_to_bag', 'PT', 'pt', 1), (today, 'add_to_bag', 'PT', 'pt', 1);
  insert into public.shop_render_daily (day, kind, country_code, actor, source_class, rule_version, total)
  values (cutoff - 3, 'home', 'PT', 'likely_human', 'direct', 1, 1),
         (cutoff - 2, 'home', 'PT', 'likely_human', 'direct', 1, 1),
         (cutoff - 1, 'home', 'PT', 'likely_human', 'direct', 1, 1),
         (cutoff, 'home', 'PT', 'likely_human', 'direct', 1, 1),
         (today, 'home', 'PT', 'likely_human', 'direct', 1, 1);

  perform pg_temp.expect('select public.shop_analytics_purge(0)', 'analytics_purge_invalid');
  perform pg_temp.expect('select public.shop_analytics_purge(5001)', 'analytics_purge_invalid');
  perform pg_temp.expect('select public.shop_analytics_purge(null)', 'analytics_purge_invalid');

  n := public.shop_analytics_purge(2);
  perform pg_temp.ok(n = 2, 'batch limit enforced across both tables');
  perform pg_temp.ok((select count(*) from public.shop_analytics_daily) = 2, 'old counter row removed first');
  perform pg_temp.ok((select count(*) from public.shop_render_daily) = 4, 'render rows take the remaining budget');

  n := public.shop_analytics_purge(10);
  perform pg_temp.ok(n = 2, 'remaining old render rows removed');
  perform pg_temp.ok((select count(*) from public.shop_render_daily where day < cutoff) = 0, 'no render row older than 13 months');
  perform pg_temp.ok((select count(*) from public.shop_render_daily where day >= cutoff) = 2, 'cutoff day and newer kept (render)');
  perform pg_temp.ok((select count(*) from public.shop_analytics_daily where day >= cutoff) = 2, 'cutoff day and newer kept (counters)');
  perform pg_temp.ok(public.shop_analytics_purge(10) = 0, 'purge is idempotent');

  delete from public.shop_render_daily;
  update public.shop_settings set analytics_render_enabled = true;
  for n in 1..100 loop
    perform public.shop_render_count('home', 'PT', 'pt', null, null, 'likely_human', 'direct', '', '', '', 1::smallint);
  end loop;
  perform pg_temp.ok((select count(*) = 1 and max(total) = 100 from public.shop_render_daily), '100 increments on one key give total 100');

  foreach sig in array array[
    'shop_render_count(text,text,text,uuid,text,text,text,text,text,text,smallint)',
    'shop_analytics_purge(integer)'
  ] loop
    perform pg_temp.ok(has_function_privilege('service_role', 'public.' || sig, 'execute'), sig || ' service_role');
    perform pg_temp.ok(not has_function_privilege('anon', 'public.' || sig, 'execute'), sig || ' not anon');
    perform pg_temp.ok(not has_function_privilege('authenticated', 'public.' || sig, 'execute'), sig || ' not authenticated');
  end loop;
  foreach sig in array array[
    'shop_traffic_report(date,date)', 'shop_sources_report(date,date)', 'shop_items_report(date,date)'
  ] loop
    perform pg_temp.ok(has_function_privilege('authenticated', 'public.' || sig, 'execute'), sig || ' authenticated');
    perform pg_temp.ok(not has_function_privilege('anon', 'public.' || sig, 'execute'), sig || ' not anon');
    perform pg_temp.ok(not has_function_privilege('service_role', 'public.' || sig, 'execute'), sig || ' not service_role');
  end loop;
  fn := 'public.shop_analytics_window(date,date)';
  perform pg_temp.ok(not has_function_privilege('anon', fn, 'execute') and not has_function_privilege('authenticated', fn, 'execute')
                     and not has_function_privilege('service_role', fn, 'execute'), 'window helper granted to nobody');
  perform pg_temp.ok(not has_table_privilege('anon', 'public.shop_render_daily', 'select, insert, update, delete')
                     and not has_table_privilege('authenticated', 'public.shop_render_daily', 'select, insert, update, delete')
                     and not has_table_privilege('service_role', 'public.shop_render_daily', 'select, insert, update, delete'),
                     'direct table access denied for every API role');
end $$;

rollback;
