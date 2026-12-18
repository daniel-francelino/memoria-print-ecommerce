-- Usage: docker exec -i supabase_db_memoria-print psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 < supabase/tests/L125.sql   (rolls back; ISOLATED/LOCAL DATABASE ONLY, superuser)
-- Needs migrations up to 20270224000300, the seeded PT market, the gelato provider and 3 active authorial variants.
-- Covers: live shipping with a destination different from the selling market (docs/espacos/shop-destination-vs-market.md):
-- GB destination on the PT market without a verified destination row (quote, checkout, order country), a quote below the margin floor is sold and flagged
-- (below_floor, order_below_floor), a ship-to different from the quoted destination is refused, the market-country destination still works,
-- and the send gate checks the selling market (not the delivery country) and no longer needs verified destinations for live-quoted orders.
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
  select decode(lpad(to_hex(p_n), 2, '0') || repeat('c9', 31), 'hex')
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
  insert into public.customer_accounts (email_norm) values ('l125-' || p_n || '@example.com') returning id into v;
  insert into public.customer_sessions (account_id, token_hash, method, idle_expires_at, expires_at)
  values (v, pg_temp.h(200 + p_n), 'email_code', now() + interval '1 day', now() + interval '2 days');
  return v;
end $$;

create function pg_temp.cart(p_n int, p_market uuid, p_account uuid, p_variant uuid) returns uuid
language plpgsql as $$
declare
  v uuid;
begin
  insert into public.shop_carts (token_hash, market_id, country_code, account_id, expires_at)
  values (pg_temp.h(p_n), p_market, 'PT', p_account, now() + interval '30 days')
  returning id into v;
  insert into public.shop_cart_items (cart_id, variant_id, quantity, added_price_cents, added_price_revision)
  values (v, p_variant, 1, 1, 1);
  return v;
end $$;

create function pg_temp.quote(p_n int, p_country text, p_variant uuid, p_items bigint, p_shipping bigint) returns jsonb
language plpgsql as $$
declare
  ctx jsonb;
begin
  ctx := public.shop_live_quote_context(pg_temp.h(p_n), p_country);
  if ctx->>'status' <> 'ok' then
    raise exception 'context failed: %', ctx;
  end if;
  return public.shop_live_quote_record(
    pg_temp.h(p_n), ctx->>'cartHash', p_country, 'AB1 2CD', 'gelato', 'EUR',
    jsonb_build_array(jsonb_build_object(
      'method', 'std', 'quoteRef', 'q-' || p_n, 'name', 'Standard', 'shippingCents', p_shipping, 'itemsCents', p_items,
      'etaMin', 3, 'etaMax', 6,
      'lineItems', jsonb_build_array(jsonb_build_object('variantId', p_variant, 'itemsCents', p_items)))));
end $$;

create function pg_temp.begin_as(p_n int, p_country text, p_terms uuid, p_expected bigint) returns jsonb
language sql as $$
  select public.shop_checkout_begin_account(
    pg_temp.h(200 + p_n), pg_temp.h(p_n),
    (select c.revision from public.shop_carts c where c.token_hash = pg_temp.h(p_n)), 'l125-' || p_n,
    jsonb_build_object('firstName', 'Ana', 'lastName', 'Silva', 'line1', 'Rua 1', 'city', 'Londres', 'postalCode', 'AB1 2CD', 'country', p_country),
    jsonb_build_object('email', 'l125-' || p_n || '@example.com'), p_terms, true, null, 'std'::text, p_expected)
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
  q jsonb;
  got jsonb;
  ck uuid;
  od uuid;
  i int;
  blockers text[];
  v_admin uuid := (select p.id from public.profiles p join public.roles r on r.id = p.role_id
                    where r.key = 'admin' and r.is_system and p.status = 'approved' limit 1);
begin
  if v_admin is null then
    raise exception 'needs an approved admin profile';
  end if;
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin::text, 'role', 'authenticated')::text, true);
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
         state = 'pilot', locales = '{pt-PT}', default_locale = 'pt-PT', shipping_method_choice = true, shipping_live_quote = true
   where id = pt;
  update public.shop_margin_floors set min_cents = 352 where currency = 'EUR';
  insert into public.market_payment_methods (market_id, method, enabled) values (pt, 'card', true)
    on conflict do nothing;
  update public.shop_settings
     set max_quantity_per_item = 10, max_cart_lines = 20, checkout_ttl_minutes = 1440, store_paused = false,
         weekly_order_cap_active = false, order_before_payment_enabled = true;
  for i in 1 .. 3 loop
    perform pg_temp.mk(v[i], 'uid-l125-' || i);
    perform pg_temp.price(pt, v[i], 2000 + i * 100);
  end loop;
  insert into public.legal_document_versions (kind, locale, version_label, content_hash)
  values ('terms', 'pt-PT', 'l125-v1', repeat('d', 64)) returning id into terms;
  for i in 1 .. 4 loop
    acc := acc || pg_temp.account(i);
    perform pg_temp.cart(i, pt, acc[i], v[i % 3 + 1]);
  end loop;

  perform pg_temp.ok(not exists (select 1 from public.pod_variant_destinations d where d.country_code = 'GB'), 'setup: no verified GB destination');

  q := pg_temp.quote(1, 'GB', v[2], 1000, 700);
  perform pg_temp.ok(q->>'status' = 'ok' and jsonb_array_length(q->'options') = 1, 'GB quote on the PT market is recorded: ' || q::text);
  perform pg_temp.ok((select ship_country from public.shop_carts where token_hash = pg_temp.h(1)) = 'GB', 'cart keeps the GB destination');
  perform pg_temp.ok((select country_code from public.shop_carts where token_hash = pg_temp.h(1)) = 'PT', 'cart market country untouched');
  perform pg_temp.ok((select count(*) from public.shop_shipping_quotes where cart_id = (select id from public.shop_carts where token_hash = pg_temp.h(1))
                        and country_code = 'GB' and not below_floor) = 1, 'quote stored for GB, above the floor');

  got := pg_temp.begin_as(1, 'GB', terms, 700);
  perform pg_temp.ok(got->>'status' = 'ok', 'checkout to GB on the PT market: ' || got::text);
  ck := (got->>'checkoutId')::uuid;
  perform pg_temp.ok((select ship_to->>'country' from public.shop_checkouts where id = ck) = 'GB', 'checkout ship_to country is GB');
  perform pg_temp.ok((select market_id from public.shop_checkouts where id = ck) = pt and (select currency from public.shop_checkouts where id = ck) = 'EUR',
                     'checkout stays on the PT market in EUR');
  select id into od from public.orders where checkout_id = ck;
  perform pg_temp.ok((select delivery_address->>'country' from public.orders where id = od) = 'GB', 'order delivery country is GB');
  perform pg_temp.ok(public.order_below_floor(od) is false, 'order above the floor is not flagged');

  perform pg_temp.expect($q$select pg_temp.begin_as(1, 'FR', (select id from public.legal_document_versions where version_label = 'l125-v1'), 700)$q$,
                         'destination_not_served');

  q := pg_temp.quote(2, 'GB', v[3], 1950, 700);
  perform pg_temp.ok(q->>'status' = 'ok', 'below-floor GB quote is still offered: ' || q::text);
  perform pg_temp.ok((select count(*) from public.shop_shipping_quotes where cart_id = (select id from public.shop_carts where token_hash = pg_temp.h(2))
                        and below_floor) = 1, 'quote flagged below_floor');
  got := pg_temp.begin_as(2, 'GB', terms, 700);
  perform pg_temp.ok(got->>'status' = 'ok', 'below-floor checkout is sold: ' || got::text);
  perform pg_temp.ok(public.order_below_floor((select id from public.orders where checkout_id = (got->>'checkoutId')::uuid)) is true, 'order flagged below floor');
  perform pg_temp.ok(public.orders_below_floor(array[od, (select id from public.orders where checkout_id = (got->>'checkoutId')::uuid)])
                     = array[(select id from public.orders where checkout_id = (got->>'checkoutId')::uuid)], 'batch lists only the flagged order');

  q := pg_temp.quote(3, 'PT', v[1], 1000, 500);
  got := pg_temp.begin_as(3, 'PT', terms, 500);
  perform pg_temp.ok(q->>'status' = 'ok' and got->>'status' = 'ok', 'market-country destination still works: ' || got::text);

  q := pg_temp.quote(4, 'GB', v[2], 1000, 700);
  perform pg_temp.ok((select count(*) from public.shop_shipping_quotes where cart_id = (select id from public.shop_carts where token_hash = pg_temp.h(4)) and below_floor) = 0,
                     'setup: quote above the floor');
  update public.shop_margin_floors set min_cents = 5000 where currency = 'EUR';
  got := pg_temp.begin_as(4, 'GB', terms, 700);
  update public.shop_margin_floors set min_cents = 352 where currency = 'EUR';
  perform pg_temp.ok(got->>'status' = 'ok' and (select below_floor from public.shop_checkouts where id = (got->>'checkoutId')::uuid), 'floor re-checked at checkout start: ' || got::text);
  perform pg_temp.ok(public.order_below_floor((select id from public.orders where checkout_id = (got->>'checkoutId')::uuid)) is true, 'order flagged from the checkout');

  perform setval('public.order_number_seq', greatest((select last_value from public.order_number_seq),
                     (select coalesce(max(substring(o.number from '[0-9]+$')::bigint), 0) from public.orders o where o.number ~ '^OS-[0-9]{4}-[0-9]+$')) + 1);
  perform public.shop_checkout_attach(ck, 'cs_l125_1');
  got := public.shop_checkout_settle(ck, (select ps.id from public.payment_sessions ps where ps.checkout_id = ck and ps.kind = 'checkout' limit 1),
                                     pg_temp.facts('pi_l125_1', (select c.total_cents from public.shop_checkouts c where c.id = ck)));
  perform pg_temp.ok(got->>'status' = 'settled', 'setup: GB order paid: ' || got::text);
  perform pg_temp.ok(not (public.pod_send_hard_blockers(od) @> array['market_closed']), 'GB order: no market_closed while the PT market is open');
  perform set_config('session_replication_role', 'replica', true);
  update public.markets set state = 'closed' where id = pt;
  perform set_config('session_replication_role', 'origin', true);
  perform pg_temp.ok(public.pod_send_hard_blockers(od) @> array['market_closed'], 'GB order: market_closed once the selling market is closed');
  perform set_config('session_replication_role', 'replica', true);
  update public.markets set state = 'pilot' where id = pt;
  perform set_config('session_replication_role', 'origin', true);

  blockers := public.pod_send_blockers(od, false);
  perform pg_temp.ok(not (blockers @> array['destination_unverified']), 'live-quoted GB order does not need a verified destination: ' || blockers::text);

  perform pg_temp.ok(public.orders_below_floor('{}'::uuid[]) = '{}'::uuid[], 'empty batch gives an empty list');
  perform pg_temp.ok(public.orders_below_floor(array[gen_random_uuid()]) = '{}'::uuid[], 'unknown id is not flagged');
  perform set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid()::text, 'role', 'authenticated')::text, true);
  perform pg_temp.ok(public.orders_below_floor(array[od]) is null and public.order_below_floor(od) is null, 'no costs.view gives null');
  perform pg_temp.ok(not has_function_privilege('anon', 'public.order_below_floor(uuid)', 'execute')
                     and not has_function_privilege('anon', 'public.orders_below_floor(uuid[])', 'execute')
                     and not has_function_privilege('service_role', 'public.orders_below_floor(uuid[])', 'execute')
                     and not has_function_privilege('service_role', 'public.order_below_floor(uuid)', 'execute')
                     and not has_function_privilege('service_role', 'public.shop_live_option_ok(uuid, text, jsonb, jsonb, bigint, boolean)', 'execute'),
                     'ACL kept');
end $$;

rollback;
