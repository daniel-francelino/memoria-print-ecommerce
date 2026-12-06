-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L45.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY, superuser)
-- Needs the migrations up to 20270115000100, the seeded PT market, the seeded provider 'gelato', one product variant without a
-- pod link, and an approved system admin profile. NOT executed yet.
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
  values (o, 1, p_variant, 'L45', 'Print', 'd', 'authorial', 'made_to_order', 1000, 2, now());
  insert into public.receivables (order_id, base_cents) values (o, 2000);
  insert into public.payments (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id)
  select r.id, 'receipt', 'card', 2000, 2000, current_date, gen_random_uuid() from public.receivables r where r.order_id = o;
  return o;
end $$;

do $$
declare
  var uuid := (select v.id from public.product_variants v
                where not exists (select 1 from public.pod_variant_links l where l.variant_id = v.id) limit 1);
  admin_id uuid := (select p.id from public.profiles p join public.roles r on r.id = p.role_id
                     where r.key = 'admin' and r.is_system and p.status = 'approved' limit 1);
  link uuid; att uuid; cust uuid;
  oa uuid; ob uuid; oc uuid; od uuid; att_order uuid;
  c jsonb; c2 jsonb; rec jsonb;
  pod uuid; ver int;
begin
  if var is null or admin_id is null then
    raise exception 'needs one variant without a pod link and an approved admin';
  end if;

  insert into public.customers (name, email) values ('Ana L45', 'ana-l45@example.com') returning id into cust;
  oa := pg_temp.site_order(var, cust);
  ob := pg_temp.site_order(var, cust);
  oc := pg_temp.site_order(var, null);
  od := pg_temp.site_order(var, cust);

  insert into public.pod_variant_links (variant_id, provider, product_uid, status, verified_by, verified_at)
  values (var, 'gelato', 'l45-uid', 'verified', admin_id, now()) returning id into link;
  insert into public.pod_variant_destinations (link_id, country_code, status, evidence, verified_by, verified_at)
  values (link, 'PT', 'verified', 'l45 evidence', admin_id, now());
  foreach att_order in array array[oa, ob, oc, od] loop
    insert into public.order_attachments (order_id, title, storage_key, checksum, mime, size_bytes)
    values (att_order, 'Art', 'l45/att-' || gen_random_uuid()::text, 'l45a', 'image/png', 100) returning id into att;
    insert into public.print_files
      (link_id, variant_id, order_attachment_id, storage_key, source_checksum, spec, spec_hash, mime, size_bytes, width_px, height_px, status)
    values (link, var, att, 'l45/a.png', repeat('a', 64), '{}', repeat('b', 64), 'image/png', 100, 3000, 2000, 'ready');
  end loop;
  update public.markets set state = 'open' where country_code = 'PT';
  update public.pod_providers set active = true where code = 'gelato';
  insert into public.pod_cost_quotes
    (link_id, variant_id, provider, product_uid, country_code, currency, product_cents, shipping_cents, shipment_method, environment, source)
  select link, var, 'gelato', 'l45-uid', 'PT', 'EUR', 1000, s.cents, s.method,
         (select environment from public.pod_providers where code = 'gelato'), 'manual'
    from (values ('l45-express', 1200), ('l45-standard', 500)) as s(method, cents);

  perform pg_temp.as_role('anon');
  perform pg_temp.expect(format('select public.pod_send_claim(%L, %L)', oa, admin_id), 'permission denied');
  perform pg_temp.expect(format('select public.pod_send_record(%L, 1, %L)', gen_random_uuid(), 'failed'), 'permission denied');
  perform pg_temp.as_role('authenticated', admin_id);
  perform pg_temp.expect(format('select public.pod_send_claim(%L, %L)', oa, admin_id), 'permission denied');
  perform pg_temp.expect(format('select public.pod_send_payload(%L)', gen_random_uuid()), 'permission denied');
  reset role;

  perform pg_temp.as_role('service_role');
  perform pg_temp.expect(format('select public.pod_send_payload(%L)', gen_random_uuid()), 'permission denied');
  perform pg_temp.expect(format('select public.pod_send_claim(%L, %L)', oa, gen_random_uuid()), 'pod_send_actor_invalid');
  perform pg_temp.expect(format('select public.pod_send_claim(%L, %L, true, null)', oa, admin_id), 'pod_send_reason_required');
  perform pg_temp.expect(format('select public.pod_send_claim(%L, %L, true, %L)', oa, admin_id, 'ab'), 'pod_send_reason_required');

  c := public.pod_send_claim(ob, admin_id, false, null);
  if c ->> 'status' <> 'claimed' then raise exception 'unexpected %', c; end if;
  perform pg_temp.as_role('service_role');
  update public.pod_orders set state = 'failed', lease_expires_at = null where id = (c ->> 'pod_order_id')::uuid;
  c2 := public.pod_send_claim(ob, admin_id, false, null);
  if c2 ->> 'status' <> 'blocked' or not (c2 -> 'blockers') ? 'already_sent' then
    raise exception 'a failed attempt stays live: already_sent, got %', c2;
  end if;

  perform pg_temp.expect(format('select public.pod_send_claim(%L, %L)', oc, admin_id), 'pod_recipient_invalid');

  update public.markets set state = 'paused' where country_code = 'PT';
  c2 := public.pod_send_claim(oa, admin_id, false, null);
  if c2 ->> 'status' <> 'blocked' or not (c2 -> 'blockers') ? 'market_paused' then
    raise exception 'paused market blocks the automatic send, got %', c2;
  end if;
  c := public.pod_send_claim(oa, admin_id, true, '  owner approved  ');
  if c ->> 'status' <> 'claimed' then raise exception 'manual send of a paid order in a paused market: %', c; end if;
  update public.markets set state = 'open' where country_code = 'PT';

  pod := (c ->> 'pod_order_id')::uuid;
  ver := (c ->> 'version')::int;
  if c ->> 'reference_id' <> (select number from public.orders where id = oa) then raise exception 'reference is the order number'; end if;
  if c ->> 'shipment_method' <> 'l45-standard' then raise exception 'cheapest common shipment method, got %', c ->> 'shipment_method'; end if;
  if c #>> '{ship_to,email}' <> 'ana-l45@example.com' or c #>> '{ship_to,country}' <> 'PT' then raise exception 'ship_to copy: %', c -> 'ship_to'; end if;
  if jsonb_array_length(c -> 'items') <> 1 or c #>> '{items,0,storage_key}' <> 'l45/a.png' or (c #>> '{items,0,quantity}')::int <> 2 then
    raise exception 'items payload: %', c -> 'items';
  end if;
  if not exists (select 1 from public.pod_orders where id = pod and state = 'submitting' and lease_expires_at > now()
                   and manual_send and manual_reason = 'owner approved' and sent_by = admin_id) then
    raise exception 'attempt must be submitting with a lease and the stored manual reason';
  end if;

  c2 := public.pod_send_claim(oa, admin_id, true, 'owner approved');
  if c2 ->> 'status' <> 'in_progress' then raise exception 'double click while the lease is live: %', c2; end if;
  if (select count(*) from public.pod_orders where order_id = oa) <> 1 then raise exception 'exactly one attempt'; end if;

  perform pg_temp.expect(format('select public.pod_send_record(%L, %s, %L)', pod, ver + 5, 'unknown'), 'version_conflict');
  perform pg_temp.expect(format('select public.pod_send_record(%L, %s, %L)', pod, ver, 'bogus'), 'pod_order_invalid');
  perform pg_temp.expect(format('select public.pod_send_record(%L, %s, %L, %L)', pod, ver, 'submitted', 'submitted'), 'pod_order_invalid');
  perform pg_temp.expect(format('select public.pod_send_record(%L, %s, %L, %L, %L)', pod, ver, 'submitted', 'delivered', 'ext-1'), 'pod_order_invalid');

  rec := public.pod_send_record(pod, ver, 'unknown');
  if rec ->> 'status' <> 'submitting' or (rec ->> 'version')::int <> ver + 1 then raise exception 'unknown stays submitting: %', rec; end if;
  if (select last_error from public.pod_orders where id = pod) <> 'pod_outcome_unknown' then raise exception 'last_error for unknown'; end if;
  ver := (rec ->> 'version')::int;

  update public.pod_orders set lease_expires_at = now() - interval '1 minute' where id = pod;
  c2 := public.pod_send_claim(oa, admin_id, false, null);
  if c2 ->> 'status' <> 'resume' or c2 ->> 'pod_order_id' <> pod::text or not (c2 ->> 'create_called')::boolean then
    raise exception 'expired lease resumes and says the provider may have been called: %', c2;
  end if;
  perform pg_temp.expect(format('select public.pod_send_record(%L, %s, %L, null, null, %L)', pod, (select version from public.pod_orders where id = pod), 'retry', 'pod_provider_auth'), 'pod_state_invalid');
  rec := public.pod_send_record(pod, (select version from public.pod_orders where id = pod), 'miss');
  if rec ->> 'status' <> 'submitting' or (select last_error from public.pod_orders where id = pod) <> 'pod_not_found:1' then
    raise exception 'a first miss never fails the attempt: %', rec;
  end if;
  update public.pod_orders set lease_expires_at = now() - interval '1 minute' where id = pod;
  c2 := public.pod_send_claim(oa, admin_id, false, null);
  if not exists (select 1 from public.pod_orders where id = pod and lease_expires_at > now()) then raise exception 'lease renewed on resume'; end if;
  ver := (select version from public.pod_orders where id = pod);

  rec := public.pod_send_record(pod, ver, 'submitted', 'submitted', ' ext-1 ');
  if rec ->> 'status' <> 'submitted' or (rec ->> 'replay')::boolean then raise exception 'submitted: %', rec; end if;
  if not exists (select 1 from public.pod_orders where id = pod and external_id = 'ext-1' and lease_expires_at is null and last_error is null) then
    raise exception 'external id stored, lease cleared';
  end if;
  rec := public.pod_send_record(pod, ver, 'submitted', 'submitted', 'ext-1');
  if not (rec ->> 'replay')::boolean then raise exception 'same external id replays as a no-op'; end if;
  perform pg_temp.expect(format('select public.pod_send_record(%L, %s, %L, %L, %L)', pod, ver, 'submitted', 'submitted', 'ext-2'), 'pod_state_invalid');
  perform pg_temp.expect(format('select public.pod_send_record(%L, %s, %L)', pod, ver, 'failed'), 'pod_state_invalid');
  c2 := public.pod_send_claim(oa, admin_id, false, null);
  if c2 ->> 'status' <> 'blocked' or not (c2 -> 'blockers') ? 'already_sent' then raise exception 'sent order is blocked: %', c2; end if;

  c := public.pod_send_claim(od, admin_id, false, null);
  pod := (c ->> 'pod_order_id')::uuid;
  ver := (c ->> 'version')::int;
  if exists (select 1 from public.pod_orders where id = pod and manual_send) then raise exception 'automatic send is never manual'; end if;
  rec := public.pod_send_record(pod, ver, 'calling');
  if (select last_error from public.pod_orders where id = pod) <> 'pod_create_called' then raise exception 'write-ahead marker'; end if;
  rec := public.pod_send_record(pod, (rec ->> 'version')::int, 'retry', null, null, 'pod_provider_auth');
  if (select last_error from public.pod_orders where id = pod) <> 'pod_retry:pod_provider_auth'
     or (select lease_expires_at from public.pod_orders where id = pod) > now() then
    raise exception 'retry releases the lease and keeps a code only';
  end if;
  c2 := public.pod_send_claim(od, admin_id, false, null);
  if c2 ->> 'status' <> 'resume' or (c2 ->> 'create_called')::boolean then raise exception 'after a retry the provider was never called: %', c2; end if;
  if jsonb_array_length(public.pod_send_stuck_list(10)) <> 0 then raise exception 'a retry attempt is not stuck'; end if;
  ver := (select version from public.pod_orders where id = pod);
  rec := public.pod_send_record(pod, ver, 'failed', null, null, 'Bad body: customer@example.com');
  if (select last_error from public.pod_orders where id = pod) <> 'pod_send_failed' then raise exception 'unsafe error text is replaced'; end if;
  rec := public.pod_send_record(pod, ver, 'submitted', 'submitted', 'ext-late');
  if not coalesce((rec ->> 'late')::boolean, false) or (select external_id from public.pod_orders where id = pod) is not null then
    raise exception 'a late create on a failed attempt changes nothing and says late: %', rec;
  end if;
  perform pg_temp.expect(format('insert into public.pod_orders (order_id, provider, reference_id, ship_to, currency, sent_by, manual_send) values (%L, %L, %L, %L, %L, %L, true)',
    gen_random_uuid(), 'gelato', 'L45-X', '{}', 'EUR', admin_id), '%');

  perform pg_temp.expect(format('update public.pod_orders set manual_reason = %L where id = %L', 'x y z', pod), 'permission denied');
  reset role;
end $$;

rollback;
