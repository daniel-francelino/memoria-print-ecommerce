-- Customer account profile (display name and main phone). Existing migrations are untouched. Nothing here is executed against a database yet.
--   * customer_accounts.display_name: nullable, trimmed, 1..120 characters, no control, format, invisible or bidi characters
--     (explicit BMP list below; the application also refuses every Unicode Cf), at least one letter or digit.
--   * customer_accounts.phone_e164 + phone_country: nullable E.164 number and ISO 3166-1 alpha-2 country; both set or both null.
--     The shape is checked here; plausibility per country is checked by the application (libphonenumber).
--   * customer_profile_set(token_hash, version, profile): service role only. Resolves the session account, accepts only the keys
--     name, phone and phoneCountry, all three required (string or null; null clears the value), optimistic lock on
--     customer_accounts.version. Answers {"status":"none"} without a session or when the account vanished, "invalid" for a bad
--     payload (including a missing key) or version, {"status":"conflict","version"} for a stale version and
--     {"status":"ok","version","name","phone","phoneCountry"} on success. Clearing everything is allowed.
--   * customer_session_get and customer_data_export are recreated from their latest definitions (20270202000400 and 20270202001400)
--     with only the new keys added. customer_account_erase deletes the customer_accounts row, so these columns leave with it.

alter table public.customer_accounts
  add column display_name text constraint customer_accounts_display_name_check check (
    display_name is null
    or (display_name = btrim(display_name) and char_length(display_name) between 1 and 120 and display_name !~ '[[:cntrl:]]'
      and display_name !~ '[\u00AD\u0600-\u0605\u061C\u06DD\u070F\u180E\u200B-\u200F\u2028-\u202E\u2060-\u2064\u2066-\u2069\uFEFF\uFFF9-\uFFFB]' and display_name ~ '[[:alnum:]]')),
  add column phone_e164 text constraint customer_accounts_phone_e164_check check (phone_e164 is null or phone_e164 ~ '^\+[1-9][0-9]{6,14}$'),
  add column phone_country text constraint customer_accounts_phone_country_check check (phone_country is null or phone_country ~ '^[A-Z]{2}$'),
  add constraint customer_accounts_phone_pair_check check ((phone_e164 is null) = (phone_country is null));

create function public.customer_profile_set(p_token_hash bytea, p_version int, p_profile jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_invalid constant jsonb := jsonb_build_object('status', 'invalid');
  c_name_forbidden constant text := '[\u00AD\u0600-\u0605\u061C\u06DD\u070F\u180E\u200B-\u200F\u2028-\u202E\u2060-\u2064\u2066-\u2069\uFEFF\uFFF9-\uFFFB]';
  v_account uuid := public.customer_session_account(p_token_hash);
  v_key text;
  v_name text;
  v_phone text;
  v_country text;
  v_row public.customer_accounts;
begin
  if v_account is null then
    return jsonb_build_object('status', 'none');
  end if;
  if p_version is null or p_version < 1 or p_profile is null or jsonb_typeof(p_profile) <> 'object' then
    return c_invalid;
  end if;
  for v_key in select jsonb_object_keys(p_profile) loop
    if v_key not in ('name', 'phone', 'phoneCountry') or jsonb_typeof(p_profile -> v_key) not in ('string', 'null') then
      return c_invalid;
    end if;
  end loop;
  if not (p_profile ?& array['name', 'phone', 'phoneCountry']) then
    return c_invalid;
  end if;
  v_name := nullif(btrim(p_profile ->> 'name'), '');
  v_phone := nullif(btrim(p_profile ->> 'phone'), '');
  v_country := nullif(btrim(p_profile ->> 'phoneCountry'), '');
  if v_name is not null and (char_length(v_name) > 120 or v_name ~ '[[:cntrl:]]'
                             or v_name ~ c_name_forbidden or v_name !~ '[[:alnum:]]') then
    return c_invalid;
  end if;
  if (v_phone is null) <> (v_country is null)
     or (v_phone is not null and (v_phone !~ '^\+[1-9][0-9]{6,14}$' or v_country !~ '^[A-Z]{2}$')) then
    return c_invalid;
  end if;
  select * into v_row from public.customer_accounts where id = v_account for update;
  if not found then
    return jsonb_build_object('status', 'none');
  end if;
  if v_row.version <> p_version then
    return jsonb_build_object('status', 'conflict', 'version', v_row.version);
  end if;
  update public.customer_accounts
     set display_name = v_name, phone_e164 = v_phone, phone_country = v_country, version = version + 1
   where id = v_account
  returning * into v_row;
  return jsonb_build_object('status', 'ok', 'version', v_row.version, 'name', v_row.display_name,
                            'phone', v_row.phone_e164, 'phoneCountry', v_row.phone_country);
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
    'name', a.display_name,
    'phone', a.phone_e164,
    'phoneCountry', a.phone_country,
    'credentials', (select coalesce(jsonb_agg(c.kind order by c.kind), '[]'::jsonb)
                      from public.customer_credentials c where c.account_id = a.id),
    'stepUpActive', v.step_up_at is not null and v.step_up_at > now() - make_interval(mins => s.account_step_up_minutes),
    'expiresAt', v.expires_at);
end $$;

create or replace function public.customer_data_export(p_token_hash bytea) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_invalid constant jsonb := jsonb_build_object('status', 'invalid');
  c_orders_page constant int := 20;
  c_orders_pages constant int := 25;
  c_events constant int := 50;
  c_sessions constant int := 200;
  g jsonb;
  v_account uuid;
  v_session uuid;
  a public.customer_accounts;
  v_cursor text;
  v_page jsonb;
  v_pages int := 0;
  v_orders jsonb := '[]'::jsonb;
  v_truncated boolean := false;
begin
  g := public.customer_session_guard(p_token_hash, true);
  if g ->> 'status' <> 'ok' then
    return case when g ->> 'status' = 'step_up_required' then g else c_invalid end;
  end if;
  v_account := (g ->> 'accountId')::uuid;
  v_session := (g ->> 'sessionId')::uuid;
  select * into a from public.customer_accounts where id = v_account;
  if not found then
    return c_invalid;
  end if;

  loop
    v_page := public.customer_orders_list(p_token_hash, v_cursor, c_orders_page);
    if v_page ->> 'status' <> 'ok' then
      return c_invalid;
    end if;
    v_orders := v_orders || (v_page -> 'items');
    v_cursor := v_page ->> 'next';
    v_pages := v_pages + 1;
    exit when v_cursor is null;
    if v_pages >= c_orders_pages then
      v_truncated := true;
      exit;
    end if;
  end loop;

  perform public.customer_security_notice(v_account, 'data_exported', true);

  return jsonb_build_object('status', 'ok', 'export', jsonb_build_object(
    'format', 'memoria-print-account-export',
    'version', 1,
    'exportedAt', now(),
    'account', jsonb_build_object(
      'email', a.email_norm,
      'name', a.display_name,
      'phone', a.phone_e164,
      'phoneCountry', a.phone_country,
      'language', a.locale,
      'createdAt', a.created_at,
      'lastLoginAt', a.last_login_at),
    'signInMethods', coalesce((
      select jsonb_agg(c.kind order by c.kind)
        from public.customer_credentials c
       where c.account_id = v_account), '[]'::jsonb),
    'sessions', coalesce((
      select jsonb_agg(jsonb_build_object(
               'label', x.ua_label,
               'country', x.country,
               'createdAt', x.created_at,
               'lastSeenAt', x.last_seen_at,
               'current', x.id = v_session) order by x.created_at desc, x.id)
        from (select s.id, s.ua_label, s.country, s.created_at, s.last_seen_at
                from public.customer_sessions s
               where s.account_id = v_account and s.revoked_at is null
                 and s.idle_expires_at > now() and s.expires_at > now()
               order by s.created_at desc, s.id
               limit c_sessions) x), '[]'::jsonb),
    'securityEvents', coalesce((
      select jsonb_agg(jsonb_build_object('kind', e.kind, 'createdAt', e.created_at) order by e.created_at desc, e.id desc)
        from (select ev.kind, ev.created_at, ev.id
                from public.customer_security_events ev
               where ev.account_id = v_account
               order by ev.created_at desc, ev.id desc
               limit c_events) e), '[]'::jsonb),
    'orders', jsonb_build_object('items', v_orders, 'truncated', v_truncated),
    'favorites', coalesce((
      select jsonb_agg(jsonb_build_object('productId', f.product_id, 'name', p.name, 'savedAt', f.created_at)
                       order by f.created_at desc, f.product_id)
        from public.customer_favorites f
        join public.products p on p.id = f.product_id
       where f.account_id = v_account), '[]'::jsonb),
    'addresses', coalesce((
      select jsonb_agg(jsonb_build_object(
               'label', d.label,
               'name', d.name,
               'line1', d.line1,
               'line2', d.line2,
               'city', d.city,
               'region', d.region,
               'postalCode', d.postal_code,
               'country', d.country,
               'createdAt', d.created_at) order by d.created_at, d.id)
        from public.customer_addresses d
       where d.account_id = v_account), '[]'::jsonb)));
end $$;

revoke all on function public.customer_profile_set(bytea, int, jsonb) from public, anon, authenticated;
grant execute on function public.customer_profile_set(bytea, int, jsonb) to service_role;
