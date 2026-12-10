-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L19.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY:
-- it moves existing events and sessions out of the way and takes row locks, advisory locks and strong table locks)
-- Needs the migrations up to 20261203000200 (the gateway functions and the effect sign CHECK); it also passes after 20261204000100 (L20), whose hooks are tested in L20.sql. Runs as the connecting (owner) role; it checks grants by catalog.
-- Not covered here: true concurrency (two sessions at once). The race branches are exercised by replaying the
-- same external_ref under different event ids, which takes the same ON CONFLICT path.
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

create function pg_temp.pl(p_kind text, p_refs jsonb, p_money jsonb default null, p_extra jsonb default '{}'::jsonb)
returns jsonb
language sql as $$
  select jsonb_strip_nulls(jsonb_build_object('kind', p_kind, 'refs', p_refs, 'money', p_money)) || p_extra
$$;

create function pg_temp.succ(p_session text, p_pi text, p_amount bigint, p_currency text, p_extra jsonb default '{}'::jsonb)
returns jsonb
language sql as $$
  select pg_temp.pl('payment.succeeded', jsonb_build_object('sessionId', p_session, 'paymentId', p_pi),
                    jsonb_build_object('amountCents', p_amount, 'currency', p_currency), p_extra)
$$;

create function pg_temp.mk(p_event_id text, p_payload jsonb, p_livemode boolean default false) returns uuid
language plpgsql as $$
declare
  v_id uuid;
begin
  insert into public.payment_gateway_events (provider, event_id, type, livemode, payload)
  values ('stripe', p_event_id, 'test.event', p_livemode, p_payload)
  returning id into v_id;
  return v_id;
end $$;

do $$
declare
  o uuid[] := array(select gen_random_uuid() from generate_series(1, 18));
  r uuid[] := array[]::uuid[];
  i int;
  s1 jsonb;
  s2 jsonb;
  s3 jsonb;
  s4 jsonb;
  s5 jsonb;
  s6 jsonb;
  s7a jsonb;
  s7b jsonb;
  s8 jsonb;
  s8b jsonb;
  s10 jsonb;
  s9 jsonb;
  s11a jsonb;
  s11b jsonb;
  s12 jsonb;
  s13 jsonb;
  s16 jsonb;
  s17 jsonb;
  s18a jsonb;
  s18b jsonb;
  nb int;
  ev3 uuid;
  res jsonb;
  sw jsonb;
  ev uuid;
  ev2 uuid;
  evf uuid;
  evr uuid;
  gwpay uuid;
  n bigint;
  st text;
begin
  update public.payment_gateway_events set next_attempt_at = now() + interval '1 day' where state in ('received', 'failed');

  for i in 1 .. 18 loop
    insert into public.orders (id, status) values (o[i], 'draft');
  end loop;
  r := array[
    public.receivable_create(o[1], null, null, 5000, 0, null),
    public.receivable_create(o[2], null, null, 3000, 0, null),
    public.receivable_create(o[3], null, null, 2000, 0, null),
    public.receivable_create(o[4], null, null, 2000, 0, null),
    public.receivable_create(o[5], null, null, 2000, 0, null),
    public.receivable_create(o[6], null, null, 1000, 0, null),
    public.receivable_create(o[7], null, null, 4000, 0, null),
    public.receivable_create(o[8], null, null, 1500, 0, null),
    public.receivable_create(o[9], null, null, 1000, 0, null),
    public.receivable_create(o[10], null, null, 1000, 0, null),
    public.receivable_create(o[11], null, null, 2000, 0, null),
    public.receivable_create(o[12], null, null, 1500, 0, null),
    public.receivable_create(o[13], null, null, 1000, 0, null),
    public.receivable_create(o[14], null, null, 1000, 0, null),
    public.receivable_create(o[15], null, null, 1000, 0, null),
    public.receivable_create(o[16], null, null, 1000, 0, null),
    public.receivable_create(o[17], null, null, 1000, 0, null),
    public.receivable_create(o[18], null, null, 1500, 0, null)];

  -- grants: only service_role executes the five functions; the helpers are internal
  select count(*) into n from pg_proc f join pg_namespace s on s.oid = f.pronamespace
   where s.nspname = 'public'
     and f.proname in ('payment_session_create', 'payment_session_attach', 'payments_record_gateway',
                       'gateway_event_process', 'gateway_events_sweep', 'payment_session_expire_stale')
     and (has_function_privilege('anon', f.oid, 'execute') or has_function_privilege('authenticated', f.oid, 'execute'));
  perform pg_temp.ok(n = 0, 'gateway functions are not executable by anon or authenticated');
  select count(*) into n from pg_proc f, aclexplode(coalesce(f.proacl, acldefault('f', f.proowner))) a
   where f.pronamespace = 'public'::regnamespace and a.grantee = 0 and a.privilege_type = 'EXECUTE'
     and f.proname in ('payment_session_create', 'payment_session_attach', 'payments_record_gateway',
                       'gateway_event_process', 'gateway_events_sweep', 'gateway_event_apply', 'payment_session_expire_stale',
                       'gateway_event_lock_session', 'gateway_event_peek_session',
                       'payment_session_lock', 'payment_exception_open', 'payment_dispute_exposure');
  perform pg_temp.ok(n = 0, 'gateway functions are not executable by public');
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    select count(*) into n from pg_proc f join pg_namespace s on s.oid = f.pronamespace
     where s.nspname = 'public'
       and f.proname in ('payment_session_create', 'payment_session_attach', 'payments_record_gateway',
                         'gateway_event_process', 'gateway_events_sweep', 'payment_session_expire_stale')
       and has_function_privilege('service_role', f.oid, 'execute');
    perform pg_temp.ok(n = 6, 'gateway functions are executable by service_role');
    select count(*) into n from pg_proc f join pg_namespace s on s.oid = f.pronamespace
     where s.nspname = 'public'
       and f.proname in ('gateway_event_apply', 'gateway_event_lock_session', 'payment_session_lock',
                         'payment_exception_open', 'payment_dispute_exposure', 'gateway_event_peek_session')
       and has_function_privilege('service_role', f.oid, 'execute');
    perform pg_temp.ok(n = 0, 'internal helpers are not executable by service_role');
  end if;

  -- payment_session_create: the server decides the amount, currency and expiry
  s1 := public.payment_session_create(p_idempotency_key => 'l19-s1', p_receivable => r[1],
                                      p_allowed_methods => array['Card', 'card', 'mbway', ' '], p_provider => 'Stripe');
  perform pg_temp.ok((s1 ->> 'amount_cents')::bigint = 5000, 'session amount = amount to collect');
  perform pg_temp.ok(s1 ->> 'currency' = 'EUR' and s1 ->> 'provider' = 'stripe' and s1 ->> 'state' = 'created',
                     'session currency, provider lower case, state created');
  perform pg_temp.ok((s1 ->> 'order_id')::uuid = o[1], 'session order comes from the receivable');
  perform pg_temp.ok(s1 -> 'allowed_methods' = '["card","mbway"]'::jsonb, 'allowed methods normalized');
  perform pg_temp.ok((s1 ->> 'expires_at')::timestamptz between now() + interval '31 minutes' and now() + interval '32 minutes',
                     'session expires in 31 minutes (DI-33)');
  perform pg_temp.ok((s1 ->> 'created')::boolean, 'first call creates');
  res := public.payment_session_create(p_idempotency_key => 'l19-s1', p_receivable => r[1]);
  perform pg_temp.ok(res ->> 'session_id' = s1 ->> 'session_id' and not (res ->> 'created')::boolean,
                     'same idempotency key returns the same session');
  perform pg_temp.expect(format($q$select public.payment_session_create(p_idempotency_key => 'l19-s1', p_receivable => %L)$q$, r[2]),
    'payment_session_idempotency_conflict');
  perform pg_temp.expect(format($q$select public.payment_session_create(p_idempotency_key => 'l19-s1', p_receivable => %L, p_amount_cents => 100)$q$, r[1]),
    'payment_session_idempotency_conflict');
  perform pg_temp.expect(format($q$select public.payment_session_create(p_idempotency_key => 'l19-big', p_receivable => %L, p_amount_cents => 5001)$q$, r[1]),
    'payment_exceeds_balance');
  perform pg_temp.expect(format($q$select public.payment_session_create(p_idempotency_key => 'l19-zero', p_receivable => %L, p_amount_cents => 0)$q$, r[1]),
    'payment_invalid');
  perform pg_temp.expect($q$select public.payment_session_create(p_idempotency_key => 'l19-none')$q$, 'gateway_record_invalid');
  perform pg_temp.expect(format($q$select public.payment_session_create(p_idempotency_key => 'l19-both', p_receivable => %L, p_order => %L)$q$, r[1], o[1]),
    'gateway_record_invalid');
  perform pg_temp.expect(format($q$select public.payment_session_create(p_idempotency_key => 'l19-short', p_receivable => %L, p_expires_minutes => 30)$q$, r[2]),
    'payment_invalid');
  perform pg_temp.expect(format($q$select public.payment_session_create(p_idempotency_key => 'l19-badprov', p_receivable => %L, p_provider => 'bad provider')$q$, r[2]),
    'gateway_record_invalid');
  perform pg_temp.expect($q$select public.payment_session_create(p_idempotency_key => 'l19-norec', p_receivable => gen_random_uuid())$q$,
    'receivable_not_found');
  perform pg_temp.expect(format($q$select public.payment_session_create(p_idempotency_key => 'l19-hours', p_receivable => %L, p_expires_minutes => 1441)$q$, r[2]),
    'gateway_record_invalid');

  -- attach
  res := public.payment_session_attach(p_session => (s1 ->> 'session_id')::uuid, p_external_id => 'cs_l19_1', p_url_hint => 'hint');
  perform pg_temp.ok(res ->> 'state' = 'open' and res ->> 'external_id' = 'cs_l19_1', 'attach opens the session');
  res := public.payment_session_attach(p_session => (s1 ->> 'session_id')::uuid, p_external_id => 'cs_l19_1');
  perform pg_temp.ok(res ->> 'state' = 'open', 'attach is repeatable');
  perform pg_temp.expect(format($q$select public.payment_session_attach(p_session => %L, p_external_id => 'cs_other')$q$, s1 ->> 'session_id'),
    'gateway_record_invalid');
  perform pg_temp.expect($q$select public.payment_session_attach(p_session => gen_random_uuid(), p_external_id => 'cs_x')$q$,
    'payment_session_not_found');

  -- supersede and in-progress
  s7a := public.payment_session_create(p_idempotency_key => 'l19-s7a', p_order => o[7], p_amount_cents => 1500);
  perform pg_temp.ok((s7a ->> 'amount_cents')::bigint = 1500 and (s7a ->> 'receivable_id')::uuid = r[7],
                     'deposit below the amount to collect, receivable found by order');
  perform public.payment_session_attach(p_session => (s7a ->> 'session_id')::uuid, p_external_id => 'cs_l19_7a');
  s7b := public.payment_session_create(p_idempotency_key => 'l19-s7b', p_receivable => r[7]);
  perform pg_temp.ok((s7b ->> 'amount_cents')::bigint = 4000, 'new session defaults to the amount to collect');
  perform pg_temp.ok(s7b ->> 'superseded_session_id' = s7a ->> 'session_id' and s7b ->> 'superseded_external_id' = 'cs_l19_7a',
                     'the previous session is reported for expiry at the provider');
  perform pg_temp.ok((select state = 'expired' and superseded_by = (s7b ->> 'session_id')::uuid
                        from public.payment_sessions where id = (s7a ->> 'session_id')::uuid), 'previous session expired and superseded');
  select count(*) into n from public.payment_sessions where receivable_id = r[7] and state in ('created', 'open', 'processing');
  perform pg_temp.ok(n = 1, 'one active session per receivable');
  perform public.payment_session_attach(p_session => (s7b ->> 'session_id')::uuid, p_external_id => 'cs_l19_7b');
  update public.payment_sessions set state = 'processing' where id = (s7b ->> 'session_id')::uuid;
  perform pg_temp.expect(format($q$select public.payment_session_create(p_idempotency_key => 'l19-s7c', p_receivable => %L)$q$, r[7]),
    'payment_session_in_progress');
  perform pg_temp.ok((select state from public.payment_sessions where id = (s7b ->> 'session_id')::uuid) = 'processing',
                     'session in processing was not touched');

  -- success: payment recorded, filtered method_detail, session and event updated
  ev := pg_temp.mk('evt_l19_1', pg_temp.succ('cs_l19_1', 'pi_l19_1', 5000, 'EUR',
        '{"methodDetail":{"brand":"visa","last4":"4242","country":"PT","number":"4242424242424242","cvc":"123"}}'::jsonb));
  res := public.gateway_event_process(ev, false);
  perform pg_temp.ok(res ->> 'state' = 'processed' and res ->> 'result' = 'recorded', 'success event is processed and recorded');
  select id into gwpay from public.payments where provider = 'stripe' and external_ref = 'pi_l19_1';
  perform pg_temp.ok(gwpay is not null, 'payment row exists');
  perform pg_temp.ok((select source = 'gateway' and kind = 'receipt' and amount_cents = 5000 and effect_cents = 5000
                             and currency = 'EUR' and method = 'card' and receivable_id = r[1]
                        from public.payments where id = gwpay), 'payment fields');
  perform pg_temp.ok((select method_detail from public.payments where id = gwpay) = '{"brand":"visa","last4":"4242","country":"PT"}'::jsonb,
                     'method_detail keeps only the allowed keys');
  perform pg_temp.ok((select state from public.payment_sessions where id = (s1 ->> 'session_id')::uuid) = 'succeeded', 'session succeeded');
  perform pg_temp.ok((select state = 'processed' and payment_id = gwpay and session_id = (s1 ->> 'session_id')::uuid and processed_at is not null
                        from public.payment_gateway_events where id = ev), 'event processed with session and payment');
  perform pg_temp.ok(public.receivable_due(r[1]) - public.receivable_received(r[1]) = 0, 'receivable fully paid');

  -- idempotency by event and by external_ref
  res := public.gateway_event_process(ev, false);
  perform pg_temp.ok((res ->> 'replayed')::boolean and res ->> 'state' = 'processed', 'same event again is a replay');
  ev2 := pg_temp.mk('evt_l19_1b', pg_temp.succ('cs_l19_1', 'pi_l19_1', 5000, 'EUR'));
  res := public.gateway_event_process(ev2, false);
  perform pg_temp.ok(res ->> 'state' = 'processed' and res ->> 'result' = 'duplicate', 'same payment under another event id is a duplicate');
  select count(*) into n from public.payments where provider = 'stripe' and external_ref = 'pi_l19_1';
  perform pg_temp.ok(n = 1, 'one payment for the external_ref');
  res := public.payments_record_gateway('STRIPE', 'pi_l19_1', (s1 ->> 'session_id')::uuid, 5000, 'eur');
  perform pg_temp.ok(res ->> 'state' = 'duplicate' and (res ->> 'payment_id')::uuid = gwpay, 'direct call with other case is a duplicate');
  perform pg_temp.expect(format($q$insert into public.payment_gateway_events (provider, event_id, type, livemode, payload)
       values ('stripe', 'evt_l19_1', 'x', false, '{"kind":"ignored"}'::jsonb)$q$), 'payment_gateway_events_provider_event_uniq');

  -- out of order: expired and processing after success leave the session succeeded
  ev2 := pg_temp.mk('evt_l19_1c', pg_temp.pl('session.expired', '{"sessionId":"cs_l19_1"}'::jsonb));
  res := public.gateway_event_process(ev2, false);
  perform pg_temp.ok(res ->> 'state' = 'processed', 'expired after success is tolerated');
  ev2 := pg_temp.mk('evt_l19_1d', pg_temp.pl('payment.processing', '{"sessionId":"cs_l19_1"}'::jsonb));
  res := public.gateway_event_process(ev2, false);
  perform pg_temp.ok(res ->> 'state' = 'processed', 'processing after success is tolerated');
  perform pg_temp.ok((select state from public.payment_sessions where id = (s1 ->> 'session_id')::uuid) = 'succeeded',
                     'succeeded is terminal');

  -- amount mismatch: no payment, an exception, the event is processed
  s2 := public.payment_session_create(p_idempotency_key => 'l19-s2', p_receivable => r[2]);
  perform public.payment_session_attach(p_session => (s2 ->> 'session_id')::uuid, p_external_id => 'cs_l19_2');
  ev := pg_temp.mk('evt_l19_2', pg_temp.succ('cs_l19_2', 'pi_l19_2', 2999, 'EUR'));
  res := public.gateway_event_process(ev, false);
  perform pg_temp.ok(res ->> 'state' = 'processed' and res ->> 'result' = 'amount_mismatch', 'amount mismatch is processed');
  select count(*) into n from public.payments where receivable_id = r[2];
  perform pg_temp.ok(n = 0, 'amount mismatch records no payment');
  perform pg_temp.ok((select state from public.payment_sessions where id = (s2 ->> 'session_id')::uuid) = 'open', 'session stays open');
  select count(*) into n from public.payment_exceptions where kind = 'amount_mismatch' and session_id = (s2 ->> 'session_id')::uuid;
  perform pg_temp.ok(n = 1, 'one amount_mismatch exception');
  ev2 := pg_temp.mk('evt_l19_2b', pg_temp.succ('cs_l19_2', 'pi_l19_2', 2999, 'EUR'));
  perform public.gateway_event_process(ev2, false);
  select count(*) into n from public.payment_exceptions where kind = 'amount_mismatch' and session_id = (s2 ->> 'session_id')::uuid;
  perform pg_temp.ok(n = 1, 'the same mismatch under another event id does not duplicate the exception');
  ev2 := pg_temp.mk('evt_l19_2c', pg_temp.pl('payment.succeeded', '{"sessionId":"cs_l19_2","paymentId":"pi_l19_2c"}'::jsonb));
  res := public.gateway_event_process(ev2, false);
  perform pg_temp.ok(res ->> 'result' = 'amount_mismatch', 'a success without money never pays (I1)');
  select count(*) into n from public.payments where receivable_id = r[2];
  perform pg_temp.ok(n = 0, 'still no payment');

  perform pg_temp.expect(format($q$select public.payment_session_create(p_idempotency_key => 'l19-s2b', p_receivable => %L)$q$, r[2]),
    'payment_session_blocked_exception');
  update public.payment_exceptions set state = 'resolved', resolved_at = now(), resolution = 'checked'
   where session_id = (s2 ->> 'session_id')::uuid and state = 'open';
  res := public.payment_session_create(p_idempotency_key => 'l19-s2b', p_receivable => r[2]);
  perform pg_temp.ok((res ->> 'created')::boolean, 'resolved exceptions no longer block a new session (F1)');

  -- currency mismatch
  s3 := public.payment_session_create(p_idempotency_key => 'l19-s3', p_receivable => r[3]);
  perform public.payment_session_attach(p_session => (s3 ->> 'session_id')::uuid, p_external_id => 'cs_l19_3');
  ev := pg_temp.mk('evt_l19_3', pg_temp.succ('cs_l19_3', 'pi_l19_3', 2000, 'USD'));
  res := public.gateway_event_process(ev, false);
  perform pg_temp.ok(res ->> 'state' = 'processed' and res ->> 'result' = 'currency_mismatch', 'currency mismatch is processed');
  select count(*) into n from public.payments where receivable_id = r[3];
  perform pg_temp.ok(n = 0, 'currency mismatch records no payment');
  select count(*) into n from public.payment_exceptions where kind = 'currency_mismatch' and session_id = (s3 ->> 'session_id')::uuid;
  perform pg_temp.ok(n = 1, 'one currency_mismatch exception');

  -- expired session, then a matching payment: money is real, recorded with a late_payment exception
  s4 := public.payment_session_create(p_idempotency_key => 'l19-s4', p_receivable => r[4]);
  perform public.payment_session_attach(p_session => (s4 ->> 'session_id')::uuid, p_external_id => 'cs_l19_4');
  ev := pg_temp.mk('evt_l19_4a', pg_temp.pl('session.expired', '{"sessionId":"cs_l19_4"}'::jsonb));
  perform public.gateway_event_process(ev, false);
  perform pg_temp.ok((select state from public.payment_sessions where id = (s4 ->> 'session_id')::uuid) = 'expired', 'expired event expires the session');
  ev := pg_temp.mk('evt_l19_4b', pg_temp.succ('cs_l19_4', 'pi_l19_4', 2000, 'EUR'));
  res := public.gateway_event_process(ev, false);
  perform pg_temp.ok(res ->> 'result' = 'recorded', 'payment after expiry is recorded');
  perform pg_temp.ok((select state from public.payment_sessions where id = (s4 ->> 'session_id')::uuid) = 'succeeded', 'expired session becomes succeeded');
  select count(*) into n from public.payment_exceptions where kind = 'late_payment' and session_id = (s4 ->> 'session_id')::uuid;
  perform pg_temp.ok(n = 1, 'late_payment exception');

  -- the receivable was paid another way after the session was created: the card money is recorded (DI-33) with duplicate_charge
  s5 := public.payment_session_create(p_idempotency_key => 'l19-s5', p_receivable => r[5]);
  perform public.payment_session_attach(p_session => (s5 ->> 'session_id')::uuid, p_external_id => 'cs_l19_5');
  perform public.payments_record(r[5], '[{"amountCents":1500,"method":"cash"}]'::jsonb, 'l19-manual5');
  ev := pg_temp.mk('evt_l19_5', pg_temp.succ('cs_l19_5', 'pi_l19_5', 2000, 'EUR'));
  res := public.gateway_event_process(ev, false);
  perform pg_temp.ok(res ->> 'result' = 'recorded', 'payment above the amount to collect is recorded');
  select count(*) into n from public.payments where receivable_id = r[5] and source = 'gateway';
  perform pg_temp.ok(n = 1, 'the gateway receipt is in the ledger');
  perform pg_temp.ok(public.receivable_received(r[5]) = 3500, 'received includes the excess');
  select count(*) into n from public.payment_exceptions where kind = 'duplicate_charge' and session_id = (s5 ->> 'session_id')::uuid;
  perform pg_temp.ok(n = 1, 'duplicate_charge exception');
  perform pg_temp.expect(format($q$select public.payment_session_create(p_idempotency_key => 'l19-s5b', p_receivable => %L)$q$, r[5]),
    'payment_session_blocked_exception');

  -- payment_intent failure is not terminal; an async failure is
  s8 := public.payment_session_create(p_idempotency_key => 'l19-s8', p_receivable => r[8]);
  perform public.payment_session_attach(p_session => (s8 ->> 'session_id')::uuid, p_external_id => 'cs_l19_8');
  ev := pg_temp.mk('evt_l19_8a', pg_temp.pl('payment.attempt_failed', '{"paymentId":"pi_l19_8x","sessionId":"cs_l19_8"}'::jsonb));
  res := public.gateway_event_process(ev, false);
  perform pg_temp.ok(res ->> 'state' = 'ignored', 'attempt failure is ignored');
  perform pg_temp.ok((select last_error from public.payment_gateway_events where id = ev) = 'attempt_failed_not_terminal', 'reason kept');
  perform pg_temp.ok((select state from public.payment_sessions where id = (s8 ->> 'session_id')::uuid) = 'open', 'session stays open after an attempt failure');
  ev := pg_temp.mk('evt_l19_8b', pg_temp.pl('payment.failed', '{"sessionId":"cs_l19_8"}'::jsonb));
  res := public.gateway_event_process(ev, false);
  perform pg_temp.ok(res ->> 'state' = 'processed', 'async failure is processed');
  perform pg_temp.ok((select state from public.payment_sessions where id = (s8 ->> 'session_id')::uuid) = 'failed', 'async failure fails the session');

  -- lower case provider, filtered method_detail, argument validation
  s8b := public.payment_session_create(p_idempotency_key => 'l19-s8b', p_receivable => r[8]);
  perform public.payment_session_attach(p_session => (s8b ->> 'session_id')::uuid, p_external_id => 'cs_l19_8b');
  res := public.payments_record_gateway('STRIPE', 'pi_l19_8', (s8b ->> 'session_id')::uuid, 1500, 'eur', 'card',
    '{"brand":"mastercard","type":"credit","last4":"abcd","number":"5555555555554444","wallet":{"a":"b"}}'::jsonb);
  perform pg_temp.ok(res ->> 'state' = 'recorded', 'direct record');
  perform pg_temp.ok((select provider = 'stripe' from public.payments where external_ref = 'pi_l19_8'), 'provider stored in lower case');
  perform pg_temp.ok((select method_detail from public.payments where external_ref = 'pi_l19_8') = '{"brand":"mastercard","type":"credit"}'::jsonb,
                     'forbidden keys and invalid values are dropped');
  perform pg_temp.ok(public.payments_method_detail_sanitize('{"number":"4242"}'::jsonb) is null, 'nothing allowed leaves null');
  perform pg_temp.expect(format($q$select public.payments_record_gateway('bad provider', 'pi_x', %L, 1500, 'EUR')$q$, s8b ->> 'session_id'),
    'gateway_record_invalid');
  perform pg_temp.expect(format($q$select public.payments_record_gateway('other', 'pi_x', %L, 1500, 'EUR')$q$, s8b ->> 'session_id'),
    'gateway_record_invalid');
  perform pg_temp.expect(format($q$select public.payments_record_gateway('stripe', 'pi_x', %L, 1500, 'EUR', 'cash')$q$, s8b ->> 'session_id'),
    'payment_invalid');
  perform pg_temp.expect($q$select public.payments_record_gateway('stripe', 'pi_x', gen_random_uuid(), 1500, 'EUR')$q$,
    'payment_session_not_found');
  perform pg_temp.expect(format($q$select public.payments_record_gateway('stripe', '   ', %L, 1500, 'EUR')$q$, s8b ->> 'session_id'),
    'gateway_record_invalid');

  -- livemode, refund and dispute hooks, unknown kinds
  ev := pg_temp.mk('evt_l19_live', pg_temp.succ('cs_l19_2', 'pi_l19_live', 3000, 'EUR'), true);
  res := public.gateway_event_process(ev, false);
  perform pg_temp.ok(res ->> 'state' = 'ignored' and (select last_error from public.payment_gateway_events where id = ev) = 'livemode_mismatch',
                     'livemode mismatch is ignored');
  select count(*) into n from public.payments where receivable_id = r[2];
  perform pg_temp.ok(n = 0, 'livemode mismatch pays nothing');
  foreach st in array array['refund.updated', 'charge.refunded', 'dispute.opened', 'dispute.updated', 'dispute.closed'] loop
    ev := pg_temp.mk('evt_l19_h_' || st, pg_temp.pl(st, '{"paymentId":"pi_l19_1"}'::jsonb));
    res := public.gateway_event_process(ev, false);
    perform pg_temp.ok(res ->> 'state' = 'processed'
                       or (res ->> 'state' = 'ignored'
                           and (select last_error from public.payment_gateway_events where id = ev) = 'handled_by_l20'),
                       'hook ' || st || ' (ignored before 20261204000100, an unmappable exception after it)');
  end loop;
  ev := pg_temp.mk('evt_l19_unk', pg_temp.pl('ignored', '{}'::jsonb, null, '{"reason":"unknown_type"}'::jsonb));
  perform pg_temp.ok(public.gateway_event_process(ev, false) ->> 'state' = 'ignored', 'ignored kind');
  ev := pg_temp.mk('evt_l19_unk2', pg_temp.pl('something.else', '{}'::jsonb));
  res := public.gateway_event_process(ev, false);
  perform pg_temp.ok(res ->> 'state' = 'ignored' and (select last_error from public.payment_gateway_events where id = ev) = 'unknown_kind',
                     'unknown kind is ignored with a reason');
  perform pg_temp.expect($q$select public.gateway_event_process(gen_random_uuid(), false)$q$, 'gateway_event_not_found');
  perform pg_temp.expect(format($q$select public.gateway_event_process(%L, null)$q$, ev), 'gateway_record_invalid');

  -- orphan, reference binding and checkout sessions
  ev := pg_temp.mk('evt_l19_orphan', pg_temp.succ('cs_unknown', 'pi_l19_orphan', 1000, 'EUR'));
  res := public.gateway_event_process(ev, false);
  perform pg_temp.ok(res ->> 'state' = 'processed' and res ->> 'result' = 'orphan_payment', 'unknown session is an orphan payment');
  select count(*) into n from public.payment_exceptions where kind = 'orphan_payment' and event_id = ev;
  perform pg_temp.ok(n = 1, 'orphan_payment exception');
  select count(*) into n from public.payments where external_ref = 'pi_l19_orphan';
  perform pg_temp.ok(n = 0, 'orphan records no payment');
  s6 := public.payment_session_create(p_idempotency_key => 'l19-s6', p_receivable => r[6]);
  ev := pg_temp.mk('evt_l19_6', pg_temp.pl('payment.succeeded',
        jsonb_build_object('sessionId', 'cs_l19_6', 'paymentId', 'pi_l19_6',
                           'reference', jsonb_build_object('kind', 'receivable', 'id', s6 ->> 'session_id')),
        '{"amountCents":1000,"currency":"EUR"}'::jsonb));
  res := public.gateway_event_process(ev, false);
  perform pg_temp.ok(res ->> 'result' = 'recorded', 'session found by reference before attach');
  perform pg_temp.ok((select external_id = 'cs_l19_6' and state = 'succeeded' from public.payment_sessions where id = (s6 ->> 'session_id')::uuid),
                     'external id bound from the event');
  insert into public.payment_sessions (provider, external_id, kind, checkout_id, amount_cents, currency, expires_at, idempotency_key)
  values ('stripe', 'cs_l19_co', 'checkout', pg_temp.mkco(1000), 1000, 'EUR', now() + interval '30 minutes', 'l19-co');
  ev := pg_temp.mk('evt_l19_co', pg_temp.succ('cs_l19_co', 'pi_l19_co', 1000, 'EUR'));
  res := public.gateway_event_process(ev, false);
  perform pg_temp.ok(res ->> 'result' = 'settle_failed', 'checkout session is not settled here');
  select count(*) into n from public.payment_exceptions where kind = 'settle_failed' and event_id = ev;
  perform pg_temp.ok(n = 1, 'settle_failed exception');
  select count(*) into n from public.payments where external_ref = 'pi_l19_co';
  perform pg_temp.ok(n = 0, 'checkout records no payment');

  -- a failing event rolls its effects back, backs off and is retried by the sweep
  s10 := public.payment_session_create(p_idempotency_key => 'l19-s10', p_receivable => r[10]);
  perform public.payment_session_attach(p_session => (s10 ->> 'session_id')::uuid, p_external_id => 'cs_l19_10');
  evf := pg_temp.mk('evt_l19_fail', pg_temp.succ('cs_l19_10', repeat('x', 201), 1000, 'EUR'));
  res := public.gateway_event_process(evf, false);
  perform pg_temp.ok(res ->> 'state' = 'failed' and position('gateway_record_invalid' in res ->> 'error') > 0, 'failure is returned, not raised');
  perform pg_temp.ok((select state = 'failed' and attempts = 1 and next_attempt_at > now() and position('gateway_record_invalid' in last_error) > 0
                        from public.payment_gateway_events where id = evf), 'event marked failed with backoff');
  select count(*) into n from public.payments where receivable_id = r[10];
  perform pg_temp.ok(n = 0, 'failed event left no payment');
  perform pg_temp.ok((select state from public.payment_sessions where id = (s10 ->> 'session_id')::uuid) = 'open', 'failed event left the session alone');
  evr := pg_temp.mk('evt_l19_recv', pg_temp.pl('payment.attempt_failed', '{"sessionId":"cs_l19_10"}'::jsonb));
  update public.payment_gateway_events set next_attempt_at = now() - interval '1 second' where id = evf;
  sw := public.gateway_events_sweep(false, 50, interval '0 seconds', 5);
  perform pg_temp.ok((sw ->> 'picked')::int >= 2, 'sweep picked the received and the due failed event');
  perform pg_temp.ok((select state = 'ignored' from public.payment_gateway_events where id = evr), 'received event processed by the sweep');
  perform pg_temp.ok((select state = 'failed' and attempts = 2 from public.payment_gateway_events where id = evf), 'failed event retried');
  update public.payment_gateway_events set next_attempt_at = now() - interval '1 second' where id = evf;
  sw := public.gateway_events_sweep(false, 50, interval '0 seconds', 2);
  perform pg_temp.ok((select attempts = 3 from public.payment_gateway_events where id = evf), 'the caller cannot lower the attempt cap');
  update public.payment_gateway_events set attempts = 10, next_attempt_at = now() - interval '1 second' where id = evf;
  sw := public.gateway_events_sweep(false, 50, interval '0 seconds', 100);
  perform pg_temp.ok((select attempts = 10 from public.payment_gateway_events where id = evf), 'event at the cap is not retried');
  perform pg_temp.ok((sw ->> 'exhausted')::int >= 1, 'newly exhausted events are counted');
  perform pg_temp.expect($q$select public.gateway_events_sweep(false, 0)$q$, 'gateway_record_invalid');
  perform pg_temp.expect($q$select public.gateway_events_sweep(null)$q$, 'gateway_record_invalid');

  -- F2: a success without the provider payment id records nothing
  s9 := public.payment_session_create(p_idempotency_key => 'l19-s9', p_receivable => r[9]);
  perform public.payment_session_attach(p_session => (s9 ->> 'session_id')::uuid, p_external_id => 'cs_l19_9');
  ev := pg_temp.mk('evt_l19_9', pg_temp.pl('payment.succeeded', '{"sessionId":"cs_l19_9"}'::jsonb, '{"amountCents":1000,"currency":"EUR"}'::jsonb));
  res := public.gateway_event_process(ev, false);
  perform pg_temp.ok(res ->> 'state' = 'processed' and res ->> 'result' = 'unrecordable', 'no payment id: nothing recorded');
  select count(*) into n from public.payments where receivable_id = r[9];
  perform pg_temp.ok(n = 0, 'no payment without the payment id');
  select count(*) into n from public.payment_exceptions where kind = 'unknown_event' and event_id = ev;
  perform pg_temp.ok(n = 1, 'unknown_event exception for the missing payment id');

  -- F4 and F7: a late payment on a superseded session expires the successor; the second event of the same payment is a replay
  s11a := public.payment_session_create(p_idempotency_key => 'l19-s11a', p_receivable => r[11]);
  perform public.payment_session_attach(p_session => (s11a ->> 'session_id')::uuid, p_external_id => 'cs_l19_11a');
  s11b := public.payment_session_create(p_idempotency_key => 'l19-s11b', p_receivable => r[11]);
  perform public.payment_session_attach(p_session => (s11b ->> 'session_id')::uuid, p_external_id => 'cs_l19_11b');
  ev := pg_temp.mk('evt_l19_11', pg_temp.succ('cs_l19_11a', 'pi_l19_11', 2000, 'EUR'));
  res := public.gateway_event_process(ev, false);
  perform pg_temp.ok(res ->> 'result' = 'recorded', 'late payment of the superseded session is recorded');
  perform pg_temp.ok((select state from public.payment_sessions where id = (s11b ->> 'session_id')::uuid) = 'expired',
                     'the successor session is expired');
  perform pg_temp.ok(res -> 'expired_sessions' -> 0 ->> 'external_id' = 'cs_l19_11b', 'the caller learns which session to expire at the provider');
  select count(*) into n from public.payment_exceptions where kind = 'late_payment' and session_id = (s11a ->> 'session_id')::uuid;
  perform pg_temp.ok(n = 1, 'late_payment exception');
  ev := pg_temp.mk('evt_l19_11x', pg_temp.pl('payment.succeeded', '{"paymentId":"pi_l19_11"}'::jsonb, '{"amountCents":2000,"currency":"EUR"}'::jsonb));
  res := public.gateway_event_process(ev, false);
  perform pg_temp.ok(res ->> 'result' = 'duplicate', 'the second event of the payment (no session id) is a duplicate, not an orphan');
  select count(*) into n from public.payment_exceptions where kind = 'orphan_payment' and event_id = ev;
  perform pg_temp.ok(n = 0, 'no orphan exception');

  -- success after the session failed: money is recorded, the session stays failed
  s12 := public.payment_session_create(p_idempotency_key => 'l19-s12', p_receivable => r[12]);
  perform public.payment_session_attach(p_session => (s12 ->> 'session_id')::uuid, p_external_id => 'cs_l19_12');
  ev := pg_temp.mk('evt_l19_12a', pg_temp.pl('payment.failed', '{"sessionId":"cs_l19_12"}'::jsonb));
  perform public.gateway_event_process(ev, false);
  ev := pg_temp.mk('evt_l19_12b', pg_temp.succ('cs_l19_12', 'pi_l19_12', 1500, 'EUR'));
  res := public.gateway_event_process(ev, false);
  perform pg_temp.ok(res ->> 'result' = 'recorded', 'success after a failed session is recorded');
  perform pg_temp.ok((select state from public.payment_sessions where id = (s12 ->> 'session_id')::uuid) = 'failed', 'session stays failed');
  select count(*) into n from public.payment_exceptions where kind = 'late_payment' and session_id = (s12 ->> 'session_id')::uuid;
  perform pg_temp.ok(n = 1, 'late_payment exception for a failed session');

  -- DI-33: a second confirmation of a session already paid is recorded and flagged
  ev := pg_temp.mk('evt_l19_1dup', pg_temp.succ('cs_l19_1', 'pi_l19_1_again', 5000, 'EUR'));
  res := public.gateway_event_process(ev, false);
  perform pg_temp.ok(res ->> 'result' = 'recorded', 'second payment on a paid session is recorded');
  select count(*) into n from public.payment_exceptions where kind = 'duplicate_charge' and session_id = (s1 ->> 'session_id')::uuid;
  perform pg_temp.ok(n = 1, 'duplicate_charge for the second confirmation');
  perform pg_temp.ok((select state from public.payment_sessions where id = (s1 ->> 'session_id')::uuid) = 'succeeded', 'session stays succeeded');

  -- sessions not attached: domain errors and ignored events, never a raw CHECK violation
  s17 := public.payment_session_create(p_idempotency_key => 'l19-s17', p_receivable => r[17]);
  perform pg_temp.expect(format($q$select public.payments_record_gateway('stripe', 'pi_l19_17', %L, 1000, 'EUR')$q$, s17 ->> 'session_id'),
    'payment_session_not_attached');
  ev := pg_temp.mk('evt_l19_17a', pg_temp.pl('payment.processing', jsonb_build_object('reference',
        jsonb_build_object('kind', 'receivable', 'id', s17 ->> 'session_id'))));
  res := public.gateway_event_process(ev, false);
  perform pg_temp.ok(res ->> 'state' = 'ignored' and (select last_error from public.payment_gateway_events where id = ev) = 'session_not_attached',
                     'processing found only by reference is ignored with a reason');
  ev := pg_temp.mk('evt_l19_17b', pg_temp.pl('payment.succeeded', jsonb_build_object('paymentId', 'pi_l19_17',
        'reference', jsonb_build_object('kind', 'receivable', 'id', s17 ->> 'session_id')), '{"amountCents":1000,"currency":"EUR"}'::jsonb));
  res := public.gateway_event_process(ev, false);
  perform pg_temp.ok(res ->> 'state' = 'processed' and res ->> 'result' = 'unrecordable', 'success on an unattached session is not recorded');
  select count(*) into n from public.payments where receivable_id = r[17];
  perform pg_temp.ok(n = 0, 'nothing recorded for the unattached session');
  ev := pg_temp.mk('evt_l19_nf', pg_temp.pl('payment.failed', '{"sessionId":"cs_nobody"}'::jsonb));
  res := public.gateway_event_process(ev, false);
  perform pg_temp.ok(res ->> 'state' = 'ignored'
                     and (select last_error from public.payment_gateway_events where id = ev) = 'session_not_found', 'unknown session on a failure event');

  -- attach with p_failed
  s16 := public.payment_session_create(p_idempotency_key => 'l19-s16', p_receivable => r[16]);
  res := public.payment_session_attach(p_session => (s16 ->> 'session_id')::uuid, p_failed => true);
  perform pg_temp.ok(res ->> 'state' = 'failed', 'attach with p_failed fails a created session');
  res := public.payment_session_attach(p_session => (s16 ->> 'session_id')::uuid, p_failed => true);
  perform pg_temp.ok(res ->> 'state' = 'failed', 'p_failed is repeatable');
  s16 := public.payment_session_create(p_idempotency_key => 'l19-s16b', p_receivable => r[16]);
  perform public.payment_session_attach(p_session => (s16 ->> 'session_id')::uuid, p_external_id => 'cs_l19_16');
  res := public.payment_session_attach(p_session => (s16 ->> 'session_id')::uuid, p_failed => true);
  perform pg_temp.ok(res ->> 'state' = 'open', 'p_failed does not fail an open session');

  -- ledger limit of a gateway refund movement (F6) and the exposure helper (M2)
  perform pg_temp.expect(format(
    $q$insert into public.payments (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, source, provider, external_ref, original_id, reason)
       values (%L, 'refund', 'card', 5001, -5001, current_date, gen_random_uuid(), 'gateway', 'stripe', 're_l19_big', %L, 'x')$q$, r[1], gwpay),
    'refund_exceeds');
  perform pg_temp.expect(format(
    $q$insert into public.payments (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, source, provider, external_ref, reason)
       values (%L, 'refund', 'card', 100, -100, current_date, gen_random_uuid(), 'gateway', 'stripe', 're_l19_noorig', 'x')$q$, r[1]),
    'refund_original_invalid');
  insert into public.payments (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, source, provider, external_ref, original_id, reason)
  values (r[1], 'refund', 'card', 3000, -3000, current_date, gen_random_uuid(), 'gateway', 'stripe', 're_l19_1', gwpay, 'x');
  perform pg_temp.expect(format(
    $q$insert into public.payments (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, source, provider, external_ref, original_id, reason)
       values (%L, 'refund', 'card', 2001, -2001, current_date, gen_random_uuid(), 'gateway', 'stripe', 're_l19_2', %L, 'x')$q$, r[1], gwpay),
    'refund_exceeds');
  insert into public.payment_disputes (provider, external_id, payment_id, amount_cents, currency)
  values ('stripe', 'dp_l19_1', gwpay, 2000, 'EUR');
  perform pg_temp.ok(public.payment_dispute_exposure(gwpay) = 5000, 'exposure = open disputes + refunds of the payment');
  perform pg_temp.expect(format($q$update public.payments set amount_cents = 1 where id = %L$q$, gwpay), 'payments_immutable');

  -- dispute guard: the UPDATE branch still validates
  update public.payment_disputes set state = 'under_review' where external_id = 'dp_l19_1';
  perform pg_temp.expect($q$update public.payment_disputes set amount_cents = 1 where external_id = 'dp_l19_1'$q$, 'gateway_record_immutable');
  perform pg_temp.expect($q$update public.payment_disputes set state = 'needs_response' where external_id = 'dp_l19_1'$q$, 'payment_state_transition_invalid');

  -- F6 branches: reversed original, other provider, received below the amount
  insert into public.payments (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, source, provider, external_ref)
  values (r[14], 'receipt', 'card', 1000, 1000, current_date, gen_random_uuid(), 'gateway', 'stripe', 'pi_l19_14')
  returning id into gwpay;
  insert into public.payments (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, source, provider, external_ref, original_id)
  values (r[14], 'reversal', 'card', 1000, -1000, current_date, gen_random_uuid(), 'gateway', 'stripe', 'rv_l19_14', gwpay);
  perform pg_temp.expect(format(
    $q$insert into public.payments (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, source, provider, external_ref, original_id, reason)
       values (%L, 'refund', 'card', 100, -100, current_date, gen_random_uuid(), 'gateway', 'stripe', 're_l19_rev', %L, 'x')$q$, r[14], gwpay),
    'refund_original_invalid');
  insert into public.payments (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, source, provider, external_ref)
  values (r[15], 'receipt', 'card', 1000, 1000, current_date, gen_random_uuid(), 'gateway', 'stripe', 'pi_l19_15')
  returning id into gwpay;
  perform pg_temp.expect(format(
    $q$insert into public.payments (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, source, provider, external_ref, original_id, reason)
       values (%L, 'refund', 'card', 100, -100, current_date, gen_random_uuid(), 'gateway', 'other', 're_l19_prov', %L, 'x')$q$, r[15], gwpay),
    'refund_original_invalid');
  insert into public.payments (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, source, provider, external_ref, original_id, reason)
  values (r[15], 'refund', 'card', 100, -100, current_date, gen_random_uuid(), 'gateway', 'stripe', 're_l19_ok', gwpay, 'x');
  insert into public.payments (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, reason)
  values (r[15], 'refund', 'cash', 800, -800, current_date, gen_random_uuid(), 'manual refund');
  perform pg_temp.expect(format(
    $q$insert into public.payments (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, source, provider, external_ref, original_id, reason)
       values (%L, 'refund', 'card', 200, -200, current_date, gen_random_uuid(), 'gateway', 'stripe', 're_l19_low', %L, 'x')$q$, r[15], gwpay),
    'refund_exceeds');

  -- F3: the effect sign follows the kind
  perform pg_temp.expect(format(
    $q$insert into public.payments (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id)
       values (%L, 'receipt', 'cash', 100, 99, current_date, gen_random_uuid())$q$, r[16]),
    'payments_effect_sign_check');
  perform pg_temp.expect(format(
    $q$insert into public.payments (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, reason)
       values (%L, 'refund', 'cash', 100, 100, current_date, gen_random_uuid(), 'x')$q$, r[16]),
    'payments_effect_sign_check');

  -- M1: a session stuck in processing is released by the sweep helper
  insert into public.payment_sessions (provider, kind, receivable_id, amount_cents, currency, expires_at, created_at, idempotency_key)
  values ('stripe', 'receivable', r[13], 1000, 'EUR', now() - interval '2 days', now() - interval '3 days', 'l19-s13');
  s13 := (select jsonb_build_object('session_id', id) from public.payment_sessions where idempotency_key = 'l19-s13');
  perform public.payment_session_attach(p_session => (s13 ->> 'session_id')::uuid, p_external_id => 'cs_l19_13');
  ev := pg_temp.mk('evt_l19_13', pg_temp.pl('payment.processing', '{"sessionId":"cs_l19_13"}'::jsonb));
  perform public.gateway_event_process(ev, false);
  perform pg_temp.ok((select state from public.payment_sessions where id = (s13 ->> 'session_id')::uuid) = 'processing', 'session in processing');
  res := public.payment_session_expire_stale(interval '1 hour');
  perform pg_temp.ok(res -> 'sessions' @> '[{"external_id":"cs_l19_13"}]'::jsonb, 'stale processing session expired');
  perform pg_temp.ok((select state from public.payment_sessions where id = (s7b ->> 'session_id')::uuid) = 'processing', 'a recent processing session is left alone');
  perform pg_temp.ok((select state from public.payment_sessions where id = (s13 ->> 'session_id')::uuid) = 'expired', 'state is expired');
  select count(*) into n from public.payment_exceptions where kind = 'unknown_event' and dedupe_key = 'stale_processing:' || (s13 ->> 'session_id');
  perform pg_temp.ok(n = 1, 'exception for the stale session');
  perform pg_temp.expect($q$select public.payment_session_expire_stale(interval '10 minutes')$q$, 'gateway_record_invalid');

  -- M2: exhausted events open an exception; the attempt cap is fixed by the server
  select count(*) into n from public.payment_exceptions where kind = 'unknown_event' and dedupe_key = 'event_exhausted:' || evf;
  perform pg_temp.ok(n = 1, 'exhausted event opened an exception');
  perform pg_temp.ok((select session_id = (s10 ->> 'session_id')::uuid from public.payment_exceptions
                       where dedupe_key = 'event_exhausted:' || evf), 'the exception carries the session (R3)');
  perform pg_temp.expect(format($q$select public.payment_session_create(p_idempotency_key => 'l19-s10b', p_receivable => %L)$q$, r[10]),
    'payment_session_blocked_exception');
  update public.payment_gateway_events set attempts = 10, next_attempt_at = now() - interval '1 second' where id = evf;
  sw := public.gateway_events_sweep(false, 50, interval '0 seconds', 100);
  perform pg_temp.ok((select attempts = 10 from public.payment_gateway_events where id = evf), 'the cap of 10 attempts applies whatever the caller asks');
  select count(*) into n from public.payment_exceptions where kind = 'unknown_event' and dedupe_key = 'event_exhausted:' || evf;
  perform pg_temp.ok(n = 1, 'one exception per exhausted event');
  select count(*) into n from public.payment_exceptions where kind = 'unknown_event' and dedupe_key = 'livemode:stripe:evt_l19_live';
  perform pg_temp.ok(n = 1, 'livemode mismatch on a payment opens an exception');

  -- sweep picks up an event left in processing
  ev3 := pg_temp.mk('evt_l19_stuck', pg_temp.pl('payment.attempt_failed', '{"sessionId":"cs_l19_8"}'::jsonb));
  update public.payment_gateway_events set state = 'processing' where id = ev3;
  sw := public.gateway_events_sweep(false, 50, interval '0 seconds', 5);
  perform pg_temp.ok((select state = 'ignored' from public.payment_gateway_events where id = ev3), 'sweep recovers an event stuck in processing');
  perform pg_temp.ok(sw ? 'stale_sessions', 'sweep reports the stale session pass');

  -- R1: more than 50 exhausted events all get an exception
  for i in 1 .. 51 loop
    ev3 := pg_temp.mk('evt_l19_ex_' || i, pg_temp.pl('payment.attempt_failed', '{"sessionId":"cs_l19_ex"}'::jsonb));
    update public.payment_gateway_events set state = 'processing', attempts = 10 where id = ev3;
    update public.payment_gateway_events set state = 'failed', next_attempt_at = now() + interval '1 day' where id = ev3;
  end loop;
  for i in 1 .. 6 loop
    sw := public.gateway_events_sweep(false, 1, interval '1 day', 5);
  end loop;
  select count(*) into nb from public.payment_exceptions where dedupe_key like 'event_exhausted:%'
     and event_id in (select id from public.payment_gateway_events where event_id like 'evt_l19_ex_%');
  perform pg_temp.ok(nb = 51, 'all 51 exhausted events have an exception');

  -- sweep is single-flight: a second call while the advisory lock is held elsewhere would return skipped
  perform pg_temp.ok(sw ? 'picked', 'sweep returns a summary');

  -- sibling session in processing after a late payment, and the replay of an excess event
  s18a := public.payment_session_create(p_idempotency_key => 'l19-s18a', p_receivable => r[18]);
  perform public.payment_session_attach(p_session => (s18a ->> 'session_id')::uuid, p_external_id => 'cs_l19_18a');
  s18b := public.payment_session_create(p_idempotency_key => 'l19-s18b', p_receivable => r[18]);
  perform public.payment_session_attach(p_session => (s18b ->> 'session_id')::uuid, p_external_id => 'cs_l19_18b');
  update public.payment_sessions set state = 'processing' where id = (s18b ->> 'session_id')::uuid;
  ev := pg_temp.mk('evt_l19_18', pg_temp.succ('cs_l19_18a', 'pi_l19_18', 1500, 'EUR'));
  res := public.gateway_event_process(ev, false);
  perform pg_temp.ok(res ->> 'result' = 'recorded', 'late payment recorded with a sibling in processing');
  perform pg_temp.ok((select state from public.payment_sessions where id = (s18b ->> 'session_id')::uuid) = 'processing', 'the processing sibling is not expired');
  select count(*) into n from public.payment_exceptions where kind = 'duplicate_charge' and dedupe_key = 'duplicate_charge:session:' || (s18b ->> 'session_id');
  perform pg_temp.ok(n = 1, 'duplicate_charge for the processing sibling');
  res := public.gateway_event_process(ev, false);
  perform pg_temp.ok((res ->> 'replayed')::boolean, 'replay of the same event');
  ev := pg_temp.mk('evt_l19_5again', pg_temp.succ('cs_l19_5', 'pi_l19_5', 2000, 'EUR'));
  res := public.gateway_event_process(ev, false);
  perform pg_temp.ok(res ->> 'result' = 'duplicate', 'the excess payment under another event id is a duplicate');
  select count(*) into n from public.payments where receivable_id = r[5] and source = 'gateway';
  perform pg_temp.ok(n = 1, 'still one gateway receipt');
  select count(*) into n from public.payment_exceptions where kind = 'duplicate_charge' and session_id = (s5 ->> 'session_id')::uuid;
  perform pg_temp.ok(n = 1, 'still one duplicate_charge exception');

  -- reversal with a wrong value
  perform pg_temp.expect(format(
    $q$insert into public.payments (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, original_id, reason)
       values (%L, 'reversal', 'card', 1000, -999, current_date, gen_random_uuid(),
               (select id from public.payments where external_ref = 'pi_l19_15'), 'x')$q$, r[15]),
    'payments_effect_sign_check');

  raise exception 'L19 rollback marker';
exception when others then
  if sqlerrm <> 'L19 rollback marker' then raise; end if;
end $$;

rollback;
