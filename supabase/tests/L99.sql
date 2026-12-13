-- Usage: docker exec -i supabase_db_memoria-print psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 < supabase/tests/L99.sql   (rolls back; ISOLATED/LOCAL DATABASE ONLY, superuser)
-- Needs migrations up to 20270212000200, the seeded PT market, the gelato provider and 5 active authorial variants.
-- Covers: account binding of shop_checkouts (trigger), shop_checkout_begin_account (session, cart ownership, e-mail override, replay, other account),
-- settle on an account checkout, account reads (account match, legacy e-mail match, account precedence), erasure detach, claim blocked by a live checkout (awaiting_payment past expiry, both carts, survivor account cart), handle-only claim, lowered max quantity, counters, grants.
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
     quoted_at, environment, source)
  values (l, p_variant, 'gelato', p_uid, 'PT', 'EUR', 1000, 500, now() - interval '1 minute', 'production', 'provider');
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
  insert into public.customer_accounts (email_norm) values ('l99-' || p_n || '@example.com') returning id into v;
  insert into public.customer_sessions (account_id, token_hash, method, idle_expires_at, expires_at)
  values (v, pg_temp.h(200 + p_n), 'email_code', now() + interval '1 day', now() + interval '2 days');
  return v;
end $$;

create function pg_temp.cart(p_n int, p_market uuid, p_country text, p_lines jsonb, p_age interval default interval '0') returns uuid
language plpgsql as $$
declare
  v uuid;
  r jsonb;
begin
  insert into public.shop_carts (token_hash, market_id, country_code, expires_at, created_at)
  values (pg_temp.h(p_n), p_market, p_country, now() + interval '30 days' - p_age, now() - p_age - interval '1 day')
  returning id into v;
  for r in select * from jsonb_array_elements(p_lines) loop
    insert into public.shop_cart_items (cart_id, variant_id, quantity, added_price_cents, added_price_revision)
    values (v, (r->>0)::uuid, (r->>1)::int, 1, 1);
  end loop;
  return v;
end $$;

create function pg_temp.claim(p_cart int, p_account int, p_new int default null) returns jsonb
language sql as $$
  select public.shop_cart_claim(case when p_cart is null then null else pg_temp.h(p_cart) end, pg_temp.h(200 + p_account),
                                case when p_new is null then null else pg_temp.h(p_new) end)
$$;

create function pg_temp.qty(p_cart uuid, p_variant uuid) returns int
language sql as $$
  select quantity from public.shop_cart_items where cart_id = p_cart and variant_id = p_variant
$$;

create function pg_temp.lines(p_cart uuid) returns int
language sql as $$
  select count(*)::int from public.shop_cart_items where cart_id = p_cart
$$;

create function pg_temp.owner(p_hash bytea) returns uuid
language plpgsql as $$
declare
  c public.shop_carts;
begin
  c := public.shop_cart_load(p_hash);
  return c.id;
exception when others then
  if sqlerrm = 'cart_not_found' then
    return null;
  end if;
  raise;
end $$;


create function pg_temp.facts(p_ref text, p_amount bigint) returns jsonb
language sql as $$
  select jsonb_build_object('paymentRef', p_ref, 'amountCents', p_amount, 'currency', 'EUR', 'method', 'card',
                            'methodDetail', jsonb_build_object('brand', 'visa', 'last4', '4242'))
$$;

create function pg_temp.begin_as(p_account int, p_cart int, p_idem text, p_email text, p_terms uuid) returns jsonb
language sql as $$
  select public.shop_checkout_begin_account(
    pg_temp.h(200 + p_account), pg_temp.h(p_cart), (select revision from public.shop_carts c
      where c.id = (select id from public.shop_cart_load(pg_temp.h(p_cart)))), p_idem,
    '{"name":"Ana","line1":"Rua 1","city":"Lisboa","postalCode":"1000-001","country":"PT"}'::jsonb,
    jsonb_build_object('email', p_email, 'name', 'Ana'), p_terms, true)
$$;

create function pg_temp.direct(p_cart int, p_idem text, p_terms uuid) returns jsonb
language sql as $$
  select public.shop_checkout_begin(
    pg_temp.h(p_cart), (select c.revision from public.shop_carts c where c.token_hash = pg_temp.h(p_cart)), p_idem,
    '{"name":"Ana","line1":"Rua 1","city":"Lisboa","postalCode":"1000-001","country":"PT"}'::jsonb,
    '{"email":"l99-1@example.com","name":"Ana"}'::jsonb, p_terms, true)
$$;

do $$
declare
  pt uuid := (select id from public.markets where country_code = 'PT');
  v uuid[];
  a1 uuid; a2 uuid; a3 uuid;
  terms uuid;
  got jsonb;
  again jsonb;
  ck uuid;
  ord text;
  k1 uuid; s1 uuid; total1 bigint;
  i int;
begin
  select array_agg(x.id order by x.id) into v from (
    select pv.id from public.product_variants pv join public.products pr on pr.id = pv.product_id
     where pv.status = 'active' and pr.status = 'active' and pr.offer = 'authorial'
       and not exists (select 1 from public.stock_items si join public.stock_balances sb on sb.item_id = si.id
                        where si.variant_id = pv.id and (sb.physical <> 0 or sb.reserved <> 0))
     order by pv.id limit 5) x;
  if pt is null or cardinality(v) < 5 then
    raise exception 'needs the PT market and 5 active authorial variations';
  end if;
  perform set_config('session_replication_role', 'replica', true);
  update public.product_variants set supply = 'external' where id = any (v);
  perform set_config('session_replication_role', 'origin', true);
  update public.pod_providers set active = true, environment = 'production' where code = 'gelato';
  update public.payment_method_catalog set fee_bps = 150, fee_fixed_cents = 25, fee_currency = 'EUR' where code = 'card';
  update public.markets
     set tax_mode = 'not_collected', duty_mode = 'dap', shipping_mode = 'quoted', offers = '{authorial}',
         state = 'pilot', locales = '{pt-BR}', default_locale = 'pt-BR'
   where id = pt;
  update public.shop_margin_floors set min_cents = 352 where currency = 'EUR';
  insert into public.market_payment_methods (market_id, method, enabled) values (pt, 'card', true);
  update public.shop_settings set max_quantity_per_item = 10, max_cart_lines = 20;
  for i in 1 .. 4 loop
    perform pg_temp.mk(v[i], 'uid-l99-' || i);
    perform pg_temp.price(pt, v[i], 2000 + i * 100);
  end loop;
  insert into public.legal_document_versions (kind, locale, version_label, content_hash)
  values ('terms', 'pt-BR', 'l99-v1', repeat('a', 64)) returning id into terms;

  a1 := pg_temp.account(1);
  a2 := pg_temp.account(2);
  a3 := pg_temp.account(3);
  perform pg_temp.cart(1, pt, 'PT', jsonb_build_array(jsonb_build_array(v[1], 2), jsonb_build_array(v[2], 1)));
  perform pg_temp.cart(2, pt, 'PT', jsonb_build_array(jsonb_build_array(v[3], 1)));
  perform pg_temp.cart(5, pt, 'PT', jsonb_build_array(jsonb_build_array(v[1], 1)));

  perform pg_temp.expect(format($q$select pg_temp.direct(1, 'k-direct0', %L)$q$, terms), 'account_required');
  perform pg_temp.expect(format($q$select pg_temp.begin_as(1, 1, 'k-guest', 'l99-1@example.com', %L)$q$, terms), 'cart_not_claimed');
  perform pg_temp.expect(format($q$select public.shop_checkout_begin_account(null, %L, 1, 'k-ns', '{}'::jsonb, '{}'::jsonb, %L, true)$q$, pg_temp.h(1), terms),
    'account_required');
  perform pg_temp.expect(format($q$select public.shop_checkout_begin_account(%L, %L, 1, 'k-ns', '{}'::jsonb, '{}'::jsonb, %L, true)$q$,
    decode(repeat('09', 32), 'hex'), pg_temp.h(1), terms), 'account_required');

  perform pg_temp.claim(1, 1);
  perform pg_temp.claim(2, 2);
  perform pg_temp.ok((select account_id from public.shop_carts where token_hash = pg_temp.h(1)) = a1, 'fixture: cart 1 belongs to account 1');

  perform pg_temp.expect(format($q$select pg_temp.direct(1, 'k-direct', %L)$q$, terms), 'account_required');
  perform pg_temp.ok(not exists (select 1 from public.shop_checkouts where idempotency_key = 'k-direct'), 'direct begin created nothing');

  perform set_config('app.checkout_account', a2::text, true);
  perform pg_temp.expect(format($q$select pg_temp.direct(1, 'k-forged', %L)$q$, terms), 'account_required');
  perform set_config('app.checkout_account', '', true);

  perform pg_temp.expect(format($q$select pg_temp.begin_as(2, 1, 'k-x', 'l99-2@example.com', %L)$q$, terms), 'cart_not_claimed');

  got := pg_temp.begin_as(1, 1, 'k-1', 'Evil@Example.com', terms);
  perform pg_temp.ok(got->>'status' = 'ok' and (got->>'replayed')::boolean is false, 'wrapper opens a checkout');
  perform pg_temp.ok(got->>'customerEmail' = 'l99-1@example.com', 'e-mail forced to the account e-mail');
  ck := (got->>'checkoutId')::uuid;
  perform pg_temp.ok((select account_id from public.shop_checkouts where id = ck) = a1, 'checkout bound to the account');
  perform pg_temp.ok((select customer_email from public.shop_checkouts where id = ck) = 'l99-1@example.com', 'stored e-mail is the account e-mail');
  perform pg_temp.ok(coalesce(current_setting('app.checkout_account', true), '') = '', 'setting cleared after the wrapper');

  again := pg_temp.begin_as(1, 1, 'k-1', 'Evil@Example.com', terms);
  perform pg_temp.ok((again->>'replayed')::boolean and again->>'checkoutId' = got->>'checkoutId', 'same account replay returns the same checkout');
  perform pg_temp.ok((select count(*) from public.shop_checkouts where cart_id = (select id from public.shop_carts where token_hash = pg_temp.h(1))) = 1,
    'replay created no second checkout');

  perform pg_temp.expect(format($q$select pg_temp.begin_as(2, 2, 'k-1', 'l99-2@example.com', %L)$q$, terms), 'checkout_idempotency_conflict');
  perform pg_temp.expect(format($q$select pg_temp.begin_as(2, 1, 'k-1', 'l99-2@example.com', %L)$q$, terms), 'cart_not_claimed');
  perform pg_temp.ok((select count(*) from public.shop_checkouts where idempotency_key = 'k-1') = 1, 'other account created nothing under the key');

  total1 := (got->>'totalCents')::bigint;
  s1 := (got->>'sessionId')::uuid;
  perform public.shop_checkout_attach(ck, 'cs_l99_1');
  again := public.shop_checkout_settle(ck, s1, pg_temp.facts('pi_l99_1', total1));
  perform pg_temp.ok(again->>'status' = 'settled' and again->>'orderId' is not null and again->>'state' = 'paid', 'settle unchanged on an account checkout');
  perform pg_temp.ok((select account_id from public.shop_checkouts where id = ck) = a1, 'settle keeps the account');
  perform pg_temp.ok(pg_temp.lines((select id from public.shop_carts where token_hash = pg_temp.h(1))) = 0, 'settle emptied the cart');
  ord := (select number from public.orders where id = (again->>'orderId')::uuid);

  got := public.customer_orders_list(pg_temp.h(201), null, 10);
  perform pg_temp.ok(jsonb_array_length(got->'items') = 1 and got->'items'->0->>'code' = (select public_code from public.orders where number = ord), 'orders list: account match');
  perform pg_temp.ok(public.customer_order_get(pg_temp.h(201), ord)->>'status' = 'ok', 'order detail: account match');
  perform pg_temp.ok(public.customer_order_reorder_lines(pg_temp.h(201), ord)->>'status' = 'ok', 'reorder: account match');
  perform pg_temp.ok(public.customer_cancel_order_of(pg_temp.h(201), ord) is not null, 'cancel lookup: account match');
  perform pg_temp.ok(jsonb_array_length(public.customer_orders_list(pg_temp.h(202), null, 10)->'items') = 0, 'other account sees nothing');
  perform pg_temp.ok(public.customer_order_get(pg_temp.h(202), ord)->>'status' = 'not_found', 'other account: detail not found');
  perform pg_temp.ok(public.customer_cancel_order_of(pg_temp.h(202), ord) is null, 'other account: cancel lookup null');

  alter table public.shop_checkouts disable trigger shop_checkouts_b_guard_trg;
  update public.shop_checkouts set account_id = a2 where id = ck;
  alter table public.shop_checkouts enable trigger shop_checkouts_b_guard_trg;
  perform pg_temp.ok(public.customer_order_get(pg_temp.h(201), ord)->>'status' = 'not_found', 'account precedence: e-mail match ignored when the order has another account');
  perform pg_temp.ok(public.customer_order_get(pg_temp.h(202), ord)->>'status' = 'ok', 'account precedence: owner account sees it');
  update public.shop_checkouts set account_id = null where id = ck;
  perform pg_temp.ok(public.customer_order_get(pg_temp.h(201), ord)->>'status' = 'ok', 'legacy NULL-account order visible by e-mail');
  perform pg_temp.ok(jsonb_array_length(public.customer_orders_list(pg_temp.h(201), null, 10)->'items') = 1, 'legacy order in the list');
  perform pg_temp.ok(public.customer_order_get(pg_temp.h(202), ord)->>'status' = 'not_found', 'legacy order hidden from another e-mail');
  perform pg_temp.expect(format($q$update public.shop_checkouts set account_id = %L where id = %L$q$, a2, ck), 'checkout_immutable');

  alter table public.shop_checkouts disable trigger shop_checkouts_b_guard_trg;
  update public.shop_checkouts set account_id = a1 where id = ck;
  alter table public.shop_checkouts enable trigger shop_checkouts_b_guard_trg;
  delete from public.customer_accounts where id = a1;
  perform pg_temp.ok((select account_id from public.shop_checkouts where id = ck) is null, 'erasure: account_id nulled by the foreign key');
  perform pg_temp.ok((select order_id from public.shop_checkouts where id = ck) is not null, 'erasure: checkout and order kept');

  a1 := pg_temp.account(1);
  perform pg_temp.cart(6, pt, 'PT', jsonb_build_array(jsonb_build_array(v[1], 1)));
  perform pg_temp.claim(6, 1);
  got := pg_temp.begin_as(1, 6, 'k-live', 'l99-1@example.com', terms);
  perform pg_temp.ok(got->>'state' = 'created', 'live checkout on the account cart');
  perform pg_temp.cart(7, pt, 'PT', jsonb_build_array(jsonb_build_array(v[2], 2)));
  perform pg_temp.expect($q$select pg_temp.claim(7, 1)$q$, 'checkout_in_progress');
  perform pg_temp.ok((select account_id from public.shop_carts where token_hash = pg_temp.h(7)) is null, 'blocked claim: guest cart untouched');
  perform pg_temp.ok(exists (select 1 from public.shop_carts where token_hash = pg_temp.h(6)), 'blocked claim: account cart kept');
  perform pg_temp.ok(pg_temp.lines((select id from public.shop_carts where token_hash = pg_temp.h(7))) = 1, 'blocked claim: guest lines untouched');
  perform pg_temp.ok((pg_temp.claim(6, 1)->>'merged')::int = 0, 'claim of the already owned cart stays a no-op with a live checkout');

  update public.shop_checkouts set state = 'expired' where id = (got->>'checkoutId')::uuid;
  again := pg_temp.claim(7, 1);
  perform pg_temp.ok(jsonb_array_length(again->'items') >= 1, 'claim merges once the checkout is expired');
  perform pg_temp.ok(pg_temp.owner(pg_temp.h(6)) = pg_temp.owner(pg_temp.h(7)), 'merged carts converge');

  declare
    a4 uuid; a5 uuid; a6 uuid;
    ck4 uuid;
    rev_before int;
    rev_after int;
    res jsonb;
  begin
    a4 := pg_temp.account(4);
    a5 := pg_temp.account(5);
    a6 := pg_temp.account(6);

    perform pg_temp.cart(31, pt, 'PT', jsonb_build_array(jsonb_build_array(v[1], 1)));
    perform pg_temp.claim(31, 4);
    ck4 := (pg_temp.begin_as(4, 31, 'k-live-4', 'l99-4@example.com', terms)->>'checkoutId')::uuid;
    alter table public.shop_checkouts disable trigger shop_checkouts_b_guard_trg;
    update public.shop_checkouts set state = 'awaiting_payment', created_at = now() - interval '2 hours', expires_at = now() - interval '1 hour' where id = ck4;
    alter table public.shop_checkouts enable trigger shop_checkouts_b_guard_trg;
    perform pg_temp.cart(32, pt, 'PT', jsonb_build_array(jsonb_build_array(v[2], 1)));
    perform pg_temp.expect($q$select pg_temp.claim(32, 4)$q$, 'checkout_in_progress');
    perform pg_temp.cart(33, pt, 'PT', '[]'::jsonb);
    perform pg_temp.expect($q$select pg_temp.claim(33, 4)$q$, 'checkout_in_progress');
    perform pg_temp.ok(exists (select 1 from public.shop_carts where token_hash = pg_temp.h(33)), 'awaiting_payment past expires_at is still live: guest cart kept');
    alter table public.shop_checkouts disable trigger shop_checkouts_b_guard_trg;
    update public.shop_checkouts set state = 'processing' where id = ck4;
    alter table public.shop_checkouts enable trigger shop_checkouts_b_guard_trg;
    perform pg_temp.expect($q$select pg_temp.claim(32, 4)$q$, 'checkout_in_progress');
    alter table public.shop_checkouts disable trigger shop_checkouts_b_guard_trg;
    update public.shop_checkouts set state = 'created' where id = ck4;
    alter table public.shop_checkouts enable trigger shop_checkouts_b_guard_trg;
    select revision into rev_before from public.shop_carts where account_id = a4;
    res := pg_temp.claim(33, 4);
    select revision into rev_after from public.shop_carts where account_id = a4;
    perform pg_temp.ok(rev_before = rev_after, 'handle-only claim into the account cart does not bump the revision');
    perform pg_temp.ok(res->>'merged' = '0' and res->>'dropped' = '0' and res->>'capped' = '0', 'handle-only claim: counters are zero');
    perform pg_temp.ok(pg_temp.owner(pg_temp.h(33)) = (select id from public.shop_carts where account_id = a4), 'handle-only claim: guest token resolves to the account cart');
    perform pg_temp.ok(not exists (select 1 from public.shop_carts where token_hash = pg_temp.h(33)), 'handle-only claim: empty guest cart removed');
    alter table public.shop_checkouts disable trigger shop_checkouts_b_guard_trg;
    update public.shop_checkouts set state = 'expired' where id = ck4;
    alter table public.shop_checkouts enable trigger shop_checkouts_b_guard_trg;
    res := pg_temp.claim(32, 4);
    perform pg_temp.ok(res->>'merged' = '1' and res->>'dropped' = '0' and res->>'capped' = '0', 'merge counters: one line carried over');
    perform pg_temp.ok((select cart_id from public.shop_checkouts where id = ck4) is null, 'expired checkout detached from the deleted cart');

    perform pg_temp.cart(34, pt, 'PT', jsonb_build_array(jsonb_build_array(v[1], 8)));
    perform pg_temp.claim(34, 5);
    perform pg_temp.cart(35, pt, 'PT', jsonb_build_array(jsonb_build_array(v[2], 9), jsonb_build_array(v[3], 1)));
    update public.shop_settings set max_quantity_per_item = 5;
    res := pg_temp.claim(35, 5);
    perform pg_temp.ok(pg_temp.qty(pg_temp.owner(pg_temp.h(35)), v[2]) = 5, 'lowered max: existing line capped by the re-price pass');
    perform pg_temp.ok(pg_temp.qty(pg_temp.owner(pg_temp.h(35)), v[1]) = 5, 'lowered max: merged line capped');
    perform pg_temp.ok(res->>'merged' = '1' and res->>'dropped' = '0' and res->>'capped' = '2', 'lowered max: counters merged 1 dropped 0 capped 2');
    update public.shop_settings set max_quantity_per_item = 10;

    perform pg_temp.cart(36, pt, 'PT', jsonb_build_array(jsonb_build_array(v[1], 1)));
    perform pg_temp.claim(36, 6);
    insert into public.shop_cart_items (cart_id, variant_id, quantity, added_price_cents, added_price_revision)
    values ((select id from public.shop_carts where account_id = a6), v[5], 1, 1, 1);
    perform pg_temp.cart(37, pt, 'PT', jsonb_build_array(jsonb_build_array(v[2], 1)));
    res := pg_temp.claim(37, 6);
    perform pg_temp.ok(res->>'merged' = '1' and res->>'dropped' = '1' and res->>'capped' = '0', 'unavailable line dropped, other carried: merged 1 dropped 1 capped 0');
    perform pg_temp.ok(pg_temp.lines(pg_temp.owner(pg_temp.h(37))) = 2, 'unavailable line did not reach the survivor');
  end;

  perform pg_temp.ok(not has_function_privilege('service_role', 'public.shop_checkout_begin(bytea, int, text, jsonb, jsonb, uuid, boolean, bytea, text, bigint)', 'execute'),
                     'shop_checkout_begin closed to service_role');
  perform pg_temp.ok(not has_function_privilege('anon', 'public.shop_checkout_begin_account(bytea, bytea, int, text, jsonb, jsonb, uuid, boolean, bytea, text, bigint)', 'execute')
                     and not has_function_privilege('authenticated', 'public.shop_checkout_begin_account(bytea, bytea, int, text, jsonb, jsonb, uuid, boolean, bytea, text, bigint)', 'execute')
                     and has_function_privilege('service_role', 'public.shop_checkout_begin_account(bytea, bytea, int, text, jsonb, jsonb, uuid, boolean, bytea, text, bigint)', 'execute'),
                     'wrapper grants: service_role only');
  perform pg_temp.ok(not has_function_privilege('service_role', 'public.shop_checkouts_account_bind()', 'execute'), 'trigger function closed');
end $$;

rollback;
