-- L39 follow-up: e-mail jobs must not leak or die silently. Existing migrations are untouched; the functions below are
-- create or replace of their LATEST definitions (jobs_guard 20261206000100, jobs_claim and jobs_fail 20261202000100).
--   * jobs_claim (lease-expiry reaper) and jobs_fail (going dead) empty the payload of email.* jobs and stamp payload_redacted_at.
--   * jobs_guard additionally lets a RUNNING job go to 'failed' with attempts - 1 while app.jobs_defer is 'on'.
--   * jobs_defer(id, claim token, seconds): releases a running job back to 'failed' with run_at = now() + seconds and the attempt not
--     counted (used when no e-mail provider is configured, so queued e-mails wait instead of dying). service_role only.

create or replace function public.jobs_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  redaction boolean;
  requeue boolean := coalesce(current_setting('app.jobs_requeue', true), '') = 'on';
  defer boolean := coalesce(current_setting('app.jobs_defer', true), '') = 'on';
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
       or (new.attempts < old.attempts and not (
            (requeue and old.state = 'dead' and new.attempts = 0)
            or (defer and old.state = 'running' and new.state = 'failed' and new.attempts = old.attempts - 1)))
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

create or replace function public.jobs_claim(p_limit int, p_worker text, p_lease interval default interval '5 minutes')
returns setof public.jobs
language plpgsql security definer set search_path = public as $$
declare
  v_worker text := btrim(coalesce(p_worker, ''));
begin
  if char_length(v_worker) not between 1 and 100 or p_limit is null or p_limit not between 1 and 100
     or p_lease is null or p_lease < interval '10 seconds' or p_lease > interval '1 hour' then
    raise exception 'job_invalid';
  end if;

  update public.jobs
     set state = 'dead', locked_by = null, locked_until = null, claim_token = null, last_error = 'lease_expired',
         payload = case when kind like 'email.%' then '{}'::jsonb else payload end,
         payload_redacted_at = case when kind like 'email.%' then coalesce(payload_redacted_at, now()) else payload_redacted_at end,
         updated_at = now()
   where state = 'running' and locked_until < now() and attempts >= max_attempts;

  return query
  with picked as (
    select j.id
      from public.jobs j
     where j.attempts < j.max_attempts
       and ((j.state in ('queued', 'failed') and j.run_at <= now())
            or (j.state = 'running' and j.locked_until < now()))
     order by j.run_at, j.created_at
     limit p_limit
     for update skip locked
  ), claimed as (
    update public.jobs j
       set state = 'running', attempts = j.attempts + 1, locked_by = v_worker, claim_token = gen_random_uuid(),
           locked_until = now() + p_lease, updated_at = now()
      from picked
     where j.id = picked.id
    returning j.*
  )
  select * from claimed;
end $$;

create or replace function public.jobs_fail(
  p_id uuid, p_token uuid, p_error text, p_retryable boolean default true, p_base_seconds int default 30,
  p_max_seconds int default 3600
) returns text
language plpgsql security definer set search_path = public as $$
declare
  j public.jobs;
  v_base int := coalesce(p_base_seconds, 30);
  v_max int := coalesce(p_max_seconds, 3600);
  v_delay bigint;
  v_state text;
begin
  if v_base not between 1 and 86400 or v_max not between v_base and 86400 then
    raise exception 'job_invalid';
  end if;
  select * into j from public.jobs where id = p_id for update;
  if not found then
    raise exception 'job_not_found';
  end if;
  if j.state <> 'running' or p_token is null or j.claim_token is distinct from p_token then
    raise exception 'job_lock_lost';
  end if;

  if not coalesce(p_retryable, true) or j.attempts >= j.max_attempts then
    v_state := 'dead';
    v_delay := 0;
  else
    v_state := 'failed';
    v_delay := least(v_max::bigint, v_base::bigint * (1::bigint << least(greatest(j.attempts - 1, 0), 20)));
  end if;

  update public.jobs
     set state = v_state, locked_by = null, locked_until = null, claim_token = null,
         run_at = case when v_state = 'failed' then now() + make_interval(secs => v_delay) else run_at end,
         last_error = nullif(left(coalesce(p_error, ''), 500), ''),
         payload = case when v_state = 'dead' and kind like 'email.%' then '{}'::jsonb else payload end,
         payload_redacted_at = case when v_state = 'dead' and kind like 'email.%' then coalesce(payload_redacted_at, now())
                               else payload_redacted_at end,
         updated_at = now()
   where id = p_id;
  return v_state;
end $$;

create function public.jobs_defer(p_id uuid, p_token uuid, p_seconds int) returns void
language plpgsql security definer set search_path = public as $$
declare
  j public.jobs;
begin
  if p_seconds is null or p_seconds not between 1 and 86400 then
    raise exception 'job_invalid';
  end if;
  select * into j from public.jobs where id = p_id for update;
  if not found then
    raise exception 'job_not_found';
  end if;
  if j.state <> 'running' or p_token is null or j.claim_token is distinct from p_token then
    raise exception 'job_lock_lost';
  end if;
  perform set_config('app.jobs_defer', 'on', true);
  update public.jobs
     set state = 'failed', attempts = greatest(attempts - 1, 0), locked_by = null, locked_until = null, claim_token = null,
         run_at = now() + make_interval(secs => p_seconds), last_error = 'deferred', updated_at = now()
   where id = p_id;
  perform set_config('app.jobs_defer', 'off', true);
end $$;

revoke all on function public.jobs_defer(uuid, uuid, int) from public, anon, authenticated;
grant execute on function public.jobs_defer(uuid, uuid, int) to service_role;
