-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L28.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY)
-- Needs the migrations up to 20270102000100, an approved system admin profile, the seeded PT market and two product variants.
-- It opens PT as a pilot inside the transaction (rolled back). Every expectation compares the exact error code.
begin;
alter table public.shop_checkouts disable trigger shop_checkouts_a_account_trg;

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

create function pg_temp.lines(p_variant uuid, p_qty int, p_unit int) returns jsonb
language sql as $$
  select jsonb_build_array(jsonb_build_object('variantId', p_variant, 'sku', 'S1', 'name', 'Print',
    'unitCents', p_unit, 'quantity', p_qty, 'lineCents', p_unit * p_qty, 'priceRowId', gen_random_uuid(), 'priceRevision', 1))
$$;

create function pg_temp.co_sql(
  p_market uuid, p_terms uuid, p_idem text, p_lines jsonb, p_subtotal bigint default 3000, p_total bigint default 3500,
  p_currency text default 'EUR', p_locale text default 'pt-PT', p_minutes int default 31, p_cart uuid default null,
  p_country text default 'PT', p_accepted text default 'now()', p_rate uuid default null
) returns text
language sql as $$
  select format($f$insert into public.shop_checkouts (cart_id, market_id, currency, lines, subtotal_cents, shipping_cents,
      tax_cents, tax_included, total_cents, ship_to, customer_email, customer_name, locale, terms_version_id,
      terms_accepted_at, idempotency_key, expires_at, shipping_rate_id)
    values (%L, %L, %L, %L::jsonb, %s, 500, 0, true, %s, jsonb_build_object('line1', 'Rua A', 'country', %L), 'a@b.pt', 'Ana',
      %L, %L, %s, %L, now() + make_interval(mins => %s), %L) returning id$f$,
    p_cart, p_market, p_currency, p_lines, p_subtotal, p_total, p_country, p_locale, p_terms, p_accepted, p_idem, p_minutes, p_rate)
$$;

create function pg_temp.co(p_market uuid, p_terms uuid, p_idem text, p_cart uuid default null) returns uuid
language plpgsql as $$
declare
  v uuid;
begin
  execute pg_temp.co_sql(p_market, p_terms, p_idem, pg_temp.lines((select id from public.product_variants order by id limit 1), 2, 1500),
    p_cart => p_cart) into v;
  return v;
end $$;

create function pg_temp.sess_sql(p_checkout uuid, p_amount bigint, p_key text) returns text
language sql as $$
  select format($f$insert into public.payment_sessions (provider, kind, checkout_id, amount_cents, currency, expires_at, idempotency_key)
    values ('stripe', 'checkout', %L, %s, 'EUR', now() + interval '31 minutes', %L)$f$, p_checkout, p_amount, p_key)
$$;

do $$
declare
  pt uuid;
  v1 uuid;
  v2 uuid;
  terms uuid;
  terms_en uuid;
  cart uuid;
  co uuid;
  co2 uuid;
  co3 uuid;
  co4 uuid;
  ord uuid;
  ord2 uuid;
  r jsonb;
  s public.shop_settings;
  n int;
  t text;
  rate_other uuid;
begin
  select id into pt from public.markets where country_code = 'PT';
  perform pg_temp.ok(pt is not null, 'PT market exists');
  select id into v1 from public.product_variants order by id limit 1;
  select id into v2 from public.product_variants order by id offset 1 limit 1;
  perform pg_temp.ok(v1 is not null and v2 is not null, 'two variants exist');

  -- Settings -----------------------------------------------------------------------------------------------------
  select * into s from public.shop_settings;
  perform pg_temp.ok(s.store_paused = false and s.max_quantity_per_item = 10 and s.max_cart_lines = 20
    and s.checkout_ttl_minutes = 45 and s.weekly_order_cap_default = 10 and not s.weekly_order_cap_active and s.daily_order_cap is null and s.weekly_order_cap is null
    and s.checkout_retention_days = 30 and not s.checkout_retention_active and s.pii_retention_days is null
    and not s.pod_auto_send and s.version = 1, 'seeds: DI-12, DI-14, DI-16, DI-29, DI-33');
  perform pg_temp.expect($q$insert into public.shop_settings (singleton) values (false)$q$, 'shop_settings_singleton_check');
  perform pg_temp.expect($q$update public.shop_settings set checkout_ttl_minutes = 30$q$, 'shop_settings_checkout_ttl_minutes_check');
  perform pg_temp.expect($q$update public.shop_settings set max_cart_lines = 21$q$, 'shop_settings_max_cart_lines_check');
  perform pg_temp.expect($q$delete from public.shop_settings$q$, 'shop_record_immutable');
  perform pg_temp.expect($q$truncate public.shop_settings$q$, 'shop_record_immutable');

  perform set_config('request.jwt.claims', '{}', true);
  perform pg_temp.expect($q$select public.shop_settings_set('{"store_paused":true}'::jsonb, 1)$q$, 'forbidden');
  perform pg_temp.expect($q$select public.legal_document_publish('terms', 'pt-PT', 'v1', repeat('a', 64), null)$q$, 'forbidden');
  perform set_config('request.jwt.claims',
    json_build_object('sub', (select p.id::text from public.profiles p join public.roles ro on ro.id = p.role_id
                               where ro.key = 'admin' and ro.is_system and p.status = 'approved' limit 1),
                      'role', 'authenticated')::text, true);
  perform pg_temp.expect($q$select public.shop_settings_set('{"store_paused":true}'::jsonb, 99)$q$, 'version_conflict');
  perform pg_temp.expect($q$select public.shop_settings_set('{}'::jsonb, 1)$q$, 'setting_invalid');
  perform pg_temp.expect($q$select public.shop_settings_set('{"unknown":1}'::jsonb, 1)$q$, 'setting_invalid');
  perform pg_temp.expect($q$select public.shop_settings_set('{"checkout_ttl_minutes":30}'::jsonb, 1)$q$, 'setting_invalid');
  perform pg_temp.expect($q$select public.shop_settings_set('{"max_quantity_per_item":"x"}'::jsonb, 1)$q$, 'setting_invalid');
  perform pg_temp.expect($q$select public.shop_settings_set('{"max_quantity_per_item":null}'::jsonb, 1)$q$, 'setting_invalid');
  perform pg_temp.ok((select version = 1 and max_quantity_per_item = 10 from public.shop_settings), 'failed patches change nothing');
  perform public.shop_settings_set('{"pii_retention_days":365,"max_quantity_per_item":5}'::jsonb, 1);
  perform pg_temp.ok((select version = 2 and pii_retention_days = 365 and max_quantity_per_item = 5 and updated_by is not null
                        from public.shop_settings), 'patch applies, bumps version, records the actor');
  perform public.shop_settings_set('{"pii_retention_days":null,"max_quantity_per_item":10}'::jsonb, null);
  perform pg_temp.ok((select pii_retention_days is null and max_quantity_per_item = 10 and version = 3 from public.shop_settings),
    'null clears a nullable setting; null version skips the lock');

  -- Legal versions -----------------------------------------------------------------------------------------------
  terms := public.legal_document_publish('terms', 'pt-PT', 'v1', repeat('a', 64), 'cms:terms');
  terms_en := public.legal_document_publish('terms', 'en', 'v1', repeat('b', 64), null);
  perform pg_temp.expect($q$select public.legal_document_publish('terms', 'pt-PT', 'v1', repeat('c', 64), null)$q$, 'legal_version_duplicate');
  perform pg_temp.expect($q$select public.legal_document_publish('terms', 'pt-PT', 'v2', repeat('A', 64), null)$q$, 'legal_version_invalid');
  perform pg_temp.expect($q$select public.legal_document_publish('cookies', 'pt-PT', 'v2', repeat('a', 64), null)$q$, 'legal_version_invalid');
  perform pg_temp.expect($q$select public.legal_document_publish('terms', 'pt-pt', 'v2', repeat('a', 64), null)$q$, 'legal_version_invalid');
  perform pg_temp.expect($q$select public.legal_document_publish('terms', 'PT', 'v2', repeat('a', 64), null)$q$, 'legal_version_invalid');
  perform pg_temp.expect($q$select public.legal_document_publish('terms', 'pt-PT', 'v2', ' ' || repeat('a', 64), null)$q$, 'legal_version_invalid');
  perform pg_temp.ok(not exists (select 1 from public.legal_document_versions where version_label = 'v2'), 'rejected publications leave no row');
  perform pg_temp.expect($q$select public.legal_document_publish('terms', 'pt-PT', 'v3', null, null)$q$, 'legal_version_invalid');
  perform pg_temp.expect(format($f$update public.legal_document_versions set content_hash = repeat('d', 64) where id = %L$f$, terms), 'shop_record_immutable');
  perform pg_temp.expect(format($f$delete from public.legal_document_versions where id = %L$f$, terms), 'shop_record_immutable');
  perform pg_temp.expect($q$truncate public.legal_document_versions$q$, 'shop_record_immutable');

  -- Carts --------------------------------------------------------------------------------------------------------
  update public.markets set state = 'pilot' where id = pt;
  perform pg_temp.expect(format($f$insert into public.shop_carts (token_hash, market_id, country_code, expires_at)
    values (decode(repeat('01', 32), 'hex'), %L, 'ES', now() + interval '1 day')$f$, pt), 'cart_market_mismatch');
  perform pg_temp.expect(format($f$insert into public.shop_carts (token_hash, market_id, country_code, expires_at)
    values (decode('0102', 'hex'), %L, 'PT', now() + interval '1 day')$f$, pt), 'shop_carts_token_hash_check');
  insert into public.shop_carts (token_hash, market_id, country_code, expires_at)
    values (decode(repeat('01', 32), 'hex'), pt, 'PT', now() + interval '1 day') returning id into cart;
  perform pg_temp.expect(format($f$insert into public.shop_carts (token_hash, market_id, country_code, expires_at)
    values (decode(repeat('01', 32), 'hex'), %L, 'PT', now() + interval '1 day')$f$, pt), 'shop_carts_token_hash_uniq');
  perform pg_temp.expect(format($f$update public.shop_carts set token_hash = decode(repeat('02', 32), 'hex') where id = %L$f$, cart), 'cart_immutable');
  perform pg_temp.expect(format($f$update public.shop_carts set id = gen_random_uuid() where id = %L$f$, cart), 'cart_immutable');

  insert into public.shop_cart_items (cart_id, variant_id, quantity, added_price_cents, added_price_revision)
    values (cart, v1, 10, 1500, 1);
  perform pg_temp.expect(format($f$update public.shop_cart_items set quantity = 11 where cart_id = %L$f$, cart), 'cart_quantity_too_large');
  perform pg_temp.expect(format($f$update public.shop_cart_items set variant_id = %L where cart_id = %L$f$, v2, cart), 'cart_immutable');
  perform pg_temp.expect(format($f$insert into public.shop_cart_items (cart_id, variant_id, quantity, added_price_cents, added_price_revision)
    values (%L, %L, 1, 1500, 1)$f$, cart, v1), 'duplicate key value violates unique constraint "shop_cart_items_pkey"');
  perform pg_temp.expect(format($f$insert into public.shop_cart_items (cart_id, variant_id, quantity, added_price_cents, added_price_revision)
    values (%L, %L, 1, 0, 1)$f$, cart, v2), 'shop_cart_items_added_price_cents_check');
  perform pg_temp.expect(format($f$insert into public.shop_cart_items (cart_id, variant_id, quantity, added_price_cents, added_price_revision)
    values (%L, %L, 1, 1500, 1)$f$, gen_random_uuid(), v2), 'cart_not_found');
  update public.shop_settings set max_cart_lines = 1;
  perform pg_temp.expect(format($f$insert into public.shop_cart_items (cart_id, variant_id, quantity, added_price_cents, added_price_revision)
    values (%L, %L, 1, 1500, 1)$f$, cart, v2), 'cart_too_many_lines');
  update public.shop_settings set max_cart_lines = 20;
  update public.shop_cart_items set quantity = 3 where cart_id = cart;
  perform pg_temp.ok((select quantity = 3 from public.shop_cart_items where cart_id = cart), 'within the limits an item updates');

  -- Checkouts: insert guard --------------------------------------------------------------------------------------
  perform pg_temp.expect(pg_temp.co_sql(pt, terms, 'l28-sub', pg_temp.lines(v1, 2, 1500), 3001, 3501), 'checkout_lines_invalid');
  perform pg_temp.expect(pg_temp.co_sql(pt, terms, 'l28-line-sum',
    jsonb_build_array(jsonb_build_object('variantId', v1, 'sku', 'S', 'name', 'P', 'unitCents', 1500, 'quantity', 2,
      'lineCents', 2999, 'priceRowId', gen_random_uuid(), 'priceRevision', 1))), 'checkout_lines_invalid');
  perform pg_temp.expect(pg_temp.co_sql(pt, terms, 'l28-qty', pg_temp.lines(v1, 11, 100), 1100, 1600), 'checkout_lines_invalid');
  perform pg_temp.expect(pg_temp.co_sql(pt, terms, 'l28-empty', '[]'::jsonb), 'checkout_lines_invalid');
  perform pg_temp.expect(pg_temp.co_sql(pt, terms, 'l28-total', pg_temp.lines(v1, 2, 1500), 3000, 3400), 'shop_checkouts_total_sum_check');
  perform pg_temp.expect(pg_temp.co_sql(pt, terms, 'l28-cur', pg_temp.lines(v1, 2, 1500), p_currency => 'GBP'), 'currency_not_released');
  perform pg_temp.expect(pg_temp.co_sql(pt, terms_en, 'l28-lang', pg_temp.lines(v1, 2, 1500)), 'legal_version_invalid');
  perform pg_temp.expect(pg_temp.co_sql(pt, gen_random_uuid(), 'l28-terms', pg_temp.lines(v1, 2, 1500)), 'legal_version_invalid');
  perform pg_temp.expect(pg_temp.co_sql(pt, terms, 'l28-ttl-long', pg_temp.lines(v1, 2, 1500), p_minutes => 32), 'checkout_record_invalid');
  perform pg_temp.expect(pg_temp.co_sql(pt, terms, 'l28-ttl-past', pg_temp.lines(v1, 2, 1500), p_minutes => 0), 'checkout_record_invalid');
  perform pg_temp.expect(pg_temp.co_sql(pt, terms, 'l28-country', pg_temp.lines(v1, 2, 1500), p_country => 'ES'), 'checkout_record_invalid');
  perform pg_temp.expect(pg_temp.co_sql(pt, terms, 'l28-future', pg_temp.lines(v1, 2, 1500), p_accepted => $a$now() + interval '1 hour'$a$), 'checkout_record_invalid');
  perform pg_temp.expect(pg_temp.co_sql(pt, terms, 'l28-before-terms', pg_temp.lines(v1, 2, 1500), p_accepted => $a$now() - interval '1 hour'$a$), 'checkout_record_invalid');
  select r.id into rate_other from public.market_shipping_rates r join public.markets m on m.id = r.market_id where m.country_code <> 'PT' limit 1;
  if rate_other is null then
    insert into public.market_shipping_rates (market_id, currency)
      select id, currency from public.markets where country_code <> 'PT' limit 1 returning id into rate_other;
  end if;
  perform pg_temp.expect(pg_temp.co_sql(pt, terms, 'l28-rate', pg_temp.lines(v1, 2, 1500), p_rate => rate_other), 'checkout_record_invalid');
  perform pg_temp.expect(pg_temp.co_sql(pt, terms, 'l28-dup-variant', jsonb_build_array(
    jsonb_build_object('variantId', v1, 'sku', 'S', 'name', 'P', 'unitCents', 1000, 'quantity', 1, 'lineCents', 1000, 'priceRowId', gen_random_uuid(), 'priceRevision', 1),
    jsonb_build_object('variantId', v1, 'sku', 'S', 'name', 'P', 'unitCents', 2000, 'quantity', 1, 'lineCents', 2000, 'priceRowId', gen_random_uuid(), 'priceRevision', 1))), 'checkout_lines_invalid');
  perform pg_temp.expect(pg_temp.co_sql(pt, terms, 'l28-extra-key', jsonb_build_array(
    jsonb_build_object('variantId', v1, 'sku', 'S', 'name', 'P', 'unitCents', 3000, 'quantity', 1, 'lineCents', 3000, 'priceRowId', gen_random_uuid(), 'priceRevision', 1, 'x', 1))), 'checkout_lines_invalid');
  perform pg_temp.expect(pg_temp.co_sql(pt, terms, 'l28-long-name', jsonb_build_array(
    jsonb_build_object('variantId', v1, 'sku', 'S', 'name', repeat('n', 201), 'unitCents', 3000, 'quantity', 1, 'lineCents', 3000, 'priceRowId', gen_random_uuid(), 'priceRevision', 1))), 'checkout_lines_invalid');
  update public.shop_settings set max_cart_lines = 1;
  perform pg_temp.expect(pg_temp.co_sql(pt, terms, 'l28-many-lines', jsonb_build_array(
    jsonb_build_object('variantId', v1, 'sku', 'S', 'name', 'P', 'unitCents', 1000, 'quantity', 1, 'lineCents', 1000, 'priceRowId', gen_random_uuid(), 'priceRevision', 1),
    jsonb_build_object('variantId', v2, 'sku', 'S', 'name', 'P', 'unitCents', 2000, 'quantity', 1, 'lineCents', 2000, 'priceRowId', gen_random_uuid(), 'priceRevision', 1))), 'checkout_lines_invalid');
  update public.shop_settings set max_cart_lines = 20;
  update public.shop_settings set store_paused = true;
  perform pg_temp.expect(pg_temp.co_sql(pt, terms, 'l28-paused', pg_temp.lines(v1, 2, 1500)), 'store_paused');
  update public.shop_settings set store_paused = false;
  update public.markets set state = 'paused' where id = pt;
  perform pg_temp.expect(pg_temp.co_sql(pt, terms, 'l28-market', pg_temp.lines(v1, 2, 1500)), 'market_not_open');
  update public.markets set state = 'pilot' where id = pt;

  co := pg_temp.co(pt, terms, 'l28-ok', cart);
  perform pg_temp.ok((select state = 'created' and paid_at is null and order_id is null from public.shop_checkouts where id = co),
    'a checkout is born created');
  perform pg_temp.expect(pg_temp.co_sql(pt, terms, 'l28-ok', pg_temp.lines(v1, 2, 1500)), 'shop_checkouts_idempotency_uniq');

  -- Checkouts: immutability and state machine --------------------------------------------------------------------
  perform pg_temp.expect(format($f$update public.shop_checkouts set total_cents = 4000 where id = %L$f$, co), 'checkout_immutable');
  perform pg_temp.expect(format($f$update public.shop_checkouts set customer_email = 'x@y.pt' where id = %L$f$, co), 'checkout_immutable');
  perform pg_temp.expect(format($f$update public.shop_checkouts set lines = '[]'::jsonb where id = %L$f$, co), 'checkout_immutable');
  perform pg_temp.expect(format($f$update public.shop_checkouts set expires_at = expires_at + interval '1 day' where id = %L$f$, co), 'checkout_immutable');
  perform pg_temp.expect(format($f$update public.shop_checkouts set state = 'paid', paid_at = now() where id = %L$f$, co), 'checkout_state_transition_invalid');
  perform pg_temp.expect(format($f$update public.shop_checkouts set state = 'awaiting_payment' where id = %L$f$, co), 'checkout_session_missing');
  perform pg_temp.expect(pg_temp.sess_sql(co, 3400, 'l28-s-bad'), 'payment_session_checkout_mismatch');
  perform pg_temp.expect(pg_temp.sess_sql(gen_random_uuid(), 3500, 'l28-s-orphan'), 'payment_session_checkout_mismatch');
  perform pg_temp.expect(replace(pg_temp.sess_sql(co, 3500, 'l28-s-late'), '31 minutes', '32 minutes'), 'payment_session_checkout_mismatch');
  execute pg_temp.sess_sql(co, 3500, 'l28-s-ok');
  update public.shop_checkouts set state = 'awaiting_payment' where id = co;
  perform pg_temp.expect(format($f$update public.shop_checkouts set order_id = gen_random_uuid() where id = %L$f$, co), 'shop_checkouts_order_state_check');
  update public.shop_checkouts set state = 'processing' where id = co;
  insert into public.orders (status) values ('draft') returning id into ord;
  update public.shop_checkouts set state = 'paid', paid_at = now(), order_id = ord where id = co;
  perform pg_temp.ok((select state = 'paid' and order_id = ord from public.shop_checkouts where id = co), 'paid with its order');
  perform pg_temp.expect(format($f$update public.shop_checkouts set order_id = null where id = %L$f$, co), 'checkout_immutable');
  perform pg_temp.expect(format($f$update public.shop_checkouts set paid_at = now() + interval '1 hour' where id = %L$f$, co), 'checkout_immutable');
  perform pg_temp.expect(format($f$update public.shop_checkouts set state = 'awaiting_payment' where id = %L$f$, co), 'checkout_state_transition_invalid');
  perform pg_temp.expect(format($f$update public.shop_checkouts set state = 'review' where id = %L$f$, co), 'shop_checkouts_order_state_check');
  perform pg_temp.expect(format($f$delete from public.shop_checkouts where id = %L$f$, co), 'shop_record_immutable');
  perform pg_temp.expect($q$truncate public.shop_checkouts$q$, 'shop_record_immutable');
  perform pg_temp.expect(format($f$update public.payment_sessions set checkout_id = null where checkout_id = %L$f$, co), 'gateway_record_immutable');

  delete from public.shop_carts where id = cart;
  perform pg_temp.ok((select cart_id is null and state = 'paid' from public.shop_checkouts where id = co),
    'purging the cart detaches it from the checkout without touching anything else');

  co2 := pg_temp.co(pt, terms, 'l28-ok2');
  update public.shop_checkouts set state = 'expired' where id = co2;
  perform pg_temp.expect(format($f$update public.shop_checkouts set state = 'awaiting_payment' where id = %L$f$, co2), 'checkout_state_transition_invalid');
  perform pg_temp.expect(format($f$update public.shop_checkouts set state = 'failed' where id = %L$f$, co2), 'checkout_state_transition_invalid');
  perform pg_temp.expect(format($f$update public.shop_checkouts set state = 'paid' where id = %L$f$, co2), 'shop_checkouts_paid_check');
  perform pg_temp.expect(pg_temp.sess_sql(co2, 3500, 'l28-s-expired'), 'payment_session_checkout_mismatch');
  update public.shop_checkouts set state = 'review', paid_at = now() where id = co2;
  perform pg_temp.ok((select state = 'review' and paid_at is not null and order_id is null from public.shop_checkouts where id = co2),
    'late payment on an expired checkout goes to review');
  perform pg_temp.expect(format($f$update public.shop_checkouts set paid_at = null where id = %L$f$, co2), 'checkout_immutable');
  co4 := pg_temp.co(pt, terms, 'l28-ok4');
  update public.shop_checkouts set state = 'expired' where id = co4;
  update public.shop_checkouts set state = 'paid', paid_at = now() where id = co4;
  perform pg_temp.ok((select state = 'paid' from public.shop_checkouts where id = co4), 'late payment on an expired checkout can be honoured');

  co3 := pg_temp.co(pt, terms, 'l28-ok3');
  execute pg_temp.sess_sql(co3, 3500, 'l28-s-ok3');
  update public.shop_checkouts set state = 'awaiting_payment' where id = co3;
  update public.shop_checkouts set state = 'review', paid_at = now() where id = co3;
  update public.shop_checkouts set state = 'paid' where id = co3;
  update public.shop_checkouts set state = 'review' where id = co3;
  perform pg_temp.expect(format($f$update public.shop_checkouts set state = 'failed' where id = %L$f$, co3), 'checkout_state_transition_invalid');
  insert into public.orders (status) values ('draft') returning id into ord2;
  perform pg_temp.expect(format($f$update public.shop_checkouts set state = 'paid', order_id = %L where id = %L$f$, ord, co3), 'shop_checkouts_order_uniq');
  update public.shop_checkouts set state = 'paid', order_id = ord2 where id = co3;
  perform pg_temp.ok((select state = 'paid' and order_id = ord2 and paid_at is not null from public.shop_checkouts where id = co3),
    'review -> paid honours the order once');

  perform pg_temp.ok(exists (select 1 from pg_constraint where conname = 'payment_sessions_checkout_fkey'), 'payment_sessions.checkout_id has its FK');

  -- Rate limit ---------------------------------------------------------------------------------------------------
  r := public.rate_limit_hit('l28:k1', 2, interval '1 minute');
  perform pg_temp.ok((r->>'allowed')::boolean and (r->>'count')::int = 1, 'first hit allowed');
  r := public.rate_limit_hit('l28:k1', 2, interval '1 minute');
  perform pg_temp.ok((r->>'allowed')::boolean and (r->>'count')::int = 2, 'second hit allowed');
  r := public.rate_limit_hit('l28:k1', 2, interval '1 minute');
  perform pg_temp.ok(not (r->>'allowed')::boolean and (r->>'count')::int = 3 and (r->>'retryAfterSeconds')::int between 1 and 60,
    'third hit refused with a retry hint');
  r := public.rate_limit_hit('l28:k2', 2, interval '1 minute');
  perform pg_temp.ok((r->>'allowed')::boolean and (r->>'count')::int = 1, 'keys are independent');
  perform pg_temp.expect($q$select public.rate_limit_hit('', 2, interval '1 minute')$q$, 'rate_limit_invalid');
  perform pg_temp.expect($q$select public.rate_limit_hit('k', 0, interval '1 minute')$q$, 'rate_limit_invalid');
  perform pg_temp.expect($q$select public.rate_limit_hit('k', 2, interval '0 seconds')$q$, 'rate_limit_invalid');
  perform pg_temp.expect($q$select public.rate_limit_hit('k', 2, interval '2 days')$q$, 'rate_limit_invalid');
  perform pg_temp.expect($q$select public.rate_limit_hit(null, 2, interval '1 minute')$q$, 'rate_limit_invalid');
  insert into public.rate_limit_hits (key, window_start) values ('l28:old', now() - interval '3 days');
  perform pg_temp.ok(public.rate_limit_purge(interval '1 day') >= 1, 'purge removes old windows');
  perform pg_temp.ok(not exists (select 1 from public.rate_limit_hits where key = 'l28:old')
    and exists (select 1 from public.rate_limit_hits where key = 'l28:k1'), 'purge keeps the current window');
  perform pg_temp.expect($q$select public.rate_limit_purge(interval '1 minute')$q$, 'rate_limit_invalid');

  -- Grants -------------------------------------------------------------------------------------------------------
  foreach t in array array['shop_settings', 'legal_document_versions', 'shop_carts', 'shop_cart_items', 'shop_checkouts', 'rate_limit_hits'] loop
    perform pg_temp.ok(not has_table_privilege('anon', 'public.' || t, 'select'), t || ' not readable by anon');
    perform pg_temp.ok(not has_table_privilege('service_role', 'public.' || t, 'select'), t || ' not readable by service_role');
    perform pg_temp.ok(not has_table_privilege('authenticated', 'public.' || t, 'insert')
      and not has_table_privilege('authenticated', 'public.' || t, 'update')
      and not has_table_privilege('authenticated', 'public.' || t, 'delete')
      and not has_table_privilege('authenticated', 'public.' || t, 'truncate'), t || ' is read-only for authenticated');
    perform pg_temp.ok(not has_table_privilege('service_role', 'public.' || t, 'insert')
      and not has_table_privilege('service_role', 'public.' || t, 'truncate'), t || ' not writable by service_role');
  end loop;
  perform pg_temp.ok(not has_table_privilege('authenticated', 'public.rate_limit_hits', 'select'), 'rate_limit_hits not readable by authenticated');
  perform pg_temp.ok(has_table_privilege('authenticated', 'public.shop_checkouts', 'select'), 'staff read goes through RLS (shop.view)');
  perform pg_temp.ok(not has_function_privilege('authenticated', 'public.rate_limit_hit(text, integer, interval)', 'execute')
    and not has_function_privilege('anon', 'public.rate_limit_hit(text, integer, interval)', 'execute')
    and has_function_privilege('service_role', 'public.rate_limit_hit(text, integer, interval)', 'execute'), 'rate_limit_hit is service_role only');
  perform pg_temp.ok(not has_function_privilege('authenticated', 'public.rate_limit_purge(interval)', 'execute')
    and has_function_privilege('service_role', 'public.rate_limit_purge(interval)', 'execute'), 'rate_limit_purge is service_role only');
  perform pg_temp.ok(has_function_privilege('authenticated', 'public.shop_settings_set(jsonb, integer)', 'execute')
    and not has_function_privilege('anon', 'public.shop_settings_set(jsonb, integer)', 'execute'), 'shop_settings_set: authenticated only');
  perform pg_temp.ok(has_function_privilege('authenticated', 'public.legal_document_publish(text, text, text, text, text)', 'execute')
    and not has_function_privilege('anon', 'public.legal_document_publish(text, text, text, text, text)', 'execute'), 'legal_document_publish: authenticated only');
  perform pg_temp.ok(not exists (
    select 1 from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
     where p.proname in ('shop_block_change', 'shop_carts_guard', 'shop_cart_items_guard', 'shop_checkouts_lines_valid',
                         'shop_checkouts_guard', 'payment_sessions_checkout_match', 'rate_limit_hit', 'rate_limit_purge',
                         'shop_settings_set', 'legal_document_publish')
       and p.pronamespace = 'public'::regnamespace and a.grantee = 0), 'no PUBLIC grant on the new functions');
  perform pg_temp.ok(not exists (
    select 1 from pg_proc p
     where p.proname in ('shop_block_change', 'shop_carts_guard', 'shop_cart_items_guard', 'shop_checkouts_lines_valid',
                         'shop_checkouts_guard', 'payment_sessions_checkout_match')
       and p.pronamespace = 'public'::regnamespace
       and (has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('anon', p.oid, 'execute'))),
    'guard functions are internal');
end $$;

rollback;
