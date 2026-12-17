-- Usage: docker exec -i supabase_db_memoria-print psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 < supabase/tests/L111.sql   (rolls back; ISOLATED/LOCAL DATABASE ONLY, superuser)
-- Needs migrations up to 20270223000800, the seeded PT market, the gelato provider and 3 active authorial variants.
-- Covers: shop readers for unpaid orders keyed by checkout and account (owner sees own, others and missing sessions get not_found/none, no email path),
-- 30-day account window, minimal summary fields, status poll with a phase only, resume load, session renew rules (idempotent, same checkout, no edits, restart under 31 min,
-- refuses closed/processing), existing customer readers still hiding unpaid orders.
-- and shop_checkouts_guard keeping the PII columns frozen outside the controlled path.
begin;

create function pg_temp.ok(p_ok boolean, p_what text) returns void
language plpgsql as $$
begin
  if p_ok is not true then
    raise exception 'assertion failed: %', p_what;
  end if;
end $$;

create function pg_temp.h(p_n int) returns bytea
language sql immutable as $$
  select decode(lpad(to_hex(p_n), 2, '0') || repeat('ba', 31), 'hex')
$$;

create function pg_temp.facts(p_ref text, p_amount bigint, p_currency text default 'EUR') returns jsonb
language sql as $$
  select jsonb_build_object('paymentRef', p_ref, 'amountCents', p_amount, 'currency', p_currency, 'method', 'card',
                            'methodDetail', jsonb_build_object('brand', 'visa', 'last4', '4242'))
$$;

create function pg_temp.mk(p_variant uuid, p_uid text) returns void
language plpgsql as $$
declare
  l uuid;
begin
  insert into public.pod_variant_links (variant_id, provider, product_uid, status, verified_by, verified_at)
  values (p_variant, 'gelato', p_uid, 'verified', gen_random_uuid(), now())
  returning id into l;
  insert into public.pod_variant_destinations
    (link_id, country_code, status, fulfillment_country, evidence, verified_by, verified_at)
  values (l, 'PT', 'verified', 'PT', 'evidence', gen_random_uuid(), now());
  insert into public.pod_cost_quotes
    (link_id, variant_id, provider, product_uid, country_code, currency, product_cents, shipping_cents,
     quoted_at, environment, source, shipment_method, eta_min_days, eta_max_days, valid_until)
  values (l, p_variant, 'gelato', p_uid, 'PT', 'EUR', 1000, 500, now() - interval '1 minute', 'production', 'provider', 'std', 2, 4,
          now() + interval '7 days');
end $$;

create function pg_temp.price(p_market uuid, p_variant uuid, p_cents int) returns void
language plpgsql as $$
begin
  perform set_config('session_replication_role', 'replica', true);
  insert into public.market_variant_prices (market_id, variant_id, currency, price_cents, state, activated_at)
  values (p_market, p_variant, 'EUR', p_cents, 'active', now() - interval '10 days');
  perform set_config('session_replication_role', 'origin', true);
end $$;

create function pg_temp.account(p_n int) returns uuid
language plpgsql as $$
declare
  v uuid;
begin
  insert into public.customer_accounts (email_norm) values ('l110-' || p_n || '@example.com') returning id into v;
  insert into public.customer_sessions (account_id, token_hash, method, idle_expires_at, expires_at)
  values (v, pg_temp.h(200 + p_n), 'email_code', now() + interval '1 day', now() + interval '2 days');
  return v;
end $$;

create function pg_temp.cart(p_n int, p_market uuid, p_account uuid, p_variant uuid, p_qty int) returns uuid
language plpgsql as $$
declare
  v uuid;
begin
  insert into public.shop_carts (token_hash, market_id, country_code, account_id, expires_at)
  values (pg_temp.h(p_n), p_market, 'PT', p_account, now() + interval '30 days')
  returning id into v;
  insert into public.shop_cart_items (cart_id, variant_id, quantity, added_price_cents, added_price_revision)
  values (v, p_variant, p_qty, 1, 1);
  return v;
end $$;

create function pg_temp.open_as(p_n int, p_terms uuid) returns jsonb
language plpgsql as $$
declare
  got jsonb;
begin
  got := public.shop_checkout_begin_account(
    pg_temp.h(200 + p_n), pg_temp.h(p_n),
    (select c.revision from public.shop_carts c where c.token_hash = pg_temp.h(p_n)), 'l110-' || p_n,
    jsonb_build_object('firstName', 'Ana', 'lastName', 'Silva', 'line1', 'Rua 1', 'city', 'Lisboa', 'postalCode', '1000-001', 'country', 'PT'),
    jsonb_build_object('email', 'l110-' || p_n || '@example.com'), p_terms, true, null, 'std'::text, null::bigint);
  if got->>'status' <> 'ok' then
    raise exception 'begin failed: %', got;
  end if;
  perform public.shop_checkout_attach((got->>'checkoutId')::uuid, 'cs_l110_' || p_n);
  return got;
end $$;

create function pg_temp.settle(p_open jsonb, p_ref text, p_amount bigint default null, p_currency text default 'EUR') returns jsonb
language sql as $$
  select public.shop_checkout_settle((p_open->>'checkoutId')::uuid, (p_open->>'sessionId')::uuid,
    pg_temp.facts(p_ref, coalesce(p_amount, (p_open->>'totalCents')::bigint), p_currency))
$$;

create function pg_temp.close_unpaid(p_open jsonb, p_order_status text, p_checkout_state text) returns uuid
language plpgsql as $$
declare
  v_order uuid;
begin
  perform set_config('session_replication_role', 'replica', true);
  update public.orders set status = p_order_status, cancelled_at = now(), cancel_reason = 'payment_expired',
         number = case when p_order_status = 'cancelled' then 'OS-2099-' || substr(id::text, 1, 4) else number end
   where checkout_id = (p_open->>'checkoutId')::uuid returning id into v_order;
  update public.shop_checkouts set state = p_checkout_state where id = (p_open->>'checkoutId')::uuid;
  update public.payment_sessions set state = case when p_checkout_state = 'failed' then 'failed' else 'expired' end
   where id = (p_open->>'sessionId')::uuid;
  perform set_config('session_replication_role', 'origin', true);
  return v_order;
end $$;

create function pg_temp.refund_all(p_order uuid, p_ref text, p_key text) returns void
language plpgsql as $$
declare
  v_admin uuid := (select p.id from public.profiles p join public.roles r on r.id = p.role_id
                    where r.key = 'admin' and r.is_system and p.status = 'approved' limit 1);
  v_rid uuid := (select id from public.receivables where order_id = p_order);
  v_pay uuid := (select id from public.payments where receivable_id = v_rid and external_ref = p_ref);
  v_amount bigint := (select amount_cents from public.payments where id = v_pay);
  r jsonb;
begin
  if v_admin is null then
    raise exception 'needs an approved admin profile';
  end if;
  r := public.payment_refund_request(v_rid, v_pay, v_amount, 'late payment', p_key, v_admin);
  perform pg_temp.ok((r->>'created')::boolean, 'refund requested on the late receivable');
  r := public.payment_refund_confirm((r->>'refund_id')::uuid, 'succeeded', 're_' || p_key);
  perform pg_temp.ok(r->>'state' = 'succeeded', 'refund confirmed');
  perform pg_temp.ok(public.receivable_received(v_rid) = 0 and public.receivable_due(v_rid) = 0, 'after a full refund received = due = 0');
  perform pg_temp.ok((select coalesce(sum(effect_cents), 0) from public.payments where receivable_id = v_rid) = 0
                     and (select count(*) from public.payments where receivable_id = v_rid and kind = 'receipt') = 1
                     and (select count(*) from public.payments where receivable_id = v_rid and kind = 'refund') = 1, 'one receipt and one refund, net zero');
  r := public.payment_refund_confirm((r->>'refund_id')::uuid, 'succeeded', 're_' || p_key);
  perform pg_temp.ok(r->>'result' = 'duplicate' and (select coalesce(sum(effect_cents), 0) from public.payments where receivable_id = v_rid) = 0, 'refund confirmation is idempotent');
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

create function pg_temp.expire_ck(p_open jsonb) returns text
language sql as $$ select public.shop_checkout_expire_one((p_open->>'checkoutId')::uuid) $$;

create function pg_temp.pair(p_account uuid, p_terms uuid, p_variant uuid, p_tag text, p_status text) returns uuid
language plpgsql as $$
declare
  v_id uuid;
  v_order uuid;
  v_line jsonb := jsonb_build_object('variantId', p_variant, 'sku', 'S1', 'name', 'Print', 'unitCents', 1500, 'quantity', 1,
                                     'lineCents', 1500, 'priceRowId', gen_random_uuid(), 'priceRevision', 1);
begin
  alter table public.shop_checkouts disable trigger shop_checkouts_a_account_trg;
  insert into public.shop_checkouts (market_id, currency, lines, subtotal_cents, shipping_cents, tax_cents, tax_included,
      total_cents, ship_to, customer_email, customer_name, locale, terms_version_id, terms_accepted_at, idempotency_key, expires_at,
      account_id, shipment_method, shipping_options)
    values ((select id from public.markets where country_code = 'PT'), 'EUR', jsonb_build_array(v_line), 1500, 0, 0, true, 1500,
      '{"name":"Ana","line1":"Rua 1","city":"Lisboa","postalCode":"1000-001","country":"PT"}'::jsonb,
      'l110-pair@example.pt', 'Ana', 'pt-PT', p_terms, now(), 'l110-pair-' || p_tag, now() + interval '2 hours', p_account,
      'std', '[{"method":"std","shippingCents":0}]'::jsonb)
    returning id into v_id;
  alter table public.shop_checkouts enable trigger shop_checkouts_a_account_trg;
  v_order := public.shop_order_create(null, 'EUR', current_date,
    '{"name":"Ana","line1":"Rua 1","city":"Lisboa","postalCode":"1000-001","country":"PT","recipient":"Ana"}'::jsonb,
    jsonb_build_array(jsonb_build_object('variantId', p_variant, 'quantity', 1, 'unitPriceCents', 1500)),
    '[]'::jsonb, 'checkout:' || v_id::text, null, true);
  if p_status <> 'awaiting_payment' then
    update public.orders set status = p_status, cancelled_at = now(), cancel_reason = 'payment_expired' where id = v_order;
  end if;
  return v_order;
end $$;

create function pg_temp.open_for(p_acct int, p_cart int, p_terms uuid) returns jsonb
language plpgsql as $$
declare
  got jsonb;
begin
  got := public.shop_checkout_begin_account(
    pg_temp.h(200 + p_acct), pg_temp.h(p_cart),
    (select c.revision from public.shop_carts c where c.token_hash = pg_temp.h(p_cart)), 'l110-' || p_cart,
    jsonb_build_object('firstName', 'Ana', 'lastName', 'Silva', 'line1', 'Rua 1', 'city', 'Lisboa', 'postalCode', '1000-001', 'country', 'PT'),
    jsonb_build_object('email', 'l110-' || p_acct || '@example.com'), p_terms, true, null, 'std'::text, null::bigint);
  if got->>'status' <> 'ok' then
    raise exception 'begin failed: %', got;
  end if;
  perform public.shop_checkout_attach((got->>'checkoutId')::uuid, 'cs_l110_' || p_cart);
  return got;
end $$;

create function pg_temp.age_sessions(p_checkout uuid) returns void
language plpgsql as $$
begin
  perform set_config('session_replication_role', 'replica', true);
  update public.payment_sessions set created_at = created_at - interval '1 minute' where checkout_id = p_checkout;
  perform set_config('session_replication_role', 'origin', true);
end $$;

create function pg_temp.jobs_of(p_kind text) returns bigint
language sql as $$ select count(*) from public.jobs where kind = p_kind $$;

do $$
declare
  pt uuid := (select id from public.markets where country_code = 'PT');
  v uuid[];
  terms uuid;
  acc uuid[] := '{}';
  o1 jsonb; o2 jsonb; o3 jsonb; o4 jsonb; o5 jsonb; o6 jsonb; o7 jsonb; e1 jsonb; e2 jsonb; e3 jsonb; e4 jsonb; er jsonb; a8 uuid;
  got jsonb;
  ck uuid;
  n int;
  ts timestamptz;
  i int;
begin
  select array_agg(x.id order by x.id) into v from (
    select pv.id from public.product_variants pv join public.products pr on pr.id = pv.product_id
     where pv.status = 'active' and pr.status = 'active' and pr.offer = 'authorial'
       and not exists (select 1 from public.stock_items si join public.stock_balances sb on sb.item_id = si.id
                        where si.variant_id = pv.id and (sb.physical <> 0 or sb.reserved <> 0))
     order by pv.id limit 3) x;
  if pt is null or cardinality(v) < 3 then
    raise exception 'needs the PT market and 3 active authorial variations';
  end if;
  perform set_config('session_replication_role', 'replica', true);
  update public.product_variants set supply = 'external' where id = any (v);
  perform set_config('session_replication_role', 'origin', true);
  update public.pod_providers set active = true, environment = 'production' where code = 'gelato';
  update public.payment_method_catalog set fee_bps = 150, fee_fixed_cents = 25, fee_currency = 'EUR' where code = 'card';
  update public.markets
     set tax_mode = 'not_collected', duty_mode = 'dap', shipping_mode = 'quoted', offers = '{authorial}',
         state = 'pilot', locales = '{pt-PT}', default_locale = 'pt-PT', shipping_method_choice = true, shipping_live_quote = false
   where id = pt;
  update public.shop_margin_floors set min_cents = 352 where currency = 'EUR';
  insert into public.market_payment_methods (market_id, method, enabled) values (pt, 'card', true)
    on conflict do nothing;
  update public.shop_settings
     set max_quantity_per_item = 10, max_cart_lines = 20, checkout_ttl_minutes = 1440, store_paused = false,
         weekly_order_cap_active = false, order_before_payment_enabled = true;
  for i in 1 .. 2 loop
    perform pg_temp.mk(v[i], 'uid-l110-' || i);
    perform pg_temp.price(pt, v[i], 2000 + i * 100);
  end loop;
  insert into public.legal_document_versions (kind, locale, version_label, content_hash)
  values ('terms', 'pt-PT', 'l110-v1', repeat('a', 64)) returning id into terms;
  for i in 1 .. 4 loop
    acc := acc || pg_temp.account(i);
    perform pg_temp.cart(i, pt, acc[i], v[1 + i % 2], 1 + i % 2);
  end loop;

  o1 := pg_temp.open_as(1, terms);
  o2 := pg_temp.open_as(2, terms);
  o3 := pg_temp.open_as(3, terms);
  o4 := pg_temp.open_as(4, terms);

  got := pg_temp.settle(o3, 'pi_l111_3');
  perform pg_temp.ok(got->>'status' = 'settled', 'setup: o3 paid');
  perform public.shop_checkout_expire_one((o4->>'checkoutId')::uuid);
  got := pg_temp.settle(o4, 'pi_l111_4');
  perform pg_temp.ok(got->>'status' = 'review', 'setup: o4 late payment');

  got := public.shop_checkout_owned_get(pg_temp.h(201), (o1->>'checkoutId')::uuid, null);
  perform pg_temp.ok(got->>'status' = 'ok' and got->'checkout'->>'phase' = 'awaiting' and (got->'checkout'->>'canPay')::boolean
                     and (got->'checkout'->>'totalCents')::bigint = (o1->>'totalCents')::bigint
                     and got->'checkout'->>'publicCode' = (select public_code from public.orders where checkout_id = (o1->>'checkoutId')::uuid), 'owner sees own awaiting checkout');
  perform pg_temp.ok((select array_agg(k order by k) from jsonb_object_keys(got->'checkout') k)
                     = array['canPay','checkoutId','closedAt','createdAt','currency','expiresAt','phase','publicCode','restartRequired','shippingCents','subtotalCents','totalCents'],
                     'summary carries only the minimal fields');
  perform pg_temp.ok(got::text not like '%l111-%' and got::text not like '%Rua%' and got::text not like '%Silva%', 'no PII in the summary');
  perform pg_temp.ok(public.shop_checkout_owned_get(pg_temp.h(201), null, got->'checkout'->>'publicCode')->>'status' = 'ok', 'owner reads by code');
  perform pg_temp.ok(public.shop_checkout_owned_get(pg_temp.h(202), (o1->>'checkoutId')::uuid, null)->>'status' = 'not_found', 'other account gets not_found by checkout');
  perform pg_temp.ok(public.shop_checkout_owned_get(pg_temp.h(202), null, got->'checkout'->>'publicCode')->>'status' = 'not_found', 'other account gets not_found by code');
  perform pg_temp.ok(public.shop_checkout_owned_get(pg_temp.h(201), null, null)->>'status' = 'not_found'
                     and public.shop_checkout_owned_get(pg_temp.h(201), (o1->>'checkoutId')::uuid, got->'checkout'->>'publicCode')->>'status' = 'not_found', 'exactly one key is required');
  perform pg_temp.ok(public.shop_checkout_owned_get(pg_temp.h(99), (o1->>'checkoutId')::uuid, null)->>'status' = 'none', 'unknown session gets none');
  perform pg_temp.ok(public.shop_checkout_owned_get(pg_temp.h(203), (o3->>'checkoutId')::uuid, null)->'checkout'->>'phase' = 'paid', 'paid checkout reads as paid');
  perform pg_temp.ok(public.shop_checkout_owned_get(pg_temp.h(204), (o4->>'checkoutId')::uuid, null)->'checkout'->>'phase' = 'review', 'late payment reads as review');
  perform pg_temp.ok(not has_function_privilege('anon', 'public.shop_checkout_owned_get(bytea,uuid,text)', 'execute')
                     and not has_function_privilege('authenticated', 'public.customer_unpaid_orders_list(bytea,int)', 'execute')
                     and has_function_privilege('service_role', 'public.shop_checkout_status(bytea,uuid)', 'execute')
                     and not has_function_privilege('service_role', 'public.shop_owned_summary(public.shop_checkouts,public.orders)', 'execute'), 'ACLs');

  got := public.shop_checkout_resume_load(pg_temp.h(201), (o1->>'checkoutId')::uuid);
  perform pg_temp.ok(got->>'status' = 'ok' and got->>'checkoutId' = o1->>'checkoutId' and got->>'orderState' = 'awaiting_payment', 'resume load for the owner');
  perform pg_temp.ok(public.shop_checkout_resume_load(pg_temp.h(202), (o1->>'checkoutId')::uuid)->>'status' = 'not_found', 'resume load refused for another account');
  perform pg_temp.ok(public.shop_checkout_resume_load(pg_temp.h(99), (o1->>'checkoutId')::uuid)->>'status' = 'none', 'resume load needs a session');

  perform pg_temp.ok(public.shop_checkout_session_renew(pg_temp.h(202), (o1->>'checkoutId')::uuid)->>'status' = 'not_found', 'renew refused for another account');
  perform pg_temp.ok(public.shop_checkout_session_renew(pg_temp.h(99), (o1->>'checkoutId')::uuid)->>'status' = 'none', 'renew needs a session');
  perform pg_temp.age_sessions((o1->>'checkoutId')::uuid);
  got := public.shop_checkout_session_renew(pg_temp.h(201), (o1->>'checkoutId')::uuid);
  perform pg_temp.ok(got->>'status' = 'ok' and got->>'sessionId' <> o1->>'sessionId' and got->>'sessionState' = 'created'
                     and got->>'sessionExternalId' is null and got->>'sessionIdempotencyKey' <> o1->>'sessionIdempotencyKey'
                     and got->>'checkoutId' = o1->>'checkoutId' and got->>'orderState' = 'awaiting_payment', 'renew creates a new session on the same checkout');
  perform pg_temp.ok((select state from public.payment_sessions where id = (o1->>'sessionId')::uuid) = 'expired'
                     and (select superseded_by from public.payment_sessions where id = (o1->>'sessionId')::uuid) = (got->>'sessionId')::uuid, 'old session expired and superseded');
  perform pg_temp.ok((got->>'totalCents')::bigint = (o1->>'totalCents')::bigint and got->'lines' = o1->'lines'
                     and (select count(*) from public.orders where checkout_id = (o1->>'checkoutId')::uuid) = 1
                     and (select status from public.orders where checkout_id = (o1->>'checkoutId')::uuid) = 'awaiting_payment', 'same order, lines and totals untouched');
  ck := (got->>'sessionId')::uuid;
  perform pg_temp.age_sessions((o1->>'checkoutId')::uuid);
  got := public.shop_checkout_session_renew(pg_temp.h(201), (o1->>'checkoutId')::uuid);
  perform pg_temp.ok((got->>'sessionId')::uuid = ck and (select count(*) from public.payment_sessions where checkout_id = (o1->>'checkoutId')::uuid) = 2, 'renew is idempotent while the new session is unattached');
  perform public.shop_checkout_attach((o1->>'checkoutId')::uuid, 'cs_l111_1b');
  perform pg_temp.age_sessions((o1->>'checkoutId')::uuid);
  perform pg_temp.age_sessions((o1->>'checkoutId')::uuid);
  got := public.shop_checkout_session_renew(pg_temp.h(201), (o1->>'checkoutId')::uuid);
  perform pg_temp.ok(got->>'status' = 'ok' and (got->>'sessionId')::uuid <> ck and (select count(*) from public.payment_sessions where checkout_id = (o1->>'checkoutId')::uuid and state in ('created','open','processing')) = 1, 'a renewal after attach keeps one live session');

  perform set_config('session_replication_role', 'replica', true);
  update public.shop_checkouts set expires_at = now() + interval '20 minutes' where id = (o2->>'checkoutId')::uuid;
  perform set_config('session_replication_role', 'origin', true);
  got := public.shop_checkout_session_renew(pg_temp.h(202), (o2->>'checkoutId')::uuid);
  perform pg_temp.ok(got->>'status' = 'unavailable' and got->>'reason' = 'restart_required'
                     and (select count(*) from public.payment_sessions where checkout_id = (o2->>'checkoutId')::uuid) = 1, 'under 31 minutes left restarts and creates nothing');
  got := public.shop_checkout_owned_get(pg_temp.h(202), (o2->>'checkoutId')::uuid, null);
  perform pg_temp.ok((got->'checkout'->>'canPay')::boolean = false and (got->'checkout'->>'restartRequired')::boolean, 'summary flags restart');
  perform pg_temp.ok(public.shop_checkout_session_renew(pg_temp.h(203), (o3->>'checkoutId')::uuid)->>'reason' = 'closed', 'renew refuses a paid checkout');
  perform pg_temp.ok(public.shop_checkout_session_renew(pg_temp.h(204), (o4->>'checkoutId')::uuid)->>'reason' = 'closed', 'renew refuses an expired order with a late payment');

  declare
    e5 jsonb;
    p1 uuid;
  begin
    perform pg_temp.age_sessions((o1->>'checkoutId')::uuid);
    perform public.shop_checkout_session_renew(pg_temp.h(201), (o1->>'checkoutId')::uuid);
    perform public.shop_checkout_attach((o1->>'checkoutId')::uuid, 'cs_l111_1c');
    update public.payment_sessions set state = 'processing'
     where checkout_id = (o1->>'checkoutId')::uuid and state in ('created', 'open');
    perform pg_temp.age_sessions((o1->>'checkoutId')::uuid);
  got := public.shop_checkout_session_renew(pg_temp.h(201), (o1->>'checkoutId')::uuid);
    perform pg_temp.ok(got->>'reason' = 'in_progress', 'renew refuses while a session is processing');
    update public.payment_sessions set state = 'failed' where checkout_id = (o1->>'checkoutId')::uuid and state = 'processing';
  end;

  perform pg_temp.pair(acc[1], terms, v[1], 'recent_exp', 'expired');
  perform pg_temp.pair(acc[1], terms, v[1], 'recent_fail', 'failed');
  perform pg_temp.pair(acc[1], terms, v[1], 'old_exp', 'expired');
  perform set_config('session_replication_role', 'replica', true);
  update public.orders set cancelled_at = now() - interval '40 days'
   where checkout_id = (select id from public.shop_checkouts where idempotency_key = 'l110-pair-old_exp');
  update public.orders set cancelled_at = now() - interval '29 days'
   where checkout_id = (select id from public.shop_checkouts where idempotency_key = 'l110-pair-recent_fail');
  perform set_config('session_replication_role', 'origin', true);
  perform pg_temp.pair(acc[2], terms, v[1], 'other_acct', 'expired');

  got := public.customer_unpaid_orders_list(pg_temp.h(201), 20);
  perform pg_temp.ok(got->>'status' = 'ok' and jsonb_array_length(got->'items') = 3, 'list has the awaiting order and two orders inside the 30 day window: ' || jsonb_array_length(got->'items'));
  perform pg_temp.ok(not exists (select 1 from jsonb_array_elements(got->'items') it where it->>'phase' in ('paid', 'review')), 'list holds unpaid orders only');
  perform pg_temp.ok(exists (select 1 from jsonb_array_elements(got->'items') it where it->>'phase' = 'failed')
                     and exists (select 1 from jsonb_array_elements(got->'items') it where it->>'phase' = 'awaiting')
                     and exists (select 1 from jsonb_array_elements(got->'items') it where it->>'phase' = 'expired'), 'list phases');
  perform pg_temp.ok(got::text not like '%l111-%' and got::text not like '%Rua%', 'no PII in the list');
  perform pg_temp.ok((public.customer_unpaid_orders_list(pg_temp.h(202), 20)->'items')::text not like '%' || (o1->>'checkoutId') || '%', 'another account list never holds this checkout');
  perform pg_temp.ok(public.customer_unpaid_orders_list(pg_temp.h(201), 0)->>'status' = 'invalid' and public.customer_unpaid_orders_list(pg_temp.h(99), 5)->>'status' = 'none', 'list input and session checks');
  perform pg_temp.ok(jsonb_array_length(public.customer_unpaid_orders_list(pg_temp.h(203), 20)->'items') = 0, 'a paid order is not an unpaid list item');

  perform pg_temp.ok((select count(*) from jsonb_array_elements(public.customer_orders_list(pg_temp.h(201), null, 20)->'items')) = 0, 'existing customer list still hides unpaid orders');

  got := public.customer_unpaid_order_get(pg_temp.h(201), (select public_code from public.orders where checkout_id = (o1->>'checkoutId')::uuid));
  perform pg_temp.ok(got->>'status' = 'ok' and jsonb_array_length(got->'order'->'lines') >= 1 and got->'order'->>'phase' = 'awaiting'
                     and got->'order'->>'shipToName' = 'Ana Silva', 'detail of an awaiting order');
  perform pg_temp.ok(got::text not like '%l111-%' and got::text not like '%Rua%' and got::text not like '%postalCode%', 'detail holds no address or email');
  perform pg_temp.ok(public.customer_unpaid_order_get(pg_temp.h(202), (select public_code from public.orders where checkout_id = (o1->>'checkoutId')::uuid))->>'status' = 'not_found', 'detail not_found for another account');
  perform pg_temp.ok(public.customer_unpaid_order_get(pg_temp.h(201), 'not a code')->>'status' = 'not_found', 'detail not_found for a malformed code');
  perform pg_temp.ok(public.customer_unpaid_order_get(pg_temp.h(201), (select o.public_code from public.orders o join public.shop_checkouts k on k.id = o.checkout_id where k.idempotency_key = 'l110-pair-old_exp'))->>'status' = 'not_found', 'detail not_found past the 30 day window');
  perform pg_temp.ok(public.customer_unpaid_order_get(pg_temp.h(201), (select o.public_code from public.orders o join public.shop_checkouts k on k.id = o.checkout_id where k.idempotency_key = 'l110-pair-recent_fail'))->>'status' = 'ok', 'detail inside the window');
  got := public.customer_unpaid_order_get(pg_temp.h(203), (select public_code from public.orders where checkout_id = (o3->>'checkoutId')::uuid));
  perform pg_temp.ok(got->>'status' = 'paid' and got ? 'publicCode' and not got ? 'order', 'paid order answers paid with the code only');
  perform pg_temp.ok(public.customer_unpaid_order_get(pg_temp.h(99), 'MP-AAAA-AAAA')->>'status' = 'none', 'detail needs a session');

  got := public.shop_checkout_status(pg_temp.h(202), (o2->>'checkoutId')::uuid);
  perform pg_temp.ok((select array_agg(k order by k) from jsonb_object_keys(got) k) = array['checkoutId','phase','status'] and got->>'phase' = 'awaiting', 'poll returns the status only');
  perform pg_temp.ok(public.shop_checkout_status(pg_temp.h(203))->>'phase' = 'paid' and public.shop_checkout_status(pg_temp.h(204))->>'phase' = 'review', 'poll without id reads the latest checkout of the account');
  perform pg_temp.ok(public.shop_checkout_status(pg_temp.h(202), (o1->>'checkoutId')::uuid)->>'status' = 'not_found', 'poll refuses a checkout of another account');
  perform pg_temp.ok(public.shop_checkout_status(pg_temp.h(99))->>'status' = 'none', 'poll needs a session');
  perform public.shop_checkout_expire_one((o2->>'checkoutId')::uuid);
  perform pg_temp.ok(public.shop_checkout_status(pg_temp.h(202), (o2->>'checkoutId')::uuid)->>'phase' = 'expired', 'poll shows expired');
  perform set_config('session_replication_role', 'replica', true);
  update public.shop_checkouts set created_at = now() - interval '31 days' where id = (o2->>'checkoutId')::uuid;
  perform set_config('session_replication_role', 'origin', true);
  perform pg_temp.ok(public.shop_checkout_status(pg_temp.h(202), (o2->>'checkoutId')::uuid)->>'status' = 'not_found', 'poll ignores checkouts older than the window');
end $$;

rollback;
