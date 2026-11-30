-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L49.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY, superuser)
-- Needs the migrations up to 20270119000200, the seeded provider 'gelato', one product variant, an approved system admin
-- profile and one approved profile whose role lacks pod.cancel. Builds its own fixtures (triggers are bypassed only while
-- the fixture rows are inserted). NOT executed yet.
begin;

create function pg_temp.expect(p_sql text, p_error text) returns void
language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlerrm = p_error then return; end if;
    raise;
  end;
  raise exception 'expected error %, got none: %', p_error, p_sql;
end $$;

create function pg_temp.fixture(p_state text, p_admin uuid) returns uuid[]
language plpgsql as $$
declare
  v_variant uuid;
  v_order uuid;
  v_pod uuid;
  v_rec uuid;
  v_pay uuid;
  v_n text := substr(gen_random_uuid()::text, 1, 8);
begin
  select id into v_variant from public.product_variants limit 1;
  insert into public.orders (channel, status, delivery_method, delivery_address)
  values ('site', 'confirmed', 'shipping',
          '{"recipient":"Ana","name":"Ana","line1":"Rua 1","city":"Lisboa","postalCode":"1000-001","country":"PT"}')
  returning id into v_order;
  insert into public.order_items
    (order_id, line_no, variant_id, sku, product_name, description, offer, supply, unit_price_cents, quantity, approved_at)
  values (v_order, 1, v_variant, 'L49', 'Print', 'd', 'authorial', 'made_to_order', 1000, 2, now());
  insert into public.receivables (order_id, base_cents) values (v_order, 2000) returning id into v_rec;
  insert into public.payments (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, source, provider, external_ref)
  values (v_rec, 'receipt', 'card', 2000, 2000, current_date, gen_random_uuid(), 'gateway', 'stripe', 'pi_l49_' || v_n)
  returning id into v_pay;

  set local session_replication_role = replica;
  insert into public.pod_orders (order_id, provider, reference_id, external_id, state, ship_to, currency, sent_by)
  values (v_order, 'gelato', 'L49-' || v_n, 'ext-' || v_n, p_state,
          '{"name":"Ana","country":"PT"}', (select currency from public.orders where id = v_order), p_admin)
  returning id into v_pod;
  set local session_replication_role = origin;
  return array[v_order, v_pod, v_rec, v_pay];
end $$;

create function pg_temp.close_order(p_order uuid) returns void
language plpgsql as $$
begin
  update public.order_items set quantity_cancelled = quantity where order_id = p_order;
  update public.orders set status = 'cancelled', cancelled_at = now(), cancel_reason = 'L49' where id = p_order;
end $$;

do $$
declare
  v_admin uuid;
  v_plain uuid;
  f uuid[];
  v_pod uuid;
  v_order uuid;
  v_version int;
  res jsonb;
  tgt jsonb;
  v_refund uuid;
begin
  select pr.id into v_admin from public.profiles pr join public.roles r on r.id = pr.role_id
   where pr.status = 'approved' and r.key = 'admin' and r.is_system limit 1;
  select pr.id into v_plain from public.profiles pr join public.roles r on r.id = pr.role_id
   where pr.status = 'approved' and not (r.key = 'admin' and r.is_system)
     and not exists (select 1 from public.role_actions ra where ra.role_id = r.id and ra.action_key = 'pod.cancel') limit 1;
  if v_admin is null or v_plain is null then raise exception 'needs an admin and a profile without pod.cancel'; end if;

  -- 1. request guards, claim, resume, unknown, canceled, replay
  f := pg_temp.fixture('accepted', v_admin);
  v_order := f[1]; v_pod := f[2];
  select version into v_version from public.pod_orders where id = v_pod;

  perform pg_temp.expect(format('select public.pod_cancel_request(%L, %s, %L, %L, false)', v_pod, v_version, v_admin, 'Cliente desistiu'), 'pod_cancel_unconfirmed');
  perform pg_temp.expect(format('select public.pod_cancel_request(%L, %s, %L, %L, true)', v_pod, v_version, v_admin, 'ab'), 'pod_cancel_invalid');
  perform pg_temp.expect(format('select public.pod_cancel_request(%L, %s, %L, %L, true)', v_pod, v_version, v_plain, 'Cliente desistiu'), 'pod_cancel_actor_invalid');
  perform pg_temp.expect(format('select public.pod_cancel_request(%L, %s, %L, %L, true)', v_pod, v_version + 99, v_admin, 'Cliente desistiu'), 'version_conflict');
  perform pg_temp.expect(format('select public.pod_cancel_refund_target(%L, %L, false, null)', v_pod, v_admin), 'pod_cancel_refund_blocked');

  res := public.pod_cancel_request(v_pod, v_version, v_admin, 'Cliente desistiu', true);
  if res ->> 'status' <> 'claimed' or res ->> 'state' <> 'cancel_requested' then raise exception 'claim failed'; end if;
  res := public.pod_cancel_request(v_pod, v_version, v_admin, 'Cliente desistiu', true);
  if res ->> 'status' <> 'resume' or (res ->> 'replay')::boolean is not true then raise exception 'resume expected'; end if;
  v_version := (res ->> 'version')::int;

  perform pg_temp.expect(format('select public.pod_cancel_refund_target(%L, %L, true, null)', v_pod, v_admin), 'pod_cancel_invalid');
  perform pg_temp.expect(format('select public.pod_cancel_record(%L, %s, %L, %L, %L)', v_pod, v_version, v_admin, 'refused', 'submitted'), 'pod_cancel_invalid');
  perform pg_temp.expect(format('select public.pod_cancel_record(%L, %s, %L, %L)', v_pod, v_version, v_plain, 'canceled'), 'pod_cancel_actor_invalid');

  res := public.pod_cancel_record(v_pod, v_version, v_admin, 'unknown');
  if res ->> 'state' <> 'cancel_requested' then raise exception 'unknown must stay cancel_requested'; end if;
  v_version := (res ->> 'version')::int;

  -- 2. refund target needs the ERP order cancelled first (a Gelato cancel never lowers the amount due)
  perform pg_temp.expect(format('select public.pod_cancel_refund_target(%L, %L, true, %L)', v_pod, v_admin, 'Equipe conferiu'), 'pod_cancel_order_open');

  -- 3. not_canceled returns the attempt to its prior state and allows a fresh claim
  perform pg_temp.expect(format('select public.pod_cancel_record(%L, %s, %L, %L)', v_pod, v_version, v_admin, 'not_canceled'), 'pod_cancel_invalid');
  res := public.pod_cancel_record(v_pod, v_version, v_admin, 'not_canceled', null, 'Gelato não recebeu o pedido');
  if res ->> 'state' <> 'accepted' then raise exception 'not_canceled must return to accepted: %', res; end if;
  if (select cancel_from_state from public.pod_orders where id = v_pod) is not null then raise exception 'cancel_from_state not cleared'; end if;
  v_version := (res ->> 'version')::int;
  res := public.pod_cancel_request(v_pod, v_version, v_admin, 'Cliente desistiu de novo', true);
  if res ->> 'status' <> 'claimed' then raise exception 'fresh claim expected'; end if;
  v_version := (res ->> 'version')::int;

  res := public.pod_cancel_record(v_pod, v_version, v_admin, 'canceled');
  if res ->> 'state' <> 'canceled' then raise exception 'canceled expected'; end if;
  res := public.pod_cancel_record(v_pod, v_version, v_admin, 'canceled');
  if (res ->> 'replay')::boolean is not true then raise exception 'replay expected'; end if;
  perform pg_temp.expect(format('select public.pod_cancel_request(%L, 1, %L, %L, true)', v_pod, v_admin, 'Cliente desistiu'), 'pod_cancel_not_allowed');

  -- 4. refund target after the ERP order is cancelled: amount > 0, key n=1, one log entry, replay, n=2 after a failed refund
  perform pg_temp.expect(format('select public.pod_cancel_refund_target(%L, %L, false, null)', v_pod, v_admin), 'pod_cancel_order_open');
  perform pg_temp.close_order(v_order);
  tgt := public.pod_cancel_refund_target(v_pod, v_admin, false, null);
  if (tgt ->> 'amount_cents')::bigint <> 2000 or tgt ->> 'idempotency_key' <> 'pod_cancel:' || v_pod || ':1'
     or (tgt ->> 'other_receipts')::int <> 0 then
    raise exception 'refund target wrong: %', tgt;
  end if;
  perform public.pod_cancel_refund_target(v_pod, v_admin, false, null);
  if (select count(*) from public.order_status_log where order_id = v_order and action = 'pod_cancel_refund_requested') <> 1 then
    raise exception 'refund audit must be written once per key';
  end if;

  insert into public.payment_refunds (receivable_id, original_payment_id, provider, amount_cents, currency, reason, requested_by, idempotency_key)
  select f[3], f[4], p.provider, 2000, p.currency, tgt ->> 'reason', v_admin, 'refund:' || (tgt ->> 'idempotency_key')
    from public.payments p where p.id = f[4]
  returning id into v_refund;
  tgt := public.pod_cancel_refund_target(v_pod, v_admin, false, null);
  if (tgt ->> 'replay')::boolean is not true then raise exception 'no second refund: replay expected'; end if;
  update public.payment_refunds set state = 'failed' where id = v_refund;
  tgt := public.pod_cancel_refund_target(v_pod, v_admin, false, null);
  if tgt ->> 'idempotency_key' <> 'pod_cancel:' || v_pod || ':2' or (tgt ->> 'replay')::boolean then
    raise exception 'n=2 expected after a failed refund: %', tgt;
  end if;

  -- 5. refused: back to a state not below cancel_from_state, one open provider_failed exception (insert empty, then log)
  f := pg_temp.fixture('submitted', v_admin);
  v_order := f[1]; v_pod := f[2];
  select version into v_version from public.pod_orders where id = v_pod;
  res := public.pod_cancel_request(v_pod, v_version, v_admin, 'Cliente desistiu', true);
  v_version := (res ->> 'version')::int;
  res := public.pod_cancel_record(v_pod, v_version, v_admin, 'refused', 'printed');
  if res ->> 'state' <> 'printed' then raise exception 'refused must return to printed'; end if;
  if (select count(*) from public.pod_exceptions where order_id = v_order and kind = 'provider_failed' and state = 'open'
         and jsonb_array_length(action_log) = 1) <> 1 then
    raise exception 'refused must open one provider_failed exception';
  end if;

  -- 6. override refund while cancel_requested, then production after the refund opens an exception
  f := pg_temp.fixture('accepted', v_admin);
  v_order := f[1]; v_pod := f[2];
  select version into v_version from public.pod_orders where id = v_pod;
  res := public.pod_cancel_request(v_pod, v_version, v_admin, 'Cliente desistiu', true);
  v_version := (res ->> 'version')::int;
  perform pg_temp.close_order(v_order);
  tgt := public.pod_cancel_refund_target(v_pod, v_admin, true, 'Equipe conferiu com a Gelato');
  if (tgt ->> 'amount_cents')::bigint <> 2000 then raise exception 'override target wrong: %', tgt; end if;
  insert into public.payment_refunds (receivable_id, original_payment_id, provider, amount_cents, currency, reason, requested_by, idempotency_key)
  select f[3], f[4], p.provider, 2000, p.currency, tgt ->> 'reason', v_admin, 'refund:' || (tgt ->> 'idempotency_key')
    from public.payments p where p.id = f[4];
  perform pg_temp.expect(format('select public.pod_cancel_record(%L, %s, %L, %L, null, %L)', v_pod, v_version, v_admin, 'not_canceled', 'Gelato não recebeu'), 'pod_cancel_refund_exists');
  update public.pod_orders set state = 'printed' where id = v_pod;
  if not exists (select 1 from public.pod_exceptions where order_id = v_order and kind = 'provider_failed' and state = 'open') then
    raise exception 'production after a refund must open an exception';
  end if;
end $$;

rollback;
