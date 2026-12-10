-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L76.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY, superuser)
-- Needs migrations up to 20270203000300, the seeded PT market and an approved system admin profile. NOT executed yet.
-- Two-session concurrency (manual, needs two psql sessions on a copy, daily_order_cap = 3 and the switch on (both off by default), PT pilot with prices, no open checkouts):
--   run shop_checkout_begin concurrently from N >= 6 sessions, mixed between PT and a second open market, each with its own cart.
--   Expected: exactly 3 answer status ok, the rest status cap_reached, no error, and count(*) of counted checkouts in the last 24 h = 3.
--   All begins serialize on pg_advisory_xact_lock(hashtextextended('shop_cap:global', 0)).
begin;
alter table public.shop_checkouts disable trigger shop_checkouts_a_account_trg;

create function pg_temp.expect(p_sql text, p_error text) returns void
language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlerrm = p_error or (p_error = 'permission denied' and sqlerrm like 'permission denied%') then
      return;
    end if;
    raise;
  end;
  raise exception 'expected error %, got none: %', p_error, p_sql;
end $$;

create function pg_temp.as_role(p_role text, p_user uuid default null) returns void
language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims',
    case when p_user is null then '' else json_build_object('sub', p_user::text, 'role', p_role)::text end, true);
  execute format('set local role %I', p_role);
end $$;

create function pg_temp.owner() returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '', true);
  reset role;
end $$;

create function pg_temp.checkout(p_cart uuid, p_market uuid, p_terms uuid, p_key text) returns uuid
language plpgsql as $$
declare
  v_id uuid;
begin
  insert into public.shop_checkouts
    (cart_id, market_id, currency, lines, subtotal_cents, shipping_cents, tax_cents, tax_included, total_cents,
     ship_to, customer_email, customer_name, locale, terms_version_id, terms_accepted_at, idempotency_key, expires_at)
  values (p_cart, p_market, (select currency from public.markets where id = p_market),
          '[{"variantId":"00000000-0000-0000-0000-000000000001","sku":"L76","name":"P","unitCents":1000,"quantity":1,"lineCents":1000,"priceRowId":"00000000-0000-0000-0000-000000000002","priceRevision":1}]',
          1000, 0, 0, false, 1000, jsonb_build_object('country', (select country_code from public.markets where id = p_market)), 'l76@example.com', 'Ana', 'pt-BR',
          p_terms, now(), p_key, now() + interval '30 minutes')
  returning id into v_id;
  return v_id;
end $$;

create function pg_temp.age(p_checkout uuid, p_state text, p_age interval, p_expires interval) returns void
language plpgsql as $$
begin
  alter table public.shop_checkouts disable trigger shop_checkouts_b_guard_trg;
  alter table public.shop_checkouts disable trigger shop_checkouts_a_currency_guard_trg;
  update public.shop_checkouts
     set state = p_state,
         created_at = now() - p_age,
         expires_at = now() + p_expires,
         paid_at = case when p_state in ('paid', 'review') then now() else null end
   where id = p_checkout;
  alter table public.shop_checkouts enable trigger shop_checkouts_b_guard_trg;
  alter table public.shop_checkouts enable trigger shop_checkouts_a_currency_guard_trg;
end $$;

do $$
declare
  admin_id uuid := (select p.id from public.profiles p join public.roles r on r.id = p.role_id
                     where r.key = 'admin' and r.is_system and p.status = 'approved' limit 1);
  plain_id uuid := (select p.id from public.profiles p join public.roles r on r.id = p.role_id
                     where not (r.key = 'admin' and r.is_system) and p.status = 'approved'
                       and not exists (select 1 from public.role_actions ra where ra.role_id = r.id and ra.action_key = 'markets.configure')
                     limit 1);
  pt uuid := (select id from public.markets where country_code = 'PT');
  gb uuid;
  cart_pt uuid;
  cart_gb uuid;
  terms uuid;
  ver int;
  fver int;
  n int;
  c1 uuid; c2 uuid; c3 uuid; c4 uuid; c5 uuid;
begin
  if admin_id is null or pt is null then
    raise exception 'needs the seeded PT market and an approved admin';
  end if;

  select count(*) into n from public.shop_margin_floors where currency = 'EUR' and min_cents = 1000;
  if n <> 1 then raise exception 'EUR floor must be seeded at 1000'; end if;
  select count(*) into n from public.shop_margin_floors;
  if n <> 1 then raise exception 'only the EUR floor may be seeded'; end if;
  select count(*) into n from public.shop_settings
   where daily_order_cap is null and weekly_order_cap is null and not weekly_order_cap_active;
  if n <> 1 then raise exception 'cap must be seeded off with no values'; end if;

  perform pg_temp.as_role('anon');
  perform pg_temp.expect('select public.shop_margin_floor_set(''EUR'', 1000, ''x'', 1)', 'permission denied');
  perform pg_temp.expect('select public.shop_cap_reached()', 'permission denied');
  perform pg_temp.expect('select count(*) from public.shop_margin_floors', 'permission denied');
  perform pg_temp.as_role('authenticated');
  perform pg_temp.expect('select public.shop_cap_reached()', 'permission denied');
  perform pg_temp.expect('insert into public.shop_margin_floors (currency, min_cents) values (''USD'', 1)', 'permission denied');
  perform pg_temp.expect('update public.shop_margin_floors set min_cents = 1', 'permission denied');
  perform pg_temp.expect('delete from public.shop_margin_floors', 'permission denied');
  perform pg_temp.expect('truncate public.shop_margin_floors', 'permission denied');
  perform pg_temp.expect('insert into public.shop_economics_log (field, reason) values (''margin_floor'', ''x'')', 'permission denied');
  perform pg_temp.expect('truncate public.shop_economics_log', 'permission denied');

  if plain_id is not null then
    perform pg_temp.as_role('authenticated', plain_id);
    perform pg_temp.expect('select public.shop_margin_floor_set(''EUR'', 1000, ''x'', 1)', 'forbidden');
  end if;

  perform pg_temp.as_role('authenticated', admin_id);
  select version into fver from public.shop_margin_floors where currency = 'EUR';
  perform pg_temp.expect(format('select public.shop_margin_floor_set(''EUR'', 1200, %L, %s)', '   ', fver), 'reason_required');
  perform pg_temp.expect(format('select public.shop_margin_floor_set(''EUR'', 1200, %L, %s)', repeat('x', 301), fver), 'setting_invalid');
  perform pg_temp.expect(format('select public.shop_margin_floor_set(''EUR'', -1, ''x'', %s)', fver), 'setting_invalid');
  perform pg_temp.expect(format('select public.shop_margin_floor_set(''EUR'', 100000001, ''x'', %s)', fver), 'setting_invalid');
  perform pg_temp.expect(format('select public.shop_margin_floor_set(null, 1200, ''x'', %s)', fver), 'setting_invalid');
  perform pg_temp.expect(format('select public.shop_margin_floor_set(''ZZZ'', 1200, ''x'', %s)', fver), 'setting_invalid');
  perform pg_temp.expect(format('select public.shop_margin_floor_set(''EUR'', 1200, ''x'', %s)', fver + 5), 'version_conflict');
  perform pg_temp.expect('select public.shop_margin_floor_set(''EUR'', 1200, ''x'', null)', 'version_conflict');
  perform public.shop_margin_floor_set('EUR', 1200, 'subir piso', fver);
  select count(*) into n from public.shop_margin_floors where currency = 'EUR' and min_cents = 1200 and version = fver + 1;
  if n <> 1 then raise exception 'floor must change and its version advance'; end if;
  select count(*) into n from public.shop_economics_log
   where field = 'margin_floor' and currency = 'EUR' and old_value = 1000 and new_value = 1200
     and reason = 'subir piso' and actor_id = admin_id;
  if n <> 1 then raise exception 'floor change must be logged once'; end if;
  perform pg_temp.expect(format('select public.shop_margin_floor_set(''EUR'', 1000, ''x'', %s)', fver), 'version_conflict');

  select count(*) into n from public.shop_economics_log;
  perform pg_temp.expect('select public.shop_margin_floor_set(''USD'', 1500, ''x'', 1)', 'version_conflict');
  perform public.shop_margin_floor_set('USD', 1500, 'novo piso', null);
  if (select min_cents from public.shop_margin_floors where currency = 'USD') <> 1500 then
    raise exception 'a new currency floor must be created';
  end if;
  if (select count(*) from public.shop_economics_log) <> n + 1 then raise exception 'creating a floor must be logged'; end if;

  select version into ver from public.shop_settings;
  perform pg_temp.expect(format('select public.shop_settings_set(''{"daily_order_cap":0}''::jsonb, %s)', ver), 'setting_invalid');
  perform pg_temp.expect(format('select public.shop_settings_set(''{"daily_order_cap":100001}''::jsonb, %s)', ver), 'setting_invalid');
  perform pg_temp.expect(format('select public.shop_settings_set(''{"weekly_order_cap":0}''::jsonb, %s)', ver), 'setting_invalid');
  perform pg_temp.expect(format('select public.shop_settings_set(''{"daily_order_cap":2}''::jsonb, %s)', ver + 5), 'version_conflict');
  perform public.shop_settings_set('{"daily_order_cap":2}'::jsonb, ver);
  if (select daily_order_cap from public.shop_settings) <> 2 or (select version from public.shop_settings) <> ver + 1 then
    raise exception 'daily cap must change and version advance';
  end if;
  perform public.shop_settings_set('{"daily_order_cap":null}'::jsonb, ver + 1);
  if (select daily_order_cap from public.shop_settings) is not null then raise exception 'null must disable the daily limit'; end if;
  perform public.shop_settings_set('{"daily_order_cap":3}'::jsonb, ver + 2);
  perform public.shop_settings_set('{"weekly_order_cap_active":true}'::jsonb, ver + 3);
  perform public.shop_settings_set('{"weekly_order_cap_active":false,"daily_order_cap":null}'::jsonb, ver + 4);
  select count(*) into n from public.shop_economics_log
   where field = 'daily_order_cap' and actor_id = admin_id and reason = 'settings_update'
     and ((old_value is null and new_value = 2) or (old_value = 2 and new_value is null)
          or (old_value is null and new_value = 3) or (old_value = 3 and new_value is null));
  if n <> 4 then raise exception 'daily cap changes must be logged, got %', n; end if;
  select count(*) into n from public.shop_economics_log
   where field = 'cap_active' and actor_id = admin_id and ((old_value = 0 and new_value = 1) or (old_value = 1 and new_value = 0));
  if n <> 2 then raise exception 'switch changes must be logged, got %', n; end if;
  perform public.shop_settings_set('{"max_cart_lines":20}'::jsonb, ver + 5);
  select count(*) into n from public.shop_economics_log where field in ('daily_order_cap', 'weekly_order_cap', 'cap_active');
  if n <> 6 then raise exception 'unrelated settings must not write cap log rows, got %', n; end if;

  perform pg_temp.owner();
  perform pg_temp.expect('update public.shop_economics_log set reason = ''y''', 'shop_record_immutable');
  perform pg_temp.expect('delete from public.shop_economics_log', 'shop_record_immutable');
  perform pg_temp.expect('delete from public.shop_margin_floors', 'shop_record_immutable');

  insert into public.legal_document_versions (kind, locale, version_label, content_hash)
  values ('terms', 'pt-BR', 'l76-v1', repeat('a', 64)) returning id into terms;
  insert into public.shop_carts (token_hash, market_id, country_code, expires_at)
  values (decode(repeat('76', 32), 'hex'), pt, 'PT', now() + interval '1 day') returning id into cart_pt;
  insert into public.markets (country_code, name, currency) values ('ES', 'Spain L76', 'EUR') returning id into gb;
  update public.markets set state = 'open' where id in (pt, gb);
  insert into public.shop_carts (token_hash, market_id, country_code, expires_at)
  values (decode(repeat('77', 32), 'hex'), gb, 'ES', now() + interval '1 day') returning id into cart_gb;

  update public.shop_settings set weekly_order_cap_active = true, daily_order_cap = null, weekly_order_cap = null;
  if public.shop_cap_reached() then raise exception 'switch on with no values must never reach the cap'; end if;
  update public.shop_settings set weekly_order_cap_active = false, daily_order_cap = 3;
  if public.shop_cap_reached() then raise exception 'inactive switch must never reach the cap'; end if;
  update public.shop_settings set weekly_order_cap_active = true, daily_order_cap = 3, weekly_order_cap = null;
  if public.shop_cap_reached() then raise exception 'cap must not be reached with no checkout'; end if;
  if public.shop_market_cap_reached(gen_random_uuid()) then raise exception 'unknown market must not be capped'; end if;

  c1 := pg_temp.checkout(cart_pt, pt, terms, 'l76-expired');
  perform pg_temp.age(c1, 'expired', interval '1 hour', interval '1 hour');
  c2 := pg_temp.checkout(cart_pt, pt, terms, 'l76-old-paid');
  perform pg_temp.age(c2, 'paid', interval '2 days', interval '1 hour');
  c3 := pg_temp.checkout(cart_gb, gb, terms, 'l76-failed');
  perform pg_temp.age(c3, 'failed', interval '1 hour', interval '1 hour');
  c4 := pg_temp.checkout(cart_gb, gb, terms, 'l76-lapsed');
  perform pg_temp.age(c4, 'awaiting_payment', interval '2 hours', interval '-1 minute');
  if public.shop_cap_reached() then raise exception 'expired, older than 24 hours, failed and lapsed must not count'; end if;

  perform pg_temp.checkout(cart_pt, pt, terms, 'l76-open-pt-1');
  perform pg_temp.checkout(cart_gb, gb, terms, 'l76-open-gb-1');
  if public.shop_cap_reached() then raise exception 'two open checkouts across markets must not reach 3'; end if;
  c5 := pg_temp.checkout(cart_gb, gb, terms, 'l76-open-gb-2');
  if not public.shop_cap_reached() then raise exception 'three checkouts across two markets must reach the daily cap'; end if;
  if not public.shop_market_cap_reached(pt) or not public.shop_market_cap_reached(gb) then
    raise exception 'the per-market function must answer the store-wide result for every market';
  end if;

  update public.shop_settings set daily_order_cap = null;
  if public.shop_cap_reached() then raise exception 'no daily limit and no weekly limit must never cap'; end if;
  update public.shop_settings set weekly_order_cap = 3;
  if not public.shop_cap_reached() then raise exception 'an explicit weekly limit must be enforced'; end if;
  update public.shop_settings set weekly_order_cap = 5;
  if public.shop_cap_reached() then raise exception 'weekly limit above the count must not cap'; end if;
  update public.shop_settings set daily_order_cap = 3, weekly_order_cap = null;
  perform pg_temp.age(c5, 'failed', interval '1 hour', interval '1 hour');
  if public.shop_cap_reached() then raise exception 'two counted checkouts must not reach a cap of 3'; end if;
  perform pg_temp.age(c2, 'paid', interval '1 hour', interval '1 hour');
  if not public.shop_cap_reached() then raise exception 'a paid checkout inside 24 h must count'; end if;
  perform pg_temp.age(c2, 'paid', interval '2 days', interval '1 hour');
  if public.shop_cap_reached() then raise exception 'a paid checkout older than 24 h must not count for the daily cap'; end if;
  update public.shop_settings set weekly_order_cap = 3, daily_order_cap = null;
  if not public.shop_cap_reached() then raise exception 'a paid checkout inside 7 days must count for the weekly cap'; end if;
end $$;

rollback;
