-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L87.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY, superuser)
-- Needs migrations up to 20270204000200, the seeded PT market, a second market with another country, and variants of two distinct products.
-- Covers the cohort semantics of shop_analytics_report and shop_items_report: CH-01 (created in window, paid after its end is counted), CH-02 (created
-- before the window, paid inside it is not counted), FA-02 (paid <= started per market country), CH-05 (market started >= product started), WN-05 (start inclusive, end exclusive).
-- created_at and paid_at are back-dated with the checkout guard trigger disabled inside the rolled-back transaction (the guard forces created_at = now()).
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

create function pg_temp.line(p_variant uuid, p_unit int) returns jsonb
language sql as $$
  select jsonb_build_object('variantId', p_variant, 'sku', 'S1', 'name', 'Print', 'unitCents', p_unit, 'quantity', 1,
                            'lineCents', p_unit, 'priceRowId', gen_random_uuid(), 'priceRevision', 1)
$$;

create function pg_temp.mk(p_market uuid, p_terms uuid, p_variant uuid, p_state text, p_created timestamptz, p_paid timestamptz) returns uuid
language plpgsql as $$
declare
  v_id uuid;
  v_cur text;
  v_cc text;
begin
  select m.currency, m.country_code into v_cur, v_cc from public.markets m where m.id = p_market;
  insert into public.shop_checkouts (market_id, currency, lines, subtotal_cents, shipping_cents, tax_cents, tax_included,
      total_cents, ship_to, customer_email, customer_name, locale, terms_version_id, terms_accepted_at, idempotency_key, expires_at)
    values (p_market, v_cur, jsonb_build_array(pg_temp.line(p_variant, 1000)), 1000, 0, 0, true,
      1000, jsonb_build_object('country', v_cc), 'a@b.pt', 'Ana', 'pt-PT', p_terms, now(), 'l87-' || gen_random_uuid(), now() + interval '2 hours')
    returning id into v_id;
  if p_state <> 'created' then
    update public.shop_checkouts set state = 'expired' where id = v_id;
    if p_state in ('paid', 'review') then
      update public.shop_checkouts set state = p_state, paid_at = now() where id = v_id;
    end if;
  end if;
  alter table public.shop_checkouts disable trigger shop_checkouts_b_guard_trg;
  update public.shop_checkouts set created_at = p_created, paid_at = case when p_state in ('paid', 'review') then p_paid end where id = v_id;
  alter table public.shop_checkouts enable trigger shop_checkouts_b_guard_trg;
  return v_id;
end $$;

create function pg_temp.cell(p_report jsonb, p_country text, p_event text) returns bigint
language sql as $$
  select coalesce(sum((e ->> 'total')::bigint), 0) from jsonb_array_elements(p_report -> 'rows') e
   where e ->> 'country_code' = p_country and e ->> 'event' = p_event
$$;

do $$
declare
  admin_id uuid := (select p.id from public.profiles p join public.roles r on r.id = p.role_id
                     where r.key = 'admin' and r.is_system and p.status = 'approved' limit 1);
  pt uuid := (select id from public.markets where country_code = 'PT');
  other uuid := (select id from public.markets where country_code <> 'PT' order by country_code limit 1);
  other_cc text;
  va uuid;
  pa uuid;
  terms uuid;
  viewer uuid := gen_random_uuid();
  viewer_role uuid;
  d date := (now() at time zone 'utc')::date;
  w_from date := d - 9;
  w_to date := d - 5;
  w_start timestamptz := (d - 9)::timestamp at time zone 'utc';
  w_end timestamptz := (d - 4)::timestamp at time zone 'utc';
  base jsonb;
  r jsonb;
  after_ jsonb;
  items jsonb;
  pt_started0 bigint;
  pt_paid0 bigint;
  ot_started0 bigint;
  ot_paid0 bigint;
  prod_started0 bigint;
  prod_paid0 bigint;
  product_started bigint;
begin
  select pv.id, pv.product_id into va, pa from public.product_variants pv order by pv.id limit 1;
  if admin_id is null or pt is null or other is null or va is null then
    raise exception 'needs an approved admin, the PT market, a second market and a variant';
  end if;
  select country_code into other_cc from public.markets where id = other;

  insert into auth.users (id, email) values (viewer, 'l87-viewer@example.test');
  insert into public.roles (key, name) values ('l87_shop_view', 'l87_shop_view') returning id into viewer_role;
  insert into public.role_actions (role_id, action_key) values (viewer_role, 'shop.view');
  update public.profiles set status = 'approved', role_id = viewer_role where id = viewer;

  update public.shop_settings set checkout_ttl_minutes = 1440, store_paused = false;
  update public.markets set state = 'pilot' where id in (pt, other);
  update public.market_settings set multi_currency_ready = true;
  update public.currencies set active = true where code = (select currency from public.markets where id = other);
  insert into public.legal_document_versions (kind, locale, version_label, content_hash)
    values ('terms', 'pt-PT', 'l87-' || gen_random_uuid(), repeat('a', 64)) returning id into terms;

  perform pg_temp.as_user(viewer);
  base := public.shop_analytics_report(w_from, w_to);
  items := public.shop_items_report(w_from, w_to);
  perform pg_temp.owner();
  pt_started0 := pg_temp.cell(base, 'PT', 'checkout_begin');
  pt_paid0 := pg_temp.cell(base, 'PT', 'paid');
  ot_started0 := pg_temp.cell(base, other_cc, 'checkout_begin');
  ot_paid0 := pg_temp.cell(base, other_cc, 'paid');
  select coalesce(sum((e ->> 'started')::bigint), 0), coalesce(sum((e ->> 'paid')::bigint), 0) into prod_started0, prod_paid0
    from jsonb_array_elements(items -> 'checkouts') e where e ->> 'product_id' = pa::text;

  -- PT cohort: expected started 5, paid 3
  perform pg_temp.mk(pt, terms, va, 'created', w_start + interval '3 days 12 hours', null);               -- started
  perform pg_temp.mk(pt, terms, va, 'paid', w_start + interval '2 days', now());                           -- CH-01: paid after the window end, counted
  perform pg_temp.mk(pt, terms, va, 'review', w_start + interval '2 days', w_start + interval '2 days');   -- started, never paid
  perform pg_temp.mk(pt, terms, va, 'paid', w_start - interval '12 hours', w_start + interval '1 day');    -- CH-02: created before, paid inside, not counted
  perform pg_temp.mk(pt, terms, va, 'paid', w_start, w_start + interval '1 hour');                          -- WN-05: exactly at the start, counted
  perform pg_temp.mk(pt, terms, va, 'paid', w_end - interval '1 microsecond', w_end);                      -- last instant of the window, counted
  perform pg_temp.mk(pt, terms, va, 'paid', w_end, w_end + interval '1 hour');                              -- WN-05: exactly at the end, excluded
  perform pg_temp.mk(pt, terms, va, 'paid', w_end + interval '1 day', now());                               -- after the window, excluded
  -- other market: started 2, paid 1
  perform pg_temp.mk(other, terms, va, 'created', w_start + interval '1 day', null);
  perform pg_temp.mk(other, terms, va, 'paid', w_start + interval '1 day', now());

  perform pg_temp.as_user(viewer);
  after_ := public.shop_analytics_report(w_from, w_to);
  items := public.shop_items_report(w_from, w_to);
  perform pg_temp.owner();

  perform pg_temp.ok(pg_temp.cell(after_, 'PT', 'checkout_begin') - pt_started0 = 5, 'CH-01/WN-05: PT started counts only created_at in [start, end)');
  perform pg_temp.ok(pg_temp.cell(after_, 'PT', 'paid') - pt_paid0 = 3, 'CH-01/CH-02: PT paid is the cohort created in the window and paid now');
  perform pg_temp.ok(pg_temp.cell(after_, other_cc, 'checkout_begin') - ot_started0 = 2, 'other market started');
  perform pg_temp.ok(pg_temp.cell(after_, other_cc, 'paid') - ot_paid0 = 1, 'other market paid');

  perform pg_temp.ok(not exists (
      select 1 from (select distinct e ->> 'country_code' as cc from jsonb_array_elements(after_ -> 'rows') e) c
       where pg_temp.cell(after_, c.cc, 'paid') > pg_temp.cell(after_, c.cc, 'checkout_begin')),
    'FA-02: paid never above started for any country');

  select sum((e ->> 'started')::bigint) into product_started
    from jsonb_array_elements(items -> 'checkouts') e where e ->> 'product_id' = pa::text;
  perform pg_temp.ok(product_started - prod_started0 = 7, 'CH-05: product started counts the same cohort over both markets (5 + 2)');
  perform pg_temp.ok(product_started <= pg_temp.cell(after_, 'PT', 'checkout_begin') + (
      select coalesce(sum(pg_temp.cell(after_, c.cc, 'checkout_begin')), 0)
        from (select distinct e ->> 'country_code' as cc from jsonb_array_elements(after_ -> 'rows') e) c where c.cc <> 'PT'),
    'CH-05: per-product started never above the sum of per-market started');
  perform pg_temp.ok((select sum((e ->> 'paid')::bigint) from jsonb_array_elements(items -> 'checkouts') e where e ->> 'product_id' = pa::text) - prod_paid0 = 4,
    'CH-05: product paid matches the market paid cohort (3 + 1)');

  -- a window that ends before the checkouts sees none of them
  perform pg_temp.as_user(viewer);
  r := public.shop_analytics_report(d - 20, d - 15);
  perform pg_temp.owner();
  perform pg_temp.ok(pg_temp.cell(r, 'PT', 'checkout_begin') = (select count(*) from public.shop_checkouts k join public.markets m on m.id = k.market_id
      where m.country_code = 'PT' and k.created_at >= (d - 20)::timestamp at time zone 'utc' and k.created_at < (d - 14)::timestamp at time zone 'utc'),
    'an unrelated window only counts its own checkouts');
end $$;

rollback;
