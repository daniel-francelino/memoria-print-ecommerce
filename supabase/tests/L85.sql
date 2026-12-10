-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L85.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY, superuser)
-- Needs migrations up to 20270204000200, the seeded PT market and variants of two distinct products. Covers the three reports: permission, window rules,
-- arithmetic (human + bot = total, internal excluded, paid <= started, review not paid, once per checkout and product, unknown variant ignored).
-- Checkouts cannot be back-dated (trigger sets created_at), so "paid after the window end" is covered by shop_analytics_report tests, not here.
-- NOT executed yet: written against the SQL only.
begin;
alter table public.shop_checkouts disable trigger shop_checkouts_a_account_trg;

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
  raise exception 'expected error %, got none: %', p_sql, p_error;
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

create function pg_temp.c(p_kind text, p_actor text, p_source text default 'direct', p_host text default '', p_product uuid default null,
                          p_slug text default null, p_country text default 'PT') returns void
language sql as $$
  select public.shop_render_count(p_kind, p_country, 'pt', p_product, p_slug, p_actor, p_source, p_host, '', '', 1::smallint)
$$;

create function pg_temp.line(p_variant uuid, p_unit int) returns jsonb
language sql as $$
  select jsonb_build_object('variantId', p_variant, 'sku', 'S1', 'name', 'Print', 'unitCents', p_unit, 'quantity', 1,
                            'lineCents', p_unit, 'priceRowId', gen_random_uuid(), 'priceRevision', 1)
$$;

create function pg_temp.checkout(p_market uuid, p_terms uuid, p_lines jsonb, p_state text) returns uuid
language plpgsql as $$
declare
  v_id uuid;
  v_sub bigint := (select sum((e ->> 'lineCents')::bigint) from jsonb_array_elements(p_lines) e);
begin
  insert into public.shop_checkouts (market_id, currency, lines, subtotal_cents, shipping_cents, tax_cents, tax_included,
      total_cents, ship_to, customer_email, customer_name, locale, terms_version_id, terms_accepted_at, idempotency_key, expires_at)
    values (p_market, 'EUR', p_lines, v_sub, 0, 0, true, v_sub, '{"country":"PT"}'::jsonb, 'a@b.pt', 'Ana', 'pt-PT', p_terms, now(),
      'l85-' || gen_random_uuid(), now() + interval '2 hours') returning id into v_id;
  if p_state <> 'created' then
    update public.shop_checkouts set state = 'expired' where id = v_id;
    if p_state in ('paid', 'review') then
      update public.shop_checkouts set state = p_state, paid_at = now() where id = v_id;
    end if;
  end if;
  return v_id;
end $$;

do $$
declare
  admin_id uuid := (select p.id from public.profiles p join public.roles r on r.id = p.role_id
                     where r.key = 'admin' and r.is_system and p.status = 'approved' limit 1);
  pt uuid := (select id from public.markets where country_code = 'PT');
  pa uuid;
  pb uuid;
  va uuid;
  vb uuid;
  pc uuid;
  vc1 uuid;
  vc2 uuid;
  terms uuid;
  viewer uuid := gen_random_uuid();
  stranger uuid := gen_random_uuid();
  viewer_role uuid;
  today date := (now() at time zone 'utc')::date;
  r jsonb;
  total_all bigint;
  exp_all bigint;
  exp_sources bigint;
  col_id uuid;
  col_slug text;
begin
  select pv.id, pv.product_id into va, pa from public.product_variants pv order by pv.id limit 1;
  select pv.id, pv.product_id into vb, pb from public.product_variants pv where pv.product_id <> pa order by pv.id limit 1;
  select x.product_id into pc from (
    select pv.product_id from public.product_variants pv where pv.product_id not in (pa, pb)
     group by pv.product_id having count(*) >= 2 order by pv.product_id limit 1) x;
  if admin_id is null or pt is null or va is null or vb is null then
    raise exception 'needs an approved admin, the PT market and variants of two distinct products';
  end if;
  if pc is not null then
    select min(pv.id::text)::uuid, max(pv.id::text)::uuid into vc1, vc2 from public.product_variants pv where pv.product_id = pc;
  end if;

  insert into auth.users (id, email) values (viewer, 'l85-viewer@example.test'), (stranger, 'l85-stranger@example.test');
  insert into public.roles (key, name) values ('l85_shop_view', 'l85_shop_view') returning id into viewer_role;
  insert into public.role_actions (role_id, action_key) values (viewer_role, 'shop.view');
  update public.profiles set status = 'approved', role_id = viewer_role where id = viewer;

  update public.shop_settings set analytics_render_enabled = true, checkout_ttl_minutes = 1440;
  update public.markets set state = 'pilot' where id = pt;
  insert into public.legal_document_versions (kind, locale, version_label, content_hash)
    values ('terms', 'pt-PT', 'l85-' || gen_random_uuid(), repeat('a', 64)) returning id into terms;

  delete from public.shop_render_daily;
  delete from public.shop_analytics_daily;
  select k.id, k.slug into col_id, col_slug from public.collections k order by k.id limit 1;

  perform pg_temp.c('home', 'likely_human', 'search', 'google.com');
  perform pg_temp.c('home', 'likely_human', 'search', 'google.com');
  perform pg_temp.c('home', 'likely_human', 'internal');
  perform pg_temp.c('home', 'likely_human', 'direct', '', null, null, 'BR');
  perform pg_temp.c('home', 'search_bot');
  perform pg_temp.c('home', 'ai_crawler');
  perform pg_temp.c('product', 'likely_human', 'social', 'instagram.com', pa);
  perform pg_temp.c('product', 'likely_human', 'direct', '', pa);
  perform pg_temp.c('product', 'ai_user_fetch', 'direct', '', pa);
  perform pg_temp.c('product', 'likely_human', 'direct', '', pb);
  perform pg_temp.c('not_found', 'automated_unknown');
  if col_id is not null then
    perform pg_temp.c('collection', 'likely_human', 'direct', '', null, col_slug);
    perform pg_temp.c('collection', 'search_bot', 'direct', '', null, col_slug);
  end if;
  perform public.shop_analytics_count('add_to_bag', pt, pa, 'pt');
  perform public.shop_analytics_count('add_to_bag', pt, pa, 'pt');
  perform public.shop_analytics_count('add_to_bag', pt, pb, 'pt');

  perform pg_temp.checkout(pt, terms, jsonb_build_array(pg_temp.line(va, 1000)), 'created');
  perform pg_temp.checkout(pt, terms, jsonb_build_array(pg_temp.line(va, 1000), pg_temp.line(vb, 2000)), 'paid');
  perform pg_temp.checkout(pt, terms, jsonb_build_array(pg_temp.line(gen_random_uuid(), 500), pg_temp.line(vb, 2000)), 'review');
  if pc is not null then
    perform pg_temp.checkout(pt, terms, jsonb_build_array(pg_temp.line(vc1, 700), pg_temp.line(vc2, 800)), 'paid');
  end if;

  select sum(total) into exp_all from public.shop_render_daily;
  select sum(total) into exp_sources from public.shop_render_daily where actor = 'likely_human' and source_class <> 'internal';

  perform pg_temp.as_user(stranger);
  perform pg_temp.expect(format('select public.shop_traffic_report(%L, %L)', today, today), 'forbidden');
  perform pg_temp.expect(format('select public.shop_sources_report(%L, %L)', today, today), 'forbidden');
  perform pg_temp.expect(format('select public.shop_items_report(%L, %L)', today, today), 'forbidden');
  perform pg_temp.owner();

  set local role service_role;
  perform pg_temp.expect(format('select public.shop_traffic_report(%L, %L)', today, today), 'permission denied');
  perform pg_temp.expect(format('select public.shop_items_report(%L, %L)', today, today), 'permission denied');
  perform pg_temp.owner();
  set local role anon;
  perform pg_temp.expect(format('select public.shop_sources_report(%L, %L)', today, today), 'permission denied');
  perform pg_temp.owner();
  set local role authenticated;
  perform pg_temp.expect(format('select public.shop_analytics_window(%L, %L)', today, today), 'permission denied');
  perform pg_temp.owner();
  set local role service_role;
  perform pg_temp.expect(format('select public.shop_analytics_window(%L, %L)', today, today), 'permission denied');
  perform pg_temp.owner();

  perform pg_temp.as_user(viewer);
  perform pg_temp.expect(format('select public.shop_traffic_report(%L, %L)', today + 2, today + 2), 'analytics_invalid');
  perform pg_temp.expect(format('select public.shop_traffic_report(%L, %L)', today, today - 1), 'analytics_invalid');
  perform pg_temp.expect(format('select public.shop_sources_report(%L, %L)', (today - interval '13 months')::date - 1, today), 'analytics_invalid');
  perform pg_temp.expect(format('select public.shop_items_report(%L, %L)', null::date, today), 'analytics_invalid');
  perform pg_temp.expect(format('select public.shop_items_report(%L, %L)', today - 400, today + 1), 'analytics_invalid');
  perform public.shop_traffic_report(today, today + 1);

  r := public.shop_traffic_report(today - 6, today);
  perform pg_temp.ok(r -> 'rule_versions' = '[1]'::jsonb, 'traffic rule versions');
  select sum((e ->> 'total')::bigint) into total_all from jsonb_array_elements(r -> 'rows') e;
  perform pg_temp.ok(total_all = exp_all, 'traffic: human + bots = counted renders');
  perform pg_temp.ok((select sum((e ->> 'total')::bigint) from jsonb_array_elements(r -> 'rows') e
                       where e ->> 'actor' = 'likely_human' and e ->> 'kind' = 'home' and e ->> 'country_code' = 'PT') = 3,
                     'traffic: human home PT = 2 search + 1 internal');
  perform pg_temp.ok((select sum((e ->> 'total')::bigint) from jsonb_array_elements(r -> 'rows') e
                       where e ->> 'actor' = 'search_bot' and e ->> 'kind' = 'home') = 1, 'traffic: bot split kept');
  perform pg_temp.ok((select bool_and(e ->> 'day' = today::text) from jsonb_array_elements(r -> 'rows') e), 'traffic: day');

  r := public.shop_sources_report(today - 6, today);
  perform pg_temp.ok(not exists (select 1 from jsonb_array_elements(r -> 'rows') e where e ->> 'source_class' = 'internal'), 'sources exclude internal');
  perform pg_temp.ok((select sum((e ->> 'total')::bigint) from jsonb_array_elements(r -> 'rows') e) = exp_sources,
                     'sources: human renders only');
  perform pg_temp.ok((select sum((e ->> 'total')::bigint) from jsonb_array_elements(r -> 'rows') e
                       where e ->> 'source_class' = 'search' and e ->> 'ref_host' = 'google.com') = 2, 'sources: listed host kept');
  perform pg_temp.ok(not exists (select 1 from jsonb_array_elements(r -> 'rows') e where e ? 'actor' or e ? 'kind' or e ? 'day'), 'sources: row keys');

  r := public.shop_items_report(today - 6, today);
  perform pg_temp.ok((r ->> 'counters_since')::date = today, 'items: counters_since');
  perform pg_temp.ok((select sum((e ->> 'total')::bigint) from jsonb_array_elements(r -> 'renders') e
                       where e ->> 'product_id' = pa::text and e ->> 'actor' = 'likely_human') = 2, 'items: human renders of product A');
  perform pg_temp.ok((select sum((e ->> 'total')::bigint) from jsonb_array_elements(r -> 'renders') e
                       where e ->> 'product_id' = pa::text and e ->> 'actor' = 'ai_user_fetch') = 1, 'items: bot renders of product A');
  perform pg_temp.ok((select (e ->> 'total')::bigint from jsonb_array_elements(r -> 'add_to_bag') e where e ->> 'product_id' = pa::text) = 2, 'items: add to bag A');
  perform pg_temp.ok((select (e ->> 'total')::bigint from jsonb_array_elements(r -> 'add_to_bag') e where e ->> 'product_id' = pb::text) = 1, 'items: add to bag B');
  perform pg_temp.ok((select (e ->> 'started')::bigint = 2 and (e ->> 'paid')::bigint = 1
                        from jsonb_array_elements(r -> 'checkouts') e where e ->> 'product_id' = pa::text), 'items: product A started 2, paid 1');
  perform pg_temp.ok((select (e ->> 'started')::bigint = 2 and (e ->> 'paid')::bigint = 1
                        from jsonb_array_elements(r -> 'checkouts') e where e ->> 'product_id' = pb::text),
                     'items: product B started 2 (unknown variant ignored), review not paid');
  if pc is not null then
    perform pg_temp.ok((select (e ->> 'started')::bigint = 1 and (e ->> 'paid')::bigint = 1
                          from jsonb_array_elements(r -> 'checkouts') e where e ->> 'product_id' = pc::text),
                       'items: two variants of one product count once');
  end if;
  perform pg_temp.ok(not exists (select 1 from jsonb_array_elements(r -> 'checkouts') e where (e ->> 'paid')::bigint > (e ->> 'started')::bigint),
                     'items: paid never above started');
  perform pg_temp.ok((select count(*) from jsonb_array_elements(r -> 'checkouts') e) = 2 + case when pc is null then 0 else 1 end,
                     'items: only mapped products appear');
  perform pg_temp.ok(exists (select 1 from jsonb_array_elements(r -> 'products') e where e ->> 'id' = pa::text and (e ->> 'name') is not null), 'items: product names');
  if col_id is not null then
    perform pg_temp.ok(exists (select 1 from jsonb_array_elements(r -> 'collections') e where e ->> 'id' = col_id::text and e ->> 'slug' = col_slug), 'items: collection listed');
    perform pg_temp.ok((select sum((e ->> 'total')::bigint) from jsonb_array_elements(r -> 'renders') e where e ->> 'collection_id' = col_id::text) = 2, 'items: collection renders');
  end if;
  perform pg_temp.ok(not exists (select 1 from jsonb_array_elements(r -> 'renders') e where e ->> 'product_id' is null and e ->> 'collection_id' is null),
                     'items: renders without product or collection are left to the traffic report');

  perform pg_temp.owner();
  update public.shop_settings set analytics_render_enabled = false;
  perform pg_temp.c('home', 'likely_human');
  perform pg_temp.ok((select sum(total) from public.shop_render_daily) = exp_all, 'kill switch off writes nothing');
  perform pg_temp.as_user(viewer);
  perform pg_temp.ok(public.shop_traffic_report(today, today) is not null, 'reports keep working with the kill switch off');
  perform pg_temp.owner();

  delete from public.shop_render_daily;
  perform pg_temp.as_user(viewer);
  r := public.shop_traffic_report(today, today);
  perform pg_temp.ok(r -> 'rows' = '[]'::jsonb and r -> 'rule_versions' = '[]'::jsonb, 'empty report is empty arrays');
  perform pg_temp.owner();
end $$;

rollback;
