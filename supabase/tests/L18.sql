-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L18.sql "$DATABASE_URL"   (rolls back; touches nothing)
-- Needs the migrations up to 20261202000100 and one approved admin profile.
begin;
alter table public.shop_checkouts disable trigger shop_checkouts_a_account_trg;

create function pg_temp.expect(p_sql text, p_error text) returns void
language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if position(p_error in sqlerrm) > 0 then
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

create function pg_temp.mkco(p_total bigint) returns uuid
language plpgsql as $$
declare
  v uuid;
  terms uuid;
  co uuid;
  pt uuid;
begin
  select id into pt from public.markets where country_code = 'PT';
  select id into v from public.product_variants order by id limit 1;
  update public.shop_settings set checkout_ttl_minutes = 1440;
  update public.markets set state = 'pilot' where id = pt;
  insert into public.legal_document_versions (kind, locale, version_label, content_hash)
    values ('terms', 'pt-PT', 'fx-' || gen_random_uuid(), repeat('a', 64)) returning id into terms;
  insert into public.shop_checkouts (market_id, currency, lines, subtotal_cents, shipping_cents, tax_cents, tax_included,
      total_cents, ship_to, customer_email, customer_name, locale, terms_version_id, terms_accepted_at, idempotency_key, expires_at)
    values (pt, 'EUR', jsonb_build_array(jsonb_build_object('variantId', v, 'sku', 'S', 'name', 'P', 'unitCents', p_total,
      'quantity', 1, 'lineCents', p_total, 'priceRowId', gen_random_uuid(), 'priceRevision', 1)),
      p_total, 0, 0, true, p_total, '{"country":"PT"}'::jsonb, 'a@b.pt', 'Ana', 'pt-PT', terms, now(),
      'fx-' || gen_random_uuid(), now() + interval '2 hours') returning id into co;
  return co;
end $$;

do $$
declare
  admin_id uuid := (select p.id from public.profiles p join public.roles r on r.id = p.role_id
                     where r.key = 'admin' and r.is_system and p.status = 'approved' limit 1);
  o1 uuid := gen_random_uuid();
  o2 uuid := gen_random_uuid();
  o3 uuid := gen_random_uuid();
  o4 uuid := gen_random_uuid();
  o5 uuid := gen_random_uuid();
  o6 uuid := gen_random_uuid();
  r1 uuid;
  r2 uuid;
  r3 uuid;
  r4 uuid;
  r5 uuid;
  r6 uuid;
  man6 uuid;
  gw6 uuid;
  gw6b uuid;
  d6 uuid;
  man uuid;
  man3 uuid;
  man4 uuid;
  gw uuid;
  gw4 uuid;
  gw5 uuid;
  rfm uuid;
  rfm2 uuid;
  rf4m uuid;
  s1 uuid;
  s2 uuid;
  s3 uuid;
  cid uuid;
  e1 uuid;
  e2 uuid;
  e3 uuid;
  rf1 uuid;
  rf2 uuid;
  rf5 uuid;
  d1 uuid;
  d3 uuid;
  x1 uuid;
  x2 uuid;
  x3 uuid;
  xe1 uuid;
  xe2 uuid;
  j1 uuid;
  j2 uuid;
  j3 uuid;
  tk uuid;
  tk2 uuid;
  n bigint;
  st text;
  jr public.jobs;
  vis bigint;
  pv_user uuid;
  pv_role uuid;
begin
  if admin_id is null then
    raise exception 'needs an approved admin profile';
  end if;
  if coalesce((select multi_currency_ready from public.market_settings), true) then
    raise exception 'multi_currency_ready must start false';
  end if;
  update public.jobs set run_at = now() + interval '1 day' where state in ('queued', 'failed');
  update public.jobs set locked_until = now() + interval '1 day' where state = 'running';

  insert into public.orders (id, status) values (o1, 'draft'), (o2, 'draft'), (o3, 'draft'), (o4, 'draft'), (o5, 'draft'), (o6, 'draft');
  r1 := public.receivable_create(o1, null, null, 5000, 0, null);
  r2 := public.receivable_create(o2, null, null, 3000, 0, null);
  r3 := public.receivable_create(o3, null, null, 1000, 0, null);
  r4 := public.receivable_create(o4, null, null, 1000, 0, null);
  r5 := public.receivable_create(o5, null, null, 2000, 0, null);
  r6 := public.receivable_create(o6, null, null, 5000, 0, null);
  perform public.payments_record(r1, '[{"amountCents":4000,"method":"cash"}]'::jsonb, 'l18-manual');
  perform public.payments_record(r3, '[{"amountCents":1000,"method":"cash"}]'::jsonb, 'l18-manual3');
  perform public.payments_record(r4, '[{"amountCents":1000,"method":"cash"}]'::jsonb, 'l18-manual4');
  perform public.payments_record(r6, '[{"amountCents":4000,"method":"cash"}]'::jsonb, 'l18-manual6');
  perform public.payments_record(r5, '[{"amountCents":1000,"method":"cash"}]'::jsonb, 'l18-manual5');
  select id into man from public.payments where receivable_id = r1 and kind = 'receipt';
  select id into man3 from public.payments where receivable_id = r3 and kind = 'receipt';
  select id into man4 from public.payments where receivable_id = r4 and kind = 'receipt';
  select id into man6 from public.payments where receivable_id = r6 and kind = 'receipt';
  insert into public.payments
    (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, source, provider, external_ref)
  values (r6, 'receipt', 'card', 6000, 6000, current_date, gen_random_uuid(), 'gateway', 'stripe', 'pi_l18_6')
  returning id into gw6;
  insert into public.payments
    (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, source, provider, external_ref)
  values (r6, 'receipt', 'card', 100, 100, current_date, gen_random_uuid(), 'gateway', 'stripe', 'pi_l18_6b')
  returning id into gw6b;
  insert into public.payments
    (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, source, provider, external_ref, method_detail)
  values (r1, 'receipt', 'card', 6000, 6000, current_date, gen_random_uuid(), 'gateway', 'stripe', 'pi_l18_1',
          '{"brand":"visa","last4":"4242","country":"PT","wallet":"apple_pay"}'::jsonb)
  returning id into gw;
  insert into public.payments
    (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, source, provider, external_ref)
  values (r3, 'receipt', 'card', 3000, 3000, current_date, gen_random_uuid(), 'gateway', 'stripe', 'pi_l18_3');
  insert into public.payments
    (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, source, provider, external_ref)
  values (r4, 'receipt', 'card', 3000, 3000, current_date, gen_random_uuid(), 'gateway', 'stripe', 'pi_l18_4')
  returning id into gw4;
  insert into public.payments
    (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, source, provider, external_ref)
  values (r5, 'receipt', 'card', 3000, 3000, current_date, gen_random_uuid(), 'gateway', 'stripe', 'pi_l18_5')
  returning id into gw5;

  -- method_detail keys (R6, B3) and gateway cash (I1)
  perform pg_temp.expect(format(
    $q$insert into public.payments (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, method_detail)
       values (%L, 'receipt', 'transfer', 100, 100, current_date, gen_random_uuid(), '{"number":"4242424242424242"}'::jsonb)$q$, r1),
    'payments_method_detail_keys_check');
  perform pg_temp.expect(format(
    $q$insert into public.payments (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, method_detail)
       values (%L, 'receipt', 'transfer', 100, 100, current_date, gen_random_uuid(), '{"last4":"abcd"}'::jsonb)$q$, r1),
    'payments_method_detail_keys_check');
  perform pg_temp.expect(format(
    $q$insert into public.payments (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, method_detail)
       values (%L, 'receipt', 'transfer', 100, 100, current_date, gen_random_uuid(), '{"brand":{"a":"b"}}'::jsonb)$q$, r1),
    'payments_method_detail_keys_check');
  perform pg_temp.expect(format(
    $q$insert into public.payments (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, method_detail)
       values (%L, 'receipt', 'transfer', 100, 100, current_date, gen_random_uuid(), jsonb_build_object('brand', repeat('v', 41)))$q$, r1),
    'payments_method_detail_keys_check');
  perform pg_temp.expect(format(
    $q$insert into public.payments (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, method_detail)
       values (%L, 'receipt', 'transfer', 100, 100, current_date, gen_random_uuid(), '{"brand":"4242424242424242"}'::jsonb)$q$, r1),
    'payments_method_detail_keys_check');
  perform pg_temp.expect(format(
    $q$insert into public.payments (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, method_detail)
       values (%L, 'receipt', 'transfer', 100, 100, current_date, gen_random_uuid(), '{"brand":"4242 4242-4242 4242"}'::jsonb)$q$, r1),
    'payments_method_detail_keys_check');
  perform pg_temp.expect(format(
    $q$insert into public.payments (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, method_detail)
       values (%L, 'receipt', 'transfer', 100, 100, current_date, gen_random_uuid(), '{"brand":""}'::jsonb)$q$, r1),
    'payments_method_detail_keys_check');
  perform pg_temp.expect(format(
    $q$insert into public.payments (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, method_detail)
       values (%L, 'receipt', 'transfer', 100, 100, current_date, gen_random_uuid(), '{"brand":"4242.4242/4242_4242"}'::jsonb)$q$, r1),
    'payments_method_detail_keys_check');
  perform pg_temp.expect(format(
    $q$insert into public.payments (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, source, provider, external_ref)
       values (%L, 'receipt', 'cash', 100, 100, current_date, gen_random_uuid(), 'gateway', 'stripe', 'pi_l18_cash')$q$, r1),
    'payments_gateway_method_check');
  perform pg_temp.expect(format(
    $q$insert into public.payments (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, source, provider, external_ref)
       values (%L, 'receipt', 'card', 100, 100, current_date, gen_random_uuid(), 'gateway', 'stripe', 'pi_l18_1')$q$, r1),
    'payments_provider_ref_uniq');
  insert into public.payments
    (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, source, provider, external_ref)
  values (r1, 'receipt', 'card', 100, 100, current_date, gen_random_uuid(), 'gateway', 'stripe', 'pi_l18_2')
  on conflict (provider, external_ref) where external_ref is not null do nothing;
  insert into public.payments
    (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, source, provider, external_ref)
  values (r1, 'receipt', 'card', 100, 100, current_date, gen_random_uuid(), 'gateway', 'stripe', 'pi_l18_2')
  on conflict (provider, external_ref) where external_ref is not null do nothing;
  select count(*) into n from public.payments where provider = 'stripe' and external_ref = 'pi_l18_2';
  perform pg_temp.ok(n = 1, 'ON CONFLICT with the partial-index predicate keeps one row');

  -- R3, F1, F2: manual refund and reversal never lean on gateway money
  perform set_config('request.jwt.claims', json_build_object('sub', admin_id::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform pg_temp.expect(format($q$select public.refund_payment(%L, 100, 'card', null, 'x', %L, null)$q$, r1, gw),
    'gateway_payment_manual_blocked');
  perform pg_temp.expect(format($q$select public.refund_payment(%L, 4500, 'card', null, 'x', null, null)$q$, r1),
    'gateway_payment_manual_blocked');
  perform pg_temp.expect(format($q$select public.reverse_payment(%L, 'x')$q$, gw), 'gateway_payment_manual_blocked');
  rfm := public.refund_payment(r1, 100, 'cash', null, 'manual refund of manual money', man, null);
  perform pg_temp.ok((select kind = 'refund' and source = 'manual' from public.payments where id = rfm), 'manual refund still works');
  perform pg_temp.expect(format($q$select public.reverse_payment(%L, 'orphans the linked refund')$q$, man), 'reverse_blocked');
  rfm2 := public.reverse_payment(rfm, 'undo the manual refund');
  perform pg_temp.ok(rfm2 is not null, 'manual refund reversal still works');
  perform pg_temp.expect(format($q$select public.reverse_payment(%L, 'again')$q$, rfm), 'already_reversed');
  perform public.reverse_payment(man, 'now nothing is linked to it');
  perform pg_temp.expect(format($q$select public.reverse_payment(%L, 'again')$q$, man), 'already_reversed');

  perform pg_temp.expect(format($q$select public.refund_payment(%L, 1001, 'cash', null, 'over the manual net', null, null)$q$, r3),
    'gateway_payment_manual_blocked');
  perform pg_temp.ok(public.refund_payment(r3, 1000, 'cash', null, 'exactly the manual net', null, null) is not null,
    'refund equal to the manual net is accepted');
  perform pg_temp.expect(format($q$select public.refund_payment(%L, 1, 'cash', null, 'linked, but net is spent', %L, null)$q$, r3, man3),
    'gateway_payment_manual_blocked');
  perform pg_temp.expect(format($q$select public.reverse_payment(%L, 'unlinked refund would go negative')$q$, man3), 'reverse_blocked');

  rf4m := public.refund_payment(r4, 500, 'cash', null, 'linked manual refund', man4, null);
  perform pg_temp.expect(format($q$select public.reverse_payment(%L, 'orphan')$q$, man4), 'reverse_blocked');
  perform public.reverse_payment(rf4m, 'undo');
  perform public.reverse_payment(man4, 'free now');
  reset role;

  -- regression: the old checks without any gateway money
  perform set_config('request.jwt.claims', json_build_object('sub', admin_id::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform pg_temp.expect(format($q$select public.refund_payment(%L, 1, 'cash', null, 'x', null, null)$q$, r2), 'refund_exceeds');
  reset role;
  insert into public.payments (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id)
  values (r2, 'receipt', 'cash', 3500, 3500, current_date, gen_random_uuid());
  set local role authenticated;
  perform pg_temp.expect(format($q$select public.refund_payment(%L, 501, 'cash', null, 'x', null, null)$q$, r2), 'refund_exceeds');
  perform pg_temp.ok(public.refund_payment(r2, 500, 'cash', null, 'overpaid is refundable', null, null) is not null,
    'refund up to received minus due still works without gateway money');
  perform pg_temp.expect(format($q$select public.reverse_payment((select id from public.payments where receivable_id = %L and kind = 'receipt'), 'x')$q$, r2),
    'reverse_blocked');
  reset role;

  -- sessions
  insert into public.payment_sessions (provider, kind, receivable_id, amount_cents, currency, expires_at, idempotency_key)
  values ('stripe', 'receivable', r1, 5000, 'EUR', now() + interval '1 hour', 'l18-s1') returning id into s1;
  perform pg_temp.ok((select state = 'created' and version = 1 from public.payment_sessions where id = s1), 'session starts created');
  perform pg_temp.expect(format(
    $q$insert into public.payment_sessions (provider, kind, receivable_id, amount_cents, currency, expires_at, idempotency_key)
       values ('stripe', 'receivable', %L, 5000, 'EUR', now() + interval '1 hour', 'l18-s1b')$q$, r1), 'payment_sessions_one_active_receivable_uniq');
  perform pg_temp.expect(format(
    $q$insert into public.payment_sessions (provider, kind, receivable_id, amount_cents, currency, expires_at, idempotency_key)
       values ('stripe', 'receivable', %L, 3000, 'EUR', now() + interval '1 hour', 'l18-s1')$q$, r2), 'payment_sessions_idempotency_uniq');
  perform pg_temp.expect(format(
    $q$insert into public.payment_sessions (provider, kind, receivable_id, amount_cents, currency, expires_at, idempotency_key)
       values ('stripe', 'receivable', %L, 3000, 'GBP', now() + interval '1 hour', 'l18-gbp')$q$, r2), 'currency_not_released');
  perform pg_temp.expect(format(
    $q$insert into public.payment_sessions (provider, kind, receivable_id, amount_cents, currency, expires_at, idempotency_key)
       values ('stripe', 'receivable', %L, 3000, 'EUR', now() + interval '1 hour', 'l18-missing')$q$, gen_random_uuid()), 'receivable_not_found');
  perform pg_temp.expect(format(
    $q$insert into public.payment_sessions (provider, kind, receivable_id, amount_cents, currency, expires_at, idempotency_key)
       values ('stripe', 'receivable', %L, 0, 'EUR', now() + interval '1 hour', 'l18-zero')$q$, r2), 'payment_sessions_amount_check');
  perform pg_temp.expect(
    $q$insert into public.payment_sessions (provider, kind, amount_cents, currency, expires_at, idempotency_key)
       values ('stripe', 'checkout', 100, 'EUR', now() + interval '1 hour', 'l18-no-checkout')$q$, 'payment_sessions_target_check');
  perform pg_temp.expect(format(
    $q$insert into public.payment_sessions (provider, kind, receivable_id, checkout_id, amount_cents, currency, expires_at, idempotency_key)
       values ('stripe', 'receivable', %L, gen_random_uuid(), 100, 'EUR', now() + interval '1 hour', 'l18-both')$q$, r2), 'payment_sessions_target_check');
  perform pg_temp.expect(format(
    $q$insert into public.payment_sessions (provider, kind, receivable_id, amount_cents, currency, expires_at, idempotency_key)
       values ('stripe', 'receivable', %L, 100, 'EUR', now() - interval '1 hour', 'l18-past')$q$, r2), 'payment_sessions_expiry_check');
  perform pg_temp.expect(format(
    $q$insert into public.payment_sessions (provider, kind, receivable_id, amount_cents, currency, expires_at, idempotency_key, state)
       values ('stripe', 'receivable', %L, 100, 'EUR', now() + interval '1 hour', 'l18-open-insert', 'open')$q$, r2), 'gateway_record_invalid');
  perform pg_temp.expect(format(
    $q$insert into public.payment_sessions (provider, kind, receivable_id, amount_cents, currency, expires_at, idempotency_key)
       values ('Stripe', 'receivable', %L, 100, 'EUR', now() + interval '1 hour', 'l18-upper')$q$, r2), 'payment_sessions_provider_check');
  cid := pg_temp.mkco(100);
  insert into public.payment_sessions (provider, kind, checkout_id, amount_cents, currency, expires_at, idempotency_key)
  values ('stripe', 'checkout', cid, 100, 'EUR', now() + interval '1 hour', 'l18-co1');
  perform pg_temp.expect(format(
    $q$insert into public.payment_sessions (provider, kind, checkout_id, amount_cents, currency, expires_at, idempotency_key)
       values ('stripe', 'checkout', %L, 100, 'EUR', now() + interval '1 hour', 'l18-co2')$q$, cid), 'payment_sessions_one_active_checkout_uniq');
  perform pg_temp.expect(format($q$update public.payment_sessions set order_id = %L where id = %L$q$, o2, s1), 'payment_session_order_mismatch');
  update public.payment_sessions set order_id = o1, external_id = 'cs_l18_1', state = 'open' where id = s1;
  perform pg_temp.ok((select version = 2 from public.payment_sessions where id = s1), 'version bumps on update');
  perform pg_temp.expect(format($q$update public.payment_sessions set order_id = %L where id = %L$q$, o2, s1), 'gateway_record_immutable');
  insert into public.payment_sessions (provider, kind, receivable_id, amount_cents, currency, expires_at, idempotency_key, external_id)
  values ('stripe', 'receivable', r2, 3000, 'EUR', now() + interval '1 hour', 'l18-s2', 'cs_l18_2') returning id into s2;
  perform pg_temp.expect(format(
    $q$insert into public.payment_sessions (provider, kind, checkout_id, amount_cents, currency, expires_at, idempotency_key, external_id)
       values ('stripe', 'checkout', %L, 100, 'EUR', now() + interval '1 hour', 'l18-dup-ext', 'cs_l18_1')$q$, pg_temp.mkco(100)),
    'payment_sessions_provider_external_uniq');
  perform pg_temp.expect(format($q$update public.payment_sessions set external_id = 'cs_l18_1' where id = %L$q$, s2), 'gateway_record_immutable');
  perform pg_temp.expect(format($q$update public.payment_sessions set state = 'created' where id = %L$q$, s1), 'payment_state_transition_invalid');
  perform pg_temp.expect(format($q$update public.payment_sessions set amount_cents = 1 where id = %L$q$, s1), 'gateway_record_immutable');
  perform pg_temp.expect(format($q$update public.payment_sessions set currency = 'GBP' where id = %L$q$, s1), 'gateway_record_immutable');
  perform pg_temp.expect(format($q$update public.payment_sessions set superseded_by = %L where id = %L$q$, s1, s1), 'gateway_record_invalid');
  perform pg_temp.expect(format($q$update public.payment_sessions set superseded_by = %L where id = %L$q$, s2, s1), 'gateway_record_invalid');
  update public.payment_sessions set state = 'succeeded' where id = s1;
  perform pg_temp.expect(format($q$update public.payment_sessions set state = 'open' where id = %L$q$, s1), 'payment_state_transition_invalid');
  perform pg_temp.expect(format($q$update public.payment_sessions set state = 'failed' where id = %L$q$, s1), 'payment_state_transition_invalid');
  update public.payment_sessions set state = 'expired' where id = s2;
  perform pg_temp.expect(format($q$update public.payment_sessions set state = 'open' where id = %L$q$, s2), 'payment_state_transition_invalid');
  update public.payment_sessions set state = 'succeeded' where id = s2;
  perform pg_temp.expect(format($q$delete from public.payment_sessions where id = %L$q$, s1), 'gateway_record_immutable');
  insert into public.payment_sessions (provider, kind, receivable_id, amount_cents, currency, expires_at, idempotency_key)
  values ('stripe', 'receivable', r1, 100, 'EUR', now() + interval '1 hour', 'l18-s3') returning id into s3;
  update public.payment_sessions set superseded_by = s3 where id = s1;
  perform pg_temp.expect(format($q$update public.payment_sessions set superseded_by = %L where id = %L$q$, s3, s1), 'gateway_record_immutable');

  -- event inbox
  insert into public.payment_gateway_events (provider, event_id, type, livemode, payload)
  values ('stripe', 'evt_l18_1', 'checkout.session.completed', false, '{"id":"evt_l18_1","customer":"x"}'::jsonb)
  returning id into e1;
  perform pg_temp.ok((select state = 'received' and attempts = 0 from public.payment_gateway_events where id = e1), 'event starts received');
  perform pg_temp.expect(
    $q$insert into public.payment_gateway_events (provider, event_id, type, livemode, payload)
       values ('stripe', 'evt_l18_1', 'x', false, '{}'::jsonb)$q$, 'payment_gateway_events_provider_event_uniq');
  insert into public.payment_gateway_events (provider, event_id, type, livemode, payload)
  values ('stripe', 'evt_l18_1', 'x', false, '{}'::jsonb) on conflict (provider, event_id) do nothing;
  perform pg_temp.expect(
    $q$insert into public.payment_gateway_events (provider, event_id, type, livemode, payload, state)
       values ('stripe', 'evt_l18_x', 'x', false, '{}'::jsonb, 'processed')$q$, 'gateway_record_invalid');
  perform pg_temp.expect(
    $q$insert into public.payment_gateway_events (provider, event_id, type, livemode, payload)
       values ('stripe', 'evt_l18_arr', 'x', false, '[]'::jsonb)$q$, 'payment_gateway_events_payload_check');
  perform pg_temp.expect(format($q$update public.payment_gateway_events set state = 'processed', processed_at = now() where id = %L$q$, e1),
    'payment_state_transition_invalid');
  update public.payment_gateway_events set state = 'processing', attempts = 1 where id = e1;
  perform pg_temp.expect(format($q$update public.payment_gateway_events set state = 'received' where id = %L$q$, e1),
    'payment_state_transition_invalid');
  perform pg_temp.expect(format($q$update public.payment_gateway_events set attempts = 0 where id = %L$q$, e1), 'gateway_record_immutable');
  perform pg_temp.expect(format($q$update public.payment_gateway_events set state = 'processed' where id = %L$q$, e1),
    'payment_gateway_events_processed_check');
  update public.payment_gateway_events set state = 'processed', processed_at = now(), session_id = s1, payment_id = gw where id = e1;
  perform pg_temp.expect(format($q$update public.payment_gateway_events set state = 'failed' where id = %L$q$, e1), 'payment_state_transition_invalid');
  perform pg_temp.expect(format($q$update public.payment_gateway_events set payload = '{}'::jsonb where id = %L$q$, e1), 'gateway_record_immutable');
  perform pg_temp.expect(format($q$update public.payment_gateway_events set payment_id = %L where id = %L$q$, man, e1), 'gateway_record_immutable');
  perform pg_temp.expect(format($q$delete from public.payment_gateway_events where id = %L$q$, e1), 'gateway_record_immutable');
  insert into public.payment_gateway_events (provider, event_id, type, livemode, payload)
  values ('stripe', 'evt_l18_2', 'x', false, '{"pii":"a@b.c"}'::jsonb) returning id into e2;
  perform pg_temp.expect(format($q$update public.payment_gateway_events set payload_redacted_at = now() where id = %L$q$, e2),
    'payment_gateway_events_redacted_check');
  update public.payment_gateway_events set payload = '{"redacted": true}'::jsonb, payload_redacted_at = now() where id = e2;
  perform pg_temp.expect(format($q$update public.payment_gateway_events set payload = '{"pii":"again"}'::jsonb where id = %L$q$, e2),
    'gateway_record_immutable');
  insert into public.payment_gateway_events (provider, event_id, type, livemode, payload)
  values ('stripe', 'evt_l18_3', 'x', false, '{}'::jsonb) returning id into e3;
  update public.payment_gateway_events set state = 'processing', attempts = 1 where id = e3;
  update public.payment_gateway_events set state = 'failed', last_error = 'worker died' where id = e3;
  update public.payment_gateway_events set state = 'processing', attempts = 2 where id = e3;
  perform pg_temp.ok((select state = 'processing' and attempts = 2 from public.payment_gateway_events where id = e3),
    'a stuck event is recovered through failed');

  -- refunds (r1: received 6100, due 5000, so 1100 can still go back; gateway original = 6000)
  insert into public.payment_refunds (receivable_id, original_payment_id, provider, amount_cents, currency, reason, idempotency_key)
  values (r1, gw, 'stripe', 100, 'EUR', 'customer asked', 'l18-rf1') returning id into rf1;
  perform pg_temp.expect(format(
    $q$insert into public.payment_refunds (receivable_id, original_payment_id, provider, amount_cents, currency, reason, idempotency_key, state)
       values (%L, %L, 'stripe', 100, 'EUR', 'x', 'l18-rf-pending', 'pending')$q$, r1, gw), 'gateway_record_invalid');
  perform pg_temp.expect(format(
    $q$insert into public.payment_refunds (receivable_id, original_payment_id, provider, amount_cents, currency, reason, idempotency_key, state)
       values (%L, %L, 'stripe', 100, 'EUR', 'x', 'l18-rf-succ', 'succeeded')$q$, r1, gw), 'gateway_record_invalid');
  perform pg_temp.expect(format(
    $q$insert into public.payment_refunds (receivable_id, original_payment_id, provider, amount_cents, currency, reason, idempotency_key)
       values (%L, %L, 'stripe', 100, 'EUR', 'again', 'l18-rf1')$q$, r1, gw), 'payment_refunds_idempotency_uniq');
  perform pg_temp.expect(format(
    $q$insert into public.payment_refunds (receivable_id, original_payment_id, provider, amount_cents, currency, reason, idempotency_key)
       values (%L, %L, 'stripe', 100, 'EUR', 'manual original', 'l18-rf-man')$q$, r1, man), 'refund_original_invalid');
  perform pg_temp.expect(format(
    $q$insert into public.payment_refunds (receivable_id, original_payment_id, provider, amount_cents, currency, reason, idempotency_key)
       values (%L, %L, 'stripe', 100, 'EUR', 'other receivable', 'l18-rf-other')$q$, r2, gw), 'refund_original_invalid');
  perform pg_temp.expect(format(
    $q$insert into public.payment_refunds (receivable_id, original_payment_id, provider, amount_cents, currency, reason, idempotency_key)
       values (%L, %L, 'stripe', 6000, 'EUR', 'received is enough, to refund is not', 'l18-rf-big')$q$, r1, gw), 'refund_exceeds');
  perform pg_temp.expect(format(
    $q$insert into public.payment_refunds (receivable_id, original_payment_id, provider, amount_cents, currency, reason, idempotency_key)
       values (%L, %L, 'stripe', 100, 'GBP', 'x', 'l18-rf-gbp')$q$, r1, gw), 'currency_not_released');
  perform pg_temp.expect(format(
    $q$insert into public.payment_refunds (receivable_id, original_payment_id, provider, amount_cents, currency, reason, idempotency_key)
       values (%L, %L, 'stripe', 100, 'EUR', '   ', 'l18-rf-blank')$q$, r1, gw), 'payment_refunds_reason_check');
  perform pg_temp.expect(format($q$update public.payment_refunds set state = 'pending' where id = %L$q$, rf1), 'payment_refunds_external_required_check');
  perform pg_temp.expect(format($q$update public.payment_refunds set state = 'succeeded' where id = %L$q$, rf1), 'payment_refunds_external_required_check');
  perform pg_temp.expect(format($q$update public.payment_refunds set amount_cents = 1 where id = %L$q$, rf1), 'gateway_record_immutable');
  update public.payment_refunds set state = 'pending', external_id = 're_l18_1' where id = rf1;
  perform pg_temp.expect(format($q$update public.payment_refunds set state = 'requested' where id = %L$q$, rf1), 'payment_state_transition_invalid');
  perform pg_temp.expect(format($q$update public.payment_refunds set payment_id = %L where id = %L$q$, gw, rf1), 'refund_payment_mismatch');
  insert into public.payments
    (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, source, provider, external_ref, original_id, reason)
  values (r1, 'refund', 'card', 100, -100, current_date, gen_random_uuid(), 'gateway', 'stripe', 're_l18_1', gw, 'gateway refund')
  returning id into x1;
  insert into public.payments
    (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, source, provider, external_ref, original_id, reason)
  values (r1, 'refund', 'card', 50, -50, current_date, gen_random_uuid(), 'gateway', 'stripe', 're_l18_x', gw, 'gateway refund')
  returning id into x2;
  insert into public.payments
    (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, source, provider, external_ref, original_id, reason)
  values (r1, 'refund', 'card', 100, -100, current_date, gen_random_uuid(), 'gateway', 'stripe', 're_l18_other', gw, 'gateway refund')
  returning id into x3;
  perform pg_temp.expect(format($q$update public.payment_refunds set state = 'succeeded', payment_id = %L where id = %L$q$, x2, rf1), 'refund_payment_mismatch');
  perform pg_temp.expect(format($q$update public.payment_refunds set state = 'succeeded', payment_id = %L where id = %L$q$, man, rf1), 'refund_payment_mismatch');
  perform pg_temp.expect(format($q$update public.payment_refunds set state = 'succeeded', payment_id = %L where id = %L$q$, x3, rf1), 'refund_payment_mismatch');
  update public.payment_refunds set state = 'succeeded', payment_id = x1 where id = rf1;
  perform pg_temp.expect(format($q$update public.payment_refunds set payment_id = %L where id = %L$q$, x2, rf1), 'gateway_record_immutable');
  perform pg_temp.expect(format($q$update public.payment_refunds set state = 'failed' where id = %L$q$, rf1), 'payment_state_transition_invalid');
  perform pg_temp.expect(format($q$delete from public.payment_refunds where id = %L$q$, rf1), 'gateway_record_immutable');
  insert into public.payment_refunds (receivable_id, original_payment_id, provider, amount_cents, currency, reason, idempotency_key)
  values (r1, gw, 'stripe', 200, 'EUR', 'second', 'l18-rf2') returning id into rf2;
  update public.payment_refunds set state = 'pending', external_id = 're_l18_2' where id = rf2;
  update public.payment_refunds set state = 'failed' where id = rf2;
  perform pg_temp.expect(format(
    $q$insert into public.payment_refunds (receivable_id, original_payment_id, provider, amount_cents, currency, reason, idempotency_key)
       values (%L, %L, 'stripe', 851, 'EUR', 'one cent too many', 'l18-rf-851')$q$, r1, gw), 'refund_exceeds');
  insert into public.payment_refunds (receivable_id, original_payment_id, provider, amount_cents, currency, reason, idempotency_key)
  values (r1, gw, 'stripe', 850, 'EUR', 'fits only because the failed refund is not counted', 'l18-rf3');
  perform pg_temp.expect(format(
    $q$insert into public.payment_refunds (receivable_id, original_payment_id, provider, amount_cents, currency, reason, idempotency_key)
       values (%L, %L, 'stripe', 1, 'EUR', 'the open refund holds the room', 'l18-rf-1c')$q$, r1, gw), 'refund_exceeds');

  -- DI-31: the gateway refund is limited by what is to be refunded (r5: received 4000, due 2000, original 3000)
  perform pg_temp.expect(format(
    $q$insert into public.payment_refunds (receivable_id, original_payment_id, provider, amount_cents, currency, reason, idempotency_key)
       values (%L, %L, 'stripe', 2001, 'EUR', 'received and original would allow it', 'l18-rf5-big')$q$, r5, gw5), 'refund_exceeds');
  insert into public.payment_refunds (receivable_id, original_payment_id, provider, amount_cents, currency, reason, idempotency_key)
  values (r5, gw5, 'stripe', 1500, 'EUR', 'open gateway refund', 'l18-rf5') returning id into rf5;
  perform set_config('request.jwt.claims', json_build_object('sub', admin_id::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform pg_temp.expect(format($q$select public.refund_payment(%L, 501, 'cash', null, 'gateway holds the room', null, null)$q$, r5), 'refund_exceeds');
  perform pg_temp.ok(public.refund_payment(r5, 500, 'cash', null, 'what is left', null, null) is not null, 'manual refund of the remaining room');
  reset role;
  perform pg_temp.expect(format(
    $q$insert into public.payment_refunds (receivable_id, original_payment_id, provider, amount_cents, currency, reason, idempotency_key)
       values (%L, %L, 'stripe', 1, 'EUR', 'manual refund took the rest', 'l18-rf5-more')$q$, r5, gw5), 'refund_exceeds');

  -- disputes (DI-32: open or lost blocks refunds, no automatic ledger movement)
  select count(*) into n from public.payments;
  insert into public.payment_disputes (provider, external_id, payment_id, amount_cents, currency, reason)
  values ('stripe', 'dp_l18_1', gw, 6000, 'EUR', 'fraudulent') returning id into d1;
  insert into public.payment_disputes (provider, external_id, payment_id, amount_cents, currency, reason)
  values ('stripe', 'dp_l18_1b', gw, 100, 'EUR', 'second dispute on the same payment: the sum is an L19 rule');
  perform pg_temp.ok((select count(*) = n from public.payments), 'a dispute never writes to payments');
  perform pg_temp.expect(format(
    $q$insert into public.payment_disputes (provider, external_id, payment_id, amount_cents, currency) values ('stripe', 'dp_l18_1', %L, 100, 'EUR')$q$, gw),
    'payment_disputes_provider_external_uniq');
  perform pg_temp.expect(format(
    $q$insert into public.payment_disputes (provider, external_id, payment_id, amount_cents, currency) values ('stripe', 'dp_l18_2', %L, 6001, 'EUR')$q$, gw),
    'gateway_record_invalid');
  perform pg_temp.expect(format(
    $q$insert into public.payment_disputes (provider, external_id, payment_id, amount_cents, currency) values ('stripe', 'dp_l18_3', %L, 100, 'EUR')$q$, man),
    'gateway_record_invalid');
  perform pg_temp.expect(format(
    $q$insert into public.payment_refunds (receivable_id, original_payment_id, provider, amount_cents, currency, reason, idempotency_key)
       values (%L, %L, 'stripe', 1, 'EUR', 'blocked by the open dispute', 'l18-rf-disp')$q$, r1, gw), 'refund_blocked_dispute');
  perform pg_temp.expect(format($q$update public.payment_disputes set state = 'won' where id = %L$q$, d1), 'payment_disputes_closed_check');
  perform pg_temp.expect(format($q$update public.payment_disputes set amount_cents = 1 where id = %L$q$, d1), 'gateway_record_immutable');
  update public.payment_disputes set state = 'under_review' where id = d1;
  perform pg_temp.expect(format($q$update public.payment_disputes set state = 'needs_response' where id = %L$q$, d1), 'payment_state_transition_invalid');
  update public.payment_disputes set state = 'lost', closed_at = now(), outcome = 'lost' where id = d1;
  perform pg_temp.expect(format(
    $q$insert into public.payment_refunds (receivable_id, original_payment_id, provider, amount_cents, currency, reason, idempotency_key)
       values (%L, %L, 'stripe', 1, 'EUR', 'blocked by the lost dispute', 'l18-rf-lost')$q$, r1, gw), 'refund_blocked_dispute');
  perform pg_temp.expect(format($q$update public.payment_disputes set state = 'won' where id = %L$q$, d1), 'payment_state_transition_invalid');
  perform pg_temp.expect(format($q$delete from public.payment_disputes where id = %L$q$, d1), 'gateway_record_immutable');
  select count(*) into n from public.payments where receivable_id = r1 and kind = 'reversal' and reason like '%dispute%';
  perform pg_temp.ok(n = 0, 'no dispute movement in the ledger');

  insert into public.payment_disputes (provider, external_id, payment_id, amount_cents, currency, reason)
  values ('stripe', 'dp_l18_4', gw4, 3000, 'EUR', 'product_not_received') returning id into d3;
  perform set_config('request.jwt.claims', json_build_object('sub', admin_id::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform pg_temp.expect(format($q$select public.refund_payment(%L, 1, 'cash', null, 'blocked by the dispute', null, null)$q$, r4), 'refund_blocked_dispute');
  reset role;
  perform pg_temp.expect(format(
    $q$insert into public.payment_refunds (receivable_id, original_payment_id, provider, amount_cents, currency, reason, idempotency_key)
       values (%L, %L, 'stripe', 100, 'EUR', 'blocked while open', 'l18-rf4-open')$q$, r4, gw4), 'refund_blocked_dispute');
  update public.payment_disputes set state = 'won', closed_at = now(), outcome = 'won' where id = d3;
  insert into public.payment_refunds (receivable_id, original_payment_id, provider, amount_cents, currency, reason, idempotency_key)
  values (r4, gw4, 'stripe', 100, 'EUR', 'a won dispute does not block', 'l18-rf4-won');

  -- R1: the dispute blocks refunds for the whole receivable, with or without a linked original
  insert into public.payment_disputes (provider, external_id, payment_id, amount_cents, currency, reason)
  values ('stripe', 'dp_l18_6', gw6, 6000, 'EUR', 'fraudulent') returning id into d6;
  perform set_config('request.jwt.claims', json_build_object('sub', admin_id::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform pg_temp.expect(format($q$select public.refund_payment(%L, 4000, 'cash', null, 'linked to the manual receipt', %L, null)$q$, r6, man6),
    'refund_blocked_dispute');
  perform pg_temp.expect(format($q$select public.refund_payment(%L, 4000, 'cash', null, 'no original', null, null)$q$, r6),
    'refund_blocked_dispute');
  reset role;
  perform pg_temp.expect(format(
    $q$insert into public.payment_refunds (receivable_id, original_payment_id, provider, amount_cents, currency, reason, idempotency_key)
       values (%L, %L, 'stripe', 50, 'EUR', 'other payment of the same receivable', 'l18-rf6b')$q$, r6, gw6b), 'refund_blocked_dispute');
  update public.payment_disputes set state = 'won', closed_at = now(), outcome = 'won' where id = d6;
  perform set_config('request.jwt.claims', json_build_object('sub', admin_id::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform pg_temp.ok(public.refund_payment(r6, 4000, 'cash', null, 'won dispute frees the refund', man6, null) is not null,
    'manual refund is accepted once the dispute is won');
  reset role;

  -- exceptions
  perform pg_temp.expect($q$insert into public.payment_exceptions (kind) values ('made_up')$q$, 'payment_exceptions_kind_check');
  insert into public.payment_exceptions (kind, session_id, event_id, details, dedupe_key)
  values ('amount_mismatch', s1, e1, '{"expected":5000,"got":4000}'::jsonb, 'l18-ex-1') returning id into xe1;
  insert into public.payment_exceptions (kind, details, dedupe_key)
  values ('dispute_open', '{"payment":"x"}'::jsonb, 'dispute:dp_l18_1:open') returning id into xe2;
  insert into public.payment_exceptions (kind, details, dedupe_key)
  values ('dispute_lost', '{"payment":"x"}'::jsonb, 'dispute:dp_l18_1:lost');
  perform pg_temp.expect($q$insert into public.payment_exceptions (kind, dedupe_key) values ('late_payment', 'l18-ex-1')$q$, 'payment_exceptions_dedupe_uniq');
  perform pg_temp.expect(format($q$update public.payment_exceptions set state = 'resolved' where id = %L$q$, xe1), 'payment_exceptions_resolved_check');
  perform pg_temp.expect(format($q$update public.payment_exceptions set details = '{}'::jsonb where id = %L$q$, xe1), 'gateway_record_immutable');
  perform pg_temp.expect(format($q$select public.payment_exception_redact(%L)$q$, xe1), 'gateway_record_invalid');
  update public.payment_exceptions set state = 'resolved', resolved_at = now(), resolved_by = admin_id, resolution = 'refunded' where id = xe1;
  perform pg_temp.expect(format($q$update public.payment_exceptions set resolution = 'again' where id = %L$q$, xe1), 'gateway_record_immutable');
  perform pg_temp.expect(format($q$update public.payment_exceptions set details = '{"a":1}'::jsonb where id = %L$q$, xe1), 'gateway_record_immutable');
  perform public.payment_exception_redact(xe1);
  perform public.payment_exception_redact(xe1);
  perform pg_temp.ok((select details = '{}'::jsonb and details_redacted_at is not null and state = 'resolved' and resolution = 'refunded'
                        from public.payment_exceptions where id = xe1), 'redaction empties details and keeps the decision');
  perform pg_temp.expect(format($q$update public.payment_exceptions set details = '{"a":1}'::jsonb where id = %L$q$, xe1), 'gateway_record_immutable');
  perform pg_temp.expect(format($q$delete from public.payment_exceptions where id = %L$q$, xe1), 'gateway_record_immutable');
  perform pg_temp.expect(format($q$select public.payment_exception_redact(%L)$q$, xe2), 'gateway_record_invalid');

  -- jobs
  j1 := public.jobs_enqueue('email.send', 'l18:email:1', '{"order":"x"}'::jsonb, null, 3);
  perform pg_temp.ok(public.jobs_enqueue('email.send', 'l18:email:1') = j1, 'same dedupe key returns the same job');
  perform pg_temp.expect($q$select public.jobs_enqueue('other.kind', 'l18:email:1')$q$, 'job_invalid');
  perform pg_temp.expect($q$select public.jobs_enqueue(null, 'l18:k')$q$, 'job_invalid');
  perform pg_temp.expect($q$select public.jobs_enqueue('Bad Kind', 'l18:k')$q$, 'jobs_kind_check');
  perform pg_temp.expect($q$select public.jobs_enqueue('email.send', 'l18:k', '[]'::jsonb)$q$, 'jobs_payload_check');
  perform pg_temp.expect($q$select public.jobs_enqueue('email.send', 'l18:k', '{}'::jsonb, null, 0)$q$, 'jobs_max_attempts_check');
  j2 := public.jobs_enqueue('email.send', 'l18:later', '{"to":"a@b.c"}'::jsonb, now() + interval '1 hour', 3);
  perform pg_temp.expect($q$select * from public.jobs_claim(0, 'w1')$q$, 'job_invalid');
  perform pg_temp.expect($q$select * from public.jobs_claim(5, '  ')$q$, 'job_invalid');
  perform pg_temp.expect($q$select * from public.jobs_claim(5, 'w1', interval '1 second')$q$, 'job_invalid');
  select count(*) into n from public.jobs_claim(50, 'w1');
  perform pg_temp.ok(n = 1, 'only the ready job is claimed');
  select * into jr from public.jobs where id = j1;
  perform pg_temp.ok(jr.state = 'running' and jr.attempts = 1 and jr.locked_by = 'w1' and jr.locked_until > now()
    and jr.claim_token is not null, 'claim locks the job and issues a token');
  tk := jr.claim_token;
  select count(*) into n from public.jobs_claim(50, 'w1');
  perform pg_temp.ok(n = 0, 'a leased job is not claimed again, not even by the same worker');
  perform pg_temp.expect(format($q$select public.jobs_complete(%L, gen_random_uuid())$q$, j1), 'job_lock_lost');
  perform pg_temp.expect(format($q$select public.jobs_complete(%L, null)$q$, j1), 'job_lock_lost');
  perform pg_temp.expect(format($q$select public.jobs_fail(%L, gen_random_uuid(), 'x')$q$, j1), 'job_lock_lost');
  perform pg_temp.expect(format($q$select public.jobs_fail(%L, %L, 'x', true, 0)$q$, j1, tk), 'job_invalid');
  perform pg_temp.expect($q$select public.jobs_complete(gen_random_uuid(), gen_random_uuid())$q$, 'job_not_found');
  st := public.jobs_fail(j1, tk, 'boom');
  select * into jr from public.jobs where id = j1;
  perform pg_temp.ok(st = 'failed' and jr.state = 'failed' and jr.locked_by is null and jr.claim_token is null and jr.last_error = 'boom'
    and jr.run_at between now() + interval '25 seconds' and now() + interval '35 seconds', 'first failure backs off 30s');
  perform pg_temp.expect(format($q$select public.jobs_complete(%L, %L)$q$, j1, tk), 'job_lock_lost');
  select count(*) into n from public.jobs_claim(50, 'w1');
  perform pg_temp.ok(n = 0, 'a backed-off job is not ready');
  update public.jobs set run_at = now() where id = j1;
  select count(*) into n from public.jobs_claim(50, 'w1');
  perform pg_temp.ok(n = 1, 'a failed job is claimed again when due');
  select claim_token into tk2 from public.jobs where id = j1;
  perform pg_temp.ok(tk2 is distinct from tk, 'every claim has its own token');
  perform pg_temp.expect(format($q$select public.jobs_fail(%L, %L, 'stale')$q$, j1, tk), 'job_lock_lost');
  st := public.jobs_fail(j1, tk2, 'boom 2');
  select * into jr from public.jobs where id = j1;
  perform pg_temp.ok(jr.attempts = 2 and jr.run_at between now() + interval '55 seconds' and now() + interval '65 seconds', 'second failure backs off 60s');
  update public.jobs set run_at = now() where id = j1;
  perform public.jobs_claim(50, 'w1');
  select claim_token into tk from public.jobs where id = j1;
  st := public.jobs_fail(j1, tk, 'boom 3');
  perform pg_temp.ok(st = 'dead' and (select state = 'dead' and attempts = 3 and claim_token is null from public.jobs where id = j1), 'last attempt makes the job dead');
  perform pg_temp.expect(format($q$select public.jobs_complete(%L, %L)$q$, j1, tk), 'job_lock_lost');
  perform pg_temp.expect(format($q$update public.jobs set state = 'queued' where id = %L$q$, j1), 'payment_state_transition_invalid');
  perform pg_temp.expect(format($q$update public.jobs set state = 'queued', attempts = 0 where id = %L$q$, j1), 'gateway_record_immutable');
  update public.jobs set run_at = now() where id = j2;
  perform public.jobs_claim(50, 'w3');
  select claim_token into tk from public.jobs where id = j2;
  perform public.jobs_complete(j2, tk);
  perform public.jobs_complete(j2, tk);
  perform pg_temp.ok((select state = 'done' and completed_at is not null and locked_by is null and claim_token is null from public.jobs where id = j2),
    'complete finishes the job');
  perform pg_temp.expect(format($q$update public.jobs set state = 'queued' where id = %L$q$, j2), 'payment_state_transition_invalid');
  perform pg_temp.expect(format($q$update public.jobs set payload = '{"to":"other"}'::jsonb where id = %L$q$, j2), 'gateway_record_immutable');
  perform public.jobs_redact(j2);
  perform public.jobs_redact(j2);
  perform pg_temp.ok((select payload = '{}'::jsonb and payload_redacted_at is not null and state = 'done' from public.jobs where id = j2),
    'redaction empties the payload of a finished job');
  perform pg_temp.expect(format($q$update public.jobs set payload = '{"to":"back"}'::jsonb where id = %L$q$, j2), 'gateway_record_immutable');
  perform public.jobs_redact(j1);
  perform pg_temp.expect($q$select public.jobs_redact(gen_random_uuid())$q$, 'job_not_found');

  j3 := public.jobs_enqueue('payment.expire', 'l18:lease', '{}'::jsonb, null, 2);
  perform public.jobs_claim(50, 'w4', interval '30 seconds');
  select claim_token into tk from public.jobs where id = j3;
  perform pg_temp.expect(format($q$select public.jobs_redact(%L)$q$, j3), 'job_invalid');
  update public.jobs set locked_until = now() - interval '1 second' where id = j3;
  select count(*) into n from public.jobs_claim(50, 'w4');
  select claim_token into tk2 from public.jobs where id = j3;
  perform pg_temp.ok(n = 1 and tk2 is distinct from tk and (select locked_by = 'w4' and attempts = 2 from public.jobs where id = j3),
    'an expired lease is taken over, even by the same worker name, with a new token');
  perform pg_temp.expect(format($q$select public.jobs_complete(%L, %L)$q$, j3, tk), 'job_lock_lost');
  perform pg_temp.expect(format($q$select public.jobs_fail(%L, %L, 'stale')$q$, j3, tk), 'job_lock_lost');
  update public.jobs set locked_until = now() - interval '1 second' where id = j3;
  select count(*) into n from public.jobs_claim(50, 'w6');
  perform pg_temp.ok(n = 0 and (select state = 'dead' and last_error = 'lease_expired' and claim_token is null from public.jobs where id = j3),
    'an expired lease at max attempts becomes dead');
  j3 := public.jobs_enqueue('payment.expire', 'l18:fatal');
  perform public.jobs_claim(50, 'w7');
  select claim_token into tk from public.jobs where id = j3;
  perform pg_temp.ok(public.jobs_fail(j3, tk, 'fatal', false) = 'dead', 'a non retryable failure is dead at once');
  perform pg_temp.expect(format($q$delete from public.jobs where id = %L$q$, j3), 'gateway_record_immutable');
  perform pg_temp.expect(format($q$update public.jobs set kind = 'x.y' where id = %L$q$, j3), 'gateway_record_immutable');

  -- privileges: functions only for service_role
  set local role anon;
  perform pg_temp.expect($q$select public.jobs_enqueue('a.b', 'l18:anon')$q$, 'permission denied');
  perform pg_temp.expect($q$select * from public.jobs_claim(1, 'w')$q$, 'permission denied');
  perform pg_temp.expect($q$select * from public.payment_sessions$q$, 'permission denied');
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', admin_id::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform pg_temp.expect($q$select public.jobs_enqueue('a.b', 'l18:auth')$q$, 'permission denied');
  perform pg_temp.expect($q$select * from public.jobs_claim(1, 'w')$q$, 'permission denied');
  perform pg_temp.expect(format($q$select public.jobs_complete(%L, gen_random_uuid())$q$, j2), 'permission denied');
  perform pg_temp.expect(format($q$select public.jobs_fail(%L, gen_random_uuid(), 'x')$q$, j2), 'permission denied');
  perform pg_temp.expect(format($q$select public.jobs_redact(%L)$q$, j2), 'permission denied');
  perform pg_temp.expect(format($q$select public.payment_exception_redact(%L)$q$, xe1), 'permission denied');
  perform pg_temp.expect($q$insert into public.jobs (kind, dedupe_key) values ('a.b', 'l18:direct')$q$, 'permission denied');
  perform pg_temp.expect($q$update public.jobs set last_error = 'x'$q$, 'permission denied');
  perform pg_temp.expect($q$delete from public.jobs$q$, 'permission denied');
  perform pg_temp.expect($q$insert into public.payment_sessions (provider, kind, receivable_id, amount_cents, currency, expires_at, idempotency_key)
    values ('stripe', 'receivable', gen_random_uuid(), 1, 'EUR', now() + interval '1 hour', 'l18-direct')$q$, 'permission denied');
  perform pg_temp.expect($q$update public.payment_refunds set reason = 'x'$q$, 'permission denied');
  perform pg_temp.expect($q$delete from public.payment_gateway_events$q$, 'permission denied');
  perform pg_temp.expect($q$truncate public.jobs cascade$q$, 'permission denied');
  perform pg_temp.expect($q$truncate public.payment_sessions cascade$q$, 'permission denied');
  select count(*) into vis from public.payment_sessions;
  perform pg_temp.ok(vis >= 3, 'admin reads sessions');
  select count(*) into vis from public.jobs;
  perform pg_temp.ok(vis >= 3, 'admin reads jobs');
  select count(*) into vis from public.payment_gateway_events;
  perform pg_temp.ok(vis >= 3, 'admin reads events');
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid()::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into vis from public.payment_sessions;
  perform pg_temp.ok(vis = 0, 'a user without payments.view sees no sessions');
  select count(*) into vis from public.payment_refunds;
  perform pg_temp.ok(vis = 0, 'a user without payments.view sees no refunds');
  select count(*) into vis from public.payment_disputes;
  perform pg_temp.ok(vis = 0, 'a user without payments.view sees no disputes');
  select count(*) into vis from public.payment_gateway_events;
  perform pg_temp.ok(vis = 0, 'a user without payments.gateway sees no events');
  select count(*) into vis from public.jobs;
  perform pg_temp.ok(vis = 0, 'a user without payments.gateway sees no jobs');
  select count(*) into vis from public.payment_exceptions;
  perform pg_temp.ok(vis = 0, 'a user without payments.gateway sees no exceptions');
  reset role;

  pv_user := gen_random_uuid();
  insert into auth.users (id, email) values (pv_user, 'l18-view@example.test');
  insert into public.roles (key, name) values ('l18_view', 'l18_view') returning id into pv_role;
  insert into public.role_actions (role_id, action_key) values (pv_role, 'payments.view');
  update public.profiles set status = 'approved', role_id = pv_role where id = pv_user;
  perform pg_temp.ok((select status = 'approved' and role_id = pv_role from public.profiles where id = pv_user),
    'the test user has an approved profile with payments.view only');
  perform set_config('request.jwt.claims', json_build_object('sub', pv_user::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into vis from public.payment_sessions;
  perform pg_temp.ok(vis >= 3, 'payments.view alone reads sessions');
  select count(*) into vis from public.payment_refunds;
  perform pg_temp.ok(vis >= 3, 'payments.view alone reads refunds');
  select count(*) into vis from public.payment_disputes;
  perform pg_temp.ok(vis >= 3, 'payments.view alone reads disputes');
  select count(*) into vis from public.payment_gateway_events;
  perform pg_temp.ok(vis = 0, 'payments.view alone does not read events');
  select count(*) into vis from public.payment_exceptions;
  perform pg_temp.ok(vis = 0, 'payments.view alone does not read exceptions');
  select count(*) into vis from public.jobs;
  perform pg_temp.ok(vis = 0, 'payments.view alone does not read jobs');
  reset role;

  if exists (select 1 from pg_roles where rolname = 'service_role') then
    set local role service_role;
    perform pg_temp.ok(public.jobs_enqueue('email.send', 'l18:svc') is not null, 'service_role can enqueue');
    perform pg_temp.expect($q$delete from public.jobs$q$, 'permission denied');
    perform pg_temp.expect($q$delete from public.payment_sessions$q$, 'permission denied');
    perform pg_temp.expect($q$truncate public.jobs cascade$q$, 'permission denied');
    perform pg_temp.expect($q$truncate public.payment_gateway_events cascade$q$, 'permission denied');
    perform pg_temp.expect($q$truncate public.payment_refunds cascade$q$, 'permission denied');
    reset role;
  end if;

  perform pg_temp.expect('truncate public.jobs cascade', 'gateway_record_immutable');
  perform pg_temp.expect('truncate public.payment_sessions cascade', 'gateway_record_immutable');
  perform pg_temp.expect('truncate public.payment_gateway_events cascade', 'gateway_record_immutable');
  perform pg_temp.expect('truncate public.payment_refunds cascade', 'gateway_record_immutable');
  perform pg_temp.expect('truncate public.payment_disputes cascade', 'gateway_record_immutable');
  perform pg_temp.expect('truncate public.payment_exceptions cascade', 'gateway_record_immutable');

  select count(*) into n from pg_proc f join pg_namespace s on s.oid = f.pronamespace
   where s.nspname = 'public'
     and f.proname in ('jobs_enqueue', 'jobs_claim', 'jobs_complete', 'jobs_fail', 'jobs_redact', 'payment_exception_redact')
     and (has_function_privilege('anon', f.oid, 'execute') or has_function_privilege('authenticated', f.oid, 'execute'));
  perform pg_temp.ok(n = 0, 'service functions are not executable by anon or authenticated');
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    select count(*) into n from pg_proc f join pg_namespace s on s.oid = f.pronamespace
     where s.nspname = 'public'
       and f.proname in ('jobs_enqueue', 'jobs_claim', 'jobs_complete', 'jobs_fail', 'jobs_redact', 'payment_exception_redact')
       and has_function_privilege('service_role', f.oid, 'execute');
    perform pg_temp.ok(n = 6, 'service functions are executable by service_role');
  end if;

  raise exception 'L18 rollback marker';
exception when others then
  if sqlerrm <> 'L18 rollback marker' then raise; end if;
end $$;

rollback;
