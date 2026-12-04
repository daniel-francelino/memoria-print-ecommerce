-- S5b: payment_refund_settle redefined from the body of 20261204000100 (same signature, grants kept by create or replace).
-- Two changes, everything else identical:
--   * Refunds with key refund:customer_cancel:<order>:<n> take the orders row lock BEFORE the receivable lock, the same
--     order as customer_cancel_prepare (orders then receivables), removing the deadlock with the customer_cancel_refund_settled
--     trigger (20270202002000), which locks the order. Other refunds keep receivable-first.
--   * The refund_without_payment exception opened for a late success after failed/canceled carries details.tag = customer_cancel
--     (and order_id) for customer cancels, so staff can find it (runbook in docs/modulos/pagamentos.md).
-- cancel_order and the delivery functions are NOT redefined: a staff action during a live customer refund is handled by the trigger,
-- which opens a tagged exception instead of restoring the due or cancelling over delivered goods.

create or replace function public.payment_refund_settle(p_refund uuid, p_state text, p_external_id text, p_event uuid)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_rid uuid;
  v_key text;
  v_order text;
  c_cancel_key constant text := '^refund:customer_cancel:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}):[0-9]+$';
  v_ext text := nullif(btrim(coalesce(p_external_id, '')), '');
  f public.payment_refunds;
  v_ledger jsonb;
  v_result text;
begin
  if p_state is null or p_state <> all (array['pending', 'succeeded', 'failed', 'canceled'])
     or char_length(coalesce(v_ext, '')) > 200 then
    raise exception 'gateway_record_invalid';
  end if;

  select receivable_id, idempotency_key into v_rid, v_key from public.payment_refunds where id = p_refund;
  if v_rid is null then
    raise exception 'payment_refund_not_found';
  end if;
  v_order := (regexp_match(v_key, c_cancel_key))[1];
  if v_order is not null then
    perform 1 from public.orders where id = v_order::uuid for update;
  end if;
  perform 1 from public.receivables where id = v_rid for update;
  select * into f from public.payment_refunds where id = p_refund for update;

  if v_ext is not null and f.external_id is not null and f.external_id <> v_ext then
    perform public.payment_exception_open('unknown_event', null, p_event,
      'refund_external_mismatch:' || f.id || ':' || v_ext,
      jsonb_build_object('reason', 'refund_external_id_mismatch', 'refund_id', f.id, 'known_ref', f.external_id,
                         'received_ref', v_ext, 'receivable_id', f.receivable_id));
    return jsonb_build_object('state', f.state, 'refund_id', f.id, 'payment_id', f.payment_id,
                              'receivable_id', f.receivable_id, 'result', 'external_mismatch');
  end if;
  if p_state in ('pending', 'succeeded') and v_ext is null and f.external_id is null then
    raise exception 'gateway_record_invalid';
  end if;

  if f.state = 'succeeded' then
    if p_state = 'succeeded' then
      if f.payment_id is not null then
        return jsonb_build_object('state', f.state, 'refund_id', f.id, 'payment_id', f.payment_id,
                                  'receivable_id', f.receivable_id, 'result', 'duplicate');
      end if;
    elsif p_state = 'pending' then
      return jsonb_build_object('state', f.state, 'refund_id', f.id, 'payment_id', f.payment_id,
                                'receivable_id', f.receivable_id, 'result', 'stale');
    else
      perform public.payment_exception_open('unknown_event', null, p_event, 'refund_failed_after_success:' || f.id,
        jsonb_build_object('reason', 'refund_failed_after_success', 'refund_id', f.id, 'refund_ref', f.external_id,
                           'receivable_id', f.receivable_id, 'received_state', p_state));
      return jsonb_build_object('state', f.state, 'refund_id', f.id, 'payment_id', f.payment_id,
                                'receivable_id', f.receivable_id, 'result', 'conflict');
    end if;
  elsif f.state in ('failed', 'canceled') then
    if p_state <> 'succeeded' then
      return jsonb_build_object('state', f.state, 'refund_id', f.id, 'payment_id', f.payment_id,
                                'receivable_id', f.receivable_id, 'result', 'unchanged');
    end if;
    v_ledger := public.payment_refund_ledger_post(f.original_payment_id, coalesce(f.external_id, v_ext),
                  f.amount_cents, f.reason, f.requested_by, p_event, f.id, 'succeeded_after_' || f.state);
    perform public.payment_exception_open('refund_without_payment', null, p_event, 'refund_after_' || f.state || ':' || f.id,
      jsonb_build_object('reason', 'refund_succeeded_after_' || f.state, 'refund_id', f.id,
                         'refund_ref', coalesce(f.external_id, v_ext), 'receivable_id', f.receivable_id,
                         'ledger', v_ledger ->> 'state')
        || case when v_order is not null then jsonb_build_object('tag', 'customer_cancel', 'order_id', v_order)
                else '{}'::jsonb end);
    return jsonb_build_object('state', f.state, 'refund_id', f.id, 'payment_id', nullif(v_ledger ->> 'payment_id', '')::uuid,
                              'receivable_id', f.receivable_id, 'result', 'succeeded_after_' || f.state);
  end if;

  begin
    if p_state = 'pending' then
      if f.state = 'requested' then
        update public.payment_refunds set state = 'pending', external_id = coalesce(f.external_id, v_ext)
         where id = f.id returning * into f;
      end if;
      v_result := 'pending';
    elsif p_state in ('failed', 'canceled') then
      update public.payment_refunds set state = p_state, external_id = coalesce(f.external_id, v_ext)
       where id = f.id returning * into f;
      v_result := p_state;
    else
      v_ledger := public.payment_refund_ledger_post(f.original_payment_id, coalesce(f.external_id, v_ext),
                    f.amount_cents, f.reason, f.requested_by, p_event, f.id, 'own');
      if f.state <> 'succeeded' or v_ledger ->> 'state' <> 'rejected' then
        update public.payment_refunds
           set state = 'succeeded', external_id = coalesce(f.external_id, v_ext),
               payment_id = coalesce(nullif(v_ledger ->> 'payment_id', '')::uuid, f.payment_id)
         where id = f.id returning * into f;
      end if;
      v_result := case when v_ledger ->> 'state' = 'rejected' then 'ledger_rejected' else 'succeeded' end;
    end if;
  exception when unique_violation then
    raise exception 'gateway_record_invalid';
  end;

  return jsonb_build_object('state', f.state, 'refund_id', f.id, 'payment_id', f.payment_id,
                            'receivable_id', f.receivable_id, 'result', v_result);
end $$;
