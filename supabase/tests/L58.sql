-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L58.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY, superuser)
-- Needs the migrations up to 20270126000100, the seeded PT market, the seeded provider 'gelato', one product variant without a
-- pod link, and an approved system admin profile. NOT executed yet. Two-session concurrency is NOT covered here.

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
  values (o, 1, p_variant, 'L58', 'Print', 'd', 'authorial', 'external', 1000, p_qty, now());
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
  link uuid; att uuid; cust uuid; att_order uuid;
  o1 uuid; o2 uuid; o3 uuid;
  p1 uuid; p2 uuid; p3 uuid;
  e uuid; r jsonb; n int;
begin
  if var is null or admin_id is null then
    raise exception 'needs one variant without a pod link and an approved admin';
  end if;

  insert into public.customers (name, email) values ('Ana L58', 'ana-l58@example.com') returning id into cust;
  o1 := pg_temp.external_order(var, cust, 1);
  o2 := pg_temp.external_order(var, cust, 1);
  o3 := pg_temp.external_order(var, cust, 1);

  insert into public.pod_variant_links (variant_id, provider, product_uid, status, verified_by, verified_at)
  values (var, 'gelato', 'l58-uid', 'verified', admin_id, now()) returning id into link;
  insert into public.pod_variant_destinations (link_id, country_code, status, evidence, verified_by, verified_at)
  values (link, 'PT', 'verified', 'l58 evidence', admin_id, now());
  foreach att_order in array array[o1, o2, o3] loop
    insert into public.order_attachments (order_id, title, storage_key, checksum, mime, size_bytes)
    values (att_order, 'Art', 'l58/att-' || gen_random_uuid()::text, 'l58a', 'image/png', 100) returning id into att;
    insert into public.print_files
      (link_id, variant_id, order_attachment_id, storage_key, source_checksum, spec, spec_hash, mime, size_bytes, width_px, height_px, status)
    values (link, var, att, 'l58/a.png', repeat('a', 64), '{}', repeat('b', 64), 'image/png', 100, 3000, 2000, 'ready');
  end loop;
  update public.markets set state = 'open' where country_code = 'PT';
  update public.pod_providers set active = true where code = 'gelato';
  insert into public.pod_cost_quotes
    (link_id, variant_id, provider, product_uid, country_code, currency, product_cents, shipping_cents, shipment_method, environment, source)
  values (link, var, 'gelato', 'l58-uid', 'PT', 'EUR', 1000, 500, 'l58-standard',
          (select environment from public.pod_providers where code = 'gelato'), 'manual');

  p1 := pg_temp.sent_attempt(o1, admin_id, 'submitted', 'l58-ext-1');
  p2 := pg_temp.sent_attempt(o2, admin_id, 'submitted', 'l58-ext-2');
  p3 := pg_temp.sent_attempt(o3, admin_id, 'submitted', 'l58-ext-3');

  perform pg_temp.as_role('anon');
  perform pg_temp.expect(format('select public.pod_event_reprocess(%L, %L, %L, 0, false)', gen_random_uuid(), admin_id, 'motivo'), 'permission denied');
  perform pg_temp.expect('select public.pod_events_alert_sweep(5, 72, 10)', 'permission denied');
  perform pg_temp.expect(format('select public.pod_events_history(%L)', o1), 'permission denied');
  perform pg_temp.expect('select * from public.pod_event_reprocess_log', 'permission denied');
  perform pg_temp.as_role('authenticated', admin_id);
  perform pg_temp.expect(format('select public.pod_event_reprocess(%L, %L, %L, 0, false)', gen_random_uuid(), admin_id, 'motivo'), 'permission denied');
  perform pg_temp.expect('select public.pod_events_alert_sweep(5, 72, 10)', 'permission denied');
  perform pg_temp.expect(format('select public.pod_milestone_email(%L, %L)', p1, 'delivered'), 'permission denied');
  perform pg_temp.expect(format('select public.pod_alert_exists(%L, %L)', o1, 'x'), 'permission denied');
  perform pg_temp.expect(format('insert into public.pod_event_reprocess_log (event_id, actor_id, reason, outcome, attempts_seen) values (%L, %L, %L, %L, 0)', gen_random_uuid(), admin_id, 'abc', 'x'), 'permission denied');
  reset role;
  perform pg_temp.as_role('service_role');
  perform pg_temp.expect(format('select public.pod_events_history(%L)', o1), 'permission denied');
  perform pg_temp.expect(format('select public.pod_milestone_email(%L, %L)', p1, 'delivered'), 'permission denied');
  reset role;

  r := pg_temp.cprocess('shipped', pg_temp.ingest('l58-ship', 'order_status_updated', false,
    '{"externalId":"l58-ext-1","status":"shipped","tracking":{"carrier":"dhl","code":"T58","url":"https://track.example/T58"}}'));
  if r ->> 'state' <> 'processed' then raise exception 'shipped applies: %', r; end if;
  if (select count(*) from public.jobs where dedupe_key like 'email.send:shipping_notice:%'
        and payload ->> 'orderCode' = (select public_code from public.orders where id = o1)) <> 1 then
    raise exception 'one shipping notice';
  end if;
  if (select payload ->> 'trackingCode' from public.jobs where dedupe_key like 'email.send:shipping_notice:%'
        and payload ->> 'orderCode' = (select public_code from public.orders where id = o1)) <> 'T58'
     or (select payload ->> 'trackingUrl' from public.jobs where dedupe_key like 'email.send:shipping_notice:%'
        and payload ->> 'orderCode' = (select public_code from public.orders where id = o1)) <> 'https://track.example/T58' then
    raise exception 'shipping notice carries tracking code and https url';
  end if;
  if exists (select 1 from public.jobs where dedupe_key = 'email.send:pod_milestone:' || p1 || ':delivered') then
    raise exception 'no delivery notice before delivery';
  end if;

  r := pg_temp.cprocess('delivered', pg_temp.ingest('l58-del', 'order_status_updated', false, '{"externalId":"l58-ext-1","status":"delivered"}'));
  if r ->> 'state' <> 'processed' then raise exception 'delivered applies: %', r; end if;
  if (select count(*) from public.jobs where dedupe_key = 'email.send:pod_milestone:' || p1 || ':delivered') <> 1 then
    raise exception 'one delivery notice';
  end if;
  if (select payload ->> 'template' from public.jobs where dedupe_key = 'email.send:pod_milestone:' || p1 || ':delivered') <> 'delivery_notice'
     or (select payload ->> 'to' from public.jobs where dedupe_key = 'email.send:pod_milestone:' || p1 || ':delivered') <> 'ana-l58@example.com'
     or (select count(*) from jsonb_object_keys((select payload from public.jobs where dedupe_key = 'email.send:pod_milestone:' || p1 || ':delivered'))) <> 4 then
    raise exception 'delivery notice payload: only template, to, locale, order number';
  end if;
  r := pg_temp.cprocess('delivered', pg_temp.ingest('l58-del2', 'order_status_updated', false, '{"externalId":"l58-ext-1","status":"delivered"}'));
  if r ->> 'state' <> 'ignored' then raise exception 'replayed delivered is ignored: %', r; end if;
  r := pg_temp.process(pg_temp.ingest('l58-late', 'order_status_updated', false, '{"externalId":"l58-ext-1","status":"printed"}'));
  if r ->> 'state' <> 'ignored' then raise exception 'out-of-order printed is ignored: %', r; end if;
  if (select count(*) from public.jobs where dedupe_key like 'email.send:pod_milestone:' || p1 || ':%') <> 1 then
    raise exception 'replay and out-of-order add no e-mail';
  end if;

  r := pg_temp.process(pg_temp.ingest('l58-print', 'order_status_updated', false, '{"externalId":"l58-ext-2","status":"printed"}'));
  if exists (select 1 from public.jobs where dedupe_key like 'email.send:pod_milestone:' || p2 || ':%') then
    raise exception 'printed is not mailed';
  end if;
  r := pg_temp.process(pg_temp.ingest('l58-unk', 'order_status_updated', false, '{"externalId":"l58-ext-2","status":"mystery"}'));
  if r ->> 'reason' <> 'unknown_status' then raise exception 'unknown status ignored: %', r; end if;
  if exists (select 1 from public.jobs where dedupe_key like 'email.send:pod_milestone:' || p2 || ':%') then
    raise exception 'ignored event sends no e-mail';
  end if;

  perform pg_temp.as_role('service_role');
  n := public.pod_events_alert_sweep(5, 72, 50);
  reset role;
  if n < 1 or not exists (select 1 from public.pod_exceptions where order_id = o2 and kind = 'provider_failed' and state = 'open'
                            and note = 'pod_event_unknown_status') then
    raise exception 'unknown status raises an alert: %', n;
  end if;
  n := (select jsonb_array_length(action_log) from public.pod_exceptions where order_id = o2 and kind = 'provider_failed');
  perform pg_temp.as_role('service_role');
  perform public.pod_events_alert_sweep(5, 72, 50);
  reset role;
  if (select jsonb_array_length(action_log) from public.pod_exceptions where order_id = o2 and kind = 'provider_failed') <> n then
    raise exception 'the same alert is raised once';
  end if;

  e := pg_temp.ingest('l58-fail', 'order_status_updated', false, '{"externalId":"l58-ext-2","status":"shipped"}');
  update public.pod_events set state = 'processing', attempts = 5 where id = e;
  update public.pod_events set state = 'failed', last_error = 'boom', next_attempt_at = now() + interval '1 hour' where id = e;
  perform pg_temp.as_role('service_role');
  perform public.pod_events_alert_sweep(6, 72, 50);
  reset role;
  if exists (select 1 from jsonb_array_elements((select action_log from public.pod_exceptions where order_id = o2 and kind = 'provider_failed')) x
              where x ->> 'text' like '%pod_event:' || e::text) then
    raise exception 'below the attempts threshold there is no alert';
  end if;
  perform pg_temp.as_role('service_role');
  perform public.pod_events_alert_sweep(5, 72, 50);
  reset role;
  if not exists (select 1 from jsonb_array_elements((select action_log from public.pod_exceptions where order_id = o2 and kind = 'provider_failed')) x
                  where x ->> 'text' like '%pod_event:' || e::text) then
    raise exception 'a failed event at the threshold raises an alert';
  end if;

  set local session_replication_role = replica;
  update public.pod_orders set updated_at = now() - interval '100 hours' where id = p3;
  set local session_replication_role = origin;
  perform pg_temp.as_role('service_role');
  perform public.pod_events_alert_sweep(5, 200, 50);
  reset role;
  if exists (select 1 from public.pod_exceptions where order_id = o3 and note = 'pod_attempt_stuck') then
    raise exception 'stuck below the threshold raises nothing';
  end if;
  perform pg_temp.as_role('service_role');
  perform public.pod_events_alert_sweep(5, 72, 50);
  reset role;
  if not exists (select 1 from public.pod_exceptions where order_id = o3 and kind = 'provider_failed' and note = 'pod_attempt_stuck') then
    raise exception 'stuck attempt raises an alert';
  end if;

  r := pg_temp.cprocess('delivered', pg_temp.ingest('l58-del3', 'order_status_updated', false, '{"externalId":"l58-ext-1","status":"delivered"}'));
  r := pg_temp.cprocess('delivered', pg_temp.ingest('l58-del4', 'order_status_updated', false, '{"externalId":"l58-ext-1","status":"delivered"}'));
  if (select count(*) from public.jobs where dedupe_key like 'email.send:pod_milestone:' || p1 || ':%') <> 1 then
    raise exception 'delivered replayed twice keeps one mail';
  end if;
  r := pg_temp.cprocess('delivered', pg_temp.ingest('l58-late-trk', 'order_status_updated', false,
    '{"externalId":"l58-ext-1","tracking":{"carrier":"dhl","code":"T58B","url":"https://track.example/T58B"}}'));
  if (select count(*) from public.jobs where dedupe_key like 'email.send:shipping_notice:%'
        and payload ->> 'orderCode' = (select public_code from public.orders where id = o1)) <> 1 then
    raise exception 'tracking after delivery sends no shipping mail';
  end if;
  perform pg_temp.as_role('service_role');
  perform pg_temp.expect(format('select public.pod_event_reprocess(%L, %L, %L, 1, false)', (select id from public.pod_events where event_id = 'l58-ship'), admin_id, 'motivo ok'), 'pod_event_terminal');
  reset role;

  e := pg_temp.ingest('l58-long', 'order_status_updated', false,
    jsonb_build_object('externalId', 'l58-ext-3', 'status', repeat('x', 60) || '<b>')::text);
  if length((select payload ->> 'status' from public.pod_events where id = e)) > 60 then
    raise exception 'status is capped at ingest';
  end if;
  perform pg_temp.process(e);
  perform pg_temp.as_role('service_role');
  perform public.pod_events_alert_sweep(5, 72, 50);
  reset role;
  if exists (select 1 from public.pod_exceptions x, jsonb_array_elements(x.action_log) l
              where x.order_id = o3 and l ->> 'text' like '%<%') then
    raise exception 'provider text is sanitized in alert notes';
  end if;
  loop
    exit when (select octet_length(action_log::text) from public.pod_exceptions where order_id = o3 and kind = 'provider_failed') > 19450;
    update public.pod_exceptions
       set action_log = action_log || jsonb_build_array(jsonb_build_object('at', now(), 'type', 'note', 'text', repeat('z', 50)))
     where order_id = o3 and kind = 'provider_failed';
  end loop;
  n := (select count(*) from public.pod_alert_markers where order_id = o3);
  perform pg_temp.process(pg_temp.ingest('l58-unk2', 'order_status_updated', false, '{"externalId":"l58-ext-3","status":"mystery2"}'));
  perform pg_temp.as_role('service_role');
  r := to_jsonb(public.pod_events_alert_sweep(5, 72, 50));
  reset role;
  if r <> '1'::jsonb or (select count(*) from public.pod_alert_markers where order_id = o3) <> n + 1 then
    raise exception 'a full alert log still records one marker: %', r;
  end if;
  perform pg_temp.as_role('service_role');
  r := to_jsonb(public.pod_events_alert_sweep(5, 72, 50));
  reset role;
  if r <> '0'::jsonb or (select count(*) from public.pod_alert_markers where order_id = o3) <> n + 1 then
    raise exception 'a full alert log neither re-alerts nor loops: %', r;
  end if;
  perform pg_temp.as_role('authenticated', admin_id);
  perform pg_temp.expect('select * from public.pod_alert_markers', 'permission denied');
  reset role;
  perform pg_temp.as_role('authenticated', admin_id);
  if public.pod_events_history(o1)::text like '%<%' then raise exception 'history is sanitized'; end if;
  reset role;

  perform pg_temp.as_role('service_role');
  perform pg_temp.expect(format('select public.pod_event_reprocess(%L, %L, %L, 5, false)', e, admin_id, 'ab'), 'pod_event_reason_invalid');
  perform pg_temp.expect(format('select public.pod_event_reprocess(%L, %L, %L, 5, false)', e, gen_random_uuid(), 'motivo ok'), 'pod_send_actor_invalid');
  perform pg_temp.expect(format('select public.pod_event_reprocess(%L, %L, %L, 4, false)', e, admin_id, 'motivo ok'), 'version_conflict');
  perform pg_temp.expect(format('select public.pod_event_reprocess(%L, %L, %L, 5, false)', gen_random_uuid(), admin_id, 'motivo ok'), 'pod_event_not_found');
  perform pg_temp.expect(format('select public.pod_event_reprocess(%L, %L, %L, 0, false)', (select id from public.pod_events where event_id = 'l58-unk'), admin_id, 'motivo ok'), 'pod_event_terminal');
  perform pg_temp.expect(format('select public.pod_event_reprocess(%L, %L, %L, 0, false)', (select id from public.pod_events where event_id = 'l58-del'), admin_id, 'motivo ok'), 'pod_event_terminal');
  reset role;
  if exists (select 1 from public.pod_event_reprocess_log) then raise exception 'rejected calls write no log'; end if;

  perform pg_temp.as_role('service_role');
  r := public.pod_event_reprocess(e, admin_id, 'motivo ok', 5, false);
  reset role;
  if not (r ->> 'reprocessed')::boolean or r ->> 'state' <> 'processed' then raise exception 'reprocess applies the event: %', r; end if;
  if (select state from public.pod_orders where id = p2) <> 'shipped' then raise exception 'reprocess moved the attempt'; end if;
  if (select count(*) from public.pod_event_reprocess_log where event_id = e and actor_id = admin_id and outcome = 'processed') <> 1 then
    raise exception 'reprocess is audited';
  end if;
  perform pg_temp.as_role('service_role');
  perform pg_temp.expect(format('select public.pod_event_reprocess(%L, %L, %L, 6, false)', e, admin_id, 'de novo'), 'pod_event_terminal');
  reset role;
  if (select count(*) from public.pod_event_reprocess_log where event_id = e) <> 1 then raise exception 'a processed event is never re-applied'; end if;
  perform pg_temp.expect(format('update public.pod_event_reprocess_log set reason = %L', 'xyz'), 'shop_record_immutable');
  perform pg_temp.expect('delete from public.pod_event_reprocess_log', 'shop_record_immutable');

  perform pg_temp.as_role('authenticated', admin_id);
  r := public.pod_events_history(o2);
  reset role;
  if jsonb_array_length(r) < 3 or not exists (select 1 from jsonb_array_elements(r) x where x ->> 'id' = e::text and (x ->> 'reprocess_count')::int = 1)
     or r::text like '%payload%' then
    raise exception 'history lists the order events without payload: %', r;
  end if;
end $$;

rollback;
