-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L56.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY, superuser)
-- Needs the migrations up to 20270124000100, the seeded PT market, the seeded provider 'gelato', one product variant without a
-- pod link, and an approved system admin profile. NOT executed yet. Two-session concurrency (same event processed twice at once,
-- event vs tracking entry) is NOT covered here: run it with two psql sessions.
begin;

create function pg_temp.expect(p_sql text, p_error text) returns void
language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlerrm = p_error or (p_error = 'permission denied' and sqlerrm like 'permission denied%')
       or (right(p_error, 1) = '%' and sqlerrm like p_error) then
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

create function pg_temp.external_order(p_variant uuid, p_customer uuid, p_qty int) returns uuid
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
  values (o, 1, p_variant, 'L56', 'Print', 'd', 'authorial', 'external', 1000, p_qty, now());
  insert into public.receivables (order_id, base_cents) values (o, 1000 * p_qty);
  insert into public.payments (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id)
  select r.id, 'receipt', 'card', 1000 * p_qty, 1000 * p_qty, current_date, gen_random_uuid() from public.receivables r where r.order_id = o;
  return o;
end $$;

create function pg_temp.sent_attempt(p_order uuid, p_actor uuid, p_state text, p_external text) returns uuid
language plpgsql as $$
declare
  c jsonb := public.pod_send_claim(p_order, p_actor, false, null);
  v_id uuid := (c ->> 'pod_order_id')::uuid;
begin
  if c ->> 'status' <> 'claimed' then raise exception 'fixture claim: %', c; end if;
  perform public.pod_send_record(v_id, (c ->> 'version')::int, 'submitted', p_state, p_external);
  return v_id;
end $$;

create function pg_temp.ingest(p_event text, p_type text, p_live boolean, p_payload jsonb) returns uuid
language plpgsql as $$
declare
  v_id uuid;
begin
  perform pg_temp.as_role('service_role');
  v_id := (public.pod_event_ingest('gelato', p_event, p_type, p_live, p_payload) ->> 'event_id')::uuid;
  reset role;
  return v_id;
end $$;

create function pg_temp.process(p_event uuid, p_live boolean default false) returns jsonb
language plpgsql as $$
declare
  v_result jsonb;
begin
  perform pg_temp.as_role('service_role');
  v_result := public.pod_event_process(p_event, p_live);
  reset role;
  return v_result;
end $$;

create function pg_temp.confirm(p_event uuid, p_state text, p_ext text default null) returns void
language plpgsql as $$
declare
  v_ext text := coalesce(p_ext, (select payload ->> 'externalId' from public.pod_events where id = p_event));
begin
  perform pg_temp.as_role('service_role');
  perform public.pod_event_confirm(p_event, v_ext, p_state);
  reset role;
end $$;

create function pg_temp.cprocess(p_state text, p_event uuid, p_live boolean default false) returns jsonb
language plpgsql as $$
begin
  perform pg_temp.confirm(p_event, p_state);
  return pg_temp.process(p_event, p_live);
end $$;

do $$
declare
  var uuid := (select v.id from public.product_variants v
                where not exists (select 1 from public.pod_variant_links l where l.variant_id = v.id) limit 1);
  admin_id uuid := (select p.id from public.profiles p join public.roles r on r.id = p.role_id
                     where r.key = 'admin' and r.is_system and p.status = 'approved' limit 1);
  link uuid; att uuid; cust uuid;
  o1 uuid; o2 uuid; o3 uuid; o4 uuid; o5 uuid; o6 uuid; att_order uuid;
  p1 uuid; p2 uuid; p3 uuid; p4 uuid; p5 uuid; p6 uuid; p7 uuid; o7 uuid; num7 text;
  num1 text; num5 text;
  e uuid; r jsonb; ing jsonb; n int;
begin
  if var is null or admin_id is null then
    raise exception 'needs one variant without a pod link and an approved admin';
  end if;

  insert into public.customers (name, email) values ('Ana L56', 'ana-l56@example.com') returning id into cust;
  o1 := pg_temp.external_order(var, cust, 2);
  o2 := pg_temp.external_order(var, cust, 1);
  o3 := pg_temp.external_order(var, cust, 1);
  o4 := pg_temp.external_order(var, cust, 1);
  o5 := pg_temp.external_order(var, cust, 1);
  o6 := pg_temp.external_order(var, cust, 1);
  o7 := pg_temp.external_order(var, cust, 1);

  insert into public.pod_variant_links (variant_id, provider, product_uid, status, verified_by, verified_at)
  values (var, 'gelato', 'l56-uid', 'verified', admin_id, now()) returning id into link;
  insert into public.pod_variant_destinations (link_id, country_code, status, evidence, verified_by, verified_at)
  values (link, 'PT', 'verified', 'l56 evidence', admin_id, now());
  foreach att_order in array array[o1, o2, o3, o4, o5, o6, o7] loop
    insert into public.order_attachments (order_id, title, storage_key, checksum, mime, size_bytes)
    values (att_order, 'Art', 'l56/att-' || gen_random_uuid()::text, 'l56a', 'image/png', 100) returning id into att;
    insert into public.print_files
      (link_id, variant_id, order_attachment_id, storage_key, source_checksum, spec, spec_hash, mime, size_bytes, width_px, height_px, status)
    values (link, var, att, 'l56/a.png', repeat('a', 64), '{}', repeat('b', 64), 'image/png', 100, 3000, 2000, 'ready');
  end loop;
  update public.markets set state = 'open' where country_code = 'PT';
  update public.pod_providers set active = true where code = 'gelato';
  insert into public.pod_cost_quotes
    (link_id, variant_id, provider, product_uid, country_code, currency, product_cents, shipping_cents, shipment_method, environment, source)
  values (link, var, 'gelato', 'l56-uid', 'PT', 'EUR', 1000, 500, 'l56-standard',
          (select environment from public.pod_providers where code = 'gelato'), 'manual');

  p1 := pg_temp.sent_attempt(o1, admin_id, 'submitted', 'l56-ext-1');
  p2 := pg_temp.sent_attempt(o2, admin_id, 'submitted', 'l56-ext-2');
  p3 := pg_temp.sent_attempt(o3, admin_id, 'submitted', 'l56-ext-3');
  p4 := pg_temp.sent_attempt(o4, admin_id, 'submitted', 'l56-ext-4');
  p6 := pg_temp.sent_attempt(o6, admin_id, 'submitted', 'l56-ext-6');
  select number into num1 from public.orders where id = o1;
  select number into num7 from public.orders where id = o7;
  p7 := (public.pod_send_claim(o7, admin_id, false, null) ->> 'pod_order_id')::uuid;
  update public.pod_orders set state = 'failed', lease_expires_at = null, last_error = 'pod_not_found_at_provider' where id = p7;

  perform pg_temp.as_role('anon');
  perform pg_temp.expect(format('select public.pod_event_ingest(%L, %L, %L, false, %L::jsonb)', 'gelato', 'x', 'order_status_updated', '{}'), 'permission denied');
  perform pg_temp.expect(format('select public.pod_event_process(%L, false)', gen_random_uuid()), 'permission denied');
  perform pg_temp.expect('select * from public.pod_events', 'permission denied');
  perform pg_temp.expect('select public.pod_events_due(5)', 'permission denied');
  perform pg_temp.as_role('authenticated', admin_id);
  perform pg_temp.expect(format('select public.pod_event_ingest(%L, %L, %L, false, %L::jsonb)', 'gelato', 'x', 'order_status_updated', '{}'), 'permission denied');
  perform pg_temp.expect(format('select public.pod_event_process(%L, false)', gen_random_uuid()), 'permission denied');
  perform pg_temp.expect(format('select public.pod_event_apply(null, false)'), 'permission denied');
  perform pg_temp.expect(format('select public.pod_event_exception_open(null, %L, %L)', 'a', 'b'), 'permission denied');
  perform pg_temp.expect(format('insert into public.pod_status_map (provider, provider_state, internal_state) values (%L, %L, %L)', 'gelato', 'zzz', 'shipped'), 'permission denied');
  reset role;
  perform pg_temp.as_role('service_role');
  perform pg_temp.expect(format('select public.pod_event_apply(null, false)'), 'permission denied');
  perform pg_temp.expect(format('select public.pod_event_payload_sanitize(%L::jsonb)', '{}'), 'permission denied');
  perform pg_temp.expect('select * from public.pod_events', 'permission denied');
  perform pg_temp.expect(format('update public.pod_status_map set internal_state = %L', 'shipped'), 'permission denied');

  perform pg_temp.expect(format('select public.pod_event_ingest(%L, %L, %L, false, %L::jsonb)', 'nope', 'x', 't', '{}'), 'pod_event_invalid');
  perform pg_temp.expect(format('select public.pod_event_ingest(%L, %L, %L, false, %L::jsonb)', 'gelato', '', 't', '{}'), 'pod_event_invalid');
  perform pg_temp.expect(format('select public.pod_event_ingest(%L, %L, %L, null, %L::jsonb)', 'gelato', 'x', 't', '{}'), 'pod_event_invalid');
  perform pg_temp.expect(format('select public.pod_event_ingest(%L, %L, %L, false, %L::jsonb)', 'gelato', 'x', 't', '[]'), 'pod_event_invalid');
  perform pg_temp.expect(format('select public.pod_event_process(%L, false)', gen_random_uuid()), 'pod_event_not_found');
  perform pg_temp.expect(format('select public.pod_event_process(null, false)'), 'pod_event_invalid');
  perform pg_temp.expect(format('select public.pod_event_process(%L, null)', gen_random_uuid()), 'pod_event_invalid');

  ing := public.pod_event_ingest('gelato', 'l56-pii', 'order_status_updated', false,
    jsonb_build_object('externalId', 'l56-ext-1', 'status', 'PASSED!', 'shipTo', jsonb_build_object('email', 'a@b.c', 'line1', 'Rua'),
                       'email', 'a@b.c', 'tracking', jsonb_build_object('code', 'c', 'carrier', 'k', 'name', 'Ana')));
  if (ing ->> 'duplicate')::boolean then raise exception 'first ingest is not a duplicate'; end if;
  e := (ing ->> 'event_id')::uuid;
  reset role;
  if (select payload::text from public.pod_events where id = e) like '%a@b.c%'
     or (select payload::text from public.pod_events where id = e) like '%Rua%'
     or (select payload::text from public.pod_events where id = e) like '%Ana%'
     or (select payload ->> 'status' from public.pod_events where id = e) <> 'passed' then
    raise exception 'payload is a sanitized whitelist without PII: %', (select payload from public.pod_events where id = e);
  end if;
  perform pg_temp.as_role('service_role');
  ing := public.pod_event_ingest('gelato', 'l56-pii', 'order_status_updated', true, '{"status":"printed"}');
  reset role;
  if not (ing ->> 'duplicate')::boolean or (ing ->> 'event_id')::uuid <> e then raise exception 'duplicate ingest returns the stored event'; end if;
  if (select livemode from public.pod_events where id = e) or (select payload ->> 'status' from public.pod_events where id = e) <> 'passed' then
    raise exception 'a duplicate never overwrites the stored event';
  end if;
  perform pg_temp.expect(format('update public.pod_events set payload = %L where id = %L', '{}', e), 'shop_record_immutable');
  perform pg_temp.expect(format('update public.pod_events set state = %L where id = %L', 'processed', e), 'pod_state_invalid');
  perform pg_temp.expect(format('delete from public.pod_events where id = %L', e), 'shop_record_immutable');

  e := pg_temp.ingest('l56-env', 'order_status_updated', true, '{"externalId":"l56-ext-1","status":"passed"}');
  r := pg_temp.process(e, false);
  if r ->> 'state' <> 'ignored' or r ->> 'reason' <> 'env_mismatch' then raise exception 'wrong environment is ignored: %', r; end if;
  if (select state from public.pod_orders where id = p1) <> 'submitted' then raise exception 'env mismatch changes nothing'; end if;
  r := pg_temp.process(e, false);
  if not (r ->> 'replayed')::boolean then raise exception 'processed event replays: %', r; end if;

  r := pg_temp.process(pg_temp.ingest('l56-type', 'something_else', false, '{"externalId":"l56-ext-1","status":"passed"}'));
  if r ->> 'reason' <> 'unknown_type' then raise exception 'unknown type: %', r; end if;
  r := pg_temp.process(pg_temp.ingest('l56-empty', 'order_status_updated', false, '{"externalId":"l56-ext-1"}'));
  if r ->> 'reason' <> 'no_content' then raise exception 'no status and no tracking: %', r; end if;
  r := pg_temp.process(pg_temp.ingest('l56-unk', 'order_status_updated', false, '{"externalId":"l56-ext-1","status":"mystery"}'));
  if r ->> 'state' <> 'ignored' or r ->> 'reason' <> 'unknown_status' then raise exception 'unknown status: %', r; end if;
  if (select state from public.pod_orders where id = p1) <> 'submitted' then raise exception 'unknown status is not applied'; end if;
  if not exists (select 1 from public.pod_events where event_id = 'l56-unk' and state = 'ignored' and last_error = 'unknown_status') then
    raise exception 'unknown status is stored';
  end if;
  e := pg_temp.ingest('l56-noorder', 'order_status_updated', false, '{"externalId":"nobody","status":"passed"}');
  r := pg_temp.process(e);
  if r ->> 'state' <> 'failed' or (r ->> 'retry')::boolean is not true
     or not exists (select 1 from public.pod_events where id = e and state = 'failed' and last_error = 'unknown_order_pending' and next_attempt_at > now()) then
    raise exception 'external-id-only event before pod_send_record parks as retry: %', r;
  end if;
  alter table public.pod_events disable trigger pod_events_guard_trg;
  update public.pod_events set received_at = now() - interval '2 hours', next_attempt_at = now() - interval '1 second' where id = e;
  alter table public.pod_events enable trigger pod_events_guard_trg;
  r := pg_temp.process(e);
  if r ->> 'state' <> 'ignored' or r ->> 'reason' <> 'unknown_order' then raise exception 'an old unknown external id is ignored: %', r; end if;
  r := pg_temp.process(pg_temp.ingest('l56-noid', 'order_status_updated', false, '{"status":"passed"}'));
  if r ->> 'reason' <> 'unknown_order' then raise exception 'no external id and no reference: %', r; end if;
  r := pg_temp.process(pg_temp.ingest('l56-extmismatch', 'order_status_updated', false,
    jsonb_build_object('externalId', 'other-ext', 'orderReference', num1, 'status', 'passed')));
  if r ->> 'reason' <> 'external_id_mismatch' then raise exception 'reference with another external id: %', r; end if;

  r := pg_temp.process(pg_temp.ingest('l56-acc', 'order_status_updated', false, '{"externalId":"l56-ext-1","status":"passed"}'));
  if r ->> 'state' <> 'processed' or (select state from public.pod_orders where id = p1) <> 'accepted' then raise exception 'accepted applies: %', r; end if;
  if (select status from public.orders where id = o1) <> 'in_progress' then raise exception 'order refreshed'; end if;
  if not exists (select 1 from public.pod_events where event_id = 'l56-acc' and pod_order_id = p1 and processed_at is not null) then
    raise exception 'event linked to the attempt';
  end if;

  r := pg_temp.process(pg_temp.ingest('l56-acc2', 'order_status_updated', false, '{"externalId":"l56-ext-1","status":"passed"}'));
  if r ->> 'state' <> 'ignored' or r ->> 'reason' <> 'not_forward' then raise exception 'repeated state is ignored: %', r; end if;

  r := pg_temp.process(pg_temp.ingest('l56-ref', 'order_status_updated', false,
    jsonb_build_object('orderReference', num1, 'status', 'printed')));
  if r ->> 'state' <> 'processed' or (select state from public.pod_orders where id = p1) <> 'printed' then raise exception 'found by reference: %', r; end if;

  r := pg_temp.cprocess('shipped', pg_temp.ingest('l56-ship', 'order_status_updated', false,
    '{"externalId":"l56-ext-1","status":"shipped","tracking":{"carrier":"dhl","code":"L56T1","url":"https://track.example/L56T1"}}'));
  if r ->> 'state' <> 'processed' or (select state from public.pod_orders where id = p1) <> 'shipped' then raise exception 'shipped with tracking: %', r; end if;
  select count(*) into n from public.pod_shipments where pod_order_id = p1 and carrier = 'dhl' and tracking_code = 'L56T1'
     and state = 'shipped' and source = 'webhook';
  if n <> 1 then raise exception 'one webhook shipment row'; end if;
  if (select quantity_shipped from public.order_items where order_id = o1) <> 2 then raise exception 'fulfillment shipped the external line'; end if;
  if (select count(*) from public.order_fulfillments where order_id = o1) <> 1 then raise exception 'one fulfillment'; end if;
  if (select status from public.orders where id = o1) <> 'delivering' then raise exception 'order delivering'; end if;

  r := pg_temp.cprocess('shipped', pg_temp.ingest('l56-late', 'order_status_updated', false,
    '{"externalId":"l56-ext-1","status":"printed","tracking":{"carrier":"dhl","code":"L56T1"}}'));
  if r ->> 'state' <> 'ignored' or r ->> 'reason' <> 'not_forward' then raise exception 'late event after shipped is ignored: %', r; end if;
  if (select state from public.pod_orders where id = p1) <> 'shipped' then raise exception 'state never goes back'; end if;
  r := pg_temp.cprocess('shipped', pg_temp.ingest('l56-replayed', 'order_status_updated', false,
    '{"externalId":"l56-ext-1","status":"shipped","tracking":{"carrier":"dhl","code":"L56T1","url":"https://track.example/L56T1"}}'));
  select count(*) into n from public.pod_shipments where pod_order_id = p1;
  if n <> 1 or (select count(*) from public.order_fulfillments where order_id = o1) <> 1 or r ->> 'state' <> 'ignored' then
    raise exception 'replayed tracking changes nothing: %', r;
  end if;

  r := pg_temp.cprocess('shipped', pg_temp.ingest('l56-late-track', 'order_item_tracking_code_updated', false,
    '{"externalId":"l56-ext-1","tracking":{"carrier":"ups","code":"L56T2"}}'));
  if r ->> 'reason' is distinct from 'tracking_skipped:pod_shipment_items_invalid' or r ->> 'state' <> 'ignored' then
    raise exception 'second parcel with nothing left to ship is skipped, not failed: %', r;
  end if;
  if (select state from public.pod_events where event_id = 'l56-late-track') = 'failed' then raise exception 'never failed'; end if;

  r := pg_temp.cprocess('delivered', pg_temp.ingest('l56-del', 'order_status_updated', false, '{"externalId":"l56-ext-1","status":"delivered"}'));
  if r ->> 'state' <> 'processed' or (select state from public.pod_orders where id = p1) <> 'delivered' then raise exception 'delivered: %', r; end if;
  if (select state from public.pod_shipments where pod_order_id = p1 and tracking_code = 'L56T1') <> 'delivered' then
    raise exception 'delivered updates the shipment';
  end if;
  r := pg_temp.process(pg_temp.ingest('l56-late2', 'order_status_updated', false, '{"externalId":"l56-ext-1","status":"printed"}'));
  if r ->> 'reason' <> 'not_forward' or (select state from public.pod_orders where id = p1) <> 'delivered' then
    raise exception 'out of order: printed after delivered is ignored: %', r;
  end if;
  r := pg_temp.cprocess('failed', pg_temp.ingest('l56-fail-after', 'order_status_updated', false, '{"externalId":"l56-ext-1","status":"failed"}'));
  if r ->> 'state' <> 'processed' or (select state from public.pod_orders where id = p1) <> 'delivered' then
    raise exception 'failed after delivered keeps the state: %', r;
  end if;
  if not exists (select 1 from public.pod_exceptions where pod_order_id = p1 and kind = 'provider_failed' and state = 'open'
                    and note = 'pod_provider_failed_after_ship') then
    raise exception 'failed after delivered opens provider_failed';
  end if;
  r := pg_temp.cprocess('canceled', pg_temp.ingest('l56-fail-after2', 'order_status_updated', false, '{"externalId":"l56-ext-1","status":"canceled"}'));
  if r ->> 'state' <> 'processed' or (select count(*) from public.pod_exceptions where order_id = o1 and kind = 'provider_failed') <> 1
     or (select jsonb_array_length(action_log) from public.pod_exceptions where order_id = o1 and kind = 'provider_failed') < 2 then
    raise exception 'one open provider_failed exception at a time, later facts appended to its log: %', r;
  end if;

  r := pg_temp.cprocess('delivered', pg_temp.ingest('l56-skip', 'order_status_updated', false, '{"externalId":"l56-ext-2","status":"delivered"}'));
  if r ->> 'state' <> 'processed' or (select state from public.pod_orders where id = p2) <> 'delivered' then
    raise exception 'skipping ranks is valid (submitted to delivered): %', r;
  end if;
  if r ->> 'reason' <> 'tracking_missing' or not exists (select 1 from public.pod_exceptions where order_id = o2 and kind = 'provider_failed' and state = 'open' and note = 'tracking_missing') then
    raise exception 'delivered without any tracking opens tracking_missing: %', r;
  end if;
  r := pg_temp.cprocess('delivered', pg_temp.ingest('l56-late-del-track', 'order_item_tracking_code_updated', false,
    '{"externalId":"l56-ext-2","tracking":{"carrier":"dhl","code":"L56T9","url":"http://insecure.example"}}'));
  if r ->> 'state' <> 'processed' or r ->> 'reason' <> 'tracking_url_dropped' then
    raise exception 'tracking after delivered is recorded, with the invalid url dropped: %', r;
  end if;
  if (select state from public.pod_orders where id = p2) <> 'delivered'
     or not exists (select 1 from public.pod_shipments where pod_order_id = p2 and tracking_code = 'L56T9' and tracking_url is null and state = 'delivered')
     or (select count(*) from public.order_fulfillments where order_id = o2) <> 1 then
    raise exception 'the attempt stays delivered, the shipment is delivered and fulfilled';
  end if;

  r := pg_temp.cprocess('failed', pg_temp.ingest('l56-fail', 'order_status_updated', false, '{"externalId":"l56-ext-3","status":"failed"}'));
  if r ->> 'state' <> 'processed' or (select state from public.pod_orders where id = p3) <> 'failed'
     or (select last_error from public.pod_orders where id = p3) <> 'pod_provider_failed' then
    raise exception 'failed from a pre-shipped state: %', r;
  end if;
  r := pg_temp.process(pg_temp.ingest('l56-after-fail', 'order_status_updated', false, '{"externalId":"l56-ext-3","status":"printed"}'));
  if r ->> 'reason' <> 'provider_order_exists' or (select state from public.pod_orders where id = p3) <> 'failed' then
    raise exception 'no revival after failed, and the progress is flagged: %', r;
  end if;
  if not exists (select 1 from public.pod_exceptions where order_id = o3 and kind = 'provider_failed' and state = 'open' and note = 'provider_order_exists') then
    raise exception 'provider progress on a failed attempt opens provider_order_exists';
  end if;

  r := pg_temp.process(pg_temp.ingest('l56-failed-noext', 'order_status_updated', false,
    jsonb_build_object('orderReference', num7, 'status', 'passed')));
  if r ->> 'reason' <> 'provider_order_exists' or (select state from public.pod_orders where id = p7) <> 'failed'
     or not exists (select 1 from public.pod_exceptions where order_id = o7 and kind = 'provider_failed' and state = 'open' and note = 'provider_order_exists') then
    raise exception 'an event found by reference on a failed attempt without external id flags a possible duplicate: %', r;
  end if;

  r := pg_temp.cprocess('canceled', pg_temp.ingest('l56-cancel', 'order_status_updated', false, '{"externalId":"l56-ext-4","status":"canceled"}'));
  if r ->> 'state' <> 'processed' or (select state from public.pod_orders where id = p4) <> 'canceled' then
    raise exception 'provider cancel: %', r;
  end if;
  if not exists (select 1 from public.pod_exceptions where pod_order_id = p4 and kind = 'provider_failed' and state = 'open') then
    raise exception 'provider-initiated cancel opens an exception';
  end if;
  r := pg_temp.process(pg_temp.ingest('l56-closed', 'order_status_updated', false, '{"externalId":"l56-ext-4","status":"printed"}'));
  if r ->> 'reason' <> 'provider_order_exists' or (select state from public.pod_orders where id = p4) <> 'canceled' then
    raise exception 'progress on a canceled attempt is flagged, the state is not revived: %', r;
  end if;
  r := pg_temp.process(pg_temp.ingest('l56-closed2', 'order_status_updated', false, '{"externalId":"l56-ext-4","status":"canceled"}'));
  if r ->> 'reason' <> 'attempt_closed' then raise exception 'a repeated cancel on a canceled attempt is ignored: %', r; end if;

  p5 := (public.pod_send_claim(o5, admin_id, false, null) ->> 'pod_order_id')::uuid;
  select number into num5 from public.orders where id = o5;
  r := pg_temp.process(pg_temp.ingest('l56-park', 'order_status_updated', false,
    jsonb_build_object('externalId', 'l56-ext-5', 'orderReference', num5, 'status', 'passed')));
  if r ->> 'state' <> 'failed' or (r ->> 'retry')::boolean is not true then raise exception 'submitting attempt parks the event: %', r; end if;
  if not exists (select 1 from public.pod_events where event_id = 'l56-park' and state = 'failed' and next_attempt_at > now()
                    and last_error = 'pod_submitting' and attempts = 1) then
    raise exception 'parked event keeps backoff and attempts';
  end if;
  if (select state from public.pod_orders where id = p5) <> 'submitting' or (select external_id from public.pod_orders where id = p5) is not null then
    raise exception 'never guess by reference';
  end if;
  perform public.pod_send_record(p5, (select version from public.pod_orders where id = p5), 'submitted', 'submitted', 'l56-ext-5');
  select id into e from public.pod_events where event_id = 'l56-park';
  r := pg_temp.process(e);
  if r ->> 'state' <> 'failed' or (r ->> 'deferred')::boolean is not true or (select attempts from public.pod_events where id = e) <> 1 then
    raise exception 'a failed event still in backoff is deferred, not reprocessed: %', r;
  end if;
  perform pg_temp.as_role('service_role');
  r := public.pod_events_due(100);
  reset role;
  if r @> to_jsonb(array[e::text]) then raise exception 'backoff events are not due: %', r; end if;
  update public.pod_events set next_attempt_at = now() - interval '1 second' where id = e;
  perform pg_temp.as_role('service_role');
  r := public.pod_events_due(100);
  reset role;
  if not (r @> to_jsonb(array[e::text])) then raise exception 'a due failed event is listed by the drain: %', r; end if;
  r := pg_temp.process(e);
  if r ->> 'state' <> 'processed' or (select state from public.pod_orders where id = p5) <> 'accepted' then
    raise exception 'parked event is processed once the send is recorded: %', r;
  end if;
  if (select attempts from public.pod_events where id = e) <> 2 then raise exception 'attempts counted'; end if;
  perform pg_temp.as_role('service_role');
  r := public.pod_events_due(100);
  reset role;
  if r @> to_jsonb(array[e::text]) then raise exception 'a processed event leaves the drain: %', r; end if;
  r := pg_temp.process(pg_temp.ingest('l56-unver', 'order_status_updated', false,
    '{"externalId":"l56-ext-5","status":"printed","envUnverified":true}'));
  if r ->> 'state' <> 'processed' or r ->> 'reason' <> 'env_unverified' then raise exception 'env_unverified is noted: %', r; end if;

  e := pg_temp.ingest('l56-forged-del', 'order_status_updated', false, '{"externalId":"l56-ext-5","status":"delivered"}');
  r := pg_temp.cprocess('printed', e);
  if r ->> 'state' <> 'failed' or (r ->> 'retry')::boolean is not true or (select state from public.pod_orders where id = p5) <> 'printed'
     or not exists (select 1 from public.pod_events where id = e and state = 'failed' and last_error = 'confirmation_mismatch') then
    raise exception 'a forged delivered for a printed order is never applied: %', r;
  end if;
  e := pg_temp.ingest('l56-noconf-del', 'order_status_updated', false, '{"externalId":"l56-ext-5","status":"delivered"}');
  r := pg_temp.process(e);
  if r ->> 'state' <> 'failed' or (select state from public.pod_orders where id = p5) <> 'printed'
     or not exists (select 1 from public.pod_events where id = e and last_error = 'confirmation_pending') then
    raise exception 'an unconfirmed delivered retries: %', r;
  end if;
  e := pg_temp.ingest('l56-stale-del', 'order_status_updated', false, '{"externalId":"l56-ext-5","status":"delivered"}');
  perform pg_temp.confirm(e, 'delivered');
  perform pg_temp.as_role('service_role');
  if (public.pod_event_confirm_target(e) ->> 'fresh')::boolean is not true then raise exception 'a recent confirmation is fresh'; end if;
  reset role;
  alter table public.pod_events disable trigger pod_events_guard_trg;
  update public.pod_events set confirmed_at = now() - interval '20 minutes' where id = e;
  alter table public.pod_events enable trigger pod_events_guard_trg;
  perform pg_temp.as_role('service_role');
  if (public.pod_event_confirm_target(e) ->> 'fresh')::boolean is not false then raise exception 'an old confirmation is not fresh'; end if;
  reset role;
  r := pg_temp.process(e);
  if r ->> 'state' <> 'failed' or (select state from public.pod_orders where id = p5) <> 'printed'
     or not exists (select 1 from public.pod_events where id = e and last_error = 'confirmation_pending') then
    raise exception 'a confirmation older than 15 minutes retries: %', r;
  end if;
  e := pg_temp.ingest('l56-other-id', 'order_status_updated', false, '{"externalId":"l56-ext-5","status":"delivered"}');
  perform pg_temp.confirm(e, 'delivered', 'other-ext');
  r := pg_temp.process(e);
  if r ->> 'state' <> 'failed' or (select state from public.pod_orders where id = p5) <> 'printed'
     or not exists (select 1 from public.pod_events where id = e and last_error = 'confirmation_mismatch') then
    raise exception 'a confirmation for another external id retries: %', r;
  end if;
  e := pg_temp.ingest('l56-unk-conf', 'order_status_updated', false, '{"externalId":"l56-ext-5","status":"delivered"}');
  perform pg_temp.confirm(e, 'zzz');
  r := pg_temp.process(e);
  if r ->> 'state' <> 'failed' or not exists (select 1 from public.pod_events where id = e and last_error = 'confirmation_unknown') then
    raise exception 'an unknown confirmed state retries: %', r;
  end if;

  r := pg_temp.process(pg_temp.ingest('l56-hold', 'order_status_updated', false, '{"externalId":"l56-ext-5","status":"on_hold"}'));
  if r ->> 'state' <> 'processed' or (select state from public.pod_orders where id = p5) <> 'printed'
     or not exists (select 1 from public.pod_exceptions where pod_order_id = p5 and kind = 'provider_failed' and state = 'open' and note = 'pod_provider_on_hold') then
    raise exception 'on_hold opens the exception without a state change and without confirmation: %', r;
  end if;
  r := pg_temp.process(pg_temp.ingest('l56-hold2', 'order_status_updated', false, '{"externalId":"l56-ext-5","status":"on_hold"}'));
  if (select count(*) from public.pod_exceptions where pod_order_id = p5 and note = 'pod_provider_on_hold') <> 1
     or (select jsonb_array_length(action_log) from public.pod_exceptions where pod_order_id = p5 and note = 'pod_provider_on_hold') < 2 then
    raise exception 'a second on_hold appends to the open exception: %', r;
  end if;

  r := pg_temp.process(pg_temp.ingest('l56-trk-unconf', 'order_item_tracking_code_updated', false,
    '{"externalId":"l56-ext-5","tracking":{"carrier":"dhl","code":"L56T5"}}'));
  if r ->> 'state' <> 'failed' or (select state from public.pod_orders where id = p5) <> 'printed'
     or exists (select 1 from public.pod_shipments where pod_order_id = p5)
     or not exists (select 1 from public.pod_events where event_id = 'l56-trk-unconf' and last_error = 'confirmation_pending') then
    raise exception 'an unconfirmed tracking-only event retries and records nothing: %', r;
  end if;
  r := pg_temp.cprocess('accepted', pg_temp.ingest('l56-trk-low', 'order_item_tracking_code_updated', false,
    '{"externalId":"l56-ext-5","tracking":{"carrier":"dhl","code":"L56T5"}}'));
  if r ->> 'state' <> 'failed' or exists (select 1 from public.pod_shipments where pod_order_id = p5) then
    raise exception 'tracking confirmed below printed retries: %', r;
  end if;
  r := pg_temp.cprocess('printed', pg_temp.ingest('l56-trk-conf', 'order_item_tracking_code_updated', false,
    '{"externalId":"l56-ext-5","tracking":{"carrier":"dhl","code":"L56T5"}}'));
  if r ->> 'state' <> 'processed' or (select state from public.pod_orders where id = p5) <> 'shipped'
     or not exists (select 1 from public.pod_shipments where pod_order_id = p5 and tracking_code = 'L56T5') then
    raise exception 'partial shipment: tracking applies when the order is confirmed printed or higher: %', r;
  end if;
  r := pg_temp.cprocess('failed', pg_temp.ingest('l56-fail-trk', 'order_status_updated', false,
    '{"externalId":"l56-ext-5","status":"failed","tracking":{"carrier":"ups","code":"L56T6"}}'));
  if r ->> 'state' <> 'processed' or (select state from public.pod_orders where id = p5) <> 'shipped'
     or exists (select 1 from public.pod_shipments where pod_order_id = p5 and tracking_code = 'L56T6') then
    raise exception 'a failed status with tracking confirms the status only and skips the tracking: %', r;
  end if;

  select jsonb_array_length(action_log) into n from public.pod_exceptions where order_id = o7 and kind = 'provider_failed' and note = 'provider_order_exists';
  r := pg_temp.process(pg_temp.ingest('l56-draft-noext', 'order_status_updated', false,
    jsonb_build_object('orderReference', num7, 'status', 'uploading')));
  if r ->> 'reason' <> 'external_id_unknown'
     or (select jsonb_array_length(action_log) from public.pod_exceptions where order_id = o7 and kind = 'provider_failed' and note = 'provider_order_exists') <> n then
    raise exception 'draft or uploading on a failed attempt without external id opens nothing: %', r;
  end if;
  r := pg_temp.process(pg_temp.ingest('l56-draft-failed', 'order_status_updated', false, '{"externalId":"l56-ext-3","status":"draft"}'));
  if r ->> 'reason' <> 'not_forward' then raise exception 'draft on a failed attempt is no progress: %', r; end if;
  r := pg_temp.process(pg_temp.ingest('l56-draft-canceled', 'order_status_updated', false, '{"externalId":"l56-ext-4","status":"uploading"}'));
  if r ->> 'reason' <> 'attempt_closed' then raise exception 'uploading on a canceled attempt is no progress: %', r; end if;

  update public.pod_orders set state = 'cancel_requested' where id = p6;
  r := pg_temp.process(pg_temp.ingest('l56-cr-acc', 'order_status_updated', false, '{"externalId":"l56-ext-6","status":"passed"}'));
  if r ->> 'reason' <> 'not_forward' or (select state from public.pod_orders where id = p6) <> 'cancel_requested' then
    raise exception 'accepted while cancel_requested is ignored: %', r;
  end if;
  r := pg_temp.cprocess('canceled', pg_temp.ingest('l56-cr-can', 'order_status_updated', false, '{"externalId":"l56-ext-6","status":"canceled"}'));
  if r ->> 'state' <> 'processed' or (select state from public.pod_orders where id = p6) <> 'canceled' then
    raise exception 'provider confirms the cancel: %', r;
  end if;
  if exists (select 1 from public.pod_exceptions where pod_order_id = p6) then raise exception 'requested cancel opens no exception'; end if;

  perform pg_temp.expect(format('update public.pod_events set livemode = true where id = %L', e), 'shop_record_immutable');
  if (select count(*) from public.pod_status_map where provider = 'gelato' and not confirmed) <> 11 then
    raise exception 'seed is provisional, 11 states';
  end if;
  perform pg_temp.as_role('authenticated', admin_id);
  if (select count(*) from public.pod_status_map) <> 11 then raise exception 'ERP reads the map'; end if;
  reset role;
end $$;

rollback;
