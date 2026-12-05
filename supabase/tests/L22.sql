-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L22.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY)
-- Needs the migrations up to 20261206000100. Runs as the connecting (owner) role.
begin;

do $$
declare
  v_id uuid;
  v_job public.jobs;
  v_token uuid;
  v_state text;
begin
  v_id := public.jobs_enqueue('gateway.sweep', 'l22:a', '{}'::jsonb, now() - interval '100 years', 1);
  assert v_id = public.jobs_enqueue('gateway.sweep', 'l22:a'), 'enqueue is idempotent by dedupe_key';

  begin
    perform public.jobs_requeue(v_id);
    assert false, 'requeue of a queued job must fail';
  exception when others then
    assert sqlerrm like '%job_invalid%', 'requeue only accepts dead jobs';
  end;

  select * into v_job from public.jobs_claim(1, 'l22-worker', interval '1 minute') limit 1;
  assert v_job.id = v_id and v_job.attempts = 1, 'claim takes the job';
  v_token := v_job.claim_token;
  v_state := public.jobs_fail(v_id, v_token, 'handler_error', true);
  assert v_state = 'dead', 'last attempt goes dead';

  begin
    update public.jobs set state = 'queued', attempts = 0 where id = v_id;
    assert false, 'plain dead -> queued must stay blocked';
  exception when others then
    assert sqlerrm like '%payment_state_transition_invalid%' or sqlerrm like '%gateway_record_immutable%',
      'guard blocks the direct update';
  end;

  perform public.jobs_requeue(v_id);
  select * into v_job from public.jobs where id = v_id;
  assert v_job.state = 'queued' and v_job.attempts = 0 and v_job.last_error is null and v_job.claim_token is null,
    'requeue resets the job';
  assert coalesce(current_setting('app.jobs_requeue', true), '') = 'off', 'requeue flag is closed';

  select * into v_job from public.jobs_claim(1, 'l22-worker') limit 1;
  assert v_job.id = v_id, 'requeued job can be claimed again';
end $$;

do $$
declare
  v_id uuid;
  v_job public.jobs;
begin
  v_id := public.jobs_enqueue('gateway.sweep', 'l22:b', '{"k":1}'::jsonb, now() - interval '101 years', 1);
  select * into v_job from public.jobs_claim(1, 'l22-worker') limit 1;
  assert v_job.id = v_id, 'claim takes the redaction job';
  perform public.jobs_fail(v_id, v_job.claim_token, 'handler_error', false);
  perform public.jobs_redact(v_id);
  begin
    perform public.jobs_requeue(v_id);
    assert false, 'redacted dead job must not requeue';
  exception when others then
    assert sqlerrm like '%job_invalid%', 'redacted dead job stays dead';
  end;
end $$;

do $$
declare
  v_priv text;
begin
  foreach v_priv in array array['insert', 'update', 'delete'] loop
    assert not has_table_privilege('authenticated', 'public.jobs', v_priv), 'authenticated has no ' || v_priv;
    assert not has_table_privilege('anon', 'public.jobs', v_priv), 'anon has no ' || v_priv;
  end loop;
  assert not has_table_privilege('anon', 'public.jobs', 'select'), 'anon cannot read jobs';
  assert not has_function_privilege('anon', 'public.jobs_requeue(uuid)', 'execute'), 'requeue not for anon';
end $$;

do $$
begin
  assert not has_function_privilege('authenticated', 'public.jobs_requeue(uuid)', 'execute'), 'requeue not for authenticated';
  assert has_function_privilege('service_role', 'public.jobs_requeue(uuid)', 'execute'), 'requeue for service_role';
end $$;

rollback;
