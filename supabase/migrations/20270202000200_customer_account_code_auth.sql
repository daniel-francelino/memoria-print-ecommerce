create function public.customer_login_failure_count(p_email text, p_ip_hash bytea, p_window interval) returns bigint
language sql stable security definer set search_path = public, pg_temp as $$
  select count(*)::bigint from public.customer_login_fail_log
   where created_at > now() - p_window
     and (p_email is null or email_norm = p_email)
     and (p_ip_hash is null or ip_hash = p_ip_hash)
$$;

create function public.customer_login_request(p_email text, p_purpose text, p_code_hash bytea, p_locale text, p_ip_hash bytea) returns jsonb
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
     or p_purpose is distinct from 'login'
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

create function public.customer_login_verify(
  p_email text, p_purpose text, p_code_hash bytea, p_token_hash bytea, p_ua_label text, p_country text,
  p_ip_hash bytea, p_prev_token_hash bytea
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_invalid constant jsonb := jsonb_build_object('status', 'invalid');
  c_capped constant jsonb := jsonb_build_object('status', 'invalid', 'capped', true);
  s public.shop_settings;
  t public.customer_login_codes;
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_account uuid;
  v_new boolean := false;
  v_expires timestamptz;
  v_idle timestamptz;
  v_guarded boolean;
  v_ua text := nullif(left(btrim(coalesce(p_ua_label, '')), 80), '');
  v_country text := case when p_country ~ '^[A-Z]{2}$' then p_country end;
begin
  if char_length(v_email) not between 3 and 254 or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+$'
     or p_purpose is distinct from 'login'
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
  select * into t from public.customer_login_codes
   where email_norm = v_email and purpose = p_purpose and used_at is null and expires_at > now()
   order by created_at desc, id desc
   limit 1
   for update;
  if not found or t.attempts >= s.account_code_max_attempts then
    return c_invalid;
  end if;
  if public.customer_login_failure_count(v_email, p_ip_hash, interval '24 hours') >= s.account_max_failures_per_day then
    return c_capped;
  end if;
  v_guarded := public.customer_login_failure_count(v_email, null, interval '24 hours') >= s.account_max_failures_per_email_day
            or public.customer_login_failure_count(null, null, interval '1 hour') >= s.account_max_failures_global_hour;
  if v_guarded and t.attempts > 0 then
    return c_capped;
  end if;
  if t.code_hash <> p_code_hash then
    update public.customer_login_codes
       set attempts = attempts + 1,
           used_at = case when v_guarded or attempts + 1 >= s.account_code_max_attempts then now() else null end
     where id = t.id;
    insert into public.customer_login_fail_log (email_norm, ip_hash) values (v_email, p_ip_hash);
    if v_guarded then
      return c_capped;
    end if;
    return c_invalid;
  end if;
  update public.customer_login_codes set used_at = now() where id = t.id;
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
  insert into public.customer_sessions (account_id, token_hash, method, ua_label, country, idle_expires_at, expires_at)
  values (v_account, p_token_hash, 'email_code', v_ua, v_country, v_idle, v_expires);
  if p_prev_token_hash is not null then
    update public.customer_sessions set revoked_at = now()
     where token_hash = p_prev_token_hash and revoked_at is null;
  end if;
  return jsonb_build_object('status', 'ok', 'sessionExpiresAt', v_expires, 'newAccount', v_new);
end $$;

create function public.customer_session_get(p_token_hash bytea) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_none constant jsonb := jsonb_build_object('status', 'none');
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

create function public.customer_sessions_list(p_token_hash bytea) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v public.customer_sessions;
begin
  if p_token_hash is null or octet_length(p_token_hash) <> 32 then
    return '[]'::jsonb;
  end if;
  select * into v from public.customer_sessions
   where token_hash = p_token_hash and revoked_at is null and idle_expires_at > now() and expires_at > now();
  if not found then
    return '[]'::jsonb;
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
             'id', x.public_id,
             'label', x.ua_label,
             'country', x.country,
             'createdAt', x.created_at,
             'lastSeenAt', x.last_seen_at,
             'current', x.id = v.id) order by x.created_at desc), '[]'::jsonb)
      from public.customer_sessions x
     where x.account_id = v.account_id and x.revoked_at is null and x.idle_expires_at > now() and x.expires_at > now());
end $$;

create function public.customer_session_revoke(p_token_hash bytea) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  n int;
begin
  if p_token_hash is null or octet_length(p_token_hash) <> 32 then
    return false;
  end if;
  update public.customer_sessions set revoked_at = now()
   where token_hash = p_token_hash and revoked_at is null;
  get diagnostics n = row_count;
  return n > 0;
end $$;

create function public.customer_login_code_live(p_id uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.customer_login_codes where id = p_id and used_at is null and expires_at > now())
$$;

create function public.customer_auth_purge(p_limit int) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare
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
  return total;
end $$;

revoke all on function public.customer_login_failure_count(text, bytea, interval) from public, anon, authenticated, service_role;
revoke all on function public.customer_login_request(text, text, bytea, text, bytea) from public, anon, authenticated;
revoke all on function public.customer_login_verify(text, text, bytea, bytea, text, text, bytea, bytea) from public, anon, authenticated;
revoke all on function public.customer_session_get(bytea) from public, anon, authenticated;
revoke all on function public.customer_sessions_list(bytea) from public, anon, authenticated;
revoke all on function public.customer_session_revoke(bytea) from public, anon, authenticated;
revoke all on function public.customer_login_code_live(uuid) from public, anon, authenticated;
revoke all on function public.customer_auth_purge(int) from public, anon, authenticated;
grant execute on function public.customer_login_request(text, text, bytea, text, bytea) to service_role;
grant execute on function public.customer_login_verify(text, text, bytea, bytea, text, text, bytea, bytea) to service_role;
grant execute on function public.customer_session_get(bytea) to service_role;
grant execute on function public.customer_sessions_list(bytea) to service_role;
grant execute on function public.customer_session_revoke(bytea) to service_role;
grant execute on function public.customer_login_code_live(uuid) to service_role;
grant execute on function public.customer_auth_purge(int) to service_role;
