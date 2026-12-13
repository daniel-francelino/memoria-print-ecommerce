-- Default saved address. Existing migrations are untouched. Nothing here is executed against a database yet.
--   * customer_addresses.is_default marks the address the checkout will pre-select. A partial unique index on (account_id) where is_default
--     guarantees at most one default per account.
--   * Backfill: every account that has addresses gets exactly one default, its oldest address (created_at, id).
--   * customer_addresses_create (20270202001200) is recreated: under the same account row lock, the first address of an account becomes the default.
--   * customer_addresses_delete is recreated: deleting the default while others remain promotes the most recently updated one
--     (updated_at desc, id), so an account with addresses always has exactly one default. Delete stays idempotent (ok whether the row existed).
--   * customer_address_json is recreated with isDefault; list and create/update answers carry it. Update does not touch is_default.
--   * customer_address_set_default(p_token_hash, p_id): same session resolution, account row lock and grants as the sibling functions. Runs in one
--     transaction (unset the old default, then set the new one) and is idempotent: choosing the current default changes nothing.
--     The set does not bump version or updated_at, so an open edit form is not turned into a conflict.
-- Answers: ok | none (no valid session) | invalid | not_found.

alter table public.customer_addresses add column is_default boolean not null default false;

update public.customer_addresses a
   set is_default = true
  from (
    select distinct on (account_id) id
      from public.customer_addresses
     order by account_id, created_at, id
  ) first_address
 where a.id = first_address.id;

create unique index customer_addresses_default_uidx on public.customer_addresses (account_id) where is_default;

create or replace function public.customer_address_json(p_row public.customer_addresses) returns jsonb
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
  insert into public.customer_addresses (account_id, label, name, line1, line2, city, region, postal_code, country, is_default)
  values (v_account, v_clean->>'label', v_clean->>'name', v_clean->>'line1', v_clean->>'line2', v_clean->>'city',
          v_clean->>'region', v_clean->>'postalCode', v_clean->>'country',
          not exists (select 1 from public.customer_addresses where account_id = v_account and is_default))
  returning * into v_row;
  return jsonb_build_object('status', 'ok', 'item', public.customer_address_json(v_row));
end $$;

create or replace function public.customer_addresses_delete(p_token_hash bytea, p_id uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_account uuid := public.customer_session_account(p_token_hash);
  v_was_default boolean;
begin
  if v_account is null then
    return jsonb_build_object('status', 'none');
  end if;
  if p_id is null then
    return jsonb_build_object('status', 'invalid');
  end if;
  perform 1 from public.customer_accounts where id = v_account for update;
  delete from public.customer_addresses where id = p_id and account_id = v_account
  returning is_default into v_was_default;
  if coalesce(v_was_default, false) then
    update public.customer_addresses
       set is_default = true
     where id = (
       select id from public.customer_addresses where account_id = v_account order by updated_at desc, id limit 1);
  end if;
  return jsonb_build_object('status', 'ok');
end $$;

create function public.customer_address_set_default(p_token_hash bytea, p_id uuid) returns jsonb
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
  perform 1 from public.customer_accounts where id = v_account for update;
  if not exists (select 1 from public.customer_addresses where id = p_id and account_id = v_account) then
    return jsonb_build_object('status', 'not_found');
  end if;
  update public.customer_addresses set is_default = false
   where account_id = v_account and is_default and id <> p_id;
  update public.customer_addresses set is_default = true
   where id = p_id and account_id = v_account and not is_default;
  return jsonb_build_object('status', 'ok');
end $$;

revoke all on function public.customer_address_json(public.customer_addresses) from public, anon, authenticated, service_role;
revoke all on function public.customer_addresses_create(bytea, jsonb) from public, anon, authenticated;
revoke all on function public.customer_addresses_delete(bytea, uuid) from public, anon, authenticated;
revoke all on function public.customer_address_set_default(bytea, uuid) from public, anon, authenticated;
grant execute on function public.customer_addresses_create(bytea, jsonb) to service_role;
grant execute on function public.customer_addresses_delete(bytea, uuid) to service_role;
grant execute on function public.customer_address_set_default(bytea, uuid) to service_role;
