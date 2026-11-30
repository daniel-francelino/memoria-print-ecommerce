-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L37.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY)
-- Needs the migrations up to 20270110000100.
begin;

create function pg_temp.expect(p_sql text, p_error text) returns void
language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlerrm like p_error || '%' then
      return;
    end if;
    raise;
  end;
  raise exception 'expected error %, got none: %', p_error, p_sql;
end $$;

create function pg_temp.as_role(p_role text) returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '', true);
  reset role;
  execute format('set local role %I', p_role);
end $$;

select pg_temp.as_role('postgres');

insert into public.legal_document_versions (kind, locale, version_label, content_hash, source_ref, published_at)
values ('terms', 'zz', 'v1', repeat('a', 64), 'secret-ref', now() - interval '2 days'),
       ('terms', 'zz', 'v2', repeat('b', 64), 'secret-ref', now() - interval '1 day'),
       ('privacy', 'zz', 'p1', repeat('c', 64), null, now());

select pg_temp.as_role('anon');
do $$
declare r jsonb;
begin
  r := public.shop_current_terms(array['zz']);
  if r ->> 'versionLabel' <> 'v2' then raise exception 'not newest terms: %', r; end if;
  if (select count(*) from jsonb_object_keys(r)) <> 3 or r ? 'content_hash' or r ? 'source_ref' then
    raise exception 'leak: %', r;
  end if;
  if public.shop_current_terms(array['qq']) <> 'null'::jsonb then raise exception 'expected null'; end if;
end $$;
select pg_temp.expect('select * from public.legal_document_versions', 'permission denied');

select pg_temp.as_role('postgres');
do $$
begin
  if has_function_privilege('public', 'public.shop_current_terms(text[])', 'execute') then
    raise exception 'public must not execute';
  end if;
  if not has_function_privilege('anon', 'public.shop_current_terms(text[])', 'execute') then
    raise exception 'anon must execute';
  end if;
end $$;

rollback;
