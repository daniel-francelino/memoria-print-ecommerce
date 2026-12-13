-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L32.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY)
-- Needs the migrations up to 20270106000100, the seeded PT market, the gelato provider and two active authorial variations of distinct products.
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

create function pg_temp.facts(p_ref text, p_amount bigint, p_currency text default 'EUR') returns jsonb
language sql as $$
  select jsonb_build_object('paymentRef', p_ref, 'amountCents', p_amount, 'currency', p_currency, 'method', 'card',
                            'methodDetail', jsonb_build_object('brand', 'visa', 'last4', '4242'))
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

create function pg_temp.open_checkout(p_hash bytea, p_idem text, p_ext text, p_ship jsonb, p_cust jsonb, p_terms uuid) returns jsonb
language plpgsql as $$
declare
  got jsonb;
begin
  got := public.shop_checkout_begin(p_hash, pg_temp.rev(p_hash), p_idem, p_ship, p_cust, p_terms, true);
  perform public.shop_checkout_attach((got->>'checkoutId')::uuid, p_ext);
  return got;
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
  h1 bytea := decode(repeat('11', 32), 'hex');
  h2 bytea := decode(repeat('22', 32), 'hex');
  h3 bytea := decode(repeat('44', 32), 'hex');
  h4 bytea := decode(repeat('55', 32), 'hex');
  ex uuid;
  ship jsonb := '{"name":"Ana","line1":"Rua 1","city":"Lisboa","postalCode":"1000-001","country":"PT"}';
  cust jsonb := '{"email":"Ana@Example.pt","name":"Ana","phone":"+351 912 345 678"}';
  terms uuid;
  c1 jsonb; c2 jsonb; c3 jsonb;
  k1 uuid; k2 uuid; k3 uuid;
  s1 uuid; s2 uuid; s3 uuid;
  total1 bigint;
  got jsonb;
  again jsonb;
  co public.shop_checkouts;
  o public.orders;
  cnt int;
  n bigint;
  st text;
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
  perform pg_temp.mk(a, 'uid-l32-a');
  perform pg_temp.mk(b, 'uid-l32-b');
  update public.shop_settings set max_quantity_per_item = 10, max_cart_lines = 20;
  insert into public.market_variant_prices (market_id, variant_id, currency, price_cents, state, activated_at)
  values (pt, a, 'EUR', 1406, 'active', now()), (pt, b, 'EUR', 1900, 'active', now());
  insert into public.legal_document_versions (kind, locale, version_label, content_hash)
  values ('terms', 'pt-BR', 'l32-v1', repeat('a', 64)) returning id into terms;

  insert into public.customers (name, email) values ('Existing Ana', 'ana@example.pt') returning id into ex;
  perform pg_temp.as_role('service_role');
  perform public.shop_cart_create(h1, pt);
  perform public.shop_cart_add(h1, pt, a, 2);
  perform public.shop_cart_add(h1, pt, b, 1);
  perform public.shop_cart_create(h2, pt);
  perform public.shop_cart_add(h2, pt, b, 1);
  perform public.shop_cart_create(h3, pt);
  perform public.shop_cart_add(h3, pt, a, 1);
  c1 := pg_temp.open_checkout(h1, 'l32-1', 'cs_l32_1', ship, cust, terms);
  c2 := pg_temp.open_checkout(h2, 'l32-2', 'cs_l32_2', ship, cust, terms);
  c3 := pg_temp.open_checkout(h3, 'l32-3', 'cs_l32_3', ship, cust, terms);
  k1 := (c1->>'checkoutId')::uuid; s1 := (c1->>'sessionId')::uuid; total1 := (c1->>'totalCents')::bigint;
  k2 := (c2->>'checkoutId')::uuid; s2 := (c2->>'sessionId')::uuid;
  k3 := (c3->>'checkoutId')::uuid; s3 := (c3->>'sessionId')::uuid;

  -- grants
  perform pg_temp.as_role('anon');
  perform pg_temp.expect(format('select public.shop_checkout_settle(%L, %L, %L)', k1, s1, pg_temp.facts('pi_x', total1)), 'permission denied');
  perform pg_temp.as_role('authenticated');
  perform pg_temp.expect(format('select public.shop_checkout_settle(%L, %L, %L)', k1, s1, pg_temp.facts('pi_x', total1)), 'permission denied');
  perform pg_temp.as_role('service_role');
  perform pg_temp.expect(format('select public.shop_checkout_settle_answer(%L, false)', k1), 'permission denied');

  -- unusable arguments are the only errors
  perform pg_temp.expect(format('select public.shop_checkout_settle(%L, %L, null)', k1, s1), 'settle_facts_invalid');
  perform pg_temp.expect(format('select public.shop_checkout_settle(null, %L, %L)', s1, pg_temp.facts('pi_x', total1)), 'settle_facts_invalid');
  perform pg_temp.expect(
    format('select public.shop_checkout_settle(gen_random_uuid(), %L, %L)', s1, pg_temp.facts('pi_x', total1)), 'checkout_not_found');
  perform pg_temp.expect(
    format('select public.shop_checkout_settle(%L, %L, %L)', k1, s2, pg_temp.facts('pi_x', total1)), 'gateway_record_invalid');

  -- amount mismatch: money is not lost, the checkout goes to review with an exception, no order
  got := public.shop_checkout_settle(k1, s1, pg_temp.facts('pi_l32_1', total1 - 1));
  if got->>'status' <> 'review' or got->>'reason' <> 'amount_mismatch' then
    raise exception 'amount mismatch must go to review: %', got;
  end if;
  got := public.shop_checkout_settle(k1, s1, pg_temp.facts('pi_l32_1', total1, 'USD'));
  if got->>'status' <> 'review' or got->>'reason' <> 'currency_mismatch' then
    raise exception 'currency mismatch must go to review: %', got;
  end if;
  perform pg_temp.owner();
  select * into co from public.shop_checkouts where id = k1;
  if co.state <> 'review' or co.paid_at is null or co.order_id is not null then
    raise exception 'review checkout must hold paid_at and no order: %', to_jsonb(co);
  end if;
  select count(*) into cnt from public.payment_exceptions
   where state = 'open' and kind in ('amount_mismatch', 'currency_mismatch') and session_id = s1;
  if cnt <> 2 then raise exception 'one open exception per mismatch kind expected, got %', cnt; end if;
  if exists (select 1 from public.orders where idempotency_key = 'checkout:' || k1)
     or exists (select 1 from public.payments where external_ref = 'pi_l32_1') then
    raise exception 'no order and no payment may exist after a failed settle';
  end if;
  perform pg_temp.as_role('service_role');

  -- settle: customer, order, charges, receivable, receipt
  got := public.shop_checkout_settle(k1, s1, pg_temp.facts('pi_l32_1', total1));
  if got->>'status' <> 'settled' or (got->>'replayed')::boolean or got->>'state' <> 'paid'
     or got->>'orderId' is null or got->>'receivableId' is null or got->>'paymentId' is null or got->>'customerId' is null then
    raise exception 'settle must create everything: %', got;
  end if;
  perform pg_temp.owner();
  select * into o from public.orders where id = (got->>'orderId')::uuid;
  if o.channel <> 'site' or o.status <> 'confirmed' or o.payment_terms <> 'prepaid' or o.currency <> 'EUR'
     or o.idempotency_key <> 'checkout:' || k1 or o.delivery_address is distinct from (select ship_to || '{"recipient":"Ana"}'::jsonb from public.shop_checkouts where id = k1)
     or o.customer_id <> (got->>'customerId')::uuid then
    raise exception 'order must be a confirmed prepaid site order with the snapshot address: %', to_jsonb(o);
  end if;
  select * into co from public.shop_checkouts where id = k1;
  if co.state <> 'paid' or co.order_id <> o.id or co.paid_at is null then
    raise exception 'checkout must be paid and linked: %', to_jsonb(co);
  end if;
  select count(*) into cnt from public.order_items where order_id = o.id;
  if cnt <> 2 then raise exception 'two order lines expected, got %', cnt; end if;
  select coalesce(sum(amount_cents), 0) into n from public.order_charges where order_id = o.id and kind = 'shipping';
  if n <> co.shipping_cents then raise exception 'shipping charge must equal the checkout shipping'; end if;
  select agreed_cents into n from public.order_totals where order_id = o.id;
  if n <> co.total_cents then raise exception 'order total must equal the checkout total'; end if;
  select count(*) into cnt from public.receivables r
   where r.order_id = o.id and r.base_cents = co.total_cents and r.currency = 'EUR' and r.customer_id = o.customer_id;
  if cnt <> 1 then raise exception 'one receivable with base = total expected'; end if;
  select count(*) into cnt from public.payments p
   where p.id = (got->>'paymentId')::uuid and p.kind = 'receipt' and p.source = 'gateway' and p.provider = 'stripe'
     and p.external_ref = 'pi_l32_1' and p.amount_cents = co.total_cents and p.effect_cents = co.total_cents
     and p.currency = 'EUR' and p.method = 'card' and p.method_detail = '{"brand":"visa","last4":"4242"}'::jsonb;
  if cnt <> 1 then raise exception 'one gateway receipt expected'; end if;
  select state into st from public.payment_sessions where id = s1;
  if st <> 'succeeded' then raise exception 'session must be succeeded, got %', st; end if;
  select count(*) into cnt from public.payment_exceptions
   where session_id = s1 and kind in ('amount_mismatch', 'currency_mismatch') and state = 'open';
  if cnt <> 0 then raise exception 'exceptions of a settled checkout must be resolved'; end if;
  select count(*) into cnt from public.customers where email_norm = 'ana@example.pt';
  if cnt <> 2 or o.customer_id = ex or (select name from public.customers where id = ex) <> 'Existing Ana' then
    raise exception 'a new site customer is created and the existing one is untouched';
  end if;
  select count(*) into cnt from public.payment_installments
   where receivable_id = (got->>'receivableId')::uuid and amount_cents = co.total_cents and due_date = current_date;
  if cnt <> 1 then raise exception 'one installment for the total due today expected'; end if;
  select count(*) into cnt from public.shop_cart_items i join public.shop_carts k on k.id = i.cart_id where k.token_hash = h1;
  if cnt <> 0 then raise exception 'the cart of a settled checkout must be emptied'; end if;
  select count(*) into cnt from public.jobs where payload::text like '%' || k1::text || '%';
  if cnt <> 0 then raise exception 'no job may be enqueued while no handler exists'; end if;
  perform pg_temp.as_role('service_role');

  -- repeat returns the same order and creates nothing
  again := public.shop_checkout_settle(k1, s1, pg_temp.facts('pi_l32_1', total1));
  if again->>'status' <> 'settled' or (again->>'replayed')::boolean is not true or again->>'orderId' <> got->>'orderId'
     or again->>'paymentId' <> got->>'paymentId' or again->>'receivableId' <> got->>'receivableId' then
    raise exception 'replay must return the same order: %', again;
  end if;
  again := public.shop_checkout_settle(k1, s1, pg_temp.facts('pi_other', total1 + 5));
  if again->>'orderId' <> got->>'orderId' or (again->>'replayed')::boolean is not true then
    raise exception 'replay ignores the new facts: %', again;
  end if;
  perform pg_temp.owner();
  select count(*) into cnt from public.payment_exceptions
   where kind = 'duplicate_charge' and state = 'open' and dedupe_key = 'duplicate_charge:stripe:pi_other'
     and details->>'payment_ref' = 'pi_other' and details->>'receivable_id' = got->>'receivableId';
  if cnt <> 1 then raise exception 'a replay with another payment ref must open duplicate_charge'; end if;
  select count(*) into cnt from public.payments where receivable_id = (got->>'receivableId')::uuid;
  if cnt <> 1 then raise exception 'replay must not record a second payment'; end if;
  select count(*) into cnt from public.orders where idempotency_key = 'checkout:' || k1;
  if cnt <> 1 then raise exception 'replay must not create a second order'; end if;
  perform pg_temp.as_role('service_role');

  -- failure inside the body: undone, review, exception, no raise
  got := public.shop_checkout_settle(k2, s2, jsonb_build_object('amountCents', (c2->>'totalCents')::bigint, 'currency', 'EUR'));
  if got->>'status' <> 'review' or got->>'reason' <> 'settle_facts_invalid' then
    raise exception 'a missing payment ref must go to review: %', got;
  end if;
  got := public.shop_checkout_settle(k2, s2, pg_temp.facts('pi_l32_1', (c2->>'totalCents')::bigint));
  if got->>'status' <> 'review' or got->>'reason' <> 'gateway_record_invalid' then
    raise exception 'a payment ref already recorded must go to review: %', got;
  end if;
  perform pg_temp.owner();
  select * into co from public.shop_checkouts where id = k2;
  if co.state <> 'review' or co.order_id is not null then raise exception 'k2 must be in review without order'; end if;
  if exists (select 1 from public.orders where idempotency_key = 'checkout:' || k2)
     or exists (select 1 from public.payments where external_ref = 'pi_l32_2') then
    raise exception 'the failed body must leave no order and no payment';
  end if;
  select count(*) into cnt from public.payment_exceptions
   where kind = 'settle_failed' and state = 'open' and session_id = s2 and details->>'checkout_id' = k2::text;
  if cnt <> 2 then raise exception 'one open settle_failed exception per payment ref, got %', cnt; end if;
  select state into st from public.payment_sessions where id = s2;
  if st <> 'succeeded' then raise exception 'a matched amount must leave the session succeeded, got %', st; end if;
  perform pg_temp.as_role('service_role');

  -- a retry from review settles and resolves the exception
  got := public.shop_checkout_settle(k2, s2, pg_temp.facts('pi_l32_2', (c2->>'totalCents')::bigint));
  if got->>'status' <> 'settled' or got->>'state' <> 'paid' then
    raise exception 'review must settle on retry: %', got;
  end if;
  perform pg_temp.owner();
  select count(*) into cnt from public.payment_exceptions where kind = 'settle_failed' and state = 'open' and session_id = s2;
  if cnt <> 2 then raise exception 'exceptions of other payment refs must stay open, got %', cnt; end if;
  select count(*) into cnt from public.payment_exceptions where kind = 'late_payment' and session_id = s2;
  if cnt <> 0 then raise exception 'a retry from review is not a late payment'; end if;
  select count(*) into cnt from public.customers where email_norm = 'ana@example.pt';
  if cnt <> 3 then raise exception 'each settled checkout creates its own site customer'; end if;
  perform pg_temp.as_role('service_role');

  -- a late payment on an expired checkout is honored (expired -> paid) and flagged
  perform pg_temp.owner();
  update public.shop_checkouts set state = 'expired' where id = k3;
  update public.payment_sessions set state = 'expired' where id = s3;
  perform pg_temp.as_role('service_role');
  got := public.shop_checkout_settle(k3, s3, pg_temp.facts('pi_l32_3', (c3->>'totalCents')::bigint));
  if got->>'status' <> 'settled' or got->>'state' <> 'paid' then
    raise exception 'expired checkout must settle when paid late: %', got;
  end if;
  perform pg_temp.owner();
  select count(*) into cnt from public.payment_exceptions where kind = 'late_payment' and session_id = s3 and state = 'open';
  if cnt <> 1 then raise exception 'late payment must open an exception'; end if;
  perform pg_temp.as_role('service_role');

  -- a failed checkout cannot become paid: review is unreachable, the exception keeps the money visible, nothing raises
  perform public.shop_cart_create(h4, pt);
  perform public.shop_cart_add(h4, pt, a, 1);
  c1 := public.shop_checkout_begin(h4, pg_temp.rev(h4), 'l32-4', ship, cust, terms, true);
  got := public.shop_checkout_attach((c1->>'checkoutId')::uuid, null, true);
  if got->>'state' <> 'failed' then raise exception 'setup: checkout must be failed'; end if;
  got := public.shop_checkout_settle((c1->>'checkoutId')::uuid, (c1->>'sessionId')::uuid,
                                     pg_temp.facts('pi_l32_4', (c1->>'totalCents')::bigint));
  if got->>'status' <> 'review' then raise exception 'a failed checkout must answer review: %', got; end if;
  perform pg_temp.owner();
  select state into st from public.shop_checkouts where id = (c1->>'checkoutId')::uuid;
  if st <> 'failed' then raise exception 'failed checkout must keep its state, got %', st; end if;
  select count(*) into cnt from public.payment_exceptions
   where kind = 'settle_failed' and state = 'open' and session_id = (c1->>'sessionId')::uuid;
  if cnt <> 1 then raise exception 'the exception must exist for a failed checkout'; end if;
  select count(*) into cnt from public.payment_exceptions where kind = 'late_payment' and session_id = (c1->>'sessionId')::uuid;
  if cnt <> 0 then raise exception 'a failed body must leave no late_payment'; end if;
end $$;

rollback;
