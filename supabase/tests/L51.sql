-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L51.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY, superuser)
-- Needs the migrations up to 20270121000100, the seeded PT market, the gelato provider, one active authorial variation and an approved system admin profile. NOT executed yet.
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

create function pg_temp.checkout(p_cart uuid, p_market uuid, p_terms uuid, p_key text) returns uuid
language plpgsql as $$
declare
  v_id uuid;
begin
  insert into public.shop_checkouts
    (cart_id, market_id, currency, lines, subtotal_cents, shipping_cents, tax_cents, tax_included, total_cents,
     ship_to, customer_email, customer_name, locale, terms_version_id, terms_accepted_at, idempotency_key, expires_at)
  values (p_cart, p_market, (select currency from public.markets where id = p_market),
          '[{"variantId":"00000000-0000-0000-0000-000000000001","sku":"L51","name":"P","unitCents":1000,"quantity":1,"lineCents":1000,"priceRowId":"00000000-0000-0000-0000-000000000002","priceRevision":1}]',
          1000, 0, 0, false, 1000, '{"country":"PT"}', 'l51@example.com', 'Ana', 'pt-BR',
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
  a uuid := (select pv.id from public.product_variants pv join public.products pr on pr.id = pv.product_id
              where pv.status = 'active' and pr.status = 'active' and pr.offer = 'authorial'
                and not exists (select 1 from public.stock_items si join public.stock_balances sb on sb.item_id = si.id
                                 where si.variant_id = pv.id and (sb.physical <> 0 or sb.reserved <> 0))
              order by pv.id limit 1);
  admin_id uuid := (select p.id from public.profiles p join public.roles r on r.id = p.role_id
                     where r.key = 'admin' and r.is_system and p.status = 'approved' limit 1);
  plain_id uuid := (select p.id from public.profiles p join public.roles r on r.id = p.role_id
                     where not (r.key = 'admin' and r.is_system) and p.status = 'approved'
                       and not exists (select 1 from public.role_actions ra where ra.role_id = r.id and ra.action_key = 'shop.manage')
                     limit 1);
  pt uuid := (select id from public.markets where country_code = 'PT');
  cart uuid;
  terms uuid;
  c1 uuid; c2 uuid; c3 uuid; c4 uuid;
  ver int;
  log_n int;
  q jsonb;
  lines jsonb;
begin
  if admin_id is null or pt is null or a is null then
    raise exception 'needs the seeded PT market, one active authorial variation and an approved admin';
  end if;

  update public.shop_settings set store_paused = false, max_quantity_per_item = 10, max_cart_lines = 20;
  update public.product_variants set supply = 'external' where id = a;
  update public.pod_providers set active = true, environment = 'production' where code = 'gelato';
  update public.payment_method_catalog set fee_bps = 150, fee_fixed_cents = 25, fee_currency = 'EUR' where code = 'card';
  update public.markets
     set tax_mode = 'not_collected', duty_mode = 'dap', shipping_mode = 'quoted',
         offers = '{authorial}',
         state = 'pilot', locales = '{pt-BR}', default_locale = 'pt-BR'
   where id = pt;
  update public.shop_margin_floors set min_cents = 352 where currency = 'EUR';
  update public.shop_settings set weekly_order_cap_active = true, daily_order_cap = 1, weekly_order_cap = null;
  insert into public.market_payment_methods (market_id, method, enabled) values (pt, 'card', true);
  perform pg_temp.mk(a, 'uid-l51-a');
  insert into public.market_variant_prices (market_id, variant_id, currency, price_cents, state, activated_at)
  values (pt, a, 'EUR', 1406, 'active', now());
  insert into public.legal_document_versions (kind, locale, version_label, content_hash)
  values ('terms', 'pt-BR', 'l51-v1', repeat('a', 64)) returning id into terms;
  lines := jsonb_build_array(jsonb_build_object('variantId', a, 'quantity', 1));

  perform pg_temp.as_role('anon');
  perform pg_temp.expect('select public.shop_store_pause_set(true, ''x'', 1)', 'permission denied');
  perform pg_temp.expect('select public.shop_market_cap_reached(gen_random_uuid())', 'permission denied');
  perform pg_temp.as_role('authenticated');
  perform pg_temp.expect('select public.shop_market_cap_reached(gen_random_uuid())', 'permission denied');
  perform pg_temp.as_role('service_role');
  perform pg_temp.expect('select public.shop_market_cap_reached(gen_random_uuid())', 'permission denied');
  perform pg_temp.expect('select public.shop_store_pause_set(true, ''x'', 1)', 'permission denied');
  perform pg_temp.expect('insert into public.shop_pause_log (paused, reason) values (true, ''x'')', 'permission denied');

  if plain_id is not null then
    perform pg_temp.as_role('authenticated', plain_id);
    perform pg_temp.expect('select public.shop_store_pause_set(true, ''x'', 1)', 'forbidden');
  end if;

  perform pg_temp.as_role('authenticated', admin_id);
  select version into ver from public.shop_settings;
  perform pg_temp.expect('select public.shop_settings_set(''{"store_paused":true}''::jsonb, null)', 'setting_invalid');
  perform pg_temp.expect(format('select public.shop_store_pause_set(true, %L, %s)', '   ', ver), 'reason_required');
  perform pg_temp.expect(format('select public.shop_store_pause_set(true, %L, %s)', repeat('x', 301), ver), 'setting_invalid');
  perform pg_temp.expect(format('select public.shop_store_pause_set(true, %L, %s)', 'ok', ver + 5), 'version_conflict');
  perform pg_temp.expect(format('select public.shop_store_pause_set(true, %L, null)', 'ok'), 'setting_invalid');
  perform pg_temp.expect(format('select public.shop_store_pause_set(false, %L, %s)', 'ok', ver), 'setting_invalid');
  perform public.shop_store_pause_set(true, 'feira', ver);
  if not (select store_paused from public.shop_settings) then raise exception 'store must be paused'; end if;
  if (select version from public.shop_settings) <> ver + 1 then raise exception 'version must advance'; end if;
  select count(*) into log_n from public.shop_pause_log where paused and reason = 'feira' and actor_id = admin_id;
  if log_n <> 1 then raise exception 'pause must be audited once, got %', log_n; end if;
  perform pg_temp.expect(format('select public.shop_store_pause_set(false, %L, %s)', 'ok', ver), 'version_conflict');
  perform public.shop_store_pause_set(false, 'volta', ver + 1);
  if (select store_paused from public.shop_settings) then raise exception 'store must be open again'; end if;
  perform public.shop_settings_set('{"max_cart_lines":20}'::jsonb, null);

  perform pg_temp.owner();
  perform pg_temp.expect('update public.shop_pause_log set reason = ''y''', 'shop_record_immutable');
  perform pg_temp.expect('delete from public.shop_pause_log', 'shop_record_immutable');

  if public.shop_market_cap_reached(gen_random_uuid()) then raise exception 'unknown market must not be capped'; end if;
  update public.shop_settings set weekly_order_cap_active = false;
  if public.shop_market_cap_reached(pt) then raise exception 'inactive cap must never be reached'; end if;
  update public.shop_settings set weekly_order_cap_active = true, daily_order_cap = null;
  if public.shop_market_cap_reached(pt) then raise exception 'switch on without a value must never cap'; end if;
  update public.shop_settings set daily_order_cap = 1;
  if public.shop_market_cap_reached(pt) then raise exception 'cap must not be reached with no checkout'; end if;
  q := public.shop_quote(pt, 'PT', null, lines);
  if q->>'status' <> 'ok' then raise exception 'uncapped quote must be ok: %', q; end if;

  insert into public.shop_carts (token_hash, market_id, country_code, expires_at)
  values (decode(repeat('51', 32), 'hex'), pt, 'PT', now() + interval '1 day') returning id into cart;

  c1 := pg_temp.checkout(cart, pt, terms, 'l51-expired');
  perform pg_temp.age(c1, 'expired', interval '1 hour', interval '1 hour');
  c2 := pg_temp.checkout(cart, pt, terms, 'l51-old-paid');
  perform pg_temp.age(c2, 'paid', interval '2 days', interval '1 hour');
  c3 := pg_temp.checkout(cart, pt, terms, 'l51-failed');
  perform pg_temp.age(c3, 'failed', interval '1 hour', interval '1 hour');
  c4 := pg_temp.checkout(cart, pt, terms, 'l51-lapsed-open');
  perform pg_temp.age(c4, 'awaiting_payment', interval '2 hours', interval '-1 minute');
  if public.shop_market_cap_reached(pt) then
    raise exception 'expired, older than 24 hours, failed and lapsed checkouts must not count';
  end if;

  perform pg_temp.checkout(cart, pt, terms, 'l51-open');
  if not public.shop_market_cap_reached(pt) then raise exception 'one open checkout must reach a cap of 1'; end if;

  perform pg_temp.as_role('anon');
  q := public.shop_quote(pt, 'PT', null, lines);
  if q->>'status' <> 'blocked' or not (q->'blockers' ? 'cap_reached') then
    raise exception 'capped quote must be blocked with cap_reached: %', q;
  end if;
  if q->'totalCents' <> 'null'::jsonb or q->'subtotalCents' <> 'null'::jsonb or q->'shippingCents' <> 'null'::jsonb then
    raise exception 'capped quote must hide amounts: %', q;
  end if;
  if q->'paymentMethods' <> '[]'::jsonb then raise exception 'capped quote must hide methods: %', q; end if;
  if q->'lines'->0->'unitPriceCents' <> 'null'::jsonb then raise exception 'capped quote must hide line prices: %', q; end if;

  perform pg_temp.owner();
  update public.shop_settings set daily_order_cap = 2;
  if public.shop_market_cap_reached(pt) then raise exception 'cap of 2 must not be reached by one checkout'; end if;
  update public.markets set state = 'paused' where id = pt;
  q := public.shop_quote(pt, 'PT', null, lines);
  if q->'blockers' ? 'cap_reached' then raise exception 'a paused market answers market_not_open, not cap_reached: %', q; end if;
end $$;

rollback;
