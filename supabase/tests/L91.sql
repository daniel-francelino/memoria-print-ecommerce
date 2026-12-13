-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L91.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY, superuser)
-- Needs migrations up to 20270205000200 and a product. Covers shop_analytics_purge over the four tables (13 months, shared batch limit, order), 100 increments
-- on one country key, one item key and one bag key (sequential here: real parallelism needs several sessions, e.g. pgbench -f with the same call, then compare
-- the total) and the grant matrix of the new writer, the replaced writer and the purge.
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
  pa uuid := (select id from public.products order by id limit 1);
  n int;
  sig text;
begin
  if pa is null then
    raise exception 'needs a product';
  end if;
  delete from public.shop_render_daily;
  delete from public.shop_render_item_daily;
  delete from public.shop_bag_country_daily;
  delete from public.shop_analytics_daily;

  insert into public.shop_analytics_daily (day, event, country_code, language, total)
  values (cutoff - 1, 'add_to_bag', 'PT', 'pt', 1), (today, 'add_to_bag', 'PT', 'pt', 1);
  insert into public.shop_render_daily (day, kind, country_code, actor, source_class, rule_version, total)
  values (cutoff - 2, 'home', 'PT', 'likely_human', 'direct', 1, 1), (cutoff, 'home', 'PT', 'likely_human', 'direct', 1, 1);
  insert into public.shop_render_item_daily (day, kind, product_id, actor, rule_version, total)
  values (cutoff - 2, 'product', pa, 'likely_human', 1, 1), (cutoff - 1, 'product', pa, 'likely_human', 1, 1), (cutoff, 'product', pa, 'likely_human', 1, 1);
  insert into public.shop_bag_country_daily (day, country_code, total)
  values (cutoff - 3, 'PT', 1), (cutoff - 1, 'T1', 1), (cutoff, 'PT', 1), (today, 'PT', 1);

  n := public.shop_analytics_purge(3);
  perform pg_temp.ok(n = 3, 'batch limit enforced across the four tables');
  perform pg_temp.ok((select count(*) from public.shop_analytics_daily) = 1, 'old counter row removed first');
  perform pg_temp.ok((select count(*) from public.shop_render_daily) = 1, 'country rows take the next budget');
  perform pg_temp.ok((select count(*) from public.shop_render_item_daily) = 2 and (select count(*) from public.shop_bag_country_daily) = 4,
                     'item rows take the leftover budget, bag rows wait');

  n := public.shop_analytics_purge(3);
  perform pg_temp.ok(n = 3, 'second batch removes the last old item row and the old bag rows');
  perform pg_temp.ok((select count(*) from public.shop_render_item_daily where day < cutoff) = 0, 'no item row older than 13 months');
  perform pg_temp.ok((select count(*) from public.shop_bag_country_daily where day < cutoff) = 0, 'no bag row older than 13 months');
  perform pg_temp.ok((select count(*) from public.shop_bag_country_daily where day >= cutoff) = 2
                     and (select count(*) from public.shop_render_item_daily where day >= cutoff) = 1
                     and (select count(*) from public.shop_render_daily where day >= cutoff) = 1
                     and (select count(*) from public.shop_analytics_daily where day >= cutoff) = 1, 'cutoff day and newer kept in every table');
  perform pg_temp.ok(public.shop_analytics_purge(10) = 0, 'purge is idempotent');
  perform pg_temp.expect('select public.shop_analytics_purge(0)', 'analytics_purge_invalid');
  perform pg_temp.expect('select public.shop_analytics_purge(5001)', 'analytics_purge_invalid');
  perform pg_temp.expect('select public.shop_analytics_purge(null)', 'analytics_purge_invalid');

  delete from public.shop_render_daily;
  delete from public.shop_render_item_daily;
  delete from public.shop_bag_country_daily;
  update public.shop_settings set analytics_render_enabled = true;
  for n in 1..100 loop
    perform public.shop_render_count('product', 'PT', 'pt', pa, null, 'likely_human', 'direct', '', '', '', 1::smallint);
    perform public.shop_bag_country_count('PT');
  end loop;
  perform pg_temp.ok((select count(*) = 1 and max(total) = 100 from public.shop_render_daily), '100 increments on one country key give total 100');
  perform pg_temp.ok((select count(*) = 1 and max(total) = 100 from public.shop_render_item_daily), '100 increments on one item key give total 100');
  perform pg_temp.ok((select count(*) = 1 and max(total) = 100 from public.shop_bag_country_daily), '100 increments on one bag key give total 100');

  foreach sig in array array[
    'shop_render_count(text,text,text,uuid,text,text,text,text,text,text,smallint)',
    'shop_bag_country_count(text)',
    'shop_analytics_purge(integer)'
  ] loop
    perform pg_temp.ok(has_function_privilege('service_role', 'public.' || sig, 'execute'), sig || ' service_role');
    perform pg_temp.ok(not has_function_privilege('anon', 'public.' || sig, 'execute'), sig || ' not anon');
    perform pg_temp.ok(not has_function_privilege('authenticated', 'public.' || sig, 'execute'), sig || ' not authenticated');
  end loop;
  perform pg_temp.ok(not has_function_privilege('public', 'public.shop_bag_country_count(text)', 'execute'), 'bag writer not public');
  foreach sig in array array['shop_render_daily', 'shop_render_item_daily', 'shop_bag_country_daily'] loop
    perform pg_temp.ok(not has_table_privilege('anon', 'public.' || sig, 'select, insert, update, delete')
                       and not has_table_privilege('authenticated', 'public.' || sig, 'select, insert, update, delete')
                       and not has_table_privilege('service_role', 'public.' || sig, 'select, insert, update, delete'), sig || ' direct table access denied');
    perform pg_temp.ok((select relrowsecurity from pg_class where oid = ('public.' || sig)::regclass), sig || ' RLS on');
    perform pg_temp.ok(not exists (select 1 from pg_policies where tablename = sig), sig || ' no policy');
  end loop;
end $$;

rollback;
