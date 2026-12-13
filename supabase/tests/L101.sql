-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L101.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY, superuser)
-- Needs migrations up to 20270213000300. Covers shop_client_analytics_enabled (follows the switch, grants), shop_client_event_count (kill switch no-op, strict validation, unknown ids, one upsert, 100 increments),
-- the table (check constraints, column privacy list, RLS, no grants), the grant matrix, shop_client_events_report (shop.view, window, shape),
-- and shop_analytics_purge over the six tables (13 months, shared batch limit, client table last).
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

create function pg_temp.owner() returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '', true);
  reset role;
end $$;

create function pg_temp.as_user(p_user uuid) returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_user::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
end $$;

do $$
declare
  viewer uuid := gen_random_uuid();
  stranger uuid := gen_random_uuid();
  viewer_role uuid;
  today date := (now() at time zone 'utc')::date;
  cutoff date := (today - interval '13 months')::date;
  prod uuid;
  coll uuid;
  r jsonb;
  n int;
  sig text;
  cols text[];
begin
  select id into prod from public.products limit 1;
  select id into coll from public.collections limit 1;
  if prod is null then
    insert into public.products (name, slug) values ('L101', 'l101-product') returning id into prod;
  end if;
  if coll is null then
    insert into public.collections (name, slug) values ('L101', 'l101-collection') returning id into coll;
  end if;
  insert into auth.users (id, email) values (viewer, 'l101-viewer@example.test'), (stranger, 'l101-stranger@example.test');
  insert into public.roles (key, name) values ('l101_shop_view', 'l101_shop_view') returning id into viewer_role;
  insert into public.role_actions (role_id, action_key) values (viewer_role, 'shop.view');
  update public.profiles set status = 'approved', role_id = viewer_role where id = viewer;

  perform pg_temp.ok((select column_default from information_schema.columns where table_name = 'shop_settings' and column_name = 'analytics_client_enabled') = 'false',
                     'kill switch default false');
  update public.shop_settings set analytics_client_enabled = false;
  perform pg_temp.ok(public.shop_client_analytics_enabled() is false, 'flag function is false when the switch is off');

  delete from public.shop_client_event_daily;
  perform public.shop_client_event_count('product_view', '', prod, 'PT', 'pt', 1::smallint);
  perform public.shop_client_event_count('not_an_event', '', prod, 'PT', 'pt', 1::smallint);
  perform pg_temp.ok((select count(*) from public.shop_client_event_daily) = 0, 'switch off: no write and no validation error');

  update public.shop_settings set analytics_client_enabled = true;
  perform pg_temp.ok(public.shop_client_analytics_enabled() is true, 'flag function is true when the switch is on');
  set local role anon;
  perform pg_temp.ok(public.shop_client_analytics_enabled() is true, 'anon reads the flag');
  perform pg_temp.owner();
  set local role authenticated;
  perform pg_temp.ok(public.shop_client_analytics_enabled() is true, 'authenticated reads the flag');
  perform pg_temp.owner();

  perform public.shop_client_event_count('product_view', '', prod, 'pt', 'PT', 1::smallint);
  perform public.shop_client_event_count('product_view', null, prod, 'PT', 'PT', 1::smallint);
  perform pg_temp.ok((select count(*) = 1 and max(total) = 2 and max(country_code) = 'PT' and max(language) = 'und' from public.shop_client_event_daily),
                     'upsert merges, country is upper-cased, a bad language becomes und');
  perform public.shop_client_event_count('product_view', '', prod, 'zzz', 'pt', 1::smallint);
  perform pg_temp.ok((select count(*) from public.shop_client_event_daily where country_code = 'XX' and language = 'pt') = 1, 'bad country becomes XX');
  perform public.shop_client_event_count('collection_view', '', coll, 'PT', 'pt', 1::smallint);
  perform public.shop_client_event_count('add_to_bag_click', 'card', prod, 'PT', 'pt', 1::smallint);
  perform public.shop_client_event_count('add_to_bag_click', 'product_page', prod, 'PT', 'pt', 1::smallint);
  perform public.shop_client_event_count('bag_view', '', null, 'PT', 'pt', 1::smallint);
  perform pg_temp.ok((select count(*) from public.shop_client_event_daily) = 6, 'each event and origin has its own row');
  perform pg_temp.ok((select product_id is null and collection_id = coll from public.shop_client_event_daily where event = 'collection_view'), 'collection_view stores the collection');
  perform pg_temp.ok((select product_id is null and collection_id is null and origin = '' from public.shop_client_event_daily where event = 'bag_view'), 'bag_view stores no id');

  perform public.shop_client_event_count('product_view', '', gen_random_uuid(), 'PT', 'pt', 1::smallint);
  perform public.shop_client_event_count('collection_view', '', gen_random_uuid(), 'PT', 'pt', 1::smallint);
  perform pg_temp.ok((select count(*) from public.shop_client_event_daily) = 6, 'unknown ids write nothing');

  perform pg_temp.expect(format('select public.shop_client_event_count(%L, %L, %L, %L, %L, 1::smallint)', 'nope', '', prod, 'PT', 'pt'), 'analytics_invalid');
  perform pg_temp.expect(format('select public.shop_client_event_count(%L, %L, %L, %L, %L, 1::smallint)', null::text, '', prod, 'PT', 'pt'), 'analytics_invalid');
  perform pg_temp.expect(format('select public.shop_client_event_count(%L, %L, %L, %L, %L, 1::smallint)', 'add_to_bag_click', '', prod, 'PT', 'pt'), 'analytics_invalid');
  perform pg_temp.expect(format('select public.shop_client_event_count(%L, %L, %L, %L, %L, 1::smallint)', 'add_to_bag_click', 'sidebar', prod, 'PT', 'pt'), 'analytics_invalid');
  perform pg_temp.expect(format('select public.shop_client_event_count(%L, %L, %L, %L, %L, 1::smallint)', 'product_view', 'card', prod, 'PT', 'pt'), 'analytics_invalid');
  perform pg_temp.expect(format('select public.shop_client_event_count(%L, %L, %L, %L, %L, 1::smallint)', 'product_view', '', null::uuid, 'PT', 'pt'), 'analytics_invalid');
  perform pg_temp.expect(format('select public.shop_client_event_count(%L, %L, %L, %L, %L, 1::smallint)', 'bag_view', '', prod, 'PT', 'pt'), 'analytics_invalid');
  perform pg_temp.expect(format('select public.shop_client_event_count(%L, %L, %L, %L, %L, 0::smallint)', 'bag_view', '', null::uuid, 'PT', 'pt'), 'analytics_invalid');
  perform pg_temp.expect(format('select public.shop_client_event_count(%L, %L, %L, %L, %L, %L)', 'bag_view', '', null::uuid, 'PT', 'pt', null::smallint), 'analytics_invalid');
  perform pg_temp.ok((select count(*) from public.shop_client_event_daily) = 6, 'invalid calls write nothing');

  perform pg_temp.expect(format('insert into public.shop_client_event_daily (day, event, origin, country_code, rule_version) values (%L, %L, %L, %L, 1)', today, 'bag_view', 'card', 'PT'), 'new row for relation');
  perform pg_temp.expect(format('insert into public.shop_client_event_daily (day, event, origin, product_id, country_code, rule_version) values (%L, %L, %L, %L, %L, 1)', today, 'collection_view', '', prod, 'PT'), 'new row for relation');
  perform pg_temp.expect(format('insert into public.shop_client_event_daily (day, event, origin, country_code, rule_version) values (%L, %L, %L, %L, 1)', today, 'scroll', '', 'PT'), 'new row for relation');
  perform pg_temp.expect(format('insert into public.shop_client_event_daily (day, event, origin, country_code, rule_version) values (%L, %L, %L, %L, 1)', today, 'bag_view', '', 'pt'), 'new row for relation');
  perform pg_temp.expect(format('insert into public.shop_client_event_daily (day, event, origin, language, country_code, rule_version) values (%L, %L, %L, %L, %L, 1)', today, 'bag_view', '', 'portuguese', 'PT'), 'new row for relation');
  perform pg_temp.expect(format('insert into public.shop_client_event_daily (day, event, origin, country_code, rule_version, total) values (%L, %L, %L, %L, 1, -1)', today, 'bag_view', '', 'PT'), 'new row for relation');

  perform pg_temp.expect(format('insert into public.shop_client_event_daily (day, event, origin, product_id, collection_id, country_code, rule_version) values (%L, %L, %L, %L, %L, %L, 1)', today, 'product_view', '', prod, coll, 'PT'), 'new row for relation');
  perform pg_temp.expect(format('insert into public.shop_client_event_daily (day, event, origin, product_id, country_code, rule_version) values (%L, %L, %L, %L, %L, 1)', today, 'add_to_bag_click', 'card', null::uuid, 'PT'), 'new row for relation');
  perform pg_temp.expect(format('insert into public.shop_client_event_daily (day, event, origin, collection_id, country_code, rule_version) values (%L, %L, %L, %L, %L, 1)', today, 'collection_view', '', null::uuid, 'PT'), 'new row for relation');

  select array_agg(column_name::text order by ordinal_position) into cols
    from information_schema.columns where table_schema = 'public' and table_name = 'shop_client_event_daily';
  perform pg_temp.ok(cols = array['day', 'event', 'origin', 'product_id', 'collection_id', 'language', 'country_code', 'rule_version', 'total'], 'exact column list');
  perform pg_temp.ok(not exists (
    select 1 from unnest(cols) c where c ~ 'ip|agent|visitor|session|cookie|url|path|query|referrer|utm|order|customer|email|actor|city|token'), 'no identifying column');

  delete from public.shop_client_event_daily;
  for n in 1..100 loop
    perform public.shop_client_event_count('product_view', '', prod, 'PT', 'pt', 1::smallint);
  end loop;
  perform pg_temp.ok((select count(*) = 1 and max(total) = 100 from public.shop_client_event_daily), '100 increments on one key give 100');

  delete from public.shop_client_event_daily;
  insert into public.shop_client_event_daily (day, event, origin, product_id, collection_id, country_code, language, rule_version, total)
  values (today, 'product_view', '', prod, null, 'PT', 'pt', 1, 7), (today, 'product_view', '', prod, null, 'ES', 'es', 1, 3),
         (today - 1, 'add_to_bag_click', 'card', prod, null, 'PT', 'pt', 1, 2), (today - 1, 'add_to_bag_click', 'product_page', prod, null, 'PT', 'pt', 1, 1),
         (today, 'collection_view', '', null, coll, 'PT', 'pt', 2, 4), (today - 30, 'bag_view', '', null, null, 'PT', 'pt', 1, 9);

  perform pg_temp.as_user(stranger);
  perform pg_temp.expect(format('select public.shop_client_events_report(%L, %L)', today, today), 'forbidden');
  perform pg_temp.owner();
  set local role service_role;
  perform pg_temp.expect(format('select public.shop_client_events_report(%L, %L)', today, today), 'permission denied');
  perform pg_temp.owner();
  set local role anon;
  perform pg_temp.expect(format('select public.shop_client_events_report(%L, %L)', today, today), 'permission denied');
  perform pg_temp.owner();

  perform pg_temp.as_user(viewer);
  perform pg_temp.expect(format('select public.shop_client_events_report(%L, %L)', today + 2, today + 2), 'analytics_invalid');
  perform pg_temp.expect(format('select public.shop_client_events_report(%L, %L)', today, today - 1), 'analytics_invalid');
  perform pg_temp.expect(format('select public.shop_client_events_report(%L, %L)', null::date, today), 'analytics_invalid');
  r := public.shop_client_events_report(today - 6, today);
  perform pg_temp.ok(r ?& array['enabled', 'events_since', 'rule_versions', 'rows'] and (select count(*) from jsonb_object_keys(r)) = 4, 'exactly the four documented keys');
  perform pg_temp.ok((r ->> 'enabled')::boolean is true and (r ->> 'events_since')::date = today - 30, 'enabled and events_since');
  perform pg_temp.ok(r -> 'rule_versions' = '[1, 2]'::jsonb, 'rule versions of the window');
  perform pg_temp.ok(jsonb_array_length(r -> 'rows') = 4, 'rows are grouped over country and language, the old day is outside the window');
  perform pg_temp.ok((select (e ->> 'total')::bigint from jsonb_array_elements(r -> 'rows') e where e ->> 'event' = 'product_view') = 10, 'countries are summed');
  perform pg_temp.ok(not exists (select 1 from jsonb_array_elements(r -> 'rows') e where e ->> 'event' = 'bag_view'), 'window respected');
  perform pg_temp.ok((select count(*) from jsonb_array_elements(r -> 'rows') e where e ->> 'event' = 'add_to_bag_click') = 2, 'origins stay separate');
  perform pg_temp.owner();
  update public.shop_settings set analytics_client_enabled = false;
  perform pg_temp.as_user(viewer);
  perform pg_temp.ok((public.shop_client_events_report(today - 6, today) ->> 'enabled')::boolean is false, 'enabled mirrors the switch');
  perform pg_temp.owner();
  delete from public.shop_client_event_daily;
  perform pg_temp.as_user(viewer);
  r := public.shop_client_events_report(today - 6, today);
  perform pg_temp.ok(r -> 'events_since' = 'null'::jsonb and r -> 'rows' = '[]'::jsonb, 'empty table');
  perform pg_temp.owner();

  delete from public.shop_render_city_daily;
  delete from public.shop_render_daily;
  delete from public.shop_render_item_daily;
  delete from public.shop_bag_country_daily;
  delete from public.shop_analytics_daily;
  insert into public.shop_client_event_daily (day, event, origin, country_code, rule_version, total)
  values (cutoff - 2, 'bag_view', '', 'PT', 1, 1), (cutoff - 1, 'bag_view', '', 'ES', 1, 1), (cutoff, 'bag_view', '', 'PT', 1, 1), (today, 'bag_view', '', 'PT', 1, 1);
  insert into public.shop_render_city_daily (day, country_code, actor, rule_version, cities)
  values (cutoff - 1, 'PT', 'likely_human', 1, '{"Lisboa": 1}');
  n := public.shop_analytics_purge(2);
  perform pg_temp.ok(n = 2 and (select count(*) from public.shop_render_city_daily) = 0 and (select count(*) from public.shop_client_event_daily) = 3
                     and (select count(*) from public.shop_client_event_daily where day = cutoff - 2) = 0,
                     'older tables are drained before the client table, oldest day first');
  n := public.shop_analytics_purge(1);
  perform pg_temp.ok(n = 1 and (select count(*) from public.shop_client_event_daily where day = cutoff - 1) = 0, 'batch limit shared with the client table');
  n := public.shop_analytics_purge(5000);
  perform pg_temp.ok(n = 0 and (select count(*) from public.shop_client_event_daily where day < cutoff) = 0 and (select count(*) from public.shop_client_event_daily) = 2,
                     'no client row older than 13 months, cutoff day kept');
  perform pg_temp.ok(public.shop_analytics_purge(10) = 0, 'purge is idempotent');
  perform pg_temp.expect('select public.shop_analytics_purge(0)', 'analytics_purge_invalid');
  perform pg_temp.expect('select public.shop_analytics_purge(5001)', 'analytics_purge_invalid');

  perform pg_temp.ok(has_function_privilege('anon', 'public.shop_client_analytics_enabled()', 'execute')
                     and has_function_privilege('authenticated', 'public.shop_client_analytics_enabled()', 'execute')
                     and not has_function_privilege('public', 'public.shop_client_analytics_enabled()', 'execute'), 'flag function grants');
  update public.shop_settings set analytics_client_enabled = false;
  perform pg_temp.ok(public.shop_client_analytics_enabled() is false, 'flag function follows the switch back to off');

  foreach sig in array array['shop_client_event_count(text,text,uuid,text,text,smallint)', 'shop_analytics_purge(integer)'] loop
    perform pg_temp.ok(has_function_privilege('service_role', 'public.' || sig, 'execute'), sig || ' service_role');
    perform pg_temp.ok(not has_function_privilege('anon', 'public.' || sig, 'execute'), sig || ' not anon');
    perform pg_temp.ok(not has_function_privilege('authenticated', 'public.' || sig, 'execute'), sig || ' not authenticated');
    perform pg_temp.ok(not has_function_privilege('public', 'public.' || sig, 'execute'), sig || ' not public');
  end loop;
  perform pg_temp.ok(has_function_privilege('authenticated', 'public.shop_client_events_report(date,date)', 'execute')
                     and not has_function_privilege('anon', 'public.shop_client_events_report(date,date)', 'execute')
                     and not has_function_privilege('service_role', 'public.shop_client_events_report(date,date)', 'execute')
                     and not has_function_privilege('public', 'public.shop_client_events_report(date,date)', 'execute'), 'report grants');
  perform pg_temp.ok(not has_table_privilege('anon', 'public.shop_client_event_daily', 'select, insert, update, delete')
                     and not has_table_privilege('authenticated', 'public.shop_client_event_daily', 'select, insert, update, delete')
                     and not has_table_privilege('service_role', 'public.shop_client_event_daily', 'select, insert, update, delete'), 'direct table access denied');
  perform pg_temp.ok((select relrowsecurity from pg_class where oid = 'public.shop_client_event_daily'::regclass)
                     and not exists (select 1 from pg_policies where tablename = 'shop_client_event_daily'), 'RLS on, no policy');
end $$;

rollback;
