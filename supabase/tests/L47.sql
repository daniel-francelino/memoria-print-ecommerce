-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L47.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY, superuser)
-- Needs the migrations up to 20270117000100, the seeded PT market, the seeded provider 'gelato', one product variant without a
-- pod link, and an approved system admin profile. NOT executed yet. Two-session concurrency (two simultaneous tracking entries,
-- tracking entry vs pod_send_record) is NOT covered here: run it with two psql sessions.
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
  values (o, 1, p_variant, 'L47', 'Print', 'd', 'authorial', 'external', 1000, p_qty, now());
  insert into public.receivables (order_id, base_cents) values (o, 1000 * p_qty);
  insert into public.payments (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id)
  select r.id, 'receipt', 'card', 1000 * p_qty, 1000 * p_qty, current_date, gen_random_uuid() from public.receivables r where r.order_id = o;
  return o;
end $$;

do $$
declare
  var uuid := (select v.id from public.product_variants v
                where not exists (select 1 from public.pod_variant_links l where l.variant_id = v.id) limit 1);
  admin_id uuid := (select p.id from public.profiles p join public.roles r on r.id = p.role_id
                     where r.key = 'admin' and r.is_system and p.status = 'approved' limit 1);
  link uuid; att uuid; cust uuid;
  oa uuid; ob uuid; att_order uuid;
  c jsonb; rec jsonb; r2 jsonb; r3 jsonb;
  pod uuid; ver int; item uuid; ship uuid; before_stock bigint; bad text; ver0 int; mails int;
begin
  if var is null or admin_id is null then
    raise exception 'needs one variant without a pod link and an approved admin';
  end if;

  insert into public.customers (name, email) values ('Ana L47', 'ana-l47@example.com') returning id into cust;
  oa := pg_temp.external_order(var, cust, 3);
  ob := pg_temp.external_order(var, cust, 1);
  select id into item from public.order_items where order_id = oa;

  insert into public.pod_variant_links (variant_id, provider, product_uid, status, verified_by, verified_at)
  values (var, 'gelato', 'l47-uid', 'verified', admin_id, now()) returning id into link;
  insert into public.pod_variant_destinations (link_id, country_code, status, evidence, verified_by, verified_at)
  values (link, 'PT', 'verified', 'l47 evidence', admin_id, now());
  foreach att_order in array array[oa, ob] loop
    insert into public.order_attachments (order_id, title, storage_key, checksum, mime, size_bytes)
    values (att_order, 'Art', 'l47/att-' || gen_random_uuid()::text, 'l47a', 'image/png', 100) returning id into att;
    insert into public.print_files
      (link_id, variant_id, order_attachment_id, storage_key, source_checksum, spec, spec_hash, mime, size_bytes, width_px, height_px, status)
    values (link, var, att, 'l47/a.png', repeat('a', 64), '{}', repeat('b', 64), 'image/png', 100, 3000, 2000, 'ready');
  end loop;
  update public.markets set state = 'open' where country_code = 'PT';
  update public.pod_providers set active = true where code = 'gelato';
  insert into public.pod_cost_quotes
    (link_id, variant_id, provider, product_uid, country_code, currency, product_cents, shipping_cents, shipment_method, environment, source)
  values (link, var, 'gelato', 'l47-uid', 'PT', 'EUR', 1000, 500, 'l47-standard',
          (select environment from public.pod_providers where code = 'gelato'), 'manual');

  select coalesce(sum(quantity), 0) into before_stock from public.stock_movements;

  perform pg_temp.as_role('anon');
  perform pg_temp.expect(format('select public.pod_shipment_record(%L, 1, %L, %L, %L, %L)', gen_random_uuid(), admin_id, 'manual', 'dhl', 'T1'), 'permission denied');
  perform pg_temp.as_role('authenticated', admin_id);
  perform pg_temp.expect(format('select public.pod_shipment_record(%L, 1, %L, %L, %L, %L)', gen_random_uuid(), admin_id, 'manual', 'dhl', 'T1'), 'permission denied');
  perform pg_temp.expect(format('select public.pod_shipment_email(%L)', gen_random_uuid()), 'permission denied');
  perform pg_temp.expect(format('select public.order_refresh_status(%L)', oa), 'permission denied');
  perform pg_temp.expect(format('select public.prepare_order_item(%L, 1)', item), 'supply_external_locked');
  perform pg_temp.expect(format('select public.advance_order_item(%L, %L, null)', item, 'start_creation'), 'supply_external_locked');
  perform pg_temp.expect(format('select public.fulfill_order(%L, %L, null, %L::jsonb, null)', oa, 'shipping',
    '[{"itemId":"' || item || '","quantity":1}]'), 'supply_external_locked');
  reset role;
  perform pg_temp.as_role('service_role');
  perform pg_temp.expect(format('select public.order_refresh_status(%L)', oa), 'permission denied');
  reset role;

  perform pg_temp.as_role('service_role');
  c := public.pod_send_claim(oa, admin_id, false, null);
  if c ->> 'status' <> 'claimed' then raise exception 'unexpected %', c; end if;
  pod := (c ->> 'pod_order_id')::uuid;
  ver := (c ->> 'version')::int;

  perform pg_temp.expect(format('select public.pod_shipment_record(%L, %s, %L, %L, %L, %L)', pod, ver, admin_id, 'manual', 'dhl', 'T1'), 'pod_state_invalid');
  rec := public.pod_send_record(pod, ver, 'submitted', 'accepted', 'ext-47');
  if (select status from public.orders where id = oa) <> 'in_progress' then
    raise exception 'accepted by the provider moves a confirmed external-only order to in_progress, got %', (select status from public.orders where id = oa);
  end if;
  ver := (rec ->> 'version')::int;

  perform pg_temp.expect(format('select public.pod_shipment_record(%L, %s, %L, %L, %L, %L)', pod, ver + 4, admin_id, 'manual', 'dhl', 'T1'), 'version_conflict');
  perform pg_temp.expect(format('select public.pod_shipment_record(%L, %s, %L, %L, %L, %L)', pod, ver, gen_random_uuid(), 'manual', 'dhl', 'T1'), 'pod_send_actor_invalid');
  perform pg_temp.expect(format('select public.pod_shipment_record(%L, %s, null, %L, %L, %L)', pod, ver, 'manual', 'dhl', 'T1'), 'pod_send_actor_invalid');
  perform pg_temp.expect(format('select public.pod_shipment_record(%L, null, %L, %L, %L, %L)', pod, admin_id, 'manual', 'dhl', 'T1'), 'pod_order_invalid');
  foreach bad in array array['http://track.example/x', 'https://user:pw@track.example/x', 'https://localhost/x', 'https://track.example/a b',
                             'javascript:alert(1)', 'ftp://track.example/x', 'https://track.example/"x"', 'https://track.example/<x>'] loop
    perform pg_temp.expect(format('select public.pod_shipment_record(%L, %s, %L, %L, %L, %L, %L)', pod, ver, admin_id, 'manual', 'dhl', 'T1', bad), 'pod_tracking_invalid');
  end loop;
  perform pg_temp.expect(format('select public.pod_shipment_record(%L, %s, %L, %L, %L, %L, %L)', pod, ver, admin_id, 'manual', 'dhl', 'T1', 'https://track.example/' || repeat('a', 500)), 'pod_tracking_invalid');
  perform pg_temp.expect(format('select public.pod_shipment_record(%L, %s, %L, %L, %L, %L)', pod, ver, admin_id, 'bogus', 'dhl', 'T1'), 'pod_order_invalid');
  perform pg_temp.expect(format('select public.pod_shipment_record(%L, %s, %L, %L, %L, %L)', pod, ver, admin_id, 'manual', '  ', 'T1'), 'pod_tracking_invalid');
  perform pg_temp.expect(format('select public.pod_shipment_record(%L, %s, %L, %L, %L, %L)', pod, ver, admin_id, 'manual', 'dhl', ''), 'pod_tracking_invalid');
  perform pg_temp.expect(format('select public.pod_shipment_record(%L, %s, %L, %L, %L, %L, %L)', pod, ver, admin_id, 'manual', 'dhl', 'T1', 'http://insecure.example'), 'pod_tracking_invalid');
  perform pg_temp.expect(format('select public.pod_shipment_record(%L, %s, %L, %L, %L, %L, null, %L::jsonb)', pod, ver, admin_id, 'manual', 'dhl', 'T1', '[{"itemId":"' || item || '","quantity":4}]'), 'pod_shipment_items_invalid');
  perform pg_temp.expect(format('select public.pod_shipment_record(%L, %s, %L, %L, %L, %L, null, %L::jsonb)', pod, ver, admin_id, 'manual', 'dhl', 'T1', '[{"itemId":"' || gen_random_uuid() || '","quantity":1}]'), 'pod_shipment_items_invalid');
  perform pg_temp.expect(format('select public.pod_shipment_record(%L, %s, %L, %L, %L, %L, null, %L::jsonb)', pod, ver, admin_id, 'manual', 'dhl', 'T1', '[]'), 'pod_shipment_items_invalid');
  perform pg_temp.expect(format('select public.pod_shipment_record(%L, %s, %L, %L, %L, %L, null, %L::jsonb)', pod, ver, admin_id, 'manual', 'dhl', 'T1', '[{"itemId":"' || item || '","quantity":1.5}]'), 'pod_shipment_items_invalid');
  perform pg_temp.expect(format('select public.pod_shipment_record(%L, %s, %L, %L, %L, %L, null, %L::jsonb)', pod, ver, admin_id, 'manual', 'dhl', 'T1', '[{"itemId":"' || item || '","quantity":1000000}]'), 'pod_shipment_items_invalid');
  perform pg_temp.expect(format('select public.pod_shipment_record(%L, %s, %L, %L, %L, %L, null, %L::jsonb)', pod, ver, admin_id, 'manual', 'dhl', 'T1',
    (select jsonb_agg(jsonb_build_object('itemId', gen_random_uuid(), 'quantity', 1))::text from generate_series(1, 51))), 'pod_shipment_items_invalid');
  if exists (select 1 from public.pod_shipments where pod_order_id = pod) then raise exception 'failed calls leave nothing behind'; end if;

  rec := public.pod_shipment_record(pod, ver, admin_id, 'manual', ' DHL ', ' T1 ', 'https://track.example/T1',
    ('[{"itemId":"' || item || '","quantity":2}]')::jsonb);
  if (rec ->> 'replay')::boolean or rec ->> 'state' <> 'shipped' or rec ->> 'fulfillment_id' is null then
    raise exception 'first partial shipment: %', rec;
  end if;
  ship := (rec ->> 'shipment_id')::uuid;
  if not exists (select 1 from public.pod_shipments where id = ship and state = 'shipped' and carrier = 'DHL' and tracking_code = 'T1'
                   and source = 'manual' and shipped_at is not null) then
    raise exception 'shipment stored trimmed and shipped';
  end if;
  if (select state from public.pod_orders where id = pod) <> 'shipped' then raise exception 'attempt advanced to shipped'; end if;
  if not exists (select 1 from public.order_items where id = item and quantity_shipped = 2 and quantity_prepared = 0 and quantity_delivered = 0) then
    raise exception 'external line: shipped goes up, prepared stays 0';
  end if;
  if not exists (select 1 from public.order_fulfillments f join public.order_fulfillment_items fi on fi.fulfillment_id = f.id
                  where f.id = (rec ->> 'fulfillment_id')::uuid and f.method = 'shipping' and f.tracking = 'T1'
                    and f.idempotency_key = 'pod_shipment:' || ship and fi.quantity = 2 and fi.movement_id is null) then
    raise exception 'fulfillment without a stock movement';
  end if;
  if (select coalesce(sum(quantity), 0) from public.stock_movements) <> before_stock then raise exception 'no stock movement may be created'; end if;
  if (select status from public.orders where id = oa) <> 'delivering' then raise exception 'shipped external line makes the order delivering'; end if;
  if not exists (select 1 from public.order_status_log where order_id = oa and action = 'shipped' and actor_id = admin_id) then
    raise exception 'order log entry with the actor';
  end if;
  if (select count(*) from public.jobs where dedupe_key = 'email.send:shipping_notice:' || ship and kind = 'email.send') <> 1 then
    raise exception 'one shipped e-mail job per shipment';
  end if;
  if (select payload ->> 'to' from public.jobs where dedupe_key = 'email.send:shipping_notice:' || ship) <> 'ana-l47@example.com'
     or (select payload ->> 'trackingUrl' from public.jobs where dedupe_key = 'email.send:shipping_notice:' || ship) <> 'https://track.example/T1' then
    raise exception 'e-mail payload recipient and tracking url';
  end if;

  r2 := public.pod_shipment_record(pod, ver, admin_id, 'manual', 'DHL', 'T1', 'https://track.example/T1-new');
  if not (r2 ->> 'replay')::boolean then raise exception 'double click with the version the caller saw is a replay: %', r2; end if;
  r2 := public.pod_shipment_record(pod, 999, admin_id, 'manual', 'DHL', 'T1', 'https://track.example/T1-new');
  if not (r2 ->> 'replay')::boolean or (r2 ->> 'shipment_id')::uuid <> ship then raise exception 'same carrier and code replays: %', r2; end if;
  if (select count(*) from public.order_fulfillments where order_id = oa) <> 1
     or (select quantity_shipped from public.order_items where id = item) <> 2 then
    raise exception 'a replay never ships twice';
  end if;
  if (select tracking_url from public.pod_shipments where id = ship) <> 'https://track.example/T1-new' then raise exception 'a replay may refresh the url'; end if;
  if (select count(*) from public.jobs where dedupe_key like 'email.send:shipping_notice:%' and (payload ->> 'orderCode') = (select public_code from public.orders where id = oa)) <> 1 then
    raise exception 'a replay never queues a second e-mail';
  end if;

  r3 := public.pod_shipment_record(pod, (select version from public.pod_orders where id = pod), admin_id, 'manual', 'DHL', 'T2');
  if (r3 ->> 'replay')::boolean or (r3 ->> 'shipment_id')::uuid = ship then raise exception 'second parcel is a new shipment: %', r3; end if;
  if not exists (select 1 from public.order_items where id = item and quantity_shipped = 3) then raise exception 'default ships the remaining quantity'; end if;
  if (select count(*) from public.jobs where dedupe_key like 'email.send:shipping_notice:%' and (payload ->> 'orderCode') = (select public_code from public.orders where id = oa)) <> 2 then
    raise exception 'one e-mail per shipment';
  end if;

  select count(*) into mails from public.jobs where dedupe_key like 'email.send:shipping_notice:%';
  perform pg_temp.expect(format('select public.pod_shipment_record(%L, null, %L, %L, %L, %L)', pod, admin_id, 'webhook', 'DHL', 'T3'), 'pod_shipment_items_invalid');
  perform pg_temp.expect(format('select public.pod_shipment_record(%L, %s, %L, %L, %L, %L)', pod, (select version from public.pod_orders where id = pod), admin_id, 'manual', 'DHL', 'T3'), 'pod_shipment_items_invalid');
  if exists (select 1 from public.pod_shipments where pod_order_id = pod and tracking_code = 'T3')
     or (select count(*) from public.jobs where dedupe_key like 'email.send:shipping_notice:%') <> mails
     or (select count(*) from public.order_status_log where order_id = oa and action = 'shipped') <> 2 then
    raise exception 'a shipment with nothing left to ship leaves no row, no log and no e-mail';
  end if;
  if (select created_by from public.pod_shipments where id = ship) <> admin_id
     or (select created_by from public.order_fulfillments where idempotency_key = 'pod_shipment:' || ship) <> admin_id then
    raise exception 'created_by is the actor';
  end if;
  if (select quantity_shipped from public.order_items where id = item) <> 3 then raise exception 'never ships above the ordered quantity'; end if;

  perform pg_temp.as_role('authenticated', admin_id);
  perform pg_temp.expect(format('update public.pod_shipments set state = %L where id = %L', 'delivered', ship), 'permission denied');
  reset role;
  perform pg_temp.as_role('service_role');
  perform pg_temp.expect(format('update public.pod_shipments set tracking_code = %L where id = %L', 'OTHER', ship), 'pod_order_immutable');

  update public.order_items set quantity_delivered = quantity_shipped where id = item;
  reset role;
  perform public.order_refresh_status(oa);
  perform pg_temp.as_role('service_role');
  if (select status from public.orders where id = oa) <> 'completed' then raise exception 'all delivered completes the order'; end if;
  perform pg_temp.expect(format('select public.pod_shipment_record(%L, null, %L, %L, %L, %L)', pod, admin_id, 'manual', 'UPS', 'T9'), 'order_closed');

  c := public.pod_send_claim(ob, admin_id, false, null);
  pod := (c ->> 'pod_order_id')::uuid;
  perform pg_temp.expect(format('select public.pod_shipment_record(%L, null, null, %L, %L, %L)', pod, 'webhook', 'ups', 'W1'), 'pod_state_invalid');
  rec := public.pod_send_record(pod, (c ->> 'version')::int, 'submitted', 'submitted', 'ext-48');
  if (select status from public.orders where id = ob) <> 'in_progress' then raise exception 'submitted with an external id moves the order to in_progress'; end if;
  rec := public.pod_shipment_record(pod, null, null, 'webhook', 'ups', 'W1');
  if not exists (select 1 from public.pod_shipments where pod_order_id = pod and source = 'webhook' and state = 'shipped') then
    raise exception 'webhook source needs no human actor';
  end if;
  if (select status from public.orders where id = ob) <> 'delivering' then raise exception 'delivering after the webhook shipment'; end if;

  perform pg_temp.expect(format('update public.order_items set quantity_shipped = 4 where id = %L', (select id from public.order_items where order_id = ob)), '%line_quantities%');
end $$;

rollback;
