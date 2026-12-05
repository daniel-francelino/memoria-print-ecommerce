-- L49 review (T4A.8): lets a cancel that never reached the provider be retried, and flags production after a refund. Not executed yet.
--   * pod_orders_guard (diffed against 20270114000100_pod_send_gate.sql): cancel_requested may go back to cancel_from_state
--     (clearing it) ONLY while the transaction-local flag app.pod_not_canceled = '1' is set, which only pod_cancel_record
--     (outcome not_canceled, human reason) does. Everything else is unchanged.
--   * pod_cancel_refund_alert(attempt): called by the guard when an attempt leaves cancel_requested for printed, shipped or
--     delivered while a refund of that pod order (key pod_cancel:<pod order>:%) is requested, pending or succeeded: opens a
--     provider_failed exception (once while one is open) so the staff reviews money already returned for produced goods.
-- No new error code.

create function public.pod_cancel_refund_alert(p_pod public.pod_orders) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  e public.pod_exceptions;
begin
  if not exists (select 1 from public.payment_refunds f
                  where f.idempotency_key like 'refund:pod_cancel:' || p_pod.id::text || ':%'
                    and f.state in ('requested', 'pending', 'succeeded')) then
    return;
  end if;
  if exists (select 1 from public.pod_exceptions x
              where x.order_id = p_pod.order_id and x.kind = 'provider_failed' and x.state = 'open') then
    return;
  end if;
  insert into public.pod_exceptions (order_id, pod_order_id, kind, note)
  values (p_pod.order_id, p_pod.id, 'provider_failed', 'pod_cancel_refund_then_produced')
  returning * into e;
  update public.pod_exceptions
     set action_log = e.action_log || jsonb_build_array(jsonb_build_object(
           'at', now(), 'type', 'opened', 'text', 'O pedido foi produzido depois de um reembolso por cancelamento. Confira o valor devolvido.'))
   where id = e.id;
end $$;

create or replace function public.pod_orders_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  o public.orders;
  prev public.pod_orders;
  v_retry boolean := coalesce(current_setting('app.pod_not_canceled', true), '') = '1';
  mutable text[] := array['state', 'external_id', 'last_error', 'blocked_reason', 'billed_cents', 'lease_expires_at',
                          'cancel_from_state', 'version', 'updated_at'];
  ranks text[] := array['pending', 'submitting', 'submitted', 'accepted', 'printed', 'shipped', 'delivered'];
  transitions text[] := array[
    'pending>submitting', 'pending>canceled',
    'submitting>submitted', 'submitting>accepted', 'submitting>printed', 'submitting>shipped', 'submitting>failed',
    'submitted>accepted', 'submitted>printed', 'submitted>shipped', 'submitted>delivered', 'submitted>failed',
    'submitted>cancel_requested', 'submitted>canceled',
    'accepted>printed', 'accepted>shipped', 'accepted>delivered', 'accepted>failed',
    'accepted>cancel_requested', 'accepted>canceled',
    'printed>shipped', 'printed>delivered', 'printed>failed', 'printed>canceled',
    'shipped>delivered',
    'failed>superseded', 'failed>canceled',
    'cancel_requested>accepted', 'cancel_requested>printed', 'cancel_requested>shipped',
    'cancel_requested>delivered', 'cancel_requested>failed', 'cancel_requested>canceled'
  ];
begin
  if tg_op = 'INSERT' then
    if new.state <> 'pending' or new.external_id is not null or new.billed_cents is not null or new.cancel_from_state is not null
       or new.lease_expires_at is not null or new.last_error is not null then
      raise exception 'pod_order_invalid';
    end if;
    select * into o from public.orders where id = new.order_id for share;
    if not found then
      raise exception 'pod_order_invalid';
    end if;
    perform 1 from public.receivables where order_id = new.order_id for share;
    if cardinality(public.pod_send_hard_blockers(new.order_id)) > 0 then
      raise exception 'pod_send_blocked';
    end if;
    if new.reference_id <> o.number || (case when new.attempt_no = 1 then '' else '-R' || new.attempt_no end) then
      raise exception 'pod_reference_invalid';
    end if;
    if exists (select 1 from public.pod_orders where order_id = new.order_id and attempt_no >= new.attempt_no) then
      raise exception 'pod_order_invalid';
    end if;
    if new.attempt_no > 1 then
      select * into prev from public.pod_orders
       where order_id = new.order_id and attempt_no = new.attempt_no - 1 for update;
      if not found or prev.state <> 'superseded' then
        raise exception 'pod_order_invalid';
      end if;
    end if;
    new.version := 1;
    new.created_at := now();
    new.updated_at := new.created_at;
    return new;
  end if;

  if old.state in ('canceled', 'superseded') then
    raise exception 'pod_order_immutable';
  end if;
  if new.state = 'cancel_requested' and old.state <> 'cancel_requested' then
    new.cancel_from_state := old.state;
  elsif v_retry and old.state = 'cancel_requested' and new.state = old.cancel_from_state and new.cancel_from_state is null then
    null;
  elsif new.cancel_from_state is distinct from old.cancel_from_state then
    raise exception 'pod_order_immutable';
  end if;
  if (to_jsonb(new) - mutable) is distinct from (to_jsonb(old) - mutable)
     or (old.external_id is not null and new.external_id is distinct from old.external_id)
     or (old.billed_cents is not null and new.billed_cents is distinct from old.billed_cents) then
    raise exception 'pod_order_immutable';
  end if;
  if new.state <> old.state and (old.state || '>' || new.state) <> all (transitions)
     and not (v_retry and old.state = 'cancel_requested' and new.state = old.cancel_from_state) then
    raise exception 'pod_state_invalid';
  end if;
  if old.state = 'cancel_requested' and new.state <> old.state
     and array_position(ranks, new.state) < array_position(ranks, old.cancel_from_state) then
    raise exception 'pod_state_invalid';
  end if;
  if old.state = 'pending' and new.state = 'submitting' then
    perform 1 from public.orders where id = new.order_id for share;
    perform 1 from public.receivables where order_id = new.order_id for share;
    if cardinality(public.pod_send_hard_blockers(new.order_id)) > 0 then
      raise exception 'pod_send_blocked';
    end if;
  end if;
  if old.state = 'cancel_requested' and new.state in ('printed', 'shipped', 'delivered') then
    perform public.pod_cancel_refund_alert(old);
  end if;
  new.version := old.version + 1;
  new.updated_at := now();
  return new;
end $$;

revoke all on function public.pod_cancel_refund_alert(public.pod_orders) from public, anon, authenticated, service_role;
revoke all on function public.pod_orders_guard() from public, anon, authenticated, service_role;
