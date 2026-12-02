alter table public.customer_credentials
  add column last_failed_at timestamptz;

alter table public.customer_sessions
  add column prev_token_hash bytea constraint customer_sessions_prev_token_check
    check (prev_token_hash is null or octet_length(prev_token_hash) = 32),
  add column prev_token_until timestamptz,
  add column via_reset boolean not null default false,
  add constraint customer_sessions_prev_pair_check check ((prev_token_hash is null) = (prev_token_until is null));
create index customer_sessions_prev_token_idx on public.customer_sessions (prev_token_hash) where prev_token_hash is not null;

create or replace function public.customer_password_attempt(p_account uuid, p_pre text) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_failed_window constant interval := interval '1 hour';
  c_streak_window constant interval := interval '24 hours';
  s public.shop_settings;
  c public.customer_credentials;
  v_cost int;
  v_failed int;
  v_base_streak int;
  v_streak int;
  v_minutes bigint;
  v_notify boolean;
begin
  select * into s from public.shop_settings;
  select * into c from public.customer_credentials where account_id = p_account and kind = 'password' for update;
  if c.id is null or s.singleton is null or (c.locked_until is not null and c.locked_until > now()) then
    perform extensions.crypt(p_pre, extensions.gen_salt('bf', 12));
    return false;
  end if;
  if extensions.crypt(p_pre, c.secret_hash) = c.secret_hash then
    v_cost := nullif(substring(c.secret_hash from '^\$2[a-z]\$([0-9]{2})\$'), '')::int;
    update public.customer_credentials
       set failed_count = 0, locked_until = null, lock_streak = 0, last_failed_at = null, last_used_at = now(),
           secret_hash = case when coalesce(v_cost, 0) < 12
                              then extensions.crypt(p_pre, extensions.gen_salt('bf', 12)) else secret_hash end
     where id = c.id;
    return true;
  end if;
  v_failed := case when c.last_failed_at is null or c.last_failed_at < now() - c_failed_window
                   then 0 else c.failed_count end;
  v_base_streak := case when c.last_failed_at is null or c.last_failed_at < now() - c_streak_window
                        then 0 else c.lock_streak end;
  if v_failed + 1 >= s.account_password_max_failures then
    v_streak := v_base_streak + 1;
    v_minutes := least(s.account_password_lock_minutes::bigint * (1::bigint << least(v_streak - 1, 12)), 1440);
    update public.customer_credentials
       set failed_count = 0, lock_streak = v_streak, last_failed_at = now(),
           locked_until = now() + make_interval(mins => v_minutes::int)
     where id = c.id;
    v_notify := not exists (
      select 1 from public.customer_security_events
       where account_id = p_account and kind = 'locked' and created_at > now() - interval '1 day');
    perform public.customer_security_notice(p_account, 'locked', v_notify);
  else
    update public.customer_credentials
       set failed_count = v_failed + 1, lock_streak = v_base_streak, last_failed_at = now()
     where id = c.id;
  end if;
  return false;
end $$;

create or replace function public.customer_session_get(p_token_hash bytea) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_none constant jsonb := jsonb_build_object('status', 'none');
  c_rotated constant jsonb := jsonb_build_object('status', 'rotated');
  s public.shop_settings;
  v public.customer_sessions;
  a public.customer_accounts;
  v_idle timestamptz;
begin
  if p_token_hash is null or octet_length(p_token_hash) <> 32 then
    return c_none;
  end if;
  select * into s from public.shop_settings;
  if s is null then
    return c_none;
  end if;
  select * into v from public.customer_sessions
   where token_hash = p_token_hash and revoked_at is null and idle_expires_at > now() and expires_at > now()
   for update;
  if not found then
    if exists (select 1 from public.customer_sessions
                where prev_token_hash = p_token_hash and prev_token_until > now()
                  and revoked_at is null and idle_expires_at > now() and expires_at > now()) then
      return c_rotated;
    end if;
    return c_none;
  end if;
  select * into a from public.customer_accounts where id = v.account_id;
  if not found or a.status <> 'active' then
    return c_none;
  end if;
  if v.last_seen_at < now() - interval '1 hour' then
    v_idle := least(now() + make_interval(days => s.account_session_idle_days), v.expires_at);
    update public.customer_sessions set last_seen_at = now(), idle_expires_at = greatest(idle_expires_at, v_idle)
     where id = v.id;
  end if;
  return jsonb_build_object(
    'status', 'ok',
    'email', a.email_norm,
    'locale', a.locale,
    'version', a.version,
    'credentials', (select coalesce(jsonb_agg(c.kind order by c.kind), '[]'::jsonb)
                      from public.customer_credentials c where c.account_id = a.id),
    'stepUpActive', v.step_up_at is not null and v.step_up_at > now() - make_interval(mins => s.account_step_up_minutes),
    'expiresAt', v.expires_at);
end $$;

create or replace function public.customer_password_sign_in(
  p_email text, p_pre text, p_token_hash bytea, p_ua_label text, p_country text, p_prev_token_hash bytea
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '10s' as $$
declare
  c_invalid constant jsonb := jsonb_build_object('status', 'invalid');
  s public.shop_settings;
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_account uuid;
  v_expires timestamptz;
  v_idle timestamptz;
  v_ua text := nullif(left(btrim(coalesce(p_ua_label, '')), 80), '');
  v_country text := case when p_country ~ '^[A-Z]{2}$' then p_country end;
begin
  if char_length(v_email) not between 3 and 254 or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+$'
     or p_pre is null or p_pre !~ '^[A-Za-z0-9+/]{43}=$'
     or p_token_hash is null or octet_length(p_token_hash) <> 32
     or (p_prev_token_hash is not null and octet_length(p_prev_token_hash) <> 32) then
    return c_invalid;
  end if;
  select * into s from public.shop_settings;
  if s is null then
    return c_invalid;
  end if;
  perform public.customer_account_lock(v_email);
  select id into v_account from public.customer_accounts where email_norm = v_email and status = 'active';
  if not public.customer_password_attempt(v_account, p_pre) then
    return c_invalid;
  end if;
  update public.customer_accounts set last_login_at = now() where id = v_account;
  v_expires := now() + make_interval(days => s.account_session_max_days);
  v_idle := least(now() + make_interval(days => s.account_session_idle_days), v_expires);
  insert into public.customer_sessions (account_id, token_hash, method, ua_label, country, idle_expires_at, expires_at)
  values (v_account, p_token_hash, 'password', v_ua, v_country, v_idle, v_expires);
  if p_prev_token_hash is not null then
    update public.customer_sessions set revoked_at = now()
     where token_hash = p_prev_token_hash and revoked_at is null;
  end if;
  return jsonb_build_object('status', 'ok', 'sessionExpiresAt', v_expires);
end $$;

create or replace function public.customer_password_set(p_token_hash bytea, p_pre text, p_new_token_hash bytea) returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '10s' as $$
declare
  c_invalid constant jsonb := jsonb_build_object('status', 'invalid');
  c_grace constant interval := interval '10 seconds';
  g jsonb;
  v_account uuid;
  v_session uuid;
  v_existed boolean;
  v_reset boolean;
begin
  if p_pre is null or p_pre !~ '^[A-Za-z0-9+/]{43}=$'
     or p_new_token_hash is null or octet_length(p_new_token_hash) <> 32 then
    return c_invalid;
  end if;
  g := public.customer_session_guard(p_token_hash, true);
  if g ->> 'status' <> 'ok' then
    return jsonb_build_object('status', g ->> 'status');
  end if;
  v_account := (g ->> 'accountId')::uuid;
  v_session := (g ->> 'sessionId')::uuid;
  select via_reset into v_reset from public.customer_sessions where id = v_session;
  select exists (select 1 from public.customer_credentials where account_id = v_account and kind = 'password')
    into v_existed;
  insert into public.customer_credentials (account_id, kind, secret_hash)
  values (v_account, 'password', extensions.crypt(p_pre, extensions.gen_salt('bf', 12)))
  on conflict (account_id, kind) do update
    set secret_hash = excluded.secret_hash, failed_count = 0, locked_until = null, lock_streak = 0, last_failed_at = null;
  update public.customer_sessions set revoked_at = now()
   where account_id = v_account and id <> v_session and revoked_at is null;
  update public.customer_sessions
     set prev_token_hash = token_hash, prev_token_until = now() + c_grace, token_hash = p_new_token_hash,
         via_reset = false
   where id = v_session;
  if v_reset then
    perform public.customer_security_notice(v_account, 'password_reset', false);
  end if;
  perform public.customer_security_notice(v_account, case when v_existed then 'password_changed' else 'credential_added' end, true);
  return jsonb_build_object('status', 'ok', 'sessionExpiresAt', g -> 'expiresAt');
end $$;

create or replace function public.customer_credential_remove(p_token_hash bytea, p_kind text, p_new_token_hash bytea) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_invalid constant jsonb := jsonb_build_object('status', 'invalid');
  c_grace constant interval := interval '10 seconds';
  g jsonb;
  v_account uuid;
  v_session uuid;
  n int;
begin
  if p_kind is null or p_kind not in ('password', 'oauth_google')
     or p_new_token_hash is null or octet_length(p_new_token_hash) <> 32 then
    return c_invalid;
  end if;
  g := public.customer_session_guard(p_token_hash, true);
  if g ->> 'status' <> 'ok' then
    return jsonb_build_object('status', g ->> 'status');
  end if;
  v_account := (g ->> 'accountId')::uuid;
  v_session := (g ->> 'sessionId')::uuid;
  if not exists (select 1 from public.customer_credentials where account_id = v_account and kind = 'email_code') then
    return c_invalid;
  end if;
  delete from public.customer_credentials where account_id = v_account and kind = p_kind;
  get diagnostics n = row_count;
  if n = 0 then
    return c_invalid;
  end if;
  update public.customer_sessions set revoked_at = now()
   where account_id = v_account and id <> v_session and revoked_at is null;
  update public.customer_sessions
     set prev_token_hash = token_hash, prev_token_until = now() + c_grace, token_hash = p_new_token_hash,
         via_reset = false
   where id = v_session;
  perform public.customer_security_notice(v_account, 'credential_removed', true);
  return jsonb_build_object('status', 'ok', 'sessionExpiresAt', g -> 'expiresAt');
end $$;

create or replace function public.customer_step_up_verify_password(p_token_hash bytea, p_pre text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '10s' as $$
declare
  c_invalid constant jsonb := jsonb_build_object('status', 'invalid');
  g jsonb;
begin
  if p_pre is null or p_pre !~ '^[A-Za-z0-9+/]{43}=$' then
    return c_invalid;
  end if;
  g := public.customer_session_guard(p_token_hash, false);
  if g ->> 'status' <> 'ok' then
    return c_invalid;
  end if;
  if not public.customer_password_attempt((g ->> 'accountId')::uuid, p_pre) then
    return c_invalid;
  end if;
  update public.customer_sessions set step_up_at = now() where id = (g ->> 'sessionId')::uuid;
  return jsonb_build_object('status', 'ok');
end $$;

create or replace function public.customer_login_verify(
  p_email text, p_purpose text, p_code_hash bytea, p_token_hash bytea, p_ua_label text, p_country text,
  p_ip_hash bytea, p_prev_token_hash bytea
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_invalid constant jsonb := jsonb_build_object('status', 'invalid');
  c_capped constant jsonb := jsonb_build_object('status', 'invalid', 'capped', true);
  s public.shop_settings;
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_account uuid;
  v_new boolean := false;
  v_check text;
  v_expires timestamptz;
  v_idle timestamptz;
  v_ua text := nullif(left(btrim(coalesce(p_ua_label, '')), 80), '');
  v_country text := case when p_country ~ '^[A-Z]{2}$' then p_country end;
begin
  if char_length(v_email) not between 3 and 254 or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+$'
     or p_purpose is null or p_purpose not in ('login', 'reset')
     or p_code_hash is null or octet_length(p_code_hash) <> 32
     or p_token_hash is null or octet_length(p_token_hash) <> 32
     or p_ip_hash is null or octet_length(p_ip_hash) <> 32
     or (p_prev_token_hash is not null and octet_length(p_prev_token_hash) <> 32) then
    return c_invalid;
  end if;
  select * into s from public.shop_settings;
  if s is null then
    return c_invalid;
  end if;
  perform public.customer_account_lock(v_email);
  v_check := public.customer_code_check(v_email, p_purpose, p_code_hash, p_ip_hash);
  if v_check = 'capped' then
    return c_capped;
  elsif v_check <> 'ok' then
    return c_invalid;
  end if;
  insert into public.customer_accounts (email_norm) values (v_email)
  on conflict (email_norm) do nothing
  returning id into v_account;
  if v_account is null then
    select id into v_account from public.customer_accounts where email_norm = v_email;
  else
    v_new := true;
  end if;
  insert into public.customer_credentials (account_id, kind) values (v_account, 'email_code')
  on conflict (account_id, kind) do update set last_used_at = now();
  update public.customer_accounts set last_login_at = now() where id = v_account;
  v_expires := now() + make_interval(days => s.account_session_max_days);
  v_idle := least(now() + make_interval(days => s.account_session_idle_days), v_expires);
  insert into public.customer_sessions (account_id, token_hash, method, ua_label, country, idle_expires_at, expires_at, step_up_at, via_reset)
  values (v_account, p_token_hash, 'email_code', v_ua, v_country, v_idle, v_expires,
          case when p_purpose = 'reset' then now() end, p_purpose = 'reset');
  if p_prev_token_hash is not null then
    update public.customer_sessions set revoked_at = now()
     where token_hash = p_prev_token_hash and revoked_at is null;
  end if;
  return jsonb_build_object('status', 'ok', 'sessionExpiresAt', v_expires, 'newAccount', v_new);
end $$;

create or replace function public.customer_auth_purge(p_limit int) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_events_retention constant interval := interval '24 months';
  n int;
  total int := 0;
begin
  if p_limit is null or p_limit not between 1 and 5000 then
    raise exception 'customer_purge_invalid';
  end if;
  with doomed as (
    select id from public.customer_login_codes
     where coalesce(used_at, expires_at) < now() - interval '1 day'
     order by coalesce(used_at, expires_at) limit p_limit
  )
  delete from public.customer_login_codes c using doomed d where c.id = d.id;
  get diagnostics n = row_count;
  total := total + n;
  with doomed as (
    select id from public.customer_oauth_flows
     where expires_at < now() - interval '1 day'
     order by expires_at limit p_limit
  )
  delete from public.customer_oauth_flows f using doomed d where f.id = d.id;
  get diagnostics n = row_count;
  total := total + n;
  with doomed as (
    select id from public.customer_sessions
     where coalesce(revoked_at, least(expires_at, idle_expires_at)) < now() - interval '7 days'
     order by coalesce(revoked_at, least(expires_at, idle_expires_at)) limit p_limit
  )
  delete from public.customer_sessions x using doomed d where x.id = d.id;
  get diagnostics n = row_count;
  total := total + n;
  with doomed as (
    select id from public.customer_login_fail_log
     where created_at < now() - interval '1 day'
     order by created_at limit p_limit
  )
  delete from public.customer_login_fail_log f using doomed d where f.id = d.id;
  get diagnostics n = row_count;
  total := total + n;
  with doomed as (
    select id from public.customer_security_events
     where created_at < now() - c_events_retention
     order by created_at limit p_limit
  )
  delete from public.customer_security_events e using doomed d where e.id = d.id;
  get diagnostics n = row_count;
  total := total + n;
  return total;
end $$;
