-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L64.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY, superuser)
-- Needs the migrations up to 20270131000100, the seeded PT market, the seeded provider 'gelato', one product variant without a pod link,
-- and an approved system admin profile. NOT executed yet. Covers: pod_exception_open with the new lock order (open, replay, no live attempt),
-- the cost actor now being payments.resolve (not pod.send), and the append-only guard on pod_alert_markers.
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
  values (o, 1, p_variant, 'L64', 'Print', 'd', 'authorial', 'made_to_order', 1000, 2, now());
  insert into public.receivables (order_id, base_cents) values (o, 2000);
  insert into public.payments
    (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, source, provider, external_ref)
  select r.id, 'receipt', 'card', 2000, 2000, current_date, gen_random_uuid(), 'gateway', 'stripe', 'pi_l64_' || replace(o::text, '-', '')
    from public.receivables r where r.order_id = o;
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
  pay_only_id uuid := (select p.id from public.profiles p join public.roles r on r.id = p.role_id
                        where not (r.key = 'admin' and r.is_system) and p.status = 'approved'
                          and exists (select 1 from public.role_actions ra where ra.role_id = r.id and ra.action_key = 'payments.resolve')
                          and not exists (select 1 from public.role_actions ra where ra.role_id = r.id and ra.action_key = 'pod.send')
                        limit 1);
  send_only_id uuid := (select p.id from public.profiles p join public.roles r on r.id = p.role_id
                         where not (r.key = 'admin' and r.is_system) and p.status = 'approved'
                           and exists (select 1 from public.role_actions ra where ra.role_id = r.id and ra.action_key = 'pod.send')
                           and not exists (select 1 from public.role_actions ra where ra.role_id = r.id and ra.action_key = 'payments.resolve')
                         limit 1);
  link uuid; att uuid; cust uuid; ob uuid; oc uuid; num text; c jsonb; c2 jsonb; ex uuid; exv int; log_len int; markers int;
begin
  if var is null or admin_id is null then
    raise exception 'needs one variant without a pod link and an approved admin';
  end if;
  insert into public.customers (name, email) values ('Ana L64', 'ana-l64@example.com') returning id into cust;
  ob := pg_temp.site_order(var, cust);
  oc := pg_temp.site_order(var, cust);
  insert into public.pod_variant_links (variant_id, provider, product_uid, status, verified_by, verified_at)
  values (var, 'gelato', 'l64-uid', 'verified', admin_id, now()) returning id into link;
  insert into public.pod_variant_destinations (link_id, country_code, status, evidence, verified_by, verified_at)
  values (link, 'PT', 'verified', 'l64 evidence', admin_id, now());
  insert into public.order_attachments (order_id, title, storage_key, checksum, mime, size_bytes)
  values (ob, 'Art', 'l64/a.png', 'l64a', 'image/png', 100) returning id into att;
  insert into public.print_files
    (link_id, variant_id, order_attachment_id, storage_key, source_checksum, spec, spec_hash, mime, size_bytes, width_px, height_px, status)
  values (link, var, att, 'l64/a.png', repeat('a', 64), '{}', repeat('b', 64), 'image/png', 100, 3000, 2000, 'ready');
  update public.markets set state = 'open' where country_code = 'PT';
  update public.pod_providers set active = true where code = 'gelato';

  num := (select number from public.orders where id = oc);
  perform pg_temp.as_role('service_role');
  perform pg_temp.expect(format('select public.pod_exception_open(%L, %L, %L, %L)', num, 'customs_held', admin_id, 'sem tentativa viva'), 'pod_order_invalid');
  reset role;

  perform pg_temp.delivered_attempt(ob, admin_id, 'ext-l64');
  num := (select number from public.orders where id = ob);

  perform pg_temp.as_role('service_role');
  c := public.pod_exception_open(num, 'customs_held', admin_id, 'retido na alfandega', 'https://track.example/L64');
  ex := (c ->> 'exception_id')::uuid;
  exv := (c ->> 'version')::int;
  if (c ->> 'replay')::boolean or c ->> 'state' <> 'open' or exv <> 2 then
    raise exception 'open creates a row at version 2 with the opened entry: %', c;
  end if;
  c2 := public.pod_exception_open(num, 'customs_held', admin_id, 'outro texto');
  if (c2 ->> 'replay')::boolean is not true or (c2 ->> 'exception_id')::uuid <> ex then
    raise exception 'same order and kind replays the open row: %', c2;
  end if;
  c2 := public.pod_exception_open(num, 'delivery_failed', admin_id, 'segunda ocorrencia');
  if (c2 ->> 'replay')::boolean or (c2 ->> 'exception_id')::uuid = ex then
    raise exception 'another kind opens its own row: %', c2;
  end if;
  reset role;
  if (select jsonb_array_length(action_log) from public.pod_exceptions where id = ex) <> 1
     or (select action_log -> 0 ->> 'type' from public.pod_exceptions where id = ex) <> 'opened' then
    raise exception 'the opened entry is appended once';
  end if;
  if (select count(*) from public.order_status_log where order_id = ob and action = 'pod_exception_opened') <> 2 then
    raise exception 'one order log entry per opened exception, none for the replay';
  end if;

  perform pg_temp.as_role('service_role');
  c := public.pod_exception_note(ex, exv, admin_id, 'cliente avisado');
  if (c ->> 'version')::int <> exv + 1 then raise exception 'note bumps the version: %', c; end if;
  reset role;
  log_len := (select jsonb_array_length(action_log) from public.pod_exceptions where id = ex);
  if log_len <> 2 then raise exception 'the note is appended to the log: %', log_len; end if;
  perform pg_temp.as_role('service_role');
  perform pg_temp.expect(format('select public.pod_exception_open(%L, %L, %L, %L)', num, 'customs_held', gen_random_uuid(), 'texto'), 'pod_exception_actor_invalid');
  reset role;

  perform pg_temp.as_role('service_role');
  if send_only_id is not null then
    perform pg_temp.expect(format('select public.pod_exception_cost_record(%L, %s, %L, %L, %L, %L, 100, %L, null, %L)', ex, exv + 1, send_only_id, 'key-l64-0001', 'customs_duty', 'customer', 'EUR', 'taxa'), 'pod_exception_actor_invalid');
  end if;
  if pay_only_id is not null then
    c := public.pod_exception_cost_record(ex, exv + 1, pay_only_id, 'key-l64-0002', 'customs_duty', 'customer', 100, 'EUR', null, 'taxa');
    if (c ->> 'replay')::boolean then raise exception 'cost recorded by a payments.resolve actor: %', c; end if;
  end if;
  c := public.pod_exception_cost_record(ex, exv + 1, admin_id, 'key-l64-0003', 'customs_duty', 'customer', 100, 'EUR', null, 'taxa');
  if (c ->> 'replay')::boolean then raise exception 'admin records a cost: %', c; end if;
  if (public.pod_exception_cost_record(ex, exv + 2, admin_id, 'key-l64-0003', 'customs_duty', 'customer', 100, 'EUR', null, 'taxa') ->> 'replay')::boolean is not true then
    raise exception 'same key replays the cost';
  end if;
  reset role;

  markers := (select count(*) from public.pod_alert_markers);
  insert into public.pod_alert_markers (marker, order_id) values ('l64:marker:1', ob);
  insert into public.pod_alert_markers (marker, order_id) values ('l64:marker:1', ob) on conflict (marker) do nothing;
  if (select count(*) from public.pod_alert_markers) <> markers + 1 then
    raise exception 'markers stay insert-only with on conflict do nothing';
  end if;
  perform pg_temp.expect('update public.pod_alert_markers set order_id = order_id', 'shop_record_immutable');
  perform pg_temp.expect(format('delete from public.pod_alert_markers where marker = %L', 'l64:marker:1'), 'shop_record_immutable');
  perform pg_temp.expect('truncate public.pod_alert_markers', 'shop_record_immutable');
end $$;

rollback;
