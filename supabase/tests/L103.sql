-- Usage: docker exec -i supabase_db_memoria-print psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 < supabase/tests/L103.sql   (rolls back; ISOLATED/LOCAL DATABASE ONLY, superuser)
-- Needs migrations up to 20270213000500 and at least one active currency.
-- Covers customer_account_currency_set: stores an active currency, refuses unknown/inactive/malformed codes, no session answers none,
-- the version is not bumped, and only service_role may execute it.
begin;

create function pg_temp.h(p_text text) returns bytea
language sql as $$ select sha256(convert_to(p_text, 'UTF8')) $$;

do $$
declare
  active_code text := (select code::text from public.currencies where active order by code limit 1);
  acct uuid := gen_random_uuid();
  v0 int;
  r jsonb;
begin
  if active_code is null then
    raise exception 'needs an active currency';
  end if;
  insert into public.customer_accounts (id, email_norm) values (acct, 'l103@example.test');
  insert into public.customer_sessions (account_id, token_hash, method, idle_expires_at, expires_at)
  values (acct, pg_temp.h('l103'), 'email_code', now() + interval '1 day', now() + interval '1 day');
  v0 := (select version from public.customer_accounts where id = acct);

  r := public.customer_account_currency_set(pg_temp.h('l103'), active_code);
  if r ->> 'status' <> 'ok' or (select currency from public.customer_accounts where id = acct) is distinct from active_code then
    raise exception 'an active currency must be stored: %', r;
  end if;
  if (select version from public.customer_accounts where id = acct) <> v0 then
    raise exception 'the version must not change';
  end if;

  foreach active_code in array array['ZZZ', 'eur', 'EURO', ''] loop
    r := public.customer_account_currency_set(pg_temp.h('l103'), active_code);
    if r ->> 'status' <> 'invalid' then
      raise exception '% must be refused: %', active_code, r;
    end if;
  end loop;
  if public.customer_account_currency_set(pg_temp.h('l103'), null) ->> 'status' <> 'invalid' then
    raise exception 'null must be refused';
  end if;

  if public.customer_account_currency_set(pg_temp.h('nope'), 'EUR') ->> 'status' <> 'none' then
    raise exception 'an unknown session must answer none';
  end if;

  if has_function_privilege('anon', 'public.customer_account_currency_set(bytea, text)', 'execute')
     or has_function_privilege('authenticated', 'public.customer_account_currency_set(bytea, text)', 'execute')
     or not has_function_privilege('service_role', 'public.customer_account_currency_set(bytea, text)', 'execute') then
    raise exception 'privileges wrong on customer_account_currency_set';
  end if;
end $$;

rollback;
