alter table public.customer_credentials
  add column lock_streak int not null default 0 check (lock_streak >= 0);

create function public.customer_account_lock(p_email text) returns void
language sql security definer set search_path = public, pg_temp as $$
  select pg_advisory_xact_lock(hashtextextended('customer_account:' || p_email, 0))
$$;

create function public.customer_session_guard(p_token_hash bytea, p_require_step_up boolean) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_invalid constant jsonb := jsonb_build_object('status', 'invalid');
  s public.shop_settings;
  v public.customer_sessions;
  a public.customer_accounts;
  v_email text;
begin
  if p_token_hash is null or octet_length(p_token_hash) <> 32 then
    return c_invalid;
  end if;
  select * into s from public.shop_settings;
  if s is null then
    return c_invalid;
  end if;
  select x.email_norm into v_email
    from public.customer_sessions t
    join public.customer_accounts x on x.id = t.account_id
   where t.token_hash = p_token_hash and t.revoked_at is null and t.idle_expires_at > now()
     and t.expires_at > now() and x.status = 'active';
  if v_email is null then
    return c_invalid;
  end if;
  perform public.customer_account_lock(v_email);
  select * into v from public.customer_sessions
   where token_hash = p_token_hash and revoked_at is null and idle_expires_at > now() and expires_at > now()
   for update;
  if not found then
    return c_invalid;
  end if;
  select * into a from public.customer_accounts where id = v.account_id;
  if not found or a.email_norm <> v_email or a.status <> 'active' then
    return c_invalid;
  end if;
  if p_require_step_up
     and (v.step_up_at is null or v.step_up_at <= now() - make_interval(mins => s.account_step_up_minutes)) then
    return jsonb_build_object('status', 'step_up_required');
  end if;
  return jsonb_build_object('status', 'ok', 'sessionId', v.id, 'accountId', a.id, 'email', a.email_norm,
                            'expiresAt', v.expires_at);
end $$;

create function public.customer_security_notice(p_account uuid, p_kind text, p_notify boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a public.customer_accounts;
  v_id uuid := gen_random_uuid();
begin
  select * into a from public.customer_accounts where id = p_account;
  if not found then
    return;
  end if;
  insert into public.customer_security_events (id, account_id, kind) values (v_id, p_account, p_kind);
  if p_notify then
    perform public.shop_email_enqueue('account_security:' || v_id::text, jsonb_build_object(
      'template', 'account_security_notice',
      'to', a.email_norm,
      'locale', coalesce(a.locale, 'pt'),
      'event', p_kind));
  end if;
end $$;

create function public.customer_password_attempt(p_account uuid, p_pre text) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  s public.shop_settings;
  c public.customer_credentials;
  v_cost int;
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
       set failed_count = 0, locked_until = null, lock_streak = 0, last_used_at = now(),
           secret_hash = case when coalesce(v_cost, 0) < 12
                              then extensions.crypt(p_pre, extensions.gen_salt('bf', 12)) else secret_hash end
     where id = c.id;
    return true;
  end if;
  if c.failed_count + 1 >= s.account_password_max_failures then
    v_streak := c.lock_streak + 1;
    v_minutes := least(s.account_password_lock_minutes::bigint * (1::bigint << least(v_streak - 1, 12)), 1440);
    update public.customer_credentials
       set failed_count = 0, lock_streak = v_streak, locked_until = now() + make_interval(mins => v_minutes::int)
     where id = c.id;
    v_notify := not exists (
      select 1 from public.customer_security_events
       where account_id = p_account and kind = 'locked' and created_at > now() - interval '1 day');
    perform public.customer_security_notice(p_account, 'locked', v_notify);
  else
    update public.customer_credentials set failed_count = failed_count + 1 where id = c.id;
  end if;
  return false;
end $$;

create function public.customer_password_sign_in(
  p_email text, p_pre text, p_token_hash bytea, p_ua_label text, p_country text, p_prev_token_hash bytea
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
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

create function public.customer_password_set(p_token_hash bytea, p_pre text, p_new_token_hash bytea) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_invalid constant jsonb := jsonb_build_object('status', 'invalid');
  g jsonb;
  v_account uuid;
  v_session uuid;
  v_existed boolean;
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
  select exists (select 1 from public.customer_credentials where account_id = v_account and kind = 'password')
    into v_existed;
  insert into public.customer_credentials (account_id, kind, secret_hash)
  values (v_account, 'password', extensions.crypt(p_pre, extensions.gen_salt('bf', 12)))
  on conflict (account_id, kind) do update
    set secret_hash = excluded.secret_hash, failed_count = 0, locked_until = null, lock_streak = 0;
  update public.customer_sessions set revoked_at = now()
   where account_id = v_account and id <> v_session and revoked_at is null;
  update public.customer_sessions set token_hash = p_new_token_hash where id = v_session;
  perform public.customer_security_notice(v_account, case when v_existed then 'password_changed' else 'credential_added' end, true);
  return jsonb_build_object('status', 'ok', 'sessionExpiresAt', g -> 'expiresAt');
end $$;

create function public.customer_credential_remove(p_token_hash bytea, p_kind text, p_new_token_hash bytea) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_invalid constant jsonb := jsonb_build_object('status', 'invalid');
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
  update public.customer_sessions set token_hash = p_new_token_hash where id = v_session;
  perform public.customer_security_notice(v_account, 'credential_removed', true);
  return jsonb_build_object('status', 'ok', 'sessionExpiresAt', g -> 'expiresAt');
end $$;

create function public.customer_step_up_verify_password(p_token_hash bytea, p_pre text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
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

revoke all on function public.customer_account_lock(text) from public, anon, authenticated, service_role;
revoke all on function public.customer_session_guard(bytea, boolean) from public, anon, authenticated, service_role;
revoke all on function public.customer_security_notice(uuid, text, boolean) from public, anon, authenticated, service_role;
revoke all on function public.customer_password_attempt(uuid, text) from public, anon, authenticated, service_role;
revoke all on function public.customer_password_sign_in(text, text, bytea, text, text, bytea) from public, anon, authenticated;
revoke all on function public.customer_password_set(bytea, text, bytea) from public, anon, authenticated;
revoke all on function public.customer_credential_remove(bytea, text, bytea) from public, anon, authenticated;
revoke all on function public.customer_step_up_verify_password(bytea, text) from public, anon, authenticated;
grant execute on function public.customer_password_sign_in(text, text, bytea, text, text, bytea) to service_role;
grant execute on function public.customer_password_set(bytea, text, bytea) to service_role;
grant execute on function public.customer_credential_remove(bytea, text, bytea) to service_role;
grant execute on function public.customer_step_up_verify_password(bytea, text) to service_role;
