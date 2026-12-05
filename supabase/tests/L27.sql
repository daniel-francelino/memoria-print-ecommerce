-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L27.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY)
-- Needs the migrations up to 20270101000100, an approved system admin profile and one active variant of an active product.
-- It flips multi_currency_ready and activates GBP inside the transaction (rolled back). Every expectation compares the exact error code.
begin;

create function pg_temp.expect(p_sql text, p_error text) returns void
language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlerrm = p_error or (p_error ~ '(_check|_uniq)$' and position(p_error in sqlerrm) > 0) then
      return;
    end if;
    raise;
  end;
  raise exception 'expected error %, got none: %', p_error, p_sql;
end $$;

create function pg_temp.ok(p_ok boolean, p_what text) returns void
language plpgsql as $$
begin
  if p_ok is not true then
    raise exception 'assertion failed: %', p_what;
  end if;
end $$;

create function pg_temp.mk(p_customer uuid, p_items jsonb, p_charges jsonb, p_idem text) returns uuid
language sql as $$
  select public.shop_order_create(p_customer, 'GBP', current_date + 14,
    jsonb_build_object('line1', 'Rua A', 'country', 'GB'), p_items, p_charges, p_idem)
$$;

create function pg_temp.mk_sql(p_customer uuid, p_items jsonb, p_charges text, p_idem text) returns text
language sql as $$
  select format('select pg_temp.mk(%L, %L::jsonb, %L::jsonb, %L)', p_customer, p_items, p_charges, p_idem)
$$;

do $$
declare
  v uuid;
  cust uuid;
  o1 uuid;
  o2 uuid;
  o3 uuid;
  o4 uuid;
  o5 uuid;
  r1 uuid;
  s1 uuid;
  pid uuid;
  fid uuid;
  sess uuid;
  rev uuid;
  t record;
  items jsonb;
  fn text := 'public.shop_order_create(uuid, character, date, jsonb, jsonb, jsonb, text, text)';
begin
  select pv.id into v from public.product_variants pv join public.products p on p.id = pv.product_id
   where pv.status = 'active' and p.status = 'active' limit 1;
  perform pg_temp.ok(v is not null, 'one active variant of an active product exists');
  insert into public.customers (name) values ('L27 cliente') returning id into cust;
  items := jsonb_build_array(jsonb_build_object('variantId', v, 'quantity', 2, 'unitPriceCents', 1000));

  perform pg_temp.ok(not has_function_privilege('authenticated', fn, 'execute'), 'shop_order_create is internal (authenticated)');
  perform pg_temp.ok(not has_function_privilege('anon', fn, 'execute'), 'shop_order_create is internal (anon)');
  perform pg_temp.ok(not has_function_privilege('service_role', fn, 'execute'), 'shop_order_create is internal (service_role)');
  perform pg_temp.ok(not exists (select 1 from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                                  where p.oid = fn::regprocedure and a.grantee = 0), 'no public grant on shop_order_create');
  perform pg_temp.ok(coalesce((select not multi_currency_ready from public.market_settings), false), 'flag starts false');

  perform pg_temp.expect(pg_temp.mk_sql(cust, items, '[]', 'l27-gate'), 'currency_not_released');

  update public.market_settings set multi_currency_ready = true;
  update public.currencies set active = true where code = 'GBP';

  o1 := pg_temp.mk(cust, items,
    '[{"kind":"shipping","amountCents":500,"label":"Frete"},{"kind":"tax","amountCents":0,"label":"IVA"},{"kind":"duty","amountCents":150,"label":"Taxa"}]',
    'l27-o1');
  select * into t from public.orders where id = o1;
  perform pg_temp.ok(t.status = 'confirmed' and t.channel = 'site' and t.payment_terms = 'prepaid' and t.currency = 'GBP'
    and t.delivery_method = 'shipping' and t.confirmed_at is not null and t.idempotency_key = 'l27-o1',
    'store order is born confirmed, prepaid, site, GBP, with its key');
  perform pg_temp.ok(pg_temp.mk(cust, items, '[]', 'l27-o1') = o1, 'replay returns the same order');
  perform pg_temp.ok((select count(*) from public.orders where idempotency_key = 'l27-o1') = 1, 'replay creates nothing');
  perform pg_temp.expect(pg_temp.mk_sql(cust, items, '[]', ''), 'shop_order_invalid');
  perform pg_temp.expect($q$insert into public.orders (idempotency_key) values ('l27-o1')$q$, 'orders_idempotency_key_uniq');
  perform pg_temp.ok((select count(*) from public.order_charges where order_id = o1) = 2, 'zero charge skipped');
  perform pg_temp.ok((select supply = 'external' and stage in ('production', 'briefing') from public.order_items where order_id = o1), 'line external');
  perform pg_temp.ok(not exists (select 1 from public.receivables where order_id = o1), 'no receivable: settle creates it');
  select * into t from public.order_totals where order_id = o1;
  perform pg_temp.ok(t.agreed_cents = 2650 and t.current_cents = 2650 and t.charges_cents = 650 and t.currency = 'GBP',
    'total = lines + charges, with currency');

  r1 := public.receivable_create(o1, null, cust, 2650, 0, current_date);
  perform pg_temp.ok((select currency from public.receivables where id = r1) = 'GBP', 'receivable follows the order currency');
  insert into public.payments (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, currency)
  values (r1, 'receipt', 'card', 2650, 2650, current_date, gen_random_uuid(), 'GBP') returning id into pid;
  perform pg_temp.ok((select currency from public.receivable_balances where receivable_id = r1) = 'GBP', 'balances expose currency');
  perform pg_temp.ok((select currency from public.installment_calc where receivable_id = r1 limit 1) = 'GBP', 'installments expose currency');

  perform pg_temp.expect(format($q$update public.order_charges set amount_cents = 1 where order_id = %L$q$, o1), 'order_charges_immutable');
  perform pg_temp.expect(format($q$delete from public.order_charges where order_id = %L$q$, o1), 'order_charges_immutable');
  perform pg_temp.expect(format($q$insert into public.order_charges (order_id, kind, amount_cents, currency, label) values (%L, 'shipping', 1, 'GBP', 'x')$q$, o1),
    'order_charges_kind_uniq');
  perform pg_temp.expect(format($q$insert into public.order_charges (order_id, kind, amount_cents, currency, label) values (%L, 'tax', 1, 'EUR', 'x')$q$, o1),
    'currency_mismatch');
  perform pg_temp.expect(format($q$insert into public.order_charges (order_id, kind, amount_cents, currency, label) values (%L, 'tax', 0, 'GBP', 'x')$q$, o1),
    'order_charges_amount_cents_check');
  perform pg_temp.expect('truncate public.order_charges', 'order_charges_immutable');

  perform pg_temp.expect(pg_temp.mk_sql(cust, items, '[{"kind":"bad","amountCents":1,"label":"x"}]', 'l27-a'), 'order_charge_invalid');
  perform pg_temp.expect(pg_temp.mk_sql(cust, items, '[{"amountCents":1,"label":"x"}]', 'l27-a'), 'order_charge_invalid');
  perform pg_temp.expect(pg_temp.mk_sql(cust, items, '[{"kind":"tax","amountCents":"abc","label":"x"}]', 'l27-a'), 'order_charge_amount_invalid');
  perform pg_temp.expect(pg_temp.mk_sql(cust, items, '[{"kind":"tax","amountCents":-1,"label":"x"}]', 'l27-a'), 'order_charge_amount_invalid');
  perform pg_temp.expect(pg_temp.mk_sql(cust, items,
    '[{"kind":"tax","amountCents":1,"label":"x"},{"kind":"tax","amountCents":2,"label":"y"}]', 'l27-a'), 'order_charge_duplicate');
  perform pg_temp.expect(pg_temp.mk_sql(cust, '[]', '[]', 'l27-a'), 'items_required');
  perform pg_temp.expect(pg_temp.mk_sql(null, items, '[]', 'l27-a'), 'customer_required');
  perform pg_temp.expect(format($q$select public.shop_order_create(%L, 'GBP', null, '{"a":1}', %L, '[]', 'l27-a')$q$, cust, items), 'due_date_required');
  perform pg_temp.expect(format($q$select public.shop_order_create(%L, 'GBP', current_date, null, %L, '[]', 'l27-a')$q$, cust, items), 'address_required');
  perform pg_temp.expect(pg_temp.mk_sql(cust, jsonb_build_array(jsonb_build_object('variantId', v, 'quantity', 0, 'unitPriceCents', 1000)), '[]', 'l27-a'),
    'quantity_invalid');
  perform pg_temp.expect(pg_temp.mk_sql(cust, jsonb_build_array(jsonb_build_object('variantId', v, 'quantity', 'x', 'unitPriceCents', 1000)), '[]', 'l27-a'),
    'quantity_invalid');
  perform pg_temp.expect(pg_temp.mk_sql(cust, jsonb_build_array(jsonb_build_object('variantId', v, 'quantity', 1, 'unitPriceCents', 0)), '[]', 'l27-a'),
    'order_price_required');
  perform pg_temp.expect(pg_temp.mk_sql(cust, jsonb_build_array(jsonb_build_object('variantId', gen_random_uuid(), 'quantity', 1, 'unitPriceCents', 1000)), '[]', 'l27-a'),
    'variant_unavailable');
  perform pg_temp.expect(pg_temp.mk_sql(cust, jsonb_build_array(jsonb_build_object('variantId', 'nope', 'quantity', 1, 'unitPriceCents', 1000)), '[]', 'l27-a'),
    'variant_unavailable');

  perform pg_temp.expect($q$insert into public.orders (status, channel, payment_terms) values ('draft', 'site', 'prepaid')$q$, 'terms_invalid');
  perform pg_temp.expect($q$insert into public.orders (status, channel, payment_terms) values ('confirmed', 'direct', 'prepaid')$q$, 'terms_invalid');
  insert into public.orders (status, payment_terms) values ('draft', 'deferred') returning id into o2;
  perform pg_temp.expect(format($q$update public.orders set payment_terms = 'prepaid' where id = %L$q$, o2), 'terms_invalid');
  perform pg_temp.expect($q$insert into public.orders (status, payment_terms) values ('draft', 'other')$q$, 'orders_payment_terms_check');

  update public.order_items
     set quantity_prepared = quantity, quantity_shipped = quantity, quantity_delivered = quantity
   where order_id = o1;
  update public.orders set status = 'completed', completed_at = now() where id = o1;
  select * into t from public.sales where order_id = o1;
  perform pg_temp.ok(t.currency = 'GBP' and t.shipping_cents = 500 and t.tax_cents = 150 and t.total_cents = 2650
    and t.subtotal_cents = 2000 and t.total_cents = t.subtotal_cents - t.discount_cents + t.shipping_cents + t.tax_cents,
    'generated sale copies currency and charges: total = subtotal - discount + shipping + tax');
  s1 := t.id;
  perform pg_temp.ok((select due_cents from public.receivable_balances where receivable_id = r1) = 2650, 'due stays lines + charges');
  perform pg_temp.ok((select status from public.receivable_balances where receivable_id = r1) = 'paid', 'prepaid order is paid after the sale');
  perform pg_temp.ok((select currency = 'GBP' and tax_cents = 150 from public.sale_totals where sale_id = s1), 'sale_totals expose currency and tax');
  perform pg_temp.ok((select currency from public.receivable_overview where receivable_id = r1) = 'GBP', 'overview exposes currency');
  perform pg_temp.expect(format($q$update public.sales set currency = 'EUR' where id = %L$q$, s1), 'currency_immutable');

  select id into rev from public.payments where receivable_id = r1 limit 1;
  insert into public.payments (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, currency, original_id)
  values (r1, 'refund', 'card', 100, -100, current_date, gen_random_uuid(), 'GBP', rev);
  perform pg_temp.ok((select currency from public.payments where receivable_id = r1 and kind = 'refund') = 'GBP', 'refund keeps the receivable currency');

  o3 := pg_temp.mk(cust, items, '[{"kind":"shipping","amountCents":500,"label":"Frete"}]', 'l27-o3');
  update public.order_items set quantity_cancelled = quantity where order_id = o3;
  perform pg_temp.ok((select current_cents from public.order_totals where order_id = o3) = 0, 'fully cancelled order owes no charge');
  perform pg_temp.ok((select agreed_cents from public.order_totals where order_id = o3) = 2500, 'agreed keeps lines + charges');

  o4 := pg_temp.mk(cust, items, '[{"kind":"shipping","amountCents":500,"label":"Frete"}]', 'l27-o4');
  update public.order_items set quantity_cancelled = 1 where order_id = o4;
  perform pg_temp.ok((select current_cents from public.order_totals where order_id = o4) = 1500,
    'partial cancellation keeps the charges (1 unit of 1000 + 500)');

  insert into public.fairs (name) values ('Feira L27') returning id into fid;
  perform pg_temp.expect(format($q$insert into public.sales (channel, currency, fair_id) values ('direct', 'GBP', %L)$q$, fid), 'currency_not_base');
  insert into public.pos_sessions (channel, opened_by) values ('direct', gen_random_uuid()) returning id into sess;
  perform pg_temp.expect(format($q$insert into public.sales (channel, currency, pos_session_id) values ('direct', 'GBP', %L)$q$, sess), 'currency_not_base');
  perform pg_temp.expect(format($q$update public.orders set fair_id = %L where id = %L$q$, fid, o4), 'currency_not_base');
  perform pg_temp.expect(format($q$insert into public.pos_order_deposits (session_id, order_id, idempotency_key, created_by)
    values (%L, %L, 'l27-dep', gen_random_uuid())$q$, sess, o4), 'currency_not_base');
  perform pg_temp.expect(format($q$insert into public.sales (order_id, channel, currency) values (%L, 'direct', 'EUR')$q$, o3), 'currency_mismatch');

  insert into public.orders (status) values ('draft') returning id into o5;
  insert into public.sales (channel, currency) values ('direct', 'GBP') returning id into s1;
  perform pg_temp.expect(format($q$update public.receivables set sale_id = %L where id = %L$q$, s1, (
    select public.receivable_create(o5, null, null, 100, 0, null))), 'currency_mismatch');

  update public.market_settings set multi_currency_ready = false;
  update public.currencies set active = false where code = 'GBP';
  perform pg_temp.ok(not (select multi_currency_ready from public.market_settings), 'flag false again');
end $$;

-- Reversal copies the currency of its original; the overdue alert names the currency (EUR rows, flag untouched).
do $$
declare
  o uuid;
  r uuid;
  pid uuid;
  rv uuid;
begin
  insert into public.orders (status) values ('draft') returning id into o;
  r := public.receivable_create(o, null, null, 5000, 0, current_date - 10);
  insert into public.payments (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id)
  values (r, 'receipt', 'cash', 1000, 1000, current_date, gen_random_uuid()) returning id into pid;
  perform set_config('request.jwt.claims',
    json_build_object('sub', (select p.id::text from public.profiles p join public.roles ro on ro.id = p.role_id
                               where ro.key = 'admin' and ro.is_system and p.status = 'approved' limit 1),
                      'role', 'authenticated')::text, true);
  rv := public.reverse_payment(pid, 'teste');
  perform pg_temp.ok((select currency from public.payments where id = rv) = 'EUR', 'reversal keeps the original currency');
  perform public.notify_scan_payments();
  perform pg_temp.ok(exists (select 1 from public.notifications where ref_type = 'receivable' and ref_id = r
                              and kind = 'payment.overdue' and body like '%faltam 50%EUR%' and body not like '%€%'),
    'overdue alert names the currency, no euro sign');
end $$;

rollback;
