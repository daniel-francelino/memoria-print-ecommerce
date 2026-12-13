-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L97.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY, superuser)
-- Needs migrations up to 20270211000200 and the same data as L96.sql.
-- Covers the review fixes of the previous price: market timeline, price history guards, DB switch, card rule, fixed 720 hour window, DST and time zones.
begin;
alter table public.shop_checkouts disable trigger shop_checkouts_a_account_trg;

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

create function pg_temp.hist(p_market uuid, p_variant uuid, p_currency text, p_price int, p_from_days numeric, p_to_days numeric)
returns void
language plpgsql as $$
begin
  perform set_config('session_replication_role', 'replica', true);
  insert into public.market_variant_prices (market_id, variant_id, currency, price_cents, state, activated_at, retired_at)
  values (p_market, p_variant, p_currency, p_price,
          case when p_to_days is null then 'active' else 'retired' end,
          now() - make_interval(secs => p_from_days * 86400),
          case when p_to_days is null then null else now() - make_interval(secs => p_to_days * 86400) end);
  perform set_config('session_replication_role', 'origin', true);
end $$;

create function pg_temp.prev(p_market uuid, p_variant uuid, p_currency text default 'EUR', p_at timestamptz default null)
returns int
language sql as $$
  select public.shop_variant_previous_price(p_variant, p_market, p_currency, coalesce(p_at, now()))
$$;

create function pg_temp.hist_abs(p_market uuid, p_variant uuid, p_price int, p_from timestamptz, p_to timestamptz)
returns void
language plpgsql as $$
begin
  perform set_config('session_replication_role', 'replica', true);
  insert into public.market_variant_prices (market_id, variant_id, currency, price_cents, state, activated_at, retired_at)
  values (p_market, p_variant, 'EUR', p_price, case when p_to is null then 'active' else 'retired' end, p_from, p_to);
  perform set_config('session_replication_role', 'origin', true);
end $$;

create function pg_temp.hist_id(p_id uuid, p_market uuid, p_variant uuid, p_price int, p_from_days numeric, p_to_days numeric)
returns void
language plpgsql as $$
begin
  perform set_config('session_replication_role', 'replica', true);
  insert into public.market_variant_prices (id, market_id, variant_id, currency, price_cents, state, activated_at, retired_at)
  values (p_id, p_market, p_variant, 'EUR', p_price,
          case when p_to_days is null then 'active' else 'retired' end,
          now() - make_interval(secs => p_from_days * 86400),
          case when p_to_days is null then null else now() - make_interval(secs => p_to_days * 86400) end);
  perform set_config('session_replication_role', 'origin', true);
end $$;

create function pg_temp.tl(p_market uuid, p_rows jsonb) returns void
language plpgsql as $$
declare
  r jsonb;
  v_from text := null;
begin
  perform set_config('session_replication_role', 'replica', true);
  delete from public.market_state_log where market_id = p_market;
  for r in select * from jsonb_array_elements(p_rows) loop
    insert into public.market_state_log (market_id, from_state, to_state, reason, created_at)
    values (p_market, v_from, r->>0, 'l97', now() - make_interval(secs => (r->>1)::numeric * 86400));
    v_from := r->>0;
  end loop;
  perform set_config('session_replication_role', 'origin', true);
end $$;

create function pg_temp.tl_abs(p_market uuid, p_rows jsonb) returns void
language plpgsql as $$
declare
  r jsonb;
  v_from text := null;
begin
  perform set_config('session_replication_role', 'replica', true);
  delete from public.market_state_log where market_id = p_market;
  for r in select * from jsonb_array_elements(p_rows) loop
    insert into public.market_state_log (market_id, from_state, to_state, reason, created_at)
    values (p_market, v_from, r->>0, 'l97', (r->>1)::timestamptz);
    v_from := r->>0;
  end loop;
  perform set_config('session_replication_role', 'origin', true);
end $$;

create function pg_temp.pause_at(p_paused boolean, p_days numeric) returns void
language plpgsql as $$
begin
  perform set_config('session_replication_role', 'replica', true);
  insert into public.shop_pause_log (paused, reason, created_at) values (p_paused, 'l97', now() - make_interval(secs => p_days * 86400));
  perform set_config('session_replication_role', 'origin', true);
end $$;

create function pg_temp.lines(p_variant uuid, p_qty int) returns jsonb
language sql as $$
  select jsonb_build_array(jsonb_build_object('variantId', p_variant, 'quantity', p_qty))
$$;

do $$
declare
  multi uuid;
  mv uuid[];
  solo uuid[];
  pt uuid := (select id from public.markets where country_code = 'PT');
  i int;
  got jsonb;
  item jsonb;
  d uuid;
  t0 timestamptz := timestamptz '2027-03-20 12:00:00+00';
  tz text;
  v_ids uuid[] := array['00000000-0000-4000-8000-000000000001', 'ffffffff-ffff-4fff-bfff-ffffffffffff']::uuid[];
  base jsonb := '[["closed", 500], ["pilot", 400]]'::jsonb;
  pub_a int; pub_b int; e_a jsonb; e_b jsonb; q_a jsonb; q_b jsonb; c_a jsonb; c_b jsonb;
  h1 bytea := decode(repeat('b1', 32), 'hex');
  h2 bytea := decode(repeat('b2', 32), 'hex');
begin
  select pv.product_id into multi from public.product_variants pv join public.products pr on pr.id = pv.product_id
   where pv.status = 'active' and pr.status = 'active' and pr.offer = 'authorial'
   group by pv.product_id having count(*) = 3
      and count(*) = (select count(*) from public.product_variants x where x.product_id = pv.product_id and x.status = 'active')
   limit 1;
  select array_agg(id order by id) into mv from public.product_variants where product_id = multi and status = 'active';
  select array_agg(x.id order by x.rn, x.id) into solo from (
    select y.id, y.rn from (
      select pv.id, row_number() over (partition by pv.product_id order by pv.id) as rn
        from public.product_variants pv join public.products pr on pr.id = pv.product_id
       where pv.status = 'active' and pr.status = 'active' and pr.offer = 'authorial' and pv.product_id <> multi) y
     order by y.rn, y.id limit 18) x;
  if pt is null or multi is null or cardinality(solo) < 18 then
    raise exception 'needs PT market, a product with 3 active variations and 18 other active authorial variations';
  end if;

  perform set_config('session_replication_role', 'replica', true);
  update public.product_variants set supply = 'external' where id = any (solo || mv);
  perform set_config('session_replication_role', 'origin', true);
  update public.pod_providers set active = true, environment = 'production' where code = 'gelato';
  update public.payment_method_catalog set fee_bps = 150, fee_fixed_cents = 25, fee_currency = 'EUR' where code = 'card';
  update public.markets
     set tax_mode = 'not_collected', duty_mode = 'dap', shipping_mode = 'quoted', offers = '{authorial}',
         state = 'pilot', locales = '{pt-BR}', default_locale = 'pt-BR'
   where id = pt;
  perform pg_temp.tl(pt, base);
  update public.shop_margin_floors set min_cents = 352 where currency = 'EUR';
  insert into public.market_payment_methods (market_id, method, enabled) values (pt, 'card', true);
  update public.shop_settings set max_quantity_per_item = 10, max_cart_lines = 20, previous_price_display = true;
  for i in 1 .. 18 loop
    perform pg_temp.mk(solo[i], 'uid-l97-s' || i);
  end loop;
  for i in 1 .. 3 loop
    perform pg_temp.mk(mv[i], 'uid-l97-m' || i);
  end loop;

  -- F1 audit scenario: 25 public for long, market closed, 30 activated while closed, reopened 6 days ago, 24.99 5 days ago
  perform pg_temp.tl(pt, '[["closed", 500], ["pilot", 400], ["closed", 60], ["pilot", 6]]'::jsonb);
  perform pg_temp.hist(pt, solo[1], 'EUR', 2500, 300, 50);
  perform pg_temp.hist(pt, solo[1], 'EUR', 3000, 50, 5);
  perform pg_temp.hist(pt, solo[1], 'EUR', 2499, 5, null);
  perform pg_temp.ok(public.shop_variant_public_price(solo[1], pt, 'EUR') = 2499, 'fixture: audit variant is priced');
  perform pg_temp.ok(pg_temp.prev(pt, solo[1]) is null, 'audit scenario: a price set while closed never becomes the reference (null, never 30.00)');
  perform pg_temp.ok(pg_temp.prev(pt, solo[1]) is distinct from 3000, 'audit scenario never yields 30.00');

  -- closure that ended before the window: the 30 applied while public is the reference
  perform pg_temp.tl(pt, '[["closed", 500], ["pilot", 400], ["closed", 100], ["pilot", 40]]'::jsonb);
  perform pg_temp.hist(pt, solo[2], 'EUR', 3000, 200, 5);
  perform pg_temp.hist(pt, solo[2], 'EUR', 2499, 5, null);
  perform pg_temp.ok(pg_temp.prev(pt, solo[2]) = 3000, 'closure ended before the window: reference kept');

  -- closure ending inside the window
  perform pg_temp.tl(pt, '[["closed", 500], ["pilot", 400], ["closed", 100], ["pilot", 31]]'::jsonb);
  perform pg_temp.ok(pg_temp.prev(pt, solo[2]) is null, 'closure ending inside the window shows nothing');
  perform pg_temp.tl(pt, '[["closed", 500], ["pilot", 400], ["paused", 20], ["open", 10]]'::jsonb);
  perform pg_temp.ok(pg_temp.prev(pt, solo[2]) is null, 'paused period inside the window shows nothing');
  perform pg_temp.tl(pt, '[["closed", 500], ["pilot", 400], ["open", 100]]'::jsonb);
  perform pg_temp.ok(pg_temp.prev(pt, solo[2]) = 3000, 'pilot then open without a gap keeps the reference');
  perform pg_temp.tl(pt, '[["closed", 500], ["pilot", 400], ["paused", 3], ["open", 2]]'::jsonb);
  perform pg_temp.ok(pg_temp.prev(pt, solo[2]) = 3000, 'a pause after the reduction does not matter');

  -- store pause history
  perform pg_temp.tl(pt, base);
  perform pg_temp.pause_at(true, 20);
  perform pg_temp.pause_at(false, 10);
  perform pg_temp.ok(pg_temp.prev(pt, solo[2]) is null, 'store paused inside the window shows nothing');
  perform pg_temp.pause_at(true, 3);
  perform pg_temp.pause_at(false, 2);
  perform pg_temp.ok(pg_temp.prev(pt, solo[2]) is null, 'still nothing with a later pause');
  perform set_config('session_replication_role', 'replica', true);
  delete from public.shop_pause_log where reason = 'l97';
  perform set_config('session_replication_role', 'origin', true);
  perform pg_temp.pause_at(true, 3);
  perform pg_temp.pause_at(false, 2);
  perform pg_temp.ok(pg_temp.prev(pt, solo[2]) = 3000, 'a store pause after the reduction start does not remove the reference');
  perform set_config('session_replication_role', 'replica', true);
  delete from public.shop_pause_log where reason = 'l97';
  perform set_config('session_replication_role', 'origin', true);

  -- P = R
  perform pg_temp.hist(pt, solo[3], 'EUR', 2500, 100, 20);
  perform pg_temp.hist(pt, solo[3], 'EUR', 3000, 20, 5);
  perform pg_temp.hist(pt, solo[3], 'EUR', 2500, 5, null);
  perform pg_temp.ok(pg_temp.prev(pt, solo[3]) is null, 'P equal to R shows nothing');

  -- same instant rows in both uuid orders (zero length row dropped)
  for i in 1 .. 2 loop
    perform pg_temp.hist(pt, solo[3 + i], 'EUR', 3000, 100, 5);
    perform pg_temp.hist_id(v_ids[i], pt, solo[3 + i], 1000, 5, 5);
    perform pg_temp.hist(pt, solo[3 + i], 'EUR', 2499, 5, null);
    perform pg_temp.ok(pg_temp.prev(pt, solo[3 + i]) = 3000, 'same instant zero length row is ignored, uuid order ' || i);
  end loop;

  -- seconds long gap
  perform pg_temp.hist(pt, solo[6], 'EUR', 3000, 100, 5 + 10.0 / 86400);
  perform pg_temp.hist(pt, solo[6], 'EUR', 2499, 5, null);
  perform pg_temp.ok(pg_temp.prev(pt, solo[6]) = 3000, 'a gap of seconds keeps the reference');

  -- raised and lowered inside the window
  perform pg_temp.hist(pt, solo[7], 'EUR', 3000, 100, 25);
  perform pg_temp.hist(pt, solo[7], 'EUR', 2800, 25, 15);
  perform pg_temp.hist(pt, solo[7], 'EUR', 3200, 15, 5);
  perform pg_temp.hist(pt, solo[7], 'EUR', 2499, 5, null);
  perform pg_temp.ok(pg_temp.prev(pt, solo[7]) = 2800, 'lowest price inside the window is the reference');

  -- draft row carrying an activated_at is ignored
  perform pg_temp.hist(pt, solo[8], 'EUR', 3000, 100, 5);
  perform pg_temp.hist(pt, solo[8], 'EUR', 2499, 5, null);
  perform set_config('session_replication_role', 'replica', true);
  insert into public.market_variant_prices (market_id, variant_id, currency, price_cents, state, activated_at)
  values (pt, solo[8], 'EUR', 1000, 'draft', now() - interval '50 days');
  perform set_config('session_replication_role', 'origin', true);
  perform pg_temp.ok(pg_temp.prev(pt, solo[8]) = 3000, 'a draft row with activated_at never contributes');

  -- p_at before the run start, and DST / time zones with absolute instants
  perform pg_temp.tl_abs(pt, '[["closed", "2025-01-01 00:00:00+00"], ["pilot", "2026-12-01 00:00:00+00"]]'::jsonb);
  perform pg_temp.hist_abs(pt, solo[9], 3000, timestamptz '2027-01-01 00:00:00+00', t0);
  perform pg_temp.hist_abs(pt, solo[9], 2499, t0, null);
  perform pg_temp.ok(public.shop_variant_previous_price(solo[9], pt, 'EUR', t0 - interval '1 second') is null, 'p_at before the run start gives null');
  foreach tz in array array['UTC', 'Europe/Lisbon', 'America/New_York', 'Pacific/Auckland'] loop
    perform set_config('TimeZone', tz, true);
    perform pg_temp.ok(public.shop_variant_previous_price(solo[9], pt, 'EUR', t0) = 3000, 'at the run start (' || tz || ')');
    perform pg_temp.ok(public.shop_variant_previous_price(solo[9], pt, 'EUR', t0 + interval '720 hours' - interval '1 second') = 3000, 'last second of 720 hours (' || tz || ')');
    perform pg_temp.ok(public.shop_variant_previous_price(solo[9], pt, 'EUR', t0 + interval '720 hours') is null, 'after 720 hours (' || tz || ')');
  end loop;
  perform set_config('TimeZone', 'UTC', true);
  perform pg_temp.ok(not exists (select 1 from pg_proc where proname = 'shop_variant_previous_price' and prosrc like '%30 days%'), 'no calendar day interval left in the function');

  -- DB switch
  perform pg_temp.tl(pt, base);
  perform pg_temp.ok((select column_default from information_schema.columns where table_name = 'shop_settings' and column_name = 'previous_price_display') = 'false', 'switch defaults to false');
  perform pg_temp.ok(pg_temp.prev(pt, solo[2]) = 3000, 'switch on shows the reference');
  update public.shop_settings set previous_price_display = false;
  perform pg_temp.ok(pg_temp.prev(pt, solo[2]) is null, 'switch off returns null');
  got := public.shop_product(pt, (select product_id from public.product_variants where id = solo[2]), 'EUR', 'pt');
  perform pg_temp.ok(got->'product'->'variants'->0->'previousPriceCents' = 'null'::jsonb, 'switch off: product JSON carries null');
  update public.shop_settings set previous_price_display = true;
  perform pg_temp.ok(pg_get_functiondef('public.shop_settings_set(jsonb, int)'::regprocedure) like '%previous_price_display%', 'shop_settings_set accepts the switch');

  -- card rule: variant 1 30 -> 24.99, variant 2 20 -> 35 gives a null card, variants keep their own values
  perform pg_temp.hist(pt, mv[1], 'EUR', 3000, 100, 5);
  perform pg_temp.hist(pt, mv[1], 'EUR', 2499, 5, null);
  perform pg_temp.hist(pt, mv[2], 'EUR', 2000, 100, 5);
  perform pg_temp.hist(pt, mv[2], 'EUR', 3500, 5, null);
  got := public.shop_catalog(pt, null, 48, 0, 'EUR', 'pt');
  select e into item from jsonb_array_elements(got->'items') e where (e->>'id')::uuid = multi;
  perform pg_temp.ok((item->>'fromPriceCents')::int = 2499 and item->'previousPriceCents' = 'null'::jsonb, 'card null when another priced variant rose');
  got := public.shop_product(pt, multi, 'EUR', 'pt');
  perform pg_temp.ok((select e->>'previousPriceCents' from jsonb_array_elements(got->'product'->'variants') e where (e->>'id')::uuid = mv[1]) = '3000'
                     and (select e->'previousPriceCents' from jsonb_array_elements(got->'product'->'variants') e where (e->>'id')::uuid = mv[2]) = 'null'::jsonb,
                     'product page keeps each variant value');
  perform set_config('session_replication_role', 'replica', true);
  delete from public.market_variant_prices where variant_id = mv[2];
  perform set_config('session_replication_role', 'origin', true);
  perform pg_temp.hist(pt, mv[2], 'EUR', 4000, 100, 5);
  perform pg_temp.hist(pt, mv[2], 'EUR', 3500, 5, null);
  got := public.shop_catalog(pt, null, 48, 0, 'EUR', 'pt');
  select e into item from jsonb_array_elements(got->'items') e where (e->>'id')::uuid = multi;
  perform pg_temp.ok((item->>'fromPriceCents')::int = 2499 and (item->>'previousPriceCents')::int = 3000, 'card shows the lowest reference when every priced variant has one');

  -- guards (origin role)
  perform pg_temp.expect(format('insert into public.market_variant_prices (market_id, variant_id, currency, price_cents, state, activated_at) values (%L, %L, ''EUR'', 1000, ''active'', now() - interval ''100 days'')', pt, solo[10]), 'forbidden');
  perform pg_temp.expect(format('insert into public.market_variant_prices (market_id, variant_id, currency, price_cents, state, activated_at, retired_at) values (%L, %L, ''EUR'', 1000, ''retired'', now() - interval ''100 days'', now() - interval ''50 days'')', pt, solo[10]), 'forbidden');
  perform pg_temp.expect(format('insert into public.market_variant_prices (market_id, variant_id, currency, price_cents, state, created_at) values (%L, %L, ''EUR'', 1000, ''draft'', now() - interval ''100 days'')', pt, solo[10]), 'forbidden');
  perform pg_temp.expect(format('insert into public.market_variant_prices (market_id, variant_id, currency, price_cents, state, activated_at) values (%L, %L, ''EUR'', 1000, ''draft'', now())', pt, solo[10]), 'forbidden');
  perform pg_temp.expect(format('insert into public.market_state_log (market_id, from_state, to_state, reason, created_at) values (%L, ''pilot'', ''open'', ''x'', now() - interval ''1 day'')', pt), 'forbidden');
  perform pg_temp.expect(format('insert into public.market_variant_prices (market_id, variant_id, currency, price_cents, state, activated_at) values (%L, %L, ''EUR'', 1000, ''active'', now() + interval ''1 day'')', pt, solo[10]), 'forbidden');
  perform pg_temp.expect(format('insert into public.market_variant_prices (market_id, variant_id, currency, price_cents, state, activated_at, retired_at) values (%L, %L, ''EUR'', 1000, ''retired'', now(), now() + interval ''1 day'')', pt, solo[10]), 'forbidden');
  insert into public.market_variant_prices (market_id, variant_id, currency, price_cents, state, activated_at) values (pt, solo[13], 'EUR', 1000, 'active', now());
  insert into public.market_state_log (market_id, from_state, to_state, reason) values (pt, 'pilot', 'pilot', 'l97 default created_at');
  insert into public.market_variant_prices (market_id, variant_id, currency, price_cents) values (pt, solo[10], 'EUR', 1000) returning id into d;
  perform pg_temp.expect(format('update public.market_variant_prices set state = ''retired'', retired_at = now() - interval ''5 days'' where id = %L', d), 'forbidden');
  perform pg_temp.expect(format('update public.market_variant_prices set state = ''retired'', retired_at = now(), activated_at = now() - interval ''50 days'' where id = %L', d), 'forbidden');
  perform pg_temp.expect(format('update public.market_variant_prices set state = ''active'', activated_at = now() - interval ''10 days'' where id = %L', d), 'forbidden');
  perform pg_temp.expect(format('update public.market_variant_prices set state = ''active'', activated_at = now() + interval ''10 days'' where id = %L', d), 'forbidden');
  perform pg_temp.expect(format('update public.market_variant_prices set activated_at = now() where id = %L', d), 'forbidden');
  perform pg_temp.expect(format('update public.market_variant_prices set retired_at = now() where id = %L', d), 'forbidden');
  update public.market_variant_prices set state = 'active', activated_at = now() where id = d;
  perform pg_temp.expect(format('update public.market_variant_prices set state = ''retired'', retired_at = activated_at - interval ''1 second'' where id = %L', d), 'forbidden');
  perform pg_temp.expect(format('update public.market_variant_prices set state = ''retired'', retired_at = now() + interval ''1 day'' where id = %L', d), 'forbidden');
  update public.market_variant_prices set state = 'retired', retired_at = now() where id = d;
  perform pg_temp.ok((select state from public.market_variant_prices where id = d) = 'retired', 'legit draft, activate, retire flow works');
  insert into public.market_variant_prices (market_id, variant_id, currency, price_cents) values (pt, solo[11], 'EUR', 1000) returning id into d;
  update public.market_variant_prices set state = 'retired', retired_at = now() where id = d;
  perform pg_temp.ok((select activated_at from public.market_variant_prices where id = d) is null, 'legit draft retire keeps activated_at null');
  perform pg_temp.ok(not has_table_privilege('anon', 'public.market_state_log', 'insert')
                     and not has_table_privilege('authenticated', 'public.market_state_log', 'insert')
                     and not has_table_privilege('authenticated', 'public.market_state_log', 'update')
                     and not has_table_privilege('authenticated', 'public.market_state_log', 'delete')
                     and has_table_privilege('authenticated', 'public.market_state_log', 'select'), 'market_state_log grants narrowed');
  perform pg_temp.ok(not has_function_privilege('anon', 'public.shop_variant_previous_price(uuid, uuid, text, timestamptz)', 'execute')
                     and not has_function_privilege('authenticated', 'public.shop_variant_previous_price(uuid, uuid, text, timestamptz)', 'execute'),
                     'previous price function grants unchanged');

  -- the charged price, quote, cart and margin are identical with the switch off and on, with history present
  perform pg_temp.hist(pt, solo[12], 'EUR', 3000, 100, 5);
  perform pg_temp.hist(pt, solo[12], 'EUR', 2499, 5, null);
  update public.shop_settings set previous_price_display = false;
  pub_a := public.shop_variant_public_price(solo[12], pt, 'EUR');
  e_a := public.market_unit_economics_calc(solo[12], pt, 2499, true, 'EUR');
  q_a := public.shop_quote_calc(pt, 'PT', null, pg_temp.lines(solo[12], 2));
  perform public.shop_cart_create(h1, pt);
  c_a := public.shop_cart_add(h1, pt, solo[12], 2);
  perform pg_temp.ok(pg_temp.prev(pt, solo[12]) is null, 'switch off: no previous price');
  update public.shop_settings set previous_price_display = true;
  pub_b := public.shop_variant_public_price(solo[12], pt, 'EUR');
  e_b := public.market_unit_economics_calc(solo[12], pt, 2499, true, 'EUR');
  q_b := public.shop_quote_calc(pt, 'PT', null, pg_temp.lines(solo[12], 2));
  perform public.shop_cart_create(h2, pt);
  c_b := public.shop_cart_add(h2, pt, solo[12], 2);
  perform pg_temp.ok(pg_temp.prev(pt, solo[12]) = 3000, 'switch on: previous price present');
  perform pg_temp.ok(pub_a = pub_b and pub_b = 2499, 'public price identical');
  perform pg_temp.ok(e_a = e_b and e_b->>'status' = 'ok', 'margin identical');
  perform pg_temp.ok(q_a = q_b and q_b->>'status' = 'ok' and (q_b->>'subtotalCents')::bigint = 4998, 'quote identical');
  perform pg_temp.ok(c_a->'items'->0->'unitPriceCents' = '2499'::jsonb and c_a->'items'->0->'unitPriceCents' = c_b->'items'->0->'unitPriceCents', 'cart identical');
  perform pg_temp.ok((select i.added_price_cents from public.shop_cart_items i join public.shop_carts c on c.id = i.cart_id where c.token_hash = h2) = 2499, 'cart snapshot is the charged price');
end $$;

rollback;
