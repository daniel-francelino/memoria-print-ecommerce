-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L50.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY, superuser)
-- Needs the migrations up to 20270120000100, the seeded PT market, the seeded provider 'gelato', one product variant without a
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
  values (o, 1, p_variant, 'L50', 'Print', 'd', 'authorial', 'made_to_order', 1000, 2, now());
  insert into public.receivables (order_id, base_cents) values (o, 2000);
  insert into public.payments (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id)
  select r.id, 'receipt', 'card', 2000, 2000, current_date, gen_random_uuid() from public.receivables r where r.order_id = o;
  return o;
end $$;

create function pg_temp.failed_attempt(p_order uuid, p_actor uuid, p_age interval default interval '1 hour') returns uuid
language plpgsql as $$
declare
  c jsonb := public.pod_send_claim(p_order, p_actor, false, null);
  v_id uuid := (c ->> 'pod_order_id')::uuid;
begin
  if c ->> 'status' <> 'claimed' then raise exception 'fixture claim: %', c; end if;
  update public.pod_orders set state = 'failed', lease_expires_at = null, last_error = 'pod_not_found_at_provider' where id = v_id;
  alter table public.pod_orders disable trigger pod_orders_guard_trg;
  update public.pod_orders set updated_at = now() - p_age where id = v_id;
  alter table public.pod_orders enable trigger pod_orders_guard_trg;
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
                       and not exists (select 1 from public.role_actions ra where ra.role_id = r.id and ra.action_key = 'pod.send')
                     limit 1);
  link uuid; att uuid; cust uuid;
  oa uuid; ob uuid; oc uuid; od uuid; oe uuid; att_order uuid;
  pa uuid; pb uuid; pc uuid; pd uuid; pe uuid; ver int;
  c jsonb; c2 jsonb;
  num text;
begin
  if var is null or admin_id is null then
    raise exception 'needs one variant without a pod link and an approved admin';
  end if;

  insert into public.customers (name, email) values ('Ana L50', 'ana-l50@example.com') returning id into cust;
  oa := pg_temp.site_order(var, cust);
  ob := pg_temp.site_order(var, cust);
  oc := pg_temp.site_order(var, cust);
  od := pg_temp.site_order(var, cust);

  insert into public.pod_variant_links (variant_id, provider, product_uid, status, verified_by, verified_at)
  values (var, 'gelato', 'l50-uid', 'verified', admin_id, now()) returning id into link;
  insert into public.pod_variant_destinations (link_id, country_code, status, evidence, verified_by, verified_at)
  values (link, 'PT', 'verified', 'l50 evidence', admin_id, now());
  foreach att_order in array array[oa, ob, oc, od] loop
    insert into public.order_attachments (order_id, title, storage_key, checksum, mime, size_bytes)
    values (att_order, 'Art', 'l50/att-' || gen_random_uuid()::text, 'l50a', 'image/png', 100) returning id into att;
    insert into public.print_files
      (link_id, variant_id, order_attachment_id, storage_key, source_checksum, spec, spec_hash, mime, size_bytes, width_px, height_px, status)
    values (link, var, att, 'l50/a.png', repeat('a', 64), '{}', repeat('b', 64), 'image/png', 100, 3000, 2000, 'ready');
  end loop;
  update public.markets set state = 'open' where country_code = 'PT';
  update public.pod_providers set active = true where code = 'gelato';
  insert into public.pod_cost_quotes
    (link_id, variant_id, provider, product_uid, country_code, currency, product_cents, shipping_cents, shipment_method, environment, source)
  values (link, var, 'gelato', 'l50-uid', 'PT', 'EUR', 1000, 500, 'l50-standard',
          (select environment from public.pod_providers where code = 'gelato'), 'manual');

  pa := pg_temp.failed_attempt(oa, admin_id);
  pb := pg_temp.failed_attempt(ob, admin_id);
  pc := pg_temp.failed_attempt(oc, admin_id);
  pd := pg_temp.failed_attempt(od, admin_id);
  oe := pg_temp.site_order(var, cust);
  insert into public.order_attachments (order_id, title, storage_key, checksum, mime, size_bytes)
  values (oe, 'Art', 'l50/att-' || gen_random_uuid()::text, 'l50a', 'image/png', 100) returning id into att;
  insert into public.print_files
    (link_id, variant_id, order_attachment_id, storage_key, source_checksum, spec, spec_hash, mime, size_bytes, width_px, height_px, status)
  values (link, var, att, 'l50/a.png', repeat('a', 64), '{}', repeat('b', 64), 'image/png', 100, 3000, 2000, 'ready');
  pe := pg_temp.failed_attempt(oe, admin_id, interval '1 minute');

  perform pg_temp.as_role('anon');
  perform pg_temp.expect(format('select public.pod_resend_prepare(%L, 1, %L, %L, true, %L, %L, now())', gen_random_uuid(), admin_id, 'motivo', 'X', 'none'), 'permission denied');
  perform pg_temp.as_role('authenticated', admin_id);
  perform pg_temp.expect(format('select public.pod_resend_prepare(%L, 1, %L, %L, true, %L, %L, now())', gen_random_uuid(), admin_id, 'motivo', 'X', 'none'), 'permission denied');
  reset role;

  perform pg_temp.as_role('service_role');
  select number into num from public.orders where id = oa;
  ver := (select version from public.pod_orders where id = pa);

  if plain_id is not null then
    perform pg_temp.expect(format('select public.pod_resend_prepare(%L, %s, %L, %L, true, %L, %L, now())', pa, ver, plain_id, 'motivo', num, 'none'), 'pod_send_actor_invalid');
  end if;
  perform pg_temp.expect(format('select public.pod_resend_prepare(%L, %s, %L, %L, true, %L, %L, now())', pa, ver, gen_random_uuid(), 'motivo', num, 'none'), 'pod_send_actor_invalid');
  perform pg_temp.expect(format('select public.pod_resend_prepare(%L, %s, %L, %L, false, %L, %L, now())', pa, ver, admin_id, 'motivo', num, 'none'), 'pod_resend_unconfirmed');
  perform pg_temp.expect(format('select public.pod_resend_prepare(%L, %s, %L, %L, null, %L, %L, now())', pa, ver, admin_id, 'motivo', num, 'none'), 'pod_resend_unconfirmed');
  perform pg_temp.expect(format('select public.pod_resend_prepare(%L, %s, %L, %L, true, %L, %L, now())', pa, ver, admin_id, 'ab', num, 'none'), 'pod_send_reason_required');
  perform pg_temp.expect(format('select public.pod_resend_prepare(%L, %s, %L, %L, true, %L, %L, now())', gen_random_uuid(), ver, admin_id, 'motivo', num, 'none'), 'pod_order_invalid');
  perform pg_temp.expect(format('select public.pod_resend_prepare(%L, %s, %L, %L, true, %L, %L, now())', pa, ver + 5, admin_id, 'motivo', num, 'none'), 'version_conflict');
  perform pg_temp.expect(format('select public.pod_resend_prepare(%L, %s, %L, %L, true, %L, %L, now())', pa, ver, admin_id, 'motivo', num, 'found'), 'pod_resend_found');
  perform pg_temp.expect(format('select public.pod_resend_prepare(%L, %s, %L, %L, true, %L, %L, now())', pa, ver, admin_id, 'motivo', num, 'unknown'), 'pod_resend_search_required');
  perform pg_temp.expect(format('select public.pod_resend_prepare(%L, %s, %L, %L, true, %L, %L, now())', pa, ver, admin_id, 'motivo', 'OTHER-1', 'none'), 'pod_resend_search_required');
  perform pg_temp.expect(format('select public.pod_resend_prepare(%L, %s, %L, %L, true, null, null, now())', pa, ver, admin_id, 'motivo'), 'pod_resend_search_required');
  if (select state from public.pod_orders where id = pa) <> 'failed' or (select count(*) from public.pod_orders where order_id = oa) <> 1 then
    raise exception 'refused resends change nothing';
  end if;

  update public.pod_orders set state = 'canceled' where id = pb;
  perform pg_temp.expect(format('select public.pod_resend_prepare(%L, %s, %L, %L, true, %L, %L, now())', pb, (select version from public.pod_orders where id = pb), admin_id, 'motivo', (select number from public.orders where id = ob), 'none'), 'pod_resend_not_allowed');
  c2 := public.pod_send_claim(ob, admin_id, true, 'motivo');
  if c2 ->> 'status' <> 'blocked' or not (c2 -> 'blockers') ? 'already_sent' then
    raise exception 'a direct claim without the resend flag stays blocked: %', c2;
  end if;
  perform pg_temp.expect(format('update public.pod_orders set state = %L where id = %L', 'superseded', pc), 'pod_state_invalid');
  perform pg_temp.expect(format('insert into public.pod_orders (order_id, provider, attempt_no, reference_id, ship_to, currency, sent_by, confirmed_previous_failed_by, confirmed_previous_failed_at, resend_searched_reference, resend_searched_at) values (%L, %L, 2, %L, %L, %L, %L, %L, now(), %L, now())',
    oa, 'gelato', (select number from public.orders where id = oa) || '-R2', '{}', 'EUR', admin_id, admin_id, 'x'), 'pod_order_invalid');

  c2 := public.pod_resend_prepare(pe, (select version from public.pod_orders where id = pe), admin_id, 'motivo', true,
                                  (select number from public.orders where id = oe), 'none', now());
  if c2 ->> 'status' <> 'blocked' or not (c2 -> 'blockers') ? 'resend_too_soon' then raise exception 'min age 15 minutes: %', c2; end if;
  perform pg_temp.expect(format('select public.pod_resend_prepare(%L, %s, %L, %L, true, %L, %L, now() - interval %L)', pa, ver, admin_id, 'motivo', num, 'none', '10 minutes'), 'pod_resend_search_required');
  perform pg_temp.expect(format('select public.pod_resend_prepare(%L, %s, %L, %L, true, %L, %L, null)', pa, ver, admin_id, 'motivo', num, 'none'), 'pod_resend_search_required');

  update public.pod_orders set external_id = 'known-1' where id = pc;
  perform pg_temp.expect(format('select public.pod_resend_prepare(%L, %s, %L, %L, true, %L, %L, now())', pc, (select version from public.pod_orders where id = pc), admin_id, 'motivo', (select number from public.orders where id = oc), 'none'), 'pod_resend_not_allowed');

  update public.markets set state = 'closed' where country_code = 'PT';
  c2 := public.pod_resend_prepare(pa, ver, admin_id, 'motivo', true, num, 'none', now());
  if c2 ->> 'status' <> 'blocked' or not (c2 -> 'blockers') ? 'market_closed' or (c2 -> 'blockers') ? 'already_sent' then
    raise exception 'the send gate still applies, without already_sent: %', c2;
  end if;
  if (select state from public.pod_orders where id = pa) <> 'failed' then raise exception 'a blocked resend does not supersede'; end if;
  update public.markets set state = 'open' where country_code = 'PT';

  insert into public.payment_refunds (receivable_id, original_payment_id, provider, amount_cents, currency, reason, idempotency_key)
  select r.id, p.id, 'stripe', 100, 'EUR', 'l50', 'l50-refund'
    from public.receivables r join public.payments p on p.receivable_id = r.id where r.order_id = od limit 1;
  c2 := public.pod_resend_prepare(pd, (select version from public.pod_orders where id = pd), admin_id, 'motivo', true,
                                  (select number from public.orders where id = od), 'none', now());
  if c2 ->> 'status' <> 'blocked' or not (c2 -> 'blockers') ? 'refund_exists' then raise exception 'a refund blocks the resend: %', c2; end if;
  if (select state from public.pod_orders where id = pd) <> 'failed' then raise exception 'refund block does not supersede'; end if;

  delete from public.pod_cost_quotes where link_id = link;
  perform pg_temp.expect(format('select public.pod_resend_prepare(%L, %s, %L, %L, true, %L, %L, now())', pa, ver, admin_id, 'motivo', num, 'none'), 'pod_shipment_method_missing');
  if (select state from public.pod_orders where id = pa) <> 'failed' or (select count(*) from public.pod_orders where order_id = oa) <> 1 then
    raise exception 'a claim that fails rolls the supersede back';
  end if;
  insert into public.pod_cost_quotes
    (link_id, variant_id, provider, product_uid, country_code, currency, product_cents, shipping_cents, shipment_method, environment, source)
  values (link, var, 'gelato', 'l50-uid', 'PT', 'EUR', 1000, 500, 'l50-standard',
          (select environment from public.pod_providers where code = 'gelato'), 'manual');

  c := public.pod_resend_prepare(pa, ver, admin_id, '  provider never got it  ', true, num, 'none', now());
  if c ->> 'status' <> 'claimed' or c ->> 'reference_id' <> num || '-R2' then raise exception 'resend claims attempt 2: %', c; end if;
  if (select state from public.pod_orders where id = pa) <> 'superseded' then raise exception 'old attempt superseded'; end if;
  if not exists (select 1 from public.pod_orders
                  where id = (c ->> 'pod_order_id')::uuid and attempt_no = 2 and state = 'submitting' and lease_expires_at > now()
                    and confirmed_previous_failed_by = admin_id and confirmed_previous_failed_at is not null
                    and resend_searched_reference = num and resend_searched_at is not null
                    and manual_send and manual_reason = 'provider never got it') then
    raise exception 'attempt 2 carries the confirmation, the search proof and the reason';
  end if;
  if (select count(*) from public.pod_orders where order_id = oa and state not in ('superseded', 'canceled')) <> 1 then
    raise exception 'exactly one live attempt';
  end if;
  if not exists (select 1 from public.order_status_log where order_id = oa and action = 'pod_resend' and actor_id = admin_id
                    and reason like '%provider never got it%') then
    raise exception 'resend audited';
  end if;

  c2 := public.pod_resend_prepare(pa, ver, admin_id, 'provider never got it', true, num, 'none', now());
  if c2 ->> 'status' <> 'in_progress' or c2 ->> 'pod_order_id' <> c ->> 'pod_order_id' then raise exception 'double click: %', c2; end if;
  if (select count(*) from public.pod_orders where order_id = oa) <> 2 then raise exception 'double click creates nothing'; end if;
  c2 := public.pod_send_claim(oa, admin_id, false, null);
  if c2 ->> 'status' <> 'in_progress' then raise exception 'claim sees the live attempt 2: %', c2; end if;

  perform pg_temp.expect(format('update public.pod_orders set state = %L where id = %L', 'failed', pa), 'pod_order_immutable');

  update public.pod_orders set state = 'failed', lease_expires_at = null, last_error = 'pod_not_found_at_provider'
   where id = (c ->> 'pod_order_id')::uuid;
  c2 := public.pod_resend_prepare((c ->> 'pod_order_id')::uuid, (select version from public.pod_orders where id = (c ->> 'pod_order_id')::uuid),
                                  admin_id, 'third try ok', true, num || '-R2', 'none', now());
  if c2 ->> 'reference_id' <> num || '-R3' then raise exception 'attempt 3 reference: %', c2; end if;
end $$;

rollback;
