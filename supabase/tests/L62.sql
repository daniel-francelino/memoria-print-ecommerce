-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L62.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY, superuser)
-- Runs as the connecting superuser; roles are switched only for the privilege checks. Needs the migrations up to 20270129000100, the seeded PT market, the seeded provider 'gelato', one product variant without a
-- pod link, and an approved system admin profile. NOT executed yet.
begin;

create function pg_temp.expect(p_sql text, p_error text) returns void
language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlerrm = p_error or (p_error = 'permission denied' and sqlerrm like 'permission denied%') then
      return;
    end if;
    raise;
  end;
  raise exception 'expected error %, got none: %', p_error, p_sql;
end $$;

create function pg_temp.as_role(p_role text, p_user uuid default null) returns void
language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims',
    case when p_user is null then '' else json_build_object('sub', p_user::text, 'role', p_role)::text end, true);
  execute format('set local role %I', p_role);
end $$;

create function pg_temp.site_order(p_variant uuid, p_customer uuid) returns uuid
language plpgsql as $$
declare
  o uuid;
begin
  insert into public.orders (channel, status, delivery_method, delivery_address, customer_id)
  values ('site', 'confirmed', 'shipping',
          '{"recipient":"Ana","name":"Ana","line1":"Rua 1","city":"Lisboa","postalCode":"1000-001","country":"PT"}', p_customer)
  returning id into o;
  insert into public.order_items
    (order_id, line_no, variant_id, sku, product_name, description, offer, supply, unit_price_cents, quantity, approved_at)
  values (o, 1, p_variant, 'L62', 'Print', 'd', 'authorial', 'made_to_order', 1000, 2, now());
  insert into public.receivables (order_id, base_cents) values (o, 2000);
  insert into public.payments (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id)
  select r.id, 'receipt', 'card', 2000, 2000, current_date, gen_random_uuid() from public.receivables r where r.order_id = o;
  return o;
end $$;

create function pg_temp.delivered_attempt(p_order uuid, p_actor uuid, p_ext text) returns uuid
language plpgsql as $$
declare
  c jsonb := public.pod_send_claim(p_order, p_actor, false, null);
  v_id uuid := (c ->> 'pod_order_id')::uuid;
begin
  if c ->> 'status' <> 'claimed' then raise exception 'fixture claim: %', c; end if;
  update public.pod_orders set state = 'submitted', external_id = p_ext, lease_expires_at = null where id = v_id;
  update public.pod_orders set state = 'delivered', billed_cents = 1500 where id = v_id;
  update public.orders set status = 'completed' where id = p_order;
  return v_id;
end $$;

do $$
declare
  var uuid := (select v.id from public.product_variants v
                where not exists (select 1 from public.pod_variant_links l where l.variant_id = v.id) limit 1);
  admin_id uuid := (select p.id from public.profiles p join public.roles r on r.id = p.role_id
                     where r.key = 'admin' and r.is_system and p.status = 'approved' limit 1);
  plain_id uuid := (select p.id from public.profiles p join public.roles r on r.id = p.role_id
                     where not (r.key = 'admin' and r.is_system) and p.status = 'approved'
                       and not exists (select 1 from public.role_actions ra where ra.role_id = r.id and ra.action_key = 'pod.reprint')
                     limit 1);
  link uuid; att uuid; cust uuid;
  oa uuid; ob uuid; oc uuid; od uuid; oe uuid; o_x uuid;
  pa uuid; pb uuid; pc uuid; pd uuid; pe uuid; ver int; np uuid; nc uuid; ev jsonb; ful_before int;
  c jsonb; c2 jsonb;
  num text;
  pay_before int; rec_before bigint;
begin
  if var is null or admin_id is null then
    raise exception 'needs one variant without a pod link and an approved admin';
  end if;
  if not exists (select 1 from public.actions where key = 'pod.reprint') then raise exception 'action pod.reprint exists'; end if;
  if exists (select 1 from public.role_actions where action_key = 'pod.reprint') then
    raise exception 'pod.reprint is not assigned to any role';
  end if;

  insert into public.customers (name, email) values ('Ana L62', 'ana-l62@example.com') returning id into cust;
  oa := pg_temp.site_order(var, cust);
  ob := pg_temp.site_order(var, cust);
  oc := pg_temp.site_order(var, cust);
  od := pg_temp.site_order(var, cust);
  oe := pg_temp.site_order(var, cust);

  insert into public.pod_variant_links (variant_id, provider, product_uid, status, verified_by, verified_at)
  values (var, 'gelato', 'l62-uid', 'verified', admin_id, now()) returning id into link;
  insert into public.pod_variant_destinations (link_id, country_code, status, evidence, verified_by, verified_at)
  values (link, 'PT', 'verified', 'l62 evidence', admin_id, now());
  foreach o_x in array array[oa, ob, oc, od, oe] loop
    insert into public.order_attachments (order_id, title, storage_key, checksum, mime, size_bytes)
    values (o_x, 'Art', 'l62/att-' || gen_random_uuid()::text, 'l62a', 'image/png', 100) returning id into att;
    insert into public.print_files
      (link_id, variant_id, order_attachment_id, storage_key, source_checksum, spec, spec_hash, mime, size_bytes, width_px, height_px, status)
    values (link, var, att, 'l62/a.png', repeat('a', 64), '{}', repeat('b', 64), 'image/png', 100, 3000, 2000, 'ready');
  end loop;
  update public.markets set state = 'open' where country_code = 'PT';
  update public.pod_providers set active = true where code = 'gelato';
  insert into public.pod_cost_quotes
    (link_id, variant_id, provider, product_uid, country_code, currency, product_cents, shipping_cents, shipment_method, environment, source)
  values (link, var, 'gelato', 'l62-uid', 'PT', 'EUR', 1000, 500, 'l62-standard',
          (select environment from public.pod_providers where code = 'gelato'), 'manual');

  pa := pg_temp.delivered_attempt(oa, admin_id, 'ext-a');
  pb := pg_temp.delivered_attempt(ob, admin_id, 'ext-b');
  pc := pg_temp.delivered_attempt(oc, admin_id, 'ext-c');
  pd := pg_temp.delivered_attempt(od, admin_id, 'ext-d');
  pe := pg_temp.delivered_attempt(oe, admin_id, 'ext-e');
  if (select reason from public.pod_orders where id = pa) <> 'initial' then raise exception 'first attempt reason is initial'; end if;

  perform pg_temp.as_role('anon');
  perform pg_temp.expect(format('select public.pod_reprint_prepare(%L, 1, %L, %L, %L, %L, true)', gen_random_uuid(), admin_id, 'other', 'brand', 'motivo'), 'permission denied');
  perform pg_temp.as_role('authenticated', admin_id);
  perform pg_temp.expect(format('select public.pod_reprint_prepare(%L, 1, %L, %L, %L, %L, true)', gen_random_uuid(), admin_id, 'other', 'brand', 'motivo'), 'permission denied');
  perform pg_temp.expect(format('select public.pod_reprint_estimate(%L)', pa), 'permission denied');
  perform pg_temp.expect(format('select public.pod_reprint_blockers(%L, %L)', oa, 'x'), 'permission denied');
  perform pg_temp.expect(format('insert into public.pod_reprints (order_id, pod_order_id, previous_pod_order_id, reason_code, cost_bearer, note, currency, requested_by) values (%L, %L, %L, %L, %L, %L, %L, %L)', oa, pa, pb, 'other', 'brand', 'abc', 'EUR', admin_id), 'permission denied');
  c := public.pod_reprint_preview(oa);
  if (c ->> 'eligible')::boolean is not true or (c ->> 'estimated_cents')::bigint <> 2 * 1000 + 500 or (c ->> 'reprint_limit')::int <> 1 then
    raise exception 'preview: eligible, estimate = 2*1000 + 500, limit 1: %', c;
  end if;
  reset role;
  perform pg_temp.as_role('service_role');
  perform pg_temp.expect(format('update public.pod_orders set reason = %L where id = %L', 'reprint', pa), 'permission denied');
  perform pg_temp.expect(format('insert into public.pod_reprints (order_id, pod_order_id, previous_pod_order_id, reason_code, cost_bearer, note, currency, requested_by) values (%L, %L, %L, %L, %L, %L, %L, %L)', oa, pa, pb, 'other', 'brand', 'abc', 'EUR', admin_id), 'permission denied');
  reset role;
  if plain_id is not null then
    perform pg_temp.as_role('authenticated', plain_id);
    perform pg_temp.expect(format('select public.pod_reprint_preview(%L)', oa), 'forbidden');
    reset role;
  end if;

  select number into num from public.orders where id = oa;
  ver := (select version from public.pod_orders where id = pa);
  pay_before := (select count(*) from public.payments);
  rec_before := (select sum(base_cents) from public.receivables where order_id = oa);

  if plain_id is not null then
    perform pg_temp.expect(format('select public.pod_reprint_prepare(%L, %s, %L, %L, %L, %L, true)', pa, ver, plain_id, 'production_defect', 'brand', 'rachada'), 'pod_send_actor_invalid');
  end if;
  perform pg_temp.expect(format('select public.pod_reprint_prepare(%L, %s, %L, %L, %L, %L, false)', pa, ver, admin_id, 'production_defect', 'brand', 'rachada'), 'pod_reprint_unconfirmed');
  perform pg_temp.expect(format('select public.pod_reprint_prepare(%L, %s, %L, %L, %L, %L, null)', pa, ver, admin_id, 'production_defect', 'brand', 'rachada'), 'pod_reprint_unconfirmed');
  perform pg_temp.expect(format('select public.pod_reprint_prepare(%L, %s, %L, %L, %L, %L, true)', pa, ver, admin_id, 'production_defect', 'brand', 'ab'), 'pod_send_reason_required');
  perform pg_temp.expect(format('select public.pod_reprint_prepare(%L, %s, %L, %L, %L, %L, true)', pa, ver, admin_id, 'bogus', 'brand', 'rachada'), 'pod_reprint_invalid');
  perform pg_temp.expect(format('select public.pod_reprint_prepare(%L, %s, %L, %L, %L, %L, true)', pa, ver, admin_id, 'other', 'supplier', 'rachada'), 'pod_reprint_invalid');
  perform pg_temp.expect(format('select public.pod_reprint_prepare(%L, %s, %L, %L, %L, %L, true)', gen_random_uuid(), ver, admin_id, 'other', 'brand', 'rachada'), 'pod_order_invalid');
  perform pg_temp.expect(format('select public.pod_reprint_prepare(%L, %s, %L, %L, %L, %L, true)', pa, ver + 5, admin_id, 'other', 'brand', 'rachada'), 'version_conflict');
  perform pg_temp.expect(format('insert into public.pod_reprints (order_id, pod_order_id, previous_pod_order_id, reason_code, cost_bearer, note, currency, requested_by) values (%L, %L, %L, %L, %L, %L, %L, %L)', oa, pa, pb, 'bogus', 'brand', 'abc', 'EUR', admin_id), 'pod_reprints_reason_code_check');
  if (select count(*) from public.pod_orders where order_id = oa) <> 1 then raise exception 'refused reprints change nothing'; end if;

  perform pg_temp.expect(format('update public.pod_orders set state = %L where id = %L', 'superseded', pa), 'pod_state_invalid');
  perform pg_temp.expect(format('update public.pod_orders set reason = %L where id = %L', 'reprint', pa), 'pod_order_immutable');
  perform pg_temp.expect(format('insert into public.pod_orders (order_id, provider, attempt_no, reference_id, ship_to, currency, sent_by, confirmed_previous_failed_by, confirmed_previous_failed_at, resend_searched_reference, resend_searched_at) values (%L, %L, 2, %L, %L, %L, %L, %L, now(), %L, now())', oa, 'gelato', (select number from public.orders where id = oa) || '-R2', '{}', 'EUR', admin_id, admin_id, 'x'), 'pod_send_blocked');

  update public.markets set state = 'closed' where country_code = 'PT';
  c2 := public.pod_reprint_prepare(pa, ver, admin_id, 'production_defect', 'brand', 'rachada', true);
  if c2 ->> 'status' <> 'blocked' or not (c2 -> 'blockers') ? 'market_closed' or (c2 -> 'blockers') ? 'already_sent'
     or (c2 -> 'blockers') ? 'order_not_open' then
    raise exception 'the send gate still applies, without already_sent and without order_not_open for a completed order: %', c2;
  end if;
  if (select state from public.pod_orders where id = pa) <> 'delivered' then raise exception 'a blocked reprint does not supersede'; end if;
  update public.markets set state = 'open' where country_code = 'PT';

  insert into public.payment_refunds (receivable_id, original_payment_id, provider, amount_cents, currency, reason, idempotency_key)
  select r.id, p.id, 'stripe', 100, 'EUR', 'l62', 'l62-refund'
    from public.receivables r join public.payments p on p.receivable_id = r.id where r.order_id = od limit 1;
  c2 := public.pod_reprint_prepare(pd, (select version from public.pod_orders where id = pd), admin_id, 'other', 'brand', 'rachada', true);
  if c2 ->> 'status' <> 'blocked' or not (c2 -> 'blockers') ? 'refund_exists' then raise exception 'a refund blocks the reprint: %', c2; end if;

  update public.orders set status = 'cancelled' where id = ob;
  c2 := public.pod_reprint_prepare(pb, (select version from public.pod_orders where id = pb), admin_id, 'other', 'brand', 'rachada', true);
  if c2 ->> 'status' <> 'blocked' or not (c2 -> 'blockers') ? 'order_not_open' then raise exception 'a cancelled order is not reprinted: %', c2; end if;

  insert into public.return_requests (order_id, country, currency, reason, window_days, delivered_at, lines_cents, requested_by)
  values (oe, 'PT', 'EUR', 'return open', 14, now(), 1000, admin_id);
  c2 := public.pod_reprint_prepare(pe, (select version from public.pod_orders where id = pe), admin_id, 'other', 'brand', 'rachada', true);
  if c2 ->> 'status' <> 'blocked' or not (c2 -> 'blockers') ? 'return_open' then raise exception 'an open return blocks the reprint: %', c2; end if;

  c := public.pod_reprint_prepare(pa, ver, admin_id, 'production_defect', 'gelato_claim', '  moldura rachada  ', true);
  if c ->> 'status' <> 'claimed' or c ->> 'reference_id' <> num || '-R2' then raise exception 'reprint claims attempt 2: %', c; end if;
  if (select state from public.pod_orders where id = pa) <> 'superseded' then raise exception 'delivered attempt is superseded (frozen)'; end if;
  if not exists (select 1 from public.pod_orders
                  where id = (c ->> 'pod_order_id')::uuid and attempt_no = 2 and state = 'submitting' and reason = 'reprint'
                    and manual_send and manual_reason like 'production_defect: %') then
    raise exception 'attempt 2 is a manual reprint with the reason code';
  end if;
  if (select count(*) from public.pod_orders where order_id = oa and state not in ('superseded', 'canceled')) <> 1 then
    raise exception 'exactly one live attempt';
  end if;
  if not exists (select 1 from public.pod_reprints
                  where order_id = oa and pod_order_id = (c ->> 'pod_order_id')::uuid and previous_pod_order_id = pa
                    and reason_code = 'production_defect' and cost_bearer = 'gelato_claim' and note = 'moldura rachada'
                    and estimated_cost_cents = 2500 and currency = 'EUR' and requested_by = admin_id) then
    raise exception 'reprint recorded with bearer, note and estimate';
  end if;
  if not exists (select 1 from public.order_status_log where order_id = oa and action = 'pod_reprint' and actor_id = admin_id) then
    raise exception 'reprint audited';
  end if;
  if (select count(*) from public.payments) <> pay_before
     or (select sum(base_cents) from public.receivables where order_id = oa) <> rec_before
     or (select count(*) from public.payment_refunds where receivable_id in (select id from public.receivables where order_id = oa)) <> 0 then
    raise exception 'a reprint creates no payment, no charge and no refund';
  end if;
  if (select status from public.orders where id = oa) <> 'completed' then raise exception 'order status untouched'; end if;

  c2 := public.pod_reprint_prepare(pa, ver, admin_id, 'production_defect', 'gelato_claim', 'moldura rachada', true);
  if c2 ->> 'status' <> 'in_progress' or c2 ->> 'pod_order_id' <> c ->> 'pod_order_id' then raise exception 'double click: %', c2; end if;
  if (select count(*) from public.pod_orders where order_id = oa) <> 2 or (select count(*) from public.pod_reprints where order_id = oa) <> 1 then
    raise exception 'double click creates nothing';
  end if;

  perform pg_temp.expect(format('update public.pod_reprints set note = %L', 'xyz'), 'shop_record_immutable');
  perform pg_temp.expect(format('delete from public.pod_reprints'), 'shop_record_immutable');
  perform pg_temp.expect(format('update public.pod_orders set state = %L where id = %L', 'failed', pa), 'pod_order_immutable');

  np := (c ->> 'pod_order_id')::uuid;
  update public.pod_orders set state = 'submitted', external_id = 'ext-a2', lease_expires_at = null where id = np;
  ful_before := (select count(*) from public.order_fulfillments where order_id = oa);
  perform public.pod_shipment_record(np, null, null, 'webhook', 'DHL', 'TRK-R2', null, null);
  if not exists (select 1 from public.pod_shipments where pod_order_id = np and tracking_code = 'TRK-R2' and state = 'shipped')
     or (select state from public.pod_orders where id = np) <> 'shipped'
     or (select count(*) from public.order_fulfillments where order_id = oa) <> ful_before
     or (select status from public.orders where id = oa) <> 'completed' then
    raise exception 'tracking of a reprint on a completed order: recorded, no new fulfillment, order stays completed';
  end if;
  ev := public.pod_event_ingest('gelato', 'ev-l62-1', 'order_status_updated', false, '{"externalId":"ext-a2","status":"delivered"}'::jsonb);
  perform public.pod_event_confirm((ev ->> 'event_id')::uuid, 'ext-a2', 'delivered');
  perform public.pod_event_process((ev ->> 'event_id')::uuid, false);
  if (select state from public.pod_orders where id = np) <> 'delivered'
     or exists (select 1 from public.pod_exceptions where order_id = oa)
     or not exists (select 1 from public.pod_shipments where pod_order_id = np and state = 'delivered') then
    raise exception 'the reprint delivered event opens no tracking_missing / review_hold';
  end if;
  ev := public.pod_event_ingest('gelato', 'ev-l62-2', 'order_status_updated', false, '{"externalId":"ext-a","status":"delivered"}'::jsonb);
  c2 := public.pod_event_process((ev ->> 'event_id')::uuid, false);
  if c2 ->> 'state' <> 'ignored' or c2 ->> 'reason' <> 'not_forward' or exists (select 1 from public.pod_exceptions where order_id = oa) then
    raise exception 'a late event on the superseded original opens no provider_order_exists: %', c2;
  end if;
  if (select count(*) from public.ops_order_margin_rows(now() - interval '1 day') r where r.order_id = oa) <> 1
     or not exists (select 1 from public.ops_order_margin_rows(now() - interval '1 day') r
                     where r.order_id = oa and r.billed_cents = 1500 and r.reprint_cost_cents = 2500 and r.reprint_attempts = 1) then
    raise exception 'margin keeps the original cost and revenue window and shows the reprint cost apart';
  end if;
  perform pg_temp.expect(format('select public.pod_reprint_prepare(%L, %s, %L, %L, %L, %L, true)', (c ->> 'pod_order_id')::uuid,
    (select version from public.pod_orders where id = (c ->> 'pod_order_id')::uuid), admin_id, 'other', 'brand', 'segunda'), 'pod_reprint_limit_reached');

  nc := (public.pod_reprint_prepare(pc, (select version from public.pod_orders where id = pc), admin_id, 'shipping_damage', 'brand', 'quebrou', true) ->> 'pod_order_id')::uuid;
  update public.pod_orders set state = 'submitted', external_id = 'ext-c2', lease_expires_at = null where id = nc;
  update public.pod_orders set state = 'canceled' where id = nc;
  perform pg_temp.expect(format('select public.pod_cancel_refund_target(%L, %L, false, null)', nc, admin_id), 'pod_cancel_refund_blocked');
  perform pg_temp.expect(format('select public.pod_reprint_prepare(%L, %s, %L, %L, %L, %L, true)', pc, 99, admin_id, 'other', 'brand', 'segunda'), 'version_conflict');

  perform pg_temp.as_role('authenticated', admin_id);
  if public.pod_reprint_limit_set(2, 1) <> 2 then raise exception 'limit raised to 2 (version 1 -> 2)'; end if;
  perform pg_temp.expect(format('select public.pod_reprint_limit_set(2, 1)'), 'version_conflict');
  perform pg_temp.expect(format('select public.pod_reprint_limit_set(11, 2)'), 'pod_reprint_limit_invalid');
  reset role;
  c2 := public.pod_reprint_prepare((select id from public.pod_orders where order_id = oa and attempt_no = 2),
          (select version from public.pod_orders where order_id = oa and attempt_no = 2), admin_id, 'wrong_item', 'customer', 'item trocado', true);
  if c2 ->> 'status' <> 'claimed' or c2 ->> 'reference_id' <> num || '-R3'
     or (select reason from public.pod_orders where id = (c2 ->> 'pod_order_id')::uuid) <> 'reprint' then
    raise exception 'second reprint after raising the limit: %', c2;
  end if;
  reset role;
end $$;

rollback;
