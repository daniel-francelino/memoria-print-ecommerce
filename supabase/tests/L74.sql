-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L74.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY, superuser)
-- Needs the migrations up to 20270202003200, the seeded PT market, one product variant and an approved system admin profile. NOT executed yet.
-- P8-13 (payments rows untouched, refund recorded separately), P8-14 (prepare idempotent: replay returns the same row, second prepare after a
-- failure gets key :2; prepare takes no version, the lock plus the eligibility re-check under the order lock replace the version check),
-- F1 (failed refund after staff cancel_order, succeeded refund with goods in transit or delivered, restore failure, late success) and the
-- tag customer_cancel on the exceptions. The gateway call is not made: payment_refund_confirm stands in for the TS step.
begin;
alter table public.shop_checkouts disable trigger shop_checkouts_a_account_trg;

create function pg_temp.h(p_text text) returns bytea language sql as $$ select sha256(convert_to(p_text, 'UTF8')) $$;

create function pg_temp.ok(p_ok boolean, p_what text) returns void
language plpgsql as $$
begin
  if p_ok is not true then
    raise exception 'assertion failed: %', p_what;
  end if;
end $$;

create function pg_temp.raises(p_sql text, p_what text) returns void
language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    return;
  end;
  raise exception 'expected an error: %', p_what;
end $$;

create function pg_temp.seed_order(p_email text, p_key text) returns uuid
language plpgsql as $$
declare
  pt uuid := (select id from public.markets where country_code = 'PT');
  var uuid := (select id from public.product_variants limit 1);
  terms uuid;
  o uuid;
  r uuid;
begin
  select id into terms from public.legal_document_versions where kind = 'terms' and locale = 'pt-BR' and version_label = 'l74-v1';
  if terms is null then
    insert into public.legal_document_versions (kind, locale, version_label, content_hash)
    values ('terms', 'pt-BR', 'l74-v1', repeat('c', 64)) returning id into terms;
  end if;
  insert into public.orders (channel, status, delivery_method, delivery_address)
  values ('site', 'confirmed', 'shipping',
          '{"recipient":"Ana","name":"Ana","line1":"Rua 1","city":"Lisboa","postalCode":"1000-001","country":"PT"}')
  returning id into o;
  insert into public.order_items
    (order_id, line_no, variant_id, sku, product_name, description, offer, supply, unit_price_cents, quantity, approved_at)
  values (o, 1, var, 'L74', 'Print', 'd', 'authorial', 'made_to_order', 1000, 2, now());
  insert into public.receivables (order_id, base_cents) values (o, 2000) returning id into r;
  insert into public.payments
    (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, source, provider, external_ref)
  values (r, 'receipt', 'card', 2000, 2000, current_date, gen_random_uuid(), 'gateway', 'stripe', 'pi_l74_' || replace(o::text, '-', ''));
  insert into public.shop_checkouts
    (market_id, currency, lines, subtotal_cents, shipping_cents, tax_cents, tax_included, total_cents, ship_to,
     customer_email, customer_name, locale, terms_version_id, terms_accepted_at, idempotency_key, expires_at)
  values (pt, 'EUR',
          jsonb_build_array(jsonb_build_object('variantId', gen_random_uuid(), 'sku', 'L74', 'name', 'Print', 'unitCents', 1000,
            'quantity', 2, 'lineCents', 2000, 'priceRowId', gen_random_uuid(), 'priceRevision', 1)),
          2000, 0, 0, true, 2000, '{"name":"Ana","line1":"Rua 1","city":"Lisboa","postalCode":"1000-001","country":"PT"}',
          p_email, 'Ana', 'pt-BR', terms, now(), p_key, now() + interval '31 minutes');
  update public.shop_checkouts set state = 'expired' where idempotency_key = p_key;
  update public.shop_checkouts set state = 'paid', paid_at = now(), order_id = o where idempotency_key = p_key;
  return o;
end $$;

create function pg_temp.number(p_order uuid) returns text language sql as $$ select number from public.orders where id = p_order $$;
create function pg_temp.rid(p_order uuid) returns uuid language sql as $$ select id from public.receivables where order_id = p_order $$;
create function pg_temp.due(p_order uuid) returns bigint language sql as $$ select public.receivable_due(pg_temp.rid(p_order)) $$;
create function pg_temp.prepare(p_token text, p_order uuid) returns jsonb
language sql as $$ select public.customer_cancel_prepare(pg_temp.h(p_token), pg_temp.number(p_order)) $$;
create function pg_temp.refund_of(p_prepared jsonb) returns uuid language sql as $$ select (p_prepared #>> '{refund,refund_id}')::uuid $$;
create function pg_temp.payments_digest(p_order uuid) returns text
language sql as $$
  select coalesce(md5(string_agg(id::text || ':' || kind || ':' || amount_cents || ':' || effect_cents || ':' || coalesce(external_ref, ''),
                                 ',' order by id)), '')
    from public.payments where receivable_id = pg_temp.rid(p_order) and kind = 'receipt'
$$;
create function pg_temp.tagged(p_dedupe text) returns boolean
language sql as $$
  select exists (select 1 from public.payment_exceptions e
                  where e.dedupe_key = public.payment_dedupe_key(p_dedupe) and e.state = 'open' and e.details ->> 'tag' = 'customer_cancel')
$$;

do $$
declare
  admin_id uuid := (select p.id from public.profiles p join public.roles r on r.id = p.role_id
                     where r.key = 'admin' and r.is_system and p.status = 'approved' limit 1);
  mail constant text := 'l74.ana@example.pt';
  acc uuid;
  other uuid;
  o1 uuid; o2 uuid; o3 uuid; o4 uuid; o5 uuid; o6 uuid;
  got jsonb;
  got2 jsonb;
  f1 uuid; f2 uuid; f3 uuid; f4 uuid; f5 uuid; f6 uuid;
  digest text;
  n int;
  rcv uuid;
begin
  if admin_id is null then raise exception 'needs an approved system admin profile'; end if;
  update public.markets set state = 'open' where country_code = 'PT';
  insert into public.customer_accounts (email_norm) values (mail) returning id into acc;
  insert into public.customer_sessions (account_id, token_hash, method, idle_expires_at, expires_at)
  values (acc, pg_temp.h('l74-tok'), 'email_code', now() + interval '1 day', now() + interval '2 days');
  insert into public.customer_accounts (email_norm) values ('l74.bia@example.pt') returning id into other;
  insert into public.customer_sessions (account_id, token_hash, method, idle_expires_at, expires_at)
  values (other, pg_temp.h('l74-tok-other'), 'email_code', now() + interval '1 day', now() + interval '2 days');

  o1 := pg_temp.seed_order(mail, 'l74-k1');
  o2 := pg_temp.seed_order(mail, 'l74-k2');
  o3 := pg_temp.seed_order(mail, 'l74-k3');
  o4 := pg_temp.seed_order(mail, 'l74-k4');
  o5 := pg_temp.seed_order(mail, 'l74-k5');
  o6 := pg_temp.seed_order(mail, 'l74-k6');

  perform pg_temp.ok(not (select customer_cancellation_enabled from public.shop_settings), 'default OFF');
  got := pg_temp.prepare('l74-tok', o1);
  perform pg_temp.ok(got = '{"status":"not_eligible"}'::jsonb, 'setting OFF answers not_eligible');
  perform pg_temp.ok((select count(*) = 0 from public.payment_refunds where receivable_id = pg_temp.rid(o1)) and pg_temp.due(o1) = 2000,
    'setting OFF changes nothing');

  update public.shop_settings set customer_cancellation_enabled = true;

  got := pg_temp.prepare('l74-tok-other', o1);
  got2 := public.customer_cancel_prepare(pg_temp.h('l74-tok'), 'NOPE-0');
  perform pg_temp.ok(got = '{"status":"not_eligible"}'::jsonb and got2 = got, 'foreign order and unknown order answer identically');
  perform pg_temp.ok(public.customer_order_cancel_state(pg_temp.h('l74-tok'), pg_temp.number(o1)) = '{"status":"ok","eligible":true}'::jsonb,
    'state: eligible for the owner');

  digest := pg_temp.payments_digest(o1);
  got := pg_temp.prepare('l74-tok', o1);
  f1 := pg_temp.refund_of(got);
  perform pg_temp.ok(got ->> 'status' = 'ok' and (got ->> 'replay')::boolean is false, 'P8-14 first prepare is not a replay');
  perform pg_temp.ok((select state = 'requested' and requested_by is null and amount_cents = 2000 and currency = 'EUR'
                             and idempotency_key = 'refund:customer_cancel:' || o1::text || ':1'
                        from public.payment_refunds where id = f1), 'P8-14 refund requested, full amount, key :1, requested_by null');
  perform pg_temp.ok(pg_temp.due(o1) = 0, 'DI-31: due lowered to 0 in the same transaction');
  perform pg_temp.ok(pg_temp.payments_digest(o1) = digest, 'P8-13 receipt rows untouched by prepare');
  perform pg_temp.ok((select count(*) = 0 from public.payments where receivable_id = pg_temp.rid(o1) and kind in ('refund', 'reversal')),
    'P8-13 no refund payment before the gateway confirms');
  perform pg_temp.raises(format('update public.payments set amount_cents = 1 where receivable_id = %L', pg_temp.rid(o1)),
    'P8-13 payments are immutable');
  perform pg_temp.raises(format('delete from public.payments where receivable_id = %L', pg_temp.rid(o1)), 'P8-13 payments cannot be deleted');

  got2 := pg_temp.prepare('l74-tok', o1);
  perform pg_temp.ok((got2 ->> 'replay')::boolean is true and pg_temp.refund_of(got2) = f1, 'P8-14 repeat returns the same row as replay');
  perform pg_temp.ok((select count(*) = 1 from public.payment_refunds where receivable_id = pg_temp.rid(o1)), 'P8-14 still one refund row');
  perform pg_temp.ok(public.customer_order_cancel_state(pg_temp.h('l74-tok'), pg_temp.number(o1)) ->> 'eligible' = 'false',
    'state: not eligible while a refund is live');

  perform public.payment_refund_confirm(f1, 'failed');
  perform pg_temp.ok(pg_temp.due(o1) = 2000 and (select status = 'confirmed' from public.orders where id = o1),
    'failed refund restores the due and keeps the order open');
  perform pg_temp.ok(pg_temp.payments_digest(o1) = digest, 'P8-13 receipt rows untouched after a failed refund');
  got := pg_temp.prepare('l74-tok', o1);
  perform pg_temp.ok((got ->> 'replay')::boolean is false and (got #>> '{refund,idempotency_key}') = 'refund:customer_cancel:' || o1::text || ':2'
                     and pg_temp.refund_of(got) <> f1, 'P8-14 second prepare after the failure gets key :2 and a new row');
  f2 := pg_temp.refund_of(got);
  perform public.payment_refund_confirm(f2, 'pending', 're_l74_1');
  got := public.payment_refund_confirm(f2, 'succeeded', 're_l74_1');
  perform pg_temp.ok(got ->> 'result' = 'succeeded' and (got ->> 'payment_id') is not null, 'refund succeeded with the ledger refund row');
  perform pg_temp.ok((select count(*) = 1 from public.payments where receivable_id = pg_temp.rid(o1) and kind = 'refund' and amount_cents = 2000
                             and original_id = (select original_payment_id from public.payment_refunds where id = f2)),
    'P8-13 the refund is a separate payments row pointing at the receipt');
  perform pg_temp.ok(pg_temp.payments_digest(o1) = digest, 'P8-13 receipt rows untouched after the refund');
  perform pg_temp.ok((select status = 'cancelled' and cancel_reason = 'Cancelamento pelo cliente' from public.orders where id = o1)
                     and (select bool_and(quantity_cancelled = quantity) from public.order_items where order_id = o1), 'order cancelled, lines cancelled');
  perform pg_temp.ok((select count(*) = 1 from public.order_status_log where order_id = o1 and action = 'cancelled' and reason = 'customer_cancel'),
    'one cancelled log row');
  got := public.payment_refund_confirm(f2, 'succeeded', 're_l74_1');
  perform pg_temp.ok(got ->> 'result' = 'duplicate'
                     and (select count(*) = 1 from public.order_status_log where order_id = o1 and action = 'cancelled'), 'replayed settle is a no-op');
  perform pg_temp.ok(pg_temp.prepare('l74-tok', o1) = '{"status":"not_eligible"}'::jsonb, 'cancelled order is not eligible');

  got := pg_temp.prepare('l74-tok', o2);
  f3 := pg_temp.refund_of(got);
  perform set_config('request.jwt.claims', json_build_object('sub', admin_id::text, 'role', 'authenticated')::text, true);
  perform public.cancel_order(o2, 'staff cancel during refund', null);
  perform set_config('request.jwt.claims', '{}', true);
  perform public.payment_refund_confirm(f3, 'failed');
  perform pg_temp.ok(pg_temp.due(o2) = 0, 'F1 failed refund after staff cancel does not restore the due');
  perform pg_temp.ok(pg_temp.tagged('customer_cancel_refund_failed:' || f3), 'F1 tagged exception opened so the refund owed stays visible');
  perform pg_temp.ok(public.payment_receivable_money_open(pg_temp.rid(o2)), 'F1 the receivable is flagged open for money');
  perform pg_temp.ok((select status = 'cancelled' from public.orders where id = o2), 'F1 order stays cancelled');

  got := pg_temp.prepare('l74-tok', o3);
  f4 := pg_temp.refund_of(got);
  update public.order_items set quantity_prepared = quantity, quantity_shipped = 1 where order_id = o3;
  perform public.payment_refund_confirm(f4, 'pending', 're_l74_3');
  got := public.payment_refund_confirm(f4, 'succeeded', 're_l74_3');
  perform pg_temp.ok((select state = 'succeeded' and payment_id is not null from public.payment_refunds where id = f4),
    'F1 in transit: refund stays recorded');
  perform pg_temp.ok((select status = 'confirmed' from public.orders where id = o3)
                     and (select quantity_cancelled = 0 and quantity_shipped = 1 from public.order_items where order_id = o3),
    'F1 in transit: order and shipped quantities untouched');
  perform pg_temp.ok(pg_temp.tagged('customer_cancel_refund_succeeded:' || f4), 'F1 in transit: tagged exception opened');

  got := pg_temp.prepare('l74-tok', o4);
  f5 := pg_temp.refund_of(got);
  update public.order_items set quantity_prepared = quantity, quantity_shipped = 1, quantity_delivered = 1 where order_id = o4;
  perform public.payment_refund_confirm(f5, 'pending', 're_l74_4');
  perform public.payment_refund_confirm(f5, 'succeeded', 're_l74_4');
  perform pg_temp.ok((select status = 'completed' from public.orders where id = o4)
                     and (select quantity_cancelled = 1 and quantity_delivered = 1 from public.order_items where order_id = o4),
    'F1 delivered: remainder cancelled and the order completes, like cancel_order');
  perform pg_temp.ok((select count(*) = 1 from public.order_status_log where order_id = o4 and action = 'remainder_cancelled'),
    'F1 delivered: remainder_cancelled log row');
  perform pg_temp.ok(pg_temp.tagged('customer_cancel_refund_succeeded:' || f5), 'F1 delivered: tagged exception opened');

  got := pg_temp.prepare('l74-tok', o5);
  f6 := pg_temp.refund_of(got);
  rcv := pg_temp.rid(o5);
  perform public.payment_exception_open('unknown_event', null, null, 'l74-block:' || o5,
    jsonb_build_object('reason', 'l74_block', 'receivable_id', rcv));
  perform public.payment_refund_confirm(f6, 'failed');
  perform pg_temp.ok(pg_temp.due(o5) = 0 and (select state = 'failed' from public.payment_refunds where id = f6),
    'restore failure: the settle commits, the due stays 0');
  perform pg_temp.ok(pg_temp.tagged('customer_cancel_due:' || f6), 'restore failure: exception customer_cancel_due:<id> opened and tagged');

  got := pg_temp.prepare('l74-tok', o6);
  n := (select count(*) from public.payment_exceptions where state = 'open' and details ->> 'tag' = 'customer_cancel');
  f6 := pg_temp.refund_of(got);
  perform public.payment_refund_confirm(f6, 'failed');
  got := public.payment_refund_confirm(f6, 'succeeded', 're_l74_late');
  perform pg_temp.ok(got ->> 'result' = 'succeeded_after_failed', 'late success is reported as succeeded_after_failed');
  perform pg_temp.ok((select status = 'confirmed' from public.orders where id = o6), 'late success: the order stays open');
  perform pg_temp.ok(pg_temp.due(o6) = 2000, 'late success: the due stays restored');
  perform pg_temp.ok((select count(*) = 1 from public.payments where receivable_id = pg_temp.rid(o6) and kind = 'refund'),
    'late success: the ledger refund is posted');
  perform pg_temp.ok(exists (select 1 from public.payment_exceptions e
                              where e.dedupe_key = 'refund_after_failed:' || f6 and e.kind = 'refund_without_payment' and e.state = 'open'
                                and e.details ->> 'tag' = 'customer_cancel' and e.details ->> 'order_id' = o6::text),
    'F3 late success exception is tagged customer_cancel');
  perform pg_temp.ok((select count(*) from public.payment_exceptions where state = 'open' and details ->> 'tag' = 'customer_cancel') = n + 1,
    'only the tagged late-success exception was added');

end $$;

rollback;
