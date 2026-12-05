-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L66.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY)
-- Needs the migrations up to 20270202000350. Sequential only: true concurrency needs two psql sessions.
begin;

create function pg_temp.expect(p_sql text, p_error text) returns void
language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlerrm like p_error || '%' then
      return;
    end if;
    raise;
  end;
  raise exception 'expected error %, got none: %', p_error, p_sql;
end $$;

create function pg_temp.as_role(p_role text) returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '', true);
  reset role;
  execute format('set local role %I', p_role);
end $$;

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
  r := public.customer_step_up_request(pg_temp.h(p_token), pg_temp.h(p_code), 'pt', pg_temp.h(p_ip));
  if r ->> 'status' <> 'stored' then
    raise exception 'step-up request not stored: %', r;
  end if;
  return public.customer_step_up_verify_code(pg_temp.h(p_token), pg_temp.h(p_code), pg_temp.h(p_ip));
end $$;

do $$
declare
  e constant text := 'ana@example.pt';
  inv constant jsonb := '{"status":"invalid"}';
  got jsonb;
  acc uuid;
  cnt int;
  jobs_before int;
  fn text;
  orders_before int;
begin
  perform pg_temp.owner();
  select count(*) into orders_before from public.orders;
  select count(*) into jobs_before from public.jobs where kind = 'email.send';

  foreach fn in array array[
    'customer_account_lock(text)', 'customer_session_guard(bytea, boolean)', 'customer_security_notice(uuid, text, boolean)',
    'customer_password_attempt(uuid, text)', 'customer_code_issue(text, text, bytea, text, bytea)',
    'customer_code_check(text, text, bytea, bytea)'] loop
    if has_function_privilege('service_role', 'public.' || fn, 'execute')
       or has_function_privilege('anon', 'public.' || fn, 'execute')
       or has_function_privilege('authenticated', 'public.' || fn, 'execute') then
      raise exception 'internal function % must not be executable by API roles', fn;
    end if;
  end loop;
  foreach fn in array array[
    'customer_password_sign_in(text, text, bytea, text, text, bytea)', 'customer_password_set(bytea, text, bytea)',
    'customer_credential_remove(bytea, text, bytea)', 'customer_step_up_verify_password(bytea, text)',
    'customer_step_up_request(bytea, bytea, text, bytea)', 'customer_step_up_verify_code(bytea, bytea, bytea)'] loop
    if not has_function_privilege('service_role', 'public.' || fn, 'execute')
       or has_function_privilege('anon', 'public.' || fn, 'execute')
       or has_function_privilege('authenticated', 'public.' || fn, 'execute') then
      raise exception 'function % must be executable by service_role only', fn;
    end if;
  end loop;
  perform pg_temp.as_role('anon');
  perform pg_temp.expect('select public.customer_password_sign_in(''a@b.pt'', ''x'', null, null, null, null)', 'permission denied');
  perform pg_temp.as_role('authenticated');
  perform pg_temp.expect('select public.customer_password_set(null, null, null)', 'permission denied');
  perform pg_temp.owner();

  got := pg_temp.login(e, 'login', '111111', 'tok-a', 'ip1');
  if got ->> 'status' <> 'ok' then raise exception 'login failed: %', got; end if;
  select id into acc from public.customer_accounts where email_norm = e;
  if (select step_up_at from public.customer_sessions where token_hash = pg_temp.h('tok-a')) is not null then
    raise exception 'login purpose must not set step_up_at';
  end if;

  got := public.customer_password_set(pg_temp.h('tok-a'), pg_temp.pre('pw-one'), pg_temp.h('tok-a2'));
  if got <> '{"status":"step_up_required"}' then raise exception 'set without step-up must be refused: %', got; end if;
  if exists (select 1 from public.customer_credentials where account_id = acc and kind = 'password') then
    raise exception 'no password may be stored without step-up';
  end if;
  got := public.customer_password_set(pg_temp.h('nope'), pg_temp.pre('pw-one'), pg_temp.h('tok-x'));
  if got <> inv then raise exception 'unknown session: %', got; end if;
  got := public.customer_password_set(pg_temp.h('tok-a'), 'not-a-prehash', pg_temp.h('tok-x'));
  if got <> inv then raise exception 'malformed pre-hash: %', got; end if;

  update public.customer_login_codes set created_at = created_at - interval '2 minutes' where email_norm = e;
  got := pg_temp.step_up_by_code('tok-a', '222222', 'ip1');
  if got ->> 'status' <> 'ok' then raise exception 'step-up by code failed: %', got; end if;
  if (select step_up_at from public.customer_sessions where token_hash = pg_temp.h('tok-a')) is null then
    raise exception 'step-up must set step_up_at';
  end if;
  got := public.customer_step_up_verify_code(pg_temp.h('tok-a'), pg_temp.h('222222'), pg_temp.h('ip1'));
  if got ->> 'status' <> 'invalid' then raise exception 'step-up code must be single use: %', got; end if;
  got := public.customer_step_up_request(pg_temp.h('nope'), pg_temp.h('333333'), 'pt', pg_temp.h('ip1'));
  if got ->> 'status' <> 'skipped' then raise exception 'step-up request without session: %', got; end if;

  got := pg_temp.login(e, 'login', '444444', 'tok-b', 'ip2');
  if got ->> 'status' <> 'ok' then raise exception 'second login failed: %', got; end if;

  got := public.customer_password_set(pg_temp.h('tok-a'), pg_temp.pre('pw-one'), pg_temp.h('tok-a2'));
  if got ->> 'status' <> 'ok' then raise exception 'set password failed: %', got; end if;
  if (select secret_hash from public.customer_credentials where account_id = acc and kind = 'password') not like '$2_$12$%' then
    raise exception 'password must be stored as bcrypt cost 12';
  end if;
  if (select secret_hash from public.customer_credentials where account_id = acc and kind = 'password') like '%pw-one%' then
    raise exception 'plain text in hash';
  end if;
  if exists (select 1 from public.customer_sessions where token_hash = pg_temp.h('tok-a')) then
    raise exception 'current session token must rotate';
  end if;
  if (select revoked_at from public.customer_sessions where token_hash = pg_temp.h('tok-a2')) is not null
     or (select revoked_at from public.customer_sessions where token_hash = pg_temp.h('tok-b')) is null then
    raise exception 'other sessions must be revoked, the current one kept';
  end if;
  if not exists (select 1 from public.customer_security_events where account_id = acc and kind = 'credential_added') then
    raise exception 'credential_added event missing';
  end if;
  select count(*) into cnt from public.jobs where kind = 'email.send' and payload ->> 'template' = 'account_security_notice'
     and payload ->> 'to' = e and payload ->> 'event' = 'credential_added';
  if cnt <> 1 then raise exception 'security notice not enqueued once: %', cnt; end if;
  if (select count(*) from public.customer_credentials where account_id = acc and kind = 'email_code') <> 1 then
    raise exception 'email_code credential must remain';
  end if;

  got := public.customer_password_sign_in(e, pg_temp.pre('pw-wrong'), pg_temp.h('tok-p0'), null, null, null);
  if got <> inv then raise exception 'wrong password: %', got; end if;
  got := public.customer_password_sign_in('ghost@example.pt', pg_temp.pre('pw-one'), pg_temp.h('tok-p1'), null, null, null);
  if got <> inv then raise exception 'unknown e-mail must look like a wrong password: %', got; end if;
  if exists (select 1 from public.customer_accounts where email_norm = 'ghost@example.pt') then
    raise exception 'password sign-in must never create an account';
  end if;
  got := public.customer_password_sign_in(e, pg_temp.pre('pw-one'), pg_temp.h('tok-p2'), 'Firefox on Linux', 'PT', pg_temp.h('tok-a2'));
  if got ->> 'status' <> 'ok' then raise exception 'password sign-in failed: %', got; end if;
  if (select method from public.customer_sessions where token_hash = pg_temp.h('tok-p2')) <> 'password'
     or (select revoked_at from public.customer_sessions where token_hash = pg_temp.h('tok-a2')) is null then
    raise exception 'session method or previous-session revoke';
  end if;
  if (select step_up_at from public.customer_sessions where token_hash = pg_temp.h('tok-p2')) is not null then
    raise exception 'password sign-in must not grant step-up';
  end if;

  for i in 1..4 loop
    got := public.customer_password_sign_in(e, pg_temp.pre('bad' || i), pg_temp.h('tok-f' || i), null, null, null);
    if got <> inv then raise exception 'failure % : %', i, got; end if;
  end loop;
  if (select failed_count from public.customer_credentials where account_id = acc and kind = 'password') <> 4 then
    raise exception 'failed_count must reach 4';
  end if;
  got := public.customer_password_sign_in(e, pg_temp.pre('bad5'), pg_temp.h('tok-f5'), null, null, null);
  if got <> inv
     or (select locked_until from public.customer_credentials where account_id = acc and kind = 'password') is null
     or (select lock_streak from public.customer_credentials where account_id = acc and kind = 'password') <> 1
     or (select failed_count from public.customer_credentials where account_id = acc and kind = 'password') <> 0 then
    raise exception 'fifth failure must lock the password credential';
  end if;
  if (select locked_until from public.customer_credentials where account_id = acc and kind = 'password') > now() + interval '16 minutes' then
    raise exception 'first lock must be about 15 minutes';
  end if;
  if not exists (select 1 from public.customer_security_events where account_id = acc and kind = 'locked') then
    raise exception 'locked event missing';
  end if;
  got := public.customer_password_sign_in(e, pg_temp.pre('pw-one'), pg_temp.h('tok-p3'), null, null, null);
  if got <> inv then raise exception 'correct password while locked must look like a failure: %', got; end if;
  got := pg_temp.login(e, 'login', '555555', 'tok-c', 'ip3');
  if got ->> 'status' <> 'ok' then raise exception 'e-mail code must still work while the password is locked: %', got; end if;

  update public.customer_credentials set locked_until = now() - interval '1 second' where account_id = acc and kind = 'password';
  for i in 1..5 loop
    perform public.customer_password_sign_in(e, pg_temp.pre('bad' || i), pg_temp.h('tok-g' || i), null, null, null);
  end loop;
  if (select lock_streak from public.customer_credentials where account_id = acc and kind = 'password') <> 2
     or (select locked_until from public.customer_credentials where account_id = acc and kind = 'password') < now() + interval '29 minutes' then
    raise exception 'second lock must double to about 30 minutes';
  end if;
  select count(*) into cnt from public.jobs where kind = 'email.send' and payload ->> 'event' = 'locked';
  if cnt <> 1 then raise exception 'locked notice must be sent at most once a day: %', cnt; end if;

  update public.customer_credentials set locked_until = now() - interval '1 second' where account_id = acc and kind = 'password';
  got := public.customer_password_sign_in(e, pg_temp.pre('pw-one'), pg_temp.h('tok-p4'), null, null, null);
  if got ->> 'status' <> 'ok'
     or (select failed_count from public.customer_credentials where account_id = acc and kind = 'password') <> 0
     or (select lock_streak from public.customer_credentials where account_id = acc and kind = 'password') <> 0
     or (select locked_until from public.customer_credentials where account_id = acc and kind = 'password') is not null then
    raise exception 'success must reset the lock state';
  end if;

  update public.customer_credentials set secret_hash = extensions.crypt(pg_temp.pre('pw-one'), extensions.gen_salt('bf', 10))
   where account_id = acc and kind = 'password';
  got := public.customer_password_sign_in(e, pg_temp.pre('pw-one'), pg_temp.h('tok-p5'), null, null, null);
  if got ->> 'status' <> 'ok'
     or (select secret_hash from public.customer_credentials where account_id = acc and kind = 'password') not like '$2_$12$%' then
    raise exception 'a cost 10 hash must be upgraded to 12 on success';
  end if;

  got := public.customer_step_up_verify_password(pg_temp.h('tok-p5'), pg_temp.pre('wrong'));
  if got <> inv then raise exception 'step-up with wrong password: %', got; end if;
  got := public.customer_step_up_verify_password(pg_temp.h('tok-p5'), pg_temp.pre('pw-one'));
  if got ->> 'status' <> 'ok' or (select step_up_at from public.customer_sessions where token_hash = pg_temp.h('tok-p5')) is null then
    raise exception 'step-up by password failed: %', got;
  end if;

  update public.customer_sessions set step_up_at = now() - interval '11 minutes' where token_hash = pg_temp.h('tok-p5');
  got := public.customer_password_set(pg_temp.h('tok-p5'), pg_temp.pre('pw-two'), pg_temp.h('tok-p6'));
  if got <> '{"status":"step_up_required"}' then raise exception 'stale step-up must be refused: %', got; end if;
  update public.customer_sessions set step_up_at = now() where token_hash = pg_temp.h('tok-p5');
  got := public.customer_password_set(pg_temp.h('tok-p5'), pg_temp.pre('pw-two'), pg_temp.h('tok-p6'));
  if got ->> 'status' <> 'ok'
     or not exists (select 1 from public.customer_security_events where account_id = acc and kind = 'password_changed') then
    raise exception 'password change failed: %', got;
  end if;

  update public.customer_sessions set revoked_at = now() where account_id = acc and revoked_at is null;
  delete from public.customer_login_codes where email_norm = e;
  got := pg_temp.login(e, 'reset', '666666', 'tok-r', 'ip4');
  if got ->> 'status' <> 'ok'
     or (select step_up_at from public.customer_sessions where token_hash = pg_temp.h('tok-r')) is null then
    raise exception 'reset verify must create a session with step_up_at: %', got;
  end if;
  got := public.customer_login_verify(e, 'login', pg_temp.h('666666'), pg_temp.h('tok-r2'), null, null, pg_temp.h('ip4'), null);
  if got <> inv then raise exception 'a reset code must not work for login: %', got; end if;
  got := pg_temp.login('new@example.pt', 'reset', '777777', 'tok-n', 'ip5');
  if got ->> 'status' <> 'ok' or not exists (select 1 from public.customer_accounts where email_norm = 'new@example.pt') then
    raise exception 'reset by e-mail code works without a password and without an earlier account: %', got;
  end if;
  got := public.customer_login_request(e, 'link_google', pg_temp.h('888888'), 'pt', pg_temp.h('ip4'));
  if got ->> 'status' <> 'skipped' then raise exception 'unsupported purpose must be skipped: %', got; end if;

  got := public.customer_credential_remove(pg_temp.h('tok-r'), 'email_code', pg_temp.h('tok-x1'));
  if got <> inv then raise exception 'email_code must not be removable: %', got; end if;
  got := public.customer_credential_remove(pg_temp.h('tok-r'), 'password', pg_temp.h('tok-x2'));
  if got ->> 'status' <> 'ok'
     or exists (select 1 from public.customer_credentials where account_id = acc and kind = 'password')
     or not exists (select 1 from public.customer_credentials where account_id = acc and kind = 'email_code')
     or not exists (select 1 from public.customer_security_events where account_id = acc and kind = 'credential_removed') then
    raise exception 'password removal failed: %', got;
  end if;
  got := public.customer_credential_remove(pg_temp.h('tok-x2'), 'password', pg_temp.h('tok-x3'));
  if got <> inv then raise exception 'removing an absent credential: %', got; end if;
  update public.customer_sessions set step_up_at = null where token_hash = pg_temp.h('tok-x2');
  got := public.customer_credential_remove(pg_temp.h('tok-x2'), 'oauth_google', pg_temp.h('tok-x4'));
  if got <> '{"status":"step_up_required"}' then raise exception 'removal needs step-up: %', got; end if;
  got := public.customer_password_sign_in(e, pg_temp.pre('pw-two'), pg_temp.h('tok-p7'), null, null, null);
  if got <> inv then raise exception 'sign-in after removal: %', got; end if;

  if exists (select 1 from public.customer_accounts a
              where not exists (select 1 from public.customer_credentials c where c.account_id = a.id and c.kind = 'email_code')) then
    raise exception 'every account must keep its email_code credential';
  end if;
  if (select count(*) from public.orders) <> orders_before then
    raise exception 'orders must not change';
  end if;
  if (select count(*) from public.jobs where kind = 'email.send') <= jobs_before then
    raise exception 'security notices must be enqueued';
  end if;
end $$;

rollback;
