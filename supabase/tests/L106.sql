-- Usage: docker exec -i supabase_db_memoria-print psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 < supabase/tests/L106.sql   (rolls back; ISOLATED/LOCAL DATABASE ONLY, superuser)
-- Needs migrations up to 20270223000200, the seeded PT market, an approved system admin and a variant.
-- Covers: shop_order_create awaiting (no number, no customer, no receivable, log, replay, legacy path unchanged), shipping snapshot of a created checkout,
-- flag toggle log in shop_settings_set, RLS of orders/order_items (orders.view alone vs orders.view_awaiting), ERP write RPCs and the customer readers per unpaid status.
begin;
alter table public.shop_checkouts disable trigger shop_checkouts_a_account_trg;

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

create function pg_temp.owner() returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '', true);
  reset role;
end $$;

create function pg_temp.as_user(p_user uuid) returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
end $$;

create function pg_temp.checkout(p_market uuid, p_terms uuid, p_variant uuid, p_tag text) returns uuid
language plpgsql as $$
declare
  v_id uuid;
  v_line jsonb := jsonb_build_object('variantId', p_variant, 'sku', 'S1', 'name', 'Print', 'unitCents', 1500, 'quantity', 1,
                                     'lineCents', 1500, 'priceRowId', gen_random_uuid(), 'priceRevision', 1);
begin
  insert into public.shop_checkouts (market_id, currency, lines, subtotal_cents, shipping_cents, tax_cents, tax_included,
      total_cents, ship_to, customer_email, customer_name, locale, terms_version_id, terms_accepted_at, idempotency_key, expires_at,
      shipment_method, shipping_options, shipping_eta_min, shipping_eta_max, shipping_quotes_valid_until)
    values (p_market, 'EUR', jsonb_build_array(v_line), 1500, 500, 0, true, 2000,
      '{"name":"Ana","line1":"Rua 1","city":"Lisboa","postalCode":"1000-001","country":"PT"}'::jsonb,
      'l106-' || p_tag || '@example.pt', 'Ana', 'pt-PT', p_terms, now(), 'l106-' || p_tag, now() + interval '2 hours',
      'std', '[{"method":"std","shippingCents":500}]'::jsonb, 2, 4, now() + interval '1 hour')
    returning id into v_id;
  return v_id;
end $$;

create function pg_temp.mk_order(p_checkout uuid, p_awaiting boolean) returns uuid
language sql as $$
  select public.shop_order_create(
    case when p_awaiting then null else (select id from public.customers limit 1) end,
    'EUR', current_date,
    '{"name":"Ana","line1":"Rua 1","city":"Lisboa","postalCode":"1000-001","country":"PT"}'::jsonb || '{"recipient":"Ana"}'::jsonb,
    (select jsonb_build_array(jsonb_build_object('variantId', v.id, 'quantity', 1, 'unitPriceCents', 1500)) from public.product_variants v order by v.id limit 1),
    '[{"kind":"shipping","amountCents":500,"label":"Envio"}]'::jsonb,
    'checkout:' || p_checkout::text, null, p_awaiting)
$$;

create temp table ctx (k text primary key, v text);
grant select on ctx to public;

do $$
declare
  pt uuid := (select id from public.markets where country_code = 'PT');
  va uuid := (select id from public.product_variants order by id limit 1);
  admin_id uuid := (select p.id from public.profiles p join public.roles r on r.id = p.role_id
                     where r.key = 'admin' and r.is_system and p.status = 'approved' limit 1);
  terms uuid;
  k1 uuid;
  k2 uuid;
  k3 uuid;
  k4 uuid;
  k5 uuid;
  o1 uuid;
  o2 uuid;
  oc uuid;
  seq0 bigint;
  s text;
  acct uuid;
  h bytea := decode(repeat('b7', 32), 'hex');
  code text;
  oid uuid;
  viewer uuid := gen_random_uuid();
  viewer_role uuid;
  r jsonb;
begin
  if pt is null or va is null or admin_id is null then
    raise exception 'needs the PT market, a variant and an approved admin';
  end if;
  if not exists (select 1 from public.customers) then
    insert into public.customers (name, email) values ('L106', 'l106-customer@example.test');
  end if;
  insert into public.legal_document_versions (kind, locale, version_label, content_hash)
    values ('terms', 'pt-PT', 'l106-' || substr(md5(random()::text), 1, 8), repeat('a', 64)) returning id into terms;
  update public.shop_settings set checkout_ttl_minutes = 1440, store_paused = false;
  update public.markets set state = 'pilot' where id = pt;

  k1 := pg_temp.checkout(pt, terms, va, 'k1');
  select last_value into seq0 from public.order_number_seq;
  o1 := pg_temp.mk_order(k1, true);
  perform pg_temp.ok((select status from public.orders where id = o1) = 'awaiting_payment', 'awaiting status');
  perform pg_temp.ok((select number from public.orders where id = o1) is null, 'awaiting has no number');
  perform pg_temp.ok((select customer_id from public.orders where id = o1) is null, 'awaiting has no customer');
  perform pg_temp.ok((select confirmed_at from public.orders where id = o1) is null, 'awaiting not confirmed');
  perform pg_temp.ok((select checkout_id from public.orders where id = o1) = k1, 'checkout_id set');
  perform pg_temp.ok((select payment_terms from public.orders where id = o1) = 'prepaid', 'prepaid');
  perform pg_temp.ok((select due_date from public.orders where id = o1) = current_date, 'due date');
  perform pg_temp.ok(not exists (select 1 from public.receivables where order_id = o1), 'no receivable');
  perform pg_temp.ok(not exists (select 1 from public.customers where email = 'l106-k1@example.pt'), 'no customer created');
  perform pg_temp.ok((select last_value from public.order_number_seq) = seq0, 'sequence untouched');
  perform pg_temp.ok(exists (select 1 from public.order_status_log where order_id = o1 and action = 'awaiting_payment' and to_status = 'awaiting_payment'), 'log row');
  perform pg_temp.ok((select count(*) from public.order_items where order_id = o1) = 1
                     and (select amount_cents from public.order_charges where order_id = o1 and kind = 'shipping') = 500, 'lines and shipping charge');
  perform pg_temp.ok((select shipment_method from public.orders where id = o1) = 'std'
                     and (select shipment_price_cents from public.orders where id = o1) = 500
                     and (select shipment_eta_min_days from public.orders where id = o1) = 2
                     and (select shipment_eta_max_days from public.orders where id = o1) = 4
                     and (select shipment_options from public.orders where id = o1) = (select shipping_options from public.shop_checkouts where id = k1), 'shipping snapshot copied for a created checkout');
  perform pg_temp.expect(format($q$update public.orders set shipment_method = 'other' where id = %L$q$, o1), '');
  perform pg_temp.ok(pg_temp.mk_order(k1, true) = o1, 'replay returns the same order');
  perform pg_temp.expect(format($q$select public.shop_order_create((select id from public.customers limit 1), 'EUR', current_date, '{"a":1}'::jsonb, '[]'::jsonb, '[]'::jsonb, 'checkout:%s', null, true)$q$, k1), 'shop_order_invalid');
  perform pg_temp.expect($q$select public.shop_order_create(null, 'EUR', current_date, '{"a":1}'::jsonb, '[]'::jsonb, '[]'::jsonb, 'not-a-checkout', null, true)$q$, 'shop_order_invalid');
  perform pg_temp.expect(format($q$select public.shop_order_create(null, 'EUR', current_date, '{"a":1}'::jsonb, '[]'::jsonb, '[]'::jsonb, 'checkout:%s', null, false)$q$, gen_random_uuid()), 'customer_required');

  k2 := pg_temp.checkout(pt, terms, va, 'k2');
  oc := pg_temp.mk_order(k2, false);
  perform pg_temp.ok((select status from public.orders where id = oc) = 'confirmed' and (select number from public.orders where id = oc) like 'OS-%'
                     and (select checkout_id from public.orders where id = oc) is null
                     and exists (select 1 from public.order_status_log where order_id = oc and action = 'confirmed'), 'legacy path unchanged: confirmed, numbered');

  insert into ctx values ('control', oc::text), ('awaiting', o1::text);
  k3 := pg_temp.checkout(pt, terms, va, 'k3');
  o2 := pg_temp.mk_order(k3, true);
  update public.orders set status = 'expired', cancelled_at = now(), cancel_reason = 'payment_expired' where id = o2;
  insert into ctx values ('expired', o2::text);
  k4 := pg_temp.checkout(pt, terms, va, 'k4');
  oid := pg_temp.mk_order(k4, true);
  update public.orders set status = 'failed', cancelled_at = now(), cancel_reason = 'payment_failed' where id = oid;
  insert into ctx values ('failed', oid::text);

  insert into auth.users (id, email) values (viewer, 'l106-viewer@example.test');
  insert into public.roles (key, name) values ('l106_orders_view', 'l106_orders_view') returning id into viewer_role;
  insert into public.role_actions (role_id, action_key) values (viewer_role, 'orders.view');
  update public.profiles set status = 'approved', role_id = viewer_role where id = viewer;
  perform pg_temp.as_user(viewer);
  perform pg_temp.ok((select count(*) from public.orders where id in (select v::uuid from ctx where k in ('awaiting', 'expired', 'failed'))) = 0, 'RLS hides unpaid orders from orders.view');
  perform pg_temp.ok((select count(*) from public.order_items where order_id in (select v::uuid from ctx where k in ('awaiting', 'expired', 'failed'))) = 0, 'RLS hides unpaid order items');
  perform pg_temp.ok((select count(*) from public.order_status_log where order_id in (select v::uuid from ctx where k in ('awaiting', 'expired', 'failed'))) = 0
                     and (select count(*) from public.order_charges where order_id in (select v::uuid from ctx where k in ('awaiting', 'expired', 'failed'))) = 0, 'RLS hides log and charges of unpaid orders');
  perform pg_temp.ok((select count(*) from public.order_status_log where order_id = oc) > 0 and (select count(*) from public.order_charges where order_id = oc) = 1, 'log and charges of the confirmed order stay visible');
  perform pg_temp.ok((select count(*) from public.orders where id = oc) = 1 and (select count(*) from public.order_items where order_id = oc) = 1, 'RLS keeps the confirmed order');
  perform pg_temp.owner();
  insert into public.role_actions (role_id, action_key) values (viewer_role, 'orders.view_awaiting');
  perform pg_temp.as_user(viewer);
  perform pg_temp.ok((select count(*) from public.orders where id in (select v::uuid from ctx where k in ('awaiting', 'expired', 'failed'))) = 3
                     and (select count(*) from public.order_items where order_id in (select v::uuid from ctx where k in ('awaiting', 'expired', 'failed'))) = 3
                     and (select count(*) from public.order_charges where order_id in (select v::uuid from ctx where k in ('awaiting', 'expired', 'failed'))) = 3, 'orders.view_awaiting sees unpaid orders');
  perform pg_temp.owner();

  perform pg_temp.as_user(admin_id);
  foreach s in array array['awaiting', 'expired', 'failed'] loop
    oid := (select v::uuid from ctx where k = s);
    perform pg_temp.expect(format('select public.confirm_order(%L, null)', oid), 'order_awaiting_payment');
    perform pg_temp.expect(format($q$select public.cancel_order(%L, 'x', null)$q$, oid), 'order_awaiting_payment');
    perform pg_temp.expect(format($q$select public.set_order_blocked(%L, 'x')$q$, oid), 'order_awaiting_payment');
    perform pg_temp.expect(format($q$select public.add_order_task(%L, null, 't', null, null)$q$, oid), 'order_awaiting_payment');
    perform pg_temp.expect(format($q$select public.add_order_item(%L, null, '{}'::jsonb, 'x')$q$, oid), 'order_awaiting_payment');
    perform pg_temp.expect(format('select public.set_order_fair(%L, null)', oid), 'order_awaiting_payment');
    perform pg_temp.expect(format($q$select public.add_order_reference_link(%L, 't', 'https://x.test', null)$q$, oid), 'order_awaiting_payment');
    perform pg_temp.expect(format($q$select public.shop_invoice_register(%L, 'invoice', 'A', '1', current_date, 'ref', gen_random_uuid(), 1, null)$q$, oid), 'order_awaiting_payment');
    perform pg_temp.expect(format($q$select public.custom_request_attach_order(gen_random_uuid(), %L, 1)$q$, oid), 'order_awaiting_payment');
    perform pg_temp.expect(format($q$select public.pod_shipping_method_override(%L, 'std', 'reason', 1)$q$, oid), 'order_awaiting_payment');
  end loop;
  perform pg_temp.ok(pg_get_functiondef('public.chat_team_send(uuid,text,text)'::regprocedure) like '%order_status_unpaid%', 'chat_team_send carries the guard (its body check raises on chr(0) before the lock, so it cannot be called here)');
  perform pg_temp.owner();
  foreach s in array array['awaiting', 'expired', 'failed'] loop
    perform pg_temp.expect(format($q$select public.custom_order_link_prepare(%L, 'idem', null)$q$, (select v::uuid from ctx where k = s)), 'order_awaiting_payment');
  end loop;

  perform pg_temp.as_user(admin_id);
  perform public.shop_settings_set('{"order_before_payment_enabled": true}'::jsonb, null);
  perform public.shop_settings_set('{"order_before_payment_enabled": true}'::jsonb, null);
  perform pg_temp.ok((select order_before_payment_enabled from public.shop_settings) and (select count(*) from public.shop_order_before_payment_log) = 1
                     and (select enabled from public.shop_order_before_payment_log) and (select actor_id from public.shop_order_before_payment_log) = admin_id, 'flag on logged once');
  perform public.shop_settings_set('{"order_before_payment_enabled": false}'::jsonb, null);
  perform pg_temp.ok(not (select order_before_payment_enabled from public.shop_settings) and (select count(*) from public.shop_order_before_payment_log) = 2, 'flag off logged');
  perform pg_temp.expect($q$select public.shop_settings_set('{"order_before_payment_enabled": "x"}'::jsonb, null)$q$, 'setting_invalid');
  perform pg_temp.expect($q$select public.shop_settings_set('{"order_before_payment_enabled": "true"}'::jsonb, null)$q$, 'setting_invalid');
  perform pg_temp.expect($q$select public.shop_settings_set('{"order_before_payment_enabled": 1}'::jsonb, null)$q$, 'setting_invalid');
  perform pg_temp.expect($q$select public.shop_settings_set('{"order_before_payment_enabled": null}'::jsonb, null)$q$, 'setting_invalid');
  perform pg_temp.ok(not (select order_before_payment_enabled from public.shop_settings) and (select count(*) from public.shop_order_before_payment_log) = 2, 'non-boolean values change nothing and log nothing');
  perform pg_temp.owner();
  perform pg_temp.expect($q$update public.shop_order_before_payment_log set enabled = true$q$, '');

  insert into public.customer_accounts (email_norm) values ('l106-acct@example.com') returning id into acct;
  insert into public.customer_sessions (account_id, token_hash, method, idle_expires_at, expires_at)
    values (acct, h, 'email_code', now() + interval '1 day', now() + interval '2 days');
  perform set_config('session_replication_role', 'replica', true);
  update public.shop_checkouts set state = 'paid', paid_at = now(), account_id = acct, customer_email = 'l106-acct@example.com',
         order_id = case id when k1 then (select v::uuid from ctx where k = 'awaiting') when k2 then (select v::uuid from ctx where k = 'control')
                            when k3 then (select v::uuid from ctx where k = 'expired') else (select v::uuid from ctx where k = 'failed') end
   where id in (k1, k2, k3, k4);
  perform set_config('session_replication_role', 'origin', true);

  r := public.customer_orders_list(h, null, 20);
  perform pg_temp.ok(jsonb_array_length(r -> 'items') = 1 and (r -> 'items' -> 0 ->> 'status') = 'confirmed', 'customer list shows only the confirmed order: ' || r::text);
  foreach s in array array['awaiting', 'expired', 'failed'] loop
    code := (select public_code from public.orders where id = (select v::uuid from ctx where k = s));
    perform pg_temp.ok(public.customer_order_get(h, code) ->> 'status' = 'not_found', 'get hides ' || s);
    perform pg_temp.ok(public.customer_order_reorder_lines(h, code) ->> 'status' = 'not_found', 'reorder hides ' || s);
    perform pg_temp.ok(public.customer_cancel_order_of(h, code) is null, 'cancel_of hides ' || s);
    perform pg_temp.ok(public.customer_order_receipt_ref(h, code) ->> 'status' = 'not_found', 'receipt hides ' || s);
    perform pg_temp.ok(public.shop_tracking_order(code, 'l106-acct@example.com') is null, 'tracking hides ' || s);
    perform pg_temp.ok(public.customer_support_create(h, 'order', null, code, 'Assunto teste', 'Corpo', '[]'::jsonb) ->> 'status' = 'not_found', 'support hides ' || s);
    perform pg_temp.ok(public.customer_invoices_list(h, code) -> 'items' = '[]'::jsonb, 'invoices empty ' || s);
  end loop;
  code := (select public_code from public.orders where id = oc);
  perform pg_temp.ok(public.customer_order_get(h, code) ->> 'status' = 'ok', 'control order visible to its account');
  perform pg_temp.ok(public.shop_tracking_order(code, 'l106-acct@example.com') = oc, 'control tracking works');
  perform pg_temp.ok(jsonb_array_length(public.customer_custom_orders_list(h) -> 'items') = 0, 'custom list excludes unpaid');
end $$;

rollback;
