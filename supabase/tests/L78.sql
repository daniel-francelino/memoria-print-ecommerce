-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L78.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY, superuser)
-- Needs migrations up to 20270203000500. NOT executed yet.
begin;

create function pg_temp.as_role(p_role text) returns void
language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '', true);
  execute format('set local role %I', p_role);
end $$;

do $$
declare
  v jsonb;
  v_active int;
  v_row jsonb;
begin
  perform pg_temp.as_role('anon');
  v := public.shop_currencies_public();
  if jsonb_typeof(v) <> 'array' then
    raise exception 'L78: not an array';
  end if;
  reset role;
  select count(*) into v_active from public.currencies where active;
  if jsonb_array_length(v) <> v_active then
    raise exception 'L78: length % differs from active currencies %', jsonb_array_length(v), v_active;
  end if;
  for v_row in select * from jsonb_array_elements(v) loop
    if (select array_agg(k order by k) from jsonb_object_keys(v_row) k) <> array['code', 'exponent', 'name'] then
      raise exception 'L78: unexpected keys in %', v_row;
    end if;
    if not exists (select 1 from public.currencies c where c.code::text = v_row ->> 'code' and c.active) then
      raise exception 'L78: inactive or unknown currency listed %', v_row;
    end if;
  end loop;

  update public.currencies set active = false where code = 'EUR';
  perform pg_temp.as_role('anon');
  if public.shop_currencies_public() <> '[]'::jsonb then
    raise exception 'L78: inactive EUR still listed';
  end if;

  perform pg_temp.as_role('authenticated');
  perform public.shop_currencies_public();

  reset role;
  if has_function_privilege('public', 'public.shop_currencies_public()', 'execute') then
    raise exception 'L78: public can execute';
  end if;
  if (select not p.prosecdef or p.provolatile <> 's' from pg_proc p where p.oid = 'public.shop_currencies_public()'::regprocedure) then
    raise exception 'L78: must be stable security definer';
  end if;
end $$;

rollback;
