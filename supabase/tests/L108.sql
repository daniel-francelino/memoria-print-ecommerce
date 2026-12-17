-- Usage: docker exec -i supabase_db_memoria-print psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 < supabase/tests/L108.sql   (rolls back; ISOLATED/LOCAL DATABASE ONLY, superuser)
-- Needs migrations up to 20270223000400, the seeded PT market, the gelato provider and 3 active authorial variants.
-- Covers: shop_checkout_settle promoting an awaiting order (one payment, one receivable, number at promotion, customer at settle, replay same ids),
-- late payment on an expired/cancelled/failed order (review, refund proposed, receivable due 0, no email, no POD job, replay opens no settle_failed),
-- two paid refs (duplicate_charge), amount, currency and order mismatches (review, no promotion, retry settles), flag off legacy path and flag off with an open awaiting order.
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
  select decode(lpad(to_hex(p_n), 2, '0') || repeat('b8', 31), 'hex')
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
  insert into public.customer_accounts (email_norm) values ('l108-' || p_n || '@example.com') returning id into v;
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
    (select c.revision from public.shop_carts c where c.token_hash = pg_temp.h(p_n)), 'l108-' || p_n,
    jsonb_build_object('firstName', 'Ana', 'lastName', 'Silva', 'line1', 'Rua 1', 'city', 'Lisboa', 'postalCode', '1000-001', 'country', 'PT'),
    jsonb_build_object('email', 'l108-' || p_n || '@example.com'), p_terms, true, null, 'std'::text, null::bigint);
  if got->>'status' <> 'ok' then
    raise exception 'begin failed: %', got;
  end if;
  perform public.shop_checkout_attach((got->>'checkoutId')::uuid, 'cs_l108_' || p_n);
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

create function pg_temp.jobs_of(p_kind text) returns bigint
language sql as $$ select count(*) from public.jobs where kind = p_kind $$;

do $$
declare
  pt uuid := (select id from public.markets where country_code = 'PT');
  v uuid[];
  terms uuid;
  acc uuid[] := '{}';
  o1 jsonb; o2 jsonb; o3 jsonb; o4 jsonb; o5 jsonb; o6 jsonb; o7 jsonb; o8 jsonb; o9 jsonb; o10 jsonb; o11 jsonb; o12 jsonb; o13 jsonb;
  got jsonb;
  again jsonb;
  od uuid;
  ck uuid;
  total bigint;
  n_cust bigint;
  n_recv bigint;
  n_pay bigint;
  n_mail bigint;
  n_pod bigint;
  seq0 bigint;
  seq1 bigint;
  num text;
  rid uuid;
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
    perform pg_temp.mk(v[i], 'uid-l108-' || i);
    perform pg_temp.price(pt, v[i], 2000 + i * 100);
  end loop;
  insert into public.legal_document_versions (kind, locale, version_label, content_hash)
  values ('terms', 'pt-PT', 'l108-v1', repeat('a', 64)) returning id into terms;
  for i in 1 .. 13 loop
    acc := acc || pg_temp.account(i);
    perform pg_temp.cart(i, pt, acc[i], v[1 + i % 2], 1 + i % 2);
  end loop;

  o1 := pg_temp.open_as(1, terms);
  ck := (o1->>'checkoutId')::uuid;
  total := (o1->>'totalCents')::bigint;
  select id into od from public.orders where checkout_id = ck;
  perform pg_temp.ok((select status from public.orders where id = od) = 'awaiting_payment' and (select number from public.orders where id = od) is null,
                     'setup: awaiting order without number');
  select count(*) into n_cust from public.customers;
  select count(*) into n_recv from public.receivables;
  select count(*) into n_pay from public.payments;
  select last_value into seq0 from public.order_number_seq;
  n_mail := pg_temp.jobs_of('email.send');

  got := pg_temp.settle(o1, 'pi_l108_1');
  perform pg_temp.ok(got->>'status' = 'settled' and (got->>'replayed')::boolean is false and got->>'orderId' = od::text, 'settle promotes the awaiting order: ' || got::text);
  perform pg_temp.ok((select status from public.orders where id = od) = 'confirmed' and (select confirmed_at from public.orders where id = od) is not null, 'order confirmed');
  num := (select number from public.orders where id = od);
  perform pg_temp.ok(num ~ '^OS-[0-9]{4}-[0-9]{4,}$', 'number assigned at promotion: ' || coalesce(num, 'null'));
  perform pg_temp.ok((select last_value from public.order_number_seq) = seq0 + 1, 'sequence advanced exactly once');
  perform pg_temp.ok((select count(*) from public.orders where checkout_id = ck) = 1, 'no second order');
  perform pg_temp.ok((select count(*) from public.customers) = n_cust + 1 and (select customer_id from public.orders where id = od) is not null, 'customer created at settle and linked');
  perform pg_temp.ok((select count(*) from public.receivables) = n_recv + 1 and (select base_cents from public.receivables where order_id = od) = total, 'one receivable with base = total');
  perform pg_temp.ok((select count(*) from public.payments) = n_pay + 1
                     and (select amount_cents from public.payments where external_ref = 'pi_l108_1') = total, 'one payment');
  perform pg_temp.ok(public.receivable_received((select id from public.receivables where order_id = od)) = total
                     and public.receivable_due((select id from public.receivables where order_id = od)) = total, 'received = due = total');
  perform pg_temp.ok((select state from public.shop_checkouts where id = ck) = 'paid' and (select order_id from public.shop_checkouts where id = ck) = od, 'checkout paid with order id');
  perform pg_temp.ok((select state from public.payment_sessions where id = (o1->>'sessionId')::uuid) = 'succeeded', 'session succeeded');
  perform pg_temp.ok(not exists (select 1 from public.shop_cart_items where cart_id = (select id from public.shop_carts where token_hash = pg_temp.h(1))), 'cart cleared');
  perform pg_temp.ok(exists (select 1 from public.order_status_log where order_id = od and from_status = 'awaiting_payment' and to_status = 'confirmed'), 'promotion logged');
  perform pg_temp.ok(pg_temp.jobs_of('email.send') = n_mail + 1, 'one confirmation email');
  perform pg_temp.ok(not exists (select 1 from public.payment_exceptions where session_id = (o1->>'sessionId')::uuid), 'no exception on the clean path');

  for i in 1 .. 3 loop
    again := pg_temp.settle(o1, 'pi_l108_1');
    perform pg_temp.ok(again->>'status' = 'settled' and (again->>'replayed')::boolean and again->>'orderId' = got->>'orderId'
                       and again->>'paymentId' = got->>'paymentId' and again->>'receivableId' = got->>'receivableId'
                       and again->>'customerId' = got->>'customerId', 'replay returns the same ids');
  end loop;
  perform pg_temp.ok((select count(*) from public.payments) = n_pay + 1 and (select count(*) from public.receivables) = n_recv + 1
                     and (select number from public.orders where id = od) = num and (select last_value from public.order_number_seq) = seq0 + 1
                     and pg_temp.jobs_of('email.send') = n_mail + 1 and (select count(*) from public.customers) = n_cust + 1, 'replay changes nothing');
  again := pg_temp.settle(o1, 'pi_l108_1_other');
  perform pg_temp.ok((again->>'replayed')::boolean and (select count(*) from public.payments) = n_pay + 1
                     and (select count(*) from public.payment_exceptions where kind = 'duplicate_charge' and session_id = (o1->>'sessionId')::uuid) = 1,
                     'second paid ref opens duplicate_charge, no second payment, no second promotion');
  perform pg_temp.ok((select status from public.orders where id = od) = 'confirmed' and (select number from public.orders where id = od) = num, 'order unchanged by the second ref');

  o2 := pg_temp.open_as(2, terms);
  od := pg_temp.close_unpaid(o2, 'expired', 'expired');
  select count(*) into n_cust from public.customers;
  select count(*) into n_recv from public.receivables;
  select count(*) into n_pay from public.payments;
  select last_value into seq1 from public.order_number_seq;
  n_mail := pg_temp.jobs_of('email.send');
  n_pod := pg_temp.jobs_of('pod.submit');
  total := (o2->>'totalCents')::bigint;
  got := pg_temp.settle(o2, 'pi_l108_2');
  perform pg_temp.ok(got->>'status' = 'review' and got->>'reason' = 'late_payment' and (got->>'exceptionOpened')::boolean, 'late payment answers review: ' || got::text);
  perform pg_temp.ok((select status from public.orders where id = od) = 'expired' and (select number from public.orders where id = od) is null
                     and (select confirmed_at from public.orders where id = od) is null and (select customer_id from public.orders where id = od) is null, 'order stays expired without number or customer');
  perform pg_temp.ok((select last_value from public.order_number_seq) = seq1, 'late payment takes no number');
  perform pg_temp.ok((select count(*) from public.payments) = n_pay + 1 and (select count(*) from public.receivables) = n_recv + 1
                     and (select count(*) from public.customers) = n_cust, 'one payment, one receivable, no customer');
  rid := (select id from public.receivables where order_id = od);
  perform pg_temp.ok(public.receivable_received(rid) = total and public.receivable_due(rid) = 0
                     and (select base_cents from public.receivables where id = rid) = total, 'received = total, due 0: to refund = total, nothing to collect');
  perform pg_temp.ok(not public.payment_receivable_money_open(rid), 'refund is not blocked by the late payment exception');
  perform pg_temp.ok((select count(*) from public.payment_exceptions where kind = 'late_payment' and state = 'open' and session_id = (o2->>'sessionId')::uuid
                        and details->>'order_status' = 'expired' and details->>'checkout_state' = 'expired' and details->>'proposed_action' = 'refund'
                        and details->>'receivable_id' = rid::text) = 1, 'late_payment exception with order status, checkout state and proposed refund');
  perform pg_temp.ok((select state from public.shop_checkouts where id = (o2->>'checkoutId')::uuid) = 'review'
                     and (select paid_at from public.shop_checkouts where id = (o2->>'checkoutId')::uuid) is not null
                     and (select order_id from public.shop_checkouts where id = (o2->>'checkoutId')::uuid) is null, 'checkout review with paid_at, no order id');
  perform pg_temp.ok((select state from public.payment_sessions where id = (o2->>'sessionId')::uuid) = 'succeeded', 'session succeeded');
  perform pg_temp.ok(pg_temp.jobs_of('email.send') = n_mail and pg_temp.jobs_of('pod.submit') = n_pod
                     and not exists (select 1 from public.pod_orders where order_id = od), 'no confirmation email, no POD job, no pod order');
  perform pg_temp.ok(exists (select 1 from public.shop_cart_items where cart_id = (select id from public.shop_carts where token_hash = pg_temp.h(2))), 'cart not cleared');
  perform pg_temp.ok(exists (select 1 from public.order_status_log where order_id = od and action = 'late_payment'), 'late payment logged');
  for i in 1 .. 3 loop
    again := pg_temp.settle(o2, 'pi_l108_2');
    perform pg_temp.ok(again->>'status' = 'review' and (again->>'replayed')::boolean and (again->>'exceptionOpened')::boolean
                       and again->>'paymentId' = got->>'paymentId' and again->>'receivableId' = got->>'receivableId' and again->>'orderId' = got->>'orderId',
                       'replayed late webhook returns the stored ids: ' || again::text);
  end loop;
  perform pg_temp.ok((select count(*) from public.payments) = n_pay + 1 and (select count(*) from public.receivables) = n_recv + 1
                     and (select count(*) from public.payment_exceptions where session_id = (o2->>'sessionId')::uuid) = 1
                     and not exists (select 1 from public.payment_exceptions where kind = 'settle_failed' and session_id = (o2->>'sessionId')::uuid),
                     'replays: still 1 payment, 1 receivable, only late_payment, no settle_failed');

  perform pg_temp.ok((select order_id from public.payment_sessions where id = (o2->>'sessionId')::uuid) = od, 'late session linked to the order');
  perform pg_temp.ok('order_not_open' = any (public.pod_send_hard_blockers(od)) and 'order_number_missing' = any (public.pod_send_hard_blockers(od)), 'POD gate blocks the late-paid order');
  perform pg_temp.refund_all(od, 'pi_l108_2', 'l108-r2');

  o3 := pg_temp.open_as(3, terms);
  od := pg_temp.close_unpaid(o3, 'cancelled', 'expired');
  n_pod := pg_temp.jobs_of('pod.submit');
  n_mail := pg_temp.jobs_of('email.send');
  got := pg_temp.settle(o3, 'pi_l108_3');
  perform pg_temp.ok(got->>'status' = 'review' and (select status from public.orders where id = od) = 'cancelled'
                     and exists (select 1 from public.payment_exceptions where kind = 'late_payment' and session_id = (o3->>'sessionId')::uuid and details->>'order_status' = 'cancelled')
                     and pg_temp.jobs_of('pod.submit') = n_pod and pg_temp.jobs_of('email.send') = n_mail, 'paid after a cancelled order: review, no promotion, no POD, no email');
  perform pg_temp.ok(public.receivable_due((select id from public.receivables where order_id = od)) = 0, 'cancelled order late payment: due 0');

  o4 := pg_temp.open_as(4, terms);
  od := pg_temp.close_unpaid(o4, 'failed', 'failed');
  got := pg_temp.settle(o4, 'pi_l108_4');
  perform pg_temp.ok(got->>'status' = 'review' and (got->>'exceptionOpened')::boolean and (select status from public.orders where id = od) = 'failed'
                     and (select state from public.shop_checkouts where id = (o4->>'checkoutId')::uuid) = 'failed'
                     and (select paid_at from public.shop_checkouts where id = (o4->>'checkoutId')::uuid) is null
                     and (select count(*) from public.payments where external_ref = 'pi_l108_4') = 1
                     and public.receivable_due((select id from public.receivables where order_id = od)) = 0, 'paid after a failed order: payment recorded, order and checkout stay failed');
  again := pg_temp.settle(o4, 'pi_l108_4');
  perform pg_temp.ok((again->>'replayed')::boolean and again->>'paymentId' = got->>'paymentId'
                     and not exists (select 1 from public.payment_exceptions where kind = 'settle_failed' and session_id = (o4->>'sessionId')::uuid)
                     and (select count(*) from public.payments where external_ref = 'pi_l108_4') = 1, 'failed: replay opens no settle_failed');

  perform pg_temp.refund_all(od, 'pi_l108_4', 'l108-r4');
  perform pg_temp.ok((select state from public.payment_sessions where id = (o4->>'sessionId')::uuid) = 'failed'
                     and exists (select 1 from public.payment_exceptions where kind = 'late_payment' and session_id = (o4->>'sessionId')::uuid
                                   and details->>'checkout_state' = 'failed' and details->>'order_status' = 'failed'), 'failed variant: session and exception details');

  o5 := pg_temp.open_as(5, terms);
  od := pg_temp.close_unpaid(o5, 'expired', 'expired');
  got := pg_temp.settle(o5, 'pi_l108_5a');
  again := pg_temp.settle(o5, 'pi_l108_5b');
  rid := (select id from public.receivables where order_id = od);
  perform pg_temp.ok(again->>'status' = 'review' and (select count(*) from public.payments where receivable_id = rid) = 2
                     and public.receivable_due(rid) = 0 and public.receivable_received(rid) = 2 * (o5->>'totalCents')::bigint
                     and (select count(*) from public.payment_exceptions where kind = 'duplicate_charge' and session_id = (o5->>'sessionId')::uuid) = 1
                     and (select status from public.orders where id = od) = 'expired'
                     and public.payment_receivable_money_open(rid)
                     and cardinality(public.pod_send_hard_blockers(od)) > 0, 'two refs after expiry: both recorded, duplicate_charge, order not promoted');

  perform pg_temp.expect(format($q$select public.payment_refund_request(%L, %L, 100, 'x', 'l108-blocked', (select p.id from public.profiles p join public.roles r on r.id = p.role_id where r.key = 'admin' and r.is_system and p.status = 'approved' limit 1))$q$,
                            rid, (select id from public.payments where receivable_id = rid and external_ref = 'pi_l108_5a')), 'receivable_money_exception_open');
  perform pg_temp.ok('order_not_open' = any (public.pod_send_hard_blockers(od)), 'POD gate blocks the double-paid expired order');

  o6 := pg_temp.open_as(6, terms);
  od := (select id from public.orders where checkout_id = (o6->>'checkoutId')::uuid);
  got := pg_temp.settle(o6, 'pi_l108_6', (o6->>'totalCents')::bigint - 1);
  perform pg_temp.ok(got->>'status' = 'review' and got->>'reason' = 'amount_mismatch'
                     and (select status from public.orders where id = od) = 'awaiting_payment' and (select number from public.orders where id = od) is null
                     and (select state from public.shop_checkouts where id = (o6->>'checkoutId')::uuid) = 'review'
                     and not exists (select 1 from public.payments where external_ref = 'pi_l108_6')
                     and exists (select 1 from public.payment_exceptions where kind = 'amount_mismatch' and session_id = (o6->>'sessionId')::uuid),
                     'amount mismatch: review, order awaiting, no number, no payment');
  got := pg_temp.settle(o6, 'pi_l108_6');
  perform pg_temp.ok(got->>'status' = 'settled' and (select status from public.orders where id = od) = 'confirmed' and (select number from public.orders where id = od) is not null
                     and (select count(*) from public.payments where external_ref = 'pi_l108_6') = 1
                     and not exists (select 1 from public.payment_exceptions where kind = 'amount_mismatch' and state = 'open' and session_id = (o6->>'sessionId')::uuid),
                     'retry with the right amount promotes from review and resolves the exception');

  o7 := pg_temp.open_as(7, terms);
  od := (select id from public.orders where checkout_id = (o7->>'checkoutId')::uuid);
  got := pg_temp.settle(o7, 'pi_l108_7', null, 'USD');
  perform pg_temp.ok(got->>'status' = 'review' and got->>'reason' = 'currency_mismatch'
                     and (select status from public.orders where id = od) = 'awaiting_payment' and (select number from public.orders where id = od) is null
                     and not exists (select 1 from public.payments where external_ref = 'pi_l108_7'), 'facts currency mismatch: review, no promotion');

  o8 := pg_temp.open_as(8, terms);
  od := (select id from public.orders where checkout_id = (o8->>'checkoutId')::uuid);
  perform set_config('session_replication_role', 'replica', true);
  update public.orders set currency = 'USD' where id = od;
  perform set_config('session_replication_role', 'origin', true);
  got := pg_temp.settle(o8, 'pi_l108_8');
  perform pg_temp.ok(got->>'status' = 'review' and got->>'reason' = 'currency_mismatch'
                     and (select status from public.orders where id = od) = 'awaiting_payment' and (select number from public.orders where id = od) is null
                     and not exists (select 1 from public.payments where external_ref = 'pi_l108_8')
                     and not exists (select 1 from public.receivables where order_id = od), 'order currency differs from the checkout: review, no promotion, no money recorded');

  o9 := pg_temp.open_as(9, terms);
  od := (select id from public.orders where checkout_id = (o9->>'checkoutId')::uuid);
  perform set_config('session_replication_role', 'replica', true);
  update public.order_items set unit_price_cents = unit_price_cents + 1 where order_id = od;
  perform set_config('session_replication_role', 'origin', true);
  got := pg_temp.settle(o9, 'pi_l108_9');
  perform pg_temp.ok(got->>'status' = 'review' and got->>'reason' = 'settle_total_mismatch'
                     and (select status from public.orders where id = od) = 'awaiting_payment' and (select number from public.orders where id = od) is null
                     and not exists (select 1 from public.payments where external_ref = 'pi_l108_9')
                     and (select state from public.shop_checkouts where id = (o9->>'checkoutId')::uuid) = 'review', 'order total differs from the checkout: review, order stays awaiting');

  o10 := pg_temp.open_as(10, terms);
  od := (select id from public.orders where checkout_id = (o10->>'checkoutId')::uuid);
  update public.shop_settings set order_before_payment_enabled = false;
  got := pg_temp.settle(o10, 'pi_l108_10');
  perform pg_temp.ok(got->>'status' = 'settled' and (select status from public.orders where id = od) = 'confirmed' and (select number from public.orders where id = od) is not null,
                     'flag off: an already awaiting order is still promoted (data driven)');

  o11 := pg_temp.open_as(11, terms);
  perform pg_temp.ok(not exists (select 1 from public.orders where checkout_id = (o11->>'checkoutId')::uuid), 'flag off: begin creates no order');
  select count(*) into n_cust from public.customers;
  select count(*) into n_recv from public.receivables;
  select count(*) into n_pay from public.payments;
  select last_value into seq0 from public.order_number_seq;
  got := pg_temp.settle(o11, 'pi_l108_11');
  od := (got->>'orderId')::uuid;
  perform pg_temp.ok(got->>'status' = 'settled' and (got->>'replayed')::boolean is false and od is not null, 'legacy settle answers settled: ' || got::text);
  perform pg_temp.ok((select status from public.orders where id = od) = 'confirmed' and (select number from public.orders where id = od) is not null
                     and (select checkout_id from public.orders where id = od) is null and (select channel from public.orders where id = od) = 'site'
                     and (select payment_terms from public.orders where id = od) = 'prepaid', 'legacy order is created confirmed and numbered');
  perform pg_temp.ok((select count(*) from public.customers) = n_cust + 1 and (select count(*) from public.receivables) = n_recv + 1
                     and (select count(*) from public.payments) = n_pay + 1 and (select last_value from public.order_number_seq) = seq0 + 1
                     and (select base_cents from public.receivables where order_id = od) = (o11->>'totalCents')::bigint, 'legacy: one customer, receivable, payment, number');
  perform pg_temp.ok(exists (select 1 from public.order_status_log where order_id = od and action = 'confirmed' and from_status is null and to_status = 'confirmed'), 'legacy log row unchanged');
  again := pg_temp.settle(o11, 'pi_l108_11');
  perform pg_temp.ok((again->>'replayed')::boolean and again->>'orderId' = od::text and again->>'paymentId' = got->>'paymentId'
                     and (select count(*) from public.payments) = n_pay + 1, 'legacy replay returns the same ids');

  update public.shop_settings set order_before_payment_enabled = true;
  o12 := pg_temp.open_as(12, terms);
  od := (select id from public.orders where checkout_id = (o12->>'checkoutId')::uuid);
  update public.orders set status = 'confirmed', confirmed_at = now() where id = od;
  perform pg_temp.ok((select number from public.orders where id = od) is not null, 'setup: forced confirmed order has a number');
  update public.shop_checkouts set state = 'expired' where id = (o12->>'checkoutId')::uuid;
  got := pg_temp.settle(o12, 'pi_l108_12');
  perform pg_temp.ok(got->>'status' = 'review' and got->>'reason' = 'settle_order_state'
                     and not exists (select 1 from public.payments where external_ref = 'pi_l108_12')
                     and not exists (select 1 from public.receivables where order_id = od), 'late path refuses a confirmed order: review, nothing recorded');

  o13 := pg_temp.open_as(13, terms);
  od := (select id from public.orders where checkout_id = (o13->>'checkoutId')::uuid);
  perform pg_temp.ok(exists (select 1 from public.order_charges where order_id = od and kind = 'shipping'), 'setup: order has a shipping charge');
  perform set_config('session_replication_role', 'replica', true);
  update public.order_charges set kind = 'tax', label = 'Imposto' where order_id = od and kind = 'shipping';
  perform set_config('session_replication_role', 'origin', true);
  got := pg_temp.settle(o13, 'pi_l108_13');
  perform pg_temp.ok(got->>'status' = 'review' and got->>'reason' = 'settle_total_mismatch'
                     and (select status from public.orders where id = od) = 'awaiting_payment', 'swapped charge kind with the same sum is a mismatch');

  perform pg_temp.ok(has_function_privilege('service_role', 'public.shop_checkout_settle(uuid, uuid, jsonb)', 'execute')
                     and not has_function_privilege('authenticated', 'public.shop_checkout_settle(uuid, uuid, jsonb)', 'execute')
                     and not has_function_privilege('anon', 'public.shop_checkout_settle(uuid, uuid, jsonb)', 'execute'), 'ACL kept');
end $$;

rollback;
