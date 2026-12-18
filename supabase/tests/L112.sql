-- Usage: docker exec -i supabase_db_memoria-print psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 < supabase/tests/L112.sql   (rolls back; ISOLATED/LOCAL DATABASE ONLY, superuser)
-- Needs migrations up to 20270223000900, the seeded PT market, the gelato provider and 3 active authorial variants.
-- Covers: shop_awaiting_orders_list (view_awaiting alone sees expiry and market without buyer PII, resolve_awaiting also sees the buyer, no action is forbidden,
-- paid orders never appear, status filter, code search, paging with total, invalid arguments, ACL).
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
  select decode(lpad(to_hex(p_n), 2, '0') || repeat('bc', 31), 'hex')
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
  insert into public.customer_accounts (email_norm) values ('l112-' || p_n || '@example.com') returning id into v;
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
    (select c.revision from public.shop_carts c where c.token_hash = pg_temp.h(p_n)), 'l112-' || p_n,
    jsonb_build_object('firstName', 'Ana', 'lastName', 'Silva', 'line1', 'Rua 1', 'city', 'Lisboa', 'postalCode', '1000-001', 'country', 'PT'),
    jsonb_build_object('email', 'l112-' || p_n || '@example.com'), p_terms, true, null, 'std'::text, null::bigint);
  if got->>'status' <> 'ok' then
    raise exception 'begin failed: %', got;
  end if;
  perform public.shop_checkout_attach((got->>'checkoutId')::uuid, 'cs_l112_' || p_n);
  return got;
end $$;

create function pg_temp.settle(p_open jsonb, p_ref text, p_amount bigint default null, p_currency text default 'EUR') returns jsonb
language sql as $$
  select public.shop_checkout_settle((p_open->>'checkoutId')::uuid, (p_open->>'sessionId')::uuid,
    pg_temp.facts(p_ref, coalesce(p_amount, (p_open->>'totalCents')::bigint), p_currency))
$$;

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
  s1 uuid; s2 uuid; s3 uuid;
  viewer uuid := gen_random_uuid(); nobody uuid := gen_random_uuid(); viewer_role uuid; nobody_role uuid; code1 text; paid_order uuid;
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
    perform pg_temp.mk(v[i], 'uid-l112-' || i);
    perform pg_temp.price(pt, v[i], 2000 + i * 100);
  end loop;
  insert into public.legal_document_versions (kind, locale, version_label, content_hash)
  values ('terms', 'pt-PT', 'l112-v1', repeat('a', 64)) returning id into terms;
  for i in 1 .. 4 loop
    acc := acc || pg_temp.account(i);
    perform pg_temp.cart(i, pt, acc[i], v[1 + i % 2], 1 + i % 2);
  end loop;


  o1 := pg_temp.open_as(1, terms);
  o2 := pg_temp.open_as(2, terms);
  o3 := pg_temp.open_as(3, terms);
  o4 := pg_temp.open_as(4, terms);
  got := pg_temp.settle(o3, 'pi_l112_3');
  perform pg_temp.ok(got->>'status' = 'settled', 'setup: o3 paid');
  perform public.shop_checkout_expire_one((o2->>'checkoutId')::uuid);
  perform public.shop_checkout_expire_one((o4->>'checkoutId')::uuid);
  got := pg_temp.settle(o4, 'pi_l112_4');
  perform pg_temp.ok(got->>'status' = 'review', 'setup: o4 late payment');

  insert into auth.users (id, email) values (viewer, 'l112-viewer@example.test'), (nobody, 'l112-nobody@example.test');
  insert into public.roles (key, name) values ('l112_view_awaiting', 'l112_view_awaiting') returning id into viewer_role;
  insert into public.role_actions (role_id, action_key) values (viewer_role, 'orders.view_awaiting');
  update public.profiles set status = 'approved', role_id = viewer_role where id = viewer;
  insert into public.roles (key, name) values ('l112_no_actions', 'l112_no_actions') returning id into nobody_role;
  update public.profiles set status = 'approved', role_id = nobody_role where id = nobody;

  select o.public_code into code1 from public.orders o where o.checkout_id = (o1->>'checkoutId')::uuid;
  select o.id into paid_order from public.orders o where o.checkout_id = (o3->>'checkoutId')::uuid;
  perform set_config('request.jwt.claims', json_build_object('sub', nobody, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform pg_temp.expect('select * from public.shop_awaiting_orders_list()', 'forbidden');
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', viewer, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.shop_awaiting_orders_list();
  perform pg_temp.ok(n = 3, 'lists the three unpaid orders and no paid one: ' || n);
  perform pg_temp.ok(not exists (select 1 from public.shop_awaiting_orders_list() where order_id = paid_order), 'paid order never appears');
  perform pg_temp.ok(not exists (select 1 from public.shop_awaiting_orders_list() where buyer_name is not null or buyer_email is not null), 'view_awaiting alone: no buyer PII');
  perform pg_temp.ok(not exists (select 1 from public.shop_awaiting_orders_list() where expires_at is null or market_name is null or public_code is null or total_cents <= 0),
                     'view_awaiting alone sees expiry, market, code and amount');
  perform pg_temp.ok((select count(*) from public.shop_awaiting_orders_list('expired')) = 2
                     and (select count(*) from public.shop_awaiting_orders_list('awaiting_payment')) = 1
                     and (select count(*) from public.shop_awaiting_orders_list('failed')) = 0, 'status filter');
  perform pg_temp.ok((select count(*) from public.shop_awaiting_orders_list(null, lower(code1))) = 1
                     and (select count(*) from public.shop_awaiting_orders_list(null, 'no-such-code')) = 0, 'code search');
  perform pg_temp.ok((select count(*) from public.shop_awaiting_orders_list(null, null, 2, 0)) = 2
                     and (select min(total_count) from public.shop_awaiting_orders_list(null, null, 2, 0)) = 3
                     and (select count(*) from public.shop_awaiting_orders_list(null, null, 2, 2)) = 1, 'paging with total');
  perform pg_temp.ok((select count(*) from public.shop_awaiting_orders_list(null, null, 2, 100)) = 0
                     and (select total_count from public.shop_awaiting_orders_list(null, null, 1, 0)) = 3, 'out-of-range page has no rows; total is read from the first row (server fallback)');
  perform pg_temp.expect($q$select * from public.shop_awaiting_orders_list('confirmed')$q$, 'payment_invalid');
  perform pg_temp.expect('select * from public.shop_awaiting_orders_list(null, null, 0, 0)', 'payment_invalid');
  perform pg_temp.expect('select * from public.shop_awaiting_orders_list(null, null, 10, -1)', 'payment_invalid');
  reset role;

  insert into public.role_actions (role_id, action_key) values (viewer_role, 'orders.resolve_awaiting');
  perform set_config('request.jwt.claims', json_build_object('sub', viewer, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform pg_temp.ok((select count(*) from public.shop_awaiting_orders_list() where buyer_email like 'l112-%@example.com' and buyer_name is not null) = 3, 'resolve_awaiting sees the buyers');
  reset role;
  perform set_config('request.jwt.claims', '', true);

  perform pg_temp.ok(not has_function_privilege('anon', 'public.shop_awaiting_orders_list(text, text, int, int)', 'execute')
                     and has_function_privilege('authenticated', 'public.shop_awaiting_orders_list(text, text, int, int)', 'execute'), 'ACL');
end $$;

rollback;
