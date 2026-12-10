-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L88.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY, superuser)
-- Needs migrations up to 20270204000200, the seeded PT market and a variant. Covers CH-06 / A10: the paid number of shop_analytics_report equals the
-- payment ledger (gateway receipts of settled checkouts). A checkout sent to review (amount mismatch) and one never settled are not paid and have no receipt.
begin;
alter table public.shop_checkouts disable trigger shop_checkouts_a_account_trg;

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

create function pg_temp.cell(p_report jsonb, p_event text) returns bigint
language sql as $$
  select coalesce(sum((e ->> 'total')::bigint), 0) from jsonb_array_elements(p_report -> 'rows') e
   where e ->> 'country_code' = 'PT' and e ->> 'event' = p_event
$$;

create function pg_temp.checkout(p_market uuid, p_terms uuid, p_variant uuid, p_cents int, p_tag text) returns uuid
language plpgsql as $$
declare
  v_id uuid;
  v_line jsonb := jsonb_build_object('variantId', p_variant, 'sku', 'S1', 'name', 'Print', 'unitCents', p_cents, 'quantity', 1,
                                     'lineCents', p_cents, 'priceRowId', gen_random_uuid(), 'priceRevision', 1);
begin
  insert into public.shop_checkouts (market_id, currency, lines, subtotal_cents, shipping_cents, tax_cents, tax_included,
      total_cents, ship_to, customer_email, customer_name, locale, terms_version_id, terms_accepted_at, idempotency_key, expires_at)
    values (p_market, 'EUR', jsonb_build_array(v_line), p_cents, 0, 0, true, p_cents, '{"name":"Ana","line1":"Rua 1","city":"Lisboa","postalCode":"1000-001","country":"PT"}'::jsonb,
      'ana@example.pt', 'Ana', 'pt-PT', p_terms, now(), 'l88-' || p_tag, now() + interval '2 hours') returning id into v_id;
  insert into public.payment_sessions (provider, external_id, kind, checkout_id, amount_cents, currency, expires_at, idempotency_key)
    values ('stripe', 'cs_l88_' || p_tag, 'checkout', v_id, p_cents, 'EUR', now() + interval '1 hour', 'l88-session-' || p_tag);
  update public.payment_sessions set state = 'open' where checkout_id = v_id;
  update public.shop_checkouts set state = 'awaiting_payment' where id = v_id;
  return v_id;
end $$;

create function pg_temp.session(p_checkout uuid) returns uuid
language sql as $$ select id from public.payment_sessions where checkout_id = p_checkout and kind = 'checkout' $$;

create function pg_temp.facts(p_ref text, p_amount bigint) returns jsonb
language sql as $$
  select jsonb_build_object('paymentRef', p_ref, 'amountCents', p_amount, 'currency', 'EUR', 'method', 'card',
                            'methodDetail', jsonb_build_object('brand', 'visa', 'last4', '4242'))
$$;

do $$
declare
  admin_id uuid := (select p.id from public.profiles p join public.roles r on r.id = p.role_id
                     where r.key = 'admin' and r.is_system and p.status = 'approved' limit 1);
  pt uuid := (select id from public.markets where country_code = 'PT');
  va uuid;
  terms uuid;
  viewer uuid := gen_random_uuid();
  viewer_role uuid;
  d date := (now() at time zone 'utc')::date;
  k1 uuid;
  k2 uuid;
  k3 uuid;
  k4 uuid;
  got jsonb;
  base jsonb;
  r jsonb;
  started0 bigint;
  paid0 bigint;
  ledger0 bigint;
  ledger_cents0 bigint;
begin
  select pv.id into va from public.product_variants pv order by pv.id limit 1;
  if admin_id is null or pt is null or va is null then
    raise exception 'needs an approved admin, the PT market and a variant';
  end if;
  insert into auth.users (id, email) values (viewer, 'l88-viewer@example.test');
  insert into public.roles (key, name) values ('l88_shop_view', 'l88_shop_view') returning id into viewer_role;
  insert into public.role_actions (role_id, action_key) values (viewer_role, 'shop.view');
  update public.profiles set status = 'approved', role_id = viewer_role where id = viewer;
  update public.shop_settings set checkout_ttl_minutes = 1440, store_paused = false;
  update public.markets set state = 'pilot' where id = pt;
  insert into public.legal_document_versions (kind, locale, version_label, content_hash)
    values ('terms', 'pt-PT', 'l88-' || gen_random_uuid(), repeat('a', 64)) returning id into terms;

  select count(*), coalesce(sum(p.effect_cents), 0) into ledger0, ledger_cents0
    from public.shop_checkouts k
    join public.orders o on o.id = k.order_id
    join public.receivables rc on rc.order_id = o.id
    join public.payments p on p.receivable_id = rc.id and p.source = 'gateway' and p.kind = 'receipt'
   where k.created_at >= d::timestamp at time zone 'utc';
  perform pg_temp.as_user(viewer);
  base := public.shop_analytics_report(d, d);
  perform pg_temp.owner();
  started0 := pg_temp.cell(base, 'checkout_begin');
  paid0 := pg_temp.cell(base, 'paid');

  k1 := pg_temp.checkout(pt, terms, va, 1500, 'k1');
  k2 := pg_temp.checkout(pt, terms, va, 2500, 'k2');
  k3 := pg_temp.checkout(pt, terms, va, 3500, 'k3');
  k4 := pg_temp.checkout(pt, terms, va, 4500, 'k4');

  got := public.shop_checkout_settle(k1, pg_temp.session(k1), pg_temp.facts('pi_l88_1', 1500));
  perform pg_temp.ok(got ->> 'state' = 'paid', 'k1 settled: ' || got::text);
  got := public.shop_checkout_settle(k2, pg_temp.session(k2), pg_temp.facts('pi_l88_2', 2500));
  perform pg_temp.ok(got ->> 'state' = 'paid', 'k2 settled: ' || got::text);
  got := public.shop_checkout_settle(k2, pg_temp.session(k2), pg_temp.facts('pi_l88_2', 2500));
  perform pg_temp.ok((got ->> 'replayed')::boolean, 'k2 replay is idempotent: ' || got::text);
  got := public.shop_checkout_settle(k3, pg_temp.session(k3), pg_temp.facts('pi_l88_3', 3499));
  perform pg_temp.ok(got ->> 'status' = 'review', 'k3 amount mismatch goes to review: ' || got::text);

  perform pg_temp.as_user(viewer);
  r := public.shop_analytics_report(d, d);
  perform pg_temp.owner();

  perform pg_temp.ok(pg_temp.cell(r, 'checkout_begin') - started0 = 4, 'CH-06: four checkouts started');
  perform pg_temp.ok(pg_temp.cell(r, 'paid') - paid0 = 2, 'CH-06: paid counts only settled checkouts (review and awaiting are not paid)');
  perform pg_temp.ok((select count(*) from public.shop_checkouts k
                       join public.orders o on o.id = k.order_id
                       join public.receivables rc on rc.order_id = o.id
                       join public.payments p on p.receivable_id = rc.id and p.source = 'gateway' and p.kind = 'receipt'
                      where k.created_at >= d::timestamp at time zone 'utc') - ledger0 = 2,
    'CH-06: paid delta equals the gateway receipts in the ledger');
  perform pg_temp.ok((select coalesce(sum(p.effect_cents), 0) from public.shop_checkouts k
                       join public.orders o on o.id = k.order_id
                       join public.receivables rc on rc.order_id = o.id
                       join public.payments p on p.receivable_id = rc.id and p.source = 'gateway' and p.kind = 'receipt'
                      where k.created_at >= d::timestamp at time zone 'utc') - ledger_cents0 = 4000, 'CH-06: ledger amount equals the paid checkouts total');
  perform pg_temp.ok(not exists (select 1 from public.shop_checkouts k where k.id in (k3, k4) and (k.state = 'paid' or k.order_id is not null)),
    'CH-06: review and awaiting checkouts have no order');
  perform pg_temp.ok(not exists (select 1 from public.payments p where p.external_ref in ('pi_l88_3')), 'CH-06: a mismatched payment is not in the ledger');
end $$;

rollback;
