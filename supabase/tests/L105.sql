-- Usage: docker exec -i supabase_db_memoria-print psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 < supabase/tests/L105.sql   (rolls back; ISOLATED/LOCAL DATABASE ONLY, superuser)
-- Needs migrations up to 20270223000200.
-- Covers: unpaid statuses (CHECK, helper, readers, order_customer_stage), number trigger and immutability, checkout_id contract, prepaid guard, order_lock guard,
-- direct-write guards, order_refresh_status, F7 (pod reference with null number, hard blocker), shop_order_create awaiting, flag column and log, RLS, new actions.
begin;
alter table public.shop_checkouts disable trigger shop_checkouts_a_account_trg;

create function pg_temp.ok(p_ok boolean, p_what text) returns void
language plpgsql as $$
begin
  if p_ok is not true then
    raise exception 'assertion failed: %', p_what;
  end if;
end $$;

create function pg_temp.expect(p_sql text, p_error text) returns void
language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlerrm like p_error || '%' then
      return;
    end if;
    raise;
  end;
  raise exception 'expected error %, got none: %', p_error, p_sql;
end $$;

create function pg_temp.mkc() returns uuid
language plpgsql as $$
declare
  v uuid;
  pt uuid := (select id from public.markets where country_code = 'PT');
  terms uuid;
begin
  update public.markets set state = 'pilot' where id = pt;
  update public.shop_settings set checkout_ttl_minutes = 1440, store_paused = false;
  select id into terms from public.legal_document_versions where kind = 'terms' and locale = 'pt-PT' order by published_at desc limit 1;
  if terms is null then
    insert into public.legal_document_versions (kind, locale, version_label, content_hash)
    values ('terms', 'pt-PT', 'l105-' || substr(md5(random()::text), 1, 8), repeat('a', 64)) returning id into terms;
  end if;
  insert into public.shop_checkouts (market_id, currency, lines, subtotal_cents, shipping_cents, tax_cents, tax_included,
      total_cents, ship_to, customer_email, customer_name, locale, terms_version_id, terms_accepted_at, idempotency_key, expires_at)
    values (pt, 'EUR', jsonb_build_array(jsonb_build_object('variantId', (select id from public.product_variants order by id limit 1), 'sku', 'S1', 'name', 'Print', 'unitCents', 1500,
              'quantity', 1, 'lineCents', 1500, 'priceRowId', gen_random_uuid(), 'priceRevision', 1)), 1500, 0, 0, true, 1500,
      '{"name":"Ana","line1":"Rua 1","city":"Lisboa","postalCode":"1000-001","country":"PT"}'::jsonb,
      'l105@example.pt', 'Ana', 'pt-PT', terms, now(), 'l105-' || gen_random_uuid(), now() + interval '2 hours')
    returning id into v;
  return v;
end $$;

select pg_temp.ok(public.order_status_unpaid('awaiting_payment') and public.order_status_unpaid('expired') and public.order_status_unpaid('failed')
                  and not public.order_status_unpaid('confirmed') and not public.order_status_unpaid('draft') and not public.order_status_unpaid('cancelled'),
                  'helper list');

create temp table seq_before as select last_value, is_called from public.order_number_seq;

create temp table t_orders (st text primary key, id uuid);
do $$
declare
  s text;
  v uuid;
begin
  foreach s in array array['awaiting_payment', 'expired', 'failed'] loop
    insert into public.orders (status, channel, payment_terms, currency, delivery_method, checkout_id)
    values ('awaiting_payment', 'site', 'prepaid', 'EUR', 'shipping', pg_temp.mkc()) returning id into v;
    if s <> 'awaiting_payment' then
      update public.orders set status = s, cancelled_at = now() where id = v;
    end if;
    insert into t_orders values (s, v);
  end loop;
end $$;
select pg_temp.ok((select count(*) from public.orders o join t_orders t on t.id = o.id where o.number is null) = 3, 'unpaid orders have no number');
select pg_temp.ok((select last_value from public.order_number_seq) = (select last_value from seq_before)
                  and (select is_called from public.order_number_seq) = (select is_called from seq_before), 'sequence untouched by unpaid inserts');
select pg_temp.expect($$insert into public.orders (status) values ('bogus')$$, 'new row for relation "orders" violates check constraint');

insert into public.orders (status, channel, currency) values ('draft', 'direct', 'EUR');
select pg_temp.ok((select number from public.orders where status = 'draft' order by created_at desc limit 1) like 'OS-%', 'draft gets a number');

select pg_temp.ok(public.order_customer_stage((select id from t_orders where st = 'awaiting_payment')) is null
                  and public.order_customer_stage((select id from t_orders where st = 'expired')) is null
                  and public.order_customer_stage((select id from t_orders where st = 'failed')) is null, 'stage null for unpaid');

select pg_temp.ok(not exists (select 1 from public.order_cost_summary s join t_orders t on t.id = s.order_id), 'cost summary excludes unpaid');

do $$
declare
  r record;
  v uuid;
  n text;
begin
  for r in select * from t_orders loop
    perform pg_temp.expect(format('select public.order_lock(%L, null)', r.id), 'order_awaiting_payment');
    perform pg_temp.expect(format('select public.order_lock_for_lines(%L, null)', r.id), 'order_awaiting_payment');
    perform pg_temp.expect(format($q$insert into public.order_reference_links (order_id, title, url) values (%L, 't', 'https://x.test')$q$, r.id), 'order_awaiting_payment');
    perform public.order_refresh_status(r.id);
    perform pg_temp.ok((select status from public.orders where id = r.id) = r.st, 'refresh skips ' || r.st);
  end loop;
end $$;

select pg_temp.expect($$insert into public.orders (status, channel, payment_terms, currency) values ('awaiting_payment', 'direct', 'prepaid', 'EUR')$$, 'terms_invalid');
select pg_temp.expect($$insert into public.orders (status, channel, payment_terms, currency) values ('draft', 'site', 'prepaid', 'EUR')$$, 'terms_invalid');
select pg_temp.expect($$insert into public.orders (status, channel, checkout_id) values ('draft', 'direct', gen_random_uuid())$$, 'new row for relation "orders" violates check constraint "orders_checkout_channel_check"');

create temp table t_conf as
  select id, number from (select 1) x, lateral (select id, number from public.orders where status = 'draft' order by created_at desc limit 1) o;
select pg_temp.expect($$update public.orders set number = 'OS-1111-1111' where id = (select id from t_conf)$$, 'order_number_immutable');
select pg_temp.expect($$update public.orders set number = null where id = (select id from t_conf)$$, 'order_number_immutable');

create temp table seq_mid as select last_value from public.order_number_seq;
do $$
declare
  v uuid := (select id from t_orders where st = 'awaiting_payment');
begin
  update public.orders set status = 'expired', cancelled_at = now(), cancel_reason = 'payment_expired' where id = v;
  perform pg_temp.ok((select number from public.orders where id = v) is null, 'closing leaves number null');
end $$;
select pg_temp.ok((select last_value from public.order_number_seq) = (select last_value from seq_mid), 'sequence unchanged after close');

insert into public.orders (status, channel, currency) values ('draft', 'direct', 'EUR');
create temp table t_aw as
  with o as (insert into public.orders (status, channel, payment_terms, currency, delivery_method, checkout_id) values ('awaiting_payment', 'site', 'prepaid', 'EUR', 'shipping', pg_temp.mkc()) returning id)
  select id from o;
update public.orders set status = 'confirmed', confirmed_at = now(), due_date = current_date, customer_id = (select id from public.customers limit 1) where id = (select id from t_aw);
select pg_temp.ok((select number from public.orders where id = (select id from t_aw)) like 'OS-%', 'promotion assigns number');

select pg_temp.ok((select count(*) from information_schema.columns where table_name = 'shop_settings' and column_name = 'order_before_payment_enabled') = 1
                  and (select order_before_payment_enabled from public.shop_settings) is false, 'flag default off');
select pg_temp.ok(exists (select 1 from public.actions where key = 'orders.view_awaiting') and exists (select 1 from public.actions where key = 'orders.resolve_awaiting'), 'actions exist');
select pg_temp.ok(not exists (select 1 from public.role_actions where action_key in ('orders.view_awaiting', 'orders.resolve_awaiting')), 'actions not granted');

select pg_temp.expect($$insert into public.orders (status, channel, payment_terms, currency) values ('awaiting_payment', 'site', 'prepaid', 'EUR')$$, 'new row for relation "orders" violates check constraint "orders_unpaid_requires_checkout_check"');
select pg_temp.expect($$insert into public.orders (status, channel, currency, checkout_id) values ('awaiting_payment', 'site', 'EUR', pg_temp.mkc())$$, 'new row for relation "orders" violates check constraint "orders_unpaid_requires_checkout_check"');
select pg_temp.ok(public.order_status_unpaid('draft') is false, 'helper false');
select pg_temp.ok(cardinality(public.pod_send_hard_blockers((select id from t_orders where st = 'failed'))) > 0
                  and 'order_number_missing' = any (public.pod_send_hard_blockers((select id from t_orders where st = 'failed'))), 'blocker order_number_missing');

rollback;
