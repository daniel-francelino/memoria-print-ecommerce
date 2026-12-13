-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L41.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY)
-- Needs the migrations up to 20270112000200, the seeded PT market, one product variant and an approved system admin profile. NOT executed yet.
begin;
alter table public.shop_checkouts disable trigger shop_checkouts_a_account_trg;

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

create function pg_temp.today() returns date
language sql as $$ select (now() at time zone 'Europe/Lisbon')::date $$;

create function pg_temp.reg_sql(p_order uuid, p_kind text, p_series text, p_number text, p_date date, p_att uuid,
                                p_credits uuid default null, p_ver text default null) returns text
language sql as $$
  select format('select public.shop_invoice_register(%L, %L, %L, %L, %L, ''Software X'', %L, %s, %L)',
    p_order, p_kind, p_series, p_number, p_date, p_att,
    coalesce(p_ver, (select version::text from public.orders where id = p_order), '1'), p_credits)
$$;

create function pg_temp.reg(p_order uuid, p_kind text, p_series text, p_number text, p_att uuid,
                            p_credits uuid default null) returns uuid
language plpgsql as $$
declare
  v uuid;
begin
  execute pg_temp.reg_sql(p_order, p_kind, p_series, p_number, pg_temp.today(), p_att, p_credits) into v;
  return v;
end $$;

create function pg_temp.paid_checkout(p_market uuid, p_terms uuid, p_key text, p_order uuid, p_state text) returns uuid
language plpgsql as $$
declare
  c uuid;
begin
  insert into public.shop_checkouts
    (market_id, currency, lines, subtotal_cents, shipping_cents, tax_cents, tax_included, total_cents, ship_to,
     customer_email, customer_name, locale, terms_version_id, terms_accepted_at, idempotency_key, expires_at)
  values (p_market, 'EUR',
          jsonb_build_array(jsonb_build_object('variantId', gen_random_uuid(), 'sku', 'L41', 'name', 'Print', 'unitCents', 1000,
            'quantity', 1, 'lineCents', 1000, 'priceRowId', gen_random_uuid(), 'priceRevision', 1)),
          1000, 0, 0, true, 1000, '{"name":"Ana","line1":"Rua 1","city":"Lisboa","postalCode":"1000-001","country":"PT"}',
          'ana@example.pt', 'Ana', 'pt-BR', p_terms, now(), p_key, now() + interval '31 minutes')
  returning id into c;
  update public.shop_checkouts set state = 'expired' where id = c;
  update public.shop_checkouts set state = p_state, paid_at = now(), order_id = p_order where id = c;
  return c;
end $$;

create function pg_temp.site_order(p_variant uuid) returns uuid
language plpgsql as $$
declare
  o uuid;
begin
  insert into public.orders (channel) values ('site') returning id into o;
  insert into public.order_items (order_id, line_no, variant_id, sku, product_name, description, offer, supply, unit_price_cents, quantity)
  values (o, 1, p_variant, 'L41', 'Print', 'd', 'authorial', 'stock', 1000, 1);
  return o;
end $$;

create function pg_temp.pdf(p_order uuid, p_key text, p_mime text default 'application/pdf', p_source text default 'team') returns uuid
language sql as $$
  insert into public.order_attachments (order_id, title, storage_key, checksum, mime, size_bytes, source)
  values (p_order, 'Doc', p_key, p_key, p_mime, 100, p_source) returning id
$$;

do $$
declare
  pt uuid := (select id from public.markets where country_code = 'PT');
  var uuid := (select id from public.product_variants limit 1);
  admin_id uuid := (select p.id from public.profiles p join public.roles r on r.id = p.role_id
                     where r.key = 'admin' and r.is_system and p.status = 'approved' limit 1);
  terms uuid;
  o uuid;
  o_review uuid;
  o_cancel uuid;
  o_c uuid;
  o_direct uuid;
  o_other uuid;
  pdf uuid;
  pdf_c uuid;
  pdf_cancel uuid;
  pdf_img uuid;
  pdf_cust uuid;
  pdf_other uuid;
  inv uuid;
  credit uuid;
  inv_c uuid;
  inv_only_void uuid;
  o_void uuid;
  pdf_void uuid;
  ver int;
  ver_after int;
  cnt int;
  today date := (now() at time zone 'Europe/Lisbon')::date;
begin
  if pt is null or var is null or admin_id is null then raise exception 'needs PT market, one variant and an approved admin'; end if;
  update public.markets set state = 'pilot' where id = pt;
  insert into public.legal_document_versions (kind, locale, version_label, content_hash)
  values ('terms', 'pt-BR', 'l41-v1', repeat('a', 64)) returning id into terms;

  o := pg_temp.site_order(var);
  o_review := pg_temp.site_order(var);
  o_cancel := pg_temp.site_order(var);
  o_c := pg_temp.site_order(var);
  o_void := pg_temp.site_order(var);
  o_other := pg_temp.site_order(var);
  insert into public.orders (channel) values ('direct') returning id into o_direct;
  perform pg_temp.paid_checkout(pt, terms, 'l41-k1', o, 'paid');
  perform pg_temp.paid_checkout(pt, terms, 'l41-k2', o_review, 'review');
  perform pg_temp.paid_checkout(pt, terms, 'l41-k3', o_cancel, 'paid');
  perform pg_temp.paid_checkout(pt, terms, 'l41-k4', o_c, 'paid');
  perform pg_temp.paid_checkout(pt, terms, 'l41-k5', o_void, 'paid');

  pdf := pg_temp.pdf(o, 'l41/a.pdf');
  pdf_img := pg_temp.pdf(o, 'l41/b.png', 'image/png');
  pdf_cust := pg_temp.pdf(o, 'l41/cust.pdf', 'application/pdf', 'customer');
  pdf_other := pg_temp.pdf(o_other, 'l41/c.pdf');
  pdf_cancel := pg_temp.pdf(o_cancel, 'l41/d.pdf');
  pdf_c := pg_temp.pdf(o_c, 'l41/e.pdf');
  pdf_void := pg_temp.pdf(o_void, 'l41/f.pdf');
  select version into ver from public.orders where id = o;

  perform pg_temp.as_role('anon');
  perform pg_temp.expect(pg_temp.reg_sql(o, 'invoice', '', '1', today, pdf), 'permission denied');
  perform pg_temp.expect('select * from public.shop_orders_without_invoice', 'permission denied');
  perform pg_temp.as_role('authenticated');
  perform pg_temp.expect(pg_temp.reg_sql(o, 'invoice', '', '1', today, pdf, null, '1'), 'forbidden');
  perform pg_temp.expect(format('select public.shop_invoice_void(%L, ''motivo'')', gen_random_uuid()), 'forbidden');
  perform pg_temp.expect('select public.shop_invoice_gate_set(true, null)', 'forbidden');

  perform pg_temp.as_role('authenticated', admin_id);
  perform pg_temp.expect(format('insert into public.shop_invoices (order_id, number, issued_at, issuer_ref, document_attachment_id) values (%L, ''9'', current_date, ''x'', %L)', o, pdf), 'permission denied');
  perform pg_temp.expect(format('select public.shop_order_invoice_ok(%L)', o), 'permission denied');
  select count(*) into cnt from public.shop_orders_without_invoice where order_id in (o, o_review, o_cancel);
  if cnt <> 3 then raise exception 'paid and review site orders must be queued, got %', cnt; end if;
  select count(*) into cnt from public.shop_orders_without_invoice where order_id in (o_other, o_direct);
  if cnt <> 0 then raise exception 'unpaid and non-site orders must not be queued, got %', cnt; end if;

  perform pg_temp.expect(pg_temp.reg_sql(o_direct, 'invoice', '', '1', today, pdf), 'invoice_order_invalid');
  perform pg_temp.expect(pg_temp.reg_sql(o, 'invoice', '', '1', today, pdf, null, (ver + 5)::text), 'version_conflict');
  perform pg_temp.expect(pg_temp.reg_sql(o, 'invoice', '', '1', today, pdf, null, 'null'), 'invoice_data_invalid');
  perform pg_temp.expect(pg_temp.reg_sql(o, 'invoice', '', '1', today, pdf_img), 'invoice_document_invalid');
  perform pg_temp.expect(pg_temp.reg_sql(o, 'invoice', '', '1', today, pdf_cust), 'invoice_document_invalid');
  perform pg_temp.expect(pg_temp.reg_sql(o, 'invoice', '', '1', today, pdf_other), 'invoice_document_invalid');
  perform pg_temp.expect(pg_temp.reg_sql(o, 'invoice', '', ' ', today, pdf), 'invoice_data_invalid');
  perform pg_temp.expect(pg_temp.reg_sql(o, 'receipt', '', '1', today, pdf), 'invoice_data_invalid');
  perform pg_temp.expect(pg_temp.reg_sql(o, 'invoice', '', '1', today + 2, pdf), 'invoice_date_invalid');
  perform pg_temp.expect(pg_temp.reg_sql(o, 'invoice', '', '1', today - 400, pdf), 'invoice_date_invalid');
  perform pg_temp.expect(pg_temp.reg_sql(o, 'credit_note', 'A', '9', today, pdf), 'invoice_credit_without_invoice');
  perform pg_temp.expect(pg_temp.reg_sql(o, 'invoice', 'A', '9', today, pdf, gen_random_uuid()), 'invoice_data_invalid');

  inv := pg_temp.reg(o, 'invoice', 'A', '2026/1', pdf);
  select version into ver_after from public.orders where id = o;
  if ver_after <> ver then raise exception 'an invoice must not bump orders.version'; end if;
  select count(*) into cnt from public.order_status_log where order_id = o and action = 'invoice_registered';
  if cnt <> 1 then raise exception 'register must write order_status_log, got %', cnt; end if;
  perform pg_temp.expect(pg_temp.reg_sql(o, 'invoice', 'A', '2026/2', today, pdf), 'invoice_already_registered');
  select count(*) into cnt from public.shop_orders_without_invoice where order_id = o;
  if cnt <> 0 then raise exception 'an order with an active invoice leaves the queue, got %', cnt; end if;

  perform pg_temp.expect(format('select public.remove_order_attachment(%L, ''troca'')', pdf), 'attachment_in_use');

  perform pg_temp.owner();
  perform pg_temp.expect(format('update public.shop_invoices set number = ''X'' where id = %L', inv), 'shop_record_immutable');
  perform pg_temp.expect(format('delete from public.shop_invoices where id = %L', inv), 'shop_record_immutable');
  perform pg_temp.expect('truncate public.shop_invoices', 'shop_record_immutable');
  perform pg_temp.expect(format('insert into public.shop_invoices (order_id, number, issued_at, issuer_ref, document_attachment_id) values (%L, ''77'', current_date, ''x'', %L)', o, pdf_other),
    'insert or update on table "shop_invoices" violates foreign key constraint "shop_invoices_document_fkey"%');
  perform pg_temp.expect(format('insert into public.shop_invoices (order_id, kind, number, issued_at, issuer_ref, document_attachment_id) values (%L, ''credit_note'', ''78'', current_date, ''x'', %L)', o, pdf),
    'new row for relation "shop_invoices" violates check constraint "shop_invoices_credit_kind_check"');
  perform pg_temp.as_role('authenticated', admin_id);

  credit := pg_temp.reg(o, 'credit_note', 'A', '2026/1', pdf, inv);
  perform pg_temp.expect(pg_temp.reg_sql(o, 'credit_note', 'A', '2026/1', today, pdf, inv), 'invoice_duplicate');
  perform pg_temp.expect(pg_temp.reg_sql(o_other, 'credit_note', 'B', '1', today, pdf_other, inv), 'invoice_credit_without_invoice');

  perform pg_temp.expect(format('select public.shop_invoice_void(%L, ''x'')', inv), 'invoice_data_invalid');
  perform pg_temp.expect(format('select public.shop_invoice_void(%L, ''motivo'')', gen_random_uuid()), 'invoice_not_found');
  perform pg_temp.expect(format('select public.shop_invoice_void(%L, ''motivo'')', inv), 'invoice_has_credit_notes');
  perform public.shop_invoice_void(credit, 'nota emitida por engano');
  perform public.shop_invoice_void(inv, 'numero emitido por engano');
  perform pg_temp.expect(format('select public.shop_invoice_void(%L, ''motivo'')', inv), 'invoice_already_void');
  select count(*) into cnt from public.order_status_log where order_id = o and action = 'invoice_voided';
  if cnt <> 2 then raise exception 'void must write order_status_log, got %', cnt; end if;
  select count(*) into cnt from public.shop_orders_without_invoice where order_id = o;
  if cnt <> 1 then raise exception 'a voided invoice returns the order to the queue, got %', cnt; end if;
  perform pg_temp.expect(pg_temp.reg_sql(o, 'credit_note', 'A', '2026/9', today, pdf, inv), 'invoice_credit_without_invoice');
  perform pg_temp.expect(pg_temp.reg_sql(o, 'invoice', 'A', '2026/1', today, pdf), 'invoice_duplicate');
  inv_only_void := pg_temp.reg(o, 'invoice', 'A', '2026/3', pdf);

  perform pg_temp.owner();
  perform pg_temp.expect(format('update public.shop_invoices set voided_at = null, void_reason = null where id = %L', inv), 'shop_record_immutable');
  perform pg_temp.as_role('authenticated', admin_id);

  inv_c := pg_temp.reg(o_c, 'invoice', 'C', '1', pdf_c);
  perform pg_temp.owner();
  update public.orders set status = 'cancelled' where id in (o_c, o_cancel);
  perform pg_temp.as_role('authenticated', admin_id);
  perform pg_temp.reg(o_c, 'credit_note', 'C', '2', pdf_c, inv_c);
  perform pg_temp.expect(pg_temp.reg_sql(o_cancel, 'invoice', 'C', '3', today, pdf_cancel), 'invoice_order_invalid');
  select count(*) into cnt from public.shop_orders_without_invoice where order_id = o_cancel;
  if cnt <> 1 then raise exception 'a cancelled order that was never invoiced stays in the queue (accountant decision), got %', cnt; end if;
  perform pg_temp.expect(format('select public.purge_order_files(%L)', o_c), 'order_files_in_use');
  perform pg_temp.expect(format('select public.remove_order_attachment(%L, ''x'')', pdf_c), 'attachment_in_use');

  perform pg_temp.reg(o_void, 'invoice', 'V', '1', pdf_void);

  perform pg_temp.as_role('service_role');
  if public.shop_order_invoice_ok(o_other) is not true then raise exception 'the gate is inactive by default: every order is ok'; end if;
  perform pg_temp.as_role('authenticated', admin_id);
  perform pg_temp.expect('select public.shop_invoice_gate_set(null, null)', 'setting_invalid');
  perform pg_temp.expect('select public.shop_invoice_gate_set(true, 999999)', 'version_conflict');
  perform public.shop_invoice_gate_set(true, null);
  perform pg_temp.as_role('service_role');
  if public.shop_order_invoice_ok(o_other) is not false then raise exception 'active gate: order without invoice is not ok'; end if;
  if public.shop_order_invoice_ok(o_void) is not true then raise exception 'active gate: order with an active invoice is ok'; end if;
  perform pg_temp.as_role('authenticated', admin_id);
  perform public.shop_invoice_gate_set(false, null);
  perform pg_temp.as_role('service_role');
  if public.shop_order_invoice_ok(o_other) is not true then raise exception 'gate off again: every order is ok'; end if;

  perform pg_temp.owner();
  if (select count(*) from public.role_actions where action_key = 'shop.invoice') <> 0 then
    raise exception 'shop.invoice must not be assigned to any role';
  end if;
end $$;

rollback;
