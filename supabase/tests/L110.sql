-- Usage: docker exec -i supabase_db_memoria-print psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 < supabase/tests/L110.sql   (rolls back; ISOLATED/LOCAL DATABASE ONLY, superuser)
-- Needs migrations up to 20270223000600, the seeded PT market, the gelato provider and 3 active authorial variants.
-- Covers: checkout PII scrub in shop_orders_unpaid_scrub (placeholders, scrubbed_at, idempotent), untouched paid/review/late-payment/young/awaiting checkouts,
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
  for i in 1 .. 7 loop
    acc := acc || pg_temp.account(i);
    perform pg_temp.cart(i, pt, acc[i], v[1 + i % 2], 1 + i % 2);
  end loop;

  o1 := pg_temp.open_as(1, terms);
  o2 := pg_temp.open_as(2, terms);
  o3 := pg_temp.open_as(3, terms);
  o4 := pg_temp.open_as(4, terms);
  o5 := pg_temp.open_as(5, terms);
  o6 := pg_temp.open_as(6, terms);
  o7 := pg_temp.open_as(7, terms);
  perform set_config('session_replication_role', 'replica', true);
  update public.shop_checkouts set customer_phone = '+351912345678', client_ip_hash = decode(repeat('ab', 32), 'hex')
   where id in ((o1->>'checkoutId')::uuid, (o2->>'checkoutId')::uuid);
  perform set_config('session_replication_role', 'origin', true);

  perform public.shop_checkout_expire_one((o1->>'checkoutId')::uuid);
  update public.payment_sessions set state = 'failed' where id = (o2->>'sessionId')::uuid;
  update public.shop_checkouts set state = 'failed' where id = (o2->>'checkoutId')::uuid;
  perform public.shop_checkout_expire_one((o3->>'checkoutId')::uuid);
  got := pg_temp.settle(o3, 'pi_l110_3');
  perform pg_temp.ok(got->>'status' = 'review', 'setup: late payment on o3');
  got := pg_temp.settle(o4, 'pi_l110_4');
  perform pg_temp.ok(got->>'status' = 'settled', 'setup: o4 paid');
  got := pg_temp.settle(o5, 'pi_l110_5', (o5->>'totalCents')::bigint - 1);
  perform pg_temp.ok(got->>'reason' = 'amount_mismatch', 'setup: o5 in review');
  perform public.shop_checkout_expire_one((o6->>'checkoutId')::uuid);

  perform pg_temp.expect(format($q$update public.shop_checkouts set customer_email = 'x@example.com' where id = %L$q$, o1->>'checkoutId'), 'checkout_immutable');
  perform pg_temp.expect(format($q$update public.shop_checkouts set scrubbed_at = now() where id = %L$q$, o1->>'checkoutId'), 'checkout_immutable');
  perform set_config('app.checkout_scrub', '1', true);
  perform pg_temp.expect(format($q$update public.shop_checkouts set customer_email = 'x@example.com', scrubbed_at = now() where id = %L$q$, o1->>'checkoutId'), 'checkout_immutable');
  perform pg_temp.expect(format($q$update public.shop_checkouts set customer_email = 'redacted+' || id::text || '@invalid', customer_name = '-', customer_phone = null,
      client_ip_hash = null, ship_to = jsonb_build_object('country', 'PT'), scrubbed_at = now(), locale = 'en' where id = %L$q$, o1->>'checkoutId'), 'checkout_immutable');
  perform pg_temp.expect(format($q$update public.shop_checkouts set customer_email = 'redacted+' || id::text || '@invalid', customer_name = '-', customer_phone = null,
      client_ip_hash = null, ship_to = jsonb_build_object('country', 'PT'), scrubbed_at = now() where id = %L$q$, o4->>'checkoutId'), 'checkout_immutable');
  perform pg_temp.expect(format($q$update public.shop_checkouts set customer_email = 'redacted+' || id::text || '@invalid', customer_name = '-', customer_phone = null,
      client_ip_hash = null, ship_to = jsonb_build_object('country', 'PT'), scrubbed_at = now() where id = %L$q$, o5->>'checkoutId'), 'checkout_immutable');
  perform set_config('app.checkout_scrub', '0', true);

  perform set_config('session_replication_role', 'replica', true);
  update public.orders set cancelled_at = now() - interval '100 days'
   where checkout_id in ((o1->>'checkoutId')::uuid, (o2->>'checkoutId')::uuid, (o3->>'checkoutId')::uuid);
  update public.orders set cancelled_at = now() - interval '5 days' where checkout_id = (o6->>'checkoutId')::uuid;
  perform set_config('session_replication_role', 'origin', true);

  n := public.shop_orders_unpaid_scrub(200);
  perform pg_temp.ok(n = 2, 'scrub processed exactly the two eligible orders: ' || n);
  for ck in select (x->>'checkoutId')::uuid from unnest(array[o1, o2]) x loop
    perform pg_temp.ok((select k.customer_email = 'redacted+' || k.id::text || '@invalid' and k.customer_name = '-' and k.customer_phone is null
                               and k.client_ip_hash is null and k.ship_to = '{"country":"PT"}'::jsonb and k.scrubbed_at is not null
                          from public.shop_checkouts k where k.id = ck)
                       and (select delivery_address is null and notes is null from public.orders where checkout_id = ck), 'eligible checkout and order scrubbed');
  end loop;
  perform pg_temp.ok((select state from public.shop_checkouts where id = (o1->>'checkoutId')::uuid) = 'expired'
                     and (select state from public.shop_checkouts where id = (o2->>'checkoutId')::uuid) = 'failed'
                     and (select total_cents from public.shop_checkouts where id = (o1->>'checkoutId')::uuid) = (o1->>'totalCents')::bigint, 'state and totals kept');
  for ck in select (x->>'checkoutId')::uuid from unnest(array[o3, o4, o5, o6, o7]) x loop
    perform pg_temp.ok((select scrubbed_at is null and customer_email like 'l110-%' and customer_name <> '-' from public.shop_checkouts where id = ck), 'ineligible checkout untouched');
  end loop;
  select scrubbed_at into ts from public.shop_checkouts where id = (o1->>'checkoutId')::uuid;
  n := public.shop_orders_unpaid_scrub(200);
  perform pg_temp.ok(n = 0
                     and (select scrubbed_at from public.shop_checkouts where id = (o1->>'checkoutId')::uuid) = ts, 'second run is a no-op');
  perform pg_temp.expect(format($q$update public.shop_checkouts set customer_email = 'x@example.com' where id = %L$q$, o1->>'checkoutId'), 'checkout_immutable');

  perform set_config('session_replication_role', 'replica', true);
  update public.orders set cancelled_at = now() - interval '100 days' where checkout_id = (o6->>'checkoutId')::uuid;
  perform set_config('session_replication_role', 'origin', true);
  n := public.shop_orders_unpaid_scrub(200);
  perform pg_temp.ok(n = 1 and (select scrubbed_at is not null from public.shop_checkouts where id = (o6->>'checkoutId')::uuid),
                     'an order that ages past 90 days is scrubbed later');
  perform set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform set_config('app.checkout_scrub', '1', true);
  perform pg_temp.expect(format($q$update public.shop_checkouts set customer_email = 'redacted+' || id::text || '@invalid', customer_name = '-', customer_phone = null,
      client_ip_hash = null, ship_to = jsonb_build_object('country', 'PT'), scrubbed_at = now() where id = %L$q$, o7->>'checkoutId'), 'permission denied');
  reset role;
  perform set_config('request.jwt.claims', '', true);
  perform set_config('app.checkout_scrub', '0', true);
  perform public.shop_checkout_expire_one((o7->>'checkoutId')::uuid);
  perform set_config('app.checkout_scrub', '1', true);
  perform pg_temp.expect(format($q$update public.shop_checkouts set customer_email = 'redacted+' || id::text || '@invalid', customer_name = '-', customer_phone = null,
      client_ip_hash = null, ship_to = jsonb_build_object('country', 'PT'), scrubbed_at = now(), total_cents = total_cents + 1 where id = %L$q$, o7->>'checkoutId'), 'checkout_immutable');
  perform pg_temp.expect(format($q$update public.shop_checkouts set customer_email = 'redacted+' || id::text || '@invalid', customer_name = '-', customer_phone = null,
      client_ip_hash = null, ship_to = jsonb_build_object('country', 'PT'), scrubbed_at = now(), lines = '[]'::jsonb where id = %L$q$, o7->>'checkoutId'), 'checkout_immutable');
  perform set_config('app.checkout_scrub', '0', true);
  perform pg_temp.ok(not has_function_privilege('anon', 'public.shop_orders_unpaid_scrub(int, interval)', 'execute')
                     and not has_function_privilege('authenticated', 'public.shop_orders_unpaid_scrub(int, interval)', 'execute')
                     and not has_function_privilege('anon', 'public.shop_checkout_expire_checked(uuid)', 'execute')
                     and not has_function_privilege('authenticated', 'public.shop_checkout_expire_checked(uuid)', 'execute')
                     and not has_function_privilege('anon', 'public.shop_checkout_review_resolve(uuid, text)', 'execute')
                     and not has_function_privilege('anon', 'public.shop_checkout_review_list(int)', 'execute')
                     and not has_function_privilege('anon', 'public.shop_checkouts_expire_candidates(int, int)', 'execute')
                     and not has_function_privilege('authenticated', 'public.shop_checkouts_expire_candidates(int, int)', 'execute')
                     and not has_function_privilege('anon', 'public.shop_checkout_pii_scrub(uuid)', 'execute')
                     and not has_function_privilege('authenticated', 'public.shop_checkout_pii_scrub(uuid)', 'execute')
                     and not has_function_privilege('service_role', 'public.shop_checkout_pii_scrub(uuid)', 'execute'), 'ACL of the new functions');

  a8 := pg_temp.account(8);
  update public.customer_sessions set step_up_at = now() where account_id = a8;
  perform pg_temp.cart(20, pt, a8, v[1], 1);
  e3 := pg_temp.open_for(8, 20, terms);
  got := pg_temp.settle(e3, 'pi_l110_e3', (e3->>'totalCents')::bigint - 1);
  perform pg_temp.ok(got->>'reason' = 'amount_mismatch', 'setup: e3 in review');
  perform pg_temp.pair(a8, terms, v[1], 'e1', 'awaiting_payment');
  perform pg_temp.pair(a8, terms, v[2], 'e2', 'expired');
  update public.shop_checkouts set state = 'expired' where idempotency_key = 'l110-pair-e2';
  er := public.customer_account_erase(pg_temp.h(208), 'l110-8@example.com', pg_temp.h(99));
  perform pg_temp.ok(er->>'status' = 'ok' and not exists (select 1 from public.customer_accounts where id = a8), 'erasure succeeded: ' || er::text);
  for ck in select c.id from public.shop_checkouts c where c.idempotency_key in ('l110-pair-e1', 'l110-pair-e2') loop
    perform pg_temp.ok((select k.scrubbed_at is not null and k.customer_name = '-' and k.customer_email like 'redacted+%' and k.state in ('expired', 'failed')
                          from public.shop_checkouts k where k.id = ck)
                       and (select delivery_address is null and status in ('expired', 'failed') from public.orders where checkout_id = ck), 'unpaid checkout and order scrubbed by the erasure');
  end loop;
  perform pg_temp.ok((select o.status from public.orders o join public.shop_checkouts c on c.id = o.checkout_id where c.idempotency_key = 'l110-pair-e1') = 'expired', 'the live awaiting order was closed, not left behind');
  perform pg_temp.ok((select scrubbed_at is null and customer_name <> '-' from public.shop_checkouts where id = (e3->>'checkoutId')::uuid)
                     and (select delivery_address is not null from public.orders where checkout_id = (e3->>'checkoutId')::uuid), 'a review checkout keeps the existing erasure behaviour');
end $$;

rollback;
