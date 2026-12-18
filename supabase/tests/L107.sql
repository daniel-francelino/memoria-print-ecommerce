-- Usage: docker exec -i supabase_db_memoria-print psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 < supabase/tests/L107.sql   (rolls back; ISOLATED/LOCAL DATABASE ONLY, superuser)
-- Needs migrations up to 20270223000300, the seeded PT market, the gelato provider and 3 active authorial variants.
-- Covers: shop_checkout_begin with the order_before_payment flag off (no order, ttl untouched) and on (one checkout + one awaiting order, no customer,
-- receivable, payment or number, shipping fields and cost row equal to the checkout, log row, 1435 minute cap), same-idem replay, supersede of the old pair,
-- per-account limit, rollback of the checkout when the order insert fails, shop_checkout_view orderState.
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

create function pg_temp.h(p_n int) returns bytea
language sql immutable as $$
  select decode(lpad(to_hex(p_n), 2, '0') || repeat('a7', 31), 'hex')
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
  insert into public.customer_accounts (email_norm) values ('l107-' || p_n || '@example.com') returning id into v;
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

create function pg_temp.begin_as(p_account int, p_cart int, p_idem text, p_first text, p_terms uuid) returns jsonb
language sql as $$
  select public.shop_checkout_begin_account(
    pg_temp.h(200 + p_account), pg_temp.h(p_cart),
    (select c.revision from public.shop_carts c where c.token_hash = pg_temp.h(p_cart)), p_idem,
    jsonb_build_object('firstName', p_first, 'lastName', 'Silva', 'line1', 'Rua 1', 'city', 'Lisboa', 'postalCode', '1000-001', 'country', 'PT'),
    jsonb_build_object('email', 'l107-' || p_account || '@example.com'), p_terms, true, null, 'std'::text, null::bigint)
$$;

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
      'l107-pair@example.pt', 'Ana', 'pt-PT', p_terms, now(), 'l107-pair-' || p_tag, now() + interval '2 hours', p_account,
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

do $$
declare
  pt uuid := (select id from public.markets where country_code = 'PT');
  v uuid[];
  a1 uuid;
  a2 uuid;
  terms uuid;
  got jsonb;
  again jsonb;
  ck uuid;
  ck2 uuid;
  od uuid;
  od2 uuid;
  n_cust bigint;
  n_recv bigint;
  n_pay bigint;
  n_orders bigint;
  seq0 bigint;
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
         weekly_order_cap_active = false, order_before_payment_enabled = false;
  for i in 1 .. 2 loop
    perform pg_temp.mk(v[i], 'uid-l107-' || i);
    perform pg_temp.price(pt, v[i], 2000 + i * 100);
  end loop;
  insert into public.legal_document_versions (kind, locale, version_label, content_hash)
  values ('terms', 'pt-PT', 'l107-v1', repeat('a', 64)) returning id into terms;

  a1 := pg_temp.account(1);
  a2 := pg_temp.account(2);
  perform pg_temp.cart(1, pt, a1, v[1], 2);
  perform pg_temp.cart(2, pt, a2, v[2], 1);

  select count(*) into n_cust from public.customers;
  select count(*) into n_recv from public.receivables;
  select count(*) into n_pay from public.payments;
  select count(*) into n_orders from public.orders;
  select last_value into seq0 from public.order_number_seq;

  got := pg_temp.begin_as(1, 1, 'l107-off', 'Ana', terms);
  perform pg_temp.ok(got->>'status' = 'ok', 'flag off begin ok: ' || got::text);
  ck := (got->>'checkoutId')::uuid;
  perform pg_temp.ok(not exists (select 1 from public.orders where checkout_id = ck), 'flag off creates no order');
  perform pg_temp.ok(got->>'orderState' is null and got ? 'orderState', 'flag off view orderState null');
  perform pg_temp.ok((select expires_at from public.shop_checkouts where id = ck) = now() + interval '1440 minutes', 'flag off keeps the configured ttl');
  perform pg_temp.ok((select count(*) from public.orders) = n_orders, 'flag off creates no orders at all');

  update public.shop_settings set order_before_payment_enabled = true;
  got := pg_temp.begin_as(1, 1, 'l107-legacy', 'Ana', terms);
  perform pg_temp.ok((got->>'replayed')::boolean and got->>'checkoutId' = ck::text and got->>'orderState' is null
                     and not exists (select 1 from public.orders where checkout_id = ck), 'checkout predating the flag is reused and stays legacy');
  got := pg_temp.begin_as(1, 1, 'l107-on', 'Ines', terms);
  perform pg_temp.ok(got->>'status' = 'ok' and (got->>'replayed')::boolean is false, 'flag on begin ok: ' || got::text);
  ck2 := (got->>'checkoutId')::uuid;
  perform pg_temp.ok((select state from public.shop_checkouts where id = ck) = 'expired', 'flag off checkout superseded');
  perform pg_temp.ok(not exists (select 1 from public.orders where checkout_id = ck), 'superseded legacy checkout still has no order');
  perform pg_temp.ok((select count(*) from public.orders where checkout_id = ck2) = 1, 'exactly one order for the checkout');
  select id into od from public.orders where checkout_id = ck2;
  perform pg_temp.ok((select status from public.orders where id = od) = 'awaiting_payment', 'awaiting status');
  perform pg_temp.ok((select number from public.orders where id = od) is null and (select customer_id from public.orders where id = od) is null
                     and (select confirmed_at from public.orders where id = od) is null, 'no number, no customer, not confirmed');
  perform pg_temp.ok((select count(*) from public.customers) = n_cust, '0 customers created');
  perform pg_temp.ok((select count(*) from public.receivables) = n_recv and (select count(*) from public.payments) = n_pay, '0 receivables and 0 payments');
  perform pg_temp.ok(not exists (select 1 from public.order_item_cost_estimates e join public.order_items i on i.id = e.order_item_id where i.order_id = od), '0 cost estimates');
  perform pg_temp.ok((select last_value from public.order_number_seq) = seq0, 'sequence untouched');
  perform pg_temp.ok((select count(*) from public.orders) = n_orders + 1, 'one order in total');
  perform pg_temp.ok(exists (select 1 from public.order_status_log where order_id = od and action = 'awaiting_payment' and to_status = 'awaiting_payment'), 'log row');
  perform pg_temp.ok((select t.agreed_cents from public.order_totals t where t.order_id = od) = (select total_cents from public.shop_checkouts where id = ck2), 'agreed equals checkout total');
  perform pg_temp.ok((select count(*) from public.order_items where order_id = od) = 1
                     and (select quantity from public.order_items where order_id = od) = 2, 'lines from the checkout');
  perform pg_temp.ok((select shipping_cents from public.shop_checkouts where id = ck2) > 0
                     and (select amount_cents from public.order_charges where order_id = od and kind = 'shipping')
                     = (select shipping_cents from public.shop_checkouts where id = ck2), 'shipping above 0 equals the order charge');
  perform pg_temp.ok((select shipment_method from public.orders where id = od) is not null
                     and (select shipment_method from public.orders where id = od) = (select shipment_method from public.shop_checkouts where id = ck2)
                     and (select shipment_price_cents from public.orders where id = od) = (select shipping_cents from public.shop_checkouts where id = ck2)
                     and (select shipment_eta_min_days from public.orders where id = od) is not distinct from (select shipping_eta_min from public.shop_checkouts where id = ck2)
                     and (select shipment_eta_max_days from public.orders where id = od) is not distinct from (select shipping_eta_max from public.shop_checkouts where id = ck2)
                     and (select shipment_options from public.orders where id = od) is not distinct from (select shipping_options from public.shop_checkouts where id = ck2),
                     'shipment fields equal the checkout');
  perform pg_temp.ok((select expires_at from public.shop_checkouts where id = ck2) = now() + interval '1435 minutes', 'expiry is least(ttl, 1435) minutes');
  perform pg_temp.ok(got->>'orderState' = 'awaiting_payment' and not (got ? 'publicCode') and not (got ? 'public_code'), 'view has orderState and no public code');
  perform pg_temp.ok(not (got::text ~* 'public'), 'view exposes nothing public-code like');

  again := pg_temp.begin_as(1, 1, 'l107-on', 'Ines', terms);
  perform pg_temp.ok((again->>'replayed')::boolean and again->>'checkoutId' = got->>'checkoutId' and again->>'orderState' = 'awaiting_payment', 'same idem returns the same pair');
  perform pg_temp.ok((select count(*) from public.orders where checkout_id = ck2) = 1 and (select count(*) from public.orders) = n_orders + 1, 'replay created no second order');

  again := pg_temp.begin_as(1, 1, 'l107-on-other', 'Ines', terms);
  perform pg_temp.ok((again->>'replayed')::boolean and again->>'checkoutId' = got->>'checkoutId', 'same request with another key reuses the live pair');
  again := pg_temp.begin_as(1, 1, 'l107-on-new', 'Beatriz', terms);
  perform pg_temp.ok((again->>'replayed')::boolean is false and again->>'checkoutId' <> got->>'checkoutId', 'changed request opens a new pair');
  perform pg_temp.ok((select state from public.shop_checkouts where id = ck2) = 'expired', 'old checkout expired');
  perform pg_temp.ok((select status from public.orders where id = od) = 'expired' and (select cancel_reason from public.orders where id = od) = 'payment_expired'
                     and (select cancelled_at from public.orders where id = od) is not null and (select number from public.orders where id = od) is null, 'old order expired, no number');
  perform pg_temp.ok(exists (select 1 from public.order_status_log where order_id = od and from_status = 'awaiting_payment' and to_status = 'expired'), 'expiry logged');
  select o.id into od2 from public.orders o where o.checkout_id = (again->>'checkoutId')::uuid;
  perform pg_temp.ok((select status from public.orders where id = od2) = 'awaiting_payment', 'new order awaiting');
  perform pg_temp.ok((select count(*) from public.orders o join public.shop_checkouts c on c.id = o.checkout_id
                       where c.cart_id = (select id from public.shop_carts where token_hash = pg_temp.h(1)) and o.status = 'awaiting_payment') = 1, 'one live pair per cart');
  perform pg_temp.ok((select last_value from public.order_number_seq) = seq0, 'sequence untouched after supersede');

  update public.shop_settings set checkout_ttl_minutes = 45;
  again := pg_temp.begin_as(1, 1, 'l107-on-ttl', 'Carla', terms);
  perform pg_temp.ok((select expires_at from public.shop_checkouts where id = (again->>'checkoutId')::uuid) = now() + interval '45 minutes', 'short ttl untouched');
  update public.shop_settings set checkout_ttl_minutes = 1440;

  for i in 1 .. 5 loop
    perform pg_temp.pair(a2, terms, v[1], 'a2-' || i, 'awaiting_payment');
  end loop;
  perform pg_temp.expect(format($q$select pg_temp.begin_as(2, 2, 'l107-lim', 'Ana', %L)$q$, terms), 'awaiting_limit');
  perform pg_temp.ok(not exists (select 1 from public.shop_checkouts where idempotency_key = 'l107-lim'), 'limit raised before the checkout insert');
  update public.orders set status = 'expired', cancelled_at = now(), cancel_reason = 'payment_expired'
   where id = (select o.id from public.orders o join public.shop_checkouts c on c.id = o.checkout_id where c.idempotency_key = 'l107-pair-a2-1');
  got := pg_temp.begin_as(2, 2, 'l107-lim', 'Ana', terms);
  perform pg_temp.ok(got->>'orderState' = 'awaiting_payment', 'expired orders are not counted');
  again := pg_temp.begin_as(2, 2, 'l107-lim2', 'Bia', terms);
  perform pg_temp.ok(again->>'orderState' = 'awaiting_payment' and (select status from public.orders o join public.shop_checkouts c on c.id = o.checkout_id
                      where c.idempotency_key = 'l107-lim') = 'expired', 'own superseded pair is not counted against the limit');
  perform pg_temp.ok((select count(*) from public.orders o join public.shop_checkouts c on c.id = o.checkout_id
                       where c.account_id = a2 and o.status = 'awaiting_payment') = 5, 'never more than 5 live awaiting orders');
end $$;

create function public.l107_skew() returns trigger
language plpgsql as $$
begin
  new.unit_price_cents := new.unit_price_cents + 1;
  return new;
end $$;

do $$
declare
  terms uuid := (select id from public.legal_document_versions where version_label = 'l107-v1');
  cart1 uuid := (select id from public.shop_carts where token_hash = pg_temp.h(1));
  live_ck uuid;
  live_od uuid;
  live_ps uuid;
  got jsonb;
  n_ck bigint;
  n_ord bigint;
begin
  select id into live_ck from public.shop_checkouts where cart_id = cart1 and state in ('created', 'awaiting_payment');
  select id into live_od from public.orders where checkout_id = live_ck;
  select id into live_ps from public.payment_sessions where checkout_id = live_ck and kind = 'checkout';
  perform pg_temp.ok(live_od is not null and (select status from public.orders where id = live_od) = 'awaiting_payment', 'fixture: live awaiting pair on cart 1');

  update public.shop_settings set weekly_order_cap_active = true, weekly_order_cap = 1;
  got := pg_temp.begin_as(1, 1, 'l107-cap', 'Eva', terms);
  perform pg_temp.ok(got->>'status' = 'cap_reached', 'cap reached answer: ' || got::text);
  perform pg_temp.ok((select state from public.shop_checkouts where id = live_ck) in ('created', 'awaiting_payment')
                     and (select status from public.orders where id = live_od) = 'awaiting_payment'
                     and (select state from public.payment_sessions where id = live_ps) in ('created', 'open'),
                     'cap_reached leaves the live checkout, session and order untouched');
  perform pg_temp.ok(not exists (select 1 from public.shop_checkouts where idempotency_key = 'l107-cap'), 'cap_reached creates nothing');
  update public.shop_settings set weekly_order_cap_active = false, weekly_order_cap = null;

  perform set_config('session_replication_role', 'replica', true);
  update public.payment_sessions set state = 'processing', external_id = 'cs_l107_proc' where id = live_ps;
  perform set_config('session_replication_role', 'origin', true);
  perform pg_temp.expect(format($q$select pg_temp.begin_as(1, 1, 'l107-proc', 'Eva', %L)$q$, terms), 'checkout_in_progress');
  perform pg_temp.ok((select status from public.orders where id = live_od) = 'awaiting_payment'
                     and (select state from public.payment_sessions where id = live_ps) = 'processing', 'processing session protected, order untouched');
  perform set_config('session_replication_role', 'replica', true);
  update public.payment_sessions set state = 'created', external_id = null where id = live_ps;
  perform set_config('session_replication_role', 'origin', true);

  select count(*) into n_ck from public.shop_checkouts;
  select count(*) into n_ord from public.orders;
  create trigger l107_skew_trg before insert on public.order_items for each row execute function public.l107_skew();
  perform pg_temp.expect(format($q$select pg_temp.begin_as(1, 1, 'l107-skew', 'Eva', %L)$q$, terms), 'checkout_blocked');
  drop trigger l107_skew_trg on public.order_items;
  perform pg_temp.ok((select count(*) from public.shop_checkouts) = n_ck and (select count(*) from public.orders) = n_ord
                     and (select status from public.orders where id = live_od) = 'awaiting_payment'
                     and (select state from public.shop_checkouts where id = live_ck) in ('created', 'awaiting_payment'),
                     'agreed mismatch rolls back everything including the supersede');

  update public.shop_settings set order_before_payment_enabled = false;
  got := pg_temp.begin_as(1, 1, 'l107-fo-same', 'Carla', terms);
  perform pg_temp.ok((got->>'replayed')::boolean and got->>'checkoutId' = live_ck::text and got->>'orderState' = 'awaiting_payment',
                     'flag off still reuses the live awaiting pair');
  got := pg_temp.begin_as(1, 1, 'l107-fo-new', 'Fran', terms);
  perform pg_temp.ok((got->>'replayed')::boolean is false and got->>'orderState' is null
                     and not exists (select 1 from public.orders where checkout_id = (got->>'checkoutId')::uuid), 'flag off new checkout has no order');
  perform pg_temp.ok((select status from public.orders where id = live_od) = 'expired' and (select cancel_reason from public.orders where id = live_od) = 'payment_expired'
                     and (select state from public.shop_checkouts where id = live_ck) = 'expired', 'flag off begin still expires the old awaiting order');
  perform pg_temp.ok((select expires_at from public.shop_checkouts where id = (got->>'checkoutId')::uuid) = now() + interval '1440 minutes', 'flag off ttl uncapped');
  update public.shop_settings set order_before_payment_enabled = true;

  perform pg_temp.ok(not has_function_privilege('anon', 'public.shop_checkout_view(uuid)', 'execute')
                     and not has_function_privilege('authenticated', 'public.shop_checkout_view(uuid)', 'execute')
                     and not has_function_privilege('service_role', 'public.shop_checkout_view(uuid)', 'execute')
                     and not has_function_privilege('anon', 'public.orders_shipping_snapshot()', 'execute')
                     and not has_function_privilege('authenticated', 'public.orders_shipping_snapshot()', 'execute')
                     and not has_function_privilege('service_role', 'public.orders_shipping_snapshot()', 'execute'), 'ACLs of view and snapshot');
end $$;

create function public.l107_fail() returns trigger
language plpgsql as $$
begin
  raise exception 'l107_boom';
end $$;

do $$
declare
  terms uuid := (select id from public.legal_document_versions where version_label = 'l107-v1');
  a1 uuid := (select id from public.customer_accounts where email_norm = 'l107-1@example.com');
  n_ck bigint;
  n_ord bigint;
  n_ps bigint;
begin
  select count(*) into n_ck from public.shop_checkouts;
  select count(*) into n_ord from public.orders;
  select count(*) into n_ps from public.payment_sessions;
  create trigger l107_fail_trg before insert on public.orders for each row execute function public.l107_fail();
  perform pg_temp.expect(format($q$select pg_temp.begin_as(1, 1, 'l107-boom', 'Dora', %L)$q$, terms), 'l107_boom');
  drop trigger l107_fail_trg on public.orders;
  perform pg_temp.ok((select count(*) from public.shop_checkouts) = n_ck and (select count(*) from public.orders) = n_ord
                     and (select count(*) from public.payment_sessions) = n_ps, 'failed order insert leaves no checkout, session or order');
  perform pg_temp.ok(not exists (select 1 from public.shop_checkouts where idempotency_key = 'l107-boom'), 'checkout rolled back');
  perform pg_temp.ok(not has_function_privilege('service_role', 'public.shop_checkout_begin(bytea, int, text, jsonb, jsonb, uuid, boolean, bytea, text, bigint)', 'execute')
                     and not has_function_privilege('anon', 'public.shop_checkout_order_payload(public.shop_checkouts)', 'execute')
                     and not has_function_privilege('service_role', 'public.shop_checkout_order_payload(public.shop_checkouts)', 'execute'), 'ACL kept');
end $$;

rollback;
