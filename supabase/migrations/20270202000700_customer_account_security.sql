create function public.customer_session_email(p_token_hash bytea) returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select x.email_norm
    from public.customer_sessions t
    join public.customer_accounts x on x.id = t.account_id
   where t.token_hash = p_token_hash and t.revoked_at is null and t.idle_expires_at > now()
     and t.expires_at > now() and x.status = 'active'
$$;

create function public.customer_session_keep_one(p_account uuid, p_session uuid, p_new_token_hash bytea) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_grace constant interval := interval '10 seconds';
begin
  update public.customer_sessions set revoked_at = now()
   where account_id = p_account and id <> p_session and revoked_at is null;
  update public.customer_sessions
     set prev_token_hash = token_hash, prev_token_until = now() + c_grace, token_hash = p_new_token_hash,
         via_reset = false
   where id = p_session;
end $$;

create function public.customer_sessions_revoke_others(p_token_hash bytea, p_new_token_hash bytea) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_invalid constant jsonb := jsonb_build_object('status', 'invalid');
  g jsonb;
begin
  if p_new_token_hash is null or octet_length(p_new_token_hash) <> 32 then
    return c_invalid;
  end if;
  g := public.customer_session_guard(p_token_hash, true);
  if g ->> 'status' <> 'ok' then
    return jsonb_build_object('status', g ->> 'status');
  end if;
  perform public.customer_session_keep_one((g ->> 'accountId')::uuid, (g ->> 'sessionId')::uuid, p_new_token_hash);
  perform public.customer_security_notice((g ->> 'accountId')::uuid, 'sessions_revoked', true);
  return jsonb_build_object('status', 'ok', 'sessionExpiresAt', g -> 'expiresAt');
end $$;

create function public.customer_session_revoke_by_id(p_token_hash bytea, p_public_id uuid) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  g jsonb;
  n int;
begin
  if p_public_id is null then
    return false;
  end if;
  g := public.customer_session_guard(p_token_hash, false);
  if g ->> 'status' <> 'ok' then
    return false;
  end if;
  update public.customer_sessions set revoked_at = now()
   where public_id = p_public_id and account_id = (g ->> 'accountId')::uuid
     and id <> (g ->> 'sessionId')::uuid and revoked_at is null;
  get diagnostics n = row_count;
  return n > 0;
end $$;

create function public.customer_security_events_list(p_token_hash bytea, p_limit int) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_account uuid;
begin
  if p_token_hash is null or octet_length(p_token_hash) <> 32 then
    return '[]'::jsonb;
  end if;
  select t.account_id into v_account
    from public.customer_sessions t
    join public.customer_accounts x on x.id = t.account_id
   where t.token_hash = p_token_hash and t.revoked_at is null and t.idle_expires_at > now()
     and t.expires_at > now() and x.status = 'active';
  if v_account is null then
    return '[]'::jsonb;
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object('kind', e.kind, 'createdAt', e.created_at) order by e.created_at desc, e.id desc), '[]'::jsonb)
      from (select * from public.customer_security_events where account_id = v_account
             order by created_at desc, id desc limit greatest(1, least(coalesce(p_limit, 20), 50))) e);
end $$;

create function public.customer_email_change_request(p_token_hash bytea, p_new_email text, p_code_hash bytea, p_locale text, p_ip_hash bytea) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  s public.shop_settings;
  g jsonb;
  v_ttl int;
  v_new text := lower(btrim(coalesce(p_new_email, '')));
  v_old text;
  v_locale text := btrim(coalesce(p_locale, ''));
  v_id uuid := gen_random_uuid();
  v_expires timestamptz;
begin
  select * into s from public.shop_settings;
  v_ttl := coalesce(s.account_code_ttl_minutes, 10);
  if s is null
     or char_length(v_new) not between 3 and 254 or v_new !~ '^[^@[:space:]]+@[^@[:space:]]+$'
     or p_code_hash is null or octet_length(p_code_hash) <> 32
     or p_ip_hash is null or octet_length(p_ip_hash) <> 32 then
    return jsonb_build_object('status', 'skipped', 'ttlMinutes', v_ttl);
  end if;
  v_old := public.customer_session_email(p_token_hash);
  if v_old is null or v_old = v_new then
    return jsonb_build_object('status', 'skipped', 'ttlMinutes', v_ttl);
  end if;
  if v_old collate "C" < v_new collate "C" then
    perform public.customer_account_lock(v_old);
    perform public.customer_account_lock(v_new);
  else
    perform public.customer_account_lock(v_new);
    perform public.customer_account_lock(v_old);
  end if;
  g := public.customer_session_guard(p_token_hash, true);
  if g ->> 'status' = 'step_up_required' then
    return jsonb_build_object('status', 'step_up_required', 'ttlMinutes', v_ttl);
  elsif g ->> 'status' <> 'ok' or g ->> 'email' <> v_old then
    return jsonb_build_object('status', 'skipped', 'ttlMinutes', v_ttl);
  end if;
  if exists (select 1 from public.customer_login_codes where email_norm = v_old and purpose = 'change_email'
                and created_at > now() - interval '60 seconds')
     or (select count(*) from public.customer_login_codes where email_norm = v_old and purpose = 'change_email'
                and created_at > now() - interval '24 hours') >= 3
     or (select count(*) from public.customer_login_codes where email_norm = v_old and purpose = 'change_email'
                and requester_ip_hash = p_ip_hash and created_at > now() - interval '24 hours') >= s.account_max_codes_per_ip_day
     or public.customer_login_failure_count(v_old, p_ip_hash, interval '24 hours') >= s.account_max_failures_per_day then
    return jsonb_build_object('status', 'skipped', 'ttlMinutes', v_ttl);
  end if;
  v_locale := case when v_locale ~ '^[a-z]{2}(-[A-Z]{2})?$' then v_locale else 'pt' end;
  v_expires := now() + make_interval(mins => v_ttl);
  update public.customer_login_codes set used_at = now()
   where email_norm = v_old and purpose = 'change_email' and used_at is null;
  if exists (select 1 from public.customer_accounts where email_norm = v_new) then
    insert into public.customer_login_codes (id, email_norm, purpose, new_email_norm, code_hash, requester_ip_hash, expires_at, used_at)
    values (v_id, v_old, 'change_email', v_new, p_code_hash, p_ip_hash, v_expires, now());
    perform public.shop_email_enqueue(
      'email_change_blocked:' || md5(v_new) || ':' || to_char(now(), 'YYYYMMDD'),
      jsonb_build_object('template', 'account_security_notice', 'to', v_new, 'locale', v_locale,
                         'event', 'email_change_blocked'));
    return jsonb_build_object('status', 'skipped', 'ttlMinutes', v_ttl);
  end if;
  insert into public.customer_login_codes (id, email_norm, purpose, new_email_norm, code_hash, requester_ip_hash, expires_at)
  values (v_id, v_old, 'change_email', v_new, p_code_hash, p_ip_hash, v_expires);
  return jsonb_build_object('status', 'stored', 'ttlMinutes', v_ttl, 'codeId', v_id, 'expiresAt', v_expires, 'locale', v_locale);
end $$;

create function public.customer_email_change_confirm(p_token_hash bytea, p_new_email text, p_code_hash bytea, p_ip_hash bytea, p_new_token_hash bytea) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_invalid constant jsonb := jsonb_build_object('status', 'invalid');
  c_capped constant jsonb := jsonb_build_object('status', 'invalid', 'capped', true);
  g jsonb;
  v_new text := lower(btrim(coalesce(p_new_email, '')));
  v_old text;
  v_account uuid;
  v_check text;
begin
  if char_length(v_new) not between 3 and 254 or v_new !~ '^[^@[:space:]]+@[^@[:space:]]+$'
     or p_code_hash is null or octet_length(p_code_hash) <> 32
     or p_ip_hash is null or octet_length(p_ip_hash) <> 32
     or p_new_token_hash is null or octet_length(p_new_token_hash) <> 32 then
    return c_invalid;
  end if;
  v_old := public.customer_session_email(p_token_hash);
  if v_old is null or v_old = v_new then
    return c_invalid;
  end if;
  if v_old collate "C" < v_new collate "C" then
    perform public.customer_account_lock(v_old);
    perform public.customer_account_lock(v_new);
  else
    perform public.customer_account_lock(v_new);
    perform public.customer_account_lock(v_old);
  end if;
  g := public.customer_session_guard(p_token_hash, true);
  if g ->> 'status' = 'step_up_required' then
    return jsonb_build_object('status', 'step_up_required');
  elsif g ->> 'status' <> 'ok' or g ->> 'email' <> v_old then
    return c_invalid;
  end if;
  v_account := (g ->> 'accountId')::uuid;
  if not exists (select 1 from public.customer_login_codes
                  where email_norm = v_old and purpose = 'change_email' and new_email_norm = v_new
                    and used_at is null and expires_at > now()) then
    return c_invalid;
  end if;
  v_check := public.customer_code_check(v_old, 'change_email', p_code_hash, p_ip_hash);
  if v_check = 'capped' then
    return c_capped;
  elsif v_check <> 'ok' then
    return c_invalid;
  end if;
  if exists (select 1 from public.customer_accounts where email_norm = v_new) then
    return c_invalid;
  end if;
  begin
    perform public.customer_security_notice(v_account, 'email_changed', true);
    update public.customer_accounts set email_norm = v_new, version = version + 1 where id = v_account;
  exception when unique_violation then
    return c_invalid;
  end;
  update public.customer_login_codes set used_at = now() where email_norm = v_old and used_at is null;
  perform public.customer_session_keep_one(v_account, (g ->> 'sessionId')::uuid, p_new_token_hash);
  return jsonb_build_object('status', 'ok', 'sessionExpiresAt', g -> 'expiresAt');
end $$;

revoke all on function public.customer_session_email(bytea) from public, anon, authenticated, service_role;
revoke all on function public.customer_session_keep_one(uuid, uuid, bytea) from public, anon, authenticated, service_role;
revoke all on function public.customer_sessions_revoke_others(bytea, bytea) from public, anon, authenticated;
revoke all on function public.customer_session_revoke_by_id(bytea, uuid) from public, anon, authenticated;
revoke all on function public.customer_security_events_list(bytea, int) from public, anon, authenticated;
revoke all on function public.customer_email_change_request(bytea, text, bytea, text, bytea) from public, anon, authenticated;
revoke all on function public.customer_email_change_confirm(bytea, text, bytea, bytea, bytea) from public, anon, authenticated;
grant execute on function public.customer_sessions_revoke_others(bytea, bytea) to service_role;
grant execute on function public.customer_session_revoke_by_id(bytea, uuid) to service_role;
grant execute on function public.customer_security_events_list(bytea, int) to service_role;
grant execute on function public.customer_email_change_request(bytea, text, bytea, text, bytea) to service_role;
grant execute on function public.customer_email_change_confirm(bytea, text, bytea, bytea, bytea) to service_role;
