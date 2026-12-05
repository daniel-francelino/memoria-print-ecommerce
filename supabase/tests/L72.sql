-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L72.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY)
-- Needs the migrations up to 20270202000900. Sequential assertions only.
-- Two-session script for the lock ordering (run against the disposable test DB, clean up afterwards):
--   S1: begin; select public.customer_account_lock('acc-a@example.pt'); select pg_sleep(4); delete from public.customer_credentials
--       where kind = 'oauth_google' and identifier = 'sub-race'; commit;
--   S2 (started 1 s after S1 began): select public.customer_oauth_complete(<state hash>, 'sub-race', 'google-g@example.pt', true, ...);
--   Expected: S2 blocks until S1 commits (it takes the ACCOUNT lock, not only the Google e-mail lock), then answers
--   {"status":"invalid"} or a fresh Google sign-in for the Google e-mail, never a session on the unlinked account.
--   Same shape for customer_account_erase vs customer_oauth_complete: no deadlock, no FK error, a clean invalid.
begin;

create function pg_temp.h(p_text text) returns bytea
language sql as $$ select sha256(convert_to(p_text, 'UTF8')) $$;

create function pg_temp.complete(p_state text, p_sub text, p_email text, p_tok text, p_ip text)
returns jsonb
language sql as $$
  select public.customer_oauth_complete(pg_temp.h(p_state), p_sub, p_email, true, pg_temp.h('link-' || p_state),
                                        pg_temp.h(p_ip), pg_temp.h(p_tok), 'Chrome', 'PT', null)
$$;

do $$
declare
  got jsonb;
  acc uuid;
  n int;
  inv constant jsonb := '{"status":"invalid"}';
begin
  -- Linked sub whose Google e-mail differs from the account e-mail: signs in to the linked account, no new account.
  insert into public.customer_accounts (email_norm) values ('acc-a@example.pt') returning id into acc;
  insert into public.customer_credentials (account_id, kind) values (acc, 'email_code');
  insert into public.customer_credentials (account_id, kind, identifier) values (acc, 'oauth_google', 'sub-race');
  perform public.customer_oauth_start(pg_temp.h('r1'), 'signin', null);
  got := pg_temp.complete('r1', 'sub-race', 'google-g@example.pt', 'r-tok-1', 'ip1');
  if got ->> 'status' <> 'signed_in' or (got ->> 'newAccount')::boolean is not false then
    raise exception 'differing e-mails must still sign in to the linked account: %', got;
  end if;
  if (select account_id from public.customer_sessions where token_hash = pg_temp.h('r-tok-1')) is distinct from acc
     or exists (select 1 from public.customer_accounts where email_norm = 'google-g@example.pt') then
    raise exception 'session must belong to the linked account and no account may be created';
  end if;
  if (select last_used_at from public.customer_credentials where account_id = acc and kind = 'oauth_google') is null then
    raise exception 'last_used_at must be stamped';
  end if;

  -- The account e-mail lock is the one taken: an advisory lock held by this very transaction is reentrant, so assert via pg_locks.
  perform public.customer_oauth_start(pg_temp.h('r2'), 'signin', null);
  perform pg_temp.complete('r2', 'sub-race', 'google-g@example.pt', 'r-tok-2', 'ip1');
  if not exists (select 1 from pg_locks where locktype = 'advisory' and pid = pg_backend_pid()
                   and classid::bigint = ((hashtextextended('customer_account:acc-a@example.pt', 0) >> 32) & 4294967295)
                   and objid::bigint = (hashtextextended('customer_account:acc-a@example.pt', 0) & 4294967295)) then
    raise exception 'the account e-mail advisory lock must be taken by the linked sign-in';
  end if;

  -- Unlinked sub afterwards (credential gone): the same sub is a fresh Google sign-in for its own e-mail, never the old account.
  delete from public.customer_credentials where account_id = acc and kind = 'oauth_google';
  perform public.customer_oauth_start(pg_temp.h('r3'), 'signin', null);
  got := pg_temp.complete('r3', 'sub-race', 'google-g@example.pt', 'r-tok-3', 'ip1');
  if got ->> 'status' <> 'signed_in' or (got ->> 'newAccount')::boolean is not true
     or (select account_id from public.customer_sessions where token_hash = pg_temp.h('r-tok-3')) = acc then
    raise exception 'an unlinked sub must not reach the old account: %', got;
  end if;

  -- Pending answer shape (contract mirrored by the TS test): status, ttlMinutes, codeId, expiresAt, locale.
  insert into public.customer_accounts (email_norm, locale) values ('acc-b@example.pt', 'en');
  perform public.customer_oauth_start(pg_temp.h('r4'), 'signin', null);
  got := pg_temp.complete('r4', 'sub-b', 'acc-b@example.pt', 'r-tok-4', 'ip2');
  if got ->> 'status' <> 'pending'
     or not (got ? 'ttlMinutes' and got ? 'codeId' and got ? 'expiresAt' and got ? 'locale')
     or got ->> 'locale' <> 'en'
     or (select count(*) from jsonb_object_keys(got)) <> 5 then
    raise exception 'pending answer shape changed: %', got;
  end if;

  -- Grace-period previous token: read functions answer, a stale one does not.
  update public.customer_sessions set prev_token_hash = pg_temp.h('r-old'), prev_token_until = now() + interval '10 seconds'
   where token_hash = pg_temp.h('r-tok-1');
  insert into public.customer_security_events (account_id, kind) values (acc, 'password_changed');
  if jsonb_array_length(public.customer_security_events_list(pg_temp.h('r-old'), 20)) <> 1 then
    raise exception 'security events must be readable with the grace token';
  end if;
  got := public.customer_sessions_list(pg_temp.h('r-old'));
  if jsonb_array_length(got) < 1 or not exists (select 1 from jsonb_array_elements(got) e where (e ->> 'current')::boolean) then
    raise exception 'sessions list must be readable with the grace token: %', got;
  end if;
  if public.customer_session_account(pg_temp.h('r-old')) is distinct from acc then
    raise exception 'session account must resolve the grace token';
  end if;
  update public.customer_sessions set prev_token_until = now() - interval '1 second' where token_hash = pg_temp.h('r-tok-1');
  if jsonb_array_length(public.customer_security_events_list(pg_temp.h('r-old'), 20)) <> 0
     or jsonb_array_length(public.customer_sessions_list(pg_temp.h('r-old'))) <> 0
     or public.customer_session_account(pg_temp.h('r-old')) is not null then
    raise exception 'an expired grace token must read nothing';
  end if;

  -- Locale allowlist pt, en, es.
  got := public.customer_account_preferences_set(pg_temp.h('r-tok-1'), 'fr', (select version from public.customer_accounts where id = acc));
  if got ->> 'status' <> 'invalid' then raise exception 'fr must be refused: %', got; end if;
  got := public.customer_account_preferences_set(pg_temp.h('r-tok-1'), 'pt-BR', (select version from public.customer_accounts where id = acc));
  if got ->> 'status' <> 'invalid' then raise exception 'pt-BR must be refused: %', got; end if;
  got := public.customer_account_preferences_set(pg_temp.h('r-tok-1'), 'es', (select version from public.customer_accounts where id = acc));
  if got ->> 'status' <> 'ok' then raise exception 'es must be accepted: %', got; end if;

  -- New signatures keep their grants.
  if has_function_privilege('anon', 'public.customer_account_erase(bytea, text, bytea)', 'execute')
     or has_function_privilege('authenticated', 'public.customer_email_change_request(bytea, text, bytea, text, bytea, text)', 'execute')
     or not has_function_privilege('service_role', 'public.customer_account_erase(bytea, text, bytea)', 'execute')
     or not has_function_privilege('service_role', 'public.customer_email_change_request(bytea, text, bytea, text, bytea, text)', 'execute')
     or has_function_privilege('service_role', 'public.customer_session_account(bytea)', 'execute') then
    raise exception 'privileges wrong on the replaced functions';
  end if;
end $$;

rollback;
