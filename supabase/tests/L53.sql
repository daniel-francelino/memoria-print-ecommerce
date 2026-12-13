-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L53.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY, superuser)
-- Needs the migrations up to 20270123000100, the seeded PT market, the seeded provider 'gelato', one product variant without a
-- pod link, a second currency, an approved system admin and an approved profile without pod.view. NOT executed yet.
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
          '{"recipient":"Ana","name":"Ana","line1":"Rua 1","city":"Lisboa","postalCode":"1000-001","country":"PT"}', p_customer)
  returning id into o;
  insert into public.order_items
    (order_id, line_no, variant_id, sku, product_name, description, offer, supply, unit_price_cents, quantity, approved_at)
  values (o, 1, p_variant, 'L53', 'Print', 'd', 'authorial', 'made_to_order', 1000, 2, now());
  insert into public.receivables (order_id, base_cents) values (o, 2000);
  insert into public.payments (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id)
  select r.id, 'receipt', 'card', 2000, 2000, current_date, gen_random_uuid() from public.receivables r where r.order_id = o;
  return o;
end $$;

create function pg_temp.sent_attempt(p_order uuid, p_actor uuid, p_billed int, p_state text) returns uuid
language plpgsql as $$
declare
  c jsonb := public.pod_send_claim(p_order, p_actor, false, null);
  v_id uuid := (c ->> 'pod_order_id')::uuid;
begin
  if c ->> 'status' <> 'claimed' then raise exception 'fixture claim: %', c; end if;
  alter table public.pod_orders disable trigger pod_orders_guard_trg;
  update public.pod_orders
     set state = p_state, lease_expires_at = null, external_id = 'l53-' || v_id::text, billed_cents = p_billed
   where id = v_id;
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
                       and not exists (select 1 from public.role_actions ra where ra.role_id = r.id and ra.action_key = 'pod.view')
                     limit 1);
  link uuid; att uuid; cust uuid;
  oa uuid; ob uuid; oc uuid; att_order uuid;
  pa uuid; pb uuid; pc uuid; other_currency text;
  m0 jsonb; m1 jsonb; e0 jsonb; e1 jsonb;
  num_a text; num_b text;
  r jsonb; el jsonb;
begin
  if var is null or admin_id is null then
    raise exception 'needs one variant without a pod link and an approved admin';
  end if;

  insert into public.customers (name, email) values ('Ana L53', 'ana-l53@example.com') returning id into cust;
  oa := pg_temp.site_order(var, cust);
  ob := pg_temp.site_order(var, cust);
  oc := pg_temp.site_order(var, cust);
  select number into num_a from public.orders where id = oa;
  select number into num_b from public.orders where id = ob;

  insert into public.pod_variant_links (variant_id, provider, product_uid, status, verified_by, verified_at)
  values (var, 'gelato', 'l53-uid', 'verified', admin_id, now()) returning id into link;
  insert into public.pod_variant_destinations (link_id, country_code, status, evidence, verified_by, verified_at)
  values (link, 'PT', 'verified', 'l53 evidence', admin_id, now());
  foreach att_order in array array[oa, ob, oc] loop
    insert into public.order_attachments (order_id, title, storage_key, checksum, mime, size_bytes)
    values (att_order, 'Art', 'l53/att-' || gen_random_uuid()::text, 'l53a', 'image/png', 100) returning id into att;
    insert into public.print_files
      (link_id, variant_id, order_attachment_id, storage_key, source_checksum, spec, spec_hash, mime, size_bytes, width_px, height_px, status)
    values (link, var, att, 'l53/a.png', repeat('a', 64), '{}', repeat('b', 64), 'image/png', 100, 3000, 2000, 'ready');
  end loop;
  update public.markets set state = 'open' where country_code = 'PT';
  update public.pod_providers set active = true where code = 'gelato';
  insert into public.pod_cost_quotes
    (link_id, variant_id, provider, product_uid, country_code, currency, product_cents, shipping_cents, shipment_method, environment, source)
  values (link, var, 'gelato', 'l53-uid', 'PT', 'EUR', 1000, 500, 'l53-standard',
          (select environment from public.pod_providers where code = 'gelato'), 'manual');

  other_currency := (select code from public.currencies where code <> 'EUR' order by code limit 1);
  if other_currency is null then raise exception 'needs a second currency'; end if;

  pa := pg_temp.sent_attempt(oa, admin_id, 2700, 'delivered');
  pb := pg_temp.sent_attempt(ob, admin_id, null, 'shipped');
  pc := pg_temp.sent_attempt(oc, admin_id, 2500, 'delivered');
  insert into public.pod_exceptions (order_id, pod_order_id, kind) values (ob, pb, 'delivery_failed');
  insert into public.order_charges (order_id, kind, amount_cents, currency, label) values (ob, 'tax', 200, 'EUR', 'VAT');
  insert into public.payments (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id)
  select r.id, 'receipt', 'card', 200, 200, current_date, gen_random_uuid() from public.receivables r where r.order_id = ob;

  perform pg_temp.as_role('authenticated', admin_id);
  m0 := public.ops_panel_margin(30);
  e0 := (select e from jsonb_array_elements(m0) e
          where e ->> 'country_code' = 'PT' and e ->> 'order_currency' = 'EUR' and e ->> 'cost_currency' = 'EUR');
  reset role;

  alter table public.pod_orders disable trigger pod_orders_guard_trg;
  update public.pod_orders set state = 'delivered' where id = pb;
  alter table public.pod_orders enable trigger pod_orders_guard_trg;

  perform pg_temp.as_role('authenticated', admin_id);
  m1 := public.ops_panel_margin(30);
  e1 := (select e from jsonb_array_elements(m1) e
          where e ->> 'country_code' = 'PT' and e ->> 'order_currency' = 'EUR' and e ->> 'cost_currency' = 'EUR');
  if (e1 ->> 'delivered_orders')::int <> coalesce((e0 ->> 'delivered_orders')::int, 0) + 1
     or (e0 ->> 'in_production')::int - (e1 ->> 'in_production')::int <> 1 then
    raise exception 'revenue is recognized at delivery only; in_production drops by one: % / %', e0, e1;
  end if;
  if (e1 ->> 'revenue_cents')::bigint - coalesce((e0 ->> 'revenue_cents')::bigint, 0) <> 2000 then
    raise exception 'revenue excludes the tax charge (2000, not 2200): % / %', e0, e1;
  end if;
  if (e1 ->> 'expected_cents')::bigint - coalesce((e0 ->> 'expected_cents')::bigint, 0) <> 2500 then
    raise exception 'an attempt without billed cost enters as an estimate, in its own column: % / %', e0, e1;
  end if;
  reset role;

  perform pg_temp.as_role('anon');
  perform pg_temp.expect('select public.ops_panel_margin(30)', 'permission denied');
  perform pg_temp.as_role('service_role');
  perform pg_temp.expect('select public.ops_panel_margin(30)', 'permission denied');
  perform pg_temp.as_role('authenticated', admin_id);
  perform pg_temp.expect('select public.ops_pod_attempts()', 'permission denied');
  perform pg_temp.expect('select public.ops_panel_margin(0)', 'ops_panel_invalid');
  perform pg_temp.expect('select public.ops_panel_quality(366)', 'ops_panel_invalid');
  perform pg_temp.expect('select public.ops_panel_conversion(null)', 'ops_panel_invalid');
  perform pg_temp.expect('select public.ops_panel_cost_divergence(0)', 'ops_panel_invalid');
  perform pg_temp.expect('select public.ops_panel_cost_divergence(30, -1, 100)', 'ops_panel_invalid');

  r := public.ops_panel_cost_divergence(30, 500, 100);
  select e into el from jsonb_array_elements(r -> 'rows') e where e ->> 'order_number' = num_a;
  if el is null or (el ->> 'expected_cents')::int <> 2500 or (el ->> 'billed_cents')::int <> 2700
     or (el ->> 'diff_cents')::int <> 200 or el ->> 'currency' <> 'EUR' or el ->> 'country_code' <> 'PT' then
    raise exception 'divergence row: %', r;
  end if;
  if exists (select 1 from jsonb_array_elements(r -> 'rows') e where e ->> 'order_number' = num_b) then
    raise exception 'an attempt without actual cost is not a divergence row';
  end if;
  select e into el from jsonb_array_elements(r -> 'destinations') e where e ->> 'country_code' = 'PT' and e ->> 'currency' = 'EUR';
  if el is null or (el ->> 'attempts')::int < 2 or not (el ->> 'alert')::boolean then
    raise exception 'destination alert covers all attempts (diff 200 on 2500 is above 5%% and 100 cents): %', r;
  end if;
  if (public.ops_panel_cost_divergence(30, 5000, 100) -> 'destinations') @> '[{"country_code":"PT","alert":true}]'::jsonb then
    raise exception 'a higher percentage threshold silences the alert';
  end if;
  if (r ->> 'without_actual')::int < 0 then raise exception 'without_actual is a count: %', r; end if;

  r := public.ops_panel_margin(30);
  select e into el from jsonb_array_elements(r) e
   where e ->> 'country_code' = 'PT' and e ->> 'order_currency' = 'EUR' and e ->> 'cost_currency' = 'EUR';
  if el is null or (el ->> 'delivered_orders')::int < 2 or (el ->> 'billed_cents')::bigint < 2700 then
    raise exception 'margin row: %', r;
  end if;
  if (el ->> 'unknown_cost_orders')::int = 0 and (el ->> 'margin_cents')::bigint <>
     (el ->> 'revenue_cents')::bigint - (el ->> 'refunded_cents')::bigint - (el ->> 'lost_dispute_cents')::bigint
     - (el ->> 'billed_cents')::bigint - (el ->> 'expected_cents')::bigint then
    raise exception 'margin = revenue - refunds - disputes - billed - estimate: %', el;
  end if;

  reset role;
  alter table public.pod_orders disable trigger pod_orders_guard_trg;
  update public.pod_orders set currency = other_currency where id = pc;
  alter table public.pod_orders enable trigger pod_orders_guard_trg;
  perform pg_temp.as_role('authenticated', admin_id);
  r := public.ops_panel_margin(30);
  select e into el from jsonb_array_elements(r) e
   where e ->> 'country_code' = 'PT' and e ->> 'order_currency' = 'EUR' and e ->> 'cost_currency' = other_currency;
  if el is null or el -> 'margin_cents' <> 'null'::jsonb then
    raise exception 'mixed currencies never produce a margin: %', r;
  end if;

  r := public.ops_panel_quality(30);
  select e into el from jsonb_array_elements(r) e where e ->> 'country_code' = 'PT';
  if el is null or (el ->> 'orders')::int < 2 or (el ->> 'problem_orders')::int < 1 or (el ->> 'exceptions')::int < 1 then
    raise exception 'quality row: %', r;
  end if;

  r := public.ops_panel_conversion(30);
  select e into el from jsonb_array_elements(r) e where e ->> 'country_code' = 'PT';
  if el is null or (el ->> 'paid_orders')::int < 2 then raise exception 'conversion row: %', r; end if;

  if plain_id is null then raise exception 'needs an approved profile without pod.view'; end if;
  perform pg_temp.as_role('authenticated', plain_id);
  perform pg_temp.expect('select public.ops_panel_margin(30)', 'forbidden');
  perform pg_temp.expect('select public.ops_panel_conversion(30)', 'forbidden');
  perform pg_temp.expect('select public.ops_panel_quality(30)', 'forbidden');
  perform pg_temp.expect('select public.ops_panel_cost_divergence(30)', 'forbidden');
  reset role;
end $$;

rollback;
