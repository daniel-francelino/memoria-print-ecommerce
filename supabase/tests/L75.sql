-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L75.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY, superuser)
-- Needs the migrations up to 20270202003200, the seeded PT market, the seeded provider 'gelato', one product variant without a pod link and an
-- approved system admin profile. NOT executed yet.
-- P8-11 (send vs customer cancel) and P8-12 (the send path after the cancel): sequential halves for both orderings. The true race needs two sessions
-- against a disposable database (clean up afterwards):
--   S1: begin; select public.pod_send_claim(<order>, <admin>, false, null); select pg_sleep(5); commit;
--   S2 (started 1 s later): select public.customer_cancel_prepare(<token hash>, <order number>);
--   Expected: S2 waits for the order lock, then answers {"status":"not_eligible"} (the send row left 'pending'); no refund row, due unchanged.
--   Reverse: S1: begin; select public.customer_cancel_prepare(...); select pg_sleep(5); commit;  S2: select public.pod_send_claim(<order>, <admin>, false, null);
--   Expected: S2 waits, then {"status":"blocked","blockers":[...refund_pending, no_payment...]} and no pod_orders row.
--   Settle vs prepare replay (deadlock check): S1: begin; select public.customer_cancel_prepare(...); select pg_sleep(5); commit;  S2:
--   select public.payment_refund_confirm(<refund id>, 'failed');  Expected: no deadlock (both take orders then receivable), S2 waits then restores the due.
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

create function pg_temp.seed_order(p_email text, p_key text, p_var uuid) returns uuid
language plpgsql as $$
declare
  pt uuid := (select id from public.markets where country_code = 'PT');
  var uuid := p_var;
  terms uuid;
  o uuid;
  r uuid;
begin
  select id into terms from public.legal_document_versions where kind = 'terms' and locale = 'pt-BR' and version_label = 'l75-v1';
  if terms is null then
    insert into public.legal_document_versions (kind, locale, version_label, content_hash)
    values ('terms', 'pt-BR', 'l75-v1', repeat('c', 64)) returning id into terms;
  end if;
  insert into public.orders (channel, status, delivery_method, delivery_address)
  values ('site', 'confirmed', 'shipping',
          '{"recipient":"Ana","name":"Ana","line1":"Rua 1","city":"Lisboa","postalCode":"1000-001","country":"PT","phone":"999"}')
  returning id into o;
  insert into public.order_items
    (order_id, line_no, variant_id, sku, product_name, description, offer, supply, unit_price_cents, quantity, approved_at)
  values (o, 1, var, 'L75', 'Print', 'd', 'authorial', 'made_to_order', 1000, 2, now());
  insert into public.receivables (order_id, base_cents) values (o, 2000) returning id into r;
  insert into public.payments
    (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, source, provider, external_ref)
  values (r, 'receipt', 'card', 2000, 2000, current_date, gen_random_uuid(), 'gateway', 'stripe', 'pi_l75_' || replace(o::text, '-', ''));
  insert into public.shop_checkouts
    (market_id, currency, lines, subtotal_cents, shipping_cents, tax_cents, tax_included, total_cents, ship_to,
     customer_email, customer_name, locale, terms_version_id, terms_accepted_at, idempotency_key, expires_at)
  values (pt, 'EUR',
          jsonb_build_array(jsonb_build_object('variantId', gen_random_uuid(), 'sku', 'L75', 'name', 'Print', 'unitCents', 1000,
            'quantity', 2, 'lineCents', 2000, 'priceRowId', gen_random_uuid(), 'priceRevision', 1)),
          2000, 0, 0, true, 2000, '{"name":"Ana","line1":"Rua 1","city":"Lisboa","postalCode":"1000-001","country":"PT"}',
          p_email, 'Ana', 'pt-BR', terms, now(), p_key, now() + interval '31 minutes');
  update public.shop_checkouts set state = 'expired' where idempotency_key = p_key;
  update public.shop_checkouts set state = 'paid', paid_at = now(), order_id = o where idempotency_key = p_key;
  return o;
end $$;


create function pg_temp.number(p_order uuid) returns text language sql as $$ select number from public.orders where id = p_order $$;
create function pg_temp.rid(p_order uuid) returns uuid language sql as $$ select id from public.receivables where order_id = p_order $$;
create function pg_temp.prepare(p_token text, p_order uuid) returns jsonb
language sql as $$ select public.customer_cancel_prepare(pg_temp.h(p_token), pg_temp.number(p_order)) $$;

create function pg_temp.print_ready(p_order uuid, p_var uuid, p_link uuid) returns void
language plpgsql as $$
declare
  att uuid;
begin
  insert into public.order_attachments (order_id, title, storage_key, checksum, mime, size_bytes)
  values (p_order, 'Art', 'l75/att-' || gen_random_uuid()::text, 'l75a', 'image/png', 100) returning id into att;
  insert into public.print_files
    (link_id, variant_id, order_attachment_id, storage_key, source_checksum, spec, spec_hash, mime, size_bytes, width_px, height_px, status)
  values (p_link, p_var, att, 'l75/a.png', repeat('a', 64), '{}', repeat('b', 64), 'image/png', 100, 3000, 2000, 'ready');
end $$;

do $$
declare
  var uuid := (select v.id from public.product_variants v
                where not exists (select 1 from public.pod_variant_links l where l.variant_id = v.id) limit 1);
  admin_id uuid := (select p.id from public.profiles p join public.roles r on r.id = p.role_id
                     where r.key = 'admin' and r.is_system and p.status = 'approved' limit 1);
  mail constant text := 'l75.ana@example.pt';
  acc uuid;
  link uuid;
  oa uuid; ob uuid; oc uuid;
  got jsonb;
  c jsonb;
  fc uuid;
begin
  if var is null or admin_id is null then
    raise exception 'needs one variant without a pod link and an approved admin';
  end if;
  insert into public.customer_accounts (email_norm) values (mail) returning id into acc;
  insert into public.customer_sessions (account_id, token_hash, method, idle_expires_at, expires_at)
  values (acc, pg_temp.h('l75-tok'), 'email_code', now() + interval '1 day', now() + interval '2 days');

  oa := pg_temp.seed_order(mail, 'l75-ka', var);
  ob := pg_temp.seed_order(mail, 'l75-kb', var);
  oc := pg_temp.seed_order(mail, 'l75-kc', var);
  insert into public.pod_variant_links (variant_id, provider, product_uid, status, verified_by, verified_at)
  values (var, 'gelato', 'l75-uid', 'verified', admin_id, now()) returning id into link;
  insert into public.pod_variant_destinations (link_id, country_code, status, evidence, verified_by, verified_at)
  values (link, 'PT', 'verified', 'l75 evidence', admin_id, now());
  perform pg_temp.print_ready(oa, var, link);
  perform pg_temp.print_ready(ob, var, link);
  perform pg_temp.print_ready(oc, var, link);
  update public.markets set state = 'open' where country_code = 'PT';
  update public.pod_providers set active = true where code = 'gelato';
  insert into public.pod_cost_quotes
    (link_id, variant_id, provider, product_uid, country_code, currency, product_cents, shipping_cents, shipment_method, environment, source)
  values (link, var, 'gelato', 'l75-uid', 'PT', 'EUR', 1000, 500, 'l75-standard',
          (select environment from public.pod_providers where code = 'gelato'), 'manual');
  update public.shop_settings set customer_cancellation_enabled = true;

  got := pg_temp.prepare('l75-tok', oa);
  perform pg_temp.ok(got ->> 'status' = 'ok', 'prepare before the send');
  c := public.pod_send_claim(oa, admin_id, false, null);
  perform pg_temp.ok(c ->> 'status' = 'blocked' and (c -> 'blockers') ? 'refund_pending' and (c -> 'blockers') ? 'no_payment',
    'P8-11 prepare first: the send is blocked by refund_pending and no_payment');
  perform pg_temp.ok(not exists (select 1 from public.pod_orders where order_id = oa), 'P8-11 prepare first: no pod_orders row was created');

  c := public.pod_send_claim(ob, admin_id, false, null);
  perform pg_temp.ok(c ->> 'status' = 'claimed', 'fixture: the send claims an eligible paid order');
  got := pg_temp.prepare('l75-tok', ob);
  perform pg_temp.ok(got = '{"status":"not_eligible"}'::jsonb, 'P8-11 send first: prepare refuses once the pod_orders row left pending');
  perform pg_temp.ok((select count(*) = 0 from public.payment_refunds where receivable_id = pg_temp.rid(ob))
                     and public.receivable_due(pg_temp.rid(ob)) = 2000, 'P8-11 send first: no refund row, due unchanged');
  perform pg_temp.ok((select status = 'confirmed' from public.orders where id = ob), 'P8-11 send first: the order is not cancelled');

  got := pg_temp.prepare('l75-tok', oc);
  fc := (got #>> '{refund,refund_id}')::uuid;
  perform public.payment_refund_confirm(fc, 'pending', 're_l75_c');
  perform public.payment_refund_confirm(fc, 'succeeded', 're_l75_c');
  perform pg_temp.ok((select status = 'cancelled' from public.orders where id = oc), 'order cancelled by the settled refund');
  c := public.pod_send_claim(oc, admin_id, false, null);
  perform pg_temp.ok(c ->> 'status' = 'blocked' and (c -> 'blockers') ? 'order_not_open',
    'P8-12 after the cancel the send path is blocked, so createOrder is never reached');
  perform pg_temp.ok(not exists (select 1 from public.pod_orders where order_id = oc and state not in ('canceled', 'superseded')),
    'P8-12 no live pod_orders row after the cancel');
  c := public.pod_send_claim(oc, admin_id, true, 'manual override attempt');
  perform pg_temp.ok(c ->> 'status' = 'blocked', 'P8-12 a manual send is blocked as well');
end $$;

rollback;
