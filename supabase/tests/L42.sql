-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L42.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY, superuser)
-- Needs the migrations up to 20270113000100, the seeded provider 'gelato', one product variant and an approved system admin profile. NOT executed yet.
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

create function pg_temp.owner() returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '', true);
  reset role;
end $$;

create function pg_temp.site_order(p_variant uuid) returns uuid
language plpgsql as $$
declare
  o uuid;
begin
  insert into public.orders (channel, status, delivery_method, delivery_address)
  values ('site', 'confirmed', 'shipping',
          '{"recipient":"Ana","line1":"Rua 1","city":"Lisboa","postalCode":"1000-001","country":"PT"}')
  returning id into o;
  insert into public.order_items (order_id, line_no, variant_id, sku, product_name, description, offer, supply, unit_price_cents, quantity, approved_at)
  values (o, 1, p_variant, 'L42', 'Print', 'd', 'authorial', 'made_to_order', 1000, 2, now());
  insert into public.receivables (order_id, base_cents) values (o, 2000);
  insert into public.payments (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id)
  select r.id, 'receipt', 'card', 2000, 2000, current_date, gen_random_uuid() from public.receivables r where r.order_id = o;
  return o;
end $$;

create function pg_temp.number(p_order uuid) returns text
language sql as $$ select number from public.orders where id = p_order $$;

create function pg_temp.new_pod(p_order uuid, p_ref text, p_attempt int, p_by uuid, p_confirmed boolean default false) returns uuid
language plpgsql as $$
declare
  v uuid;
begin
  insert into public.pod_orders
    (order_id, provider, attempt_no, reference_id, ship_to, currency, sent_by, confirmed_previous_failed_by, confirmed_previous_failed_at)
  values (p_order, 'gelato', p_attempt, p_ref, '{"name":"Ana","country":"PT"}', 'EUR', p_by,
          case when p_confirmed then p_by end, case when p_confirmed then now() end)
  returning id into v;
  return v;
end $$;

create function pg_temp.set_state(p_id uuid, p_state text, p_extra text default '') returns void
language plpgsql as $$
begin
  execute format('update public.pod_orders set state = %L %s where id = %L', p_state, p_extra, p_id);
end $$;

do $$
declare
  var uuid := (select v.id from public.product_variants v
                where not exists (select 1 from public.pod_variant_links l where l.variant_id = v.id) limit 1);
  var2 uuid := (select v.id from public.product_variants v
                 where v.id is distinct from (select v2.id from public.product_variants v2
                   where not exists (select 1 from public.pod_variant_links l where l.variant_id = v2.id) limit 1) limit 1);
  admin_id uuid := (select p.id from public.profiles p join public.roles r on r.id = p.role_id
                     where r.key = 'admin' and r.is_system and p.status = 'approved' limit 1);
  o1 uuid; o2 uuid; o3 uuid; o4 uuid; o_other uuid;
  n1 text; n2 text; n3 text; n4 text;
  oi1 uuid; oi_other uuid;
  link uuid; att uuid; att2 uuid; att3 uuid; pf uuid; pf_pending uuid; pf_wrongvar uuid; pf_foreign uuid;
  p1 uuid; p2 uuid; p2b uuid; p3 uuid; p4 uuid;
  ship uuid; exc uuid;
  cnt int;
begin
  if var is null or var2 is null or admin_id is null then
    raise exception 'needs one variant without a pod link, a second variant and an approved admin';
  end if;

  update public.markets set state = 'open' where country_code = 'PT';
  o1 := pg_temp.site_order(var);
  o2 := pg_temp.site_order(var);
  o3 := pg_temp.site_order(var);
  o4 := pg_temp.site_order(var);
  o_other := pg_temp.site_order(var);
  n1 := pg_temp.number(o1);
  n2 := pg_temp.number(o2);
  n3 := pg_temp.number(o3);
  n4 := pg_temp.number(o4);
  select id into oi1 from public.order_items where order_id = o1;
  select id into oi_other from public.order_items where order_id = o_other;

  insert into public.pod_variant_links (variant_id, provider, product_uid, status, verified_by, verified_at)
  values (var, 'gelato', 'l42-uid', 'verified', admin_id, now()) returning id into link;
  insert into public.order_attachments (order_id, title, storage_key, checksum, mime, size_bytes)
  values (o1, 'Art', 'l42/a.png', 'l42a', 'image/png', 100) returning id into att;
  insert into public.order_attachments (order_id, title, storage_key, checksum, mime, size_bytes)
  values (o1, 'Art2', 'l42/a2.png', 'l42a2', 'image/png', 100) returning id into att2;
  insert into public.order_attachments (order_id, title, storage_key, checksum, mime, size_bytes)
  values (o_other, 'Art3', 'l42/a3.png', 'l42a3', 'image/png', 100) returning id into att3;
  insert into public.print_files
    (link_id, variant_id, order_attachment_id, storage_key, source_checksum, spec, spec_hash, mime, size_bytes, width_px, height_px, status)
  values (link, var, att, 'l42/a.png', repeat('a', 64), '{}', repeat('b', 64), 'image/png', 100, 3000, 2000, 'ready')
  returning id into pf;
  insert into public.print_files
    (link_id, variant_id, order_attachment_id, storage_key, source_checksum, spec, spec_hash, mime, size_bytes, status)
  values (link, var, att2, 'l42/b.png', repeat('c', 64), '{"x":1}', repeat('d', 64), 'image/png', 100, 'pending')
  returning id into pf_pending;
  insert into public.print_files
    (link_id, variant_id, order_attachment_id, storage_key, source_checksum, spec, spec_hash, mime, size_bytes, width_px, height_px, status)
  values (link, var2, att, 'l42/c.png', repeat('e', 64), '{"x":2}', repeat('f', 64), 'image/png', 100, 3000, 2000, 'ready')
  returning id into pf_wrongvar;
  insert into public.print_files
    (link_id, variant_id, order_attachment_id, storage_key, source_checksum, spec, spec_hash, mime, size_bytes, width_px, height_px, status)
  values (link, var, att3, 'l42/d.png', repeat('0', 64), '{"x":3}', repeat('1', 64), 'image/png', 100, 3000, 2000, 'ready')
  returning id into pf_foreign;

  perform pg_temp.as_role('anon');
  perform pg_temp.expect('select * from public.pod_orders', 'permission denied');
  perform pg_temp.as_role('authenticated', admin_id);
  perform pg_temp.expect('select ship_to from public.pod_orders', 'permission denied');
  perform pg_temp.expect('select * from public.pod_orders', 'permission denied');
  perform pg_temp.expect(
    format('insert into public.pod_orders (order_id, provider, reference_id, ship_to, currency, sent_by) values (%L, ''gelato'', %L, ''{}'', ''EUR'', %L)', o1, n1, admin_id),
    'permission denied');
  perform pg_temp.expect('update public.pod_orders set state = ''canceled''', 'permission denied');
  perform pg_temp.expect('delete from public.pod_exceptions', 'permission denied');

  perform pg_temp.as_role('service_role');
  perform pg_temp.expect(
    format('insert into public.pod_orders (order_id, provider, reference_id, ship_to, currency, sent_by) values (%L, ''gelato'', ''WRONG'', ''{}'', ''EUR'', %L)', o1, admin_id),
    'pod_reference_invalid');
  perform pg_temp.expect(
    format('insert into public.pod_orders (order_id, provider, reference_id, ship_to, currency, sent_by, state) values (%L, ''gelato'', %L, ''{}'', ''EUR'', %L, ''submitted'')', o1, n1, admin_id),
    'pod_order_invalid');
  perform pg_temp.expect(
    format('insert into public.pod_orders (order_id, provider, reference_id, ship_to, currency, sent_by) values (%L, ''gelato'', %L, ''{}'', ''eur'', %L)', o1, n1, admin_id),
    'insert or update on table "pod_orders" violates foreign key constraint "pod_orders_currency_fkey"%');
  perform pg_temp.expect(
    format('insert into public.pod_orders (order_id, provider, attempt_no, reference_id, ship_to, currency, sent_by) values (%L, ''gelato'', 2, %L, ''{}'', ''EUR'', %L)', o1, n1 || '-R2', admin_id),
    'pod_order_invalid');

  p1 := pg_temp.new_pod(o1, n1, 1, admin_id);
  perform pg_temp.expect(format('select pg_temp.new_pod(%L, %L, 1, %L)', o1, n1, admin_id), 'pod_order_invalid');

  perform pg_temp.expect(
    format('insert into public.pod_order_items (pod_order_id, order_id, order_item_id, item_reference, product_uid, quantity, print_file_id) values (%L, %L, %L, %L, ''l42-uid'', 3, %L)', p1, o1, oi1, n1 || '-1', pf),
    'pod_item_invalid');
  perform pg_temp.expect(
    format('insert into public.pod_order_items (pod_order_id, order_id, order_item_id, item_reference, product_uid, quantity, print_file_id) values (%L, %L, %L, %L, ''l42-uid'', 1, %L)', p1, o1, oi1, n1 || '-9', pf),
    'pod_reference_invalid');
  perform pg_temp.expect(
    format('insert into public.pod_order_items (pod_order_id, order_id, order_item_id, item_reference, product_uid, quantity, print_file_id) values (%L, %L, %L, %L, ''l42-uid'', 1, %L)', p1, o1, oi1, n1 || '-1', pf_pending),
    'pod_item_invalid');
  perform pg_temp.expect(
    format('insert into public.pod_order_items (pod_order_id, order_id, order_item_id, item_reference, product_uid, quantity, print_file_id) values (%L, %L, %L, %L, ''l42-uid'', 1, %L)', p1, o1, oi1, n1 || '-1', pf_wrongvar),
    'pod_item_invalid');
  perform pg_temp.expect(
    format('insert into public.pod_order_items (pod_order_id, order_id, order_item_id, item_reference, product_uid, quantity, print_file_id) values (%L, %L, %L, %L, ''l42-uid'', 1, %L)', p1, o1, oi1, n1 || '-1', pf_foreign),
    'pod_item_invalid');
  perform pg_temp.expect(
    format('insert into public.pod_order_items (pod_order_id, order_id, order_item_id, item_reference, product_uid, quantity, print_file_id) values (%L, %L, %L, %L, ''other-uid'', 1, %L)', p1, o1, oi1, n1 || '-1', pf),
    'pod_item_invalid');
  perform pg_temp.expect(
    format('insert into public.pod_order_items (pod_order_id, order_id, order_item_id, item_reference, product_uid, quantity, print_file_id) values (%L, %L, %L, %L, ''l42-uid'', 1, %L)', p1, o1, oi_other, n1 || '-1', pf),
    'pod_item_invalid');
  insert into public.pod_order_items (pod_order_id, order_id, order_item_id, item_reference, product_uid, quantity, print_file_id)
  values (p1, o1, oi1, n1 || '-1', 'l42-uid', 2, pf);

  perform pg_temp.expect(format('update public.pod_orders set state = ''submitted'', external_id = ''ext-1'' where id = %L', p1), 'pod_state_invalid');
  perform pg_temp.expect(format('update public.pod_orders set state = ''submitting'' where id = %L', p1),
    'new row for relation "pod_orders" violates check constraint "pod_orders_lease_check"');
  perform pg_temp.set_state(p1, 'submitting', ', lease_expires_at = now() + interval ''5 minutes''');
  perform pg_temp.expect(format('update public.pod_orders set state = ''submitted'', lease_expires_at = null where id = %L', p1),
    'new row for relation "pod_orders" violates check constraint "pod_orders_external_check"');
  perform pg_temp.expect(format('update public.pod_orders set state = ''pending'', lease_expires_at = null where id = %L', p1), 'pod_state_invalid');
  perform pg_temp.set_state(p1, 'submitted', ', external_id = ''ext-1'', lease_expires_at = null');
  perform pg_temp.expect(format('update public.pod_orders set state = ''pending'' where id = %L', p1), 'pod_state_invalid');
  perform pg_temp.expect(format('update public.pod_orders set external_id = ''ext-2'' where id = %L', p1), 'pod_order_immutable');
  perform pg_temp.expect(format('update public.pod_orders set provider = ''x'' where id = %L', p1), 'permission denied');
  perform pg_temp.expect(
    format('insert into public.pod_order_items (pod_order_id, order_id, order_item_id, item_reference, product_uid, quantity, print_file_id) values (%L, %L, %L, %L, ''l42-uid'', 1, %L)', p1, o1, oi1, n1 || '-1', pf),
    'pod_item_invalid');
  perform pg_temp.expect(format('update public.pod_order_items set quantity = 1 where pod_order_id = %L', p1), 'permission denied');
  update public.pod_order_items set file_url_expires_at = now() + interval '1 hour' where pod_order_id = p1;
  perform pg_temp.set_state(p1, 'accepted');
  perform pg_temp.set_state(p1, 'printed');
  perform pg_temp.expect(format('update public.pod_orders set state = ''cancel_requested'' where id = %L', p1), 'pod_state_invalid');
  perform pg_temp.set_state(p1, 'shipped');
  perform pg_temp.expect(format('update public.pod_orders set state = ''failed'' where id = %L', p1), 'pod_state_invalid');
  perform pg_temp.expect(format('update public.pod_orders set state = ''accepted'' where id = %L', p1), 'pod_state_invalid');
  update public.pod_orders set billed_cents = 450 where id = p1;
  perform pg_temp.expect(format('update public.pod_orders set billed_cents = 500 where id = %L', p1), 'pod_order_immutable');
  select version into cnt from public.pod_orders where id = p1;
  if cnt < 6 then raise exception 'version must bump on every update, got %', cnt; end if;

  perform pg_temp.expect(format('insert into public.pod_shipments (pod_order_id, source, state) values (%L, ''manual'', ''delivered'')', p1), 'pod_order_invalid');
  perform pg_temp.expect(format('insert into public.pod_shipments (pod_order_id, source, state) values (%L, ''manual'', ''shipped'')', p1),
    'new row for relation "pod_shipments" violates check constraint "pod_shipments_state_check"');
  insert into public.pod_shipments (pod_order_id, source, state, carrier, tracking_code, shipped_at)
  values (p1, 'manual', 'shipped', 'CTT', 'RR123', now()) returning id into ship;
  perform pg_temp.expect(format('insert into public.pod_shipments (pod_order_id, source, state, carrier, tracking_code, shipped_at) values (%L, ''manual'', ''shipped'', ''CTT'', ''RR123'', now())', p1),
    'duplicate key value violates unique constraint "pod_shipments_tracking_uniq"');
  perform pg_temp.expect(format('update public.pod_shipments set tracking_code = ''X'' where id = %L', ship), 'pod_order_immutable');
  perform pg_temp.expect(format('update public.pod_shipments set state = ''pending'' where id = %L', ship), 'pod_state_invalid');
  update public.pod_shipments set state = 'delivered', delivered_at = now() where id = ship;
  perform pg_temp.expect(format('update public.pod_shipments set tracking_url = ''https://x.pt'' where id = %L', ship), 'pod_order_immutable');

  perform pg_temp.expect(format('insert into public.pod_exceptions (order_id, kind) values (%L, ''delivery_failed'')', o1), 'pod_order_invalid');
  perform pg_temp.expect(format('insert into public.pod_exceptions (order_id, pod_order_id, kind, state) values (%L, %L, ''delivery_failed'', ''resolved'')', o1, p1), 'pod_order_invalid');
  insert into public.pod_exceptions (order_id, pod_order_id, kind, carrier) values (o1, p1, 'delivery_failed', 'CTT') returning id into exc;
  perform pg_temp.expect(format('insert into public.pod_exceptions (order_id, pod_order_id, kind) values (%L, %L, ''delivery_failed'')', o1, p1),
    'duplicate key value violates unique constraint "pod_exceptions_open_uniq"');
  update public.pod_exceptions set action_log = '[{"a":"retry"}]'::jsonb where id = exc;
  update public.pod_exceptions set action_log = '[{"a":"retry"},{"a":"call"}]'::jsonb where id = exc;
  perform pg_temp.expect(format('update public.pod_exceptions set action_log = ''[{"a":"other"},{"a":"call"}]'' where id = %L', exc), 'pod_order_immutable');
  perform pg_temp.expect(format('update public.pod_exceptions set action_log = ''[]'' where id = %L', exc), 'pod_order_immutable');
  perform pg_temp.expect(format('update public.pod_exceptions set state = ''resolved'' where id = %L', exc),
    'new row for relation "pod_exceptions" violates check constraint "pod_exceptions_resolved_check"');
  update public.pod_exceptions set state = 'resolved', resolved_at = now(), resolved_by = admin_id where id = exc;
  perform pg_temp.expect(format('update public.pod_exceptions set note = ''x'' where id = %L', exc), 'pod_order_immutable');
  insert into public.pod_exceptions (order_id, kind, note) values (o_other, 'provider_failed', 'api down');

  perform pg_temp.set_state(p1, 'delivered');

  p2 := pg_temp.new_pod(o2, n2, 1, admin_id);
  perform pg_temp.set_state(p2, 'submitting', ', lease_expires_at = now() + interval ''5 minutes''');
  perform pg_temp.set_state(p2, 'failed', ', lease_expires_at = null, last_error = ''5xx''');
  perform pg_temp.expect(format('select pg_temp.new_pod(%L, %L, 2, %L, true)', o2, n2 || '-R2', admin_id), 'pod_order_invalid');
  perform pg_temp.set_state(p2, 'superseded');
  perform pg_temp.expect(format('select pg_temp.new_pod(%L, %L, 2, %L)', o2, n2 || '-R2', admin_id),
    'new row for relation "pod_orders" violates check constraint "pod_orders_resend_check"');
  perform pg_temp.expect(format('select pg_temp.new_pod(%L, %L, 2, %L, true)', o2, n2 || '-R3', admin_id), 'pod_reference_invalid');
  p2b := pg_temp.new_pod(o2, n2 || '-R2', 2, admin_id, true);
  perform pg_temp.expect(format('update public.pod_orders set last_error = ''x'' where id = %L', p2), 'pod_order_immutable');
  perform pg_temp.expect(format('select pg_temp.new_pod(%L, %L, 3, %L, true)', o2, n2 || '-R3', admin_id), 'pod_order_invalid');

  p3 := pg_temp.new_pod(o3, n3, 1, admin_id);
  perform pg_temp.set_state(p3, 'canceled');
  perform pg_temp.expect(format('update public.pod_orders set blocked_reason = ''x'' where id = %L', p3), 'pod_order_immutable');

  p4 := pg_temp.new_pod(o4, n4, 1, admin_id);
  perform pg_temp.expect(format('update public.pod_orders set state = ''cancel_requested'' where id = %L', p4), 'pod_state_invalid');
  perform pg_temp.set_state(p4, 'submitting', ', lease_expires_at = now() + interval ''5 minutes''');
  perform pg_temp.set_state(p4, 'accepted', ', external_id = ''ext-4'', lease_expires_at = null');
  perform pg_temp.set_state(p4, 'cancel_requested');
  if (select cancel_from_state from public.pod_orders where id = p4) is distinct from 'accepted' then
    raise exception 'cancel_from_state must record the prior state';
  end if;
  perform pg_temp.expect(format('update public.pod_orders set state = ''submitted'' where id = %L', p4), 'pod_state_invalid');
  perform pg_temp.expect(format('update public.pod_orders set state = ''pending'' where id = %L', p4), 'pod_state_invalid');
  insert into public.pod_shipments (pod_order_id, source) values (p4, 'manual');
  perform pg_temp.expect(format('insert into public.pod_shipments (pod_order_id, source) values (%L, ''webhook'')', p4),
    'duplicate key value violates unique constraint "pod_shipments_pending_uniq"');
  insert into public.pod_exceptions (order_id, pod_order_id, kind) values (o4, p4, 'address_issue');
  perform pg_temp.set_state(p4, 'printed');
  perform pg_temp.set_state(p4, 'canceled');
  perform pg_temp.expect(format('update public.pod_orders set last_error = ''x'' where id = %L', p4), 'pod_order_immutable');

  perform pg_temp.as_role('authenticated');
  select count(*) into cnt from public.pod_orders;
  if cnt <> 0 then raise exception 'RLS must hide pod_orders without pod.view, got %', cnt; end if;
  select count(*) into cnt from public.pod_exceptions;
  if cnt <> 0 then raise exception 'RLS must hide pod_exceptions without pod.view, got %', cnt; end if;
  perform pg_temp.as_role('authenticated', admin_id);
  perform pg_temp.expect('select ship_to from public.pod_orders', 'permission denied');
  perform pg_temp.as_role('service_role');
  select count(*) into cnt from public.pod_orders where ship_to is not null;
  if cnt = 0 then raise exception 'service_role must read ship_to'; end if;

  perform pg_temp.owner();
  select count(*) into cnt from public.pod_orders where order_id = o2 and state not in ('superseded', 'canceled');
  if cnt <> 1 then raise exception 'exactly one live attempt per order, got %', cnt; end if;
  -- session_replication_role = replica disables the guard triggers AND foreign keys: the two inserts below only prove the unique indexes
  set local session_replication_role = replica;
  perform pg_temp.expect(
    format('insert into public.pod_orders (order_id, provider, attempt_no, reference_id, ship_to, currency, sent_by, confirmed_previous_failed_by, confirmed_previous_failed_at) values (%L, ''gelato'', 3, %L, ''{}'', ''EUR'', %L, %L, now())', o2, n2 || '-R3', admin_id, admin_id),
    'duplicate key value violates unique constraint "pod_orders_active_uniq"');
  perform pg_temp.expect(
    format('insert into public.pod_orders (order_id, provider, attempt_no, reference_id, ship_to, currency, sent_by) values (%L, ''gelato'', 1, %L, ''{}'', ''EUR'', %L)', o_other, n1, admin_id),
    'duplicate key value violates unique constraint "pod_orders_reference_uniq"');
  set local session_replication_role = origin;

  perform pg_temp.expect(format('update public.pod_orders set reference_id = ''HACK-1'' where id = %L', p1), 'pod_order_immutable');
  perform pg_temp.expect(format('update public.pod_orders set ship_to = ''{}'' where id = %L', p1), 'pod_order_immutable');
  perform pg_temp.expect(format('update public.pod_orders set currency = ''USD'' where id = %L', p1), 'pod_order_immutable');
  perform pg_temp.expect(format('update public.pod_orders set order_id = %L where id = %L', o_other, p1), 'pod_order_immutable');
  perform pg_temp.expect(format('delete from public.pod_orders where id = %L', p1), 'shop_record_immutable');
  perform pg_temp.expect('delete from public.pod_order_items', 'shop_record_immutable');
  perform pg_temp.expect('delete from public.pod_shipments', 'shop_record_immutable');
  perform pg_temp.expect('delete from public.pod_exceptions', 'shop_record_immutable');
  perform pg_temp.expect('truncate public.pod_orders cascade', 'shop_record_immutable');
  perform pg_temp.expect('truncate public.pod_exceptions', 'shop_record_immutable');
end $$;

rollback;
