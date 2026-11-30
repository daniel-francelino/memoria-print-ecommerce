-- L49 (T4A.8): cancel an attempt at the print provider with human confirmation, then (separately) refund. Not executed yet.
--   * Cancel and refund are two audited steps, each with its own order_status_log entry. Nothing here touches payments.
--   * pod_cancel_request(pod order, version, actor, reason, confirmed): service_role only. The actor must be an approved
--     profile that is the system admin or holds pod.cancel (re-checked here). p_confirmed must be true (the human
--     confirmation) and the reason has 3..300 characters. Only a submitted or accepted attempt can be canceled; printed,
--     shipped, delivered, failed or canceled ones answer pod_cancel_not_allowed. The attempt moves to cancel_requested
--     (the guard records cancel_from_state) and the answer is status = claimed: the server may call the provider ONCE.
--     An attempt already in cancel_requested answers status = resume (no version check): the server only READS the
--     provider again, it never cancels twice.
--   * pod_cancel_record(pod order, version, actor, outcome, state, reason): applies what the provider answered to a
--     cancel_requested attempt. canceled = provider confirmed; refused = the order is already in production (state
--     accepted/printed/shipped/delivered/failed, never below cancel_from_state: the guard enforces it) and a provider_failed
--     exception is opened for the staff; unknown = stays cancel_requested with last_error pod_cancel_unknown, never assumed
--     canceled. not_canceled (reason 3..300, human saw the provider status) returns the attempt to cancel_from_state (guard
--     opened by 20270119000200 through a transaction-local flag), clears last_error and is refused while a refund of that
--     pod order is requested/pending/succeeded (pod_cancel_refund_exists). A repeated canceled/refused answer is a replay.
--     Stale version -> version_conflict.
--   * pod_cancel_refund_target(pod order, actor, override, reason): returns what the EXISTING refund flow needs
--     (receivable, original gateway receipt, amount in integer cents, currency, fixed reason, idempotency key).
--     The ORDER must already be cancelled in the ERP (existing cancel_order flow: its trigger lowers the amount due; a Gelato
--     cancel never does), else pod_cancel_order_open. Allowed only when the attempt is canceled, or (human override with a 3..300 character reason) while it is
--     cancel_requested. The key is pod_cancel:<pod order>:<n>: while the latest refund of that key family is requested,
--     pending or succeeded the same target is replayed (never a second refund); after a failed/canceled one n grows.
--     The amount is the refundable part of the first non-reversed gateway receipt (ordered by recorded_at, like
--     payment_refundable_list); other_receipts reports how many other ones exist (never skipped silently). The limit stays
--     enforced by payment_refund_request. The refund itself is not made here. The audit entry is written once per key.
--   * Locks: order (order_lock) before the pod order row. No new action (pod.cancel already exists), no role assignment.
-- Error codes: pod_cancel_actor_invalid, pod_cancel_unconfirmed, pod_cancel_invalid, pod_cancel_not_allowed,
--   pod_cancel_refund_blocked, pod_cancel_refund_nothing, pod_cancel_order_open, pod_cancel_refund_exists (new); pod_order_invalid, pod_state_invalid, version_conflict,
--   receivable_not_found, order_not_found (existing).

create function public.pod_cancel_json(p public.pod_orders, p_status text, p_replay boolean) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'status', p_status, 'pod_order_id', p.id, 'order_id', p.order_id, 'version', p.version, 'state', p.state,
    'external_id', p.external_id, 'provider', p.provider, 'reference_id', p.reference_id,
    'from_state', p.cancel_from_state, 'replay', p_replay)
$$;

create function public.pod_cancel_request(
  p_pod_order uuid, p_version int, p_actor uuid, p_reason text, p_confirmed boolean
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_order uuid;
  o public.orders;
  p public.pod_orders;
begin
  if not public.payment_actor_has_action(p_actor, 'pod.cancel') then
    raise exception 'pod_cancel_actor_invalid';
  end if;
  if p_confirmed is distinct from true then
    raise exception 'pod_cancel_unconfirmed';
  end if;
  if p_pod_order is null or v_reason is null or char_length(v_reason) not between 3 and 300 then
    raise exception 'pod_cancel_invalid';
  end if;

  select order_id into v_order from public.pod_orders where id = p_pod_order;
  if not found then
    raise exception 'pod_order_invalid';
  end if;
  o := public.order_lock(v_order, null);
  select * into p from public.pod_orders where id = p_pod_order for update;

  if p.state = 'cancel_requested' then
    return public.pod_cancel_json(p, 'resume', true);
  end if;
  if p.state <> all (array['submitted', 'accepted']) or p.external_id is null then
    raise exception 'pod_cancel_not_allowed';
  end if;
  if p_version is null or p.version <> p_version then
    raise exception 'version_conflict';
  end if;

  update public.pod_orders set state = 'cancel_requested', last_error = null where id = p.id returning * into p;

  insert into public.order_status_log (order_id, action, from_status, to_status, reason, actor_id)
  values (o.id, 'pod_cancel_requested', o.status, o.status, left(p.reference_id || ': ' || v_reason, 300), p_actor);
  return public.pod_cancel_json(p, 'claimed', false);
end $$;

create function public.pod_cancel_record(
  p_pod_order uuid, p_version int, p_actor uuid, p_outcome text, p_state text default null, p_reason text default null
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_order uuid;
  o public.orders;
  p public.pod_orders;
  e public.pod_exceptions;
begin
  if not public.payment_actor_has_action(p_actor, 'pod.cancel') then
    raise exception 'pod_cancel_actor_invalid';
  end if;
  if p_pod_order is null or p_outcome is null
     or p_outcome <> all (array['canceled', 'refused', 'unknown', 'not_canceled'])
     or (p_outcome = 'refused' and (p_state is null
          or p_state <> all (array['accepted', 'printed', 'shipped', 'delivered', 'failed'])))
     or (p_outcome = 'not_canceled' and (v_reason is null or char_length(v_reason) not between 3 and 300)) then
    raise exception 'pod_cancel_invalid';
  end if;

  select order_id into v_order from public.pod_orders where id = p_pod_order;
  if not found then
    raise exception 'pod_order_invalid';
  end if;
  o := public.order_lock(v_order, null);
  select * into p from public.pod_orders where id = p_pod_order for update;

  if p.state <> 'cancel_requested' then
    if (p_outcome = 'canceled' and p.state = 'canceled') or (p_outcome = 'refused' and p.state = p_state) then
      return public.pod_cancel_json(p, p.state, true);
    end if;
    raise exception 'pod_state_invalid';
  end if;
  if p_version is distinct from p.version then
    raise exception 'version_conflict';
  end if;

  if p_outcome = 'canceled' then
    update public.pod_orders set state = 'canceled', last_error = null where id = p.id returning * into p;
    insert into public.order_status_log (order_id, action, from_status, to_status, reason, actor_id)
    values (o.id, 'pod_canceled', o.status, o.status, left(p.reference_id || ': provider confirmed', 300), p_actor);
  elsif p_outcome = 'refused' then
    update public.pod_orders set state = p_state, last_error = null where id = p.id returning * into p;
    select * into e from public.pod_exceptions
     where order_id = o.id and kind = 'provider_failed' and state = 'open' for update;
    if not found then
      insert into public.pod_exceptions (order_id, pod_order_id, kind, note, opened_by)
      values (o.id, p.id, 'provider_failed', 'pod_cancel_refused', p_actor)
      returning * into e;
      update public.pod_exceptions
         set action_log = e.action_log || jsonb_build_array(jsonb_build_object(
               'at', now(), 'by', p_actor, 'type', 'opened', 'text', 'Cancelamento recusado pela Gelato: o pedido já está em produção.'))
       where id = e.id;
    end if;
    insert into public.order_status_log (order_id, action, from_status, to_status, reason, actor_id)
    values (o.id, 'pod_cancel_refused', o.status, o.status, left(p.reference_id || ': ' || p_state, 300), p_actor);
  elsif p_outcome = 'not_canceled' then
    if exists (select 1 from public.payment_refunds f
                where f.idempotency_key like 'refund:pod_cancel:' || p.id::text || ':%'
                  and f.state in ('requested', 'pending', 'succeeded')) then
      raise exception 'pod_cancel_refund_exists';
    end if;
    perform set_config('app.pod_not_canceled', '1', true);
    update public.pod_orders set state = p.cancel_from_state, cancel_from_state = null, last_error = null
     where id = p.id returning * into p;
    perform set_config('app.pod_not_canceled', '', true);
    insert into public.order_status_log (order_id, action, from_status, to_status, reason, actor_id)
    values (o.id, 'pod_cancel_reset', o.status, o.status, left(p.reference_id || ': ' || v_reason, 300), p_actor);
  else
    update public.pod_orders set last_error = 'pod_cancel_unknown' where id = p.id returning * into p;
    insert into public.order_status_log (order_id, action, from_status, to_status, reason, actor_id)
    values (o.id, 'pod_cancel_unknown', o.status, o.status, left(p.reference_id || ': outcome not confirmed', 300), p_actor);
  end if;
  return public.pod_cancel_json(p, p.state, false);
end $$;

create function public.pod_cancel_refund_target(
  p_pod_order uuid, p_actor uuid, p_override boolean, p_reason text
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_override boolean := coalesce(p_override, false);
  v_order uuid;
  o public.orders;
  p public.pod_orders;
  r public.receivables;
  f public.payment_refunds;
  v_prefix text;
  v_n int;
  v_cap bigint;
  v_amount bigint;
  orig public.payments;
  v_text text;
  v_others int;
  v_key text;
begin
  if not public.payment_actor_has_action(p_actor, 'pod.cancel') then
    raise exception 'pod_cancel_actor_invalid';
  end if;
  if p_pod_order is null or (v_override and (v_reason is null or char_length(v_reason) not between 3 and 300)) then
    raise exception 'pod_cancel_invalid';
  end if;

  select order_id into v_order from public.pod_orders where id = p_pod_order;
  if not found then
    raise exception 'pod_order_invalid';
  end if;
  o := public.order_lock(v_order, null);
  select * into p from public.pod_orders where id = p_pod_order for update;
  if not (p.state = 'canceled' or (v_override and p.state = 'cancel_requested')) then
    raise exception 'pod_cancel_refund_blocked';
  end if;
  if o.status <> all (array['cancelled', 'completed']) then
    raise exception 'pod_cancel_order_open';
  end if;

  select * into r from public.receivables where order_id = o.id for update;
  if not found then
    raise exception 'receivable_not_found';
  end if;

  v_prefix := 'pod_cancel:' || p.id::text || ':';
  v_text := 'Cancelamento na Gelato ' || p.reference_id;
  select * into f from public.payment_refunds
   where idempotency_key like 'refund:' || v_prefix || '%' order by created_at desc, id desc limit 1;
  if found and f.state in ('requested', 'pending', 'succeeded') then
    return jsonb_build_object(
      'receivable_id', f.receivable_id, 'original_payment_id', f.original_payment_id, 'amount_cents', f.amount_cents,
      'currency', f.currency, 'reason', f.reason, 'idempotency_key', substr(f.idempotency_key, 8), 'replay', true,
      'other_receipts', 0);
  end if;
  select count(*) + 1 into v_n from public.payment_refunds where idempotency_key like 'refund:' || v_prefix || '%';

  v_cap := greatest(public.receivable_received(r.id) - public.receivable_due(r.id), 0)
           - coalesce((select sum(x.amount_cents) from public.payment_refunds x
                        where x.receivable_id = r.id
                          and (x.state in ('requested', 'pending') or (x.state = 'succeeded' and x.payment_id is null))), 0);
  select * into orig from public.payments g
   where g.receivable_id = r.id and g.kind = 'receipt' and g.source = 'gateway'
     and not exists (select 1 from public.payments z where z.kind = 'reversal' and z.original_id = g.id)
   order by g.recorded_at, g.id limit 1;
  if not found then
    raise exception 'pod_cancel_refund_nothing';
  end if;
  v_amount := least(
    orig.amount_cents
      - coalesce((select sum(x.amount_cents) from public.payments x
                   where x.kind = 'refund' and x.original_id = orig.id
                     and not exists (select 1 from public.payments y where y.kind = 'reversal' and y.original_id = x.id)), 0)
      - coalesce((select sum(x.amount_cents) from public.payment_refunds x
                   where x.original_payment_id = orig.id
                     and (x.state in ('requested', 'pending') or (x.state = 'succeeded' and x.payment_id is null))), 0),
    v_cap);
  if v_amount <= 0 then
    raise exception 'pod_cancel_refund_nothing';
  end if;
  select count(*) into v_others from public.payments g
   where g.receivable_id = r.id and g.kind = 'receipt' and g.source = 'gateway' and g.id <> orig.id
     and not exists (select 1 from public.payments z where z.kind = 'reversal' and z.original_id = g.id);

  v_key := v_prefix || v_n::text;
  if not exists (select 1 from public.order_status_log l
                  where l.order_id = o.id and l.action = 'pod_cancel_refund_requested' and l.reason like '%' || v_key || '%') then
    insert into public.order_status_log (order_id, action, from_status, to_status, reason, actor_id)
    values (o.id, 'pod_cancel_refund_requested', o.status, o.status,
            left(v_key || case when v_override then ' (override): ' || v_reason else ': provider confirmed' end, 300), p_actor);
  end if;
  return jsonb_build_object(
    'receivable_id', r.id, 'original_payment_id', orig.id, 'amount_cents', v_amount, 'currency', orig.currency,
    'reason', v_text, 'idempotency_key', v_key, 'replay', false,
    'other_receipts', v_others);
end $$;

revoke all on function public.pod_cancel_json(public.pod_orders, text, boolean) from public, anon, authenticated, service_role;
revoke all on function public.pod_cancel_request(uuid, int, uuid, text, boolean) from public, anon, authenticated, service_role;
grant execute on function public.pod_cancel_request(uuid, int, uuid, text, boolean) to service_role;
revoke all on function public.pod_cancel_record(uuid, int, uuid, text, text, text) from public, anon, authenticated, service_role;
grant execute on function public.pod_cancel_record(uuid, int, uuid, text, text, text) to service_role;
revoke all on function public.pod_cancel_refund_target(uuid, uuid, boolean, text) from public, anon, authenticated, service_role;
grant execute on function public.pod_cancel_refund_target(uuid, uuid, boolean, text) to service_role;
