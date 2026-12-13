-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L57.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY, superuser)
-- Needs the migrations up to 20270125000100, the seeded PT market, the seeded provider 'gelato', one product variant without a
-- pod link, and an approved system admin profile. NOT executed yet. Two-session concurrency is NOT covered here.
begin;
alter table public.shop_checkouts disable trigger shop_checkouts_a_account_trg;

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

create function pg_temp.paid_order(p_variant uuid, p_customer uuid, p_cart uuid, p_market uuid, p_terms uuid, p_state text)
returns uuid
language plpgsql as $$
declare
  o uuid;
  ck uuid;
begin
  insert into public.orders (channel, status, delivery_method, delivery_address, customer_id)
  values ('site', 'confirmed', 'shipping',
          '{"recipient":"Ana","name":"Ana","line1":"Rua 1","city":"Lisboa","postalCode":"1000-001","country":"PT"}', p_customer)
  returning id into o;
  insert into public.order_items
    (order_id, line_no, variant_id, sku, product_name, description, offer, supply, unit_price_cents, quantity, approved_at)
  values (o, 1, p_variant, 'L57', 'Print', 'd', 'authorial', 'external', 1000, 1, now());
  insert into public.receivables (order_id, base_cents) values (o, 1000);
  insert into public.payments (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id)
  select r.id, 'receipt', 'card', 1000, 1000, current_date, gen_random_uuid() from public.receivables r where r.order_id = o;
  insert into public.shop_checkouts
    (cart_id, market_id, currency, lines, subtotal_cents, shipping_cents, tax_cents, tax_included, total_cents,
     ship_to, customer_email, customer_name, locale, terms_version_id, terms_accepted_at, idempotency_key, expires_at)
  values (p_cart, p_market, (select currency from public.markets where id = p_market),
          '[{"variantId":"00000000-0000-0000-0000-000000000001","sku":"L57","name":"P","unitCents":1000,"quantity":1,"lineCents":1000,"priceRowId":"00000000-0000-0000-0000-000000000002","priceRevision":1}]',
          1000, 0, 0, false, 1000, '{"country":"PT"}', 'l57@example.com', 'Ana', 'pt-BR',
          p_terms, now(), 'l57-' || gen_random_uuid()::text, now() + interval '30 minutes')
  returning id into ck;
  alter table public.shop_checkouts disable trigger shop_checkouts_b_guard_trg;
  alter table public.shop_checkouts disable trigger shop_checkouts_a_currency_guard_trg;
  update public.shop_checkouts set state = p_state, paid_at = now(), order_id = o where id = ck;
  alter table public.shop_checkouts enable trigger shop_checkouts_b_guard_trg;
  alter table public.shop_checkouts enable trigger shop_checkouts_a_currency_guard_trg;
  return o;
end $$;

do $$
declare
  var uuid := (select v.id from public.product_variants v
                where not exists (select 1 from public.pod_variant_links l where l.variant_id = v.id) limit 1);
  admin_id uuid := (select p.id from public.profiles p join public.roles r on r.id = p.role_id
                     where r.key = 'admin' and r.is_system and p.status = 'approved' limit 1);
  link uuid; att uuid; cust uuid; o1 uuid; o2 uuid; o3 uuid; o4 uuid; o5 uuid; att_order uuid;
  pt uuid := (select id from public.markets where country_code = 'PT'); terms uuid; cart uuid; adm_actor uuid;
  j1 uuid; j2 uuid; ctx jsonb; n int; w boolean;
begin
  if var is null or admin_id is null then
    raise exception 'needs one variant without a pod link and an approved admin';
  end if;

  insert into public.customers (name, email) values ('Ana L57', 'ana-l57@example.com') returning id into cust;
  update public.markets set state = 'open' where country_code = 'PT';
  update public.shop_settings set pod_auto_send = false;
  insert into public.legal_document_versions (kind, locale, version_label, content_hash)
  values ('terms', 'pt-BR', 'l57-v1', repeat('a', 64)) returning id into terms;
  insert into public.shop_carts (token_hash, market_id, country_code, expires_at)
  values (decode(repeat('57', 32), 'hex'), pt, 'PT', now() + interval '1 day') returning id into cart;
  o1 := pg_temp.paid_order(var, cust, cart, pt, terms, 'paid');
  o2 := pg_temp.paid_order(var, cust, cart, pt, terms, 'paid');
  o3 := pg_temp.paid_order(var, cust, cart, pt, terms, 'paid');
  select count(*) into n from public.jobs where kind = 'pod.submit' and dedupe_key in ('pod.submit:' || o1::text, 'pod.submit:' || o2::text);
  if n <> 0 then raise exception 'flag off: the settle trigger must enqueue nothing, got %', n; end if;
  insert into public.pod_variant_links (variant_id, provider, product_uid, status, verified_by, verified_at)
  values (var, 'gelato', 'l57-uid', 'verified', admin_id, now()) returning id into link;
  insert into public.pod_variant_destinations (link_id, country_code, status, evidence, verified_by, verified_at)
  values (link, 'PT', 'verified', 'l57 evidence', admin_id, now());
  foreach att_order in array array[o1, o2, o3] loop
    insert into public.order_attachments (order_id, title, storage_key, checksum, mime, size_bytes)
    values (att_order, 'Art', 'l57/att-' || gen_random_uuid()::text, 'l57a', 'image/png', 100) returning id into att;
    insert into public.print_files
      (link_id, variant_id, order_attachment_id, storage_key, source_checksum, spec, spec_hash, mime, size_bytes, width_px, height_px, status)
    values (link, var, att, 'l57/a.png', repeat('a', 64), '{}', repeat('b', 64), 'image/png', 100, 3000, 2000, 'ready');
  end loop;
  update public.pod_providers set active = true where code = 'gelato';
  insert into public.pod_cost_quotes
    (link_id, variant_id, provider, product_uid, country_code, currency, product_cents, shipping_cents, shipment_method, environment, source)
  values (link, var, 'gelato', 'l57-uid', 'PT', 'EUR', 1000, 500, 'l57-standard',
          (select environment from public.pod_providers where code = 'gelato'), 'manual');

  if public.pod_submit_enqueue(o1) is not null then raise exception 'flag off must enqueue nothing'; end if;
  if public.pod_submit_sweep(100) <> 0 then raise exception 'flag off sweep must examine nothing'; end if;
  if (public.pod_submit_context() ->> 'enabled')::boolean then raise exception 'context must report disabled'; end if;

  update public.shop_settings set pod_auto_send = true;
  ctx := public.pod_submit_context();
  if not (ctx ->> 'enabled')::boolean or (ctx ->> 'actor') is null then raise exception 'context must be enabled with an actor: %', ctx; end if;

  adm_actor := (ctx ->> 'actor')::uuid;
  if not exists (select 1 from public.profiles p where p.id = adm_actor and p.status = 'approved') then raise exception 'actor must be an approved profile'; end if;

  o4 := pg_temp.paid_order(var, cust, cart, pt, terms, 'paid');
  select count(*) into n from public.jobs where kind = 'pod.submit' and dedupe_key = 'pod.submit:' || o4::text;
  if n <> 1 then raise exception 'flag on: state -> paid must enqueue exactly one job, got %', n; end if;
  o5 := pg_temp.paid_order(var, cust, cart, pt, terms, 'review');
  select count(*) into n from public.jobs where kind = 'pod.submit' and dedupe_key = 'pod.submit:' || o5::text;
  if n <> 0 then raise exception 'state -> review must not enqueue, got %', n; end if;

  j1 := public.pod_submit_enqueue(o1);
  j2 := public.pod_submit_enqueue(o1);
  if j1 is null or j1 <> j2 then raise exception 'double enqueue must return the same job'; end if;
  select count(*) into n from public.jobs where dedupe_key = 'pod.submit:' || o1::text and kind = 'pod.submit';
  if n <> 1 then raise exception 'one job per order, got %', n; end if;

  if public.pod_submit_sweep(100) < 1 then raise exception 'sweep must reach paid-unsent orders'; end if;
  select count(*) into n from public.jobs where kind = 'pod.submit' and dedupe_key = 'pod.submit:' || o1::text;
  if n <> 1 then raise exception 'sweep must not duplicate the job'; end if;

  update public.markets set state = 'paused' where country_code = 'PT';
  if not ('market_paused' = any (public.pod_send_gate(o3, false, null))) then raise exception 'paused market must block automatic send'; end if;
  if 'market_paused' = any (public.pod_send_gate(o3, true, 'owner approved')) then raise exception 'manual send must pass a paused market'; end if;
  update public.markets set state = 'open' where country_code = 'PT';

  w := public.pod_submit_blocked_record(o3, array['market_paused']);
  if not w then raise exception 'first blocked record must write'; end if;
  w := public.pod_submit_blocked_record(o3, array['market_paused']);
  if w then raise exception 'same blockers must not write twice'; end if;
  w := public.pod_submit_blocked_record(o3, array['art_not_approved']);
  if not w then raise exception 'changed blockers must write'; end if;
  select count(*) into n from public.order_status_log where order_id = o3 and action = 'pod_submit_blocked';
  if n <> 2 then raise exception 'expected 2 log rows, got %', n; end if;
  perform pg_temp.expect(format('select public.pod_submit_blocked_record(%L, %L::text[])', o3, '{"BAD!"}'), 'pod_order_invalid');

  perform pg_temp.as_role('anon');
  perform pg_temp.expect('select public.pod_submit_context()', 'permission denied');
  perform pg_temp.expect(format('select public.pod_submit_sweep(1)'), 'permission denied');
  perform pg_temp.as_role('authenticated', admin_id);
  perform pg_temp.expect('select public.pod_submit_context()', 'permission denied');
  perform pg_temp.expect(format('select public.pod_submit_blocked_record(%L, %L::text[])', o3, '{"x_y"}'), 'permission denied');
  perform pg_temp.expect(format('select public.pod_submit_enqueue(%L)', o3), 'permission denied');
  perform pg_temp.as_role('service_role');
  perform pg_temp.expect(format('select public.pod_submit_enqueue(%L)', o3), 'permission denied');
  reset role;
end $$;

rollback;
