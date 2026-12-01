-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L61.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY, superuser)
-- Needs the migrations up to 20270128000100, one product variant, the PT market and an approved system admin profile. NOT executed yet.
-- Covers: window per country (unset / expired / not delivered), custom lines refused, quantity cap, forward-only states (backward
-- refused, terminal rows frozen), action denial (function + RLS), refund target (exact due lowering, replay, capped/partial stays
-- received), close refused with an open unlinked refund or an untied ledger refund, close restores the due, refund settle -> refunded
-- by trigger, approved -> closed. The gateway call itself is not made (payment_refund_request stands in for the TS gateway step).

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

create function pg_temp.ver(p_return uuid) returns int
language sql stable security definer as $$ select version from public.return_requests where id = p_return $$;

create function pg_temp.st(p_return uuid) returns text
language sql stable security definer as $$ select state from public.return_requests where id = p_return $$;

create function pg_temp.settle(p_refund uuid, p_state text) returns void
language plpgsql security definer as $$
begin
  if p_state = 'failed' then
    update public.payment_refunds set state = 'failed' where id = p_refund;
  else
    update public.payment_refunds set state = 'pending', external_id = 're_' || p_refund::text where id = p_refund;
    update public.payment_refunds set state = p_state where id = p_refund;
  end if;
end $$;

create function pg_temp.order_with(p_var uuid, p_offer text, p_country text, p_completed timestamptz, p_cents int, p_received int)
returns uuid
language plpgsql as $$
declare
  o uuid;
  r uuid;
begin
  insert into public.orders (channel, status, delivery_method, delivery_address, completed_at)
  values ('direct', 'completed', 'shipping',
          json_build_object('recipient', 'Ana', 'name', 'Ana', 'line1', 'Rua 1', 'city', 'Lisboa',
                            'postalCode', '1000-001', 'country', p_country)::jsonb, p_completed)
  returning id into o;
  insert into public.order_items
    (order_id, line_no, variant_id, sku, product_name, description, offer, supply, unit_price_cents, quantity)
  values (o, 1, p_var, 'L61', 'Print', 'd', p_offer, 'made_to_order', p_cents, 2);
  insert into public.receivables (order_id, base_cents) values (o, p_cents * 2) returning id into r;
  if p_received > 0 then
    insert into public.payments
      (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, source, provider, external_ref)
    values (r, 'receipt', 'card', p_received, p_received, current_date, gen_random_uuid(), 'gateway', 'stripe',
            'pi_l61_' || o::text);
  end if;
  return o;
end $$;

create function pg_temp.open_one(p_order uuid, p_item uuid, p_admin uuid) returns uuid
language plpgsql as $$
declare
  v uuid;
begin
  perform pg_temp.as_role('authenticated', p_admin);
  v := public.return_request_open(p_order, 'Chegou dobrado',
         jsonb_build_array(jsonb_build_object('itemId', p_item, 'quantity', 1)));
  return v;
end $$;

create function pg_temp.to_received(p_return uuid, p_admin uuid) returns void
language plpgsql as $$
begin
  perform pg_temp.as_role('authenticated', p_admin);
  perform public.return_request_decide(p_return, pg_temp.ver(p_return), true, null, 'brand', null);
  perform public.return_request_receive(p_return, pg_temp.ver(p_return), null);
end $$;

create function pg_temp.target(p_return uuid, p_admin uuid) returns jsonb
language plpgsql as $$
declare
  t jsonb;
begin
  perform pg_temp.as_role('service_role');
  t := public.return_refund_target(p_return, p_admin);
  reset role;
  return t;
end $$;

create function pg_temp.request_refund(p_receivable uuid, p_target jsonb, p_admin uuid) returns uuid
language plpgsql as $$
declare
  j jsonb;
begin
  perform pg_temp.as_role('service_role');
  j := public.payment_refund_request(p_receivable, (p_target ->> 'original_payment_id')::uuid,
         (p_target ->> 'amount_cents')::bigint, 'Devolução', 'refund:' || (p_target ->> 'idempotency_key'), p_admin);
  reset role;
  return (j ->> 'refund_id')::uuid;
end $$;

do $$
declare
  var uuid := (select v.id from public.product_variants v limit 1);
  admin_id uuid := (select p.id from public.profiles p join public.roles r on r.id = p.role_id
                     where r.key = 'admin' and r.is_system and p.status = 'approved' limit 1);
  stranger uuid := gen_random_uuid();
  o_ok uuid; o_custom uuid; o_old uuid; o_new uuid; o_xx uuid; o_cap uuid; o_gap uuid;
  item uuid; item_custom uuid; item_cap uuid; item_gap uuid;
  ret uuid; ret2 uuid; ret3 uuid; ret4 uuid; ret5 uuid;
  rec uuid; rec_cap uuid; rec_gap uuid; orig uuid;
  tgt jsonb; tgt2 jsonb; rf uuid; rf2 uuid; pre uuid; v int;
  due_before bigint; n int;
begin
  if var is null or admin_id is null or not exists (select 1 from public.markets where country_code = 'PT') then
    raise exception 'needs one variant, an approved admin and the PT market';
  end if;

  insert into public.markets (country_code, name, currency) values ('XX', 'L61 Land', 'EUR')
  on conflict (country_code) do nothing;

  o_ok := pg_temp.order_with(var, 'authorial', 'PT', now() - interval '3 days', 5000, 10000);
  o_custom := pg_temp.order_with(var, 'custom', 'PT', now() - interval '3 days', 5000, 0);
  o_old := pg_temp.order_with(var, 'authorial', 'PT', now() - interval '60 days', 5000, 0);
  o_new := pg_temp.order_with(var, 'authorial', 'PT', null, 5000, 0);
  o_xx := pg_temp.order_with(var, 'authorial', 'XX', now() - interval '3 days', 5000, 0);
  o_cap := pg_temp.order_with(var, 'authorial', 'PT', now() - interval '3 days', 5000, 10000);
  o_gap := pg_temp.order_with(var, 'authorial', 'PT', now() - interval '3 days', 5000, 10000);
  select id into item from public.order_items where order_id = o_ok;
  select id into item_custom from public.order_items where order_id = o_custom;
  select id into item_cap from public.order_items where order_id = o_cap;
  select id into item_gap from public.order_items where order_id = o_gap;
  select id into rec from public.receivables where order_id = o_ok;
  select id into rec_cap from public.receivables where order_id = o_cap;
  select id into rec_gap from public.receivables where order_id = o_gap;

  perform pg_temp.as_role('authenticated', admin_id);
  perform pg_temp.expect(format(
    $q$select public.return_request_open(%L, 'Chegou dobrado', '[]'::jsonb)$q$, o_ok), 'return_items_invalid');
  perform pg_temp.expect(format(
    $q$select public.return_request_open(%L, 'Chegou dobrado', jsonb_build_array(jsonb_build_object('itemId', %L, 'quantity', 1)))$q$,
    o_ok, item), 'return_window_unset');
  perform public.return_policy_set('PT', 14, null);
  perform pg_temp.expect($q$select public.return_policy_set('PT', 400, 1)$q$, 'return_policy_invalid');
  perform pg_temp.expect($q$select public.return_policy_set('PT', 20, 99)$q$, 'version_conflict');
  perform pg_temp.expect(format(
    $q$select public.return_request_open(%L, 'x', jsonb_build_array(jsonb_build_object('itemId', %L, 'quantity', 1)))$q$,
    o_ok, item), 'return_reason_invalid');
  perform pg_temp.expect(format(
    $q$select public.return_request_open(%L, 'Chegou dobrado', jsonb_build_array(jsonb_build_object('itemId', %L, 'quantity', 1)))$q$,
    o_old, (select id from public.order_items where order_id = o_old)), 'return_window_expired');
  perform pg_temp.expect(format(
    $q$select public.return_request_open(%L, 'Chegou dobrado', jsonb_build_array(jsonb_build_object('itemId', %L, 'quantity', 1)))$q$,
    o_new, (select id from public.order_items where order_id = o_new)), 'return_not_delivered');
  perform pg_temp.expect(format(
    $q$select public.return_request_open(%L, 'Chegou dobrado', jsonb_build_array(jsonb_build_object('itemId', %L, 'quantity', 1)))$q$,
    o_custom, item_custom), 'return_custom_excluded');
  perform pg_temp.expect(format(
    $q$select public.return_request_open(%L, 'Chegou dobrado', jsonb_build_array(jsonb_build_object('itemId', %L, 'quantity', 1)))$q$,
    o_xx, (select id from public.order_items where order_id = o_xx)), 'return_window_unset');
  perform pg_temp.expect(format(
    $q$select public.return_request_open(%L, 'Chegou dobrado', jsonb_build_array(jsonb_build_object('itemId', %L, 'quantity', 3)))$q$,
    o_ok, item), 'return_quantity_exceeds');

  ret := public.return_request_open(o_ok, 'Chegou dobrado', jsonb_build_array(jsonb_build_object('itemId', item, 'quantity', 1)));
  if (select lines_cents from public.return_requests where id = ret) <> 5000
     or (select window_days from public.return_requests where id = ret) <> 14 then
    raise exception 'snapshot: one unit = 5000 cents, window 14';
  end if;
  perform pg_temp.expect(format(
    $q$select public.return_request_open(%L, 'Outra', jsonb_build_array(jsonb_build_object('itemId', %L, 'quantity', 2)))$q$,
    o_ok, item), 'return_quantity_exceeds');

  perform pg_temp.as_role('authenticated', stranger);
  perform pg_temp.expect(format(
    $q$select public.return_request_open(%L, 'Chegou dobrado', jsonb_build_array(jsonb_build_object('itemId', %L, 'quantity', 1)))$q$,
    o_ok, item), 'forbidden');
  perform pg_temp.expect(format($q$select public.return_request_decide(%L, 1, true, null, 'brand', null)$q$, ret), 'forbidden');
  perform pg_temp.expect(format($q$select public.return_request_receive(%L, 1, null)$q$, ret), 'forbidden');
  perform pg_temp.expect(format($q$select public.return_request_close(%L, 1, 'nada')$q$, ret), 'forbidden');
  perform pg_temp.expect($q$select public.return_policy_set('PT', 10, 1)$q$, 'forbidden');
  select count(*) into n from public.return_requests;
  if n <> 0 then
    raise exception 'RLS: a user without returns.view reads no return, saw %', n;
  end if;

  perform pg_temp.as_role('authenticated', admin_id);
  perform pg_temp.expect(format($q$select public.return_request_receive(%L, 1, null)$q$, ret), 'return_state_invalid');
  perform pg_temp.expect(format($q$select public.return_request_decide(%L, 1, true, null, 'xx', null)$q$, ret), 'return_decision_invalid');
  perform pg_temp.expect(format($q$select public.return_request_decide(%L, 1, true, null, 'brand', 9999)$q$, ret), 'return_refund_exceeds_lines');
  perform pg_temp.expect(format($q$select public.return_request_decide(%L, 1, false, null, null, null)$q$, ret), 'return_decision_invalid');
  perform pg_temp.expect(format($q$select public.return_request_decide(%L, 7, true, null, 'brand', null)$q$, ret), 'version_conflict');
  v := public.return_request_decide(ret, 1, true, 'ok', 'brand', null);
  perform pg_temp.expect(format($q$select public.return_request_decide(%L, 2, false, 'nao', null, null)$q$, ret), 'return_state_invalid');
  perform pg_temp.expect(format($q$select public.return_refund_target(%L, %L)$q$, ret, admin_id), 'permission denied');
  perform pg_temp.expect(format($q$update public.return_requests set state = 'requested' where id = %L$q$, ret), 'permission denied');

  reset role;
  perform pg_temp.expect(format(
    $q$update public.return_requests set state = 'requested', decided_by = null, decided_at = null, decision_note = null,
         shipping_cost_bearer = null, refund_cents = null, version = version + 1 where id = %L$q$, ret), 'return_state_invalid');

  perform pg_temp.as_role('service_role');
  perform pg_temp.expect(format($q$select public.return_refund_target(%L, %L)$q$, ret, admin_id), 'return_refund_not_ready');

  perform pg_temp.as_role('authenticated', admin_id);
  perform pg_temp.expect(format($q$select public.return_request_close(%L, 2, 'x')$q$, ret), 'return_decision_invalid');
  v := public.return_request_receive(ret, 2, 'recebida');

  due_before := (select base_cents from public.receivables where id = rec);
  tgt := pg_temp.target(ret, admin_id);
  if (tgt ->> 'amount_cents')::bigint <> 5000 or tgt ->> 'currency' <> (select currency::text from public.orders where id = o_ok)
     or (tgt ->> 'replay')::boolean or (tgt ->> 'capped')::boolean then
    raise exception 'target: full 5000 refund in the order currency, not capped: %', tgt;
  end if;
  if (select coalesce(sum(delta_cents), 0) from public.receivable_adjustments where receivable_id = rec) <> -5000 then
    raise exception 'due is lowered exactly by the refund amount';
  end if;

  rf := pg_temp.request_refund(rec, tgt, admin_id);
  tgt2 := pg_temp.target(ret, admin_id);
  if (tgt2 ->> 'replay')::boolean is not true
     or (select coalesce(sum(delta_cents), 0) from public.receivable_adjustments where receivable_id = rec) <> -5000 then
    raise exception 'an open refund replays the same target and does not lower the due again';
  end if;
  perform pg_temp.as_role('authenticated', admin_id);
  perform pg_temp.expect(format($q$select public.return_request_close(%L, %L, 'Encerrar')$q$, ret, pg_temp.ver(ret)),
    'return_refund_open');
  if (select coalesce(sum(delta_cents), 0) from public.receivable_adjustments where receivable_id = rec) <> -5000 then
    raise exception 'a refused close never restores the due';
  end if;

  perform pg_temp.as_role('service_role');
  perform public.return_request_refund_link(ret, rf, admin_id);
  perform pg_temp.expect(format($q$select public.return_request_refund_link(%L, %L, %L)$q$, ret, gen_random_uuid(), admin_id),
    'return_refund_mismatch');
  if pg_temp.st(ret) <> 'received' then
    raise exception 'linked while the refund is not settled stays received';
  end if;
  perform pg_temp.expect(format(
    $q$update public.return_requests set refund_id = %L, version = version + 1 where id = %L$q$, gen_random_uuid(), ret),
    'permission denied');

  reset role;
  perform pg_temp.expect(format(
    $q$update public.return_requests set refund_id = null, version = version + 1 where id = %L$q$, ret), 'return_record_immutable');
  perform pg_temp.settle(rf, 'succeeded');
  if pg_temp.st(ret) <> 'refunded' then
    raise exception 'the settled refund moves the return to refunded (webhook truth)';
  end if;
  perform pg_temp.expect(format($q$update public.return_requests set reason = 'mudou' where id = %L$q$, ret), 'return_record_immutable');
  perform pg_temp.expect(format($q$update public.return_requests set state = 'closed', closed_at = now() where id = %L$q$, ret),
    'return_record_immutable');

  ret2 := pg_temp.open_one(o_ok, item, admin_id);
  v := public.return_request_decide(ret2, 1, false, 'Fora da politica', null, null);
  perform pg_temp.expect(format($q$select public.return_request_receive(%L, 2, null)$q$, ret2), 'return_state_invalid');
  v := public.return_request_close(ret2, 2, 'Encerrada');
  if pg_temp.st(ret2) <> 'closed' then
    raise exception 'rejected -> closed';
  end if;
  perform pg_temp.expect(format($q$select public.return_request_receive(%L, 3, null)$q$, ret2), 'return_state_invalid');

  ret3 := pg_temp.open_one(o_ok, item, admin_id);
  v := public.return_request_decide(ret3, 1, true, null, 'customer', null);
  v := public.return_request_close(ret3, 2, 'Cliente desistiu');
  if pg_temp.st(ret3) <> 'closed' then
    raise exception 'approved -> closed';
  end if;

  -- Capped by the receipt remainder: an unrelated refund of 7000 already consumed the receipt (due lowered to 3000 as the guard asks).
  perform pg_temp.as_role('service_role');
  select id into orig from public.payments where receivable_id = rec_cap and kind = 'receipt';
  perform public.receivable_set_due(rec_cap, 3000, 'ajuste L61', 'order', o_cap);
  pre := (public.payment_refund_request(rec_cap, orig, 7000, 'Pre', 'refund:l61-pre', admin_id) ->> 'refund_id')::uuid;
  reset role;
  ret4 := pg_temp.open_one(o_cap, item_cap, admin_id);
  perform pg_temp.to_received(ret4, admin_id);
  tgt := pg_temp.target(ret4, admin_id);
  if (tgt ->> 'amount_cents')::bigint <> 3000 or (tgt ->> 'capped')::boolean is not true then
    raise exception 'refund is capped by the refundable remainder of the receipt, not invented: %', tgt;
  end if;
  if (select coalesce(sum(delta_cents), 0) from public.receivable_adjustments
       where receivable_id = rec_cap and source_type = 'return_request') <> -3000 then
    raise exception 'due lowered only by the capped amount';
  end if;
  rf := pg_temp.request_refund(rec_cap, tgt, admin_id);
  perform pg_temp.settle(rf, 'failed');
  tgt2 := pg_temp.target(ret4, admin_id);
  if (tgt2 ->> 'replay')::boolean or (tgt2 ->> 'idempotency_key') <> 'return:' || ret4::text || ':2'
     or (select coalesce(sum(delta_cents), 0) from public.receivable_adjustments
          where receivable_id = rec_cap and source_type = 'return_request') <> -3000 then
    raise exception 'after a failed refund the due is restored then lowered once for the new attempt (key n+1)';
  end if;
  rf2 := pg_temp.request_refund(rec_cap, tgt2, admin_id);
  perform pg_temp.settle(pre, 'failed');
  perform pg_temp.settle(rf2, 'succeeded');
  if pg_temp.st(ret4) <> 'received' then
    raise exception 'a capped (partial) refund never reaches refunded: remainder stays on the return';
  end if;
  if not exists (select 1 from public.return_request_events where return_id = ret4 and action = 'refund_partial') then
    raise exception 'the partial refund is recorded as an event';
  end if;
  perform pg_temp.as_role('authenticated', admin_id);
  perform pg_temp.expect(format($q$select public.return_request_close(%L, %L, 'Encerrar')$q$, ret4, pg_temp.ver(ret4)),
    'return_refund_open');

  -- Close restores the due: a failed refund, then close.
  ret5 := pg_temp.open_one(o_gap, item_gap, admin_id);
  perform pg_temp.to_received(ret5, admin_id);
  tgt := pg_temp.target(ret5, admin_id);
  rf := pg_temp.request_refund(rec_gap, tgt, admin_id);
  perform pg_temp.settle(rf, 'failed');
  perform pg_temp.as_role('authenticated', admin_id);
  v := public.return_request_close(ret5, pg_temp.ver(ret5), 'Reembolso falhou, encerrar');
  if pg_temp.st(ret5) <> 'closed'
     or (select coalesce(sum(delta_cents), 0) from public.receivable_adjustments
          where receivable_id = rec_gap and source_type = 'return_request') <> 0 then
    raise exception 'closing after a failed refund restores the due that was lowered';
  end if;

  -- Gap: a gateway refund in the ledger tied to no payment_refunds row (money booked outside the flow) blocks close.
  ret5 := pg_temp.open_one(o_gap, item_gap, admin_id);
  v := public.return_request_decide(ret5, 1, true, null, 'brand', null);
  reset role;
  insert into public.payments
    (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, source, provider, external_ref, original_id)
  values (rec_gap, 'refund', 'card', 100, -100, current_date, gen_random_uuid(), 'gateway', 'stripe', 're_l61_untied',
          (select id from public.payments where receivable_id = rec_gap and kind = 'receipt'));
  perform pg_temp.as_role('authenticated', admin_id);
  perform pg_temp.expect(format($q$select public.return_request_close(%L, %L, 'Encerrar')$q$, ret5, pg_temp.ver(ret5)),
    'return_refund_open');

  perform pg_temp.as_role('anon');
  perform pg_temp.expect($q$select count(*) from public.return_requests$q$, 'permission denied');
  reset role;
end $$;

rollback;
