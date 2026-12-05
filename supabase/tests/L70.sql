-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L70.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY)
-- Needs the migrations up to 20270202000900. Sequential only: true concurrency (two accounts racing for one
-- address) needs two psql sessions; the unique constraint plus the sorted advisory locks are the guard.
begin;

create function pg_temp.h(p_text text) returns bytea
language sql as $$ select sha256(convert_to(p_text, 'UTF8')) $$;

create function pg_temp.login(p_email text, p_code text, p_token text, p_ip text) returns jsonb
language plpgsql as $$
declare
  r jsonb;
begin
  update public.customer_login_codes set created_at = created_at - interval '2 minutes' where email_norm = p_email;
  r := public.customer_login_request(p_email, 'login', pg_temp.h(p_code), 'pt', pg_temp.h(p_ip));
  if r ->> 'status' <> 'stored' then raise exception 'request not stored: %', r; end if;
  return public.customer_login_verify(p_email, 'login', pg_temp.h(p_code), pg_temp.h(p_token), 'Chrome on Windows', 'PT',
                                      pg_temp.h(p_ip), null);
end $$;

create function pg_temp.step_up(p_token text, p_code text, p_ip text) returns jsonb
language plpgsql as $$
declare
  r jsonb;
begin
  update public.customer_login_codes set created_at = created_at - interval '2 minutes' where purpose = 'step_up';
  r := public.customer_step_up_request(pg_temp.h(p_token), pg_temp.h(p_code), 'pt', pg_temp.h(p_ip));
  if r ->> 'status' <> 'stored' then raise exception 'step-up not stored: %', r; end if;
  return public.customer_step_up_verify_code(pg_temp.h(p_token), pg_temp.h(p_code), pg_temp.h(p_ip));
end $$;

create function pg_temp.mails(p_to text, p_event text) returns int
language sql as $$
  select count(*)::int from public.jobs
   where kind = 'email.send' and payload ->> 'template' = 'account_security_notice'
     and payload ->> 'to' = p_to and payload ->> 'event' = p_event
$$;

do $$
declare
  a text := 'ec-a@example.pt';
  b text := 'ec-b@example.pt';
  n text := 'ec-new@example.pt';
  acc uuid;
  got jsonb;
  n_rows int;
begin
  perform pg_temp.login(a, '111111', 'tok-a1', 'ip1');
  perform pg_temp.login(a, '222222', 'tok-a2', 'ip2');
  perform pg_temp.login(b, '333333', 'tok-b1', 'ip3');
  select id into acc from public.customer_accounts where email_norm = a;

  -- Sessions: list shows own only, current flagged; revoke by id needs a session of the same account.
  got := public.customer_sessions_list(pg_temp.h('tok-a1'));
  if jsonb_array_length(got) <> 2 or (select count(*) from jsonb_array_elements(got) e where (e ->> 'current')::boolean) <> 1 then
    raise exception 'list must show the 2 own sessions with one current: %', got;
  end if;
  if public.customer_session_revoke_by_id(pg_temp.h('tok-a1'),
       (select public_id from public.customer_sessions where token_hash = pg_temp.h('tok-b1'))) then
    raise exception 'another account session must not be revocable';
  end if;
  if public.customer_session_revoke_by_id(pg_temp.h('tok-a1'),
       (select public_id from public.customer_sessions where token_hash = pg_temp.h('tok-a1'))) then
    raise exception 'the current session must not be revocable by id';
  end if;
  if not public.customer_session_revoke_by_id(pg_temp.h('tok-a1'),
       (select public_id from public.customer_sessions where token_hash = pg_temp.h('tok-a2'))) then
    raise exception 'own other session must be revocable';
  end if;
  if public.customer_session_get(pg_temp.h('tok-a2')) ->> 'status' <> 'none' then
    raise exception 'a revoked session must be signed out on its next request';
  end if;

  -- Revoke others needs step-up.
  perform pg_temp.login(a, '444444', 'tok-a3', 'ip4');
  got := public.customer_sessions_revoke_others(pg_temp.h('tok-a1'), pg_temp.h('tok-a1r'));
  if got ->> 'status' <> 'step_up_required' then raise exception 'revoke others must need step-up: %', got; end if;
  perform pg_temp.step_up('tok-a1', '555555', 'ip1');
  got := public.customer_sessions_revoke_others(pg_temp.h('tok-a1'), pg_temp.h('tok-a1r'));
  if got ->> 'status' <> 'ok'
     or (select revoked_at from public.customer_sessions where token_hash = pg_temp.h('tok-a3')) is null
     or public.customer_session_get(pg_temp.h('tok-a1r')) ->> 'status' <> 'ok' then
    raise exception 'revoke others must keep the rotated current session only: %', got;
  end if;
  if pg_temp.mails(a, 'sessions_revoked') <> 1 then raise exception 'sessions_revoked notice missing'; end if;

  -- Events list.
  got := public.customer_security_events_list(pg_temp.h('tok-a1r'), 20);
  if got -> 0 ->> 'kind' <> 'sessions_revoked' then raise exception 'events must list newest first: %', got; end if;
  if jsonb_array_length(public.customer_security_events_list(pg_temp.h('nope'), 20)) <> 0 then
    raise exception 'unknown token must list nothing';
  end if;

  -- Change e-mail: request needs step-up.
  update public.customer_sessions set step_up_at = null where token_hash = pg_temp.h('tok-a1r');
  got := public.customer_email_change_request(pg_temp.h('tok-a1r'), n, pg_temp.h('ec1'), 'pt', pg_temp.h('ip1'), '123456');
  if got ->> 'status' <> 'step_up_required' then raise exception 'change e-mail must need step-up: %', got; end if;
  perform pg_temp.step_up('tok-a1r', '666666', 'ip1');

  -- Taken target: same shape as a free one, no code row alive, informational mail to the target only.
  got := public.customer_email_change_request(pg_temp.h('tok-a1r'), b, pg_temp.h('ec-taken'), 'pt', pg_temp.h('ip1'), '123456');
  if got ->> 'status' <> 'skipped' or not (got ? 'ttlMinutes') then raise exception 'taken must be skipped: %', got; end if;
  if exists (select 1 from public.customer_login_codes where purpose = 'change_email' and used_at is null) then
    raise exception 'no live code may exist for a taken target';
  end if;
  if pg_temp.mails(b, 'email_change_blocked') <> 1 then raise exception 'blocked notice must go to the taken address'; end if;
  if pg_temp.mails(a, 'email_change_blocked') <> 0 then raise exception 'blocked notice must not go to the requester'; end if;
  if exists (select 1 from public.jobs where dedupe_key like 'email.send:email_change_blocked:%' and dedupe_key ~ md5(b))
     or not exists (select 1 from public.jobs where payload ->> 'to' = b and payload ->> 'event' = 'email_change_blocked'
                      and payload ? 'expiresAt') then
    raise exception 'blocked notice must expire and must not key on an md5 of the address';
  end if;

  -- Free target: code stored, bound to the new address.
  update public.customer_login_codes set created_at = created_at - interval '2 minutes' where purpose = 'change_email';
  got := public.customer_email_change_request(pg_temp.h('tok-a1r'), n, pg_temp.h('ec-bad'), 'pt', pg_temp.h('ip1'), 'abc');
  if got ->> 'status' <> 'skipped' then raise exception 'a non-numeric code must be skipped: %', got; end if;
  if exists (select 1 from public.customer_login_codes where purpose = 'change_email' and used_at is null) then
    raise exception 'a skipped request must store nothing';
  end if;
  got := public.customer_email_change_request(pg_temp.h('tok-a1r'), n, pg_temp.h('ec-ok'), 'pt', pg_temp.h('ip1'), '123456');
  if got ->> 'status' <> 'stored' then raise exception 'free target must store a code: %', got; end if;
  if not exists (select 1 from public.customer_login_codes
                  where email_norm = a and purpose = 'change_email' and new_email_norm = n and used_at is null) then
    raise exception 'the live code must carry the new address';
  end if;
  if not exists (select 1 from public.jobs where payload ->> 'template' = 'account_code' and payload ->> 'to' = n
                    and payload ->> 'purpose' = 'change_email' and payload ->> 'code' = '123456') then
    raise exception 'the free path must queue the code mail itself';
  end if;

  -- Wrong code and wrong target fail; a taken target cannot be confirmed.
  got := public.customer_email_change_confirm(pg_temp.h('tok-a1r'), n, pg_temp.h('wrong'), pg_temp.h('ip1'), pg_temp.h('tok-a1x'));
  if got ->> 'status' <> 'invalid' then raise exception 'wrong code must fail: %', got; end if;
  got := public.customer_email_change_confirm(pg_temp.h('tok-a1r'), b, pg_temp.h('ec-ok'), pg_temp.h('ip1'), pg_temp.h('tok-a1x'));
  if got ->> 'status' <> 'invalid' then raise exception 'code for another target must fail: %', got; end if;

  -- Race: someone else takes the address before confirmation.
  insert into public.customer_accounts (email_norm) values (n);
  got := public.customer_email_change_confirm(pg_temp.h('tok-a1r'), n, pg_temp.h('ec-ok'), pg_temp.h('ip1'), pg_temp.h('tok-a1x'));
  if got ->> 'status' <> 'invalid' or (select email_norm from public.customer_accounts where id = acc) <> a then
    raise exception 'a taken address must never be assigned: %', got;
  end if;
  delete from public.customer_accounts where email_norm = n;

  -- Success.
  update public.customer_login_codes set created_at = created_at - interval '2 minutes' where purpose = 'change_email';
  got := public.customer_email_change_request(pg_temp.h('tok-a1r'), n, pg_temp.h('ec-ok2'), 'pt', pg_temp.h('ip1'), '123456');
  if got ->> 'status' <> 'stored' then raise exception 'second request must store: %', got; end if;
  perform pg_temp.login(a, '777777', 'tok-a-other', 'ip7');
  got := public.customer_email_change_confirm(pg_temp.h('tok-a1r'), n, pg_temp.h('ec-ok2'), pg_temp.h('ip1'), pg_temp.h('tok-a1x'));
  if got ->> 'status' <> 'ok' then raise exception 'confirm must succeed: %', got; end if;
  if (select email_norm from public.customer_accounts where id = acc) <> n
     or (select version from public.customer_accounts where id = acc) < 2 then
    raise exception 'e-mail and version must change';
  end if;
  if public.customer_session_get(pg_temp.h('tok-a1x')) ->> 'email' <> n then
    raise exception 'the rotated session must see the new e-mail';
  end if;
  if (select revoked_at from public.customer_sessions where token_hash = pg_temp.h('tok-a-other')) is null then
    raise exception 'other sessions must be revoked';
  end if;
  if pg_temp.mails(a, 'email_changed') <> 1 or pg_temp.mails(n, 'email_changed') <> 0 then
    raise exception 'the notice must go to the old address only';
  end if;
  select count(*) into n_rows from public.customer_security_events where account_id = acc and kind = 'email_changed';
  if n_rows <> 1 then raise exception 'email_changed event must be written once: %', n_rows; end if;

  -- The code cannot be replayed and the old address now starts a fresh account on login.
  got := public.customer_email_change_confirm(pg_temp.h('tok-a1x'), n, pg_temp.h('ec-ok2'), pg_temp.h('ip1'), pg_temp.h('tok-a1y'));
  if got ->> 'status' = 'ok' then raise exception 'a used code must not replay: %', got; end if;
  perform pg_temp.login(a, '888888', 'tok-old', 'ip8');
  if (select account_id from public.customer_sessions where token_hash = pg_temp.h('tok-old')) = acc then
    raise exception 'the old address must not log into the moved account';
  end if;
end $$;

rollback;
