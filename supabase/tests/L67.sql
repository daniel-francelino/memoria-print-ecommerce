-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L67.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY)
-- Needs the migrations up to 20270202000400. Sequential only: true concurrency needs two psql sessions.
begin;

create function pg_temp.owner() returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '', true);
  reset role;
end $$;

create function pg_temp.h(p_text text) returns bytea
language sql as $$ select sha256(convert_to(p_text, 'UTF8')) $$;

create function pg_temp.pre(p_text text) returns text
language sql as $$ select substr(encode(sha256(convert_to(p_text, 'UTF8')), 'base64'), 1, 43) || '=' $$;

create function pg_temp.login(p_email text, p_purpose text, p_code text, p_token text, p_ip text) returns jsonb
language plpgsql as $$
declare
  r jsonb;
begin
  perform pg_temp.owner();
  update public.customer_login_codes set created_at = created_at - interval '2 minutes' where email_norm = p_email;
  r := public.customer_login_request(p_email, p_purpose, pg_temp.h(p_code), 'pt', pg_temp.h(p_ip));
  if r ->> 'status' <> 'stored' then
    raise exception 'request not stored: %', r;
  end if;
  return public.customer_login_verify(p_email, p_purpose, pg_temp.h(p_code), pg_temp.h(p_token), 'Chrome on Windows', 'PT',
                                      pg_temp.h(p_ip), null);
end $$;

create function pg_temp.step_up_by_code(p_token text, p_code text, p_ip text) returns jsonb
language plpgsql as $$
declare
  r jsonb;
begin
  update public.customer_login_codes set created_at = created_at - interval '2 minutes' where purpose = 'step_up';
  r := public.customer_step_up_request(pg_temp.h(p_token), pg_temp.h(p_code), 'pt', pg_temp.h(p_ip));
  if r ->> 'status' <> 'stored' then
    raise exception 'step-up request not stored: %', r;
  end if;
  return public.customer_step_up_verify_code(pg_temp.h(p_token), pg_temp.h(p_code), pg_temp.h(p_ip));
end $$;

create function pg_temp.fail_times(p_email text, p_times int, p_tag text) returns void
language plpgsql as $$
begin
  for i in 1..p_times loop
    perform public.customer_password_sign_in(p_email, pg_temp.pre('wrong-' || p_tag || i), pg_temp.h('tok-' || p_tag || i), null, null, null);
  end loop;
end $$;

create function pg_temp.cred(p_account uuid) returns public.customer_credentials
language sql as $$
  select c from public.customer_credentials c where c.account_id = p_account and c.kind = 'password'
$$;

create function pg_temp.notices(p_email text, p_event text) returns int
language sql as $$
  select count(*)::int from public.jobs
   where kind = 'email.send' and payload ->> 'template' = 'account_security_notice'
     and payload ->> 'to' = p_email and payload ->> 'event' = p_event
$$;

do $$
declare
  e constant text := 'bia@example.pt';
  inv constant jsonb := '{"status":"invalid"}';
  got jsonb;
  acc uuid;
  cred public.customer_credentials;
  old_id uuid;
  new_id uuid;
  n int;
begin
  perform pg_temp.owner();

  select count(*) into n
    from pg_proc p join pg_namespace s on s.oid = p.pronamespace
   where s.nspname = 'public'
     and p.proname in ('customer_password_sign_in', 'customer_password_set', 'customer_step_up_verify_password')
     and p.proconfig::text like '%statement_timeout=10s%';
  if n <> 3 then raise exception 'bcrypt functions need a statement_timeout: %', n; end if;
  if not has_function_privilege('service_role', 'public.customer_password_set(bytea, text, bytea)', 'execute')
     or has_function_privilege('anon', 'public.customer_password_set(bytea, text, bytea)', 'execute')
     or has_function_privilege('authenticated', 'public.customer_session_get(bytea)', 'execute')
     or has_function_privilege('anon', 'public.customer_auth_purge(int)', 'execute')
     or has_function_privilege('authenticated', 'public.customer_auth_purge(int)', 'execute')
     or not has_function_privilege('service_role', 'public.customer_session_get(bytea)', 'execute') then
    raise exception 'privileges changed by the hardening migration';
  end if;

  got := pg_temp.login(e, 'login', '111111', 'tok-a', 'ip1');
  if got ->> 'status' <> 'ok' then raise exception 'login failed: %', got; end if;
  select id into acc from public.customer_accounts where email_norm = e;
  got := pg_temp.step_up_by_code('tok-a', '222222', 'ip1');
  if got ->> 'status' <> 'ok' then raise exception 'step-up failed: %', got; end if;

  got := public.customer_password_set(pg_temp.h('tok-a'), pg_temp.pre('pw-one'), pg_temp.h('tok-a2'));
  if got ->> 'status' <> 'ok' then raise exception 'first set failed: %', got; end if;
  if pg_temp.notices(e, 'credential_added') <> 1 then raise exception 'credential_added notice missing'; end if;
  if exists (select 1 from public.customer_security_events where account_id = acc and kind = 'password_reset') then
    raise exception 'a login session must not write password_reset';
  end if;

  got := public.customer_session_get(pg_temp.h('tok-a'));
  if got <> '{"status":"rotated"}' then raise exception 'old token inside the grace period: %', got; end if;
  got := public.customer_session_get(pg_temp.h('tok-a2'));
  if got ->> 'status' <> 'ok' then raise exception 'new token must be live: %', got; end if;
  got := public.customer_password_set(pg_temp.h('tok-a'), pg_temp.pre('pw-x'), pg_temp.h('tok-z'));
  if got <> inv then raise exception 'the previous token must never authenticate: %', got; end if;
  got := public.customer_step_up_verify_password(pg_temp.h('tok-a'), pg_temp.pre('pw-one'));
  if got <> inv then raise exception 'the previous token must never step up: %', got; end if;
  update public.customer_sessions set prev_token_until = now() - interval '1 second' where token_hash = pg_temp.h('tok-a2');
  got := public.customer_session_get(pg_temp.h('tok-a'));
  if got <> '{"status":"none"}' then raise exception 'old token after the grace period: %', got; end if;

  got := public.customer_password_set(pg_temp.h('tok-a2'), pg_temp.pre('pw-two'), pg_temp.h('tok-a3'));
  if got ->> 'status' <> 'ok' or pg_temp.notices(e, 'password_changed') <> 1 then
    raise exception 'password change notice missing: %', got;
  end if;
  got := public.customer_credential_remove(pg_temp.h('tok-a3'), 'password', pg_temp.h('tok-a4'));
  if got ->> 'status' <> 'ok' or pg_temp.notices(e, 'credential_removed') <> 1 then
    raise exception 'credential removal notice missing: %', got;
  end if;
  got := public.customer_session_get(pg_temp.h('tok-a3'));
  if got <> '{"status":"rotated"}' then raise exception 'removal must also keep a grace period: %', got; end if;
  got := public.customer_password_set(pg_temp.h('tok-a4'), pg_temp.pre('pw-three'), pg_temp.h('tok-a5'));
  if got ->> 'status' <> 'ok' or pg_temp.notices(e, 'credential_added') <> 2 then
    raise exception 'second credential_added notice missing: %', got;
  end if;
  if public.customer_session_revoke(pg_temp.h('tok-a5')) is not true then raise exception 'revoke failed'; end if;
  got := public.customer_session_get(pg_temp.h('tok-a4'));
  if got <> '{"status":"none"}' then raise exception 'a revoked rotated session must not leave a grace period: %', got; end if;

  perform pg_temp.fail_times(e, 5, 'k');
  if pg_temp.notices(e, 'locked') <> 1 then raise exception 'locked notice missing'; end if;

  update public.customer_credentials set failed_count = 0, lock_streak = 0, locked_until = null, last_failed_at = null
   where account_id = acc and kind = 'password';
  perform pg_temp.fail_times(e, 3, 'd');
  cred := pg_temp.cred(acc);
  if cred.failed_count <> 3 or cred.last_failed_at is null then raise exception 'failures must be recorded: %', cred; end if;
  update public.customer_credentials set last_failed_at = now() - interval '2 hours' where account_id = acc and kind = 'password';
  perform pg_temp.fail_times(e, 1, 'e');
  if (pg_temp.cred(acc)).failed_count <> 1 then
    raise exception 'failed_count must restart after a quiet hour: %', pg_temp.cred(acc);
  end if;
  perform pg_temp.fail_times(e, 1, 'f');
  if (pg_temp.cred(acc)).failed_count <> 2 then raise exception 'failures inside the window must accumulate'; end if;

  update public.customer_credentials set failed_count = 0, lock_streak = 3, locked_until = null, last_failed_at = now() - interval '25 hours'
   where account_id = acc and kind = 'password';
  perform pg_temp.fail_times(e, 5, 'g');
  cred := pg_temp.cred(acc);
  if cred.lock_streak <> 1 or cred.locked_until > now() + interval '16 minutes' or cred.locked_until < now() + interval '14 minutes' then
    raise exception 'lock_streak must decay after 24 hours without failures: %', cred;
  end if;

  update public.customer_credentials set failed_count = 0, lock_streak = 3, locked_until = null, last_failed_at = now() - interval '2 hours'
   where account_id = acc and kind = 'password';
  perform pg_temp.fail_times(e, 5, 'i');
  cred := pg_temp.cred(acc);
  if cred.lock_streak <> 4 or cred.locked_until < now() + interval '119 minutes' or cred.locked_until > now() + interval '121 minutes' then
    raise exception 'a recent streak must keep doubling: %', cred;
  end if;

  update public.customer_credentials set failed_count = 0, lock_streak = 11, locked_until = null, last_failed_at = now() - interval '2 hours'
   where account_id = acc and kind = 'password';
  perform pg_temp.fail_times(e, 5, 'j');
  cred := pg_temp.cred(acc);
  if cred.locked_until < now() + interval '1439 minutes' or cred.locked_until > now() + interval '1441 minutes' then
    raise exception 'the lock must cap at 1440 minutes: %', cred;
  end if;

  update public.customer_credentials set failed_count = 2, lock_streak = 2, locked_until = null, last_failed_at = now()
   where account_id = acc and kind = 'password';
  got := public.customer_password_sign_in(e, pg_temp.pre('pw-three'), pg_temp.h('tok-ok'), null, null, null);
  cred := pg_temp.cred(acc);
  if got ->> 'status' <> 'ok' or cred.failed_count <> 0 or cred.lock_streak <> 0 or cred.last_failed_at is not null then
    raise exception 'success must clear the failure state: % %', got, cred;
  end if;

  update public.customer_sessions set revoked_at = now() where account_id = acc and revoked_at is null;
  got := pg_temp.login(e, 'login', '333333', 'tok-s1', 'ip5');
  if got ->> 'status' <> 'ok' then raise exception 'login for the other session failed: %', got; end if;
  got := pg_temp.login(e, 'reset', '444444', 'tok-s2', 'ip6');
  if got ->> 'status' <> 'ok' or not (select via_reset from public.customer_sessions where token_hash = pg_temp.h('tok-s2'))
     or (select via_reset from public.customer_sessions where token_hash = pg_temp.h('tok-s1')) then
    raise exception 'only the reset session must be marked: %', got;
  end if;
  update public.customer_credentials set failed_count = 3, lock_streak = 2, locked_until = now() + interval '1 hour', last_failed_at = now()
   where account_id = acc and kind = 'password';
  got := public.customer_password_set(pg_temp.h('tok-s2'), pg_temp.pre('pw-four'), pg_temp.h('tok-s3'));
  cred := pg_temp.cred(acc);
  if got ->> 'status' <> 'ok'
     or (select revoked_at from public.customer_sessions where token_hash = pg_temp.h('tok-s1')) is null
     or (select revoked_at from public.customer_sessions where token_hash = pg_temp.h('tok-s3')) is not null
     or cred.failed_count <> 0 or cred.lock_streak <> 0 or cred.locked_until is not null or cred.last_failed_at is not null then
    raise exception 'reset then set must revoke the others and clear the lock: % %', got, cred;
  end if;
  select count(*) into n from public.customer_security_events where account_id = acc and kind = 'password_reset';
  if n <> 1 or (select via_reset from public.customer_sessions where token_hash = pg_temp.h('tok-s3')) then
    raise exception 'password_reset must be written once and the mark cleared: %', n;
  end if;
  if pg_temp.notices(e, 'password_reset') <> 0 then raise exception 'password_reset must not send a second notice'; end if;
  got := public.customer_password_set(pg_temp.h('tok-s3'), pg_temp.pre('pw-five'), pg_temp.h('tok-s4'));
  select count(*) into n from public.customer_security_events where account_id = acc and kind = 'password_reset';
  if got ->> 'status' <> 'ok' or n <> 1 then raise exception 'a later change must not repeat password_reset: % %', got, n; end if;
  got := public.customer_password_sign_in(e, pg_temp.pre('pw-five'), pg_temp.h('tok-s5'), null, null, null);
  if got ->> 'status' <> 'ok' then raise exception 'the new password must work: %', got; end if;

  insert into public.customer_security_events (account_id, kind, created_at)
  values (acc, 'locked', now() - interval '25 months') returning id into old_id;
  insert into public.customer_security_events (account_id, kind, created_at)
  values (acc, 'locked', now() - interval '23 months') returning id into new_id;
  perform public.customer_auth_purge(1000);
  if exists (select 1 from public.customer_security_events where id = old_id) then
    raise exception 'old security events must be purged';
  end if;
  if not exists (select 1 from public.customer_security_events where id = new_id) then
    raise exception 'recent security events must be kept';
  end if;
end $$;

rollback;
