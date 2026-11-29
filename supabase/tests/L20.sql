-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L20.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY:
-- it creates orders, receivables, payments, events and a test user, and takes row and advisory locks)
-- Needs the migrations up to 20261204000100 (refunds and disputes). Runs as the connecting (owner) role and switches to
-- authenticated, anon and service_role where the case needs it. Needs an approved system admin profile.
-- Not covered here: true concurrency (two sessions at once). Replays under other event ids take the same ON CONFLICT
-- and idempotency paths as a race would.
-- Every expectation compares the exact error code.
begin;

create function pg_temp.expect(p_sql text, p_error text) returns void
language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlerrm = p_error
       or (p_error = 'permission denied' and sqlerrm like 'permission denied%')
       or (p_error ~ '(_check|_uniq)$' and position(p_error in sqlerrm) > 0) then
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

create function pg_temp.pay(p_receivable uuid, p_ref text, p_amount bigint) returns uuid
language plpgsql as $$
declare
  v uuid;
begin
  insert into public.payments
    (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, source, provider, external_ref)
  values (p_receivable, 'receipt', 'card', p_amount, p_amount, current_date, gen_random_uuid(), 'gateway', 'stripe', p_ref)
  returning id into v;
  return v;
end $$;

create function pg_temp.rfe(p_ref text, p_pi text, p_amount bigint, p_status text, p_currency text default 'EUR')
returns jsonb
language sql as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'kind', 'refund.updated', 'refs', jsonb_build_object('refundId', p_ref, 'paymentId', p_pi),
    'money', jsonb_build_object('amountCents', p_amount, 'currency', p_currency), 'objectStatus', p_status))
$$;

create function pg_temp.dpe(p_kind text, p_dispute text, p_pi text, p_amount bigint, p_status text,
                            p_currency text default 'EUR') returns jsonb
language sql as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'kind', p_kind, 'refs', jsonb_build_object('disputeId', p_dispute, 'paymentId', p_pi),
    'money', jsonb_build_object('amountCents', p_amount, 'currency', p_currency), 'objectStatus', p_status))
$$;

create function pg_temp.cre(p_pi text, p_total bigint, p_currency text default 'EUR') returns jsonb
language sql as $$
  select jsonb_build_object('kind', 'charge.refunded', 'refs', jsonb_build_object('paymentId', p_pi, 'chargeId', 'ch_l20'),
                            'refundedTotalCents', p_total, 'currency', p_currency)
$$;

create function pg_temp.run(p_event text, p_payload jsonb, p_live boolean default false) returns jsonb
language plpgsql as $$
declare
  v uuid;
begin
  insert into public.payment_gateway_events (provider, event_id, type, livemode, payload)
  values ('stripe', p_event, 'test.event', p_live, p_payload)
  returning id into v;
  return public.gateway_event_process(v, false) || jsonb_build_object('row_id', v);
end $$;

create function pg_temp.rq(p_receivable uuid, p_original uuid, p_amount bigint, p_reason text, p_key text,
                            p_actor uuid default null) returns jsonb
language sql as $$
  select public.payment_refund_request(p_receivable, p_original, p_amount, p_reason, p_key,
                                       coalesce(p_actor, current_setting('l20.admin')::uuid))
$$;

create function pg_temp.exc(p_key text) returns text
language sql as $$
  select coalesce((select state from public.payment_exceptions where dedupe_key = p_key), 'none')
$$;

do $$
declare
  admin_id uuid := (select p.id from public.profiles p join public.roles r on r.id = p.role_id
                     where r.key = 'admin' and r.is_system and p.status = 'approved' limit 1);
  o uuid[] := array(select gen_random_uuid() from generate_series(1, 18));
  r uuid[] := array[]::uuid[];
  i int;
  pay1 uuid;
  pay2 uuid;
  pay3 uuid;
  pay4 uuid;
  pay5 uuid;
  pay6 uuid;
  pay7 uuid;
  pay8 uuid;
  pay9 uuid;
  pay10 uuid;
  pay11 uuid;
  pay13 uuid;
  x1 uuid;
  pay16 uuid;
  pay17 uuid;
  pay18 uuid;
  m1 jsonb;
  m2 jsonb;
  j18 jsonb;
  m17 jsonb;
  man2 uuid;
  j1 jsonb;
  j1b jsonb;
  j2 jsonb;
  j3 jsonb;
  a jsonb;
  b jsonb;
  j10 jsonb;
  j11 jsonb;
  res jsonb;
  sess jsonb;
  n bigint;
  pv_user uuid;
  pv_role uuid;
  vis bigint;
begin
  perform pg_temp.ok(admin_id is not null, 'an approved system admin exists');
  for i in 1 .. 18 loop
    insert into public.orders (id, status) values (o[i], 'draft');
  end loop;
  r := array[
    public.receivable_create(o[1], null, null, 5000, 0, null),
    public.receivable_create(o[2], null, null, 1500, 0, null),
    public.receivable_create(o[3], null, null, 2000, 0, null),
    public.receivable_create(o[4], null, null, 1000, 0, null),
    public.receivable_create(o[5], null, null, 1000, 0, null),
    public.receivable_create(o[6], null, null, 1000, 0, null),
    public.receivable_create(o[7], null, null, 3000, 0, null),
    public.receivable_create(o[8], null, null, 2000, 0, null),
    public.receivable_create(o[9], null, null, 1000, 0, null),
    public.receivable_create(o[10], null, null, 1000, 0, null),
    public.receivable_create(o[11], null, null, 1000, 0, null),
    public.receivable_create(o[12], null, null, 1000, 0, null),
    public.receivable_create(o[13], null, null, 1000, 0, null),
    public.receivable_create(o[14], null, null, 1000, 0, null),
    public.receivable_create(o[15], null, null, 1000, 0, null),
    public.receivable_create(o[16], null, null, 2000, 0, null),
    public.receivable_create(o[17], null, null, 1000, 0, null),
    public.receivable_create(o[18], null, null, 1000, 0, null)];

  -- grants ---------------------------------------------------------------------------------------------------
  perform pg_temp.ok(not has_function_privilege('anon', 'public.payment_refund_request(uuid, uuid, bigint, text, text, uuid)', 'execute')
                     and not has_function_privilege('authenticated', 'public.payment_refund_request(uuid, uuid, bigint, text, text, uuid)', 'execute'),
                     'payment_refund_request: neither anon nor authenticated');
  perform pg_temp.ok(not has_function_privilege('anon', 'public.payments_record(uuid, jsonb, text)', 'execute')
                     and not has_function_privilege('authenticated', 'public.payments_record(uuid, jsonb, text)', 'execute')
                     and not has_function_privilege('anon', 'public.receivable_set_due(uuid, bigint, text, text, uuid)', 'execute')
                     and not has_function_privilege('authenticated', 'public.receivable_set_due(uuid, bigint, text, text, uuid)', 'execute')
                     and not has_function_privilege('anon', 'public.reverse_payment(uuid, text)', 'execute')
                     and has_function_privilege('authenticated', 'public.reverse_payment(uuid, text)', 'execute')
                     and not has_function_privilege('anon', 'public.refund_payment(uuid, bigint, text, date, text, uuid, text)', 'execute')
                     and has_function_privilege('authenticated', 'public.refund_payment(uuid, bigint, text, date, text, uuid, text)', 'execute')
                     and not has_function_privilege('anon', 'public.payment_session_create(text, uuid, uuid, bigint, text[], text, int, uuid)', 'execute')
                     and not has_function_privilege('authenticated', 'public.payment_session_create(text, uuid, uuid, bigint, text[], text, int, uuid)', 'execute'),
                     'the ACL of the redefined functions is unchanged');
  perform pg_temp.ok(not has_function_privilege('anon', 'public.payment_refund_confirm(uuid, text, text)', 'execute')
                     and not has_function_privilege('authenticated', 'public.payment_refund_confirm(uuid, text, text)', 'execute'),
                     'payment_refund_confirm: neither anon nor authenticated');
  select count(*) into n from pg_proc f, aclexplode(coalesce(f.proacl, acldefault('f', f.proowner))) acl
   where f.pronamespace = 'public'::regnamespace and acl.grantee = 0 and acl.privilege_type = 'EXECUTE'
     and f.proname in ('payment_refund_request', 'payment_refund_confirm', 'payment_refund_settle',
                       'payment_refund_ledger_post', 'payment_refund_json', 'payment_exception_resolve',
                       'gateway_event_refund', 'gateway_event_charge_refunded', 'gateway_event_dispute',
                       'gateway_event_wait_receipt', 'gateway_event_apply', 'gateway_event_process');
  perform pg_temp.ok(n = 0, 'none of the L20 functions is executable by public');
  select count(*) into n from pg_proc f join pg_namespace s on s.oid = f.pronamespace
   where s.nspname = 'public'
     and f.proname in ('payment_refund_settle', 'payment_refund_ledger_post', 'payment_refund_json',
                       'payment_exception_resolve', 'gateway_event_refund', 'gateway_event_charge_refunded',
                       'gateway_event_dispute', 'gateway_event_wait_receipt')
     and (has_function_privilege('anon', f.oid, 'execute') or has_function_privilege('authenticated', f.oid, 'execute'));
  perform pg_temp.ok(n = 0, 'internal helpers are not executable by anon or authenticated');
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    perform pg_temp.ok(has_function_privilege('service_role', 'public.payment_refund_confirm(uuid, text, text)', 'execute'),
                       'service_role executes payment_refund_confirm');
    perform pg_temp.ok(has_function_privilege('service_role', 'public.payment_refund_request(uuid, uuid, bigint, text, text, uuid)', 'execute'),
                       'service_role executes payment_refund_request');
    select count(*) into n from pg_proc f join pg_namespace s on s.oid = f.pronamespace
     where s.nspname = 'public'
       and f.proname in ('payment_refund_settle', 'payment_refund_ledger_post', 'payment_refund_json',
                         'payment_exception_resolve', 'gateway_event_refund', 'gateway_event_charge_refunded',
                         'gateway_event_dispute', 'gateway_event_wait_receipt', 'payment_receivable_money_open',
                         'payment_actor_has_action', 'payment_dedupe_key')
       and has_function_privilege('service_role', f.oid, 'execute');
    perform pg_temp.ok(n = 0, 'internal helpers are not executable by service_role');
    perform pg_temp.ok(has_function_privilege('service_role', 'public.gateway_event_process(uuid, boolean)', 'execute'),
                       'gateway_event_process keeps its grant to service_role after create or replace');
  end if;

  -- request: DI-31, idempotency, validations -----------------------------------------------------------------
  pay1 := pg_temp.pay(r[1], 'pi_l20_1', 5000);
  pay2 := pg_temp.pay(r[2], 'pi_l20_2', 1000);
  perform public.payments_record(r[2], '[{"amountCents":500,"method":"cash"}]'::jsonb, 'l20-man2');
  select id into man2 from public.payments where receivable_id = r[2] and source = 'manual' and kind = 'receipt';
  perform public.receivable_set_due(r[2], 1000, 'l20 test', 'order', o[2]);

  perform set_config('l20.admin', admin_id::text, true);
  perform pg_temp.expect(format($q$select pg_temp.rq(%L, %L, 1000, 'cortesia', 'l20-k0')$q$, r[1], pay1),
    'refund_exceeds');
  perform public.receivable_set_due(r[1], 3000, 'l20 test', 'order', o[1]);
  j1 := pg_temp.rq(r[1], pay1, 1000, 'cortesia', 'l20-k1');
  perform pg_temp.ok(j1 ->> 'state' = 'requested' and (j1 ->> 'created')::boolean and j1 ->> 'currency' = 'EUR'
                     and j1 ->> 'provider' = 'stripe' and j1 ->> 'payment_external_ref' = 'pi_l20_1'
                     and (j1 ->> 'amount_cents')::bigint = 1000 and j1 ->> 'idempotency_key' = 'l20-k1',
                     'the request returns what the server needs to call the gateway');
  j1b := pg_temp.rq(r[1], pay1, 1000, 'cortesia', 'l20-k1');
  perform pg_temp.ok(j1b ->> 'refund_id' = j1 ->> 'refund_id' and not (j1b ->> 'created')::boolean, 'same key replays the row');
  perform pg_temp.expect(format($q$select pg_temp.rq(%L, %L, 999, 'x', 'l20-k1')$q$, r[1], pay1),
    'payment_refund_idempotency_conflict');
  perform pg_temp.expect(format($q$select pg_temp.rq(%L, %L, 1000, 'outro texto', 'l20-k1')$q$, r[1], pay1),
    'payment_refund_idempotency_conflict');
  perform pg_temp.expect(format($q$select pg_temp.rq(%L, %L, 1000, 'x', 'l20-k1')$q$, r[2], pay2),
    'payment_refund_idempotency_conflict');
  perform pg_temp.expect(format($q$select pg_temp.rq(%L, %L, 1001, 'x', 'l20-k2')$q$, r[1], pay1),
    'refund_exceeds');
  j2 := pg_temp.rq(r[1], pay1, 1000, 'x', 'l20-k2');
  perform pg_temp.ok(j2 ->> 'refund_id' <> j1 ->> 'refund_id', 'a second refund up to the open limit is accepted');
  perform pg_temp.expect(format($q$select pg_temp.rq(%L, %L, 1, 'x', 'l20-k2b')$q$, r[1], pay1),
    'refund_exceeds');
  perform pg_temp.expect(format($q$select pg_temp.rq(%L, %L, 10, '  ', 'l20-v1')$q$, r[1], pay1), 'reason_required');
  perform pg_temp.expect(format($q$select pg_temp.rq(%L, %L, 0, 'x', 'l20-v2')$q$, r[1], pay1), 'payment_invalid');
  perform pg_temp.expect(format($q$select pg_temp.rq(%L, %L, 10, 'x', '')$q$, r[1], pay1), 'gateway_record_invalid');
  perform pg_temp.expect(format($q$select pg_temp.rq(%L, null, 10, 'x', 'l20-v3')$q$, r[1]), 'gateway_record_invalid');
  perform pg_temp.expect(format($q$select pg_temp.rq(gen_random_uuid(), %L, 10, 'x', 'l20-v4')$q$, pay1),
    'receivable_not_found');
  perform pg_temp.expect(format($q$select pg_temp.rq(%L, %L, 10, 'x', 'l20-v5')$q$, r[1], pay2),
    'refund_original_invalid');
  perform pg_temp.expect(format($q$select pg_temp.rq(%L, gen_random_uuid(), 10, 'x', 'l20-v6')$q$, r[1]),
    'refund_original_invalid');
  perform pg_temp.expect(format($q$select pg_temp.rq(%L, %L, 10, 'x', 'l20-v7')$q$, r[2], man2),
    'refund_original_invalid');
  perform pg_temp.expect(format($q$select pg_temp.rq(%L, %L, 10, 'x', 'l20-v8', gen_random_uuid())$q$, r[1], pay1), 'forbidden');
  perform pg_temp.expect(format($q$select public.payment_refund_request(%L, %L, 10, 'x', 'l20-v8b', null)$q$, r[1], pay1), 'forbidden');

  perform set_config('request.jwt.claims', json_build_object('sub', admin_id::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform pg_temp.expect(format($q$select public.payment_refund_confirm(%L, 'failed')$q$, j1 ->> 'refund_id'), 'permission denied');
  perform pg_temp.expect(format($q$select public.payment_refund_request(%L, %L, 10, 'x', 'l20-v9', %L)$q$, r[1], pay1, admin_id),
    'permission denied');
  reset role;
  set local role anon;
  perform pg_temp.expect(format($q$select public.payment_refund_request(%L, %L, 10, 'x', 'l20-v9', %L)$q$, r[1], pay1, admin_id),
    'permission denied');
  reset role;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    set local role service_role;
    res := public.payment_refund_request(r[1], pay1, 1000, 'cortesia', 'l20-k1', admin_id);
    perform pg_temp.ok(res ->> 'refund_id' = j1 ->> 'refund_id' and not (res ->> 'created')::boolean, 'service_role replays the request');
    reset role;
  end if;

  -- confirm: pending, succeeded (ledger), duplicate, failed after success, failed ---------------------------
  perform pg_temp.expect($q$select public.payment_refund_confirm(gen_random_uuid(), 'failed')$q$, 'payment_refund_not_found');
  perform pg_temp.expect(format($q$select public.payment_refund_confirm(%L, 'bogus', 're_x')$q$, j1 ->> 'refund_id'), 'gateway_record_invalid');
  perform pg_temp.expect(format($q$select public.payment_refund_confirm(%L, 'pending')$q$, j1 ->> 'refund_id'), 'gateway_record_invalid');
  perform pg_temp.expect(format($q$select public.payment_refund_confirm(%L, 'succeeded')$q$, j1 ->> 'refund_id'), 'gateway_record_invalid');
  res := public.payment_refund_confirm((j1 ->> 'refund_id')::uuid, 'pending', 're_l20_1');
  perform pg_temp.ok(res ->> 'state' = 'pending' and res ->> 'result' = 'pending', 'confirm pending');
  select count(*) into n from public.payments where original_id = pay1 and kind = 'refund';
  perform pg_temp.ok(n = 0, 'pending moves nothing in the ledger (A5)');
  res := public.payment_refund_confirm((j1 ->> 'refund_id')::uuid, 'pending', 're_l20_1');
  perform pg_temp.ok(res ->> 'state' = 'pending', 'pending is repeatable');
  res := public.payment_refund_confirm((j1 ->> 'refund_id')::uuid, 'succeeded', 're_l20_1');
  perform pg_temp.ok(res ->> 'state' = 'succeeded' and res ->> 'result' = 'succeeded' and res ->> 'payment_id' is not null,
                     'confirm succeeded links the movement');
  perform pg_temp.ok((select kind = 'refund' and source = 'gateway' and provider = 'stripe' and external_ref = 're_l20_1'
                             and amount_cents = 1000 and effect_cents = -1000 and original_id = pay1 and currency = 'EUR'
                        from public.payments where id = (res ->> 'payment_id')::uuid), 'the ledger movement is a gateway refund');
  perform pg_temp.ok(public.receivable_received(r[1]) = 4000, 'the balance changes only when the refund succeeds');
  res := public.payment_refund_confirm((j1 ->> 'refund_id')::uuid, 'succeeded', 're_l20_1');
  perform pg_temp.ok(res ->> 'result' = 'duplicate', 'second succeeded is a duplicate');
  select count(*) into n from public.payments where original_id = pay1 and kind = 'refund';
  perform pg_temp.ok(n = 1, 'one ledger movement for the refund');
  res := public.payment_refund_confirm((j1 ->> 'refund_id')::uuid, 'failed');
  perform pg_temp.ok(res ->> 'result' = 'conflict' and res ->> 'state' = 'succeeded', 'failed after success keeps the ledger');
  perform pg_temp.ok(pg_temp.exc('refund_failed_after_success:' || (j1 ->> 'refund_id')) = 'open', 'failed after success opens an exception');
  res := public.payment_refund_confirm((j1 ->> 'refund_id')::uuid, 'pending', 're_l20_1');
  perform pg_temp.ok(res ->> 'result' = 'stale', 'pending after success is stale');

  res := public.payment_refund_confirm((j2 ->> 'refund_id')::uuid, 'failed');
  perform pg_temp.ok(res ->> 'state' = 'failed' and res ->> 'payment_id' is null, 'a failed refund has no movement');
  res := public.payment_refund_confirm((j2 ->> 'refund_id')::uuid, 'succeeded', 're_l20_2');
  perform pg_temp.ok(res ->> 'result' = 'succeeded_after_failed' and res ->> 'state' = 'failed',
                     'a success after a failure posts the money that left and opens an exception');
  perform pg_temp.ok(pg_temp.exc('refund_after_failed:' || (j2 ->> 'refund_id')) = 'open', 'late success exception is open');
  perform pg_temp.ok(public.receivable_received(r[1]) = 3000, 'the late success is in the ledger');
  j3 := pg_temp.rq(r[1], pay1, 1000, 'x', 'l20-k2');
  perform pg_temp.ok(j3 ->> 'state' = 'failed' and not (j3 ->> 'created')::boolean, 'a failed refund replays as failed, a new key is needed');
  perform pg_temp.expect(format($q$select pg_temp.rq(%L, %L, 1, 'x', 'l20-k4')$q$, r[1], pay1), 'receivable_money_exception_open');

  -- external id mismatch does not raise ------------------------------------------------------------------------
  pay10 := pg_temp.pay(r[10], 'pi_l20_10', 1000);
  perform public.receivable_set_due(r[10], 0, 'l20 test', 'order', o[10]);
  j10 := pg_temp.rq(r[10], pay10, 1000, 'x', 'l20-f6');
  res := public.payment_refund_confirm((j10 ->> 'refund_id')::uuid, 'pending', 're_l20_10');
  res := public.payment_refund_confirm((j10 ->> 'refund_id')::uuid, 'succeeded', 're_l20_10other');
  perform pg_temp.ok(res ->> 'result' = 'external_mismatch' and res ->> 'state' = 'pending', 'other external id does not change the row');
  perform pg_temp.ok(pg_temp.exc('refund_external_mismatch:' || (j10 ->> 'refund_id') || ':re_l20_10other') = 'open', 'mismatch opens an exception');

  -- F6 rejection becomes an exception, and the retry posts the movement -------------------------------------
  insert into public.payments (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, reason)
  values (r[10], 'refund', 'cash', 600, -600, current_date, gen_random_uuid(), 'manual refund');
  res := public.payment_refund_confirm((j10 ->> 'refund_id')::uuid, 'succeeded', 're_l20_10');
  perform pg_temp.ok(res ->> 'result' = 'ledger_rejected' and res ->> 'state' = 'succeeded' and res ->> 'payment_id' is null,
                     'a ledger rejection leaves the refund succeeded without a movement');
  perform pg_temp.ok(pg_temp.exc('ledger_rejected:stripe:re_l20_10') = 'open', 'the rejection is an exception, not a failed event');
  select count(*) into n from public.payments where original_id = pay10 and kind = 'refund';
  perform pg_temp.ok(n = 0, 'no gateway movement was written');
  perform pg_temp.expect(format($q$select public.receivable_set_due(%L, 100, 'x', 'order', %L)$q$, r[10], o[10]),
    'receivable_money_exception_open');
  insert into public.payments (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id)
  values (r[10], 'receipt', 'cash', 600, 600, current_date, gen_random_uuid());
  res := public.payment_refund_confirm((j10 ->> 'refund_id')::uuid, 'succeeded', 're_l20_10');
  perform pg_temp.ok(res ->> 'result' = 'succeeded' and res ->> 'payment_id' is not null, 'the retry posts the movement');
  perform pg_temp.ok((select resolution from public.payment_exceptions where dedupe_key = 'ledger_rejected:stripe:re_l20_10') = 'ledger_posted'
                     and pg_temp.exc('ledger_rejected:stripe:re_l20_10') = 'resolved', 'the rejection exception is resolved when posted');

  -- DI-31 (c) and reverse_payment with an open gateway refund -------------------------------------------------
  a := pg_temp.rq(r[2], pay2, 500, 'x', 'l20-r2a');
  perform public.receivable_set_due(r[2], 800, 'l20 test', 'order', o[2]);
  perform public.receivable_set_due(r[2], 1000, 'l20 test', 'order', o[2]);
  perform pg_temp.expect(format($q$select public.receivable_set_due(%L, 1001, 'x', 'order', %L)$q$, r[2], o[2]),
    'refund_exceeds_after_adjustment');
  perform pg_temp.ok(public.receivable_due(r[2]) = 1000, 'a blocked increase changes nothing');
  perform public.receivable_set_due(r[2], 900, 'l20 test', 'order', o[2]);
  perform public.receivable_set_due(r[2], 1000, 'l20 test', 'order', o[2]);
  set local role authenticated;
  perform pg_temp.expect(format($q$select public.reverse_payment(%L, 'x')$q$, man2), 'reverse_blocked');
  reset role;
  perform public.payment_refund_confirm((a ->> 'refund_id')::uuid, 'failed');
  set local role authenticated;
  perform pg_temp.ok(public.reverse_payment(man2, 'now allowed') is not null, 'reverse works once the gateway refund is closed');
  reset role;

  -- disputes (DI-32) -------------------------------------------------------------------------------------------
  pay3 := pg_temp.pay(r[3], 'pi_l20_3', 2000);
  perform public.receivable_set_due(r[3], 1000, 'l20 test', 'order', o[3]);
  res := pg_temp.run('evt_l20_d1', pg_temp.dpe('dispute.opened', 'dp_l20_1', 'pi_l20_3', 2000, 'needs_response'));
  perform pg_temp.ok(res ->> 'state' = 'processed' and res ->> 'result' = 'dispute_needs_response', 'dispute opened is processed');
  perform pg_temp.ok((select state = 'needs_response' and amount_cents = 2000 and payment_id = pay3
                        from public.payment_disputes where external_id = 'dp_l20_1'), 'the dispute row follows the provider');
  perform pg_temp.ok(pg_temp.exc('dispute:dp_l20_1:open') = 'open'
                     and (select kind from public.payment_exceptions where dedupe_key = 'dispute:dp_l20_1:open') = 'dispute_open',
                     'dispute_open exception');
  select count(*) into n from public.payments where receivable_id = r[3];
  perform pg_temp.ok(n = 1, 'a dispute never moves the ledger');
  res := pg_temp.run('evt_l20_d1b', pg_temp.dpe('dispute.opened', 'dp_l20_1', 'pi_l20_3', 2000, 'needs_response'));
  select count(*) into n from public.payment_disputes where external_id = 'dp_l20_1';
  perform pg_temp.ok(n = 1, 'a repeated opening keeps one dispute');
  select count(*) into n from public.payment_exceptions where dedupe_key = 'dispute:dp_l20_1:open';
  perform pg_temp.ok(n = 1, 'and one exception');
  perform pg_temp.expect(format($q$select pg_temp.rq(%L, %L, 500, 'x', 'l20-d1')$q$, r[3], pay3), 'refund_blocked_dispute');
  perform pg_temp.run('evt_l20_d2', pg_temp.dpe('dispute.updated', 'dp_l20_1', 'pi_l20_3', 2000, 'under_review'));
  perform pg_temp.ok((select state from public.payment_disputes where external_id = 'dp_l20_1') = 'under_review', 'under review');
  perform pg_temp.run('evt_l20_d3', pg_temp.dpe('dispute.updated', 'dp_l20_1', 'pi_l20_3', 2000, 'needs_response'));
  perform pg_temp.ok((select state from public.payment_disputes where external_id = 'dp_l20_1') = 'under_review', 'a stale update does not go back');
  perform pg_temp.run('evt_l20_d4', pg_temp.dpe('dispute.closed', 'dp_l20_1', 'pi_l20_3', 2000, 'won'));
  perform pg_temp.ok((select state = 'won' and closed_at is not null from public.payment_disputes where external_id = 'dp_l20_1'), 'won');
  perform pg_temp.ok(pg_temp.exc('dispute:dp_l20_1:open') = 'resolved'
                     and (select resolution from public.payment_exceptions where dedupe_key = 'dispute:dp_l20_1:open') = 'won',
                     'won resolves the opening exception');
  perform pg_temp.run('evt_l20_d5', pg_temp.dpe('dispute.opened', 'dp_l20_1', 'pi_l20_3', 2000, 'needs_response'));
  perform pg_temp.ok((select state from public.payment_disputes where external_id = 'dp_l20_1') = 'won', 'an opening after the end is stale');
  perform pg_temp.ok(pg_temp.exc('dispute:dp_l20_1:open') = 'resolved', 'and does not reopen the exception');
  select count(*) into n from public.payments where receivable_id = r[3];
  perform pg_temp.ok(n = 1, 'won moves nothing in the ledger');
  perform pg_temp.ok(pg_temp.rq(r[3], pay3, 500, 'x', 'l20-d1') is not null, 'a won dispute releases the refund');

  pay4 := pg_temp.pay(r[4], 'pi_l20_4', 1000);
  perform public.receivable_set_due(r[4], 0, 'l20 test', 'order', o[4]);
  perform pg_temp.run('evt_l20_l1', pg_temp.dpe('dispute.opened', 'dp_l20_2', 'pi_l20_4', 1000, 'needs_response'));
  res := pg_temp.run('evt_l20_l2', pg_temp.dpe('dispute.closed', 'dp_l20_2', 'pi_l20_4', 1000, 'lost'));
  perform pg_temp.ok(res ->> 'result' = 'dispute_lost', 'lost is processed');
  perform pg_temp.ok((select state = 'lost' and closed_at is not null from public.payment_disputes where external_id = 'dp_l20_2'), 'lost row');
  perform pg_temp.ok(pg_temp.exc('dispute:dp_l20_2:lost') = 'open'
                     and (select kind from public.payment_exceptions where dedupe_key = 'dispute:dp_l20_2:lost') = 'dispute_lost',
                     'dispute_lost exception');
  perform pg_temp.ok(pg_temp.exc('dispute:dp_l20_2:open') = 'open', 'the opening exception stays open on a loss');
  select count(*) into n from public.payments where receivable_id = r[4];
  perform pg_temp.ok(n = 1 and public.receivable_received(r[4]) = 1000, 'lost moves nothing in the ledger (provisional, DI-32)');
  perform pg_temp.expect(format($q$select pg_temp.rq(%L, %L, 100, 'x', 'l20-d2')$q$, r[4], pay4), 'refund_blocked_dispute');
  perform pg_temp.ok(not public.payment_receivable_money_open(r[4]), 'dispute_open and dispute_lost do not block (DI-32)');

  pay5 := pg_temp.pay(r[5], 'pi_l20_5', 1000);
  perform pg_temp.run('evt_l20_c1o', pg_temp.dpe('dispute.opened', 'dp_l20_3', 'pi_l20_5', 400, 'needs_response'));
  perform pg_temp.run('evt_l20_c1c', pg_temp.dpe('dispute.closed', 'dp_l20_3', 'pi_l20_5', 400, 'warning_closed'));
  perform pg_temp.ok((select state from public.payment_disputes where external_id = 'dp_l20_3') = 'closed'
                     and (select resolution from public.payment_exceptions where dedupe_key = 'dispute:dp_l20_3:open') = 'closed',
                     'closed resolves the opening exception');
  perform pg_temp.run('evt_l20_c2c', pg_temp.dpe('dispute.closed', 'dp_l20_4', 'pi_l20_5', 400, 'charge_refunded'));
  perform pg_temp.ok((select state = 'closed' and closed_at is not null from public.payment_disputes where external_id = 'dp_l20_4')
                     and pg_temp.exc('dispute:dp_l20_4:open') = 'none', 'a dispute first seen closed has no open exception');
  res := pg_temp.run('evt_l20_c3', pg_temp.dpe('dispute.opened', 'dp_l20_5', 'pi_l20_5', 500, 'needs_response', 'USD'));
  perform pg_temp.ok(res ->> 'result' = 'currency_mismatch' and pg_temp.exc('dispute_currency_mismatch:stripe:dp_l20_5') = 'open', 'dispute currency mismatch');
  select count(*) into n from public.payment_disputes where external_id = 'dp_l20_5';
  perform pg_temp.ok(n = 0, 'a mismatching dispute is not recorded');
  res := pg_temp.run('evt_l20_c4', pg_temp.dpe('dispute.opened', 'dp_l20_6', 'pi_l20_5', 5000, 'needs_response'));
  perform pg_temp.ok(res ->> 'result' = 'amount_mismatch' and pg_temp.exc('dispute_amount_mismatch:stripe:dp_l20_6') = 'open', 'dispute above the payment');
  res := pg_temp.run('evt_l20_c5', pg_temp.dpe('dispute.updated', 'dp_l20_7', 'pi_l20_5', 100, 'weird'));
  perform pg_temp.ok(res ->> 'state' = 'ignored', 'an unknown dispute status on an update is ignored');
  res := pg_temp.run('evt_l20_c6', jsonb_build_object('kind', 'dispute.opened', 'refs', jsonb_build_object('paymentId', 'pi_l20_5'),
                     'money', jsonb_build_object('amountCents', 100, 'currency', 'EUR')));
  perform pg_temp.ok(res ->> 'result' = 'unmappable' and pg_temp.exc('unmappable:stripe:evt_l20_c6') = 'open', 'dispute without id is unmappable');

  pay6 := pg_temp.pay(r[6], 'pi_l20_6', 1000);
  insert into public.payments
    (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, source, provider, external_ref, original_id, reason)
  values (r[6], 'refund', 'card', 600, -600, current_date, gen_random_uuid(), 'gateway', 'stripe', 're_l20_6x', pay6, 'x');
  perform pg_temp.run('evt_l20_x6', pg_temp.dpe('dispute.opened', 'dp_l20_8', 'pi_l20_6', 800, 'needs_response'));
  perform pg_temp.ok(public.payment_dispute_exposure(pay6) = 1400, 'exposure = dispute + refunds');
  perform pg_temp.ok(pg_temp.exc('dispute_exposure:dp_l20_8') = 'open'
                     and (select kind from public.payment_exceptions where dedupe_key = 'dispute_exposure:dp_l20_8') = 'unknown_event',
                     'exposure above the payment opens an exception');

  res := pg_temp.run('evt_l20_dlate', pg_temp.dpe('dispute.opened', 'dp_l20_9', 'pi_l20_late', 700, 'needs_response'));
  perform pg_temp.ok(res ->> 'state' = 'failed' and (res ->> 'retry')::boolean, 'a dispute before the receipt is retried');
  perform pg_temp.ok(pg_temp.exc('receipt_missing:stripe:evt_l20_dlate') = 'open', 'receipt_missing exception is open');
  select count(*) into n from public.payment_disputes where external_id = 'dp_l20_9';
  perform pg_temp.ok(n = 0, 'nothing is recorded before the receipt');
  perform pg_temp.pay(r[14], 'pi_l20_late', 1000);
  res := public.gateway_event_process((res ->> 'row_id')::uuid, false);
  perform pg_temp.ok(res ->> 'state' = 'processed', 'processed once the receipt exists');
  perform pg_temp.ok((select state from public.payment_disputes where external_id = 'dp_l20_9') = 'needs_response'
                     and pg_temp.exc('receipt_missing:stripe:evt_l20_dlate') = 'resolved', 'the dispute is recorded and the wait exception resolved');

  -- refund events ------------------------------------------------------------------------------------------------
  pay7 := pg_temp.pay(r[7], 'pi_l20_7', 3000);
  perform public.receivable_set_due(r[7], 1000, 'l20 test', 'order', o[7]);
  a := pg_temp.rq(r[7], pay7, 700, 'x', 'l20-e1');
  res := pg_temp.run('evt_l20_e1', pg_temp.rfe('re_l20_7a', 'pi_l20_7', 700, 'pending'));
  perform pg_temp.ok(res ->> 'state' = 'processed' and res ->> 'result' = 'refund_pending', 'refund pending event');
  perform pg_temp.ok((select state = 'pending' and external_id = 're_l20_7a' from public.payment_refunds where id = (a ->> 'refund_id')::uuid),
                     'the event attached to the only requested row of the same amount');
  perform pg_temp.ok(pg_temp.exc('refund_amount_match:stripe:re_l20_7a') = 'open', 'matching by amount alone opens an alert exception');
  perform pg_temp.ok(not public.payment_receivable_money_open(r[7]), 'the match-by-amount alert does not block the receivable');
  res := pg_temp.run('evt_l20_e2', pg_temp.rfe('re_l20_7a', 'pi_l20_7', 700, 'succeeded'));
  perform pg_temp.ok(res ->> 'result' = 'refund_succeeded', 'refund succeeded event');
  perform pg_temp.ok((select state = 'succeeded' and payment_id is not null from public.payment_refunds where id = (a ->> 'refund_id')::uuid),
                     'the refund row is linked to the movement');
  perform pg_temp.ok(public.receivable_received(r[7]) = 2300, 'the balance moved by the movement');
  res := pg_temp.run('evt_l20_e3', pg_temp.rfe('re_l20_7a', 'pi_l20_7', 700, 'succeeded'));
  perform pg_temp.ok(res ->> 'result' = 'refund_duplicate', 'a replay under another event is a duplicate');
  select count(*) into n from public.payments where original_id = pay7 and kind = 'refund';
  perform pg_temp.ok(n = 1, 'one ledger movement');

  b := pg_temp.rq(r[7], pay7, 300, 'x', 'l20-e2');
  perform public.payment_refund_confirm((b ->> 'refund_id')::uuid, 'pending', 're_l20_7c');
  res := pg_temp.run('evt_l20_e4', pg_temp.rfe('re_l20_7c', 'pi_l20_7', 299, 'succeeded'));
  perform pg_temp.ok(res ->> 'result' = 'amount_mismatch' and pg_temp.exc('refund_amount_mismatch:stripe:re_l20_7c') = 'open', 'refund amount mismatch');
  perform pg_temp.ok((select state from public.payment_refunds where id = (b ->> 'refund_id')::uuid) = 'pending', 'the row did not change');
  select count(*) into n from public.payments where external_ref = 're_l20_7c';
  perform pg_temp.ok(n = 0, 'a mismatching refund writes nothing');
  res := pg_temp.run('evt_l20_e5', pg_temp.rfe('re_l20_7c', 'pi_l20_7', 300, 'failed'));
  perform pg_temp.ok((select state from public.payment_refunds where id = (b ->> 'refund_id')::uuid) = 'failed', 'refund failed event');
  res := pg_temp.run('evt_l20_e6', pg_temp.rfe('re_l20_7d', 'pi_l20_7', 100, 'succeeded', 'USD'));
  perform pg_temp.ok(res ->> 'result' = 'currency_mismatch' and pg_temp.exc('refund_currency_mismatch:stripe:re_l20_7d') = 'open', 'refund currency mismatch');
  select count(*) into n from public.payments where external_ref = 're_l20_7d';
  perform pg_temp.ok(n = 0, 'a mismatching currency writes nothing');
  res := pg_temp.run('evt_l20_e7', jsonb_build_object('kind', 'refund.updated', 'refs', jsonb_build_object('paymentId', 'pi_l20_7'),
                     'money', jsonb_build_object('amountCents', 100, 'currency', 'EUR'), 'objectStatus', 'succeeded'));
  perform pg_temp.ok(res ->> 'result' = 'unmappable' and pg_temp.exc('unmappable:stripe:evt_l20_e7') = 'open', 'refund without id is unmappable');
  res := pg_temp.run('evt_l20_e7b', pg_temp.rfe('re_l20_7f', 'pi_l20_7', 100, 'weird'));
  perform pg_temp.ok(res ->> 'state' = 'ignored', 'an unknown refund status is ignored');
  res := pg_temp.run('evt_l20_e8', pg_temp.rfe('re_l20_7e', 'pi_l20_7', 100, 'succeeded'), true);
  perform pg_temp.ok(res ->> 'state' = 'ignored' and pg_temp.exc('livemode:stripe:evt_l20_e8') = 'open', 'livemode mismatch on a refund is ignored with an exception');
  select count(*) into n from public.payments where external_ref = 're_l20_7e';
  perform pg_temp.ok(n = 0, 'and writes nothing');

  -- a refund made outside the app (dashboard) --------------------------------------------------------------------
  pay8 := pg_temp.pay(r[8], 'pi_l20_8', 2000);
  perform public.receivable_set_due(r[8], 500, 'l20 test', 'order', o[8]);
  res := pg_temp.run('evt_l20_x1', pg_temp.rfe('re_l20_8x', 'pi_l20_8', 400, 'succeeded'));
  perform pg_temp.ok(res ->> 'state' = 'processed' and res ->> 'result' = 'external_refund', 'external refund is processed');
  perform pg_temp.ok((select kind = 'refund' and source = 'gateway' and amount_cents = 400 and original_id = pay8
                        from public.payments where external_ref = 're_l20_8x'), 'external refund posted to the ledger');
  perform pg_temp.ok(pg_temp.exc('external_refund:stripe:re_l20_8x') = 'open'
                     and (select kind from public.payment_exceptions where dedupe_key = 'external_refund:stripe:re_l20_8x') = 'refund_without_payment',
                     'external refund opens an exception');
  perform pg_temp.ok(public.receivable_received(r[8]) = 1600, 'the balance reflects the external refund');
  res := pg_temp.run('evt_l20_x2', pg_temp.rfe('re_l20_8x', 'pi_l20_8', 400, 'succeeded'));
  select count(*) into n from public.payments where external_ref = 're_l20_8x';
  perform pg_temp.ok(n = 1, 'a replay does not duplicate the movement');
  select count(*) into n from public.payment_exceptions where dedupe_key = 'external_refund:stripe:re_l20_8x';
  perform pg_temp.ok(n = 1, 'nor the exception');
  res := pg_temp.run('evt_l20_x3', pg_temp.rfe('re_l20_8p', 'pi_l20_8', 100, 'pending'));
  perform pg_temp.ok(res ->> 'state' = 'ignored' and (select last_error from public.payment_gateway_events where event_id = 'evt_l20_x3') = 'external_refund_not_final',
                     'a pending external refund waits for its final event');
  res := pg_temp.run('evt_l20_x4', pg_temp.rfe('re_l20_8y', 'pi_l20_8', 1700, 'succeeded'));
  perform pg_temp.ok(res ->> 'state' = 'processed', 'a refund the ledger rejects is processed (an exception, not a failed event)');
  perform pg_temp.ok(pg_temp.exc('ledger_rejected:stripe:re_l20_8y') = 'open', 'F6 rejection is an exception');
  select count(*) into n from public.payments where external_ref = 're_l20_8y';
  perform pg_temp.ok(n = 0, 'nothing was written');
  perform pg_temp.ok((select attempts from public.payment_gateway_events where event_id = 'evt_l20_x4') = 1, 'one attempt only');

  -- charge.refunded is cumulative, not a delta ------------------------------------------------------------------
  res := pg_temp.run('evt_l20_ch1', pg_temp.cre('pi_l20_8', 400));
  perform pg_temp.ok(res ->> 'state' = 'processed' and res ->> 'result' = 'charge_refunded_known', 'cumulative equal to the ledger is known');
  res := pg_temp.run('evt_l20_ch2', pg_temp.cre('pi_l20_8', 400));
  perform pg_temp.ok(res ->> 'result' = 'charge_refunded_known', 'the same cumulative again changes nothing');
  select count(*) into n from public.payments where original_id = pay8 and kind = 'refund';
  perform pg_temp.ok(n = 1 and public.receivable_received(r[8]) = 1600, 'the cumulative was not added as a delta');
  res := pg_temp.run('evt_l20_ch3', pg_temp.cre('pi_l20_8', 900));
  perform pg_temp.ok(res ->> 'state' = 'failed' and (res ->> 'retry')::boolean, 'an unexplained cumulative is retried (1)');
  res := public.gateway_event_process((res ->> 'row_id')::uuid, false);
  perform pg_temp.ok(res ->> 'state' = 'failed', 'an unexplained cumulative is retried (2)');
  res := public.gateway_event_process((res ->> 'event_id')::uuid, false);
  perform pg_temp.ok(res ->> 'state' = 'processed' and res ->> 'result' = 'charge_refunded_unexplained', 'then it becomes processed');
  perform pg_temp.ok(pg_temp.exc('charge_refunded:stripe:pi_l20_8:900') = 'open'
                     and (select (details ->> 'unexplained_cents')::bigint from public.payment_exceptions
                           where dedupe_key = 'charge_refunded:stripe:pi_l20_8:900') = 500, 'with an exception that measures the difference');
  select count(*) into n from public.payments where original_id = pay8 and kind = 'refund';
  perform pg_temp.ok(n = 1, 'the cumulative never writes to the ledger');
  res := pg_temp.run('evt_l20_ch4', pg_temp.cre('pi_l20_8', 900, 'USD'));
  perform pg_temp.ok(res ->> 'result' = 'currency_mismatch', 'cumulative with another currency');

  pay9 := pg_temp.pay(r[9], 'pi_l20_9', 1000);
  perform public.receivable_set_due(r[9], 0, 'l20 test', 'order', o[9]);
  perform pg_temp.ok(pg_temp.rq(r[9], pay9, 300, 'x', 'l20-c9') is not null, 'refund in flight');
  res := pg_temp.run('evt_l20_ch5', pg_temp.cre('pi_l20_9', 300));
  perform pg_temp.ok(res ->> 'state' = 'processed' and res ->> 'result' = 'charge_refunded_in_flight', 'a cumulative explained by an open refund');
  perform pg_temp.ok(pg_temp.exc('charge_refunded:stripe:pi_l20_9:300') = 'none', 'without an exception');

  -- a success after a failure with a known external id ----------------------------------------------------------
  pay11 := pg_temp.pay(r[11], 'pi_l20_11', 1000);
  perform public.receivable_set_due(r[11], 0, 'l20 test', 'order', o[11]);
  j11 := pg_temp.rq(r[11], pay11, 500, 'x', 'l20-ls');
  perform public.payment_refund_confirm((j11 ->> 'refund_id')::uuid, 'failed', 're_l20_11');
  res := pg_temp.run('evt_l20_ls', pg_temp.rfe('re_l20_11', 'pi_l20_11', 500, 'succeeded'));
  perform pg_temp.ok(res ->> 'result' = 'refund_succeeded_after_failed', 'success event after a failure');
  perform pg_temp.ok((select state from public.payment_refunds where id = (j11 ->> 'refund_id')::uuid) = 'failed'
                     and exists (select 1 from public.payments where external_ref = 're_l20_11' and kind = 'refund' and amount_cents = 500),
                     'the row keeps its state and the money that left is in the ledger');

  -- out of order: refund before the receipt ---------------------------------------------------------------------
  res := pg_temp.run('evt_l20_o1', pg_temp.rfe('re_l20_o1', 'pi_l20_o1', 100, 'succeeded'));
  perform pg_temp.ok(res ->> 'state' = 'failed' and (res ->> 'retry')::boolean, 'a refund before the receipt is retried');
  perform pg_temp.ok(pg_temp.exc('receipt_missing:stripe:evt_l20_o1') = 'open', 'with an open exception');
  perform pg_temp.ok((select state = 'failed' and attempts = 1 and next_attempt_at is not null and last_error = 'receipt_missing'
                        from public.payment_gateway_events where id = (res ->> 'row_id')::uuid), 'the event is failed with backoff');
  update public.payment_gateway_events set attempts = 9 where id = (res ->> 'row_id')::uuid;
  res := public.gateway_event_process((res ->> 'row_id')::uuid, false);
  perform pg_temp.ok(res ->> 'state' = 'processed' and res ->> 'result' = 'receipt_missing', 'the last attempt ends the retries');
  perform pg_temp.ok(pg_temp.exc('receipt_missing:stripe:evt_l20_o1') = 'open', 'and leaves the exception for staff');

  res := pg_temp.run('evt_l20_o2', pg_temp.rfe('re_l20_o2', 'pi_l20_o2', 100, 'succeeded'));
  perform pg_temp.ok(res ->> 'state' = 'failed', 'second refund before its receipt');
  pay13 := pg_temp.pay(r[13], 'pi_l20_o2', 1000);
  res := public.gateway_event_process((res ->> 'row_id')::uuid, false);
  perform pg_temp.ok(res ->> 'state' = 'processed' and res ->> 'result' = 'external_refund', 'processed after the receipt arrived');
  perform pg_temp.ok(pg_temp.exc('receipt_missing:stripe:evt_l20_o2') = 'resolved', 'the wait exception is resolved');
  perform pg_temp.ok(exists (select 1 from public.payments where external_ref = 're_l20_o2' and original_id = pay13 and amount_cents = 100),
                     'and the refund is in the ledger');
  res := pg_temp.run('evt_l20_o3', pg_temp.cre('pi_l20_o3', 100));
  perform pg_temp.ok(res ->> 'state' = 'failed', 'a cumulative before the receipt is retried too');

  -- manual receipt on a receivable with an open gateway money exception -----------------------------------------
  sess := public.payment_session_create(p_idempotency_key => 'l20-s12', p_receivable => r[12]);
  perform public.payment_session_attach(p_session => (sess ->> 'session_id')::uuid, p_external_id => 'cs_l20_12');
  perform public.payment_exception_open('amount_mismatch', (sess ->> 'session_id')::uuid, null, 'l20-block-12', '{}'::jsonb);
  perform pg_temp.expect(format($q$select public.payments_record(%L, '[{"amountCents":100,"method":"cash"}]'::jsonb, 'l20-m12')$q$, r[12]),
    'payment_manual_blocked_exception');
  perform pg_temp.ok(public.payment_exception_resolve('l20-block-12', 'test'), 'the exception is resolved');
  perform public.payments_record(r[12], '[{"amountCents":100,"method":"cash"}]'::jsonb, 'l20-m12');
  perform pg_temp.ok(public.receivable_received(r[12]) = 100, 'the manual receipt works once the exception is resolved');
  perform pg_temp.ok((select count(*) from public.payments where receivable_id = r[2] and source = 'manual') >= 1,
                     'a receivable without gateway sessions was never blocked (PDV and sales)');

  -- DI-34: money block, other ways to match, edge cases --------------------------------------------------------
  perform public.payment_exception_open('amount_mismatch', (sess ->> 'session_id')::uuid, null, 'l20-block-12c', '{}'::jsonb);
  perform pg_temp.ok(public.payment_receivable_money_open(r[1]) and public.payment_receivable_money_open(r[12])
                     and not public.payment_receivable_money_open(r[15]), 'the helper sees receivable exceptions only');
  perform pg_temp.expect(format($q$select public.payment_session_create(p_idempotency_key => 'l20-s12b', p_receivable => %L)$q$, r[12]),
    'payment_session_blocked_exception');
  perform pg_temp.expect(format($q$select public.receivable_set_due(%L, 2000, 'x', 'order', %L)$q$, r[12], o[12]),
    'receivable_money_exception_open');
  perform public.receivable_set_due(r[12], 900, 'lowering stays allowed', 'order', o[12]);
  perform pg_temp.ok(public.receivable_due(r[12]) = 900, 'lowering the amount due is allowed with an open exception');
  perform public.payments_record(r[15], '[{"amountCents":100,"method":"cash"}]'::jsonb, 'l20-m15');
  perform pg_temp.ok(public.receivable_received(r[15]) = 100, 'a receivable without gateway exceptions is never blocked (PDV and sales)');
  select id into x1 from public.payments where receivable_id = r[12] and source = 'manual' and kind = 'receipt';
  perform set_config('request.jwt.claims', json_build_object('sub', admin_id::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform pg_temp.expect(format($q$select public.reverse_payment(%L, 'x')$q$, x1), 'receivable_money_exception_open');
  perform pg_temp.expect(format($q$select public.refund_payment(%L, 10, 'cash', null, 'x', null, null)$q$, r[12]),
    'receivable_money_exception_open');
  reset role;
  perform public.payment_exception_resolve('l20-block-12c', 'test');

  pay16 := pg_temp.pay(r[16], 'pi_l20_16', 2000);
  perform public.receivable_set_due(r[16], 1000, 'l20 test', 'order', o[16]);
  m1 := pg_temp.rq(r[16], pay16, 400, 'x', 'l20-m1');
  m2 := pg_temp.rq(r[16], pay16, 400, 'x', 'l20-m2');
  res := pg_temp.run('evt_l20_m1', pg_temp.rfe('re_l20_16a', 'pi_l20_16', 400, 'succeeded'));
  perform pg_temp.ok(res ->> 'result' = 'external_refund' and
                     (select count(*) from public.payment_refunds where original_payment_id = pay16 and state = 'requested') = 2
                     and (select (details ->> 'candidates')::int from public.payment_exceptions
                           where dedupe_key = 'external_refund:stripe:re_l20_16a') = 2,
                     'two candidates of the same amount are not matched: external refund plus an exception');
  res := pg_temp.run('evt_l20_m2', jsonb_set(pg_temp.rfe('re_l20_16b', 'pi_l20_16', 400, 'succeeded'), '{refs,refundRowId}',
                     to_jsonb(m2 ->> 'refund_id')));
  perform pg_temp.ok(res ->> 'result' = 'refund_succeeded'
                     and (select state = 'succeeded' and external_id = 're_l20_16b' from public.payment_refunds where id = (m2 ->> 'refund_id')::uuid)
                     and pg_temp.exc('refund_amount_match:stripe:re_l20_16b') = 'none', 'the row id in the metadata matches without alert');
  perform pg_temp.expect(format($q$select public.payment_refund_confirm(%L, 'pending', 're_l20_16b')$q$, m1 ->> 'refund_id'), 'gateway_record_invalid');

  res := pg_temp.run('evt_l20_m3', pg_temp.rfe('re_l20_16b', 'pi_l20_8', 400, 'succeeded'));
  perform pg_temp.ok(res ->> 'result' = 'amount_mismatch' and pg_temp.exc('refund_amount_mismatch:stripe:re_l20_16b') = 'open',
                     'a refund id of another payment is not applied');
  res := pg_temp.run('evt_l20_m4', pg_temp.rfe('pi_l20_8', 'pi_l20_8', 100, 'succeeded'));
  perform pg_temp.ok(pg_temp.exc('ledger_rejected:stripe:pi_l20_8') = 'open'
                     and (select details ->> 'error' from public.payment_exceptions where dedupe_key = 'ledger_rejected:stripe:pi_l20_8') = 'external_ref_conflict',
                     'an external_ref already used by another movement is rejected');
  res := pg_temp.run('evt_l20_m5', pg_temp.dpe('dispute.updated', 'dp_l20_1', 'pi_l20_5', 500, 'under_review'));
  perform pg_temp.ok(res ->> 'result' = 'dispute_payment_mismatch' and pg_temp.exc('dispute_payment_mismatch:stripe:dp_l20_1') = 'open',
                     'a dispute id of another payment is not applied');
  res := pg_temp.run('evt_l20_m6', pg_temp.rfe('re_l20_lower', 'pi_l20_8', 100, 'pending', 'eur'));
  perform pg_temp.ok(res ->> 'state' = 'ignored', 'the currency is normalized to upper case');
  res := pg_temp.run('evt_l20_m7', pg_temp.rfe(repeat('r', 190), 'pi_l20_7', 100, 'succeeded', 'USD'));
  perform pg_temp.ok(res ->> 'state' = 'processed' and (select max(char_length(dedupe_key)) from public.payment_exceptions
                                                         where details ->> 'refund_ref' = repeat('r', 190)) <= 200,
                     'a long dedupe key is shortened, not rejected');
  res := pg_temp.run('evt_l20_m8', pg_temp.dpe('dispute.opened', 'dp_l20_live', 'pi_l20_5', 100, 'needs_response'), true);
  perform pg_temp.ok(res ->> 'state' = 'ignored' and pg_temp.exc('livemode:stripe:evt_l20_m8') = 'open', 'livemode mismatch on a dispute');
  res := pg_temp.run('evt_l20_m9', pg_temp.cre('pi_l20_8', 400), true);
  perform pg_temp.ok(res ->> 'state' = 'ignored' and pg_temp.exc('livemode:stripe:evt_l20_m9') = 'open', 'livemode mismatch on charge.refunded');
  res := pg_temp.run('evt_l20_m10', pg_temp.cre('pi_l20_8', 300));
  perform pg_temp.ok(res ->> 'result' = 'charge_refunded_below_ledger'
                     and pg_temp.exc('charge_below_ledger:stripe:pi_l20_8:300') = 'open', 'a total below the ledger is an exception');
  perform pg_temp.ok(pg_temp.exc('charge_refunded:stripe:pi_l20_8:900') = 'open', 'the unexplained total is still open');
  res := pg_temp.run('evt_l20_m11', pg_temp.cre('pi_l20_8', 400));
  perform pg_temp.ok(pg_temp.exc('charge_refunded:stripe:pi_l20_8:900') = 'resolved', 'it resolves once the ledger explains the total');

  pay17 := pg_temp.pay(r[17], 'pi_l20_17', 1000);
  perform public.receivable_set_due(r[17], 0, 'l20 test', 'order', o[17]);
  m17 := pg_temp.rq(r[17], pay17, 200, 'x', 'l20-ra');
  res := pg_temp.run('evt_l20_ra', pg_temp.rfe('re_l20_17', 'pi_l20_17', 200, 'requires_action'));
  perform pg_temp.ok(res ->> 'result' = 'refund_pending'
                     and (select state from public.payment_refunds where id = (m17 ->> 'refund_id')::uuid) = 'pending', 'requires_action is pending');

  pay18 := pg_temp.pay(r[18], 'pi_l20_18', 1000);
  perform public.receivable_set_due(r[18], 0, 'l20 test', 'order', o[18]);
  j18 := pg_temp.rq(r[18], pay18, 300, 'x', 'l20-cn');
  perform public.payment_refund_confirm((j18 ->> 'refund_id')::uuid, 'canceled', 're_l20_18');
  res := pg_temp.run('evt_l20_cn', pg_temp.rfe('re_l20_18', 'pi_l20_18', 300, 'succeeded'));
  perform pg_temp.ok(res ->> 'result' = 'refund_succeeded_after_canceled'
                     and (select state from public.payment_refunds where id = (j18 ->> 'refund_id')::uuid) = 'canceled'
                     and exists (select 1 from public.payments where external_ref = 're_l20_18' and kind = 'refund'),
                     'a success after a cancellation is posted with an exception');

  -- RLS ---------------------------------------------------------------------------------------------------------
  perform set_config('request.jwt.claims', json_build_object('sub', admin_id::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into vis from public.payment_refunds;
  perform pg_temp.ok(vis >= 5, 'admin reads refunds');
  perform pg_temp.expect($q$update public.payment_refunds set reason = 'x'$q$, 'permission denied');
  perform pg_temp.expect($q$insert into public.payment_disputes (provider, external_id, payment_id, amount_cents, currency)
    values ('stripe', 'dp_direct', gen_random_uuid(), 1, 'EUR')$q$, 'permission denied');
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid()::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into vis from public.payment_refunds;
  perform pg_temp.ok(vis = 0, 'a user without payments.view sees no refunds');
  select count(*) into vis from public.payment_disputes;
  perform pg_temp.ok(vis = 0, 'nor disputes');
  reset role;

  pv_user := gen_random_uuid();
  insert into auth.users (id, email) values (pv_user, 'l20-view@example.test');
  insert into public.roles (key, name) values ('l20_view', 'l20_view') returning id into pv_role;
  insert into public.role_actions (role_id, action_key) values (pv_role, 'payments.view');
  update public.profiles set status = 'approved', role_id = pv_role where id = pv_user;
  perform pg_temp.ok((select status = 'approved' and role_id = pv_role from public.profiles where id = pv_user),
                     'the test user has an approved profile with payments.view only');
  perform set_config('request.jwt.claims', json_build_object('sub', pv_user::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into vis from public.payment_refunds;
  perform pg_temp.ok(vis >= 5, 'payments.view alone reads refunds');
  reset role;
  perform pg_temp.expect(format($q$select pg_temp.rq(%L, %L, 1, 'x', 'l20-pv', %L)$q$, r[1], pay1, pv_user), 'forbidden');

  if exists (select 1 from pg_roles where rolname = 'service_role') then
    set local role service_role;
    res := public.payment_refund_confirm((j1 ->> 'refund_id')::uuid, 'succeeded', 're_l20_1');
    perform pg_temp.ok(res ->> 'result' = 'duplicate', 'service_role confirms (idempotent)');
    reset role;
  end if;

  raise exception 'L20 rollback marker';
exception when others then
  if sqlerrm <> 'L20 rollback marker' then
    raise;
  end if;
end $$;

rollback;
