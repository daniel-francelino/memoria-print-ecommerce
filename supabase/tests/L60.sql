-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L60.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY, superuser)
-- Needs the migrations up to 20270127000100, one product variant and an approved system admin profile. NOT executed yet.
-- Covers: link needs an accepted current quote, amount = accepted total, re-quote/mismatch refused, one open session;
-- attach order to request (idempotent, one order per request, request_linked guard); art gate (no versions, reference file, stale version);
-- late payment on a superseded session. The pod_order_items guard INSERT itself is not exercised (same helper as the blockers).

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

create function pg_temp.custom_order(p_var uuid, p_customer uuid, p_offer text, p_cents int, p_status text default 'confirmed') returns uuid
language plpgsql as $$
declare
  o uuid;
begin
  insert into public.orders (channel, status, delivery_method, delivery_address, customer_id)
  values ('direct', p_status, 'shipping',
          '{"recipient":"Ana","name":"Ana","line1":"Rua 1","city":"Lisboa","postalCode":"1000-001","country":"PT"}', p_customer)
  returning id into o;
  insert into public.order_items
    (order_id, line_no, variant_id, sku, product_name, description, offer, supply, unit_price_cents, quantity)
  values (o, 1, p_var, 'L60', 'Print', 'd', p_offer, 'made_to_order', p_cents, 1);
  insert into public.receivables (order_id, base_cents) values (o, p_cents);
  return o;
end $$;

create function pg_temp.quote(p_order uuid, p_version int, p_status text, p_total bigint) returns uuid
language plpgsql as $$
declare
  q uuid;
begin
  insert into public.order_quotes (order_id, version, snapshot, valid_until, status)
  values (p_order, p_version, jsonb_build_object('totalCents', p_total), now() + interval '7 days', p_status)
  returning id into q;
  return q;
end $$;

create function pg_temp.prepare(p_order uuid, p_idem text) returns jsonb
language plpgsql as $$
declare
  r jsonb;
begin
  perform pg_temp.as_role('service_role');
  r := public.custom_order_link_prepare(p_order, p_idem, null);
  reset role;
  return r;
end $$;

create function pg_temp.blockers(p_order uuid) returns text[]
language plpgsql as $$
declare
  r text[];
begin
  perform pg_temp.as_role('service_role');
  r := public.pod_send_gate(p_order, false, null);
  reset role;
  return r;
end $$;

do $$
declare
  var uuid := (select v.id from public.product_variants v limit 1);
  admin_id uuid := (select p.id from public.profiles p join public.roles r on r.id = p.role_id
                     where r.key = 'admin' and r.is_system and p.status = 'approved' limit 1);
  cust uuid; cust2 uuid; o_cancelled uuid; o_closed uuid; a_ref uuid; link uuid; pf1 uuid; pf2 uuid; pf3 uuid;
  o_ok uuid; o_stale uuid; o_requote uuid; o_plain uuid; o_paid uuid; o_other uuid;
  item uuid; a1 uuid; a2 uuid; v1 uuid; v2 uuid;
  req uuid; req2 uuid;
  r jsonb; r2 jsonb;
begin
  if var is null or admin_id is null then
    raise exception 'needs one variant and an approved admin';
  end if;

  insert into public.customers (name, email) values ('Ana L60', 'ana-l60@example.com') returning id into cust;
  insert into public.customers (name, email) values ('Beto L60', 'beto-l60@example.com') returning id into cust2;

  o_ok := pg_temp.custom_order(var, cust, 'custom', 12000);
  perform pg_temp.quote(o_ok, 1, 'accepted', 12000);
  r := pg_temp.prepare(o_ok, 'l60-a');
  if (r ->> 'amount_cents')::bigint <> 12000 or r ->> 'state' <> 'created' or (r ->> 'created')::boolean is not true then
    raise exception 'link amount is the accepted total: %', r;
  end if;
  if r ->> 'currency' <> (select currency::text from public.orders where id = o_ok) then
    raise exception 'link currency is the order currency';
  end if;
  r2 := pg_temp.prepare(o_ok, 'l60-a');
  if (r2 ->> 'created')::boolean is not false or r2 ->> 'session_id' <> r ->> 'session_id' then
    raise exception 'same idempotency key returns the same session';
  end if;
  r2 := pg_temp.prepare(o_ok, 'l60-b');
  if r2 ->> 'session_id' = r ->> 'session_id'
     or (select state from public.payment_sessions where id = (r ->> 'session_id')::uuid) <> 'expired'
     or (select count(*) from public.payment_sessions
          where receivable_id = (select id from public.receivables where order_id = o_ok)
            and state in ('created', 'open')) <> 1 then
    raise exception 'a new link supersedes the previous open one';
  end if;

  perform pg_temp.as_role('service_role');
  perform public.payments_record_gateway('stripe', 'pi_l60_late', (r ->> 'session_id')::uuid, 12000,
    (select currency::text from public.orders where id = o_ok), 'card', null, null);
  reset role;
  if not exists (select 1 from public.payment_exceptions e
                  where e.session_id = (r ->> 'session_id')::uuid and e.kind = 'late_payment') then
    raise exception 'a payment on a superseded (expired) session opens a late_payment exception';
  end if;

  o_stale := pg_temp.custom_order(var, cust, 'custom', 12000);
  perform pg_temp.quote(o_stale, 1, 'sent', 12000);
  perform pg_temp.expect(format('select pg_temp.prepare(%L, %L)', o_stale, 'l60-s'), 'quote_not_accepted');

  o_requote := pg_temp.custom_order(var, cust, 'custom', 12000);
  perform pg_temp.quote(o_requote, 1, 'superseded', 12000);
  perform pg_temp.quote(o_requote, 2, 'sent', 12000);
  perform pg_temp.expect(format('select pg_temp.prepare(%L, %L)', o_requote, 'l60-r'), 'quote_not_accepted');

  o_other := pg_temp.custom_order(var, cust, 'custom', 12000);
  perform pg_temp.quote(o_other, 1, 'accepted', 11000);
  perform pg_temp.expect(format('select pg_temp.prepare(%L, %L)', o_other, 'l60-m'), 'quote_total_mismatch');

  o_plain := pg_temp.custom_order(var, cust, 'authorial', 12000);
  perform pg_temp.quote(o_plain, 1, 'accepted', 12000);
  perform pg_temp.expect(format('select pg_temp.prepare(%L, %L)', o_plain, 'l60-p'), 'custom_order_required');

  o_paid := pg_temp.custom_order(var, cust, 'custom', 12000);
  perform pg_temp.quote(o_paid, 1, 'accepted', 12000);
  insert into public.payments (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id)
  select rc.id, 'receipt', 'card', 12000, 12000, current_date, gen_random_uuid()
    from public.receivables rc where rc.order_id = o_paid;
  perform pg_temp.expect(format('select pg_temp.prepare(%L, %L)', o_paid, 'l60-d'), 'payment_not_due');

  o_closed := pg_temp.custom_order(var, cust, 'custom', 12000, 'completed');
  perform pg_temp.quote(o_closed, 1, 'accepted', 12000);
  perform pg_temp.expect(format('select pg_temp.prepare(%L, %L)', o_closed, 'l60-c'), 'order_not_open');

  perform pg_temp.as_role('anon');
  perform pg_temp.expect(format('select public.custom_order_link_prepare(%L, %L, null)', o_ok, 'l60-y'), 'permission denied');
  reset role;
  perform pg_temp.as_role('authenticated', admin_id);
  perform pg_temp.expect(format('select public.custom_order_link_prepare(%L, %L, null)', o_ok, 'l60-x'), 'permission denied');
  reset role;
  perform pg_temp.as_role('anon');
  perform pg_temp.expect(format('select public.custom_request_attach_order(%L, %L, 1)', gen_random_uuid(), o_ok), 'permission denied');
  reset role;
  perform pg_temp.as_role('service_role');
  perform pg_temp.expect(format('select public.pod_art_approved(%L)', gen_random_uuid()), 'permission denied');
  perform pg_temp.expect(format('select public.pod_art_file_ok(%L, %L)', gen_random_uuid(), gen_random_uuid()), 'permission denied');
  reset role;

  insert into public.site_custom_requests (name, email, message, customer_id)
  values ('Ana', 'ana-l60@example.com', 'quero um print personalizado', cust) returning id into req;
  insert into public.site_custom_requests (name, email, message, customer_id)
  values ('Ana', 'ana-l60b@example.com', 'outro pedido personalizado', cust) returning id into req2;
  perform pg_temp.as_role('authenticated', admin_id);
  perform pg_temp.expect(format('select public.custom_request_attach_order(%L, %L, null)', req2, o_plain), 'version_conflict');
  perform public.custom_request_attach_order(req, o_other, 1);
  perform public.custom_request_attach_order(req, o_other, 1);
  perform pg_temp.expect(format('select public.site_update_custom_request(%L, %L, null, 2)', req, 'new'), 'request_linked');
  perform pg_temp.expect(format('select public.site_update_custom_request(%L, %L, null, 2)', req, 'discarded'), 'request_linked');
  perform pg_temp.expect(format('select public.custom_request_attach_order(%L, %L, 1)', req, o_plain), 'request_already_converted');
  perform pg_temp.expect(format('select public.custom_request_attach_order(%L, %L, 1)', req2, o_other), 'order_already_linked');
  perform pg_temp.expect(format('select public.custom_request_attach_order(%L, %L, 99)', req2, o_plain), 'version_conflict');
  reset role;
  o_cancelled := pg_temp.custom_order(var, cust, 'custom', 12000, 'cancelled');
  perform pg_temp.as_role('authenticated', admin_id);
  perform pg_temp.expect(format('select public.custom_request_attach_order(%L, %L, 1)', req2, o_cancelled), 'order_cancelled');
  reset role;
  if (select status from public.site_custom_requests where id = req) <> 'converted'
     or (select order_id from public.site_custom_requests where id = req) <> o_other then
    raise exception 'request converted and linked';
  end if;
  update public.orders set customer_id = cust2 where id = o_plain;
  perform pg_temp.as_role('authenticated', admin_id);
  perform pg_temp.expect(format('select public.custom_request_attach_order(%L, %L, 1)', req2, o_plain), 'request_order_mismatch');
  reset role;

  select id into item from public.order_items where order_id = o_ok;
  insert into public.order_attachments (order_id, item_id, purpose, title, storage_key, checksum, mime, size_bytes)
  values (o_ok, item, 'art', 'Arte v1', 'l60/a1.png', 'l60a1', 'image/png', 100) returning id into a1;
  insert into public.order_attachments (order_id, item_id, purpose, title, storage_key, checksum, mime, size_bytes)
  values (o_ok, item, 'art', 'Arte v2', 'l60/a2.png', 'l60a2', 'image/png', 100) returning id into a2;
  update public.order_items set approved_at = now() where id = item;
  if 'art_not_approved' <> all (pg_temp.blockers(o_ok)) then
    raise exception 'a custom line without art versions is not approved even with approved_at';
  end if;
  insert into public.order_attachments (order_id, item_id, purpose, title, storage_key, checksum, mime, size_bytes)
  values (o_ok, item, 'reference', 'Ref', 'l60/r.png', 'l60r', 'image/png', 100) returning id into a_ref;
  if public.pod_art_file_ok(item, a_ref) then
    raise exception 'a reference attachment is never the print file of an art line';
  end if;
  insert into public.order_art_versions (order_id, item_id, number, attachment_id, state)
  values (o_ok, item, 1, a1, 'approved') returning id into v1;
  if not public.pod_art_approved(item) or not public.pod_art_file_ok(item, a1) or public.pod_art_file_ok(item, a2) then
    raise exception 'approved latest version: only its file is accepted';
  end if;
  update public.order_art_versions set state = 'superseded' where id = v1;
  insert into public.order_art_versions (order_id, item_id, number, attachment_id, state)
  values (o_ok, item, 2, a2, 'awaiting') returning id into v2;
  if public.pod_art_approved(item) or 'art_not_approved' <> all (pg_temp.blockers(o_ok)) then
    raise exception 'a new art version not yet approved blocks the gate even with approved_at set';
  end if;
  update public.order_art_versions set state = 'approved' where id = v2;
  if not public.pod_art_approved(item) or public.pod_art_file_ok(item, a1) or not public.pod_art_file_ok(item, a2) then
    raise exception 'the new approved version replaces the old file';
  end if;
  update public.markets set state = 'open' where country_code = 'PT';
  select l.id into link from public.pod_variant_links l where l.variant_id = var limit 1;
  if link is not null then
    insert into public.print_files
      (link_id, variant_id, order_attachment_id, storage_key, source_checksum, spec, spec_hash, mime, size_bytes, width_px, height_px, status)
    values (link, var, a_ref, 'l60/r.png', repeat('a', 64), '{}', repeat('c', 64), 'image/png', 100, 3000, 2000, 'ready')
    returning id into pf1;
    insert into public.print_files
      (link_id, variant_id, order_attachment_id, storage_key, source_checksum, spec, spec_hash, mime, size_bytes, width_px, height_px, status)
    values (link, var, a1, 'l60/a1.png', repeat('a', 64), '{}', repeat('d', 64), 'image/png', 100, 3000, 2000, 'ready')
    returning id into pf2;
    if not ('print_file_invalid' = any (pg_temp.blockers(o_ok))) and 'no_variant_link' <> all (pg_temp.blockers(o_ok)) then
      raise exception 'only reference/stale print files: print_file_invalid';
    end if;
    insert into public.print_files
      (link_id, variant_id, order_attachment_id, storage_key, source_checksum, spec, spec_hash, mime, size_bytes, width_px, height_px, status)
    values (link, var, a2, 'l60/a2.png', repeat('a', 64), '{}', repeat('e', 64), 'image/png', 100, 3000, 2000, 'ready')
    returning id into pf3;
    if 'print_file_invalid' = any (pg_temp.blockers(o_ok)) then
      raise exception 'the approved latest version file is accepted';
    end if;
  end if;
  update public.order_items set approved_at = null where id = item;
  if public.pod_art_approved(item) or 'art_not_approved' <> all (pg_temp.blockers(o_ok)) then
    raise exception 'no approved_at blocks the gate';
  end if;
end $$;

rollback;
