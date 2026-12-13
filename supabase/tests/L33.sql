-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L33.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY)
-- Needs the migrations up to 20270107000100, the seeded PT market, the gelato provider and two active authorial variations of distinct products.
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

create function pg_temp.rev(p_hash bytea) returns int
language sql as $$ select revision from public.shop_carts where token_hash = p_hash $$;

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

create function pg_temp.co(p_n int, p_variant uuid, p_market uuid, p_terms uuid, p_attach boolean default true) returns jsonb
language plpgsql as $$
declare
  h bytea := decode(repeat(lpad(p_n::text, 2, '0'), 32), 'hex');
  got jsonb;
begin
  perform public.shop_cart_create(h, p_market);
  perform public.shop_cart_add(h, p_market, p_variant, 1);
  got := public.shop_checkout_begin(
    h, pg_temp.rev(h), 'l33-' || p_n,
    '{"name":"Ana","line1":"Rua 1","city":"Lisboa","postalCode":"1000-001","country":"PT"}'::jsonb,
    '{"email":"ana@example.pt","name":"Ana","phone":"+351 912 345 678"}'::jsonb, p_terms, true);
  if p_attach then
    perform public.shop_checkout_attach((got->>'checkoutId')::uuid, 'cs_l33_' || p_n);
  end if;
  return got;
end $$;

create function pg_temp.ev(p_id text, p_kind text, p_n int, p_session uuid, p_pi text, p_amount bigint,
                           p_currency text default 'EUR') returns jsonb
language plpgsql as $$
declare
  got jsonb;
begin
  got := public.gateway_event_ingest('stripe', p_id, 'checkout.session.completed', false, jsonb_strip_nulls(
    jsonb_build_object(
      'kind', p_kind,
      'refs', jsonb_build_object('sessionId', 'cs_l33_' || p_n, 'paymentId', p_pi,
                                 'reference', jsonb_build_object('kind', 'checkout', 'id', p_session)),
      'money', case when p_amount is null then null
                    else jsonb_build_object('amountCents', p_amount, 'currency', p_currency) end,
      'method', 'card', 'methodDetail', jsonb_build_object('type', 'card'))));
  return public.gateway_event_process((got->>'event_id')::uuid, false);
end $$;

do $$
declare
  vs uuid[] := array(
    select x.id from (
      select distinct on (pv.product_id) pv.id
        from public.product_variants pv
        join public.products pr on pr.id = pv.product_id
       where pv.status = 'active' and pr.status = 'active' and pr.offer = 'authorial'
         and not exists (select 1 from public.stock_items si
                           join public.stock_balances sb on sb.item_id = si.id
                          where si.variant_id = pv.id and (sb.physical <> 0 or sb.reserved <> 0))
       order by pv.product_id, pv.id
    ) x order by x.id limit 2);
  a uuid; b uuid;
  pt uuid := (select id from public.markets where country_code = 'PT');
  terms uuid;
  c jsonb[] := array[]::jsonb[];
  k uuid[] := array[]::uuid[];
  s uuid[] := array[]::uuid[];
  t bigint[] := array[]::bigint[];
  i int;
  got jsonb;
  again jsonb;
  co public.shop_checkouts;
  cnt int;
  st text;
  evid uuid;
begin
  if cardinality(vs) < 2 or pt is null then
    raise exception 'needs two active authorial variations of distinct products and the seeded PT market';
  end if;
  a := vs[1]; b := vs[2];

  update public.product_variants set supply = 'external' where id in (a, b);
  update public.pod_providers set active = true, environment = 'production' where code = 'gelato';
  update public.payment_method_catalog set fee_bps = 150, fee_fixed_cents = 25, fee_currency = 'EUR' where code = 'card';
  update public.markets
     set tax_mode = 'not_collected', duty_mode = 'dap', shipping_mode = 'quoted',
         offers = '{authorial}',
         state = 'pilot', locales = '{pt-BR}', default_locale = 'pt-BR'
   where id = pt;
  update public.shop_margin_floors set min_cents = 352 where currency = 'EUR';
  insert into public.market_payment_methods (market_id, method, enabled) values (pt, 'card', true);
  perform pg_temp.mk(a, 'uid-l33-a');
  perform pg_temp.mk(b, 'uid-l33-b');
  update public.shop_settings set max_quantity_per_item = 10, max_cart_lines = 20;
  insert into public.market_variant_prices (market_id, variant_id, currency, price_cents, state, activated_at)
  values (pt, a, 'EUR', 1406, 'active', now()), (pt, b, 'EUR', 1900, 'active', now());
  insert into public.legal_document_versions (kind, locale, version_label, content_hash)
  values ('terms', 'pt-BR', 'l33-v1', repeat('a', 64)) returning id into terms;

  perform pg_temp.as_role('service_role');
  for i in 1..11 loop
    c := c || pg_temp.co(i, a, pt, terms, i not in (8, 9, 10));
    k := k || (c[i]->>'checkoutId')::uuid;
    s := s || (c[i]->>'sessionId')::uuid;
    t := t || (c[i]->>'totalCents')::bigint;
  end loop;

  -- 1 paid: checkout.session.completed with payment_status paid
  got := pg_temp.ev('evt_l33_1', 'payment.succeeded', 1, s[1], 'pi_l33_1', t[1]);
  if got->>'state' <> 'processed' or got->>'result' <> 'checkout_settled' or got->>'payment_id' is null
     or jsonb_typeof(got->'expired_sessions') <> 'array' then
    raise exception 'paid event must settle: %', got;
  end if;
  perform pg_temp.owner();
  select * into co from public.shop_checkouts where id = k[1];
  if co.state <> 'paid' or co.order_id is null or co.paid_at is null then
    raise exception 'paid checkout must hold the order: %', to_jsonb(co);
  end if;
  select count(*) into cnt from public.payments p
   where p.provider = 'stripe' and p.external_ref = 'pi_l33_1' and p.amount_cents = t[1] and p.method = 'card';
  if cnt <> 1 then raise exception 'one gateway receipt for pi_l33_1 expected, got %', cnt; end if;
  select state into st from public.payment_sessions where id = s[1];
  if st <> 'succeeded' then raise exception 'session must be succeeded, got %', st; end if;
  select id into evid from public.payment_gateway_events where event_id = 'evt_l33_1';
  if not exists (select 1 from public.payment_gateway_events
                  where id = evid and state = 'processed' and session_id = s[1] and payment_id = (got->>'payment_id')::uuid) then
    raise exception 'event row must be processed with session and payment';
  end if;
  if not exists (select 1 from public.payments where provider = 'stripe' and external_ref = 'pi_l33_1'
                    and method_detail ->> 'type' = 'card') then
    raise exception 'receipt must carry the sanitized method detail';
  end if;

  -- redelivery: same event id answers replayed; another event id for the same payment replays settle
  perform pg_temp.as_role('service_role');
  again := public.gateway_event_process(evid, false);
  if (again->>'replayed')::boolean is not true then raise exception 'same event must replay: %', again; end if;
  again := pg_temp.ev('evt_l33_1b', 'payment.succeeded', 1, s[1], 'pi_l33_1', t[1]);
  if again->>'result' <> 'checkout_replayed' or again->>'payment_id' is distinct from got->>'payment_id' then
    raise exception 'second event for the same payment must replay the same order: %', again;
  end if;
  perform pg_temp.owner();
  select count(*) into cnt from public.orders where idempotency_key = 'checkout:' || k[1];
  if cnt <> 1 then raise exception 'exactly one order per checkout, got %', cnt; end if;
  perform pg_temp.as_role('service_role');

  -- 2 pending (unpaid) then async success; stale processing after paid does not regress
  got := pg_temp.ev('evt_l33_2a', 'payment.processing', 2, s[2], 'pi_l33_2', null);
  if got->>'state' <> 'processed' then raise exception 'pending event must be processed: %', got; end if;
  perform pg_temp.owner();
  select * into co from public.shop_checkouts where id = k[2];
  select state into st from public.payment_sessions where id = s[2];
  if co.state <> 'processing' or st <> 'processing' or co.order_id is not null then
    raise exception 'pending must mark checkout and session processing without an order: % %', co.state, st;
  end if;
  perform pg_temp.as_role('service_role');
  got := pg_temp.ev('evt_l33_2b', 'payment.succeeded', 2, s[2], 'pi_l33_2', t[2]);
  if got->>'result' <> 'checkout_settled' then raise exception 'async success must settle: %', got; end if;
  got := pg_temp.ev('evt_l33_2c', 'payment.processing', 2, s[2], 'pi_l33_2', null);
  if got->>'state' <> 'processed' then raise exception 'stale processing must be processed: %', got; end if;
  perform pg_temp.owner();
  select state into st from public.shop_checkouts where id = k[2];
  if st <> 'paid' then raise exception 'processing after paid must not regress, got %', st; end if;
  select state into st from public.payment_sessions where id = s[2];
  if st <> 'succeeded' then raise exception 'session must stay succeeded, got %', st; end if;
  perform pg_temp.as_role('service_role');

  -- 3 failed (async_payment_failed): no order, cart kept; a late payment on a failed checkout goes to review as a processed event
  got := pg_temp.ev('evt_l33_3a', 'payment.failed', 3, s[3], 'pi_l33_3', null);
  perform pg_temp.owner();
  select * into co from public.shop_checkouts where id = k[3];
  select state into st from public.payment_sessions where id = s[3];
  if got->>'state' <> 'processed' or co.state <> 'failed' or st <> 'failed' or co.order_id is not null then
    raise exception 'failed must mark checkout and session failed without an order: % % %', got, co.state, st;
  end if;
  select count(*) into cnt from public.shop_cart_items where cart_id = co.cart_id;
  if cnt <> 1 then raise exception 'the cart of a failed checkout must be kept'; end if;
  perform pg_temp.as_role('service_role');
  got := pg_temp.ev('evt_l33_3b', 'payment.succeeded', 3, s[3], 'pi_l33_3', t[3]);
  if got->>'state' <> 'processed' or got->>'result' <> 'checkout_review' then
    raise exception 'payment after failure must be a processed review: %', got;
  end if;
  perform pg_temp.owner();
  select count(*) into cnt from public.payment_exceptions where session_id = s[3] and state = 'open' and kind = 'settle_failed';
  if cnt <> 1 then raise exception 'review must leave one open exception, got %', cnt; end if;
  if exists (select 1 from public.orders where idempotency_key = 'checkout:' || k[3]) then
    raise exception 'no order may exist for a failed checkout';
  end if;
  perform pg_temp.as_role('service_role');

  -- 4 expired: no order; a repeated or stale failure does not regress it
  got := pg_temp.ev('evt_l33_4a', 'session.expired', 4, s[4], null, null);
  got := pg_temp.ev('evt_l33_4b', 'payment.failed', 4, s[4], null, null);
  perform pg_temp.owner();
  select * into co from public.shop_checkouts where id = k[4];
  select state into st from public.payment_sessions where id = s[4];
  if co.state <> 'expired' or st <> 'expired' or co.order_id is not null then
    raise exception 'expired must stay expired without an order: % %', co.state, st;
  end if;
  perform pg_temp.as_role('service_role');

  -- 5 late: payment after expiry is honored by settle with a late_payment exception
  got := pg_temp.ev('evt_l33_5a', 'session.expired', 5, s[5], null, null);
  got := pg_temp.ev('evt_l33_5b', 'payment.succeeded', 5, s[5], 'pi_l33_5', t[5]);
  if got->>'result' <> 'checkout_settled' then raise exception 'late payment must be settled: %', got; end if;
  perform pg_temp.owner();
  select * into co from public.shop_checkouts where id = k[5];
  if co.state <> 'paid' or co.order_id is null then raise exception 'late payment must pay the checkout: %', co.state; end if;
  select count(*) into cnt from public.payment_exceptions where session_id = s[5] and kind = 'late_payment' and state = 'open';
  if cnt <> 1 then raise exception 'late payment must open one late_payment exception, got %', cnt; end if;
  perform pg_temp.as_role('service_role');

  -- 6 amount mismatch: processed event, review, exception, no order, no receipt
  got := pg_temp.ev('evt_l33_6', 'payment.succeeded', 6, s[6], 'pi_l33_6', t[6] - 1);
  if got->>'state' <> 'processed' or got->>'result' <> 'checkout_review' or got->>'payment_id' is not null then
    raise exception 'amount mismatch must be a processed review: %', got;
  end if;
  perform pg_temp.owner();
  select state into st from public.shop_checkouts where id = k[6];
  if st <> 'review' then raise exception 'mismatch checkout must be in review, got %', st; end if;
  select count(*) into cnt from public.payment_exceptions where session_id = s[6] and kind = 'amount_mismatch' and state = 'open';
  if cnt <> 1 then raise exception 'one amount_mismatch exception expected, got %', cnt; end if;
  if exists (select 1 from public.orders where idempotency_key = 'checkout:' || k[6])
     or exists (select 1 from public.payments where external_ref = 'pi_l33_6') then
    raise exception 'mismatch creates no order and no receipt';
  end if;
  perform pg_temp.as_role('service_role');

  -- 7 out of order: success first, then stale pending and expiry events change nothing
  got := pg_temp.ev('evt_l33_7a', 'payment.succeeded', 7, s[7], 'pi_l33_7', t[7]);
  got := pg_temp.ev('evt_l33_7b', 'session.expired', 7, s[7], null, null);
  got := pg_temp.ev('evt_l33_7c', 'payment.processing', 7, s[7], null, null);
  got := pg_temp.ev('evt_l33_7d', 'payment.failed', 7, s[7], null, null);
  perform pg_temp.owner();
  select state into st from public.shop_checkouts where id = k[7];
  if st <> 'paid' then raise exception 'stale events after paid must not regress, got %', st; end if;
  select state into st from public.payment_sessions where id = s[7];
  if st <> 'succeeded' then raise exception 'session must stay succeeded, got %', st; end if;
  select count(*) into cnt from public.orders where idempotency_key = 'checkout:' || k[7];
  if cnt <> 1 then raise exception 'one order expected, got %', cnt; end if;
  perform pg_temp.as_role('service_role');

  -- unknown session: orphan payment exception, processed
  got := public.gateway_event_ingest('stripe', 'evt_l33_orphan', 'checkout.session.completed', false,
    jsonb_build_object('kind', 'payment.succeeded',
      'refs', jsonb_build_object('sessionId', 'cs_l33_unknown', 'paymentId', 'pi_l33_orphan',
                                 'reference', jsonb_build_object('kind', 'checkout', 'id', gen_random_uuid())),
      'money', jsonb_build_object('amountCents', 100, 'currency', 'EUR')));
  again := public.gateway_event_process((got->>'event_id')::uuid, false);
  if again->>'state' <> 'processed' or again->>'result' <> 'orphan_payment' then
    raise exception 'unknown session must be a processed orphan payment: %', again;
  end if;
  perform pg_temp.owner();
  select count(*) into cnt from public.payment_exceptions where kind = 'orphan_payment' and details ->> 'payment_ref' = 'pi_l33_orphan';
  if cnt <> 1 then raise exception 'one orphan_payment exception expected, got %', cnt; end if;
  perform pg_temp.as_role('service_role');

  -- event before attach: retry (failed with backoff), then settles once the session is attached
  got := pg_temp.ev('evt_l33_8', 'payment.succeeded', 8, s[8], 'pi_l33_8', t[8]);
  if got->>'state' <> 'failed' or (got->>'retry')::boolean is not true then
    raise exception 'event before attach must retry: %', got;
  end if;
  perform public.shop_checkout_attach(k[8], 'cs_l33_8');
  got := public.gateway_event_process((select id from public.payment_gateway_events where event_id = 'evt_l33_8'), false);
  if got->>'state' <> 'processed' or got->>'result' <> 'checkout_settled' then
    raise exception 'retry after attach must settle: %', got;
  end if;

  -- livemode mismatch stays ignored without touching the checkout
  got := public.gateway_event_ingest('stripe', 'evt_l33_live', 'checkout.session.completed', true,
    jsonb_build_object('kind', 'payment.processing',
      'refs', jsonb_build_object('sessionId', 'cs_l33_1')));
  again := public.gateway_event_process((got->>'event_id')::uuid, false);
  if again->>'state' <> 'ignored' or again->>'reason' <> 'livemode_mismatch' then
    raise exception 'livemode mismatch must stay ignored: %', again;
  end if;

  -- 9 failed unattached session found by reference: orphan payment (processed), never settled
  perform public.shop_checkout_attach(k[9], null, true);
  got := pg_temp.ev('evt_l33_9', 'payment.succeeded', 9, s[9], 'pi_l33_9', t[9]);
  if got->>'state' <> 'processed' or got->>'result' <> 'orphan_payment' then
    raise exception 'payment for a failed unattached session must be an orphan payment: %', got;
  end if;
  got := pg_temp.ev('evt_l33_9b', 'payment.processing', 9, s[9], null, null);
  if got->>'state' <> 'ignored' then raise exception 'non-payment kind must be ignored: %', got; end if;

  -- 10 unattached past the retry cap: exception, processed
  got := pg_temp.ev('evt_l33_10', 'payment.succeeded', 10, s[10], 'pi_l33_10', t[10]);
  if got->>'state' <> 'failed' then raise exception 'first attempt must retry: %', got; end if;
  perform pg_temp.owner();
  update public.payment_gateway_events set attempts = 7, next_attempt_at = now() where event_id = 'evt_l33_10';
  perform pg_temp.as_role('service_role');
  got := public.gateway_event_process((select id from public.payment_gateway_events where event_id = 'evt_l33_10'), false);
  if got->>'state' <> 'processed' or got->>'result' <> 'checkout_unattached' then
    raise exception 'event past the cap must be processed with an exception: %', got;
  end if;
  perform pg_temp.owner();
  select count(*) into cnt from public.payment_exceptions where session_id = s[10] and kind = 'settle_failed' and state = 'open';
  if cnt <> 1 then raise exception 'one settle_failed exception expected, got %', cnt; end if;
  perform pg_temp.as_role('service_role');

  -- 11 sibling: late payment on session A while B (live) exists -> B expired and returned, also on replay and by the sweep helper
  perform pg_temp.owner();
  update public.payment_sessions set state = 'expired' where id = s[11];
  insert into public.payment_sessions (provider, kind, checkout_id, amount_cents, currency, state, expires_at, idempotency_key)
  values ('stripe', 'checkout', k[11], t[11], 'EUR', 'created', now() + interval '10 minutes', 'l33-sib');
  update public.payment_sessions set external_id = 'cs_l33_sib', state = 'open' where idempotency_key = 'l33-sib';
  perform pg_temp.as_role('service_role');
  got := pg_temp.ev('evt_l33_11', 'payment.succeeded', 11, s[11], 'pi_l33_11', t[11]);
  if got->>'result' <> 'checkout_settled' or jsonb_array_length(got->'expired_sessions') <> 1
     or got->'expired_sessions'->0->>'external_id' <> 'cs_l33_sib' then
    raise exception 'sibling must be expired and returned: %', got;
  end if;
  again := public.gateway_event_process((select id from public.payment_gateway_events where event_id = 'evt_l33_11'), false);
  if (again->>'replayed')::boolean is not true or jsonb_array_length(again->'expired_sessions') <> 1 then
    raise exception 'replay must return the siblings again: %', again;
  end if;
  perform pg_temp.owner();
  select state into st from public.payment_sessions where idempotency_key = 'l33-sib';
  if st <> 'expired' then raise exception 'sibling must be expired, got %', st; end if;
  perform pg_temp.as_role('service_role');

  -- grants: the internal functions are not callable
  perform pg_temp.as_role('authenticated');
  perform pg_temp.expect(
    'select public.gateway_event_checkout(null::public.payment_gateway_events, null::public.payment_sessions, ''x'', 1, ''EUR'')',
    'permission denied');
  perform pg_temp.expect('select public.gateway_event_checkout_lock(null::public.payment_gateway_events)', 'permission denied');
  perform pg_temp.as_role('service_role');
  perform pg_temp.expect(
    'select public.gateway_event_checkout(null::public.payment_gateway_events, null::public.payment_sessions, ''x'', 1, ''EUR'')',
    'permission denied');
  perform pg_temp.expect('select public.gateway_expired_siblings(null, interval ''1 day'')', 'permission denied');
  perform pg_temp.owner();
end $$;

rollback;
