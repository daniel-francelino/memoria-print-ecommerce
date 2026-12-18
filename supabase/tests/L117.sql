-- Usage: docker exec -i supabase_db_memoria-print psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 < supabase/tests/L117.sql   (rolls back; ISOLATED/LOCAL DATABASE ONLY, superuser)
-- Needs migrations up to 20270223001700 and 2 active authorial products.
-- Covers shop_product_favorite_count: null below the threshold, count at and above it, unknown product, inactive product, null input and the grants.
begin;

create function pg_temp.ok(p_ok boolean, p_what text) returns void
language plpgsql as $$
begin
  if p_ok is not true then
    raise exception 'assertion failed: %', p_what;
  end if;
end $$;

create function pg_temp.fav(p_product uuid, p_n int) returns void
language plpgsql as $$
declare
  a uuid;
begin
  for i in 1 .. p_n loop
    insert into public.customer_accounts (email_norm) values ('l117-' || gen_random_uuid() || '@example.com') returning id into a;
    insert into public.customer_favorites (account_id, product_id) values (a, p_product);
  end loop;
end $$;

do $$
declare
  v uuid[];
  c text := 'public.shop_product_favorite_count(uuid)';
begin
  select array_agg(x.id order by x.id) into v from (
    select id from public.products where status = 'active' and offer = 'authorial' order by id limit 2) x;
  if cardinality(v) < 2 then
    raise exception 'needs 2 active authorial products';
  end if;

  perform pg_temp.ok(public.shop_product_favorite_count(v[1]) is null, 'zero favorites: null');
  perform pg_temp.fav(v[1], 9);
  perform pg_temp.ok(public.shop_product_favorite_count(v[1]) is null, 'nine favorites: null');
  perform pg_temp.fav(v[1], 1);
  perform pg_temp.ok(public.shop_product_favorite_count(v[1]) = 10, 'ten favorites: 10');
  perform pg_temp.fav(v[1], 3);
  perform pg_temp.ok(public.shop_product_favorite_count(v[1]) = 13, 'thirteen favorites: 13');
  perform pg_temp.ok(public.shop_product_favorite_count(v[2]) is null, 'other product is unaffected');
  perform pg_temp.ok(public.shop_product_favorite_count(gen_random_uuid()) is null, 'unknown product: null');
  perform pg_temp.ok(public.shop_product_favorite_count(null) is null, 'null input: null');

  perform set_config('session_replication_role', 'replica', true);
  update public.products set status = 'draft' where id = v[1];
  perform set_config('session_replication_role', 'origin', true);
  perform pg_temp.ok(public.shop_product_favorite_count(v[1]) is null, 'inactive product: null');

  perform pg_temp.ok(has_function_privilege('service_role', c, 'execute'), 'service_role can execute');
  perform pg_temp.ok(not has_function_privilege('anon', c, 'execute'), 'anon cannot execute');
  perform pg_temp.ok(not has_function_privilege('authenticated', c, 'execute'), 'authenticated cannot execute');
  perform pg_temp.ok(not has_function_privilege('public', c, 'execute'), 'public cannot execute');
  perform pg_temp.ok((select prosecdef and proconfig is not null from pg_proc where oid = c::regprocedure), 'security definer with a pinned search_path');
  perform pg_temp.ok(exists (select 1 from pg_indexes where indexname = 'customer_favorites_product_idx'), 'product index exists');
end $$;

rollback;
