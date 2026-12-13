-- Recipient name lives on the customer profile, not on each saved address. NEW migration, NOT applied: review, then apply on a local database first.
-- Applied migrations are untouched; functions are recreated with the same signatures and ACLs.
--   * customer_accounts.first_name / last_name: nullable, trimmed, 1..25 characters, no control characters; last_name requires first_name.
--     display_name stays and is maintained as first_name || ' ' || last_name (or first_name alone) by customer_profile_set, so existing readers keep working.
--   * Backfill: display_name is split at its first whitespace run. A part longer than 25 characters is left null instead of being truncated. A one-word
--     name gives first_name only (last_name null = incomplete: the checkout and the account ask for the missing name). display_name is not rewritten.
--   * customer_profile_set: the payload keys are now firstName, lastName, phone and phoneCountry, all required (string or null; null clears the value).
--     The old key name is refused. Answers carry name, firstName and lastName. Deploy the application together with this migration.
--   * customer_session_get and customer_data_export are recreated from 20270214000100 with only firstName and lastName added; the data export no longer
--     lists an address-level name.
--   * customer_address_normalise / customer_address_json / customer_addresses_create / customer_addresses_update are recreated from 20270216000100
--     without any name: addresses carry no recipient name any more. The old customer_addresses.name / first_name / last_name columns stay as they are
--     (nothing is dropped, nothing is overwritten on update) and are no longer read or written by the application.
--   * shop_checkout_begin keeps requiring firstName and lastName in ship_to; the server fills them from the profile (see the application layer).

alter table public.customer_accounts
  add column first_name text constraint customer_accounts_first_name_check check (
    first_name is null
    or (first_name = btrim(first_name) and char_length(first_name) between 1 and 25 and first_name !~ '[[:cntrl:]]')),
  add column last_name text constraint customer_accounts_last_name_check check (
    last_name is null
    or (last_name = btrim(last_name) and char_length(last_name) between 1 and 25 and last_name !~ '[[:cntrl:]]')),
  add constraint customer_accounts_last_needs_first_check check (last_name is null or first_name is not null);

update public.customer_accounts a
   set first_name = case when char_length(p.f) between 1 and 25 then p.f end,
       last_name = case when char_length(p.l) between 1 and 25 and char_length(p.f) between 1 and 25 then p.l end
  from (select id,
               substring(display_name from '^[^[:space:]]+') as f,
               nullif(btrim(substring(display_name from '^[^[:space:]]+[[:space:]]+(.*)$')), '') as l
          from public.customer_accounts
         where display_name is not null) p
 where a.id = p.id;

create or replace function public.customer_profile_set(p_token_hash bytea, p_version int, p_profile jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_invalid constant jsonb := jsonb_build_object('status', 'invalid');
  c_name_forbidden constant text := '[\u00AD\u0600-\u0605\u061C\u06DD\u070F\u180E\u200B-\u200F\u2028-\u202E\u2060-\u2064\u2066-\u2069\uFEFF\uFFF9-\uFFFB]';
  v_account uuid := public.customer_session_account(p_token_hash);
  v_key text;
  v_first text;
  v_last text;
  v_display text;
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
    if v_key not in ('firstName', 'lastName', 'phone', 'phoneCountry') or jsonb_typeof(p_profile -> v_key) not in ('string', 'null') then
      return c_invalid;
    end if;
  end loop;
  if not (p_profile ?& array['firstName', 'lastName', 'phone', 'phoneCountry']) then
    return c_invalid;
  end if;
  v_first := nullif(btrim(p_profile ->> 'firstName'), '');
  v_last := nullif(btrim(p_profile ->> 'lastName'), '');
  v_phone := nullif(btrim(p_profile ->> 'phone'), '');
  v_country := nullif(btrim(p_profile ->> 'phoneCountry'), '');
  if (v_last is not null and v_first is null)
     or (v_first is not null and (char_length(v_first) > 25 or v_first ~ '[[:cntrl:]]' or v_first ~ c_name_forbidden or v_first !~ '[[:alnum:]]'))
     or (v_last is not null and (char_length(v_last) > 25 or v_last ~ '[[:cntrl:]]' or v_last ~ c_name_forbidden or v_last !~ '[[:alnum:]]')) then
    return c_invalid;
  end if;
  if (v_phone is null) <> (v_country is null)
     or (v_phone is not null and (v_phone !~ '^\+[1-9][0-9]{6,14}$' or v_country !~ '^[A-Z]{2}$')) then
    return c_invalid;
  end if;
  v_display := case when v_first is null then null when v_last is null then v_first else v_first || ' ' || v_last end;
  select * into v_row from public.customer_accounts where id = v_account for update;
  if not found then
    return jsonb_build_object('status', 'none');
  end if;
  if v_row.version <> p_version then
    return jsonb_build_object('status', 'conflict', 'version', v_row.version);
  end if;
  update public.customer_accounts
     set first_name = v_first, last_name = v_last, display_name = v_display,
         phone_e164 = v_phone, phone_country = v_country, version = version + 1
   where id = v_account
  returning * into v_row;
  return jsonb_build_object('status', 'ok', 'version', v_row.version, 'name', v_row.display_name,
                            'firstName', v_row.first_name, 'lastName', v_row.last_name,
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
    'firstName', a.first_name,
    'lastName', a.last_name,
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
      'firstName', a.first_name,
      'lastName', a.last_name,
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

create or replace function public.customer_address_normalise(p_address jsonb) returns jsonb
language plpgsql immutable set search_path = public, pg_temp as $$
declare
  v_label text;
  v_line2 text;
  v_region text;
  v_country text;
begin
  if p_address is null or jsonb_typeof(p_address) <> 'object'
     or coalesce(jsonb_typeof(p_address->'line1'), '') <> 'string'
     or coalesce(jsonb_typeof(p_address->'city'), '') <> 'string'
     or coalesce(jsonb_typeof(p_address->'postalCode'), '') <> 'string'
     or coalesce(jsonb_typeof(p_address->'country'), '') <> 'string'
     or coalesce(jsonb_typeof(p_address->'line2'), 'string') not in ('string', 'null')
     or coalesce(jsonb_typeof(p_address->'region'), 'string') not in ('string', 'null')
     or coalesce(jsonb_typeof(p_address->'label'), 'string') not in ('string', 'null')
     or char_length(btrim(p_address->>'line1')) not between 1 and 35
     or char_length(btrim(p_address->>'city')) not between 1 and 30
     or char_length(btrim(p_address->>'postalCode')) not between 1 and 15
     or char_length(coalesce(btrim(p_address->>'line2'), '')) > 35
     or char_length(coalesce(btrim(p_address->>'region'), '')) > 35
     or char_length(coalesce(btrim(p_address->>'label'), '')) > 40
     or btrim(p_address->>'country') !~ '^[A-Za-z]{2}$'
     or concat(p_address->>'line1', p_address->>'line2', p_address->>'city',
               p_address->>'region', p_address->>'postalCode', p_address->>'country', p_address->>'label') ~ '[[:cntrl:]]' then
    return null;
  end if;
  v_label := nullif(btrim(coalesce(p_address->>'label', '')), '');
  v_line2 := nullif(btrim(coalesce(p_address->>'line2', '')), '');
  v_region := nullif(btrim(coalesce(p_address->>'region', '')), '');
  v_country := upper(btrim(p_address->>'country'));
  if v_country in ('AU', 'CA', 'US') and v_region is null then
    return null;
  end if;
  return jsonb_build_object(
    'label', v_label,
    'line1', btrim(p_address->>'line1'),
    'line2', v_line2,
    'city', btrim(p_address->>'city'),
    'region', v_region,
    'postalCode', btrim(p_address->>'postalCode'),
    'country', v_country);
end $$;

create or replace function public.customer_address_json(p_row public.customer_addresses) returns jsonb
language sql immutable set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'id', p_row.id,
    'label', p_row.label,
    'line1', p_row.line1,
    'line2', p_row.line2,
    'city', p_row.city,
    'region', p_row.region,
    'postalCode', p_row.postal_code,
    'country', p_row.country,
    'version', p_row.version,
    'isDefault', p_row.is_default)
$$;

create or replace function public.customer_addresses_create(p_token_hash bytea, p_address jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_limit constant int := 5;
  v_account uuid := public.customer_session_account(p_token_hash);
  v_clean jsonb;
  v_count int;
  v_row public.customer_addresses;
begin
  if v_account is null then
    return jsonb_build_object('status', 'none');
  end if;
  v_clean := public.customer_address_normalise(p_address);
  if v_clean is null then
    return jsonb_build_object('status', 'invalid');
  end if;
  perform 1 from public.customer_accounts where id = v_account for update;
  select count(*) into v_count from public.customer_addresses where account_id = v_account;
  if v_count >= c_limit then
    return jsonb_build_object('status', 'limit');
  end if;
  insert into public.customer_addresses
    (account_id, label, line1, line2, city, region, postal_code, country, is_default)
  values (v_account, v_clean->>'label', v_clean->>'line1',
          v_clean->>'line2', v_clean->>'city', v_clean->>'region', v_clean->>'postalCode', v_clean->>'country',
          not exists (select 1 from public.customer_addresses where account_id = v_account and is_default))
  returning * into v_row;
  return jsonb_build_object('status', 'ok', 'item', public.customer_address_json(v_row));
end $$;

create or replace function public.customer_addresses_update(p_token_hash bytea, p_id uuid, p_version int, p_address jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_account uuid := public.customer_session_account(p_token_hash);
  v_clean jsonb;
  v_row public.customer_addresses;
begin
  if v_account is null then
    return jsonb_build_object('status', 'none');
  end if;
  if p_id is null or p_version is null or p_version < 1 then
    return jsonb_build_object('status', 'invalid');
  end if;
  v_clean := public.customer_address_normalise(p_address);
  if v_clean is null then
    return jsonb_build_object('status', 'invalid');
  end if;
  perform 1 from public.customer_accounts where id = v_account for update;
  update public.customer_addresses
     set label = v_clean->>'label', line1 = v_clean->>'line1', line2 = v_clean->>'line2',
         city = v_clean->>'city', region = v_clean->>'region', postal_code = v_clean->>'postalCode',
         country = v_clean->>'country', version = version + 1, updated_at = now()
   where id = p_id and account_id = v_account and version = p_version
  returning * into v_row;
  if found then
    return jsonb_build_object('status', 'ok', 'item', public.customer_address_json(v_row));
  end if;
  if exists (select 1 from public.customer_addresses where id = p_id and account_id = v_account) then
    return jsonb_build_object('status', 'conflict');
  end if;
  return jsonb_build_object('status', 'not_found');
end $$;
