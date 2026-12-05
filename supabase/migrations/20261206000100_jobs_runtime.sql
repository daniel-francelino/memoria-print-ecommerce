-- L22: jobs runtime. Tolerant pg_cron schedule for 'gateway.sweep' (the tick runs it), and a controlled
-- dead -> queued requeue. Existing migrations are untouched; jobs_guard is replaced (create or replace).

create or replace function public.jobs_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  redaction boolean;
  requeue boolean := coalesce(current_setting('app.jobs_requeue', true), '') = 'on';
begin
  if tg_op = 'INSERT' then
    if new.state <> 'queued' or new.attempts <> 0 or new.locked_by is not null or new.completed_at is not null
       or new.last_error is not null or new.payload_redacted_at is not null or new.claim_token is not null then
      raise exception 'gateway_record_invalid';
    end if;
  else
    redaction := old.payload_redacted_at is null and new.payload_redacted_at is not null
                 and new.payload = '{}'::jsonb;
    if new.id is distinct from old.id or new.kind is distinct from old.kind
       or new.dedupe_key is distinct from old.dedupe_key
       or new.max_attempts is distinct from old.max_attempts or new.created_at is distinct from old.created_at
       or (new.attempts < old.attempts and not (requeue and old.state = 'dead' and new.attempts = 0))
       or (old.payload_redacted_at is not null and new.payload_redacted_at is distinct from old.payload_redacted_at)
       or (new.payload is distinct from old.payload and not redaction) then
      raise exception 'gateway_record_immutable';
    end if;
    if new.state <> old.state and not (
         (old.state || '>' || new.state) = any (array[
           'queued>running', 'failed>running', 'running>done', 'running>failed', 'running>dead'])
         or (requeue and old.state = 'dead' and new.state = 'queued')) then
      raise exception 'payment_state_transition_invalid';
    end if;
  end if;
  return new;
end $$;

create function public.jobs_requeue(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  j public.jobs;
begin
  select * into j from public.jobs where id = p_id for update;
  if not found then
    raise exception 'job_not_found';
  end if;
  if j.state <> 'dead' or j.payload_redacted_at is not null then
    raise exception 'job_invalid';
  end if;
  perform set_config('app.jobs_requeue', 'on', true);
  update public.jobs
     set state = 'queued', attempts = 0, run_at = now(), last_error = null, locked_by = null,
         locked_until = null, claim_token = null, updated_at = now()
   where id = p_id;
  perform set_config('app.jobs_requeue', 'off', true);
end $$;

revoke all on function public.jobs_requeue(uuid) from public, anon, authenticated;
grant execute on function public.jobs_requeue(uuid) to service_role;

do $$
begin
  create extension if not exists pg_cron;
  if exists (select 1 from cron.job where jobname = 'gateway-sweep') then
    perform cron.unschedule('gateway-sweep');
  end if;
  perform cron.schedule(
    'gateway-sweep',
    '*/5 * * * *',
    $cmd$select public.jobs_enqueue('gateway.sweep', 'gateway.sweep:' || floor(extract(epoch from now()) / 300)::bigint::text)$cmd$
  );
exception when others then
  raise notice 'pg_cron unavailable (%): enqueue gateway.sweep another way (jobs_enqueue every 5 min).', sqlerrm;
end $$;
