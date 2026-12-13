-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L93.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY, superuser)
-- Needs migrations up to 20270205000500. Covers shop_city_report: permission (shop.view), grant matrix, window rules (minimum 7 days), country validation,
-- the enabled flag, cities_since, rule versions and the server-side masking per (city, column): cells below 5 are never returned, they fold into ~other,
-- a small remainder is topped up with the smallest visible city, and a withheld cell next to a visible one has a null total.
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
  r jsonb;
  sig text;
begin
  insert into auth.users (id, email) values (viewer, 'l93-viewer@example.test'), (stranger, 'l93-stranger@example.test');
  insert into public.roles (key, name) values ('l93_shop_view', 'l93_shop_view') returning id into viewer_role;
  insert into public.role_actions (role_id, action_key) values (viewer_role, 'shop.view');
  update public.profiles set status = 'approved', role_id = viewer_role where id = viewer;

  delete from public.shop_render_city_daily;
  update public.shop_settings set analytics_render_enabled = true, analytics_city_enabled = true;
  insert into public.shop_render_city_daily (day, country_code, actor, rule_version, cities)
  values (today, 'PT', 'likely_human', 1, '{"Lisboa": 40, "Porto": 12, "Braga": 4, "Faro": 2, "~unknown": 6, "~other": 1}'),
         (today - 1, 'PT', 'likely_human', 1, '{"Lisboa": 10, "Faro": 1}'),
         (today - 3, 'PT', 'likely_human', 2, '{"Faro": 1}'),
         (today, 'PT', 'search_bot', 1, '{"Lisboa": 8, "Porto": 3, "Braga": 2}'),
         (today - 1, 'PT', 'ai_user_fetch', 1, '{"Lisboa": 1}'),
         (today - 20, 'PT', 'likely_human', 1, '{"Lisboa": 100}'),
         (today, 'ES', 'likely_human', 1, '{"A": 20, "B": 7, "C": 3}'),
         (today, 'ES', 'search_bot', 1, '{"B": 6}'),
         (today, 'FR', 'likely_human', 1, '{"X": 3}'),
         (today, 'DE', 'likely_human', 1, '{"Berlin": 5, "Bonn": 4}'),
         (today, 'BR', 'likely_human', 1, '{"Sao Paulo": 50}');

  perform pg_temp.as_user(stranger);
  perform pg_temp.expect(format('select public.shop_city_report(%L, %L, %L)', today, today, 'PT'), 'forbidden');
  perform pg_temp.owner();
  set local role service_role;
  perform pg_temp.expect(format('select public.shop_city_report(%L, %L, %L)', today, today, 'PT'), 'permission denied');
  perform pg_temp.owner();
  set local role anon;
  perform pg_temp.expect(format('select public.shop_city_report(%L, %L, %L)', today, today, 'PT'), 'permission denied');
  perform pg_temp.owner();

  perform pg_temp.as_user(viewer);
  perform pg_temp.expect(format('select public.shop_city_report(%L, %L, %L)', today + 2, today + 2, 'PT'), 'analytics_invalid');
  perform pg_temp.expect(format('select public.shop_city_report(%L, %L, %L)', today, today - 1, 'PT'), 'analytics_invalid');
  perform pg_temp.expect(format('select public.shop_city_report(%L, %L, %L)', null::date, today, 'PT'), 'analytics_invalid');
  perform pg_temp.expect(format('select public.shop_city_report(%L, %L, %L)', today, today, 'PT'), 'analytics_invalid');
  perform pg_temp.expect(format('select public.shop_city_report(%L, %L, %L)', today - 5, today, 'PT'), 'analytics_invalid');
  perform pg_temp.ok(public.shop_city_report(today - 6, today, 'PT') is not null, 'a 7-day window is accepted');
  foreach sig in array array['XX', 'ZZ', 'T1', 'pt', 'PRT', ''] loop
    perform pg_temp.expect(format('select public.shop_city_report(%L, %L, %L)', today - 6, today, sig), 'analytics_invalid');
  end loop;
  perform pg_temp.expect(format('select public.shop_city_report(%L, %L, %L)', today - 6, today, null::text), 'analytics_invalid');

  r := public.shop_city_report(today - 6, today, 'PT');
  perform pg_temp.ok(r ?& array['enabled', 'cities_since', 'rule_versions', 'rows'] and (select count(*) from jsonb_object_keys(r)) = 4, 'report has exactly the four documented keys');
  perform pg_temp.ok((r ->> 'enabled')::boolean is true, 'enabled mirrors the switch');
  perform pg_temp.ok((r ->> 'cities_since')::date = today - 20, 'cities_since is the earliest day in the table, not the window');
  perform pg_temp.ok(r -> 'rule_versions' = '[1, 2]'::jsonb, 'rule versions of the window and country');
  perform pg_temp.ok(not exists (select 1 from jsonb_array_elements(r -> 'rows') e where jsonb_typeof(e -> 'total') = 'number' and (e ->> 'total')::bigint < 5),
                     'no returned cell is below 5');
  perform pg_temp.ok(not exists (select 1 from jsonb_array_elements(r -> 'rows') e where e ->> 'city' in ('Braga', 'Faro')),
                     'cities that are small in both columns are not named');
  perform pg_temp.ok((select (e ->> 'total')::bigint from jsonb_array_elements(r -> 'rows') e where e ->> 'city' = 'Lisboa' and e ->> 'column' = 'person') = 50,
                     'Lisboa people: 40 today plus 10 yesterday, the 20-day-old row is outside the window');
  perform pg_temp.ok((select (e ->> 'total')::bigint from jsonb_array_elements(r -> 'rows') e where e ->> 'city' = 'Lisboa' and e ->> 'column' = 'bots') = 9,
                     'bots column merges search_bot and ai_user_fetch');
  perform pg_temp.ok((select count(*) from jsonb_array_elements(r -> 'rows') e where e ->> 'city' = 'Lisboa') = 2, 'one row per (city, column)');
  perform pg_temp.ok((select (e ->> 'total')::bigint from jsonb_array_elements(r -> 'rows') e where e ->> 'city' = 'Porto' and e ->> 'column' = 'person') = 12
                     and (select jsonb_typeof(e -> 'total') from jsonb_array_elements(r -> 'rows') e where e ->> 'city' = 'Porto' and e ->> 'column' = 'bots') = 'null',
                     'a withheld cell next to a visible cell has a null total');
  perform pg_temp.ok((select (e ->> 'total')::bigint from jsonb_array_elements(r -> 'rows') e where e ->> 'city' = '~other' and e ->> 'column' = 'person') = 4 + 2 + 1 + 1 + 1,
                     'people remainder: Braga 4, Faro 2 + 1 + 1, ~other 1');
  perform pg_temp.ok((select (e ->> 'total')::bigint from jsonb_array_elements(r -> 'rows') e where e ->> 'city' = '~other' and e ->> 'column' = 'bots') = 3 + 2,
                     'bots remainder: Porto 3, Braga 2');
  perform pg_temp.ok((select (e ->> 'total')::bigint from jsonb_array_elements(r -> 'rows') e where e ->> 'city' = '~unknown' and e ->> 'column' = 'person') = 6,
                     '~unknown is returned as a normal city when it is visible');
  perform pg_temp.ok(not exists (select 1 from jsonb_array_elements(r -> 'rows') e where e ->> 'city' = 'Sao Paulo'), 'other countries are not returned');
  perform pg_temp.ok((select sum((e ->> 'total')::bigint) from jsonb_array_elements(r -> 'rows') e where e ->> 'column' = 'person') = 50 + 12 + 6 + 9,
                     'people rows sum to the stored people count: nothing is lost by folding');

  r := public.shop_city_report(today - 6, today, 'ES');
  perform pg_temp.ok((select (e ->> 'total')::bigint from jsonb_array_elements(r -> 'rows') e where e ->> 'city' = 'A' and e ->> 'column' = 'person') = 20, 'ES: A visible');
  perform pg_temp.ok((select jsonb_typeof(e -> 'total') from jsonb_array_elements(r -> 'rows') e where e ->> 'city' = 'B' and e ->> 'column' = 'person') = 'null'
                     and (select (e ->> 'total')::bigint from jsonb_array_elements(r -> 'rows') e where e ->> 'city' = 'B' and e ->> 'column' = 'bots') = 6,
                     'ES: the smallest visible city is withheld to top up a remainder of 3');
  perform pg_temp.ok((select (e ->> 'total')::bigint from jsonb_array_elements(r -> 'rows') e where e ->> 'city' = '~other' and e ->> 'column' = 'person') = 10, 'ES: remainder 3 + 7 = 10');
  perform pg_temp.ok(not exists (select 1 from jsonb_array_elements(r -> 'rows') e where e ->> 'city' = 'C'), 'ES: C is not named');

  r := public.shop_city_report(today - 6, today, 'FR');
  perform pg_temp.ok(r -> 'rows' = '[]'::jsonb, 'FR: a remainder of 3 with nothing to top up is not returned');

  r := public.shop_city_report(today - 6, today, 'DE');
  perform pg_temp.ok(r -> 'rows' = '[{"city": "~other", "column": "person", "total": 9}]'::jsonb,
                     'DE: a remainder of 4 is topped up with Berlin (5); neither city is named and ~other is 9');

  r := public.shop_city_report(today - 6, today, 'US');
  perform pg_temp.ok(r -> 'rows' = '[]'::jsonb and r -> 'rule_versions' = '[]'::jsonb, 'country without data: empty rows');

  perform pg_temp.owner();
  update public.shop_settings set analytics_city_enabled = false;
  perform pg_temp.as_user(viewer);
  perform pg_temp.ok((public.shop_city_report(today - 6, today, 'PT') ->> 'enabled')::boolean is false, 'enabled is false when the city switch is off');
  perform pg_temp.owner();
  delete from public.shop_render_city_daily;
  perform pg_temp.as_user(viewer);
  r := public.shop_city_report(today - 6, today, 'PT');
  perform pg_temp.ok(r -> 'cities_since' = 'null'::jsonb and r -> 'rows' = '[]'::jsonb, 'empty table: null cities_since and no rows');
  perform pg_temp.owner();

  perform pg_temp.ok(has_function_privilege('authenticated', 'public.shop_city_report(date,date,text)', 'execute'), 'report authenticated');
  perform pg_temp.ok(not has_function_privilege('anon', 'public.shop_city_report(date,date,text)', 'execute')
                     and not has_function_privilege('service_role', 'public.shop_city_report(date,date,text)', 'execute')
                     and not has_function_privilege('public', 'public.shop_city_report(date,date,text)', 'execute'), 'report not anon, service_role or public');
  perform pg_temp.ok(has_function_privilege('service_role', 'public.shop_city_count(text,text,text,smallint)', 'execute')
                     and not has_function_privilege('anon', 'public.shop_city_count(text,text,text,smallint)', 'execute')
                     and not has_function_privilege('authenticated', 'public.shop_city_count(text,text,text,smallint)', 'execute')
                     and not has_function_privilege('public', 'public.shop_city_count(text,text,text,smallint)', 'execute'), 'count only service_role');
  perform pg_temp.ok(not has_table_privilege('anon', 'public.shop_render_city_daily', 'select, insert, update, delete')
                     and not has_table_privilege('authenticated', 'public.shop_render_city_daily', 'select, insert, update, delete')
                     and not has_table_privilege('service_role', 'public.shop_render_city_daily', 'select, insert, update, delete'), 'direct table access denied');
  perform pg_temp.ok((select relrowsecurity from pg_class where oid = 'public.shop_render_city_daily'::regclass)
                     and not exists (select 1 from pg_policies where tablename = 'shop_render_city_daily'), 'RLS on, no policy');
end $$;

rollback;
