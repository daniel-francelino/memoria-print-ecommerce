-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L34.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY)
-- Needs the migrations up to 20270108000100 and the seeded PT market. NOT executed yet.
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

create function pg_temp.setcode(p_order uuid) returns uuid
language plpgsql as $$
declare
  v uuid;
begin
  update public.shop_tracking_codes
     set code_hash = sha256(convert_to('123456:' || id::text, 'UTF8'))
   where order_id = p_order and used_at is null returning id into v;
  return v;
end $$;

create function pg_temp.age(p_order uuid) returns void
language plpgsql as $$
begin
  update public.shop_tracking_codes set created_at = created_at - interval '2 minutes' where order_id = p_order;
end $$;

do $$
declare
  pt uuid := (select id from public.markets where country_code = 'PT');
  var uuid := (select id from public.product_variants limit 1);
  terms uuid;
  o uuid;
  num text;
  code uuid;
  got jsonb;
  cnt int;
  inv constant jsonb := '{"status":"invalid"}';
begin
  if pt is null or var is null then raise exception 'needs the seeded PT market and one variant'; end if;
  update public.markets set state = 'pilot' where id = pt;
  insert into public.legal_document_versions (kind, locale, version_label, content_hash)
  values ('terms', 'pt-BR', 'l34-v1', repeat('a', 64)) returning id into terms;
  insert into public.orders (channel) values ('site') returning id, number into o, num;
  insert into public.order_items (order_id, line_no, variant_id, sku, product_name, description, offer, supply, unit_price_cents, quantity)
  values (o, 1, var, 'SECRET', 'Print A', 'd', 'authorial', 'stock', 1000, 2);
  insert into public.shop_checkouts
    (market_id, currency, lines, subtotal_cents, shipping_cents, tax_cents, tax_included, total_cents, ship_to,
     customer_email, customer_name, locale, terms_version_id, terms_accepted_at, idempotency_key, expires_at)
  values (pt, 'EUR',
          jsonb_build_array(jsonb_build_object('variantId', gen_random_uuid(), 'sku', 'SECRET', 'name', 'Print A', 'unitCents', 1000,
            'quantity', 2, 'lineCents', 2000, 'priceRowId', gen_random_uuid(), 'priceRevision', 1)),
          2000, 0, 0, true, 2000, '{"name":"Ana","line1":"Rua 1","city":"Lisboa","postalCode":"1000-001","country":"PT"}',
          'Ana@Example.pt', 'Ana', 'pt-BR', terms, now(), 'l34-k1', now() + interval '31 minutes');
  update public.shop_checkouts set state = 'expired' where idempotency_key = 'l34-k1';
  update public.shop_checkouts set state = 'paid', paid_at = now(), order_id = o where idempotency_key = 'l34-k1';

  perform pg_temp.as_role('anon');
  perform pg_temp.expect('select public.shop_tracking_request(''x'', ''a@b.pt'')', 'permission denied');
  perform pg_temp.expect('select public.shop_tracking_verify(''x'', ''a@b.pt'', ''123456'')', 'permission denied');
  perform pg_temp.expect('select public.shop_tracking_codes_purge(10)', 'permission denied');
  perform pg_temp.as_role('authenticated');
  perform pg_temp.expect('select public.shop_tracking_request(''x'', ''a@b.pt'')', 'permission denied');
  perform pg_temp.expect('select public.shop_tracking_codes_purge(10)', 'permission denied');
  perform pg_temp.expect('select * from public.shop_tracking_codes', 'permission denied');
  perform pg_temp.as_role('service_role');
  perform pg_temp.expect('select * from public.shop_tracking_codes', 'permission denied');
  perform pg_temp.expect('select public.shop_tracking_order(''x'', ''a@b.pt'')', 'permission denied');
  perform pg_temp.expect('select public.shop_tracking_failures(gen_random_uuid(), ''a@b.pt'')', 'permission denied');
  perform pg_temp.expect('select public.shop_tracking_view(gen_random_uuid())', 'permission denied');
  perform pg_temp.expect('select public.shop_tracking_codes_purge(0)', 'tracking_purge_invalid');

  got := public.shop_tracking_request(num, 'ana@example.pt');
  if got <> '{"status":"sent"}'::jsonb then raise exception 'request answer: %', got; end if;
  if public.shop_tracking_request(num, 'other@example.pt') <> got
     or public.shop_tracking_request('OS-0000-0000', 'ana@example.pt') <> got
     or public.shop_tracking_request(null, null) <> got then
    raise exception 'request answer must be uniform';
  end if;
  perform pg_temp.owner();
  select count(*) into cnt from public.shop_tracking_codes;
  if cnt <> 1 then raise exception 'only the known pair stores a code, got %', cnt; end if;
  code := pg_temp.setcode(o);

  perform pg_temp.as_role('service_role');
  if public.shop_tracking_request(num, 'ana@example.pt') <> got then raise exception 'cooldown answer'; end if;
  perform pg_temp.owner();
  select count(*) into cnt from public.shop_tracking_codes;
  if cnt <> 1 then raise exception 'a request under 60 s must be skipped, got %', cnt; end if;
  perform pg_temp.age(o);
  perform pg_temp.as_role('service_role');
  perform public.shop_tracking_request(num, 'ANA@example.pt');
  perform pg_temp.owner();
  select count(*) into cnt from public.shop_tracking_codes where used_at is null;
  if cnt <> 1 then raise exception 'a new request must void the previous code, live=%', cnt; end if;
  select count(*) into cnt from public.shop_tracking_codes;
  if cnt <> 2 then raise exception 'two codes expected, got %', cnt; end if;
  code := pg_temp.setcode(o);

  perform pg_temp.as_role('service_role');
  if public.shop_tracking_verify(num, 'other@example.pt', '123456') <> inv
     or public.shop_tracking_verify('OS-0000-0000', 'ana@example.pt', '123456') <> inv
     or public.shop_tracking_verify(num, 'ana@example.pt', 'abc') <> inv
     or public.shop_tracking_verify(num, 'ana@example.pt', '000000') <> inv then
    raise exception 'every failure must answer invalid';
  end if;
  perform pg_temp.owner();
  select attempts into cnt from public.shop_tracking_codes where id = code;
  if cnt <> 1 then raise exception 'a wrong code counts one attempt, got %', cnt; end if;

  perform pg_temp.as_role('service_role');
  got := public.shop_tracking_verify(num, ' ana@EXAMPLE.pt ', '123456');
  if got->>'status' <> 'ok' or got#>>'{order,number}' <> num or got#>>'{order,totalCents}' <> '2000'
     or got#>>'{order,lines,0,name}' <> 'Print A' or got#>>'{order,lines,0,quantity}' <> '2' then
    raise exception 'verify view wrong: %', got;
  end if;
  if got::text ~* 'SECRET|sku|variantId|ana@|Rua 1|priceRow|idempotency' then
    raise exception 'view leaks internal data: %', got;
  end if;
  if public.shop_tracking_verify(num, 'ana@example.pt', '123456') <> inv then raise exception 'a code is single use'; end if;

  perform pg_temp.owner();
  perform pg_temp.age(o);
  perform pg_temp.as_role('service_role');
  perform public.shop_tracking_request(num, 'ana@example.pt');
  perform pg_temp.owner();
  perform pg_temp.setcode(o);
  perform pg_temp.as_role('service_role');
  for i in 1..5 loop
    perform public.shop_tracking_verify(num, 'ana@example.pt', '000000');
  end loop;
  if public.shop_tracking_verify(num, 'ana@example.pt', '123456') <> inv then
    raise exception 'attempts exhausted must block even the right code';
  end if;

  perform pg_temp.owner();
  perform pg_temp.age(o);
  update public.shop_settings set tracking_max_failures_per_day = 7;
  perform pg_temp.as_role('service_role');
  perform public.shop_tracking_request(num, 'ana@example.pt');
  perform pg_temp.owner();
  perform pg_temp.setcode(o);
  perform pg_temp.as_role('service_role');
  perform public.shop_tracking_verify(num, 'ana@example.pt', '000000');
  if public.shop_tracking_verify(num, 'ana@example.pt', '123456') <> inv then
    raise exception 'daily failure cap must block the right code across codes';
  end if;
  perform pg_temp.owner();
  select count(*) into cnt from public.shop_tracking_codes;
  perform pg_temp.age(o);
  perform pg_temp.as_role('service_role');
  perform public.shop_tracking_request(num, 'ana@example.pt');
  perform pg_temp.owner();
  if (select count(*) from public.shop_tracking_codes) <> cnt then
    raise exception 'request past the daily failure cap must be skipped';
  end if;

  update public.shop_settings set tracking_max_failures_per_day = 15;
  perform pg_temp.as_role('service_role');
  perform public.shop_tracking_request(num, 'ana@example.pt');
  perform pg_temp.owner();
  update public.shop_tracking_codes
     set code_hash = sha256(convert_to('123456:' || id::text, 'UTF8')), expires_at = now() - interval '1 second'
   where order_id = o and used_at is null;
  perform pg_temp.as_role('service_role');
  if public.shop_tracking_verify(num, 'ana@example.pt', '123456') <> inv then raise exception 'expired code must be invalid'; end if;

  perform pg_temp.owner();
  perform pg_temp.age(o);
  select count(*) into cnt from public.shop_tracking_codes where order_id = o;
  if cnt <> 5 then raise exception 'five codes expected, got %', cnt; end if;
  perform pg_temp.as_role('service_role');
  perform public.shop_tracking_request(num, 'ana@example.pt');
  perform pg_temp.owner();
  select count(*) into cnt from public.shop_tracking_codes where order_id = o;
  if cnt <> 5 then raise exception 'at most 5 codes per order in 24 h, got %', cnt; end if;

  update public.shop_tracking_codes set used_at = now() - interval '2 days' where order_id = o;
  perform pg_temp.as_role('service_role');
  if public.shop_tracking_codes_purge(100) <> 5 then raise exception 'purge must delete the five old codes'; end if;
  if public.shop_tracking_codes_purge(100) <> 0 then raise exception 'purge is repeatable'; end if;
end $$;

rollback;
