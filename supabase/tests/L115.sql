-- Usage: docker exec -i supabase_db_memoria-print psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 < supabase/tests/L115.sql   (rolls back; ISOLATED/LOCAL DATABASE ONLY, superuser)
-- Needs migrations up to 20270223001500, the seeded PT market, the gelato provider and 3 active authorial variants.
-- Covers: late payment decision email: none at late settle or review resolve of a closed order, one refund_requested email per order after the refund request,
-- none when the refund is blocked by duplicate_charge or the recipient is invalid, one order_accepted email per order when a live order is resolved, payload without PII beyond the recipient.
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
  insert into public.customer_accounts (email_norm) values ('l115-' || p_n || '@example.com') returning id into v;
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
    (select c.revision from public.shop_carts c where c.token_hash = pg_temp.h(p_n)), 'l115-' || p_n,
    jsonb_build_object('firstName', 'Ana', 'lastName', 'Silva', 'line1', 'Rua 1', 'city', 'Lisboa', 'postalCode', '1000-001', 'country', 'PT'),
    jsonb_build_object('email', 'l115-' || p_n || '@example.com'), p_terms, true, null, 'std'::text, null::bigint);
  if got->>'status' <> 'ok' then
    raise exception 'begin failed: %', got;
  end if;
  perform public.shop_checkout_attach((got->>'checkoutId')::uuid, 'cs_l115_' || p_n);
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

create function pg_temp.late_mails(p_order uuid, p_decision text) returns bigint
language sql as $$ select count(*) from public.jobs where dedupe_key = 'email.send:late_payment:' || p_order::text || ':' || p_decision $$;

do $$
declare
  pt uuid := (select id from public.markets where country_code = 'PT');
  v uuid[];
  terms uuid;
  acc uuid[] := '{}';
  o1 jsonb; o2 jsonb; o3 jsonb; o4 jsonb;
  od uuid; od2 uuid; od3 uuid; od4 uuid;
  rid uuid;
  pl jsonb;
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
    perform pg_temp.mk(v[i], 'uid-l115-' || i);
    perform pg_temp.price(pt, v[i], 2000 + i * 100);
  end loop;
  insert into public.legal_document_versions (kind, locale, version_label, content_hash)
  values ('terms', 'pt-PT', 'l115-v1', repeat('a', 64)) returning id into terms;
  for i in 1 .. 4 loop
    acc := acc || pg_temp.account(i);
    perform pg_temp.cart(i, pt, acc[i], v[1 + i % 2], 1 + i % 2);
  end loop;

  o1 := pg_temp.open_as(1, terms);
  od := pg_temp.close_unpaid(o1, 'expired', 'expired');
  perform pg_temp.settle(o1, 'pi_l115_1');
  perform pg_temp.ok(not exists (select 1 from public.jobs where dedupe_key like 'email.send:late_payment:%'), 'no decision email at the late settle');
  perform public.order_log(od, 'review_resolved', 'expired', 'expired', 'reviewed');
  perform pg_temp.ok(pg_temp.late_mails(od, 'order_accepted') = 0 and pg_temp.late_mails(od, 'refund_requested') = 0, 'resolving a closed order sends nothing');
  perform pg_temp.refund_all(od, 'pi_l115_1', 'l115-r1');
  perform pg_temp.ok(pg_temp.late_mails(od, 'refund_requested') = 1, 'one refund_requested email after the refund request');
  pl := (select payload from public.jobs where dedupe_key = 'email.send:late_payment:' || od::text || ':refund_requested');
  perform pg_temp.ok(pl ->> 'template' = 'late_payment_decision' and pl ->> 'to' = 'l115-1@example.com' and (pl ->> 'amountCents')::bigint = (o1 ->> 'totalCents')::bigint
                     and pl ->> 'currency' = 'EUR' and pl ->> 'decision' = 'refund_requested' and pl ->> 'orderCode' = (select public_code from public.orders where id = od)
                     and (select array_agg(k order by k) from jsonb_object_keys(pl) k) = array['amountCents', 'currency', 'decision', 'locale', 'orderCode', 'template', 'to'], 'payload carries only the needed fields');

  o2 := pg_temp.open_as(2, terms);
  od2 := pg_temp.close_unpaid(o2, 'expired', 'expired');
  perform pg_temp.settle(o2, 'pi_l115_2a');
  perform pg_temp.settle(o2, 'pi_l115_2b');
  rid := (select id from public.receivables where order_id = od2);
  perform pg_temp.expect(format($q$select public.payment_refund_request(%L, %L, 100, 'x', 'l115-blocked', (select p.id from public.profiles p join public.roles r on r.id = p.role_id where r.key = 'admin' and r.is_system and p.status = 'approved' limit 1))$q$,
                            rid, (select id from public.payments where receivable_id = rid and external_ref = 'pi_l115_2a')), 'receivable_money_exception_open');
  perform pg_temp.ok(pg_temp.late_mails(od2, 'refund_requested') = 0, 'duplicate_charge blocked refund sends nothing');

  o3 := pg_temp.open_as(3, terms);
  od3 := pg_temp.close_unpaid(o3, 'expired', 'expired');
  perform pg_temp.settle(o3, 'pi_l115_3');
  perform set_config('session_replication_role', 'replica', true);
  update public.shop_checkouts set customer_email = 'ana@localhost' where id = (o3 ->> 'checkoutId')::uuid;
  perform set_config('session_replication_role', 'origin', true);
  perform pg_temp.refund_all(od3, 'pi_l115_3', 'l115-r3');
  perform pg_temp.ok(pg_temp.late_mails(od3, 'refund_requested') = 0, 'invalid recipient sends nothing');

  o4 := pg_temp.open_as(4, terms);
  od4 := pg_temp.close_unpaid(o4, 'expired', 'expired');
  perform pg_temp.settle(o4, 'pi_l115_4');
  perform set_config('session_replication_role', 'replica', true);
  update public.orders set status = 'confirmed', number = 'OS-2099-L115', cancelled_at = null, cancel_reason = null where id = od4;
  perform set_config('session_replication_role', 'origin', true);
  perform pg_temp.ok(pg_temp.late_mails(od4, 'order_accepted') = 0, 'no accepted email before the decision');
  perform public.order_log(od4, 'review_resolved', 'confirmed', 'confirmed', 'reviewed');
  perform public.order_log(od4, 'review_resolved', 'confirmed', 'confirmed', 'reviewed again');
  perform pg_temp.ok(pg_temp.late_mails(od4, 'order_accepted') = 1, 'one order_accepted email, not repeated');
  perform pg_temp.ok((select payload ->> 'decision' from public.jobs where dedupe_key = 'email.send:late_payment:' || od4::text || ':order_accepted') = 'order_accepted', 'accepted payload decision');
  perform pg_temp.ok(not has_function_privilege('authenticated', 'public.shop_late_payment_email(uuid, text, bigint, text)', 'execute')
                     and not has_function_privilege('service_role', 'public.shop_late_payment_email(uuid, text, bigint, text)', 'execute'), 'internal function has no grants');
end $$;

rollback;
