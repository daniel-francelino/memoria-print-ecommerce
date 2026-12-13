-- Usage: docker exec -i supabase_db_memoria-print psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 < supabase/tests/L100.sql   (rolls back; ISOLATED/LOCAL DATABASE ONLY, superuser)
-- Needs migrations up to 20270213000100 and the seeded PT market.
-- Covers the account gate counters: allowlist, market country, no product, repeat adds up, unknown event and market rejected, table check,
-- report rows (shop.view only), purge by day, grants.
begin;

create function pg_temp.ok(p_ok boolean, p_what text) returns void
language plpgsql as $$
begin
  if p_ok is not true then
    raise exception 'assertion failed: %', p_what;
  end if;
end $$;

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

create function pg_temp.total(p_event text) returns bigint
language sql as $$
  select coalesce(sum(total), 0)::bigint from public.shop_analytics_daily where event = p_event
$$;

do $$
declare
  pt uuid := (select id from public.markets where country_code = 'PT' order by id limit 1);
  today date := (now() at time zone 'utc')::date;
  viewer uuid := gen_random_uuid();
  stranger uuid := gen_random_uuid();
  viewer_role uuid;
  r jsonb;
  fn text;
begin
  if pt is null then
    raise exception 'needs the PT market';
  end if;
  insert into auth.users (id, email) values (viewer, 'l100-viewer@example.test'), (stranger, 'l100-stranger@example.test');
  insert into public.roles (key, name) values ('l100_shop_view', 'l100_shop_view') returning id into viewer_role;
  insert into public.role_actions (role_id, action_key) values (viewer_role, 'shop.view');
  update public.profiles set status = 'approved', role_id = viewer_role where id = viewer;

  delete from public.shop_analytics_daily;

  perform public.shop_analytics_count('account_gate_seen', pt, null, null);
  perform public.shop_analytics_count('account_gate_seen', pt, null, null);
  perform public.shop_analytics_count('account_gate_done', pt, null, null);
  perform pg_temp.ok(pg_temp.total('account_gate_seen') = 2, 'seen counts repeats');
  perform pg_temp.ok(pg_temp.total('account_gate_done') = 1, 'done counts once');
  perform pg_temp.ok((select count(*) from public.shop_analytics_daily
                       where event like 'account_gate_%' and country_code = 'PT' and product_id is null and language = 'und' and day = today) = 2,
                     'market country, no product, undetermined language, UTC day');

  perform pg_temp.expect('select public.shop_analytics_count(''account_gate_other'', ''' || pt || ''', null, null)', 'analytics_invalid');
  perform pg_temp.expect('select public.shop_analytics_count(''account_gate_seen'', ''' || gen_random_uuid() || ''', null, null)', 'analytics_invalid');
  perform pg_temp.expect('select public.shop_analytics_count(null, ''' || pt || ''', null, null)', 'analytics_invalid');
  perform pg_temp.expect('insert into public.shop_analytics_daily (day, event, country_code, total) values (current_date, ''account_gate_x'', ''PT'', 1)',
                         'new row for relation "shop_analytics_daily" violates check constraint');
  perform public.shop_analytics_count('add_to_bag', pt, null, 'pt');
  perform pg_temp.ok(pg_temp.total('add_to_bag') = 1, 'add_to_bag still allowed');

  perform pg_temp.as_user(stranger);
  perform pg_temp.expect(format('select public.shop_analytics_report(%L, %L)', today, today), 'forbidden');
  perform pg_temp.owner();
  perform pg_temp.as_user(viewer);
  r := public.shop_analytics_report(today, today);
  perform pg_temp.owner();
  perform pg_temp.ok((select (e ->> 'total')::int from jsonb_array_elements(r -> 'rows') e
                       where e ->> 'event' = 'account_gate_seen' and e ->> 'country_code' = 'PT') = 2, 'report seen');
  perform pg_temp.ok((select (e ->> 'total')::int from jsonb_array_elements(r -> 'rows') e
                       where e ->> 'event' = 'account_gate_done' and e ->> 'country_code' = 'PT') = 1, 'report done');

  delete from public.shop_render_city_daily;
  delete from public.shop_render_daily;
  delete from public.shop_render_item_daily;
  delete from public.shop_bag_country_daily;
  delete from public.shop_client_event_daily;
  insert into public.shop_analytics_daily (day, event, country_code, language, total)
  values (today - 500, 'account_gate_seen', 'PT', 'und', 3);
  perform pg_temp.ok(public.shop_analytics_purge(100) = 1, 'purge removes the old gate row only');
  perform pg_temp.ok(pg_temp.total('account_gate_seen') = 2, 'recent gate rows kept');

  fn := 'public.shop_analytics_count(text, uuid, uuid, text)';
  perform pg_temp.ok(has_function_privilege('service_role', fn, 'execute'), 'count service_role');
  perform pg_temp.ok(not has_function_privilege('anon', fn, 'execute'), 'count not anon');
  perform pg_temp.ok(not has_function_privilege('authenticated', fn, 'execute'), 'count not authenticated');
  perform pg_temp.ok(not has_table_privilege('service_role', 'public.shop_analytics_daily', 'select'), 'table closed');
end $$;

rollback;
