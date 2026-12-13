-- Saved addresses no longer require a recipient name. Existing migrations are untouched. Nothing here is executed against a database yet.
--   * customer_addresses.name becomes nullable; the length check allows null or 1..120 characters.
--   * customer_address_normalise (20270202001200) is recreated with the same rules, except name is optional: missing, JSON null or blank
--     after trimming is stored as null; a present name is still trimmed, 1..120 characters and free of control characters.
--   * The create, update, json and list functions are unchanged: they already copy v_clean->>'name' and p_row.name as they are.
--   * The checkout keeps asking for the recipient name and copies it into ship_to; a saved address only pre-fills it when it has one.

alter table public.customer_addresses alter column name drop not null;

alter table public.customer_addresses drop constraint customer_addresses_name_chk;
alter table public.customer_addresses
  add constraint customer_addresses_name_chk check (name is null or char_length(name) between 1 and 120);

create or replace function public.customer_address_normalise(p_address jsonb) returns jsonb
language plpgsql immutable set search_path = public, pg_temp as $$
declare
  v_label text;
  v_line2 text;
  v_region text;
  v_name text;
begin
  if p_address is null or jsonb_typeof(p_address) <> 'object'
     or coalesce(jsonb_typeof(p_address->'name'), 'string') not in ('string', 'null')
     or coalesce(jsonb_typeof(p_address->'line1'), '') <> 'string'
     or coalesce(jsonb_typeof(p_address->'city'), '') <> 'string'
     or coalesce(jsonb_typeof(p_address->'postalCode'), '') <> 'string'
     or coalesce(jsonb_typeof(p_address->'country'), '') <> 'string'
     or coalesce(jsonb_typeof(p_address->'line2'), 'string') not in ('string', 'null')
     or coalesce(jsonb_typeof(p_address->'region'), 'string') not in ('string', 'null')
     or coalesce(jsonb_typeof(p_address->'label'), 'string') not in ('string', 'null')
     or char_length(coalesce(btrim(p_address->>'name'), '')) > 120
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
  v_name := nullif(btrim(coalesce(p_address->>'name', '')), '');
  v_label := nullif(btrim(coalesce(p_address->>'label', '')), '');
  v_line2 := nullif(btrim(coalesce(p_address->>'line2', '')), '');
  v_region := nullif(btrim(coalesce(p_address->>'region', '')), '');
  return jsonb_build_object(
    'label', v_label,
    'name', v_name,
    'line1', btrim(p_address->>'line1'),
    'line2', v_line2,
    'city', btrim(p_address->>'city'),
    'region', v_region,
    'postalCode', btrim(p_address->>'postalCode'),
    'country', upper(btrim(p_address->>'country')));
end $$;

revoke all on function public.customer_address_normalise(jsonb) from public, anon, authenticated, service_role;
