create function public.customer_google_linked_notice(p_account uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a public.customer_accounts;
  v_id uuid := gen_random_uuid();
begin
  select * into a from public.customer_accounts where id = p_account;
  if not found then
    return;
  end if;
  insert into public.customer_security_events (id, account_id, kind) values (v_id, p_account, 'google_linked');
  perform public.shop_email_enqueue('account_security:' || v_id::text, jsonb_build_object(
    'template', 'account_security_notice',
    'to', a.email_norm,
    'locale', coalesce(a.locale, 'pt'),
    'event', 'credential_added'));
end $$;

create function public.customer_session_open(
  p_account uuid, p_token_hash bytea, p_method text, p_ua_label text, p_country text, p_prev_token_hash bytea
) returns timestamptz
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  s public.shop_settings;
  v_expires timestamptz;
  v_idle timestamptz;
  v_ua text := nullif(left(btrim(coalesce(p_ua_label, '')), 80), '');
  v_country text := case when p_country ~ '^[A-Z]{2}$' then p_country end;
begin
  select * into s from public.shop_settings;
  if s is null then
    raise exception 'shop settings missing';
  end if;
  update public.customer_accounts set last_login_at = now() where id = p_account;
  v_expires := now() + make_interval(days => s.account_session_max_days);
  v_idle := least(now() + make_interval(days => s.account_session_idle_days), v_expires);
  insert into public.customer_sessions (account_id, token_hash, method, ua_label, country, idle_expires_at, expires_at)
  values (p_account, p_token_hash, p_method, v_ua, v_country, v_idle, v_expires);
  if p_prev_token_hash is not null then
    update public.customer_sessions set revoked_at = now()
     where token_hash = p_prev_token_hash and revoked_at is null;
  end if;
  return v_expires;
end $$;

create function public.customer_oauth_start(p_state_hash bytea, p_intent text, p_token_hash bytea) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_invalid constant jsonb := jsonb_build_object('status', 'invalid');
  g jsonb;
  v_account uuid;
begin
  if p_state_hash is null or octet_length(p_state_hash) <> 32 or p_intent is null or p_intent not in ('signin', 'link') then
    return c_invalid;
  end if;
  if p_intent = 'link' then
    g := public.customer_session_guard(p_token_hash, true);
    if g ->> 'status' = 'step_up_required' then
      return jsonb_build_object('status', 'step_up_required');
    elsif g ->> 'status' <> 'ok' then
      return c_invalid;
    end if;
    v_account := (g ->> 'accountId')::uuid;
    if exists (select 1 from public.customer_credentials where account_id = v_account and kind = 'oauth_google') then
      return c_invalid;
    end if;
  end if;
  insert into public.customer_oauth_flows (state_hash, intent, account_id, expires_at)
  values (p_state_hash, p_intent, v_account, now() + interval '10 minutes');
  return jsonb_build_object('status', 'ok');
end $$;

create function public.customer_oauth_complete(
  p_state_hash bytea, p_sub text, p_email text, p_email_verified boolean, p_code_hash bytea, p_ip_hash bytea,
  p_token_hash bytea, p_ua_label text, p_country text, p_prev_token_hash bytea
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_invalid constant jsonb := jsonb_build_object('status', 'invalid');
  s public.shop_settings;
  f public.customer_oauth_flows;
  g jsonb;
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_sub text := btrim(coalesce(p_sub, ''));
  v_account uuid;
  v_linked uuid;
  v_new boolean := false;
  v_expires timestamptz;
  v_ttl int;
  v_code uuid := gen_random_uuid();
  v_code_expires timestamptz;
begin
  if p_state_hash is null or octet_length(p_state_hash) <> 32
     or p_email_verified is not true
     or char_length(v_sub) not between 1 and 255
     or char_length(v_email) not between 3 and 254 or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+$'
     or p_ip_hash is null or octet_length(p_ip_hash) <> 32
     or p_token_hash is null or octet_length(p_token_hash) <> 32
     or (p_prev_token_hash is not null and octet_length(p_prev_token_hash) <> 32) then
    update public.customer_oauth_flows set used_at = now()
     where state_hash = p_state_hash and used_at is null and google_sub is null;
    return c_invalid;
  end if;
  select * into s from public.shop_settings;
  if s is null then
    return c_invalid;
  end if;
  select * into f from public.customer_oauth_flows
   where state_hash = p_state_hash and used_at is null and google_sub is null and expires_at > now();
  if not found then
    return c_invalid;
  end if;

  if f.intent = 'link' then
    g := public.customer_session_guard(p_prev_token_hash, true);
    select * into f from public.customer_oauth_flows
     where id = f.id and used_at is null and google_sub is null and expires_at > now() for update;
    if not found then
      return c_invalid;
    end if;
    update public.customer_oauth_flows set used_at = now() where id = f.id;
    if g ->> 'status' <> 'ok' or (g ->> 'accountId')::uuid is distinct from f.account_id then
      return c_invalid;
    end if;
    if exists (select 1 from public.customer_credentials where kind = 'oauth_google' and identifier = v_sub)
       or exists (select 1 from public.customer_credentials where account_id = f.account_id and kind = 'oauth_google') then
      return c_invalid;
    end if;
    insert into public.customer_credentials (account_id, kind, identifier, last_used_at)
    values (f.account_id, 'oauth_google', v_sub, now());
    perform public.customer_google_linked_notice(f.account_id);
    return jsonb_build_object('status', 'linked');
  end if;

  perform public.customer_account_lock(v_email);
  select * into f from public.customer_oauth_flows
   where id = f.id and used_at is null and google_sub is null and expires_at > now() for update;
  if not found then
    return c_invalid;
  end if;
  update public.customer_oauth_flows set used_at = now() where id = f.id;

  select a.id into v_linked
    from public.customer_credentials c
    join public.customer_accounts a on a.id = c.account_id
   where c.kind = 'oauth_google' and c.identifier = v_sub and a.status = 'active';
  if v_linked is not null then
    update public.customer_credentials set last_used_at = now()
     where account_id = v_linked and kind = 'oauth_google';
    v_expires := public.customer_session_open(v_linked, p_token_hash, 'oauth_google', p_ua_label, p_country, p_prev_token_hash);
    return jsonb_build_object('status', 'signed_in', 'sessionExpiresAt', v_expires, 'newAccount', false);
  end if;
  if exists (select 1 from public.customer_credentials where kind = 'oauth_google' and identifier = v_sub) then
    return c_invalid;
  end if;

  select id into v_account from public.customer_accounts where email_norm = v_email and status = 'active';
  if v_account is null then
    insert into public.customer_accounts (email_norm) values (v_email)
    on conflict (email_norm) do nothing
    returning id into v_account;
    if v_account is null then
      return c_invalid;
    end if;
    v_new := true;
    insert into public.customer_credentials (account_id, kind, last_used_at) values (v_account, 'email_code', now());
    insert into public.customer_credentials (account_id, kind, identifier, last_used_at)
    values (v_account, 'oauth_google', v_sub, now());
    v_expires := public.customer_session_open(v_account, p_token_hash, 'oauth_google', p_ua_label, p_country, p_prev_token_hash);
    return jsonb_build_object('status', 'signed_in', 'sessionExpiresAt', v_expires, 'newAccount', v_new);
  end if;

  if exists (select 1 from public.customer_credentials where account_id = v_account and kind = 'oauth_google')
     or p_code_hash is null or octet_length(p_code_hash) <> 32 then
    return c_invalid;
  end if;
  v_ttl := s.account_code_ttl_minutes;
  if exists (select 1 from public.customer_login_codes where email_norm = v_email and purpose = 'link_google'
               and created_at > now() - interval '60 seconds')
     or (select count(*) from public.customer_login_codes where email_norm = v_email and purpose = 'link_google'
           and requester_ip_hash = p_ip_hash and created_at > now() - interval '24 hours') >= s.account_max_codes_per_ip_day
     or (select count(*) from public.customer_login_codes where email_norm = v_email and purpose = 'link_google'
           and created_at > now() - interval '24 hours') >= s.account_max_codes_per_email_day
     or public.customer_login_failure_count(v_email, p_ip_hash, interval '24 hours') >= s.account_max_failures_per_day then
    return c_invalid;
  end if;
  v_code_expires := now() + make_interval(mins => v_ttl);
  update public.customer_login_codes set used_at = now()
   where email_norm = v_email and purpose = 'link_google' and used_at is null;
  update public.customer_oauth_flows
     set google_sub = v_sub, google_email_norm = v_email, used_at = null, expires_at = v_code_expires
   where id = f.id;
  insert into public.customer_login_codes (id, email_norm, purpose, flow_id, code_hash, requester_ip_hash, expires_at)
  values (v_code, v_email, 'link_google', f.id, p_code_hash, p_ip_hash, v_code_expires);
  return jsonb_build_object('status', 'pending', 'ttlMinutes', v_ttl, 'codeId', v_code, 'expiresAt', v_code_expires,
    'locale', coalesce((select locale from public.customer_accounts where id = v_account), 'pt'));
end $$;

create function public.customer_google_link_verify(
  p_state_hash bytea, p_code_hash bytea, p_token_hash bytea, p_ua_label text, p_country text, p_ip_hash bytea,
  p_prev_token_hash bytea
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_invalid constant jsonb := jsonb_build_object('status', 'invalid');
  c_capped constant jsonb := jsonb_build_object('status', 'invalid', 'capped', true);
  f public.customer_oauth_flows;
  v_account uuid;
  v_check text;
  v_expires timestamptz;
begin
  if p_state_hash is null or octet_length(p_state_hash) <> 32
     or p_code_hash is null or octet_length(p_code_hash) <> 32
     or p_token_hash is null or octet_length(p_token_hash) <> 32
     or p_ip_hash is null or octet_length(p_ip_hash) <> 32
     or (p_prev_token_hash is not null and octet_length(p_prev_token_hash) <> 32) then
    return c_invalid;
  end if;
  select * into f from public.customer_oauth_flows
   where state_hash = p_state_hash and intent = 'signin' and google_sub is not null and used_at is null
     and expires_at > now();
  if not found then
    return c_invalid;
  end if;
  perform public.customer_account_lock(f.google_email_norm);
  select * into f from public.customer_oauth_flows
   where id = f.id and used_at is null and expires_at > now() for update;
  if not found then
    return c_invalid;
  end if;
  if not exists (select 1 from public.customer_login_codes
                  where email_norm = f.google_email_norm and purpose = 'link_google' and flow_id = f.id
                    and used_at is null and expires_at > now()) then
    return c_invalid;
  end if;
  v_check := public.customer_code_check(f.google_email_norm, 'link_google', p_code_hash, p_ip_hash);
  if v_check = 'capped' then
    return c_capped;
  elsif v_check <> 'ok' then
    return c_invalid;
  end if;
  update public.customer_oauth_flows set used_at = now() where id = f.id;
  select id into v_account from public.customer_accounts where email_norm = f.google_email_norm and status = 'active';
  if v_account is null
     or exists (select 1 from public.customer_credentials where kind = 'oauth_google' and identifier = f.google_sub)
     or exists (select 1 from public.customer_credentials where account_id = v_account and kind = 'oauth_google') then
    return c_invalid;
  end if;
  insert into public.customer_credentials (account_id, kind, identifier, last_used_at)
  values (v_account, 'oauth_google', f.google_sub, now());
  perform public.customer_google_linked_notice(v_account);
  v_expires := public.customer_session_open(v_account, p_token_hash, 'oauth_google', p_ua_label, p_country, p_prev_token_hash);
  return jsonb_build_object('status', 'ok', 'sessionExpiresAt', v_expires);
end $$;

revoke all on function public.customer_google_linked_notice(uuid) from public, anon, authenticated, service_role;
revoke all on function public.customer_session_open(uuid, bytea, text, text, text, bytea) from public, anon, authenticated, service_role;
revoke all on function public.customer_oauth_start(bytea, text, bytea) from public, anon, authenticated;
revoke all on function public.customer_oauth_complete(bytea, text, text, boolean, bytea, bytea, bytea, text, text, bytea) from public, anon, authenticated;
revoke all on function public.customer_google_link_verify(bytea, bytea, bytea, text, text, bytea, bytea) from public, anon, authenticated;
grant execute on function public.customer_oauth_start(bytea, text, bytea) to service_role;
grant execute on function public.customer_oauth_complete(bytea, text, text, boolean, bytea, bytea, bytea, text, text, bytea) to service_role;
grant execute on function public.customer_google_link_verify(bytea, bytea, bytea, text, text, bytea, bytea) to service_role;
