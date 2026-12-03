-- Customer account slice 3 fix pass (L72). Replaces functions from 000500/000600/000700/000800; earlier migrations are untouched.
--   * customer_oauth_complete (000600): the linked-sub sign-in now takes the ACCOUNT e-mail lock (and the Google e-mail lock, both in
--     collate "C" order like change-email), re-reads the link under the locks, and treats a missing credential row as invalid. This
--     serialises it with erase, change-email, credential removal and revoke-others, and removes the erase/sign-in deadlock.
--     A concurrent insert of the same Google sub (unique_violation) answers invalid instead of raising. Pending answer is unchanged.
--   * customer_google_link_verify (000600): same unique_violation handling.
--   * customer_account_erase (000800): new signature (token, p_email, hmac). p_email must equal the session e-mail or the answer is invalid.
--     Queued/failed/dead email.send jobs of account_code, account_security_notice and tracking_code addressed to that e-mail are
--     scrubbed (payload emptied, the redaction the jobs guard allows) BEFORE the account_erased notice is queued. The notice carries
--     expiresAt (24 h; the handler drops and scrubs it after that) and a random dedupe id (no tombstone id). A job already running keeps
--     its in-memory payload until it ends (the handler scrubs after sending): residual, bounded by the lease. order_confirmation and
--     shipping/delivery notices are kept: those orders are kept. Newsletter rows are deleted when the table has an email_norm column;
--     if the table exists without it the erase raises (no silent PII left).
--   * customer_email_change_request (000700): new signature with p_code (the plain 6-digit code, only to build the mail). Both the free
--     path (account_code mail) and the taken path (email_change_blocked notice) enqueue inside SQL, one jobs insert each, so the number
--     of round trips is the same. The notice dedupe key is random; the once-per-day limit is a check on earlier change_email rows for
--     that target (no md5 of the address); when it applies the taken path still makes the same insert with an empty payload (the handler
--     ignores it) so both paths cost the same. The free path always sends the code mail. The notice carries expiresAt (24 h).
--   * customer_session_account / customer_security_events_list / customer_sessions_list: also accept the grace-period previous token
--     (10 s after a rotation), like customer_session_get does for its rotated answer. Mutations still use customer_session_guard (strict).
--   * customer_account_preferences_set: locale allowlist pt, en, es (owner has not confirmed the list).

create or replace function public.customer_session_account(p_token_hash bytea) returns uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select a.id
    from public.customer_sessions v
    join public.customer_accounts a on a.id = v.account_id
   where p_token_hash is not null and octet_length(p_token_hash) = 32
     and (v.token_hash = p_token_hash or (v.prev_token_hash = p_token_hash and v.prev_token_until > now()))
     and v.revoked_at is null
     and v.idle_expires_at > now() and v.expires_at > now() and a.status = 'active'
$$;

create or replace function public.customer_account_preferences_set(p_token_hash bytea, p_locale text, p_version int) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_account uuid := public.customer_session_account(p_token_hash);
  a public.customer_accounts;
begin
  if v_account is null then
    return jsonb_build_object('status', 'none');
  end if;
  if p_locale is null or p_locale not in ('pt', 'en', 'es') or p_version is null or p_version < 1 then
    return jsonb_build_object('status', 'invalid');
  end if;
  select * into a from public.customer_accounts where id = v_account for update;
  if not found then
    return jsonb_build_object('status', 'none');
  end if;
  if a.version <> p_version then
    return jsonb_build_object('status', 'conflict', 'version', a.version);
  end if;
  update public.customer_accounts set locale = p_locale, version = version + 1 where id = a.id;
  return jsonb_build_object('status', 'ok', 'version', a.version + 1);
end $$;

create or replace function public.customer_security_events_list(p_token_hash bytea, p_limit int) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_account uuid := public.customer_session_account(p_token_hash);
begin
  if v_account is null then
    return '[]'::jsonb;
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object('kind', e.kind, 'createdAt', e.created_at) order by e.created_at desc, e.id desc), '[]'::jsonb)
      from (select * from public.customer_security_events where account_id = v_account
             order by created_at desc, id desc limit greatest(1, least(coalesce(p_limit, 20), 50))) e);
end $$;

create or replace function public.customer_sessions_list(p_token_hash bytea) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v public.customer_sessions;
begin
  if p_token_hash is null or octet_length(p_token_hash) <> 32 then
    return '[]'::jsonb;
  end if;
  select * into v from public.customer_sessions
   where (token_hash = p_token_hash or (prev_token_hash = p_token_hash and prev_token_until > now()))
     and revoked_at is null and idle_expires_at > now() and expires_at > now();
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

create or replace function public.customer_oauth_complete(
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
  v_linked_email text;
  v_again uuid;
  v_again_email text;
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
    begin
      insert into public.customer_credentials (account_id, kind, identifier, last_used_at)
      values (f.account_id, 'oauth_google', v_sub, now());
    exception when unique_violation then
      return c_invalid;
    end;
    perform public.customer_google_linked_notice(f.account_id);
    return jsonb_build_object('status', 'linked');
  end if;

  select a.id, a.email_norm into v_linked, v_linked_email
    from public.customer_credentials c
    join public.customer_accounts a on a.id = c.account_id
   where c.kind = 'oauth_google' and c.identifier = v_sub and a.status = 'active';
  if v_linked_email is not null and v_linked_email <> v_email then
    if v_linked_email collate "C" < v_email collate "C" then
      perform public.customer_account_lock(v_linked_email);
      perform public.customer_account_lock(v_email);
    else
      perform public.customer_account_lock(v_email);
      perform public.customer_account_lock(v_linked_email);
    end if;
  else
    perform public.customer_account_lock(v_email);
  end if;
  select * into f from public.customer_oauth_flows
   where id = f.id and used_at is null and google_sub is null and expires_at > now() for update;
  if not found then
    return c_invalid;
  end if;
  update public.customer_oauth_flows set used_at = now() where id = f.id;

  select a.id, a.email_norm into v_again, v_again_email
    from public.customer_credentials c
    join public.customer_accounts a on a.id = c.account_id
   where c.kind = 'oauth_google' and c.identifier = v_sub and a.status = 'active';
  if v_again is distinct from v_linked or v_again_email is distinct from v_linked_email then
    return c_invalid;
  end if;
  if v_linked is not null then
    update public.customer_credentials set last_used_at = now()
     where account_id = v_linked and kind = 'oauth_google' and identifier = v_sub;
    if not found then
      return c_invalid;
    end if;
    v_expires := public.customer_session_open(v_linked, p_token_hash, 'oauth_google', p_ua_label, p_country, p_prev_token_hash);
    return jsonb_build_object('status', 'signed_in', 'sessionExpiresAt', v_expires, 'newAccount', false);
  end if;
  if exists (select 1 from public.customer_credentials where kind = 'oauth_google' and identifier = v_sub) then
    return c_invalid;
  end if;

  select id into v_account from public.customer_accounts where email_norm = v_email and status = 'active';
  if v_account is null then
    begin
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
    exception when unique_violation then
      return c_invalid;
    end;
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

create or replace function public.customer_google_link_verify(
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
  begin
    insert into public.customer_credentials (account_id, kind, identifier, last_used_at)
    values (v_account, 'oauth_google', f.google_sub, now());
  exception when unique_violation then
    return c_invalid;
  end;
  perform public.customer_google_linked_notice(v_account);
  v_expires := public.customer_session_open(v_account, p_token_hash, 'oauth_google', p_ua_label, p_country, p_prev_token_hash);
  return jsonb_build_object('status', 'ok', 'sessionExpiresAt', v_expires);
end $$;

drop function public.customer_account_erase(bytea, bytea);

create function public.customer_account_erase(p_token_hash bytea, p_email text, p_email_hmac bytea) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_invalid constant jsonb := jsonb_build_object('status', 'invalid');
  g jsonb;
  v_account uuid;
  v_email text;
  v_locale text;
  v_tomb uuid;
begin
  if p_token_hash is null or octet_length(p_token_hash) <> 32
     or p_email is null or p_email_hmac is null or octet_length(p_email_hmac) <> 32 then
    return c_invalid;
  end if;
  g := public.customer_session_guard(p_token_hash, true);
  if g ->> 'status' <> 'ok' then
    return case when g ->> 'status' = 'step_up_required' then g else c_invalid end;
  end if;
  v_account := (g ->> 'accountId')::uuid;
  v_email := g ->> 'email';
  if lower(btrim(p_email)) is distinct from v_email then
    return c_invalid;
  end if;
  select locale into v_locale from public.customer_accounts where id = v_account;

  delete from public.customer_login_codes where email_norm = v_email or new_email_norm = v_email;
  delete from public.customer_oauth_flows where account_id = v_account or google_email_norm = v_email;
  delete from public.customer_login_fail_log where email_norm = v_email;
  delete from public.shop_tracking_codes where email_norm = v_email;
  delete from public.shop_waitlist where email_norm = v_email;
  if to_regclass('public.newsletter_subscribers') is not null then
    if not exists (select 1 from information_schema.columns
                    where table_schema = 'public' and table_name = 'newsletter_subscribers' and column_name = 'email_norm') then
      raise exception 'newsletter_email_column_missing';
    end if;
    execute 'delete from public.newsletter_subscribers where email_norm = $1' using v_email;
  end if;
  delete from public.customer_accounts where id = v_account;

  update public.jobs
     set payload = '{}'::jsonb, payload_redacted_at = now(), updated_at = now()
   where kind = 'email.send' and payload_redacted_at is null
     and payload ->> 'template' in ('account_code', 'account_security_notice', 'tracking_code')
     and lower(payload ->> 'to') = v_email;

  insert into public.customer_account_erasures (email_hmac) values (p_email_hmac) returning id into v_tomb;
  perform public.shop_email_enqueue('account_erased:' || gen_random_uuid()::text, jsonb_build_object(
    'template', 'account_security_notice',
    'to', v_email,
    'locale', coalesce(v_locale, 'pt'),
    'event', 'account_erased',
    'expiresAt', to_char((now() + interval '24 hours') at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')));
  return jsonb_build_object('status', 'ok');
end $$;

drop function public.customer_email_change_request(bytea, text, bytea, text, bytea);

create function public.customer_email_change_request(
  p_token_hash bytea, p_new_email text, p_code_hash bytea, p_locale text, p_ip_hash bytea, p_code text
) returns jsonb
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
  v_taken boolean;
  v_recent boolean;
begin
  select * into s from public.shop_settings;
  v_ttl := coalesce(s.account_code_ttl_minutes, 10);
  if s is null
     or char_length(v_new) not between 3 and 254 or v_new !~ '^[^@[:space:]]+@[^@[:space:]]+$'
     or p_code_hash is null or octet_length(p_code_hash) <> 32
     or p_code is null or p_code !~ '^[0-9]{6}$'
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
  v_taken := exists (select 1 from public.customer_accounts where email_norm = v_new);
  v_recent := exists (select 1 from public.customer_login_codes
                       where purpose = 'change_email' and new_email_norm = v_new and created_at > now() - interval '24 hours');
  update public.customer_login_codes set used_at = now()
   where email_norm = v_old and purpose = 'change_email' and used_at is null;
  insert into public.customer_login_codes (id, email_norm, purpose, new_email_norm, code_hash, requester_ip_hash, expires_at, used_at)
  values (v_id, v_old, 'change_email', v_new, p_code_hash, p_ip_hash, v_expires, case when v_taken then now() end);
  if v_taken then
    perform public.shop_email_enqueue(
      'email_change_blocked:' || gen_random_uuid()::text,
      case when v_recent then '{}'::jsonb else jsonb_build_object(
        'template', 'account_security_notice', 'to', v_new, 'locale', v_locale, 'event', 'email_change_blocked',
        'expiresAt', to_char((now() + interval '24 hours') at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')) end);
    return jsonb_build_object('status', 'skipped', 'ttlMinutes', v_ttl);
  end if;
  perform public.shop_email_enqueue(
    'account_code:' || v_id::text,
    jsonb_build_object(
      'template', 'account_code', 'to', v_new, 'locale', v_locale, 'codeId', v_id, 'code', p_code,
      'expiresAt', to_char(v_expires at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'), 'ttlMinutes', v_ttl,
      'purpose', 'change_email'));
  return jsonb_build_object('status', 'stored', 'ttlMinutes', v_ttl, 'codeId', v_id, 'expiresAt', v_expires, 'locale', v_locale);
end $$;

revoke all on function public.customer_session_account(bytea) from public, anon, authenticated, service_role;
revoke all on function public.customer_account_erase(bytea, text, bytea) from public, anon, authenticated;
revoke all on function public.customer_email_change_request(bytea, text, bytea, text, bytea, text) from public, anon, authenticated;
grant execute on function public.customer_account_erase(bytea, text, bytea) to service_role;
grant execute on function public.customer_email_change_request(bytea, text, bytea, text, bytea, text) to service_role;
