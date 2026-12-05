create function public.customer_code_issue(p_email text, p_purpose text, p_code_hash bytea, p_locale text, p_ip_hash bytea) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  s public.shop_settings;
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_locale text := btrim(coalesce(p_locale, ''));
  v_ttl int;
  v_id uuid := gen_random_uuid();
  v_expires timestamptz;
begin
  select * into s from public.shop_settings;
  v_ttl := coalesce(s.account_code_ttl_minutes, 10);
  if s is null
     or char_length(v_email) not between 3 and 254 or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+$'
     or p_purpose is null or p_purpose not in ('login', 'reset', 'step_up')
     or p_code_hash is null or octet_length(p_code_hash) <> 32
     or p_ip_hash is null or octet_length(p_ip_hash) <> 32 then
    return jsonb_build_object('status', 'skipped', 'ttlMinutes', v_ttl);
  end if;
  perform pg_advisory_xact_lock(hashtextextended('customer_login:' || v_email || ':' || p_purpose, 0));
  if exists (select 1 from public.customer_login_codes where email_norm = v_email and purpose = p_purpose
                and created_at > now() - interval '60 seconds')
     or (select count(*) from public.customer_login_codes where email_norm = v_email and purpose = p_purpose
                and requester_ip_hash = p_ip_hash and created_at > now() - interval '24 hours') >= s.account_max_codes_per_ip_day
     or (select count(*) from public.customer_login_codes where email_norm = v_email and purpose = p_purpose
                and created_at > now() - interval '24 hours') >= s.account_max_codes_per_email_day
     or public.customer_login_failure_count(v_email, p_ip_hash, interval '24 hours') >= s.account_max_failures_per_day then
    return jsonb_build_object('status', 'skipped', 'ttlMinutes', v_ttl);
  end if;
  v_locale := case when v_locale ~ '^[a-z]{2}(-[A-Z]{2})?$' then v_locale else 'pt' end;
  v_expires := now() + make_interval(mins => v_ttl);
  update public.customer_login_codes set used_at = now()
   where email_norm = v_email and purpose = p_purpose and used_at is null;
  insert into public.customer_login_codes (id, email_norm, purpose, code_hash, requester_ip_hash, expires_at)
  values (v_id, v_email, p_purpose, p_code_hash, p_ip_hash, v_expires);
  return jsonb_build_object('status', 'stored', 'ttlMinutes', v_ttl, 'codeId', v_id, 'expiresAt', v_expires, 'locale', v_locale);
end $$;

create or replace function public.customer_login_request(p_email text, p_purpose text, p_code_hash bytea, p_locale text, p_ip_hash bytea) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_purpose is distinct from 'login' and p_purpose is distinct from 'reset' then
    return jsonb_build_object('status', 'skipped',
      'ttlMinutes', coalesce((select account_code_ttl_minutes from public.shop_settings), 10));
  end if;
  return public.customer_code_issue(p_email, p_purpose, p_code_hash, p_locale, p_ip_hash);
end $$;

create function public.customer_step_up_request(p_token_hash bytea, p_code_hash bytea, p_locale text, p_ip_hash bytea) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_email text;
begin
  if p_token_hash is not null and octet_length(p_token_hash) = 32 then
    select x.email_norm into v_email
      from public.customer_sessions t
      join public.customer_accounts x on x.id = t.account_id
     where t.token_hash = p_token_hash and t.revoked_at is null and t.idle_expires_at > now()
       and t.expires_at > now() and x.status = 'active';
  end if;
  if v_email is null then
    return jsonb_build_object('status', 'skipped',
      'ttlMinutes', coalesce((select account_code_ttl_minutes from public.shop_settings), 10));
  end if;
  return public.customer_code_issue(v_email, 'step_up', p_code_hash, p_locale, p_ip_hash);
end $$;

create function public.customer_code_check(p_email text, p_purpose text, p_code_hash bytea, p_ip_hash bytea) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  s public.shop_settings;
  t public.customer_login_codes;
  v_guarded boolean;
begin
  select * into s from public.shop_settings;
  if s is null then
    return 'invalid';
  end if;
  select * into t from public.customer_login_codes
   where email_norm = p_email and purpose = p_purpose and used_at is null and expires_at > now()
   order by created_at desc, id desc
   limit 1
   for update;
  if not found or t.attempts >= s.account_code_max_attempts then
    return 'invalid';
  end if;
  if public.customer_login_failure_count(p_email, p_ip_hash, interval '24 hours') >= s.account_max_failures_per_day then
    return 'capped';
  end if;
  v_guarded := public.customer_login_failure_count(p_email, null, interval '24 hours') >= s.account_max_failures_per_email_day
            or public.customer_login_failure_count(null, null, interval '1 hour') >= s.account_max_failures_global_hour;
  if v_guarded and t.attempts > 0 then
    return 'capped';
  end if;
  if t.code_hash <> p_code_hash then
    update public.customer_login_codes
       set attempts = attempts + 1,
           used_at = case when v_guarded or attempts + 1 >= s.account_code_max_attempts then now() else null end
     where id = t.id;
    insert into public.customer_login_fail_log (email_norm, ip_hash) values (p_email, p_ip_hash);
    return case when v_guarded then 'capped' else 'invalid' end;
  end if;
  update public.customer_login_codes set used_at = now() where id = t.id;
  return 'ok';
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
  insert into public.customer_sessions (account_id, token_hash, method, ua_label, country, idle_expires_at, expires_at, step_up_at)
  values (v_account, p_token_hash, 'email_code', v_ua, v_country, v_idle, v_expires,
          case when p_purpose = 'reset' then now() end);
  if p_prev_token_hash is not null then
    update public.customer_sessions set revoked_at = now()
     where token_hash = p_prev_token_hash and revoked_at is null;
  end if;
  return jsonb_build_object('status', 'ok', 'sessionExpiresAt', v_expires, 'newAccount', v_new);
end $$;

create function public.customer_step_up_verify_code(p_token_hash bytea, p_code_hash bytea, p_ip_hash bytea) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_invalid constant jsonb := jsonb_build_object('status', 'invalid');
  c_capped constant jsonb := jsonb_build_object('status', 'invalid', 'capped', true);
  g jsonb;
  v_check text;
begin
  if p_code_hash is null or octet_length(p_code_hash) <> 32
     or p_ip_hash is null or octet_length(p_ip_hash) <> 32 then
    return c_invalid;
  end if;
  g := public.customer_session_guard(p_token_hash, false);
  if g ->> 'status' <> 'ok' then
    return c_invalid;
  end if;
  v_check := public.customer_code_check(g ->> 'email', 'step_up', p_code_hash, p_ip_hash);
  if v_check = 'capped' then
    return c_capped;
  elsif v_check <> 'ok' then
    return c_invalid;
  end if;
  update public.customer_sessions set step_up_at = now() where id = (g ->> 'sessionId')::uuid;
  return jsonb_build_object('status', 'ok');
end $$;

revoke all on function public.customer_code_issue(text, text, bytea, text, bytea) from public, anon, authenticated, service_role;
revoke all on function public.customer_code_check(text, text, bytea, bytea) from public, anon, authenticated, service_role;
revoke all on function public.customer_login_request(text, text, bytea, text, bytea) from public, anon, authenticated;
revoke all on function public.customer_login_verify(text, text, bytea, bytea, text, text, bytea, bytea) from public, anon, authenticated;
revoke all on function public.customer_step_up_request(bytea, bytea, text, bytea) from public, anon, authenticated;
revoke all on function public.customer_step_up_verify_code(bytea, bytea, bytea) from public, anon, authenticated;
grant execute on function public.customer_login_request(text, text, bytea, text, bytea) to service_role;
grant execute on function public.customer_login_verify(text, text, bytea, bytea, text, text, bytea, bytea) to service_role;
grant execute on function public.customer_step_up_request(bytea, bytea, text, bytea) to service_role;
grant execute on function public.customer_step_up_verify_code(bytea, bytea, bytea) to service_role;
