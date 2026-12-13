-- Usage: docker exec -i supabase_db_memoria-print psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 < supabase/tests/L98.sql   (rolls back; ISOLATED/LOCAL DATABASE ONLY, superuser)
-- Needs migrations up to 20270212000100, the seeded PT and GB markets, the gelato provider and 5 active authorial variations.
-- Covers shop_cart_claim: adopt, merge, quantity cap, line cap, different market, unavailable and re-priced lines, idempotency,
-- other-account cart, handles converging, expired carts, the unique index, the guard trigger, the handle cap and the grants.
begin;

create function pg_temp.ok(p_ok boolean, p_what text) returns void
language plpgsql as $$
begin
  if p_ok is not true then
    raise exception 'assertion failed: %', p_what;
  end if;
end $$;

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

create function pg_temp.h(p_n int) returns bytea
language sql immutable as $$
  select decode(lpad(to_hex(p_n), 2, '0') || repeat('a7', 31), 'hex')
$$;

create function pg_temp.mk(p_variant uuid, p_uid text) returns void
language plpgsql as $$
declare
  l uuid;
begin
  insert into public.pod_variant_links (variant_id, provider, product_uid, status, verified_by, verified_at)
  values (p_variant, 'gelato', p_uid, 'verified', gen_random_uuid(), now())
  returning id into l;
  insert into public.pod_variant_destinations
    (link_id, country_code, status, fulfillment_country, evidence, verified_by, verified_at)
  values (l, 'PT', 'verified', 'PT', 'evidence', gen_random_uuid(), now());
  insert into public.pod_cost_quotes
    (link_id, variant_id, provider, product_uid, country_code, currency, product_cents, shipping_cents,
     quoted_at, environment, source)
  values (l, p_variant, 'gelato', p_uid, 'PT', 'EUR', 1000, 500, now() - interval '1 minute', 'production', 'provider');
end $$;

create function pg_temp.price(p_market uuid, p_variant uuid, p_cents int) returns void
language plpgsql as $$
begin
  perform set_config('session_replication_role', 'replica', true);
  insert into public.market_variant_prices (market_id, variant_id, currency, price_cents, state, activated_at)
  values (p_market, p_variant, 'EUR', p_cents, 'active', now() - interval '10 days');
  perform set_config('session_replication_role', 'origin', true);
end $$;

create function pg_temp.account(p_n int) returns uuid
language plpgsql as $$
declare
  v uuid;
begin
  insert into public.customer_accounts (email_norm) values ('l98-' || p_n || '@example.com') returning id into v;
  insert into public.customer_sessions (account_id, token_hash, method, idle_expires_at, expires_at)
  values (v, pg_temp.h(200 + p_n), 'email_code', now() + interval '1 day', now() + interval '2 days');
  return v;
end $$;

create function pg_temp.cart(p_n int, p_market uuid, p_country text, p_lines jsonb, p_age interval default interval '0') returns uuid
language plpgsql as $$
declare
  v uuid;
  r jsonb;
begin
  insert into public.shop_carts (token_hash, market_id, country_code, expires_at, created_at)
  values (pg_temp.h(p_n), p_market, p_country, now() + interval '30 days' - p_age, now() - p_age - interval '1 day')
  returning id into v;
  for r in select * from jsonb_array_elements(p_lines) loop
    insert into public.shop_cart_items (cart_id, variant_id, quantity, added_price_cents, added_price_revision)
    values (v, (r->>0)::uuid, (r->>1)::int, 1, 1);
  end loop;
  return v;
end $$;

create function pg_temp.claim(p_cart int, p_account int, p_new int default null) returns jsonb
language sql as $$
  select public.shop_cart_claim(case when p_cart is null then null else pg_temp.h(p_cart) end, pg_temp.h(200 + p_account),
                                case when p_new is null then null else pg_temp.h(p_new) end)
$$;

create function pg_temp.qty(p_cart uuid, p_variant uuid) returns int
language sql as $$
  select quantity from public.shop_cart_items where cart_id = p_cart and variant_id = p_variant
$$;

create function pg_temp.lines(p_cart uuid) returns int
language sql as $$
  select count(*)::int from public.shop_cart_items where cart_id = p_cart
$$;

create function pg_temp.owner(p_hash bytea) returns uuid
language plpgsql as $$
declare
  c public.shop_carts;
begin
  c := public.shop_cart_load(p_hash);
  return c.id;
exception when others then
  if sqlerrm = 'cart_not_found' then
    return null;
  end if;
  raise;
end $$;

do $$
declare
  pt uuid := (select id from public.markets where country_code = 'PT');
  gb uuid := (select id from public.markets where country_code = 'GB');
  v uuid[];
  a1 uuid; a2 uuid; a3 uuid; a4 uuid; a5 uuid; a6 uuid; a7 uuid; a8 uuid; a9 uuid;
  g uuid; ac uuid; sv uuid;
  got jsonb;
  rev int;
  i int;
begin
  select array_agg(x.id order by x.id) into v from (
    select pv.id from public.product_variants pv join public.products pr on pr.id = pv.product_id
     where pv.status = 'active' and pr.status = 'active' and pr.offer = 'authorial' order by pv.id limit 5) x;
  if pt is null or gb is null or cardinality(v) < 5 then
    raise exception 'needs PT and GB markets and 5 active authorial variations';
  end if;

  perform set_config('session_replication_role', 'replica', true);
  update public.product_variants set supply = 'external' where id = any (v);
  perform set_config('session_replication_role', 'origin', true);
  update public.pod_providers set active = true, environment = 'production' where code = 'gelato';
  update public.payment_method_catalog set fee_bps = 150, fee_fixed_cents = 25, fee_currency = 'EUR' where code = 'card';
  update public.currencies set active = true where code = 'GBP';
  update public.markets
     set tax_mode = 'not_collected', duty_mode = 'dap', shipping_mode = 'quoted', offers = '{authorial}',
         state = 'pilot', locales = '{pt-BR}', default_locale = 'pt-BR'
   where id = pt;
  update public.shop_margin_floors set min_cents = 352 where currency = 'EUR';
  insert into public.market_payment_methods (market_id, method, enabled) values (pt, 'card', true);
  update public.shop_settings set max_quantity_per_item = 10, max_cart_lines = 20;
  for i in 1 .. 4 loop
    perform pg_temp.mk(v[i], 'uid-l98-' || i);
    perform pg_temp.price(pt, v[i], 2000 + i * 100);
  end loop;
  perform pg_temp.ok(public.shop_variant_public_price(v[1], pt, 'EUR') = 2100, 'fixture: variation 1 is priced');
  perform pg_temp.ok(public.shop_variant_public_price(v[4], pt, 'EUR') = 2400, 'fixture: variation 4 is priced');
  perform pg_temp.ok(public.shop_variant_public_price(v[5], pt, 'EUR') is null, 'fixture: variation 5 is not priced');

  perform pg_temp.expect($q$select public.shop_cart_claim(null, null, null)$q$, 'account_required');
  perform pg_temp.expect($q$select public.shop_cart_claim(decode(repeat('01', 32), 'hex'), decode(repeat('02', 32), 'hex'), null)$q$, 'account_required');
  a1 := pg_temp.account(1);
  perform pg_temp.expect($q$select pg_temp.claim(1, 1)$q$, 'cart_not_found');
  update public.customer_sessions set revoked_at = now() where account_id = a1;
  perform pg_temp.expect($q$select pg_temp.claim(1, 1)$q$, 'account_required');
  delete from public.customer_accounts where id = a1;

  -- adopt: guest cart with lines and no account cart; stale added prices are rewritten and an unavailable line is dropped
  a1 := pg_temp.account(1);
  g := pg_temp.cart(1, pt, 'PT', jsonb_build_array(jsonb_build_array(v[1], 2), jsonb_build_array(v[2], 1), jsonb_build_array(v[5], 1)));
  got := pg_temp.claim(1, 1);
  perform pg_temp.ok((got->>'merged')::int = 0 and (got->>'dropped')::int = 1, 'adopt: counters (one unavailable line dropped)');
  perform pg_temp.ok(jsonb_array_length(got->'items') = 2, 'adopt: two lines remain');
  perform pg_temp.ok((select account_id from public.shop_carts where id = g) = a1, 'adopt: guest cart now belongs to the account');
  perform pg_temp.ok((select added_price_cents from public.shop_cart_items where cart_id = g and variant_id = v[1]) = 2100, 're-priced: added price rewritten');
  perform pg_temp.ok((select added_price_revision from public.shop_cart_items where cart_id = g and variant_id = v[1])
                     = (select version from public.market_variant_prices where market_id = pt and variant_id = v[1] and state = 'active'), 're-priced: revision rewritten');
  perform pg_temp.ok(pg_temp.qty(g, v[5]) is null, 'unavailable line dropped');
  perform pg_temp.ok(pg_temp.owner(pg_temp.h(1)) = g, 'adopt: cookie token still resolves');

  -- idempotent: second call changes nothing
  select revision into rev from public.shop_carts where id = g;
  got := pg_temp.claim(1, 1);
  perform pg_temp.ok((got->>'merged')::int = 0 and (got->>'dropped')::int = 0 and jsonb_array_length(got->'items') = 2, 'idempotent: same cart, zero counters');
  perform pg_temp.ok((select revision from public.shop_carts where id = g) = rev, 'idempotent: revision untouched');
  got := pg_temp.claim(1, 1, 99);
  perform pg_temp.ok((select count(*) from public.shop_cart_handles) = 0, 'idempotent: no handle added when the cookie cart is already the account cart');

  -- no cookie cart and an account cart: new token becomes a handle
  got := pg_temp.claim(null, 1, 90);
  perform pg_temp.ok(jsonb_array_length(got->'items') = 2, 'attach: account cart returned');
  perform pg_temp.ok(pg_temp.owner(pg_temp.h(90)) = g, 'attach: new token resolves to the account cart');
  got := pg_temp.claim(null, 1, 90);
  perform pg_temp.ok((select count(*) from public.shop_cart_handles where cart_id = g) = 1, 'attach: repeating does not duplicate the handle');
  perform pg_temp.expect($q$select pg_temp.claim(null, 1, null)$q$, 'cart_token_invalid');
  delete from public.customer_accounts where id = a1;
  perform pg_temp.ok(not exists (select 1 from public.shop_carts where id = g), 'erasure: account cart cascades');
  perform pg_temp.ok((select count(*) from public.shop_cart_handles) = 0, 'erasure: handles cascade');

  -- merge in the same market: quantities summed, account-only lines carried over, account cart removed, its token kept as a handle
  a2 := pg_temp.account(2);
  ac := pg_temp.cart(10, pt, 'PT', jsonb_build_array(jsonb_build_array(v[1], 3), jsonb_build_array(v[2], 2)));
  update public.shop_carts set account_id = a2 where id = ac;
  g := pg_temp.cart(11, pt, 'PT', jsonb_build_array(jsonb_build_array(v[1], 4), jsonb_build_array(v[3], 1)));
  got := pg_temp.claim(11, 2);
  perform pg_temp.ok((got->>'merged')::int = 2 and (got->>'dropped')::int = 0, 'merge: counters');
  perform pg_temp.ok(pg_temp.qty(g, v[1]) = 7 and pg_temp.qty(g, v[2]) = 2 and pg_temp.qty(g, v[3]) = 1, 'merge: quantities summed, lines carried over');
  perform pg_temp.ok((select account_id from public.shop_carts where id = g) = a2, 'merge: guest cart is the survivor');
  perform pg_temp.ok(not exists (select 1 from public.shop_carts where id = ac), 'merge: account cart deleted');
  perform pg_temp.ok(pg_temp.owner(pg_temp.h(10)) = g and pg_temp.owner(pg_temp.h(11)) = g, 'merge: both tokens resolve to the survivor');
  perform pg_temp.ok((select added_price_cents from public.shop_cart_items where cart_id = g and variant_id = v[2]) = 2200, 'merge: carried line re-priced');
  got := pg_temp.claim(10, 2);
  perform pg_temp.ok((got->>'merged')::int = 0 and (got->>'dropped')::int = 0, 'merge: claiming through the old token is a no-op');

  -- quantity cap
  a3 := pg_temp.account(3);
  ac := pg_temp.cart(20, pt, 'PT', jsonb_build_array(jsonb_build_array(v[1], 8), jsonb_build_array(v[2], 3)));
  update public.shop_carts set account_id = a3 where id = ac;
  g := pg_temp.cart(21, pt, 'PT', jsonb_build_array(jsonb_build_array(v[1], 5)));
  got := pg_temp.claim(21, 3);
  perform pg_temp.ok(pg_temp.qty(g, v[1]) = 10, 'cap: quantity limited to max_quantity_per_item');
  perform pg_temp.ok((got->>'dropped')::int = 0 and (got->>'merged')::int = 2 and (got->>'capped')::int = 1, 'cap: truncated lines counted as capped, not dropped');

  -- line cap
  a4 := pg_temp.account(4);
  ac := pg_temp.cart(30, pt, 'PT', jsonb_build_array(jsonb_build_array(v[1], 1), jsonb_build_array(v[3], 1), jsonb_build_array(v[4], 1)));
  update public.shop_carts set account_id = a4 where id = ac;
  g := pg_temp.cart(31, pt, 'PT', jsonb_build_array(jsonb_build_array(v[1], 1), jsonb_build_array(v[2], 1)));
  update public.shop_settings set max_cart_lines = 2;
  got := pg_temp.claim(31, 4);
  perform pg_temp.ok(pg_temp.lines(g) = 2, 'line cap: survivor never exceeds max_cart_lines');
  perform pg_temp.ok(pg_temp.qty(g, v[1]) = 2, 'line cap: an existing line still sums');
  perform pg_temp.ok((got->>'dropped')::int = 2 and (got->>'merged')::int = 1, 'line cap: overflow lines dropped');
  update public.shop_settings set max_cart_lines = 20;

  -- different market: the account lines are dropped, the guest cart keeps its market and lines
  a5 := pg_temp.account(5);
  ac := pg_temp.cart(40, gb, 'GB', jsonb_build_array(jsonb_build_array(v[1], 1), jsonb_build_array(v[2], 1), jsonb_build_array(v[3], 1)));
  update public.shop_carts set account_id = a5 where id = ac;
  g := pg_temp.cart(41, pt, 'PT', jsonb_build_array(jsonb_build_array(v[4], 2)));
  got := pg_temp.claim(41, 5);
  perform pg_temp.ok((got->>'dropped')::int = 3 and (got->>'merged')::int = 0, 'market: account lines dropped');
  perform pg_temp.ok(pg_temp.lines(g) = 1 and pg_temp.qty(g, v[4]) = 2 and (got->>'marketId')::uuid = pt, 'market: guest cart kept as is');
  perform pg_temp.ok(not exists (select 1 from public.shop_carts where id = ac), 'market: account cart deleted');

  -- empty guest cart: the account cart survives and the guest token becomes its handle
  a6 := pg_temp.account(6);
  ac := pg_temp.cart(50, pt, 'PT', jsonb_build_array(jsonb_build_array(v[1], 2)));
  update public.shop_carts set account_id = a6 where id = ac;
  g := pg_temp.cart(51, gb, 'GB', '[]'::jsonb);
  got := pg_temp.claim(51, 6);
  perform pg_temp.ok((got->>'marketId')::uuid = pt and jsonb_array_length(got->'items') = 1, 'empty guest: account cart returned');
  perform pg_temp.ok(not exists (select 1 from public.shop_carts where id = g), 'empty guest: guest cart deleted');
  perform pg_temp.ok(pg_temp.owner(pg_temp.h(51)) = ac and pg_temp.owner(pg_temp.h(50)) = ac, 'empty guest: both tokens resolve to the account cart');

  -- other-account cart is ignored
  a7 := pg_temp.account(7);
  a8 := pg_temp.account(8);
  g := pg_temp.cart(60, pt, 'PT', jsonb_build_array(jsonb_build_array(v[1], 1)));
  perform pg_temp.claim(60, 7);
  perform pg_temp.expect($q$select pg_temp.claim(60, 8, 61)$q$, 'cart_not_found');
  perform pg_temp.ok((select account_id from public.shop_carts where id = g) = a7, 'other account: ownership unchanged');
  perform pg_temp.ok(pg_temp.qty(g, v[1]) = 1, 'other account: lines unchanged');
  ac := pg_temp.cart(62, pt, 'PT', jsonb_build_array(jsonb_build_array(v[2], 4)));
  update public.shop_carts set account_id = a8 where id = ac;
  got := pg_temp.claim(60, 8, 63);
  perform pg_temp.ok(jsonb_array_length(got->'items') = 1 and pg_temp.qty(ac, v[2]) = 4, 'other account: own cart returned, foreign cart not merged');
  perform pg_temp.ok((select account_id from public.shop_carts where id = g) = a7 and pg_temp.qty(g, v[1]) = 1, 'other account: foreign cart untouched');
  perform pg_temp.ok(pg_temp.owner(pg_temp.h(63)) = ac, 'other account: new token attached to the own cart');
  perform pg_temp.ok(not exists (select 1 from public.shop_cart_handles where cart_id = g), 'other account: foreign cart got no handle');

  -- two devices converge on one cart
  a9 := pg_temp.account(9);
  g := pg_temp.cart(70, pt, 'PT', jsonb_build_array(jsonb_build_array(v[1], 1)));
  perform pg_temp.claim(70, 9);
  sv := pg_temp.cart(71, pt, 'PT', jsonb_build_array(jsonb_build_array(v[2], 1)));
  got := pg_temp.claim(71, 9);
  perform pg_temp.ok(pg_temp.owner(pg_temp.h(70)) = sv and pg_temp.owner(pg_temp.h(71)) = sv, 'converge: both device tokens resolve to one cart');
  perform pg_temp.ok(pg_temp.qty(sv, v[1]) = 1 and pg_temp.qty(sv, v[2]) = 1, 'converge: lines combined');
  perform pg_temp.ok((select count(*) from public.shop_carts where account_id = a9) = 1, 'converge: one cart per account');
  update public.shop_carts set expires_at = now() + interval '1 day' where id = sv;
  got := pg_temp.claim(70, 9);
  perform pg_temp.ok(jsonb_array_length(got->'items') = 2, 'converge: claim through the first device token is a no-op');
  perform public.shop_cart_add(pg_temp.h(70), pt, v[3], 1);
  perform pg_temp.ok(pg_temp.qty(sv, v[3]) = 1, 'converge: ordinary cart functions work through a handle');

  -- expired carts
  delete from public.customer_accounts where id in (a1, a2, a3, a4, a5, a6, a7, a8, a9);
  a1 := pg_temp.account(1);
  g := pg_temp.cart(80, pt, 'PT', jsonb_build_array(jsonb_build_array(v[1], 1)), interval '40 days');
  perform pg_temp.expect($q$select pg_temp.claim(80, 1, 81)$q$, 'cart_not_found');
  perform pg_temp.ok(not exists (select 1 from public.shop_carts where id = g and account_id is not null), 'expired guest cart is not adopted');
  ac := pg_temp.cart(82, pt, 'PT', jsonb_build_array(jsonb_build_array(v[2], 1)), interval '40 days');
  update public.shop_carts set account_id = a1 where id = ac;
  g := pg_temp.cart(83, pt, 'PT', jsonb_build_array(jsonb_build_array(v[1], 1)));
  got := pg_temp.claim(83, 1);
  perform pg_temp.ok(pg_temp.qty(g, v[1]) = 1 and pg_temp.lines(g) = 1 and (got->>'merged')::int = 0, 'expired account cart is not merged');
  perform pg_temp.ok(not exists (select 1 from public.shop_carts where id = ac), 'expired account cart is removed');
  perform pg_temp.ok((select account_id from public.shop_carts where id = g) = a1, 'guest cart adopted after the expired cart was removed');

  -- unique index and guard trigger
  a2 := pg_temp.account(2);
  ac := pg_temp.cart(90, pt, 'PT', '[]'::jsonb);
  g := pg_temp.cart(91, pt, 'PT', '[]'::jsonb);
  update public.shop_carts set account_id = a2 where id = ac;
  perform pg_temp.expect(format('update public.shop_carts set account_id = %L where id = %L', a2, g), 'duplicate key');
  perform pg_temp.expect(format('update public.shop_carts set account_id = null where id = %L', ac), 'cart_immutable');
  perform pg_temp.expect(format('update public.shop_carts set account_id = %L where id = %L', a1, ac), 'cart_immutable');
  perform pg_temp.expect(format('update public.shop_carts set token_hash = %L where id = %L', pg_temp.h(92), ac), 'cart_immutable');
  perform pg_temp.expect(format('insert into public.shop_cart_handles (token_hash, cart_id) values (%L, %L)', pg_temp.h(90), g), 'cart_token_conflict');
  perform pg_temp.expect(format('insert into public.shop_carts (token_hash, market_id, country_code, expires_at) values (%L, %L, %L, now() + interval ''1 day'')', pg_temp.h(90), pt, 'PT'), 'duplicate key');
  insert into public.shop_cart_handles (token_hash, cart_id) values (pg_temp.h(150), g);
  perform pg_temp.expect(format('insert into public.shop_carts (token_hash, market_id, country_code, expires_at) values (%L, %L, %L, now() + interval ''1 day'')', pg_temp.h(150), pt, 'PT'), 'cart_token_conflict');

  -- handle cap
  for i in 1 .. 19 loop
    insert into public.shop_cart_handles (token_hash, cart_id) values (decode(lpad(to_hex(i), 2, '0') || repeat('c1', 31), 'hex'), g);
  end loop;
  perform pg_temp.expect(format('insert into public.shop_cart_handles (token_hash, cart_id) values (%L, %L)', decode(repeat('d1', 32), 'hex'), g), 'cart_handle_limit');

  -- grants and RLS
  perform pg_temp.ok(has_function_privilege('service_role', 'public.shop_cart_claim(bytea, bytea, bytea)', 'execute'), 'service_role can claim');
  perform pg_temp.ok(not has_function_privilege('anon', 'public.shop_cart_claim(bytea, bytea, bytea)', 'execute'), 'anon cannot claim');
  perform pg_temp.ok(not has_function_privilege('authenticated', 'public.shop_cart_claim(bytea, bytea, bytea)', 'execute'), 'authenticated cannot claim');
  perform pg_temp.ok(not has_function_privilege('public', 'public.shop_cart_claim(bytea, bytea, bytea)', 'execute'), 'public cannot claim');
  perform pg_temp.ok(not has_table_privilege('anon', 'public.shop_cart_handles', 'select')
                     and not has_table_privilege('authenticated', 'public.shop_cart_handles', 'select')
                     and not has_table_privilege('service_role', 'public.shop_cart_handles', 'select'), 'handles table has no grants');
  perform pg_temp.ok((select relrowsecurity from pg_class where oid = 'public.shop_cart_handles'::regclass), 'handles table has RLS on');
  perform pg_temp.ok((select prosecdef and proconfig is not null from pg_proc where oid = 'public.shop_cart_claim(bytea, bytea, bytea)'::regprocedure), 'claim is security definer with a pinned search_path');
end $$;

rollback;
