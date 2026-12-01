-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L63.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY, superuser)
-- Runs as the connecting superuser; roles are switched only for the privilege checks. Needs the migrations up to 20270130000100, the seeded PT market, the seeded provider 'gelato', one product variant without a
-- pod link, and an approved system admin profile. NOT executed yet. Not covered: a cost line linked to a real L62 reprint (success path).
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
          '{"recipient":"Ana","name":"Ana","line1":"Rua 1","city":"Lisboa","postalCode":"1000-001","country":"PT","phone":"999"}', p_customer)
  returning id into o;
  insert into public.order_items
    (order_id, line_no, variant_id, sku, product_name, description, offer, supply, unit_price_cents, quantity, approved_at)
  values (o, 1, p_variant, 'L63', 'Print', 'd', 'authorial', 'made_to_order', 1000, 2, now());
  insert into public.receivables (order_id, base_cents) values (o, 2000);
  insert into public.payments
    (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, source, provider, external_ref)
  select r.id, 'receipt', 'card', 2000, 2000, current_date, gen_random_uuid(), 'gateway', 'stripe', 'pi_l63_' || replace(o::text, '-', '')
    from public.receivables r where r.order_id = o;
  return o;
end $$;

create function pg_temp.run(p_event text, p_payload jsonb) returns jsonb
language plpgsql as $$
declare
  v uuid;
begin
  insert into public.payment_gateway_events (provider, event_id, type, livemode, payload)
  values ('stripe', p_event, 'test.event', false, public.gateway_event_payload_sanitize(p_payload))
  returning id into v;
  return public.gateway_event_process(v, false);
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
                       and not exists (select 1 from public.role_actions ra where ra.role_id = r.id and ra.action_key in ('payments.resolve', 'pod.send'))
                     limit 1);
  link uuid; att uuid; cust uuid; oa uuid; ob uuid; pa uuid; pay uuid; dsp uuid;
  c jsonb; c2 jsonb; pack1 uuid; pack2 uuid; ex uuid; exv int; costs_before int; pay_before int; snap jsonb;
begin
  if var is null or admin_id is null then
    raise exception 'needs one variant without a pod link and an approved admin';
  end if;
  insert into public.customers (name, email) values ('Ana L63', 'ana-l63@example.com') returning id into cust;
  oa := pg_temp.site_order(var, cust);
  ob := pg_temp.site_order(var, cust);
  insert into public.pod_variant_links (variant_id, provider, product_uid, status, verified_by, verified_at)
  values (var, 'gelato', 'l63-uid', 'verified', admin_id, now()) returning id into link;
  insert into public.pod_variant_destinations (link_id, country_code, status, evidence, verified_by, verified_at)
  values (link, 'PT', 'verified', 'l63 evidence', admin_id, now());
  insert into public.order_attachments (order_id, title, storage_key, checksum, mime, size_bytes)
  values (ob, 'Art', 'l63/a.png', 'l63a', 'image/png', 100) returning id into att;
  insert into public.print_files
    (link_id, variant_id, order_attachment_id, storage_key, source_checksum, spec, spec_hash, mime, size_bytes, width_px, height_px, status)
  values (link, var, att, 'l63/a.png', repeat('a', 64), '{}', repeat('b', 64), 'image/png', 100, 3000, 2000, 'ready');
  update public.markets set state = 'open' where country_code = 'PT';
  update public.pod_providers set active = true where code = 'gelato';

  select p.id into pay from public.payments p join public.receivables r on r.id = p.receivable_id where r.order_id = oa limit 1;
  c := pg_temp.run('evt_l63_d1', jsonb_build_object(
    'kind', 'dispute.opened', 'refs', jsonb_build_object('disputeId', 'dp_l63_1', 'paymentId', (select external_ref from public.payments where id = pay)),
    'money', jsonb_build_object('amountCents', 2000, 'currency', 'EUR'), 'objectStatus', 'needs_response',
    'dispute', jsonb_build_object('reason', 'Product_Not_Received!', 'evidenceDueAt', '2099-01-10T00:00:00.000Z', 'junk', 'x')));
  select id into dsp from public.payment_disputes where external_id = 'dp_l63_1';
  if dsp is null or not exists (select 1 from public.payment_disputes
                                 where id = dsp and reason = 'product_not_received' and evidence_due_at = '2099-01-10T00:00:00Z') then
    raise exception 'the webhook stores the dispute reason and the evidence deadline: %', c;
  end if;
  if public.gateway_event_payload_sanitize('{"dispute":{"evidenceDueAt":"tomorrow","reason":"x y"}}'::jsonb) -> 'dispute' ? 'evidenceDueAt' then
    raise exception 'a non-ISO deadline is dropped by the sanitizer';
  end if;
  c := pg_temp.run('evt_l63_d1b', jsonb_build_object(
    'kind', 'dispute.updated', 'refs', jsonb_build_object('disputeId', 'dp_l63_1', 'paymentId', (select external_ref from public.payments where id = pay)),
    'money', jsonb_build_object('amountCents', 2000, 'currency', 'EUR'), 'objectStatus', 'needs_response',
    'dispute', jsonb_build_object('reason', 'other', 'evidenceDueAt', '2099-01-12T00:00:00.000Z')));
  if not exists (select 1 from public.payment_disputes
                  where id = dsp and reason = 'product_not_received' and evidence_due_at = '2099-01-12T00:00:00Z') then
    raise exception 'a later event moves the deadline but never rewrites the reason';
  end if;
  update public.payment_disputes set evidence_due_at = now() + interval '10 days' where id = dsp;
  pay_before := (select count(*) from public.payments);

  perform pg_temp.as_role('anon');
  perform pg_temp.expect(format('select public.dispute_evidence_build(%L)', dsp), 'permission denied');
  perform pg_temp.as_role('authenticated', admin_id);
  perform pg_temp.expect(format('select public.dispute_evidence_snapshot(%L)', dsp), 'permission denied');
  perform pg_temp.expect(format('select snapshot from public.dispute_evidence_packs'), 'permission denied');
  perform pg_temp.expect(format('insert into public.dispute_evidence_packs (dispute_id, revision, order_id, payment_id, amount_cents, currency, snapshot, snapshot_hash, built_by) values (%L, 1, %L, %L, 1, %L, %L, %L, %L)', dsp, oa, pay, 'EUR', '{}', repeat('a', 64), admin_id), 'permission denied');
  perform pg_temp.expect(format('select public.dispute_evidence_build(%L)', gen_random_uuid()), 'dispute_evidence_not_found');
  c := public.dispute_evidence_build(dsp);
  pack1 := (c ->> 'pack_id')::uuid;
  if (c ->> 'revision')::int <> 1 or (c ->> 'replay')::boolean then raise exception 'first pack is revision 1: %', c; end if;
  c2 := public.dispute_evidence_build(dsp);
  if (c2 ->> 'replay')::boolean is not true or (c2 ->> 'pack_id')::uuid <> pack1 then raise exception 'same data replays: %', c2; end if;
  reset role;

  select snapshot into snap from public.dispute_evidence_packs where id = pack1;
  if snap #>> '{customer,email}' <> 'ana-l63@example.com' or snap #>> '{shipping_address,country}' <> 'PT'
     or (snap #>> '{payment,amount_cents}')::bigint <> 2000 or snap #>> '{shipping_address,line1}' <> 'Rua 1'
     or not (snap -> 'gaps') ? 'tracking' or not (snap -> 'gaps') ? 'terms' then
    raise exception 'snapshot has customer, address, payment and lists the gaps: %', snap;
  end if;
  if snap::text ~* '(phone|card_|ip_hash|client_ip)' then raise exception 'snapshot carries no phone, card or ip data: %', snap; end if;
  if (select snapshot_hash from public.dispute_evidence_packs where id = pack1) <> encode(sha256(convert_to(snap::text, 'UTF8')), 'hex') then
    raise exception 'hash is sha256 of the snapshot';
  end if;
  perform pg_temp.expect(format('update public.dispute_evidence_packs set snapshot = %L where id = %L', '{}', pack1), 'shop_record_immutable');
  perform pg_temp.expect(format('delete from public.dispute_evidence_packs where id = %L', pack1), 'shop_record_immutable');

  insert into public.order_items (order_id, line_no, variant_id, sku, product_name, description, offer, supply, unit_price_cents, quantity)
  values (oa, 2, var, 'L63b', 'Extra', 'd', 'authorial', 'made_to_order', 100, 1);
  perform pg_temp.as_role('authenticated', admin_id);
  c2 := public.dispute_evidence_build(dsp);
  pack2 := (c2 ->> 'pack_id')::uuid;
  if (c2 ->> 'revision')::int <> 2 or pack2 = pack1 then raise exception 'changed data builds revision 2: %', c2; end if;
  perform pg_temp.expect(format('select public.dispute_evidence_decide(%L, %L, null)', pack1, 'approved'), 'dispute_evidence_stale');
  perform pg_temp.expect(format('select public.dispute_evidence_decide(%L, %L, null)', pack2, 'bogus'), 'dispute_evidence_invalid');
  perform pg_temp.expect(format('select public.dispute_evidence_decide(%L, %L, null)', pack2, 'rejected'), 'dispute_evidence_invalid');
  perform pg_temp.expect(format('select public.dispute_evidence_decide(%L, %L, null)', pack2, 'exported'), 'dispute_evidence_invalid');
  perform pg_temp.expect(format('select public.dispute_evidence_export(%L)', pack2), 'dispute_evidence_not_approved');
  perform pg_temp.expect(format('select public.dispute_evidence_decide(%L, %L, %L)', pack2, 'submitted', 'ref abc'), 'dispute_evidence_not_approved');
  if (public.dispute_evidence_overview(oa) -> 0 ->> 'pack_status') <> 'draft' or (public.dispute_evidence_overview(oa) -> 0 ->> 'due_state') <> 'ok' then
    raise exception 'overview: draft pack, deadline ok';
  end if;
  c := public.dispute_evidence_decide(pack2, 'approved', null);
  if (c ->> 'replay')::boolean then raise exception 'approve is not a replay'; end if;
  if (public.dispute_evidence_decide(pack2, 'approved', null) ->> 'replay')::boolean is not true then raise exception 'approve replays'; end if;
  perform pg_temp.expect(format('select public.dispute_evidence_decide(%L, %L, %L)', pack2, 'rejected', 'tarde demais'), 'dispute_evidence_decided');
  if (public.dispute_evidence_export(pack2) ->> 'snapshot_hash') is null then raise exception 'export returns the snapshot'; end if;
  perform public.dispute_evidence_export(pack2);
  if (select count(*) from public.dispute_evidence_reviews where pack_id = pack2 and action = 'exported') <> 2 then
    raise exception 'every export is logged';
  end if;
  perform public.dispute_evidence_decide(pack2, 'submitted', 'enviado no painel Stripe');
  if (public.dispute_evidence_decide(pack2, 'submitted', 'enviado no painel Stripe') ->> 'replay')::boolean is not true then
    raise exception 'submit replays';
  end if;
  perform pg_temp.expect(format('select public.dispute_evidence_build(%L)', dsp), 'dispute_evidence_submitted');
  reset role;
  if exists (select 1 from public.order_status_log where order_id = oa and action like 'dispute_evidence_%' and reason !~ '^rev [0-9]+( [0-9a-f]{64})?$') then
    raise exception 'the order log keeps only a short code, never the free-text note';
  end if;
  perform pg_temp.expect(format('update public.dispute_evidence_reviews set note = %L', 'xyz'), 'shop_record_immutable');
  if (select state from public.payment_disputes where id = dsp) <> 'needs_response' or (select count(*) from public.payments) <> pay_before then
    raise exception 'the app never changes the dispute state (webhook only) and never touches payments';
  end if;

  update public.payment_disputes set state = 'under_review' where id = dsp;
  perform pg_temp.as_role('authenticated', admin_id);
  perform pg_temp.expect(format('select public.dispute_evidence_build(%L)', dsp), 'dispute_evidence_not_open');
  reset role;

  insert into public.payment_disputes (provider, external_id, payment_id, amount_cents, currency, evidence_due_at)
  values ('stripe', 'dp_l63_2', pay, 100, 'EUR', now() - interval '1 day') returning id into dsp;
  perform pg_temp.as_role('authenticated', admin_id);
  pack1 := (public.dispute_evidence_build(dsp) ->> 'pack_id')::uuid;
  reset role;
  if (select snapshot #>> '{shipping_address,line1}' from public.dispute_evidence_packs where id = pack1) is not null
     or (select snapshot #>> '{shipping_address,city}' from public.dispute_evidence_packs where id = pack1) is null then
    raise exception 'a dispute without a card-fraud or non-delivery reason keeps only city and country';
  end if;
  perform pg_temp.as_role('authenticated', admin_id);
  perform pg_temp.expect(format('select public.dispute_evidence_decide(%L, %L, null)', pack1, 'approved'), 'dispute_evidence_overdue');
  perform public.dispute_evidence_decide(pack1, 'rejected', 'faltam provas');
  perform pg_temp.expect(format('select public.dispute_evidence_decide(%L, %L, null)', pack1, 'approved'), 'dispute_evidence_decided');
  reset role;
  if plain_id is not null then
    perform pg_temp.as_role('authenticated', plain_id);
    perform pg_temp.expect(format('select public.dispute_evidence_build(%L)', dsp), 'forbidden');
    perform pg_temp.expect('select public.dispute_evidence_overview(null)', 'forbidden');
    reset role;
  end if;

  pa := pg_temp.delivered_attempt(ob, admin_id, 'ext-l63');
  c := public.pod_exception_open((select number from public.orders where id = ob), 'customs_held', admin_id, 'retido na alfandega', null);
  ex := (c ->> 'exception_id')::uuid;
  exv := (c ->> 'version')::int;
  costs_before := (select count(*) from public.pod_exception_costs);
  pay_before := (select count(*) from public.payments);

  perform pg_temp.as_role('authenticated', admin_id);
  perform pg_temp.expect(format('select public.pod_exception_cost_record(%L, %s, %L, %L, %L, %L, 100, %L, null, %L)', ex, exv, admin_id, 'key-l63-0001', 'customs_duty', 'customer', 'EUR', 'taxa'), 'permission denied');
  reset role;
  perform pg_temp.as_role('service_role');
  if plain_id is not null then
    perform pg_temp.expect(format('select public.pod_exception_cost_record(%L, %s, %L, %L, %L, %L, 100, %L, null, %L)', ex, exv, plain_id, 'key-l63-0001', 'customs_duty', 'customer', 'EUR', 'taxa'), 'pod_exception_actor_invalid');
  end if;
  perform pg_temp.expect(format('select public.pod_exception_cost_record(%L, %s, %L, %L, %L, %L, 100, %L, null, %L)', ex, exv, admin_id, 'short', 'customs_duty', 'customer', 'EUR', 'taxa'), 'pod_exception_cost_invalid');
  perform pg_temp.expect(format('select public.pod_exception_cost_record(%L, %s, %L, %L, %L, %L, 100, %L, null, %L)', ex, exv, admin_id, 'key-l63-0001', 'bogus', 'customer', 'EUR', 'taxa'), 'pod_exception_cost_invalid');
  perform pg_temp.expect(format('select public.pod_exception_cost_record(%L, %s, %L, %L, %L, %L, 100, %L, null, %L)', ex, exv, admin_id, 'key-l63-0001', 'customs_duty', 'supplier', 'EUR', 'taxa'), 'pod_exception_cost_invalid');
  perform pg_temp.expect(format('select public.pod_exception_cost_record(%L, %s, %L, %L, %L, %L, -5, %L, null, %L)', ex, exv, admin_id, 'key-l63-0001', 'customs_duty', 'customer', 'EUR', 'taxa'), 'pod_exception_cost_invalid');
  perform pg_temp.expect(format('select public.pod_exception_cost_record(%L, %s, %L, %L, %L, %L, 100, %L, null, %L)', ex, exv, admin_id, 'key-l63-0001', 'customs_duty', 'customer', 'XXX', 'taxa'), 'pod_exception_cost_invalid');
  perform pg_temp.expect(format('select public.pod_exception_cost_record(%L, %s, %L, %L, %L, null, null, null, %L, %L)', ex, exv, admin_id, 'key-l63-0001', 'reshipment', gen_random_uuid(), 'reenvio'), 'pod_exception_cost_invalid');
  perform pg_temp.expect(format('select public.pod_exception_cost_record(%L, %s, %L, %L, %L, %L, 100, %L, null, %L)', gen_random_uuid(), exv, admin_id, 'key-l63-0001', 'customs_duty', 'customer', 'EUR', 'taxa'), 'pod_exception_not_found');
  perform pg_temp.expect(format('select public.pod_exception_cost_record(%L, %s, %L, %L, %L, %L, 100, %L, null, %L)', ex, exv + 7, admin_id, 'key-l63-0001', 'customs_duty', 'customer', 'EUR', 'taxa'), 'version_conflict');
  if (select count(*) from public.pod_exception_costs) <> costs_before then raise exception 'refused calls record nothing'; end if;

  c := public.pod_exception_cost_record(ex, exv, admin_id, 'key-l63-0001', 'customs_duty', 'customer', 1250, 'eur', null, 'taxa de importacao');
  if (c ->> 'replay')::boolean or (c ->> 'version')::int <> exv + 1 then raise exception 'cost recorded, log appended, version bumped: %', c; end if;
  c2 := public.pod_exception_cost_record(ex, exv, admin_id, 'key-l63-0001', 'customs_duty', 'customer', 1250, 'eur', null, 'taxa de importacao');
  if (c2 ->> 'replay')::boolean is not true or (select count(*) from public.pod_exception_costs) <> costs_before + 1 then
    raise exception 'double click records one line: %', c2;
  end if;
  if not exists (select 1 from public.pod_exception_costs
                  where exception_id = ex and country_code = 'PT' and amount_cents = 1250 and currency = 'EUR' and bearer = 'customer'
                    and cost_kind = 'customs_duty' and reprint_pod_order_id is null and recorded_by = admin_id)
     or not exists (select 1 from public.pod_exceptions e, jsonb_array_elements(e.action_log) l where e.id = ex and l ->> 'type' = 'cost')
     or not exists (select 1 from public.order_status_log where order_id = ob and action = 'pod_exception_cost' and actor_id = admin_id) then
    raise exception 'cost line: destination country, integer cents, explicit currency, bearer, log entry and audit';
  end if;
  if (select count(*) from public.payments) <> pay_before
     or exists (select 1 from public.payment_refunds where receivable_id in (select id from public.receivables where order_id = ob)) then
    raise exception 'a cost line creates no payment, no charge and no refund';
  end if;
  perform pg_temp.expect('update public.pod_exception_costs set amount_cents = 1', 'shop_record_immutable');
  perform pg_temp.expect('delete from public.pod_exception_costs', 'shop_record_immutable');

  c := public.pod_exception_resolve(ex, (c ->> 'version')::int, admin_id, 'liberado');
  c2 := public.pod_exception_cost_record(ex, null, admin_id, 'key-l63-0002', 'reshipment', 'brand', 800, 'EUR', null, 'novo envio');
  if (c2 ->> 'replay')::boolean or (c2 ->> 'state') <> 'resolved' or (c2 ->> 'version')::int <> (c ->> 'version')::int then
    raise exception 'a resolved exception stays frozen but still takes a cost line: %', c2;
  end if;
  reset role;
end $$;

rollback;
