-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L90.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY, superuser)
-- Needs migrations up to 20270205000200, an approved admin and a product (with seeders). Covers the reports after the country split: country arithmetic
-- (human + bot + AI = total, per country), items report reading the item table with the same JSON shape, shop_bag_country_report (permission, window, rows)
-- and the grant matrix of the report functions and tables.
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

create function pg_temp.c(
  p_kind text default 'home', p_actor text default 'likely_human', p_source text default 'direct', p_host text default '',
  p_utm_source text default '', p_utm_medium text default '', p_country text default 'PT', p_language text default 'pt',
  p_product uuid default null, p_slug text default null, p_version smallint default 1
) returns void
language sql as $$
  select public.shop_render_count(p_kind, p_country, p_language, p_product, p_slug, p_actor, p_source, p_host, p_utm_source, p_utm_medium, p_version)
$$;

do $$
declare
  admin_id uuid := (select p.id from public.profiles p join public.roles r on r.id = p.role_id
                     where r.key = 'admin' and r.is_system and p.status = 'approved' limit 1);
  pa uuid := (select id from public.products order by id limit 1);
  viewer uuid := gen_random_uuid();
  stranger uuid := gen_random_uuid();
  viewer_role uuid;
  today date := (now() at time zone 'utc')::date;
  r jsonb;
  exp_all bigint;
  exp_human bigint;
  exp_items bigint;
  sig text;
begin
  if admin_id is null or pa is null then
    raise exception 'needs an approved admin and a product';
  end if;
  insert into auth.users (id, email) values (viewer, 'l90-viewer@example.test'), (stranger, 'l90-stranger@example.test');
  insert into public.roles (key, name) values ('l90_shop_view', 'l90_shop_view') returning id into viewer_role;
  insert into public.role_actions (role_id, action_key) values (viewer_role, 'shop.view');
  update public.profiles set status = 'approved', role_id = viewer_role where id = viewer;

  update public.shop_settings set analytics_render_enabled = true;
  delete from public.shop_render_daily;
  delete from public.shop_render_item_daily;
  delete from public.shop_bag_country_daily;

  perform pg_temp.c(p_kind => 'home', p_country => 'PT');
  perform pg_temp.c(p_kind => 'home', p_country => 'PT');
  perform pg_temp.c(p_kind => 'home', p_country => 'PT', p_actor => 'search_bot');
  perform pg_temp.c(p_kind => 'home', p_country => 'PT', p_actor => 'ai_user_fetch');
  perform pg_temp.c(p_kind => 'home', p_country => 'BR');
  perform pg_temp.c(p_kind => 'noindex', p_country => 'T1', p_actor => 'automated_unknown');
  perform pg_temp.c(p_kind => 'product', p_country => 'PT', p_product => pa);
  perform pg_temp.c(p_kind => 'product', p_country => 'BR', p_product => pa);
  perform pg_temp.c(p_kind => 'product', p_country => 'XX', p_product => pa, p_actor => 'ai_crawler');
  perform pg_temp.c(p_kind => 'other', p_country => 'ZZ');
  perform public.shop_bag_country_count('PT');
  perform public.shop_bag_country_count('PT');
  perform public.shop_bag_country_count('BR');
  perform public.shop_bag_country_count('T1');
  select sum(total) into exp_all from public.shop_render_daily;
  select sum(total) into exp_human from public.shop_render_daily where actor = 'likely_human' and source_class <> 'internal';
  select sum(total) into exp_items from public.shop_render_item_daily;

  perform pg_temp.as_user(stranger);
  perform pg_temp.expect(format('select public.shop_bag_country_report(%L, %L)', today, today), 'forbidden');
  perform pg_temp.expect(format('select public.shop_items_report(%L, %L)', today, today), 'forbidden');
  perform pg_temp.owner();
  set local role service_role;
  perform pg_temp.expect(format('select public.shop_bag_country_report(%L, %L)', today, today), 'permission denied');
  perform pg_temp.owner();
  set local role anon;
  perform pg_temp.expect(format('select public.shop_bag_country_report(%L, %L)', today, today), 'permission denied');
  perform pg_temp.owner();

  perform pg_temp.as_user(viewer);
  perform pg_temp.expect(format('select public.shop_bag_country_report(%L, %L)', today + 2, today + 2), 'analytics_invalid');
  perform pg_temp.expect(format('select public.shop_bag_country_report(%L, %L)', today, today - 1), 'analytics_invalid');
  perform pg_temp.expect(format('select public.shop_bag_country_report(%L, %L)', null::date, today), 'analytics_invalid');

  r := public.shop_traffic_report(today - 6, today);
  perform pg_temp.ok((select sum((e ->> 'total')::bigint) from jsonb_array_elements(r -> 'rows') e) = exp_all, 'traffic: sum of country rows equals renders');
  perform pg_temp.ok((select sum((e ->> 'total')::bigint) from jsonb_array_elements(r -> 'rows') e where e ->> 'country_code' = 'PT') = 5,
                     'traffic PT: 2 human + 1 bot + 1 AI on request on home, 1 human product');
  perform pg_temp.ok((select (count(*) filter (where e ->> 'country_code' = 'PT' and e ->> 'actor' = 'likely_human' and e ->> 'kind' = 'home')) = 1
                          and (count(*) filter (where e ->> 'country_code' = 'T1')) = 1
                          and (count(*) filter (where e ->> 'country_code' = 'ZZ')) = 1
                          and (count(*) filter (where e ->> 'country_code' = 'XX')) = 1
                       from jsonb_array_elements(r -> 'rows') e), 'traffic: T1, ZZ and XX buckets are returned as text');
  perform pg_temp.ok(not exists (select 1 from jsonb_array_elements(r -> 'rows') e where e ? 'product_id' or e ? 'collection_id'), 'traffic rows carry no item id');

  r := public.shop_sources_report(today - 6, today);
  perform pg_temp.ok((select sum((e ->> 'total')::bigint) from jsonb_array_elements(r -> 'rows') e)
                     = exp_human,
                     'sources: human renders by country add up');

  r := public.shop_items_report(today - 6, today);
  perform pg_temp.ok(r ?& array['rule_versions', 'counters_since', 'products', 'collections', 'renders', 'add_to_bag', 'checkouts'], 'items report keeps its JSON shape');
  perform pg_temp.ok(r -> 'rule_versions' = '[1]'::jsonb, 'items rule versions come from the item table');
  perform pg_temp.ok((select sum((e ->> 'total')::bigint) from jsonb_array_elements(r -> 'renders') e where e ->> 'product_id' = pa::text) = 3,
                     'items renders: sum of item rows for the product');
  perform pg_temp.ok((select sum((e ->> 'total')::bigint) from jsonb_array_elements(r -> 'renders') e where e ->> 'actor' = 'likely_human' and e ->> 'product_id' = pa::text) = 2,
                     'items renders: human share of the product');
  perform pg_temp.ok(exists (select 1 from jsonb_array_elements(r -> 'products') e where e ->> 'id' = pa::text), 'items products list reads the item table');
  perform pg_temp.ok((select sum((e ->> 'total')::bigint) from jsonb_array_elements(r -> 'renders') e)
                     = exp_items, 'items report total equals item rows');
  perform pg_temp.ok(not exists (select 1 from jsonb_array_elements(r -> 'renders') e where e ? 'country_code'), 'items renders carry no country');

  r := public.shop_bag_country_report(today - 6, today);
  perform pg_temp.ok(r ?& array['counters_since', 'rows'], 'bag report shape');
  perform pg_temp.ok((r ->> 'counters_since')::date = today, 'bag report counters_since is the first day with rows');
  perform pg_temp.ok((select jsonb_agg(e order by e ->> 'country_code') from jsonb_array_elements(r -> 'rows') e)
                     = '[{"country_code":"BR","total":1},{"country_code":"PT","total":2},{"country_code":"T1","total":1}]'::jsonb, 'bag report rows by country');
  perform pg_temp.ok(public.shop_bag_country_report(today - 6, today - 3) -> 'rows' = '[]'::jsonb, 'bag report window excludes other days');
  perform pg_temp.owner();

  delete from public.shop_bag_country_daily;
  perform pg_temp.as_user(viewer);
  perform pg_temp.ok(public.shop_bag_country_report(today, today) = '{"counters_since":null,"rows":[]}'::jsonb, 'bag report on an empty table');
  perform pg_temp.owner();

  foreach sig in array array['shop_traffic_report(date,date)', 'shop_sources_report(date,date)', 'shop_items_report(date,date)', 'shop_bag_country_report(date,date)'] loop
    perform pg_temp.ok(has_function_privilege('authenticated', 'public.' || sig, 'execute'), sig || ' authenticated');
    perform pg_temp.ok(not has_function_privilege('anon', 'public.' || sig, 'execute'), sig || ' not anon');
    perform pg_temp.ok(not has_function_privilege('service_role', 'public.' || sig, 'execute'), sig || ' not service_role');
  end loop;
  foreach sig in array array['shop_render_daily', 'shop_render_item_daily', 'shop_bag_country_daily'] loop
    perform pg_temp.ok(not has_table_privilege('anon', 'public.' || sig, 'select, insert, update, delete')
                       and not has_table_privilege('authenticated', 'public.' || sig, 'select, insert, update, delete')
                       and not has_table_privilege('service_role', 'public.' || sig, 'select, insert, update, delete'), sig || ' no table privileges');
  end loop;
end $$;

rollback;
