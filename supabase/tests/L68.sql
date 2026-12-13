-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L68.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY)
-- Needs the migrations up to 20270202000500 and the seeded PT market.
begin;
alter table public.shop_checkouts disable trigger shop_checkouts_a_account_trg;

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

create function pg_temp.owner() returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '', true);
  reset role;
end $$;

create function pg_temp.h(p_text text) returns bytea
language sql as $$ select sha256(convert_to(p_text, 'UTF8')) $$;

create function pg_temp.login(p_email text, p_code text, p_token text, p_ip text) returns jsonb
language plpgsql as $$
declare
  r jsonb;
begin
  perform pg_temp.owner();
  update public.customer_login_codes set created_at = created_at - interval '2 minutes' where email_norm = p_email;
  r := public.customer_login_request(p_email, 'login', pg_temp.h(p_code), 'pt', pg_temp.h(p_ip));
  if r ->> 'status' <> 'stored' then
    raise exception 'request not stored: %', r;
  end if;
  return public.customer_login_verify(p_email, 'login', pg_temp.h(p_code), pg_temp.h(p_token), 'Chrome on Windows', 'PT',
                                      pg_temp.h(p_ip), null);
end $$;

create function pg_temp.seed_order(p_email text, p_key text, p_created timestamptz) returns text
language plpgsql as $$
declare
  pt uuid := (select id from public.markets where country_code = 'PT');
  var uuid := (select id from public.product_variants limit 1);
  terms uuid;
  o uuid;
  num text;
begin
  select id into terms from public.legal_document_versions where kind = 'terms' and locale = 'pt-BR' and version_label = 'l68-v1';
  if terms is null then
    insert into public.legal_document_versions (kind, locale, version_label, content_hash)
    values ('terms', 'pt-BR', 'l68-v1', repeat('b', 64)) returning id into terms;
  end if;
  insert into public.orders (channel, created_at) values ('site', p_created) returning id, number into o, num;
  insert into public.order_items (order_id, line_no, variant_id, sku, product_name, description, offer, supply, unit_price_cents, quantity)
  values (o, 1, var, 'SECRET', 'Print A', 'd', 'authorial', 'stock', 1000, 2);
  insert into public.shop_checkouts
    (market_id, currency, lines, subtotal_cents, shipping_cents, tax_cents, tax_included, total_cents, ship_to,
     customer_email, customer_name, locale, terms_version_id, terms_accepted_at, idempotency_key, expires_at)
  values (pt, 'EUR',
          jsonb_build_array(jsonb_build_object('variantId', gen_random_uuid(), 'sku', 'SECRET', 'name', 'Print A', 'unitCents', 1000,
            'quantity', 2, 'lineCents', 2000, 'priceRowId', gen_random_uuid(), 'priceRevision', 1)),
          2000, 0, 0, true, 2000, '{"name":"Ana","line1":"Rua 1","city":"Lisboa","postalCode":"1000-001","country":"PT"}',
          p_email, 'Ana', 'pt-BR', terms, now(), p_key, now() + interval '31 minutes');
  update public.shop_checkouts set state = 'expired' where idempotency_key = p_key;
  update public.shop_checkouts set state = 'paid', paid_at = now(), order_id = o where idempotency_key = p_key;
  return num;
end $$;

do $$
declare
  pt uuid := (select id from public.markets where country_code = 'PT');
  ana constant text := 'ana@example.pt';
  bia constant text := 'bia@example.pt';
  n1 text;
  n2 text;
  n3 text;
  nb text;
  got jsonb;
  page2 jsonb;
  ver int;
begin
  if pt is null then raise exception 'needs the seeded PT market'; end if;
  if not exists (select 1 from public.product_variants) then raise exception 'needs one variant'; end if;
  update public.markets set state = 'pilot' where id = pt;

  n1 := pg_temp.seed_order('Ana@Example.pt', 'l68-k1', now() - interval '3 hours');
  n2 := pg_temp.seed_order('ana@example.pt', 'l68-k2', now() - interval '2 hours');
  n3 := pg_temp.seed_order('ANA@example.pt', 'l68-k3', now() - interval '1 hour');
  nb := pg_temp.seed_order(bia, 'l68-k4', now());

  -- privileges
  perform pg_temp.as_role('anon');
  perform pg_temp.expect('select public.customer_orders_list(null, null, 5)', 'permission denied');
  perform pg_temp.expect('select public.customer_order_get(null, ''x'')', 'permission denied');
  perform pg_temp.expect('select public.customer_account_preferences_set(null, ''pt'', 1)', 'permission denied');
  perform pg_temp.as_role('authenticated');
  perform pg_temp.expect('select public.customer_orders_list(null, null, 5)', 'permission denied');
  perform pg_temp.expect('select public.customer_order_get(null, ''x'')', 'permission denied');
  perform pg_temp.expect('select public.customer_account_preferences_set(null, ''pt'', 1)', 'permission denied');
  perform pg_temp.as_role('service_role');
  perform pg_temp.expect('select public.customer_session_account(null)', 'permission denied');
  perform pg_temp.owner();

  -- sessions
  got := pg_temp.login(ana, '111111', 'tok-ana', 'ip1');
  if got ->> 'status' <> 'ok' then raise exception 'ana login failed: %', got; end if;
  got := pg_temp.login(bia, '222222', 'tok-bia', 'ip2');
  if got ->> 'status' <> 'ok' then raise exception 'bia login failed: %', got; end if;

  perform pg_temp.as_role('service_role');

  -- no or unknown session
  got := public.customer_orders_list(pg_temp.h('nope'), null, 5);
  if got <> '{"status":"none"}' then raise exception 'unknown session must answer none: %', got; end if;
  got := public.customer_orders_list(null, null, 5);
  if got <> '{"status":"none"}' then raise exception 'null token must answer none: %', got; end if;
  got := public.customer_order_get(pg_temp.h('nope'), n1);
  if got <> '{"status":"none"}' then raise exception 'unknown session must not read orders: %', got; end if;

  -- list: own orders only, newest first, case-insensitive e-mail, summary shape
  got := public.customer_orders_list(pg_temp.h('tok-ana'), null, 10);
  if got ->> 'status' <> 'ok' or jsonb_array_length(got -> 'items') <> 3 or got -> 'next' <> 'null'::jsonb then
    raise exception 'ana must see exactly her 3 orders: %', got;
  end if;
  if got -> 'items' -> 0 ->> 'code' <> (select public_code from public.orders where number = n3) or got -> 'items' -> 2 ->> 'code' <> (select public_code from public.orders where number = n1) then
    raise exception 'orders must be newest first: %', got;
  end if;
  if (select array_agg(k order by k) from jsonb_object_keys(got -> 'items' -> 0) k)
     <> array['code', 'createdAt', 'currency', 'itemCount', 'items', 'shipToName', 'stage', 'status', 'totalCents'] then
    raise exception 'summary must expose only the documented fields: %', got -> 'items' -> 0;
  end if;
  if (got -> 'items' -> 0 ->> 'totalCents')::int <> 2000 or (got -> 'items' -> 0 ->> 'itemCount')::int <> 2
     or got -> 'items' -> 0 ->> 'currency' <> 'EUR' then
    raise exception 'summary values wrong: %', got -> 'items' -> 0;
  end if;
  if got::text like '%' || nb || '%' or got::text like '%bia@%' or got::text like '%SECRET%' then
    raise exception 'list leaked foreign or internal data: %', got;
  end if;
  got := public.customer_orders_list(pg_temp.h('tok-bia'), null, 10);
  if jsonb_array_length(got -> 'items') <> 1 or got -> 'items' -> 0 ->> 'code' <> (select public_code from public.orders where number = nb) then
    raise exception 'bia must see only her order: %', got;
  end if;

  -- pagination
  got := public.customer_orders_list(pg_temp.h('tok-ana'), null, 2);
  if jsonb_array_length(got -> 'items') <> 2 or got ->> 'next' is null then
    raise exception 'first page must hold 2 and a cursor: %', got;
  end if;
  page2 := public.customer_orders_list(pg_temp.h('tok-ana'), got ->> 'next', 2);
  if jsonb_array_length(page2 -> 'items') <> 1 or page2 -> 'items' -> 0 ->> 'code' <> (select public_code from public.orders where number = n1) or page2 -> 'next' <> 'null'::jsonb then
    raise exception 'second page must hold the oldest order and no cursor: %', page2;
  end if;
  got := public.customer_orders_list(pg_temp.h('tok-ana'), null, 3);
  if got -> 'next' <> 'null'::jsonb then raise exception 'exact fit must not produce a cursor: %', got; end if;
  if public.customer_orders_list(pg_temp.h('tok-ana'), 'garbage', 2) <> '{"status":"invalid"}'
     or public.customer_orders_list(pg_temp.h('tok-ana'), null, 0) <> '{"status":"invalid"}'
     or public.customer_orders_list(pg_temp.h('tok-ana'), null, 21) <> '{"status":"invalid"}' then
    raise exception 'bad cursor or limit must answer invalid';
  end if;
  got := public.customer_orders_list(pg_temp.h('tok-bia'), (public.customer_orders_list(pg_temp.h('tok-ana'), null, 2) ->> 'next'), 5);
  if jsonb_array_length(got -> 'items') <> 0 then
    raise exception 'a cursor never widens access to other e-mails: %', got;
  end if;

  -- detail equals the /track view; foreign equals unknown
  perform pg_temp.owner();
  if (public.customer_order_get(pg_temp.h('tok-ana'), n2) -> 'order')
     is distinct from public.shop_tracking_view((select id from public.orders where number = n2)) then
    raise exception 'detail must equal shop_tracking_view';
  end if;
  perform pg_temp.as_role('service_role');
  got := public.customer_order_get(pg_temp.h('tok-ana'), lower(n2));
  if got ->> 'status' <> 'ok' then raise exception 'order number lookup must be case-insensitive: %', got; end if;
  if public.customer_order_get(pg_temp.h('tok-ana'), nb) <> '{"status":"not_found"}'
     or public.customer_order_get(pg_temp.h('tok-ana'), 'ZZZ-0') <> '{"status":"not_found"}'
     or public.customer_order_get(pg_temp.h('tok-ana'), '') <> '{"status":"not_found"}' then
    raise exception 'foreign, unknown and empty must all answer not_found';
  end if;

  -- revoked and expired sessions read nothing
  perform pg_temp.owner();
  update public.customer_sessions set idle_expires_at = now() - interval '1 second' where token_hash = pg_temp.h('tok-bia');
  perform pg_temp.as_role('service_role');
  if public.customer_orders_list(pg_temp.h('tok-bia'), null, 5) <> '{"status":"none"}' then
    raise exception 'an idle-expired session must read nothing';
  end if;
  perform pg_temp.owner();
  perform public.customer_session_revoke(pg_temp.h('tok-ana'));
  perform pg_temp.as_role('service_role');
  if public.customer_order_get(pg_temp.h('tok-ana'), n1) <> '{"status":"none"}' then
    raise exception 'a revoked session must read nothing';
  end if;

  -- preferences: optimistic lock
  perform pg_temp.owner();
  got := pg_temp.login(ana, '333333', 'tok-ana2', 'ip1');
  if got ->> 'status' <> 'ok' then raise exception 'ana second login failed: %', got; end if;
  select version into ver from public.customer_accounts where email_norm = ana;
  perform pg_temp.as_role('service_role');
  got := public.customer_account_preferences_set(pg_temp.h('tok-ana2'), 'en', ver);
  if got ->> 'status' <> 'ok' or (got ->> 'version')::int <> ver + 1 then raise exception 'preference update failed: %', got; end if;
  got := public.customer_account_preferences_set(pg_temp.h('tok-ana2'), 'es', ver);
  if got ->> 'status' <> 'conflict' or (got ->> 'version')::int <> ver + 1 then raise exception 'stale version must conflict: %', got; end if;
  if public.customer_account_preferences_set(pg_temp.h('tok-ana2'), 'EN', ver + 1) <> '{"status":"invalid"}'
     or public.customer_account_preferences_set(pg_temp.h('tok-ana2'), null, ver + 1) <> '{"status":"invalid"}'
     or public.customer_account_preferences_set(pg_temp.h('tok-ana2'), 'en', 0) <> '{"status":"invalid"}' then
    raise exception 'bad locale or version must answer invalid';
  end if;
  if public.customer_account_preferences_set(pg_temp.h('nope'), 'en', 1) <> '{"status":"none"}' then
    raise exception 'unknown session must not write preferences';
  end if;
  perform pg_temp.owner();
  if (select locale from public.customer_accounts where email_norm = ana) <> 'en'
     or (select locale from public.customer_accounts where email_norm = bia) is not null then
    raise exception 'preferences must change only the caller account';
  end if;
end $$;

rollback;
