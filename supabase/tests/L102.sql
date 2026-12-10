-- Usage: docker exec -i supabase_db_memoria-print psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 < supabase/tests/L102.sql   (rolls back; ISOLATED/LOCAL DATABASE ONLY, superuser)
-- Needs migrations up to 20270213000400 and at least one draft and one archived authorial product.
-- Covers customer_favorites_list: unbuyable favorites stay in the list as {productId, available:false} with no name, price or variants;
-- order is newest first; unknown or invalid session answers none; null market answers invalid; removal still works.
begin;

create function pg_temp.h(p_text text) returns bytea
language sql as $$ select sha256(convert_to(p_text, 'UTF8')) $$;

do $$
declare
  pt uuid := (select id from public.markets where country_code = 'PT' order by id limit 1);
  draft uuid := (select id from public.products where status = 'draft' and offer = 'authorial' order by id limit 1);
  archived uuid := (select id from public.products where status = 'archived' and offer = 'authorial' order by id limit 1);
  acct uuid := gen_random_uuid();
  r jsonb;
  item jsonb;
begin
  if pt is null or draft is null or archived is null then
    raise exception 'needs the PT market and a draft and an archived authorial product';
  end if;
  insert into public.customer_accounts (id, email_norm) values (acct, 'l102@example.test');
  insert into public.customer_sessions (account_id, token_hash, method, idle_expires_at, expires_at)
  values (acct, pg_temp.h('l102'), 'email_code', now() + interval '1 day', now() + interval '1 day');
  insert into public.customer_favorites (account_id, product_id, created_at)
  values (acct, draft, now() - interval '1 hour'), (acct, archived, now());

  r := public.customer_favorites_list(pg_temp.h('l102'), pt);
  if r ->> 'status' <> 'ok' or jsonb_array_length(r -> 'items') <> 2 then
    raise exception 'both unavailable favorites must be listed: %', r;
  end if;
  if (r -> 'items' -> 0 ->> 'productId')::uuid <> archived or (r -> 'items' -> 1 ->> 'productId')::uuid <> draft then
    raise exception 'newest first: %', r;
  end if;
  for item in select jsonb_array_elements(r -> 'items') loop
    if item <> jsonb_build_object('productId', item ->> 'productId', 'available', false) then
      raise exception 'unavailable entry must expose only id and flag: %', item;
    end if;
  end loop;

  if public.customer_favorites_list(pg_temp.h('nope'), pt) ->> 'status' <> 'none' then
    raise exception 'unknown session must answer none';
  end if;
  if public.customer_favorites_list(pg_temp.h('l102'), null) ->> 'status' <> 'invalid' then
    raise exception 'null market must answer invalid';
  end if;

  perform public.customer_favorites_set(pg_temp.h('l102'), draft, false);
  r := public.customer_favorites_list(pg_temp.h('l102'), pt);
  if jsonb_array_length(r -> 'items') <> 1 or (r -> 'items' -> 0 ->> 'productId')::uuid <> archived then
    raise exception 'removing an unavailable favorite must work: %', r;
  end if;
end $$;

rollback;
