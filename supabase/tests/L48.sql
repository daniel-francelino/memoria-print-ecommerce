-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L48.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY, superuser)
-- Needs the migrations up to 20270118000100, the seeded PT market, the seeded provider 'gelato', one product variant without a
-- pod link, and an approved system admin profile. NOT executed yet. Two-session concurrency (open vs open, note vs resolve) is NOT
-- covered here: run it with two psql sessions.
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
  values (o, 1, p_variant, 'L48', 'Print', 'd', 'authorial', 'external', 1000, p_qty, now());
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
  oa uuid; ob uuid; num_a text; num_b text;
  c jsonb; rec jsonb; r1 jsonb; r2 jsonb;
  pod uuid; ver int; exc uuid; exc_ver int; pod_state_before text; pod_ver_before int;
begin
  if var is null or admin_id is null then
    raise exception 'needs one variant without a pod link and an approved admin';
  end if;

  insert into public.customers (name, email) values ('Ana L48', 'ana-l48@example.com') returning id into cust;
  oa := pg_temp.external_order(var, cust, 1);
  ob := pg_temp.external_order(var, cust, 1);
  select number into num_a from public.orders where id = oa;
  select number into num_b from public.orders where id = ob;

  insert into public.pod_variant_links (variant_id, provider, product_uid, status, verified_by, verified_at)
  values (var, 'gelato', 'l48-uid', 'verified', admin_id, now()) returning id into link;
  insert into public.pod_variant_destinations (link_id, country_code, status, evidence, verified_by, verified_at)
  values (link, 'PT', 'verified', 'l48 evidence', admin_id, now());
  insert into public.order_attachments (order_id, title, storage_key, checksum, mime, size_bytes)
  values (oa, 'Art', 'l48/a.png', 'l48a', 'image/png', 100) returning id into att;
  insert into public.print_files
    (link_id, variant_id, order_attachment_id, storage_key, source_checksum, spec, spec_hash, mime, size_bytes, width_px, height_px, status)
  values (link, var, att, 'l48/a.png', repeat('a', 64), '{}', repeat('b', 64), 'image/png', 100, 3000, 2000, 'ready');
  update public.markets set state = 'open' where country_code = 'PT';
  update public.pod_providers set active = true where code = 'gelato';
  insert into public.pod_cost_quotes
    (link_id, variant_id, provider, product_uid, country_code, currency, product_cents, shipping_cents, shipment_method, environment, source)
  values (link, var, 'gelato', 'l48-uid', 'PT', 'EUR', 1000, 500, 'l48-standard',
          (select environment from public.pod_providers where code = 'gelato'), 'manual');

  perform pg_temp.as_role('anon');
  perform pg_temp.expect(format('select public.pod_exception_open(%L, %L, %L, %L)', num_a, 'delivery_failed', admin_id, 'texto'), 'permission denied');
  perform pg_temp.as_role('authenticated', admin_id);
  perform pg_temp.expect(format('select public.pod_exception_open(%L, %L, %L, %L)', num_a, 'delivery_failed', admin_id, 'texto'), 'permission denied');
  perform pg_temp.expect(format('select public.pod_exception_note(%L, 1, %L, %L)', gen_random_uuid(), admin_id, 'texto'), 'permission denied');
  perform pg_temp.expect(format('select public.pod_exception_resolve(%L, 1, %L, %L)', gen_random_uuid(), admin_id, 'texto'), 'permission denied');
  perform pg_temp.expect(format('select public.pod_exception_actor_check(%L)', admin_id), 'permission denied');
  reset role;

  perform pg_temp.as_role('service_role');
  perform pg_temp.expect(format('select public.pod_exception_actor_check(%L)', admin_id), 'permission denied');
  perform pg_temp.expect(format('select public.pod_exception_open(%L, %L, %L, %L)', num_a, 'delivery_failed', gen_random_uuid(), 'texto'), 'pod_exception_actor_invalid');
  perform pg_temp.expect(format('select public.pod_exception_open(%L, %L, null, %L)', num_a, 'delivery_failed', 'texto'), 'pod_exception_actor_invalid');
  perform pg_temp.expect(format('select public.pod_exception_open(%L, %L, %L, %L)', 'NOPE-0', 'delivery_failed', admin_id, 'texto'), 'order_not_found');
  perform pg_temp.expect(format('select public.pod_exception_open(%L, %L, %L, %L)', num_a, 'provider_failed', admin_id, 'texto'), 'pod_exception_invalid');
  perform pg_temp.expect(format('select public.pod_exception_open(%L, %L, %L, %L)', num_a, 'bogus', admin_id, 'texto'), 'pod_exception_invalid');
  perform pg_temp.expect(format('select public.pod_exception_open(%L, %L, %L, %L)', num_a, 'delivery_failed', admin_id, 'ab'), 'pod_exception_invalid');
  perform pg_temp.expect(format('select public.pod_exception_open(%L, %L, %L, %L)', num_a, 'delivery_failed', admin_id, repeat('x', 301)), 'pod_exception_invalid');
  perform pg_temp.expect(format('select public.pod_exception_open(%L, %L, %L, %L, %L)', num_a, 'customs_held', admin_id, 'texto', 'http://track.example/x'), 'pod_exception_invalid');
  perform pg_temp.expect(format('select public.pod_exception_open(%L, %L, %L, %L, %L)', num_a, 'customs_held', admin_id, 'texto', 'javascript:alert(1)'), 'pod_exception_invalid');
  perform pg_temp.expect(format('select public.pod_exception_open(%L, %L, %L, %L)', num_b, 'delivery_failed', admin_id, 'texto'), 'pod_order_invalid');
  perform pg_temp.expect(format('select public.pod_exception_open(%L, %L, %L, %L)', num_a, 'delivery_failed', admin_id, 'texto'), 'pod_order_invalid');

  c := public.pod_send_claim(oa, admin_id, false, null);
  if c ->> 'status' <> 'claimed' then raise exception 'unexpected %', c; end if;
  pod := (c ->> 'pod_order_id')::uuid;
  ver := (c ->> 'version')::int;
  rec := public.pod_send_record(pod, ver, 'submitted', 'accepted', 'ext-48');
  perform pg_temp.expect(format('select public.pod_exception_open(%L, %L, %L, %L)', num_a, 'delivery_failed', admin_id, 'texto'), 'pod_order_invalid');
  ver := (rec ->> 'version')::int;
  perform public.pod_shipment_record(pod, ver, admin_id, 'manual', 'DHL', 'T48');
  select state, version into pod_state_before, pod_ver_before from public.pod_orders where id = pod;

  r1 := public.pod_exception_open(num_a, 'customs_held', admin_id, '  Alfândega pediu fatura  ', 'https://track.example/T48');
  if (r1 ->> 'replay')::boolean or r1 ->> 'state' <> 'open' or (r1 ->> 'version')::int <> 2 then raise exception 'unexpected %', r1; end if;
  exc := (r1 ->> 'exception_id')::uuid;
  exc_ver := 2;
  if (select note from public.pod_exceptions where id = exc) <> 'Alfândega pediu fatura' then raise exception 'reason becomes the note'; end if;
  if (select carrier from public.pod_exceptions where id = exc) <> 'DHL' then raise exception 'carrier copied from the shipment'; end if;
  if (select pod_order_id from public.pod_exceptions where id = exc) <> pod then raise exception 'attached to the live attempt'; end if;
  if jsonb_array_length((select action_log from public.pod_exceptions where id = exc)) <> 1
     or (select action_log -> 0 ->> 'url' from public.pod_exceptions where id = exc) <> 'https://track.example/T48'
     or (select action_log -> 0 ->> 'by' from public.pod_exceptions where id = exc) <> admin_id::text then
    raise exception 'first log entry carries the actor and the link';
  end if;
  if (select count(*) from public.order_status_log where order_id = oa and action = 'pod_exception_opened' and actor_id = admin_id) <> 1 then
    raise exception 'order log entry with the actor';
  end if;

  r2 := public.pod_exception_open(num_a, 'customs_held', admin_id, 'outro texto');
  if not (r2 ->> 'replay')::boolean or (r2 ->> 'exception_id')::uuid <> exc then raise exception 'double open answers the same row: %', r2; end if;
  if (select count(*) from public.pod_exceptions where order_id = oa) <> 1 then raise exception 'one open per order and kind'; end if;
  r2 := public.pod_exception_open(num_a, 'delivery_failed', admin_id, 'segunda ocorrência');
  if (r2 ->> 'replay')::boolean then raise exception 'another kind is a new row'; end if;

  perform pg_temp.expect(format('select public.pod_exception_note(%L, %s, %L, %L)', exc, exc_ver + 3, admin_id, 'nota'), 'version_conflict');
  perform pg_temp.expect(format('select public.pod_exception_note(%L, %s, %L, %L)', exc, exc_ver, admin_id, 'ab'), 'pod_exception_invalid');
  perform pg_temp.expect(format('select public.pod_exception_note(%L, null, %L, %L)', exc, admin_id, 'nota'), 'pod_exception_invalid');
  perform pg_temp.expect(format('select public.pod_exception_note(%L, %s, %L, %L)', gen_random_uuid(), exc_ver, admin_id, 'nota'), 'pod_exception_not_found');
  perform pg_temp.expect(format('select public.pod_exception_note(%L, %s, %L, %L)', exc, exc_ver, gen_random_uuid(), 'nota'), 'pod_exception_actor_invalid');

  r1 := public.pod_exception_note(exc, exc_ver, admin_id, 'Cliente avisado');
  exc_ver := (r1 ->> 'version')::int;
  if exc_ver <> 3 or jsonb_array_length((select action_log from public.pod_exceptions where id = exc)) <> 2 then
    raise exception 'note appended and version bumped';
  end if;
  if (select action_log -> 0 ->> 'text' from public.pod_exceptions where id = exc) <> 'Alfândega pediu fatura' then
    raise exception 'earlier entries are untouched';
  end if;
  perform pg_temp.expect(format('select public.pod_exception_note(%L, 2, %L, %L)', exc, admin_id, 'nota'), 'version_conflict');

  reset role;
  perform pg_temp.as_role('service_role');
  perform pg_temp.expect(format('update public.pod_exceptions set action_log = %L::jsonb where id = %L', '[]', exc), 'pod_order_immutable');
  perform pg_temp.expect(format('update public.pod_exceptions set kind = %L where id = %L', 'returned', exc), 'permission denied');

  perform pg_temp.expect(format('select public.pod_exception_resolve(%L, %s, %L, %L)', exc, exc_ver + 3, admin_id, 'ok ok'), 'version_conflict');
  perform pg_temp.expect(format('select public.pod_exception_resolve(%L, %s, %L, %L)', exc, exc_ver, admin_id, 'ab'), 'pod_exception_invalid');
  perform pg_temp.expect(format('select public.pod_exception_resolve(%L, %s, %L, %L)', exc, exc_ver, gen_random_uuid(), 'liberado'), 'pod_exception_actor_invalid');
  r1 := public.pod_exception_resolve(exc, exc_ver, admin_id, 'Fatura enviada, liberado');
  if r1 ->> 'state' <> 'resolved' or (r1 ->> 'replay')::boolean then raise exception 'unexpected %', r1; end if;
  if (select resolved_by from public.pod_exceptions where id = exc) <> admin_id or (select resolved_at from public.pod_exceptions where id = exc) is null then
    raise exception 'resolved_by is the actor';
  end if;
  if (select action_log -> 2 ->> 'type' from public.pod_exceptions where id = exc) <> 'resolved' then raise exception 'closing entry'; end if;
  r2 := public.pod_exception_resolve(exc, exc_ver, admin_id, 'Fatura enviada, liberado');
  if not (r2 ->> 'replay')::boolean then raise exception 'double resolve is a replay: %', r2; end if;
  perform pg_temp.expect(format('select public.pod_exception_resolve(%L, %s, %L, %L)', exc, exc_ver + 1, gen_random_uuid(), 'outra pessoa'), 'pod_exception_actor_invalid');
  perform pg_temp.expect(format('select public.pod_exception_note(%L, %s, %L, %L)', exc, exc_ver + 1, admin_id, 'tarde demais'), 'pod_exception_resolved');
  perform pg_temp.expect(format('select public.pod_exception_resolve(%L, %s, %L, %L)', exc, exc_ver + 5, admin_id, 'tarde demais'), 'pod_exception_resolved');

  r1 := public.pod_exception_open(num_a, 'customs_held', admin_id, 'Retida de novo');
  if (r1 ->> 'replay')::boolean or (r1 ->> 'exception_id')::uuid = exc then raise exception 'a resolved row frees the open slot'; end if;

  if (select count(*) from public.order_status_log where order_id = oa and action like 'pod_exception_%') <> 5 then
    raise exception 'one order log entry per write (open x3, note, resolve)';
  end if;
  if (select state from public.pod_orders where id = pod) <> pod_state_before
     or (select version from public.pod_orders where id = pod) <> pod_ver_before then
    raise exception 'pod_orders is never touched by exceptions';
  end if;
end $$;

rollback;
