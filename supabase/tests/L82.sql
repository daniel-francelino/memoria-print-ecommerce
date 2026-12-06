-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L82.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY, superuser)
-- Needs migrations up to 20270203000800, currencies EUR, USD, GBP and an approved system admin profile. NOT executed yet.
begin;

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

create function pg_temp.pay(p_receivable uuid, p_ref text, p_amount bigint, p_currency text) returns uuid
language plpgsql as $$
declare
  v uuid;
begin
  insert into public.payments
    (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, currency, source, provider, external_ref)
  values (p_receivable, 'receipt', 'card', p_amount, p_amount, current_date, gen_random_uuid(), p_currency, 'gateway', 'stripe', p_ref)
  returning id into v;
  return v;
end $$;

do $$
declare
  admin_id uuid := (select p.id from public.profiles p join public.roles r on r.id = p.role_id
                     where r.key = 'admin' and r.is_system and p.status = 'approved' limit 1);
  plain_id uuid := (select p.id from public.profiles p join public.roles r on r.id = p.role_id
                     where not (r.key = 'admin' and r.is_system) and p.status = 'approved'
                       and not exists (select 1 from public.role_actions ra where ra.role_id = r.id and ra.action_key = 'payments.view')
                     limit 1);
  oid uuid;
  sid uuid;
  rid uuid;
  rid2 uuid;
  pay_usd uuid;
  pay_eur uuid;
  v_refund jsonb;
  v_refund_id uuid;
  v_dispute uuid;
  v_id bigint;
  v_again bigint;
  n int;
  pending jsonb;
  rec public.payment_fx_records;
  i int;
  v_seen jsonb := '[]'::jsonb;
  v_expired uuid;
begin
  if admin_id is null then
    raise exception 'needs an approved admin';
  end if;

  update public.market_settings set multi_currency_ready = true;
  update public.currencies set active = true where code in ('USD', 'GBP');
  insert into public.orders (id, status) values (gen_random_uuid(), 'draft') returning id into oid;
  insert into public.sales (channel, sale_date, currency, subtotal_cents, total_cents)
  values ('direct', current_date, 'USD', 1000, 1000) returning id into sid;
  insert into public.sale_items (sale_id, line_no, sku, description, offer, quantity, unit_price_cents)
  values (sid, 1, 'L82-USD', 'L82 usd line', 'authorial', 1, 1000);
  insert into public.receivables (sale_id, base_cents, currency) values (sid, 1000, 'USD') returning id into rid;
  pay_usd := pg_temp.pay(rid, 'pi_l82_usd', 2000, 'USD');
  insert into public.orders (id, status) values (gen_random_uuid(), 'draft') returning id into oid;
  rid2 := public.receivable_create(oid, null, null, 500, 0, null);
  pay_eur := pg_temp.pay(rid2, 'pi_l82_eur', 1000, 'EUR');

  perform public.fx_rate_record_service('EUR', 'USD', 1085000, '2026-12-01T10:00:00Z', 'ecb');
  perform public.fx_rate_record_service('EUR', 'USD', 1090000, '2026-12-03T10:00:00Z', 'ecb');

  perform pg_temp.as_role('service_role');
  pending := public.payment_fx_pending(50, interval '3650 days');
  if jsonb_array_length(pending) < 2 then raise exception 'L82: both gateway payments must be pending, got %', pending; end if;
  if not exists (select 1 from jsonb_array_elements(pending) e
                  where e ->> 'kind' = 'payment' and e ->> 'external_id' = 'pi_l82_usd' and (e ->> 'amount_cents')::bigint = 2000
                    and e ->> 'currency' = 'USD' and e ->> 'provider' = 'stripe') then
    raise exception 'L82: usd payment missing from pending';
  end if;

  v_id := public.payment_fx_record_service(pay_usd, 'payment', null, null, 'stripe', 'txn_l82_usd', 'USD', 2000, 'EUR', 1830, 90, 1740,
                                           '1.09290', '2026-12-02T12:00:00Z');
  if v_id is null then raise exception 'L82: record returned null'; end if;
  v_again := public.payment_fx_record_service(pay_usd, 'payment', null, null, 'stripe', 'txn_l82_usd', 'USD', 2000, 'EUR', 1830, 90, 1740,
                                              '1.09290', '2026-12-02T12:00:00Z');
  if v_again is distinct from v_id then raise exception 'L82: replay must return the same id'; end if;
  reset role;
  select * into rec from public.payment_fx_records where id = v_id;
  if rec.reference_rate_settled_to_pres_micro <> 1085000 or rec.reference_as_of <> '2026-12-01T10:00:00Z'::timestamptz then
    raise exception 'L82: reference must be the latest rate at or before the event, got % %', rec.reference_rate_settled_to_pres_micro, rec.reference_as_of;
  end if;
  if rec.provider_rate_pres_to_settled <> '1.09290' or rec.kind <> 'payment' or rec.refund_id is not null then raise exception 'L82: stored fields'; end if;

  perform pg_temp.as_role('service_role');
  v_id := public.payment_fx_record_service(pay_eur, 'payment', null, null, 'stripe', 'txn_l82_eur', 'EUR', 1000, 'EUR', 1000, 45, 955, null,
                                           '2026-12-02T12:00:00Z');
  reset role;
  select * into rec from public.payment_fx_records where id = v_id;
  if rec.reference_rate_settled_to_pres_micro is not null or rec.reference_as_of is not null or rec.provider_rate_pres_to_settled is not null then
    raise exception 'L82: same-currency record must have no rate';
  end if;

  perform pg_temp.as_role('service_role');
  pending := public.payment_fx_pending(50, interval '3650 days');
  if exists (select 1 from jsonb_array_elements(pending) e where e ->> 'kind' = 'payment' and e ->> 'payment_id' in (pay_usd::text, pay_eur::text)) then
    raise exception 'L82: recorded payments must leave pending';
  end if;

  reset role;
  for i in 1..25 loop
    perform pg_temp.pay(rid, 'pi_l82_stuck_' || i, 100, 'USD');
  end loop;
  perform pg_temp.as_role('service_role');
  for i in 1..3 loop
    v_seen := v_seen || public.payment_fx_pending(10, interval '3650 days');
  end loop;
  select count(distinct e ->> 'external_id') into n from jsonb_array_elements(v_seen) e where e ->> 'external_id' like 'pi_l82_stuck_%';
  if n <> 25 then raise exception 'L82: stuck items must rotate so every one is offered within 3 runs of 10, saw %', n; end if;
  select count(*) into n from public.payment_fx_pending(10, interval '3650 days') x, jsonb_array_elements(x) e where e ->> 'kind' = 'payment';
  if n > 10 then raise exception 'L82: per-run cap exceeded, saw %', n; end if;

  reset role;
  insert into public.payments
    (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, currency, source, provider, external_ref, recorded_at)
  values (rid, 'receipt', 'card', 100, 100, current_date, gen_random_uuid(), 'USD', 'gateway', 'stripe', 'pi_l82_expired', now() - interval '15 days')
  returning id into v_expired;
  perform pg_temp.as_role('service_role');
  perform public.payment_fx_pending(10, interval '14 days');
  perform public.payment_fx_pending(10, interval '14 days');
  reset role;
  select count(*) into n from public.payment_exceptions
   where kind = 'settle_failed' and dedupe_key = 'fx_record_expired:payment:' || v_expired and details ->> 'reason' = 'fx_record_expired';
  if n <> 1 then raise exception 'L82: an unrecorded item leaving the window must raise exactly one exception, saw %', n; end if;
  perform pg_temp.as_role('service_role');

  perform pg_temp.expect(format($q$select public.payment_fx_record_service(%L, 'payment', null, null, 'stripe', 'txn_l82_bad1', 'USD', 1999, 'EUR', 1800, 90, 1710, null, now())$q$, pay_usd), 'gateway_record_invalid');
  perform pg_temp.expect(format($q$select public.payment_fx_record_service(%L, 'payment', null, null, 'stripe', 'txn_l82_bad2', 'GBP', 2000, 'EUR', 1800, 90, 1710, null, now())$q$, pay_usd), 'gateway_record_invalid');
  perform pg_temp.expect(format($q$select public.payment_fx_record_service(%L, 'payment', null, null, 'stripe', 'txn_l82_bad3', 'USD', 2000, 'EUR', 1800, 90, 1700, null, now())$q$, pay_usd), 'gateway_record_invalid');
  perform pg_temp.expect(format($q$select public.payment_fx_record_service(%L, 'payment', null, null, 'stripe', 'txn_l82_bad4', 'USD', 2000, 'EUR', -1800, 90, -1890, null, now())$q$, pay_usd), 'gateway_record_invalid');
  perform pg_temp.expect(format($q$select public.payment_fx_record_service(%L, 'payment', null, null, 'stripe', 'txn_l82_bad5', 'USD', 2000, 'EUR', 1800, 90, 1710, '1,09', now())$q$, pay_usd), 'gateway_record_invalid');
  perform pg_temp.expect(format($q$select public.payment_fx_record_service(%L, 'payment', null, null, 'other', 'txn_l82_bad6', 'USD', 2000, 'EUR', 1800, 90, 1710, null, now())$q$, pay_usd), 'gateway_record_invalid');
  perform pg_temp.expect(format($q$select public.payment_fx_record_service(%L, 'payment', null, null, 'stripe', 'txn_l82_bad11', 'USD', 2000, 'EUR', 0, 90, -90, null, now())$q$, pay_usd), 'gateway_record_invalid');
  perform pg_temp.expect(format($q$select public.payment_fx_record_service(%L, 'refund', null, null, 'stripe', 'txn_l82_bad7', 'USD', 500, 'EUR', -450, 0, -450, null, now())$q$, pay_usd), 'gateway_record_invalid');
  perform pg_temp.expect(format($q$select public.payment_fx_record_service(%L, 'payment', null, null, 'stripe', 'txn_l82_usd', 'USD', 2000, 'EUR', 1700, 90, 1610, null, now())$q$, pay_usd), 'gateway_record_invalid');
  perform pg_temp.expect(format($q$select public.payment_fx_record_service(%L, 'payment', null, null, 'stripe', 'txn_l82_usd', 'USD', 2000, 'EUR', 1830, 90, 1740, null, now())$q$, pay_eur), 'gateway_record_invalid');

  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', admin_id::text, 'role', 'authenticated')::text, true);
  v_refund := public.payment_refund_request(rid, pay_usd, 500, 'l82 refund', 'l82-k1', admin_id);
  v_refund_id := (v_refund ->> 'refund_id')::uuid;
  perform public.payment_refund_confirm(v_refund_id, 'succeeded', 're_l82_1');
  insert into public.payment_disputes (provider, external_id, payment_id, amount_cents, currency)
  values ('stripe', 'dp_l82_1', pay_usd, 2000, 'USD') returning id into v_dispute;

  perform pg_temp.as_role('service_role');
  pending := public.payment_fx_pending(50, interval '3650 days');
  if not exists (select 1 from jsonb_array_elements(pending) e where e ->> 'kind' = 'refund' and e ->> 'external_id' = 're_l82_1'
                    and (e ->> 'amount_cents')::bigint = 500) then
    raise exception 'L82: succeeded refund must be pending';
  end if;
  if not exists (select 1 from jsonb_array_elements(pending) e where e ->> 'kind' = 'dispute' and e ->> 'external_id' = 'dp_l82_1') then
    raise exception 'L82: dispute must be pending';
  end if;

  perform public.payment_fx_record_service(pay_usd, 'refund', v_refund_id, null, 'stripe', 'txn_l82_ref', 'USD', 500, 'EUR', -458, 0, -458,
                                           '1.09170', '2026-12-04T09:00:00Z');
  perform public.payment_fx_record_service(pay_usd, 'dispute', null, v_dispute, 'stripe', 'txn_l82_dis', 'USD', 2000, 'EUR', -1830, 1500, -3330,
                                           null, '2026-12-05T09:00:00Z');
  perform public.payment_fx_record_service(pay_usd, 'dispute', null, v_dispute, 'stripe', 'txn_l82_dis_rev', 'USD', 2000, 'EUR', 1830, -1500, 3330,
                                           null, '2026-12-20T09:00:00Z');
  perform public.payment_fx_record_service(pay_usd, 'dispute', null, v_dispute, 'stripe', 'txn_l82_dis_fee', 'USD', 2000, 'EUR', 0, 100, -100,
                                           null, '2026-12-21T09:00:00Z');
  reset role;
  select count(*) into n from public.payment_fx_records where dispute_id = v_dispute;
  perform pg_temp.as_role('service_role');
  if n <> 3 then raise exception 'L82: a dispute must keep every balance transaction, saw %', n; end if;
  perform pg_temp.expect(format($q$select public.payment_fx_record_service(%L, 'refund', %L, null, 'stripe', 'txn_l82_bad8', 'USD', 400, 'EUR', -360, 0, -360, null, now())$q$, pay_usd, v_refund_id), 'gateway_record_invalid');
  perform pg_temp.expect(format($q$select public.payment_fx_record_service(%L, 'refund', %L, null, 'stripe', 'txn_l82_bad9', 'USD', 500, 'EUR', -458, 0, -458, null, now())$q$, pay_eur, v_refund_id), 'gateway_record_invalid');
  perform pg_temp.expect(format($q$select public.payment_fx_record_service(%L, 'dispute', null, %L, 'stripe', 'txn_l82_bad10', 'USD', 2000, 'EUR', -1830, 0, -1830, null, now())$q$, pay_eur, v_dispute), 'gateway_record_invalid');

  pending := public.payment_fx_pending(50, interval '3650 days');
  if exists (select 1 from jsonb_array_elements(pending) e where e ->> 'kind' = 'refund') then
    raise exception 'L82: recorded refund must leave pending';
  end if;
  if not exists (select 1 from jsonb_array_elements(pending) e where e ->> 'kind' = 'dispute' and e ->> 'dispute_id' = v_dispute::text) then
    raise exception 'L82: an open dispute must stay listed so later balance transactions are captured';
  end if;
  perform pg_temp.expect($q$select * from public.payment_fx_records$q$, 'permission denied');
  perform pg_temp.expect($q$insert into public.payment_fx_records (provider) values ('stripe')$q$, 'permission denied');

  perform pg_temp.as_role('anon');
  perform pg_temp.expect($q$select * from public.payment_fx_records$q$, 'permission denied');
  perform pg_temp.expect($q$select public.payment_fx_pending(1, interval '1 day')$q$, 'permission denied');

  perform pg_temp.as_role('authenticated', admin_id);
  perform pg_temp.expect($q$select public.payment_fx_pending(1, interval '1 day')$q$, 'permission denied');
  perform pg_temp.expect(format($q$select public.payment_fx_record_service(%L, 'payment', null, null, 'stripe', 'txn_l82_x', 'USD', 2000, 'EUR', 1830, 90, 1740, null, now())$q$, pay_usd), 'permission denied');
  select count(*) into n from public.payment_fx_records;
  if n <> 6 then raise exception 'L82: admin must read 6 records, saw %', n; end if;
  perform pg_temp.expect($q$update public.payment_fx_records set stripe_fee_cents = 0$q$, 'permission denied');
  perform pg_temp.expect($q$delete from public.payment_fx_records$q$, 'permission denied');
  perform pg_temp.expect($q$insert into public.payment_fx_records (provider) values ('stripe')$q$, 'permission denied');

  if plain_id is not null then
    perform pg_temp.as_role('authenticated', plain_id);
    select count(*) into n from public.payment_fx_records;
    if n <> 0 then raise exception 'L82: user without payments.view must see no records'; end if;
  end if;

  reset role;
  perform set_config('request.jwt.claims', '', true);
  perform pg_temp.expect($q$update public.payment_fx_records set stripe_fee_cents = 0$q$, 'shop_record_immutable');
  perform pg_temp.expect($q$delete from public.payment_fx_records$q$, 'shop_record_immutable');
  perform pg_temp.expect($q$truncate public.payment_fx_records$q$, 'shop_record_immutable');
end $$;

rollback;
