-- Usage: docker exec -i supabase_db_memoria-print psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 < supabase/tests/L116.sql   (rolls back; ISOLATED/LOCAL DATABASE ONLY, superuser)
-- Needs migrations up to 20270223001500 (the seeded PT market and one product variant).
-- Covers: pay-again e-mail job enqueued 1 hour after an awaiting order of an account checkout (payload, run_at, dedupe), nothing for guest checkouts,
-- invalid e-mails and non-awaiting inserts, no second job, shop_payment_reminder_live (awaiting, paid, expired, closed checkout), ACL.
begin;
alter table public.shop_checkouts disable trigger shop_checkouts_a_account_trg;

create function pg_temp.ok(p_ok boolean, p_what text) returns void
language plpgsql as $$
begin
  if p_ok is not true then
    raise exception 'assertion failed: %', p_what;
  end if;
end $$;

create function pg_temp.mkc(p_account uuid, p_email text, p_expires interval default interval '2 hours') returns uuid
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
    values ('terms', 'pt-PT', 'l116-' || substr(md5(random()::text), 1, 8), repeat('a', 64)) returning id into terms;
  end if;
  insert into public.shop_checkouts (market_id, currency, lines, subtotal_cents, shipping_cents, tax_cents, tax_included,
      total_cents, ship_to, customer_email, customer_name, locale, terms_version_id, terms_accepted_at, idempotency_key, expires_at, account_id)
    values (pt, 'EUR', jsonb_build_array(jsonb_build_object('variantId', (select id from public.product_variants order by id limit 1), 'sku', 'S1', 'name', 'Print', 'unitCents', 1500,
              'quantity', 1, 'lineCents', 1500, 'priceRowId', gen_random_uuid(), 'priceRevision', 1)), 1500, 0, 0, true, 1500,
      '{"name":"Ana","line1":"Rua 1","city":"Lisboa","postalCode":"1000-001","country":"PT"}'::jsonb,
      p_email, 'Ana', 'pt-PT', terms, now(), 'l116-' || gen_random_uuid(), now() + p_expires, p_account)
    returning id into v;
  return v;
end $$;

create function pg_temp.force(p_sql text) returns void
language plpgsql as $$
begin
  perform set_config('session_replication_role', 'replica', true);
  execute p_sql;
  perform set_config('session_replication_role', 'origin', true);
end $$;

create function pg_temp.mko(p_checkout uuid) returns uuid
language plpgsql as $$
declare
  v uuid;
begin
  insert into public.orders (status, channel, payment_terms, currency, delivery_method, checkout_id)
  values ('awaiting_payment', 'site', 'prepaid', 'EUR', 'shipping', p_checkout) returning id into v;
  return v;
end $$;

do $$
declare
  acct uuid;
  c_ok uuid; c_guest uuid; c_bad uuid; c_exp uuid; c_paid uuid;
  o_ok uuid; o_guest uuid; o_bad uuid; o_exp uuid; o_paid uuid;
  j public.jobs;
  v_code text;
begin
  insert into public.customer_accounts (email_norm) values ('l116@example.pt') returning id into acct;

  c_ok := pg_temp.mkc(acct, 'L116@Example.pt');
  o_ok := pg_temp.mko(c_ok);
  select public_code into v_code from public.orders where id = o_ok;
  select * into j from public.jobs where dedupe_key = 'email.send:payment_reminder:' || o_ok::text;
  perform pg_temp.ok(found, 'job enqueued for account awaiting order');
  perform pg_temp.ok(j.kind = 'email.send' and j.max_attempts = 5, 'email.send kind, five attempts');
  perform pg_temp.ok(j.run_at between now() + interval '59 minutes' and now() + interval '61 minutes', 'runs one hour after creation');
  perform pg_temp.ok(j.payload ->> 'template' = 'payment_reminder' and j.payload ->> 'to' = 'l116@example.pt'
                     and j.payload ->> 'locale' = 'pt-PT' and j.payload ->> 'orderCode' = v_code
                     and j.payload ->> 'checkoutId' = c_ok::text and (j.payload ->> 'totalCents')::int = 1500
                     and j.payload ->> 'currency' = 'EUR', 'payload fields');
  perform pg_temp.ok(j.payload ? 'orderNumber' is false, 'payload has no order number key');
  perform pg_temp.ok((select count(*) from public.jobs where dedupe_key like 'email.send:payment_reminder:' || o_ok::text || '%') = 1, 'single job');

  update public.orders set notes = 'touch' where id = o_ok;
  perform pg_temp.ok((select count(*) from public.jobs where dedupe_key = 'email.send:payment_reminder:' || o_ok::text) = 1, 'update enqueues nothing');

  c_guest := pg_temp.mkc(null, 'guest@example.pt');
  o_guest := pg_temp.mko(c_guest);
  perform pg_temp.ok(not exists (select 1 from public.jobs where dedupe_key = 'email.send:payment_reminder:' || o_guest::text), 'guest checkout: no job');

  c_bad := pg_temp.mkc(acct, 'a@b');
  o_bad := pg_temp.mko(c_bad);
  perform pg_temp.ok(not exists (select 1 from public.jobs where dedupe_key = 'email.send:payment_reminder:' || o_bad::text), 'invalid e-mail: no job');

  perform pg_temp.ok(public.shop_payment_reminder_live(c_ok) is true, 'live while awaiting');
  perform pg_temp.ok(public.shop_payment_reminder_live(c_guest) is false, 'not live without account');
  perform pg_temp.ok(public.shop_payment_reminder_live(gen_random_uuid()) is false, 'unknown checkout not live');

  c_exp := pg_temp.mkc(acct, 'l116@example.pt');
  o_exp := pg_temp.mko(c_exp);
  perform pg_temp.force(format($q$update public.shop_checkouts set created_at = now() - interval '2 hours', updated_at = now() - interval '2 hours', expires_at = now() - interval '1 minute' where id = %L$q$, c_exp));
  perform pg_temp.ok(public.shop_payment_reminder_live(c_exp) is false, 'expired checkout not live');

  update public.orders set status = 'expired', cancelled_at = now(), cancel_reason = 'payment_expired' where id = o_ok;
  perform pg_temp.ok(public.shop_payment_reminder_live(c_ok) is false, 'expired order not live');

  c_paid := pg_temp.mkc(acct, 'l116@example.pt');
  o_paid := pg_temp.mko(c_paid);
  perform pg_temp.ok(public.shop_payment_reminder_live(c_paid) is true, 'live again for a fresh order');
  perform pg_temp.force(format($q$update public.shop_checkouts set state = 'processing' where id = %L$q$, c_paid));
  perform pg_temp.ok(public.shop_payment_reminder_live(c_paid) is false, 'payment in flight not live');

  insert into public.orders (status, channel, currency) values ('draft', 'direct', 'EUR');
  perform pg_temp.ok((select count(*) from public.jobs where dedupe_key like 'email.send:payment_reminder:%') = 3, 'only awaiting orders of accounts enqueue');

  perform pg_temp.ok(not has_function_privilege('anon', 'public.shop_payment_reminder_live(uuid)', 'execute')
                     and not has_function_privilege('authenticated', 'public.shop_payment_reminder_live(uuid)', 'execute')
                     and has_function_privilege('service_role', 'public.shop_payment_reminder_live(uuid)', 'execute'), 'live ACL');
  perform pg_temp.ok(not has_function_privilege('service_role', 'public.shop_email_enqueue_at(text, jsonb, timestamptz)', 'execute'), 'enqueue_at internal');
end $$;

rollback;
