-- Customer area P4 (F10 + F23, CAP-10): saved addresses. Existing migrations are untouched. Nothing here is executed against a database yet.
--   * customer_addresses holds up to 5 addresses per account. RLS on, no policy, every grant revoked: closed to anon, authenticated and
--     service_role; only the security definer functions below touch it.
--   * The account foreign key cascades. customer_account_erase (20270202000800) deletes the customer_accounts row, so erasure removes the
--     addresses without editing that function.
--   * Every public function takes the session token hash and resolves the account in SQL (customer_session_account); the app never passes an
--     account id. Service role only. Read functions do not extend the session.
--   * Address validation is the checkout ship_to validation of shop_checkout_begin (20270105000100): same field types, same trimmed length
--     bounds, same control character refusal, region and line2 optional. Country is two letters, stored upper case (the checkout compares it
--     with upper(btrim())). Extra: label is optional, 1 to 40 characters when present. The browser never decides the stored shape.
--   * Create enforces the limit of 5 under a row lock on the account. Update and delete are scoped to the account and a foreign id answers
--     not_found (delete is idempotent: it answers ok whether the row existed or not). Update uses the optimistic lock on version.
--   * Nothing here reads or writes a cart, a checkout or an order. A saved address is never referenced by an order: the checkout (a later
--     phase) copies the fields into ship_to, so editing or deleting a saved address never changes a past order.
-- Answers: ok | none (no valid session) | invalid | not_found | limit | conflict.

create table public.customer_addresses (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.customer_accounts (id) on delete cascade,
  label text,
  name text not null,
  line1 text not null,
  line2 text,
  city text not null,
  region text,
  postal_code text not null,
  country text not null,
  version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint customer_addresses_label_chk check (label is null or char_length(label) between 1 and 40),
  constraint customer_addresses_name_chk check (char_length(name) between 1 and 120),
  constraint customer_addresses_line1_chk check (char_length(line1) between 1 and 120),
  constraint customer_addresses_line2_chk check (line2 is null or char_length(line2) between 1 and 120),
  constraint customer_addresses_city_chk check (char_length(city) between 1 and 80),
  constraint customer_addresses_region_chk check (region is null or char_length(region) between 1 and 80),
  constraint customer_addresses_postal_chk check (char_length(postal_code) between 1 and 20),
  constraint customer_addresses_country_chk check (country ~ '^[A-Z]{2}$'),
  constraint customer_addresses_version_chk check (version >= 1)
);

create index customer_addresses_account_created_idx on public.customer_addresses (account_id, created_at, id);

alter table public.customer_addresses enable row level security;
revoke all on table public.customer_addresses from public, anon, authenticated, service_role;

create function public.customer_address_normalise(p_address jsonb) returns jsonb
language plpgsql immutable set search_path = public, pg_temp as $$
declare
  v_label text;
  v_line2 text;
  v_region text;
begin
  if p_address is null or jsonb_typeof(p_address) <> 'object'
     or coalesce(jsonb_typeof(p_address->'name'), '') <> 'string'
     or coalesce(jsonb_typeof(p_address->'line1'), '') <> 'string'
     or coalesce(jsonb_typeof(p_address->'city'), '') <> 'string'
     or coalesce(jsonb_typeof(p_address->'postalCode'), '') <> 'string'
     or coalesce(jsonb_typeof(p_address->'country'), '') <> 'string'
     or coalesce(jsonb_typeof(p_address->'line2'), 'string') not in ('string', 'null')
     or coalesce(jsonb_typeof(p_address->'region'), 'string') not in ('string', 'null')
     or coalesce(jsonb_typeof(p_address->'label'), 'string') not in ('string', 'null')
     or char_length(btrim(p_address->>'name')) not between 1 and 120
     or char_length(btrim(p_address->>'line1')) not between 1 and 120
     or char_length(btrim(p_address->>'city')) not between 1 and 80
     or char_length(btrim(p_address->>'postalCode')) not between 1 and 20
     or char_length(coalesce(btrim(p_address->>'line2'), '')) > 120
     or char_length(coalesce(btrim(p_address->>'region'), '')) > 80
     or char_length(coalesce(btrim(p_address->>'label'), '')) > 40
     or btrim(p_address->>'country') !~ '^[A-Za-z]{2}$'
     or concat(p_address->>'name', p_address->>'line1', p_address->>'line2', p_address->>'city',
               p_address->>'region', p_address->>'postalCode', p_address->>'country', p_address->>'label') ~ '[[:cntrl:]]' then
    return null;
  end if;
  v_label := nullif(btrim(coalesce(p_address->>'label', '')), '');
  v_line2 := nullif(btrim(coalesce(p_address->>'line2', '')), '');
  v_region := nullif(btrim(coalesce(p_address->>'region', '')), '');
  return jsonb_build_object(
    'label', v_label,
    'name', btrim(p_address->>'name'),
    'line1', btrim(p_address->>'line1'),
    'line2', v_line2,
    'city', btrim(p_address->>'city'),
    'region', v_region,
    'postalCode', btrim(p_address->>'postalCode'),
    'country', upper(btrim(p_address->>'country')));
end $$;

create function public.customer_address_json(p_row public.customer_addresses) returns jsonb
language sql immutable set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'id', p_row.id,
    'label', p_row.label,
    'name', p_row.name,
    'line1', p_row.line1,
    'line2', p_row.line2,
    'city', p_row.city,
    'region', p_row.region,
    'postalCode', p_row.postal_code,
    'country', p_row.country,
    'version', p_row.version)
$$;

create function public.customer_addresses_list(p_token_hash bytea) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_account uuid := public.customer_session_account(p_token_hash);
begin
  if v_account is null then
    return jsonb_build_object('status', 'none');
  end if;
  return jsonb_build_object('status', 'ok', 'items', coalesce((
    select jsonb_agg(public.customer_address_json(a) order by a.created_at, a.id)
      from public.customer_addresses a
     where a.account_id = v_account
  ), '[]'::jsonb));
end $$;

create function public.customer_addresses_create(p_token_hash bytea, p_address jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_limit constant int := 5;
  v_account uuid := public.customer_session_account(p_token_hash);
  v_clean jsonb;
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
  if (select count(*) from public.customer_addresses where account_id = v_account) >= c_limit then
    return jsonb_build_object('status', 'limit');
  end if;
  insert into public.customer_addresses (account_id, label, name, line1, line2, city, region, postal_code, country)
  values (v_account, v_clean->>'label', v_clean->>'name', v_clean->>'line1', v_clean->>'line2', v_clean->>'city',
          v_clean->>'region', v_clean->>'postalCode', v_clean->>'country')
  returning * into v_row;
  return jsonb_build_object('status', 'ok', 'item', public.customer_address_json(v_row));
end $$;

create function public.customer_addresses_update(p_token_hash bytea, p_id uuid, p_version int, p_address jsonb) returns jsonb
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
     set label = v_clean->>'label', name = v_clean->>'name', line1 = v_clean->>'line1', line2 = v_clean->>'line2',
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

create function public.customer_addresses_delete(p_token_hash bytea, p_id uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_account uuid := public.customer_session_account(p_token_hash);
begin
  if v_account is null then
    return jsonb_build_object('status', 'none');
  end if;
  if p_id is null then
    return jsonb_build_object('status', 'invalid');
  end if;
  delete from public.customer_addresses where id = p_id and account_id = v_account;
  return jsonb_build_object('status', 'ok');
end $$;

revoke all on function public.customer_address_normalise(jsonb) from public, anon, authenticated, service_role;
revoke all on function public.customer_address_json(public.customer_addresses) from public, anon, authenticated, service_role;
revoke all on function public.customer_addresses_list(bytea) from public, anon, authenticated;
revoke all on function public.customer_addresses_create(bytea, jsonb) from public, anon, authenticated;
revoke all on function public.customer_addresses_update(bytea, uuid, int, jsonb) from public, anon, authenticated;
revoke all on function public.customer_addresses_delete(bytea, uuid) from public, anon, authenticated;
grant execute on function public.customer_addresses_list(bytea) to service_role;
grant execute on function public.customer_addresses_create(bytea, jsonb) to service_role;
grant execute on function public.customer_addresses_update(bytea, uuid, int, jsonb) to service_role;
grant execute on function public.customer_addresses_delete(bytea, uuid) to service_role;
