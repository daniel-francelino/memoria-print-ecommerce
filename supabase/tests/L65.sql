-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L65.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY)
-- Needs the migrations up to 20270202000250. NOT executed yet. Scenarios 3, 5 and 6 run sequentially here; true concurrency needs two psql sessions.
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

create function pg_temp.req(p_email text, p_code text, p_ip text) returns jsonb
language sql as $$
  select public.customer_login_request(p_email, 'login', pg_temp.h(p_code), 'pt', pg_temp.h(p_ip))
$$;

create function pg_temp.ver(p_email text, p_code text, p_token text, p_ip text, p_prev text default null) returns jsonb
language sql as $$
  select public.customer_login_verify(p_email, 'login', pg_temp.h(p_code), pg_temp.h(p_token), 'Chrome on Windows', 'PT',
                                      pg_temp.h(p_ip), case when p_prev is null then null else pg_temp.h(p_prev) end)
$$;

create function pg_temp.age(p_email text) returns void
language plpgsql as $$
begin
  update public.customer_login_codes set created_at = created_at - interval '2 minutes' where email_norm = p_email;
end $$;

create function pg_temp.rows_of(p_table text) returns int
language plpgsql as $$
declare
  n int;
begin
  execute format('select count(*) from public.%I', p_table) into n;
  return n;
end $$;

do $$
declare
  e constant text := 'ana@example.pt';
  inv constant jsonb := '{"status":"invalid"}';
  tbl text;
  got jsonb;
  cnt int;
  orders_before int;
  checkouts_before int;
  payments_before int;
  acc uuid;
begin
  perform pg_temp.owner();
  orders_before := pg_temp.rows_of('orders');
  checkouts_before := pg_temp.rows_of('shop_checkouts');
  payments_before := pg_temp.rows_of('payments');

  foreach tbl in array array['customer_accounts', 'customer_credentials', 'customer_oauth_flows', 'customer_login_codes',
                             'customer_sessions', 'customer_security_events', 'customer_account_erasures', 'customer_login_fail_log'] loop
    perform pg_temp.as_role('anon');
    perform pg_temp.expect(format('select * from public.%I', tbl), 'permission denied');
    perform pg_temp.as_role('authenticated');
    perform pg_temp.expect(format('select * from public.%I', tbl), 'permission denied');
    perform pg_temp.as_role('service_role');
    perform pg_temp.expect(format('select * from public.%I', tbl), 'permission denied');
  end loop;
  perform pg_temp.as_role('anon');
  perform pg_temp.expect('select pg_temp.req(''a@b.pt'', ''111111'', ''ipA'')', 'permission denied');
  perform pg_temp.expect('select public.customer_session_get(pg_temp.h(''t''))', 'permission denied');
  perform pg_temp.expect('select public.customer_auth_purge(10)', 'permission denied');
  perform pg_temp.expect('select public.customer_login_code_live(gen_random_uuid())', 'permission denied');
  perform pg_temp.as_role('authenticated');
  perform pg_temp.expect('select pg_temp.ver(''a@b.pt'', ''111111'', ''t'', ''ipA'')', 'permission denied');
  perform pg_temp.expect('select public.customer_sessions_list(pg_temp.h(''t''))', 'permission denied');
  perform pg_temp.expect('select public.customer_session_revoke(pg_temp.h(''t''))', 'permission denied');
  perform pg_temp.as_role('service_role');
  perform pg_temp.expect('select public.customer_login_failure_count(null, null, interval ''1 hour'')', 'permission denied');
  perform pg_temp.expect('select public.customer_credential_delete_guard()', 'permission denied');
  perform pg_temp.expect('select public.customer_auth_purge(0)', 'customer_purge_invalid');
  perform pg_temp.owner();

  perform pg_temp.as_role('service_role');
  if pg_temp.req('not-an-email', '111111', 'ipA') ->> 'status' <> 'skipped'
     or public.customer_login_request(e, 'link_google', pg_temp.h('111111'), 'pt', pg_temp.h('ipA')) ->> 'status' <> 'skipped'
     or public.customer_login_request(e, 'login', '\x00'::bytea, 'pt', pg_temp.h('ipA')) ->> 'status' <> 'skipped'
     or public.customer_login_request(e, 'login', null, 'pt', pg_temp.h('ipA')) ->> 'status' <> 'skipped'
     or public.customer_login_request(e, 'login', pg_temp.h('111111'), 'pt', null) ->> 'status' <> 'skipped'
     or public.customer_login_request(e, 'login', pg_temp.h('111111'), 'pt', '\x00'::bytea) ->> 'status' <> 'skipped' then
    raise exception 'invalid input must be skipped';
  end if;
  perform pg_temp.owner();
  if pg_temp.rows_of('customer_login_codes') <> 0 then raise exception 'skipped requests must not store a row'; end if;

  perform pg_temp.as_role('service_role');
  got := pg_temp.req(' Ana@Example.PT ', '111111', 'ipA');
  if got ->> 'status' <> 'stored' or got ->> 'locale' <> 'pt' then raise exception 'first request: %', got; end if;
  if pg_temp.req(e, '222222', 'ipA') ->> 'status' <> 'skipped' then raise exception 'cooldown must skip'; end if;
  if pg_temp.req(e, '222222', 'ipB') ->> 'status' <> 'skipped' then raise exception 'global 60 s cooldown must skip any ip'; end if;
  perform pg_temp.owner();
  perform pg_temp.age(e);
  perform pg_temp.as_role('service_role');
  if pg_temp.req(e, '222222', 'ipB') ->> 'status' <> 'stored' then raise exception 'second request after cooldown'; end if;
  perform pg_temp.owner();
  select count(*) into cnt from public.customer_login_codes where email_norm = e and used_at is null;
  if cnt <> 1 then raise exception 'new request must void the old live code, live=%', cnt; end if;
  perform pg_temp.expect(format('insert into public.customer_login_codes (email_norm, purpose, code_hash, expires_at) values (%L, ''login'', pg_temp.h(''x''), now() + interval ''1 hour'')', e),
                         'duplicate key');
  perform pg_temp.expect(format('insert into public.customer_login_codes (email_norm, purpose, code_hash, expires_at, used_at) values (%L, ''change_email'', pg_temp.h(''x''), now(), now())', e),
                         'new row for relation "customer_login_codes" violates check constraint');
  perform pg_temp.expect(format('insert into public.customer_login_codes (email_norm, purpose, code_hash, expires_at, used_at) values (%L, ''link_google'', pg_temp.h(''x''), now(), now())', e),
                         'new row for relation "customer_login_codes" violates check constraint');

  perform pg_temp.age(e);
  perform pg_temp.as_role('service_role');
  perform pg_temp.req(e, '333333', 'ipB');
  perform pg_temp.owner();
  perform pg_temp.age(e);
  perform pg_temp.as_role('service_role');
  perform pg_temp.req(e, '444444', 'ipB');
  perform pg_temp.owner();
  perform pg_temp.age(e);
  perform pg_temp.as_role('service_role');
  perform pg_temp.req(e, '555555', 'ipB');
  perform pg_temp.owner();
  perform pg_temp.age(e);
  perform pg_temp.as_role('service_role');
  if pg_temp.req(e, '655555', 'ipB') ->> 'status' <> 'stored' then raise exception 'fifth code of ipB is still allowed'; end if;
  perform pg_temp.owner();
  perform pg_temp.age(e);
  perform pg_temp.as_role('service_role');
  if pg_temp.req(e, '666666', 'ipB') ->> 'status' <> 'skipped' then raise exception 'ipB already requested 5 codes in 24 h (sixth skipped)'; end if;
  if pg_temp.req(e, '666666', 'ipC') ->> 'status' <> 'stored' then raise exception 'another ip must still get a code (no victim lockout)'; end if;
  perform pg_temp.owner();
  update public.shop_settings set account_max_codes_per_ip_day = 8, account_max_codes_per_email_day = 8;
  perform pg_temp.age(e);
  perform pg_temp.as_role('service_role');
  if pg_temp.req(e, '777777', 'ipD') ->> 'status' <> 'stored' then raise exception 'eighth code allowed under a ceiling of 8'; end if;
  perform pg_temp.owner();
  perform pg_temp.age(e);
  perform pg_temp.as_role('service_role');
  if pg_temp.req(e, '888888', 'ipE') ->> 'status' <> 'skipped' then raise exception 'per-e-mail ceiling must skip'; end if;
  perform pg_temp.owner();
  update public.shop_settings set account_max_codes_per_ip_day = 5, account_max_codes_per_email_day = 30;
  delete from public.customer_login_codes;

  perform pg_temp.as_role('service_role');
  if pg_temp.req(e, '111111', 'ipA') ->> 'status' <> 'stored' then raise exception 'seed code'; end if;
  perform pg_temp.owner();
  perform pg_temp.age(e);
  perform pg_temp.as_role('service_role');
  if pg_temp.req(e, '111111', 'ipA') ->> 'status' <> 'stored' then raise exception 'sequential second request after cooldown'; end if;
  perform pg_temp.owner();
  select count(*) into cnt from public.customer_login_codes where email_norm = e and used_at is null;
  if cnt <> 1 then raise exception 'exactly one live row, got %', cnt; end if;

  perform pg_temp.as_role('service_role');
  got := pg_temp.ver(e, '111111', 'tok1', 'ipA');
  if got ->> 'status' <> 'ok' or (got ->> 'newAccount')::boolean is not true then raise exception 'first login: %', got; end if;
  perform pg_temp.owner();
  if (select count(*) from public.customer_accounts where email_norm = e) <> 1
     or (select count(*) from public.customer_credentials c join public.customer_accounts a on a.id = c.account_id
          where a.email_norm = e and c.kind = 'email_code') <> 1
     or (select count(*) from public.customer_sessions) <> 1
     or (select last_login_at from public.customer_accounts where email_norm = e) is null
     or (select used_at from public.customer_login_codes where email_norm = e and code_hash = pg_temp.h('111111')
          order by created_at desc limit 1) is null then
    raise exception 'first login must create 1 account, 1 email_code credential, 1 session and burn the code';
  end if;
  perform pg_temp.as_role('service_role');
  if pg_temp.ver(e, '111111', 'tok1b', 'ipA') <> inv then raise exception 'reused code must be invalid'; end if;
  perform pg_temp.owner();
  perform pg_temp.age(e);
  perform pg_temp.as_role('service_role');
  perform pg_temp.req(e, '121212', 'ipA');
  got := pg_temp.ver(e, '121212', 'tok2', 'ipA', 'tok1');
  if got ->> 'status' <> 'ok' or (got ->> 'newAccount')::boolean is not false then raise exception 'second login: %', got; end if;
  perform pg_temp.owner();
  if (select count(*) from public.customer_accounts) <> 1 or (select count(*) from public.customer_credentials) <> 1
     or (select last_used_at from public.customer_credentials limit 1) is null
     or (select count(*) from public.customer_sessions) <> 2 then
    raise exception 'second login keeps 1 account and 1 credential, adds a session';
  end if;
  if (select revoked_at from public.customer_sessions where token_hash = pg_temp.h('tok1')) is null
     or (select revoked_at from public.customer_sessions where token_hash = pg_temp.h('tok2')) is not null then
    raise exception 'login must revoke the session presented by the cookie only';
  end if;

  perform pg_temp.age(e);
  perform pg_temp.as_role('service_role');
  perform pg_temp.req(e, '131313', 'ipA');
  perform pg_temp.ver(e, '000000', 'x', 'ipA');
  perform pg_temp.ver(e, '000001', 'x', 'ipA');
  perform pg_temp.ver(e, '000002', 'x', 'ipA');
  perform pg_temp.ver(e, '000003', 'x', 'ipA');
  if pg_temp.ver(e, '131313', 'tok3', 'ipA') ->> 'status' <> 'ok' then raise exception 'four wrong then correct must succeed'; end if;
  perform pg_temp.owner();
  perform pg_temp.age(e);
  perform pg_temp.as_role('service_role');
  perform pg_temp.req(e, '141414', 'ipA');
  perform pg_temp.ver(e, '000000', 'x', 'ipA');
  perform pg_temp.ver(e, '000001', 'x', 'ipA');
  perform pg_temp.ver(e, '000002', 'x', 'ipA');
  perform pg_temp.ver(e, '000003', 'x', 'ipA');
  perform pg_temp.ver(e, '000004', 'x', 'ipA');
  perform pg_temp.owner();
  if (select used_at from public.customer_login_codes where code_hash = pg_temp.h('141414')) is null
     or (select attempts from public.customer_login_codes where code_hash = pg_temp.h('141414')) <> 5 then
    raise exception 'five wrong guesses burn the code and attempts equals the calls';
  end if;
  perform pg_temp.as_role('service_role');
  if pg_temp.ver(e, '141414', 'tok4', 'ipA') <> inv then raise exception 'burned code must be invalid'; end if;
  perform pg_temp.owner();
  perform pg_temp.age(e);
  update public.customer_login_codes set expires_at = now() - interval '1 second' where used_at is null;
  perform pg_temp.as_role('service_role');
  perform pg_temp.req(e, '151515', 'ipA');
  perform pg_temp.owner();
  update public.customer_login_codes set expires_at = now() - interval '1 second' where code_hash = pg_temp.h('151515');
  perform pg_temp.as_role('service_role');
  if pg_temp.ver(e, '151515', 'tok5', 'ipA') <> inv then raise exception 'expired code must be invalid'; end if;
  perform pg_temp.owner();
  perform pg_temp.age(e);
  perform pg_temp.as_role('service_role');
  perform pg_temp.req('other@example.pt', '161616', 'ipA');
  if pg_temp.ver(e, '161616', 'tok6', 'ipA') <> inv then raise exception 'code of another e-mail must be invalid'; end if;
  perform pg_temp.owner();
  update public.customer_login_codes set used_at = now() where used_at is null;
  delete from public.customer_login_fail_log;
  delete from public.customer_login_codes where used_at is not null;

  perform pg_temp.age(e);
  perform pg_temp.as_role('service_role');
  perform pg_temp.req(e, '171717', 'ipA');
  if pg_temp.ver(e, '171717', 'tok7', 'ipA') ->> 'status' <> 'ok' then raise exception 'double verify, first call'; end if;
  if pg_temp.ver(e, '171717', 'tok8', 'ipA') <> inv then raise exception 'double verify, second call must be invalid'; end if;
  perform pg_temp.owner();
  if (select count(*) from public.customer_sessions where token_hash in (pg_temp.h('tok7'), pg_temp.h('tok8'))) <> 1 then
    raise exception 'double verify creates exactly one session';
  end if;

  perform pg_temp.age(e);
  perform pg_temp.as_role('service_role');
  perform pg_temp.req(e, '181818', 'ipA');
  perform pg_temp.ver(e, '000000', 'x', 'ipA');
  perform pg_temp.ver(e, '000001', 'x', 'ipA');
  perform pg_temp.ver(e, '000002', 'x', 'ipA');
  perform pg_temp.owner();
  if (select attempts from public.customer_login_codes where code_hash = pg_temp.h('181818')) <> 3 then
    raise exception 'attempts equals the number of wrong calls';
  end if;
  update public.customer_login_codes set used_at = now() where used_at is null;
  delete from public.customer_login_fail_log;

  update public.shop_settings set account_max_failures_per_day = 3, account_max_failures_per_email_day = 6, account_max_failures_global_hour = 1000;
  perform pg_temp.age(e);
  perform pg_temp.as_role('service_role');
  perform pg_temp.req(e, '191919', 'ipA');
  perform pg_temp.ver(e, '000000', 'x', 'ipA');
  perform pg_temp.ver(e, '000001', 'x', 'ipA');
  perform pg_temp.ver(e, '000002', 'x', 'ipA');
  if pg_temp.ver(e, '191919', 'tok9', 'ipA') ->> 'capped' is distinct from 'true' then
    raise exception 'an ip over its failure cap must be rejected even with the right code';
  end if;
  perform pg_temp.owner();
  perform pg_temp.age(e);
  perform pg_temp.as_role('service_role');
  if pg_temp.req(e, '202020', 'ipA') ->> 'status' <> 'skipped' then raise exception 'an ip over its failure cap cannot request'; end if;
  if pg_temp.req(e, '202020', 'ipB') ->> 'status' <> 'stored' then raise exception 'the owner on another ip must still get a code'; end if;
  if pg_temp.ver(e, '202020', 'tok10', 'ipB') ->> 'status' <> 'ok' then
    raise exception 'failures from another ip must not block the owner';
  end if;

  perform pg_temp.owner();
  delete from public.customer_login_fail_log;
  update public.customer_login_codes set used_at = now() where used_at is null;
  update public.shop_settings set account_max_failures_per_day = 3, account_max_failures_per_email_day = 4, account_max_failures_global_hour = 1000;
  perform pg_temp.age(e);
  perform pg_temp.as_role('service_role');
  perform pg_temp.req(e, '212121', 'ipA');
  perform pg_temp.ver(e, '000000', 'x', 'ipA');
  perform pg_temp.ver(e, '000001', 'x', 'ipA');
  perform pg_temp.ver(e, '000002', 'x', 'ipB');
  perform pg_temp.ver(e, '000003', 'x', 'ipB');
  perform pg_temp.owner();
  perform pg_temp.age(e);
  perform pg_temp.as_role('service_role');
  perform pg_temp.req(e, '232323', 'ipC');
  if pg_temp.ver(e, '232323', 'tok11', 'ipD') ->> 'status' <> 'ok' then
    raise exception 'guarded mode: a fresh code with no attempt must still verify';
  end if;
  perform pg_temp.owner();
  perform pg_temp.age(e);
  perform pg_temp.as_role('service_role');
  perform pg_temp.req(e, '242424', 'ipC');
  if pg_temp.ver(e, '000009', 'x', 'ipD') ->> 'capped' is distinct from 'true' then raise exception 'guarded wrong guess'; end if;
  perform pg_temp.owner();
  if (select used_at from public.customer_login_codes where code_hash = pg_temp.h('242424')) is null then
    raise exception 'guarded mode burns the code on the first wrong guess';
  end if;
  update public.shop_settings set account_max_failures_per_day = 15, account_max_failures_per_email_day = 60, account_max_failures_global_hour = 300;
  delete from public.customer_login_fail_log;
  update public.customer_login_codes set used_at = now() where used_at is null;

  perform pg_temp.age(e);
  perform pg_temp.as_role('service_role');
  perform pg_temp.req(e, '252525', 'ipA');
  perform pg_temp.owner();
  insert into public.customer_sessions (account_id, token_hash, method, idle_expires_at, expires_at)
  select id, pg_temp.h('tok12'), 'email_code', now() + interval '1 day', now() + interval '2 days'
    from public.customer_accounts where email_norm = e;
  select count(*) into cnt from public.customer_sessions;
  perform pg_temp.as_role('service_role');
  perform pg_temp.expect('select pg_temp.ver(''ana@example.pt'', ''252525'', ''tok12'', ''ipA'')', 'duplicate key');
  perform pg_temp.owner();
  if pg_temp.rows_of('customer_sessions') <> cnt
     or (select used_at from public.customer_login_codes where code_hash = pg_temp.h('252525')) is not null then
    raise exception 'a failed verify must roll back: code still live, no new session';
  end if;
  delete from public.customer_sessions where token_hash = pg_temp.h('tok12');
  perform pg_temp.as_role('service_role');
  if pg_temp.ver('new@example.pt', '000000', 'tok12', 'ipA') <> inv then raise exception 'unknown e-mail must be invalid'; end if;
  perform pg_temp.owner();
  if exists (select 1 from public.customer_accounts where email_norm = 'new@example.pt') then
    raise exception 'no account without a proven code';
  end if;

  if exists (select a.id from public.customer_accounts a
              where not exists (select 1 from public.customer_credentials c where c.account_id = a.id and c.kind = 'email_code')) then
    raise exception 'every account must have an email_code credential';
  end if;

  update public.customer_login_codes set used_at = now() where used_at is null;
  perform pg_temp.as_role('service_role');
  if public.customer_session_get(pg_temp.h('tok2')) ->> 'status' <> 'ok' then raise exception 'live session'; end if;
  if public.customer_session_get(pg_temp.h('tok1')) ->> 'status' <> 'none' then raise exception 'revoked session'; end if;
  perform pg_temp.owner();
  update public.customer_sessions set idle_expires_at = now() - interval '1 second' where token_hash = pg_temp.h('tok3');
  update public.customer_sessions set expires_at = now() - interval '1 second', idle_expires_at = now() - interval '2 seconds',
         created_at = now() - interval '2 days' where token_hash = pg_temp.h('tok7');
  perform pg_temp.as_role('service_role');
  if public.customer_session_get(pg_temp.h('tok3')) ->> 'status' <> 'none'
     or public.customer_session_get(pg_temp.h('tok7')) ->> 'status' <> 'none' then
    raise exception 'idle or absolute expiry must give none';
  end if;
  perform pg_temp.owner();
  update public.customer_sessions set last_seen_at = now() - interval '2 hours', idle_expires_at = now() + interval '1 hour'
   where token_hash = pg_temp.h('tok2');
  perform pg_temp.as_role('service_role');
  perform public.customer_session_get(pg_temp.h('tok2'));
  perform pg_temp.owner();
  if (select idle_expires_at from public.customer_sessions where token_hash = pg_temp.h('tok2')) <= now() + interval '2 days'
     or (select idle_expires_at from public.customer_sessions where token_hash = pg_temp.h('tok2'))
        > (select expires_at from public.customer_sessions where token_hash = pg_temp.h('tok2')) then
    raise exception 'idle extension grows but never passes the absolute expiry';
  end if;
  update public.customer_sessions set last_seen_at = now() - interval '10 minutes' where token_hash = pg_temp.h('tok2');
  perform pg_temp.as_role('service_role');
  perform public.customer_session_get(pg_temp.h('tok2'));
  perform pg_temp.owner();
  if (select last_seen_at from public.customer_sessions where token_hash = pg_temp.h('tok2')) > now() - interval '9 minutes' then
    raise exception 'no write within the hour';
  end if;
  perform pg_temp.as_role('service_role');
  got := public.customer_sessions_list(pg_temp.h('tok2'));
  if jsonb_typeof(got) <> 'array' or got::text like '%token%' or not (got -> 0 ? 'current') then
    raise exception 'list shape: %', got;
  end if;
  if public.customer_session_revoke(pg_temp.h('tok2')) is not true or public.customer_session_revoke(pg_temp.h('tok2')) is not false then
    raise exception 'revoke twice gives true then false';
  end if;

  perform pg_temp.owner();
  perform pg_temp.expect('update public.shop_settings set account_session_idle_days = 31', 'new row for relation "shop_settings" violates check constraint');
  perform pg_temp.expect('update public.shop_settings set account_max_failures_per_day = 100, account_max_failures_per_email_day = 50',
                         'new row for relation "shop_settings" violates check constraint');
  perform pg_temp.expect(format('insert into public.customer_sessions (account_id, token_hash, method, idle_expires_at, expires_at) select id, pg_temp.h(''bad''), ''email_code'', now() + interval ''2 days'', now() + interval ''1 day'' from public.customer_accounts where email_norm = %L', e),
                         'new row for relation "customer_sessions" violates check constraint');
  perform pg_temp.expect(format('delete from public.customer_credentials where kind = ''email_code'' and account_id = (select id from public.customer_accounts where email_norm = %L)', e),
                         'customer_credential_protected');
  perform pg_temp.expect('select public.customer_auth_purge(5001)', 'customer_purge_invalid');
  perform pg_temp.as_role('service_role');
  perform pg_temp.expect('select public.customer_auth_purge(null)', 'customer_purge_invalid');
  perform pg_temp.owner();

  update public.customer_login_codes set used_at = now() - interval '2 days', created_at = now() - interval '3 days' where used_at is not null;
  insert into public.customer_login_codes (email_norm, purpose, code_hash, expires_at)
  values ('live@example.pt', 'login', pg_temp.h('live'), now() + interval '1 hour');
  insert into public.customer_login_fail_log (email_norm, ip_hash, created_at) values (e, pg_temp.h('old'), now() - interval '2 days');
  insert into public.customer_login_fail_log (email_norm, ip_hash) values (e, pg_temp.h('new'));
  update public.customer_sessions set revoked_at = now() - interval '8 days', created_at = now() - interval '9 days',
         expires_at = now() + interval '1 day', idle_expires_at = now() + interval '1 day'
   where token_hash = pg_temp.h('tok2');
  cnt := (select count(*) from public.customer_login_codes where used_at < now() - interval '1 day')
       + (select count(*) from public.customer_login_fail_log where created_at < now() - interval '1 day') + 1;
  perform pg_temp.as_role('service_role');
  if public.customer_auth_purge(1000) < cnt then raise exception 'purge must delete the old rows'; end if;
  if public.customer_auth_purge(1000) <> 0 then raise exception 'purge is repeatable'; end if;
  perform pg_temp.owner();
  if (select count(*) from public.customer_login_codes where email_norm = 'live@example.pt') <> 1
     or (select count(*) from public.customer_login_fail_log where ip_hash = pg_temp.h('new')) <> 1
     or pg_temp.rows_of('customer_accounts') < 1 or pg_temp.rows_of('customer_credentials') < 1 then
    raise exception 'purge must keep live rows, accounts and credentials';
  end if;

  select id into acc from public.customer_accounts where email_norm = e;
  insert into public.customer_security_events (account_id, kind) values (acc, 'locked');
  insert into public.customer_oauth_flows (state_hash, intent, account_id, expires_at) values (pg_temp.h('st'), 'link', acc, now() + interval '1 hour');
  insert into public.customer_login_codes (email_norm, purpose, code_hash, expires_at, used_at) values (e, 'login', pg_temp.h('keep'), now(), now());
  delete from public.customer_accounts where id = acc;
  if exists (select 1 from public.customer_credentials where account_id = acc)
     or exists (select 1 from public.customer_sessions where account_id = acc)
     or exists (select 1 from public.customer_security_events where account_id = acc)
     or exists (select 1 from public.customer_oauth_flows where account_id = acc) then
    raise exception 'account deletion must cascade, including the email_code credential';
  end if;
  if not exists (select 1 from public.customer_login_codes where email_norm = e) then
    raise exception 'codes are not removed by the cascade (erasure deletes them by e-mail)';
  end if;
  if pg_temp.rows_of('orders') <> orders_before or pg_temp.rows_of('shop_checkouts') <> checkouts_before
     or pg_temp.rows_of('payments') <> payments_before then
    raise exception 'orders, checkouts and payments must not change';
  end if;

  if (select account_code_ttl_minutes from public.shop_settings) <> 10
     or (select account_max_failures_per_day from public.shop_settings) <> 15
     or (select account_max_codes_per_ip_day from public.shop_settings) <> 5
     or (select account_max_codes_per_email_day from public.shop_settings) <> 30 then
    raise exception 'shop_settings defaults';
  end if;
end $$;

rollback;
