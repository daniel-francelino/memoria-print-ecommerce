-- Usage: docker exec -i supabase_db_memoria-print psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 < supabase/tests/L109.sql   (rolls back; ISOLATED/LOCAL DATABASE ONLY, superuser)
-- Needs migrations up to 20270223000500, the seeded PT market, the gelato provider and 3 active authorial variants.
-- Covers: the checkout -> order close trigger (expired/failed, no number, log, terminal), shop_checkouts_expire_candidates and shop_checkout_expire_checked,
-- shop_checkout_review_resolve / shop_checkout_review_list (action gate, cancel of an awaiting order, late payment on a failed checkout, payload for staff),
-- shop_orders_unpaid_scrub (only old unpaid orders without open exception or money, idempotent).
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
  select decode(lpad(to_hex(p_n), 2, '0') || repeat('b9', 31), 'hex')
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
  insert into public.customer_accounts (email_norm) values ('l109-' || p_n || '@example.com') returning id into v;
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
    (select c.revision from public.shop_carts c where c.token_hash = pg_temp.h(p_n)), 'l109-' || p_n,
    jsonb_build_object('firstName', 'Ana', 'lastName', 'Silva', 'line1', 'Rua 1', 'city', 'Lisboa', 'postalCode', '1000-001', 'country', 'PT'),
    jsonb_build_object('email', 'l109-' || p_n || '@example.com'), p_terms, true, null, 'std'::text, null::bigint);
  if got->>'status' <> 'ok' then
    raise exception 'begin failed: %', got;
  end if;
  perform public.shop_checkout_attach((got->>'checkoutId')::uuid, 'cs_l109_' || p_n);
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

create function pg_temp.jobs_of(p_kind text) returns bigint
language sql as $$ select count(*) from public.jobs where kind = p_kind $$;

do $$
declare
  pt uuid := (select id from public.markets where country_code = 'PT');
  v uuid[];
  terms uuid;
  acc uuid[] := '{}';
  admin_id uuid := (select p.id from public.profiles p join public.roles r on r.id = p.role_id
                     where r.key = 'admin' and r.is_system and p.status = 'approved' limit 1);
  o1 jsonb; o2 jsonb; o3 jsonb; o4 jsonb; o5 jsonb; o6 jsonb; o7 jsonb; o8 jsonb; o9 jsonb; o10 jsonb; o11 jsonb;
  ev public.payment_gateway_events;
  ev2 public.payment_gateway_events;
  s public.payment_sessions;
  viewer uuid := gen_random_uuid();
  viewer_role uuid;
  got jsonb;
  od uuid;
  od2 uuid;
  seq0 bigint;
  n int;
  i int;
begin
  select array_agg(x.id order by x.id) into v from (
    select pv.id from public.product_variants pv join public.products pr on pr.id = pv.product_id
     where pv.status = 'active' and pr.status = 'active' and pr.offer = 'authorial'
       and not exists (select 1 from public.stock_items si join public.stock_balances sb on sb.item_id = si.id
                        where si.variant_id = pv.id and (sb.physical <> 0 or sb.reserved <> 0))
     order by pv.id limit 3) x;
  if pt is null or cardinality(v) < 3 or admin_id is null then
    raise exception 'needs the PT market, 3 active authorial variations and an approved admin';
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
    perform pg_temp.mk(v[i], 'uid-l109-' || i);
    perform pg_temp.price(pt, v[i], 2000 + i * 100);
  end loop;
  insert into public.legal_document_versions (kind, locale, version_label, content_hash)
  values ('terms', 'pt-PT', 'l109-v1', repeat('a', 64)) returning id into terms;
  for i in 1 .. 11 loop
    acc := acc || pg_temp.account(i);
    perform pg_temp.cart(i, pt, acc[i], v[1 + i % 2], 1 + i % 2);
  end loop;

  select last_value into seq0 from public.order_number_seq;
  o1 := pg_temp.open_as(1, terms);
  od := (select id from public.orders where checkout_id = (o1->>'checkoutId')::uuid);
  perform pg_temp.expire_ck(o1);
  perform pg_temp.ok((select status from public.orders where id = od) = 'expired' and (select cancel_reason from public.orders where id = od) = 'payment_expired'
                     and (select cancelled_at from public.orders where id = od) is not null and (select number from public.orders where id = od) is null
                     and (select last_value from public.order_number_seq) = seq0, 'checkout expiry closes the awaiting order without a number');
  perform pg_temp.ok((select count(*) from public.order_status_log where order_id = od and from_status = 'awaiting_payment' and to_status = 'expired') = 1, 'one log row');
  update public.orders set cancelled_at = cancelled_at where id = od;
  perform pg_temp.ok((select status from public.orders where id = od) = 'expired', 'expired stays terminal');
  got := pg_temp.settle(o1, 'pi_l109_1');
  perform pg_temp.ok(got->>'status' = 'review' and got->>'reason' = 'late_payment' and (select status from public.orders where id = od) = 'expired'
                     and (select count(*) from public.order_status_log where order_id = od and from_status = 'awaiting_payment' and to_status = 'expired') = 1, 'late payment after the real trigger close');

  o2 := pg_temp.open_as(2, terms);
  od2 := (select id from public.orders where checkout_id = (o2->>'checkoutId')::uuid);
  update public.payment_sessions set state = 'failed' where id = (o2->>'sessionId')::uuid;
  update public.shop_checkouts set state = 'failed' where id = (o2->>'checkoutId')::uuid;
  perform pg_temp.ok((select status from public.orders where id = od2) = 'failed' and (select cancel_reason from public.orders where id = od2) = 'payment_failed'
                     and (select number from public.orders where id = od2) is null, 'checkout failed closes the order as failed');
  got := pg_temp.settle(o2, 'pi_l109_2');
  perform pg_temp.ok(got->>'status' = 'review' and (select state from public.shop_checkouts where id = (o2->>'checkoutId')::uuid) = 'failed', 'late payment on a failed checkout');

  o3 := pg_temp.open_as(3, terms);
  got := pg_temp.settle(o3, 'pi_l109_3');
  perform public.shop_checkout_expire_checked((o3->>'checkoutId')::uuid);
  perform pg_temp.ok(got->>'status' = 'settled'
                     and (select status from public.orders where id = (got->>'orderId')::uuid) = 'confirmed', 'paid checkout and confirmed order untouched by expiry');

  o4 := pg_temp.open_as(4, terms);
  o5 := pg_temp.open_as(5, terms);
  o6 := pg_temp.open_as(6, terms);
  perform pg_temp.ok(public.shop_checkout_expire_checked((o4->>'checkoutId')::uuid) is null
                     and (select status from public.orders where checkout_id = (o4->>'checkoutId')::uuid) = 'awaiting_payment', 'live checkout is not expired by expire_checked');
  perform set_config('session_replication_role', 'replica', true);
  update public.shop_checkouts set created_at = now() - interval '3 hours', expires_at = now() - interval '1 hour' where id = (o4->>'checkoutId')::uuid;
  update public.shop_checkouts set created_at = now() - interval '3 hours', expires_at = now() - interval '1 hour' where id = (o5->>'checkoutId')::uuid;
  update public.payment_sessions set state = 'processing' where id = (o5->>'sessionId')::uuid;
  update public.shop_checkouts set created_at = now() - interval '3 hours', expires_at = now() - interval '5 minutes' where id = (o6->>'checkoutId')::uuid;
  perform set_config('session_replication_role', 'origin', true);
  perform pg_temp.ok(exists (select 1 from public.shop_checkouts_expire_candidates(100, 15) where checkout_id = (o4->>'checkoutId')::uuid and external_id = 'cs_l109_4')
                     and not exists (select 1 from public.shop_checkouts_expire_candidates(100, 15) where checkout_id = (o5->>'checkoutId')::uuid)
                     and not exists (select 1 from public.shop_checkouts_expire_candidates(100, 15) where checkout_id = (o6->>'checkoutId')::uuid)
                     and exists (select 1 from public.shop_checkouts_expire_candidates(100, 1) where checkout_id = (o6->>'checkoutId')::uuid),
                     'candidates: past grace, not processing, external id returned');
  perform pg_temp.expect('select * from public.shop_checkouts_expire_candidates(0, 15)', 'checkout_sweep_invalid');
  perform pg_temp.expect('select * from public.shop_checkouts_expire_candidates(501, 15)', 'checkout_sweep_invalid');
  perform pg_temp.expect('select * from public.shop_checkouts_expire_candidates(10, -1)', 'checkout_sweep_invalid');
  perform public.shop_checkout_expire_checked((o4->>'checkoutId')::uuid);
  perform pg_temp.ok((select status from public.orders where checkout_id = (o4->>'checkoutId')::uuid) = 'expired', 'expire_checked expires the checkout and closes its order');
  perform pg_temp.ok(public.shop_checkout_expire_checked((o4->>'checkoutId')::uuid) is null, 'second expire is a no-op');
  perform pg_temp.ok(not has_function_privilege('authenticated', 'public.shop_checkouts_expire_candidates(int, int)', 'execute')
                     and not has_function_privilege('anon', 'public.shop_checkout_expire_checked(uuid)', 'execute')
                     and has_function_privilege('service_role', 'public.shop_checkouts_expire_candidates(int, int)', 'execute')
                     and not has_function_privilege('authenticated', 'public.shop_orders_unpaid_scrub(int, interval)', 'execute'), 'ACL');

  o7 := pg_temp.open_as(7, terms);
  got := pg_temp.settle(o7, 'pi_l109_7', (o7->>'totalCents')::bigint - 1);
  perform pg_temp.ok(got->>'reason' = 'amount_mismatch', 'setup: amount mismatch review');
  o8 := pg_temp.open_as(8, terms);
  perform set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform pg_temp.expect(format($q$select public.shop_checkout_review_resolve(%L, 'because')$q$, o7->>'checkoutId'), 'forbidden');
  perform pg_temp.expect('select * from public.shop_checkout_review_list(10)', 'forbidden');
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', admin_id, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform pg_temp.expect(format($q$select public.shop_checkout_review_resolve(%L, 'x')$q$, o7->>'checkoutId'), 'reason_required');
  perform pg_temp.expect(format($q$select public.shop_checkout_review_resolve(%L, 'no exception here')$q$, o8->>'checkoutId'), 'checkout_not_in_review');
  perform pg_temp.expect(format($q$select public.shop_checkout_review_resolve(%L, 'no exception here')$q$, gen_random_uuid()), 'checkout_not_found');
  got := public.shop_checkout_review_resolve((o7->>'checkoutId')::uuid, 'mismatch refunded outside');
  perform pg_temp.ok((got->>'closed')::boolean and got->>'orderStatus' = 'failed' and got->>'buyerName' is not null and got->>'orderCode' is not null, 'resolve closes the awaiting order: ' || got::text);
  got := public.shop_checkout_review_resolve((o7->>'checkoutId')::uuid, 'again');
  perform pg_temp.ok(not (got->>'closed')::boolean and got->>'orderStatus' = 'failed', 'resolve is idempotent');
  got := public.shop_checkout_review_resolve((o2->>'checkoutId')::uuid, 'late payment on a failed checkout');
  got := public.shop_checkout_review_resolve((o2->>'checkoutId')::uuid, 'late payment on a failed checkout again');
  perform pg_temp.ok((select count(*) from public.order_status_log where order_id = od2 and action = 'review_resolved') = 1, 'repeated resolve writes one log row');
  perform pg_temp.ok(not (got->>'closed')::boolean and got->>'orderStatus' = 'failed' and (got->>'receivedCents')::bigint = (o2->>'totalCents')::bigint
                     and got->>'buyerEmail' = 'l109-2@example.com', 'resolve works from the late_payment exception on a failed checkout');
  perform pg_temp.ok((select count(*) from public.shop_checkout_review_list(50) where kind = 'late_payment' and order_code is not null and buyer_name is not null) >= 2
                     and exists (select 1 from public.shop_checkout_review_list(50) where kind = 'amount_mismatch' and order_status = 'failed'), 'review list carries order code and buyer');
  reset role;
  perform set_config('request.jwt.claims', '', true);
  perform pg_temp.ok((select state from public.shop_checkouts where id = (o7->>'checkoutId')::uuid) = 'review'
                     and exists (select 1 from public.payment_exceptions e where e.kind = 'amount_mismatch' and e.state = 'open' and e.session_id = (o7->>'sessionId')::uuid), 'held money exception stays open');

  o9 := pg_temp.open_as(9, terms);
  od := (select id from public.orders where checkout_id = (o9->>'checkoutId')::uuid);
  perform pg_temp.expect('select public.shop_orders_unpaid_scrub(0)', 'checkout_sweep_invalid');
  perform pg_temp.expect($q$select public.shop_orders_unpaid_scrub(10, interval '1 hour')$q$, 'checkout_sweep_invalid');
  perform public.shop_checkout_expire_one((o9->>'checkoutId')::uuid);
  update public.orders set notes = 'call me' where id = od;
  perform set_config('session_replication_role', 'replica', true);
  update public.orders set cancelled_at = now() - interval '100 days' where id in (od, (select id from public.orders where checkout_id = (o4->>'checkoutId')::uuid),
                                                                                  (select id from public.orders where checkout_id = (o1->>'checkoutId')::uuid),
                                                                                  (select id from public.orders where checkout_id = (o7->>'checkoutId')::uuid));
  perform set_config('session_replication_role', 'origin', true);
  n := public.shop_orders_unpaid_scrub(200);
  perform pg_temp.ok(n >= 2, 'scrub processed old unpaid orders: ' || n);
  perform pg_temp.ok((select delivery_address is null and notes is null and status = 'expired' and total_check from (
                        select o.delivery_address, o.notes, o.status, (select count(*) from public.order_items i where i.order_id = o.id) = 1 as total_check
                          from public.orders o where o.id = od) x), 'old unpaid order scrubbed, status and lines kept');
  perform pg_temp.ok((select delivery_address is null from public.orders where checkout_id = (o4->>'checkoutId')::uuid), 'second old order scrubbed');
  perform pg_temp.ok((select delivery_address is not null from public.orders where checkout_id = (o1->>'checkoutId')::uuid), 'order with a late payment and open exception untouched');
  perform pg_temp.ok((select delivery_address is not null from public.orders where checkout_id = (o7->>'checkoutId')::uuid), 'order with an open mismatch exception untouched');
  perform pg_temp.ok((select delivery_address is not null from public.orders where checkout_id = (o2->>'checkoutId')::uuid), 'young order untouched');
  perform pg_temp.ok((select delivery_address is not null from public.orders where checkout_id = (o3->>'checkoutId')::uuid), 'confirmed order untouched');
  perform pg_temp.ok((select delivery_address is not null from public.orders where checkout_id = (o5->>'checkoutId')::uuid), 'awaiting order untouched');
  perform pg_temp.ok(public.shop_orders_unpaid_scrub(200) = 0, 'second run is a no-op');

  perform pg_temp.expect(format($q$update public.orders set status = 'expired' where id = %L$q$, od2), 'order_status_terminal');
  perform pg_temp.expect(format($q$update public.orders set status = 'awaiting_payment' where id = %L$q$, od), 'order_status_terminal');

  perform pg_temp.refund_all((select id from public.orders where checkout_id = (o1->>'checkoutId')::uuid), 'pi_l109_1', 'l109-r1');
  perform public.payment_exception_resolve('late_payment:stripe:pi_l109_1', 'refunded');
  n := public.shop_orders_unpaid_scrub(200);
  perform pg_temp.ok(n >= 1
                     and (select delivery_address is null from public.orders where checkout_id = (o1->>'checkoutId')::uuid)
                     and (select state from public.shop_checkouts where id = (o1->>'checkoutId')::uuid) = 'review', 'refunded and resolved late order in review is scrubbed');

  o10 := pg_temp.open_as(10, terms);
  perform public.payment_exception_open('settle_failed', (o10->>'sessionId')::uuid, null, 'l109-live', jsonb_build_object('reason', 'session_not_attached'));
  perform set_config('request.jwt.claims', json_build_object('sub', admin_id, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform pg_temp.expect(format($q$select public.shop_checkout_review_resolve(%L, 'still live')$q$, o10->>'checkoutId'), 'checkout_live');
  reset role;
  perform set_config('request.jwt.claims', '', true);
  perform pg_temp.ok((select status from public.orders where checkout_id = (o10->>'checkoutId')::uuid) = 'awaiting_payment'
                     and (select state from public.shop_checkouts where id = (o10->>'checkoutId')::uuid) = 'awaiting_payment', 'resolve refuses a live checkout and changes nothing');

  o11 := pg_temp.open_as(11, terms);
  insert into public.payment_gateway_events (provider, event_id, type, livemode, payload)
  values ('stripe', 'evt_l109_failed', 'checkout.session.async_payment_failed', false, '{"kind":"payment.failed"}'::jsonb) returning * into ev;
  select * into s from public.payment_sessions where id = (o11->>'sessionId')::uuid;
  perform public.gateway_event_checkout(ev, s, 'payment.failed', null, null);
  perform pg_temp.ok((select state from public.shop_checkouts where id = (o11->>'checkoutId')::uuid) = 'failed'
                     and (select status from public.orders where checkout_id = (o11->>'checkoutId')::uuid) = 'failed'
                     and (select cancel_reason from public.orders where checkout_id = (o11->>'checkoutId')::uuid) = 'payment_failed', 'event-level payment.failed closes checkout and order');
  for i in 1 .. 2 loop
    insert into public.payment_gateway_events (provider, event_id, type, livemode, payload)
    values ('stripe', 'evt_l109_paid_' || i, 'checkout.session.completed', false,
            jsonb_build_object('kind', 'payment.succeeded', 'refs', jsonb_build_object('paymentId', 'pi_l109_11'))) returning * into ev2;
    select * into s from public.payment_sessions where id = (o11->>'sessionId')::uuid;
    perform public.gateway_event_checkout(ev2, s, 'payment.succeeded', (o11->>'totalCents')::bigint, 'EUR');
  end loop;
  perform pg_temp.ok((select count(*) from public.payments where external_ref = 'pi_l109_11') = 1
                     and (select count(*) from public.payment_exceptions where session_id = (o11->>'sessionId')::uuid and kind = 'late_payment') = 1
                     and not exists (select 1 from public.payment_exceptions where session_id = (o11->>'sessionId')::uuid and kind = 'settle_failed')
                     and (select status from public.orders where checkout_id = (o11->>'checkoutId')::uuid) = 'failed', 'event-level duplicate paid webhooks after failed: one payment, only late_payment');
  insert into auth.users (id, email) values (viewer, 'l109-viewer@example.test');
  insert into public.roles (key, name) values ('l109_view_awaiting', 'l109_view_awaiting') returning id into viewer_role;
  insert into public.role_actions (role_id, action_key) values (viewer_role, 'orders.view_awaiting');
  update public.profiles set status = 'approved', role_id = viewer_role where id = viewer;
  perform set_config('request.jwt.claims', json_build_object('sub', viewer, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform pg_temp.ok((select count(*) from public.shop_checkout_review_list(50) where order_code is not null) >= 2
                     and not exists (select 1 from public.shop_checkout_review_list(50) where buyer_name is not null or buyer_email is not null),
                     'view_awaiting alone sees the order but no buyer contact details');
  perform pg_temp.expect(format($q$select public.shop_checkout_review_resolve(%L, 'no action')$q$, o7->>'checkoutId'), 'forbidden');
  reset role;
  perform set_config('request.jwt.claims', '', true);
  insert into public.role_actions (role_id, action_key) values (viewer_role, 'orders.resolve_awaiting');
  perform set_config('request.jwt.claims', json_build_object('sub', viewer, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform pg_temp.ok(exists (select 1 from public.shop_checkout_review_list(50) where buyer_email is not null), 'resolve_awaiting sees the buyer');
  reset role;
  perform set_config('request.jwt.claims', '', true);
end $$;

rollback;
