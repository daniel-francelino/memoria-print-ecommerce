-- Usage: docker exec -i supabase_db_memoria-print psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 < supabase/tests/L104.sql   (rolls back; ISOLATED/LOCAL DATABASE ONLY, superuser)
-- Needs migrations up to 20270214000100 and a shop_settings row.
-- Covers customer_profile_set (full-replace contract with three required keys, name and phone validation, invisible and bidi
-- characters, pair rule, number length limits, version lock with the current version on conflict, clearing, unknown keys, vanished
-- account), the new keys in customer_session_get and customer_data_export, the interplay with customer_account_preferences_set,
-- erase removing the data, the table constraints and the grants.
begin;

create function pg_temp.h(p_text text) returns bytea
language sql as $$ select sha256(convert_to(p_text, 'UTF8')) $$;

create function pg_temp.prof(p_name text, p_phone text, p_country text) returns jsonb
language sql as $$ select jsonb_build_object('name', p_name, 'phone', p_phone, 'phoneCountry', p_country) $$;

do $$
declare
  acct uuid := gen_random_uuid();
  e text := 'l104@example.test';
  v int;
  r jsonb;
  x text;
begin
  if not exists (select 1 from public.shop_settings) then
    raise exception 'needs a shop_settings row';
  end if;

  insert into public.customer_accounts (id, email_norm) values (acct, e);
  insert into public.customer_sessions (account_id, token_hash, method, idle_expires_at, expires_at, step_up_at)
  values (acct, pg_temp.h('l104'), 'email_code', now() + interval '1 day', now() + interval '2 days', now());
  v := (select version from public.customer_accounts where id = acct);

  if public.customer_profile_set(pg_temp.h('nope'), v, pg_temp.prof(null, null, null)) ->> 'status' is distinct from 'none' then
    raise exception 'an unknown session must answer none';
  end if;
  if public.customer_profile_set(null, v, pg_temp.prof(null, null, null)) ->> 'status' is distinct from 'none' then
    raise exception 'a null token must answer none';
  end if;

  if public.customer_profile_set(pg_temp.h('l104'), 0, pg_temp.prof(null, null, null)) ->> 'status' is distinct from 'invalid'
     or public.customer_profile_set(pg_temp.h('l104'), null, pg_temp.prof(null, null, null)) ->> 'status' is distinct from 'invalid'
     or public.customer_profile_set(pg_temp.h('l104'), v, null) ->> 'status' is distinct from 'invalid'
     or public.customer_profile_set(pg_temp.h('l104'), v, '[]'::jsonb) ->> 'status' is distinct from 'invalid'
     or public.customer_profile_set(pg_temp.h('l104'), v, '"x"'::jsonb) ->> 'status' is distinct from 'invalid' then
    raise exception 'a bad version or payload type must be invalid';
  end if;

  if public.customer_profile_set(pg_temp.h('l104'), v, '{"name":null,"phone":null,"phoneCountry":null,"extra":"x"}'::jsonb) ->> 'status' is distinct from 'invalid'
     or public.customer_profile_set(pg_temp.h('l104'), v, '{"name":"Ana","phone":null,"phoneCountry":null,"admin":true}'::jsonb) ->> 'status' is distinct from 'invalid'
     or public.customer_profile_set(pg_temp.h('l104'), v, '{"name":5,"phone":null,"phoneCountry":null}'::jsonb) ->> 'status' is distinct from 'invalid'
     or public.customer_profile_set(pg_temp.h('l104'), v, '{"name":["a"],"phone":null,"phoneCountry":null}'::jsonb) ->> 'status' is distinct from 'invalid' then
    raise exception 'unexpected keys or value types must be invalid';
  end if;

  foreach x in array array[
    '{}',
    '{"name":"Ana"}',
    '{"phone":null,"phoneCountry":null}',
    '{"name":null,"phoneCountry":null}',
    '{"name":null,"phone":null}',
    '{"phone":"+351912345678","phoneCountry":"PT"}',
    '{"name":"Ana","phone":"+351912345678"}'
  ] loop
    r := public.customer_profile_set(pg_temp.h('l104'), v, x::jsonb);
    if r ->> 'status' is distinct from 'invalid' then
      raise exception 'a missing key must be invalid (%): %', x, r;
    end if;
  end loop;

  foreach x in array array[
    repeat('a', 121), E'Ana\nSilva', E'Ana\u0007', E'Ana\u007f', E'\u200B', E'\u00A0', E'\u3000', E'\u00A0\u3000', '---', '''',
    E'Ana\u00ADSilva', E'Ana\u200BSilva', E'Ana\u200FSilva', E'Ana\u2028', E'Ana\u2029', E'Ana\u202ESilva', E'\u202AAna',
    E'Ana\u2060', E'Ana\u2064', E'Ana\u2066', E'Ana\u2069', E'Ana\uFEFF'
  ] loop
    r := public.customer_profile_set(pg_temp.h('l104'), v, pg_temp.prof(x, null, null));
    if r ->> 'status' is distinct from 'invalid' then
      raise exception 'name must be refused: %', r;
    end if;
  end loop;

  foreach x in array array['351912345678', '+0123456789', '+12345', '+1234567890123456', '+35191234abcd', '+351 912 345 678', '++351912345678'] loop
    r := public.customer_profile_set(pg_temp.h('l104'), v, pg_temp.prof('Ana', x, 'PT'));
    if r ->> 'status' is distinct from 'invalid' then
      raise exception 'phone % must be refused: %', x, r;
    end if;
  end loop;

  foreach x in array array['pt', 'PRT', 'P1', 'P'] loop
    r := public.customer_profile_set(pg_temp.h('l104'), v, pg_temp.prof('Ana', '+351912345678', x));
    if r ->> 'status' is distinct from 'invalid' then
      raise exception 'country % must be refused: %', x, r;
    end if;
  end loop;

  if public.customer_profile_set(pg_temp.h('l104'), v, pg_temp.prof(null, '+351912345678', null)) ->> 'status' is distinct from 'invalid'
     or public.customer_profile_set(pg_temp.h('l104'), v, pg_temp.prof(null, null, 'PT')) ->> 'status' is distinct from 'invalid'
     or public.customer_profile_set(pg_temp.h('l104'), v, pg_temp.prof(null, '+351912345678', '  ')) ->> 'status' is distinct from 'invalid'
     or public.customer_profile_set(pg_temp.h('l104'), v, pg_temp.prof(null, '   ', 'PT')) ->> 'status' is distinct from 'invalid' then
    raise exception 'phone without country (and the reverse) must be invalid';
  end if;
  if (select version from public.customer_accounts where id = acct) is distinct from v
     or (select display_name from public.customer_accounts where id = acct) is not null
     or (select phone_e164 from public.customer_accounts where id = acct) is not null
     or (select phone_country from public.customer_accounts where id = acct) is not null then
    raise exception 'a refused write must not change the account';
  end if;

  foreach x in array array['+1234567', '+123456789012345'] loop
    r := public.customer_profile_set(pg_temp.h('l104'), v, pg_temp.prof(null, x, 'PT'));
    if r ->> 'status' is distinct from 'ok' or r ->> 'phone' is distinct from x then
      raise exception 'phone % must be accepted: %', x, r;
    end if;
    v := (r ->> 'version')::int;
  end loop;

  r := public.customer_profile_set(pg_temp.h('l104'), v, pg_temp.prof(repeat('a', 120), null, null));
  if r ->> 'status' is distinct from 'ok' or char_length(r ->> 'name') is distinct from 120 then raise exception '120 chars must be accepted: %', r; end if;
  v := (r ->> 'version')::int;

  r := public.customer_profile_set(pg_temp.h('l104'), v, pg_temp.prof('A', null, null));
  if r ->> 'status' is distinct from 'ok' or r ->> 'name' is distinct from 'A' or (r ->> 'version')::int is distinct from v + 1 then
    raise exception '1 char must be accepted: %', r;
  end if;
  v := v + 1;

  r := public.customer_profile_set(pg_temp.h('l104'), v, pg_temp.prof('R2', null, null));
  if r ->> 'status' is distinct from 'ok' then raise exception 'a name with a digit must be accepted: %', r; end if;
  v := v + 1;

  r := public.customer_profile_set(pg_temp.h('l104'), v, pg_temp.prof('  Ana Silva  ', '+351912345678', 'PT'));
  if r ->> 'status' is distinct from 'ok' or r ->> 'name' is distinct from 'Ana Silva' or r ->> 'phone' is distinct from '+351912345678'
     or r ->> 'phoneCountry' is distinct from 'PT' or (r ->> 'version')::int is distinct from v + 1
     or not (r ?& array['version', 'name', 'phone', 'phoneCountry']) then
    raise exception 'a full profile must be stored trimmed: %', r;
  end if;
  v := v + 1;
  if (select version from public.customer_accounts where id = acct) is distinct from v then raise exception 'version must follow the answer'; end if;

  r := public.customer_profile_set(pg_temp.h('l104'), v - 1, pg_temp.prof('Old', null, null));
  if r ->> 'status' is distinct from 'conflict' or (r ->> 'version')::int is distinct from v
     or (select display_name from public.customer_accounts where id = acct) is distinct from 'Ana Silva' then
    raise exception 'a stale version must conflict with the current version and change nothing: %', r;
  end if;

  r := public.customer_account_preferences_set(pg_temp.h('l104'), 'pt', v - 1);
  if r ->> 'status' is distinct from 'conflict' or (r ->> 'version')::int is distinct from v then
    raise exception 'preferences_set with a version older than the profile must conflict: %', r;
  end if;
  r := public.customer_account_preferences_set(pg_temp.h('l104'), 'en', v);
  if r ->> 'status' is distinct from 'ok' or (r ->> 'version')::int is distinct from v + 1 then
    raise exception 'preferences_set with the current version must succeed: %', r;
  end if;
  v := v + 1;
  r := public.customer_profile_set(pg_temp.h('l104'), v - 1, pg_temp.prof('Old', null, null));
  if r ->> 'status' is distinct from 'conflict' then
    raise exception 'a profile write with a version older than preferences must conflict: %', r;
  end if;

  r := public.customer_session_get(pg_temp.h('l104'));
  if r ->> 'status' is distinct from 'ok' or r ->> 'name' is distinct from 'Ana Silva' or r ->> 'phone' is distinct from '+351912345678'
     or r ->> 'phoneCountry' is distinct from 'PT' or not (r ?& array['name', 'phone', 'phoneCountry']) then
    raise exception 'session_get must expose the profile: %', r;
  end if;

  r := public.customer_data_export(pg_temp.h('l104'));
  if r ->> 'status' is distinct from 'ok'
     or r #>> '{export,account,name}' is distinct from 'Ana Silva'
     or r #>> '{export,account,phone}' is distinct from '+351912345678'
     or r #>> '{export,account,phoneCountry}' is distinct from 'PT'
     or r #>> '{export,account,email}' is distinct from e
     or not ((r #> '{export,account}') ?& array['name', 'phone', 'phoneCountry']) then
    raise exception 'data_export must include the profile: %', r;
  end if;

  r := public.customer_profile_set(pg_temp.h('l104'), v, pg_temp.prof(null, null, null));
  if r ->> 'status' is distinct from 'ok' or not (r ?& array['name', 'phone', 'phoneCountry'])
     or r -> 'name' is distinct from 'null'::jsonb or r -> 'phone' is distinct from 'null'::jsonb
     or r -> 'phoneCountry' is distinct from 'null'::jsonb then
    raise exception 'nulls must clear the profile: %', r;
  end if;
  v := v + 1;

  r := public.customer_profile_set(pg_temp.h('l104'), v, pg_temp.prof('  ', '+351912345678', 'PT'));
  if r ->> 'status' is distinct from 'ok' or r -> 'name' is distinct from 'null'::jsonb
     or r ->> 'phone' is distinct from '+351912345678' or r ->> 'phoneCountry' is distinct from 'PT' then
    raise exception 'a blank name must clear only the name: %', r;
  end if;
  v := v + 1;

  r := public.customer_profile_set(pg_temp.h('l104'), v, pg_temp.prof('Ana', '+351912345678', 'PT'));
  if r ->> 'status' is distinct from 'ok'
     or not exists (select 1 from public.customer_accounts
                     where id = acct and display_name = 'Ana' and phone_e164 = '+351912345678' and phone_country = 'PT') then
    raise exception 'the profile must be stored before the erase: %', r;
  end if;
  r := public.customer_account_erase(pg_temp.h('l104'), e, pg_temp.h('tomb'));
  if r ->> 'status' is distinct from 'ok' or exists (select 1 from public.customer_accounts where id = acct) then
    raise exception 'erase must remove the account row with the profile: %', r;
  end if;

  begin
    insert into public.customer_accounts (email_norm, phone_e164) values ('l104-pair@example.test', '+351912345678');
    raise exception 'the pair constraint must refuse a phone without a country';
  exception when check_violation then null;
  end;
  begin
    insert into public.customer_accounts (email_norm, display_name) values ('l104-name@example.test', ' padded ');
    raise exception 'the name constraint must refuse padded names';
  exception when check_violation then null;
  end;
  foreach x in array array[E'\u200B', E'\u00A0', E'Ana\u202ESilva', E'Ana\u2028', '---'] loop
    begin
      insert into public.customer_accounts (email_norm, display_name) values ('l104-name2@example.test', x);
      raise exception 'the name constraint must refuse %', x;
    exception when check_violation then null;
    end;
  end loop;

  if has_function_privilege('anon', 'public.customer_profile_set(bytea, int, jsonb)', 'execute')
     or has_function_privilege('authenticated', 'public.customer_profile_set(bytea, int, jsonb)', 'execute')
     or not has_function_privilege('service_role', 'public.customer_profile_set(bytea, int, jsonb)', 'execute') then
    raise exception 'privileges wrong on customer_profile_set';
  end if;
  if has_function_privilege('anon', 'public.customer_session_get(bytea)', 'execute')
     or has_function_privilege('authenticated', 'public.customer_data_export(bytea)', 'execute')
     or not has_function_privilege('service_role', 'public.customer_session_get(bytea)', 'execute')
     or not has_function_privilege('service_role', 'public.customer_data_export(bytea)', 'execute') then
    raise exception 'privileges changed on the recreated functions';
  end if;
end $$;

rollback;
