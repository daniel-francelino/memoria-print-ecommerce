-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L26.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY)
-- Needs the migrations up to 20261209000100 and an approved system admin profile.
begin;

do $$
declare
  rid uuid;
  sid uuid;
  pid uuid;
  sid2 uuid;
  eid uuid;
  jid uuid;
  r jsonb;
  n bigint;
begin
  assert exists (select 1 from public.profiles p join public.roles r on r.id = p.role_id
                  where r.key = 'admin' and r.is_system and p.status = 'approved'), 'an approved system admin exists';
  assert not has_function_privilege('authenticated', 'public.payment_reconcile_record(uuid, boolean, text, bigint, text, boolean)', 'execute'),
    'reconcile record is service_role only';
  assert not has_function_privilege('authenticated', 'public.payment_reconcile_candidates(int)', 'execute'),
    'candidates are service_role only';
  assert not has_function_privilege('authenticated', 'public.payment_sessions_expire_due(interval, int)', 'execute'),
    'expire_due is service_role only';
  assert has_function_privilege('service_role', 'public.payment_sessions_expire_due(interval, int)', 'execute'),
    'service_role expires sessions';

  insert into public.orders (id, status) values (gen_random_uuid(), 'draft') returning id into rid;
  rid := public.receivable_create(rid, null, null, 1000, 0, null);
  insert into public.payment_sessions
    (provider, external_id, kind, receivable_id, amount_cents, currency, idempotency_key, created_at, expires_at)
  values ('stripe', 'cs_l26_a', 'receivable', rid, 1000, 'EUR', 'l26-a', now() - interval '3 hours',
          now() - interval '2 hours')
  returning id into sid;
  update public.payment_sessions set state = 'open' where id = sid;

  r := public.payment_sessions_expire_due(interval '1 hour', 10);
  assert (r ->> 'expired')::int >= 1, 'open session past the grace expires';
  assert (select state from public.payment_sessions where id = sid) = 'expired', 'state is expired';
  assert (public.payment_sessions_expire_due(interval '1 hour', 10) ->> 'expired')::int = 0, 'second run is a no-op';

  r := public.payment_reconcile_record(sid, true, 'pi_l26_a', 1000, 'EUR');
  assert (r ->> 'diverged')::boolean, 'paid at the provider without a payment row diverges';
  select id into eid from public.payment_exceptions where dedupe_key = 'reconcile:' || sid and state = 'open';
  assert eid is not null, 'divergence opens an exception';
  assert exists (select 1 from public.notifications where ref_type = 'payment_exception' and ref_id = eid
                  and kind = 'payment.exception' and status = 'active'), 'finance alert created';
  assert public.payment_reconcile_record(sid, true, 'pi_l26_a', 1000, 'EUR') ->> 'session_id' = sid::text, 'repeat is safe';
  select count(*) into n from public.payment_exceptions where dedupe_key = 'reconcile:' || sid;
  assert n = 1, 'one exception per session';
  assert not exists (select 1 from public.payment_reconcile_candidates(100) c where c.session_id = sid),
    'checked or flagged sessions are not candidates';

  update public.payment_exceptions set state = 'resolved', resolved_at = now(), resolution = 'ok' where id = eid;
  assert exists (select 1 from public.notifications where ref_id = eid and status = 'resolved'), 'alert resolves with the exception';

  insert into public.payment_sessions
    (provider, external_id, kind, receivable_id, amount_cents, currency, idempotency_key, created_at, expires_at)
  values ('stripe', 'cs_l26_b', 'receivable', rid, 1000, 'EUR', 'l26-b', now() - interval '3 hours',
          now() + interval '1 hour')
  returning id into sid;
  update public.payment_sessions set state = 'open' where id = sid;
  insert into public.payments
    (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, source, provider, external_ref)
  values (rid, 'receipt', 'card', 1000, 1000, current_date, gen_random_uuid(), 'gateway', 'stripe', 'pi_l26_b')
  returning id into pid;
  assert not exists (select 1 from public.jobs where kind = 'email.send'), 'no e-mail job is enqueued (no handler yet)';
  r := public.payment_reconcile_record(sid, true, 'pi_l26_b', 1000, 'EUR');
  assert not (r ->> 'diverged')::boolean, 'a recorded payment is not a divergence';

  insert into public.payment_sessions
    (provider, external_id, kind, receivable_id, amount_cents, currency, idempotency_key, created_at, expires_at)
  values ('stripe', 'cs_l26_c', 'receivable', rid, 1000, 'EUR', 'l26-c', now() - interval '3 hours',
          now() - interval '2 hours')
  returning id into sid2;
  update public.payment_sessions set state = 'processing' where id = sid2;
  perform public.payment_sessions_expire_due(interval '1 hour', 10);
  assert (select state from public.payment_sessions where id = sid2) = 'processing', 'processing session is not expired';

  assert (public.payment_reconcile_record(sid2, true, null, 1000, 'EUR') ->> 'diverged')::boolean,
    'paid with a null reference diverges';
  assert exists (select 1 from public.payment_exceptions where dedupe_key = 'reconcile:' || sid2 and state = 'open'),
    'null reference opens the exception';
  perform public.payment_reconcile_record(sid2, null, null, null, null, true);
  assert exists (select 1 from public.payment_exceptions where dedupe_key = 'reconcile_livemode:' || sid2),
    'livemode mismatch opens an exception';

  insert into public.payments
    (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, source)
  values (rid, 'receipt', 'cash', 100, 100, current_date, gen_random_uuid(), 'manual');
  assert not exists (select 1 from public.jobs where kind = 'email.send'), 'a manual receipt enqueues nothing';

  insert into public.jobs (kind, dedupe_key, max_attempts) values ('test.kind', 'l26:dead', 1) returning id into jid;
  update public.jobs set state = 'running', attempts = 1, locked_by = 'w', locked_until = now() + interval '1 minute',
    claim_token = gen_random_uuid() where id = jid;
  update public.jobs set state = 'dead', locked_by = null, locked_until = null, claim_token = null where id = jid;
  assert exists (select 1 from public.notifications where ref_type = 'job' and ref_id = jid and kind = 'job.dead'),
    'dead job raises job.dead';
  perform set_config('app.jobs_requeue', 'on', true);
  update public.jobs set state = 'queued', attempts = 0 where id = jid;
  assert not exists (select 1 from public.notifications where ref_type = 'job' and ref_id = jid and status = 'active'),
    'requeue resolves job.dead';
end $$;

rollback;
