-- Refunds, disputes and out-of-order facts of the gateway (L20, T2.5b).
-- Redefines (create or replace) the hook gateway_event_apply of L19 and the processor gateway_event_process (the
-- 'retry' outcome), adds payment_refund_request and payment_refund_confirm (both service_role), and closes the
-- L18/L19 follow-ups: DI-31 (c) refund_exceeds_after_adjustment in receivable_set_due, reverse_payment counting the
-- open gateway refunds, DI-32 dispute exceptions, the F6 rejection that becomes an exception, and the block of a
-- manual receipt on a receivable that has an open gateway money exception.
--
-- Error codes raised here (mapped to Portuguese in the app):
--   payment_refund_not_found, payment_refund_idempotency_conflict, refund_exceeds_after_adjustment,
--   payment_manual_blocked_exception, receivable_money_exception_open; reused: forbidden, reason_required, payment_invalid, gateway_record_invalid,
--   receivable_not_found, refund_original_invalid, refund_exceeds, refund_blocked_dispute, currency_mismatch,
--   reverse_blocked, payment_not_found, already_reversed.
--
-- Payload contract, extension of the one in 20261203000100 (written by the ingestion, L21; the keys are the ones
-- of NormalizedGatewayEvent without raw): besides kind, refs.{sessionId,paymentId,reference}, money, method and
-- methodDetail, the refund and dispute kinds read
--   refs.refundId, refs.chargeId, refs.disputeId (text, at most 200 characters), refs.refundRowId (uuid of the
--   payment_refunds row, sent by L24 as provider metadata and mapped by L21),
--   objectStatus (text: the provider status of the refund or dispute),
--   refundedTotalCents (integer, CUMULATIVE total refunded of the charge, charge.refunded only) and
--   currency (text, charge.refunded only; the other kinds carry the currency inside money).
-- refund.updated: money is the DELTA of that one refund; objectStatus is pending, requires_action, succeeded,
-- failed or canceled. dispute.*: money is the disputed amount; objectStatus is the provider status
-- (needs_response, under_review, won, lost, warning_*, charge_refunded). refs.paymentId is the provider payment id
-- (the external_ref of the receipt) and is REQUIRED by every refund and dispute kind.
--
-- What the functions decide:
--   * Money block (DI-34): while an open exception of the kinds refund_without_payment, amount_mismatch,
--     currency_mismatch, orphan_payment, settle_failed, duplicate_charge or unknown_event carries the receivable (details.receivable_id
--     or a session of it), payment_receivable_money_open blocks payment_refund_request, refund_payment, reverse_payment,
--     receivable_set_due when it RAISES the amount due (lowering stays allowed), payment_session_create and payments_record.
--     dispute_open and dispute_lost do not (DI-32: the refund block comes from payment_disputes). Receivables with no
--     gateway exception (PDV, sales) are never touched.
--   * payment_refund_request (service_role with p_actor, checked against payments.refund; enters ServiceRpc in L24): DI-31. The receivable
--     is locked first; the amount is limited by received - due - open refunds (the guard of payment_refunds), by the
--     receipt (not reversed, same provider and currency) and blocked by any open or lost dispute of the receivable
--     (DI-32). It creates the row in 'requested' and returns what the server needs to call the gateway
--     (payment_external_ref is the provider payment id, idempotency_key goes to the provider as is). A replay of the
--     same key returns the row (created = false); the same key with other data is
--     payment_refund_idempotency_conflict. A refund that failed needs a new key.
--   * payment_refund_confirm (service_role): applies what the gateway answered: pending, succeeded, failed or
--     canceled. The ledger movement (payments, kind refund, source gateway, external_ref = the provider refund id)
--     is written only on succeeded and is idempotent by (provider, external_ref). The balance changes only there.
--     A movement that the ledger limit (F6) rejects does NOT raise: the refund stays 'succeeded' without payment_id
--     (counted as open), an exception refund_without_payment (reason ledger_rejected) is opened and a later call
--     with succeeded retries the movement. A failure after a success never undoes the ledger: it opens unknown_event.
--   * gateway_event_apply: refund.updated applies the fact to the refund row found by the provider refund id (or, when
--     the confirmation did not arrive yet, the row named by refs.refundRowId, else the ONLY 'requested' row of the same payment and amount, with an alert
--     exception; two or more candidates are not matched). A refund
--     made outside the app (provider dashboard) has no row: when it succeeded it is posted to the ledger (as far as the
--     ledger limit allows) and the exception refund_without_payment (reason external_refund) is opened for staff.
--     charge.refunded is CUMULATIVE: it is compared with the ledger refunds plus the open refunds of the payment and
--     never written to the ledger (the per-refund events are the writers); a total below the ledger opens
--     unknown_event (charge_refunded_below_ledger); an unexplained difference retries twice
--     and then opens refund_without_payment (reason external_refund_total). Refund and dispute events that arrive
--     before the receipt open refund_without_payment (reason receipt_missing) and are retried up to 10 attempts (the
--     event stays failed with backoff, the exception is resolved when the receipt arrives). Amount or currency that
--     do not match the payment open amount_mismatch / currency_mismatch and write nothing. Disputes (DI-32): the row
--     in payment_disputes follows the provider status (it never goes back), dispute_open is opened with the
--     dedupe_key 'dispute:<id>:open', dispute_lost with 'dispute:<id>:lost', won and closed resolve the open one,
--     and nothing moves in the ledger. payment_dispute_exposure (refunds + disputes of the payment) above the payment
--     opens unknown_event (reason dispute_exposure_exceeds_payment).
--   * A livemode mismatch also opens unknown_event for the refund and dispute kinds (not only payment.succeeded).
--
-- Lock order everywhere: receivable first, then the refund / dispute / session rows (as 20261203000100).
-- Not done here (other batches): the ServiceRpc allowlist (payment_refund_confirm enters with the server function of
-- L24, gateway_event_process already is), notifications to finance (L26), the staff function that resolves an
-- exception (L23), the report of money at the gateway without ledger (L22/L23).

-- Internal helpers ------------------------------------------------------------------------------------------

create function public.payment_dedupe_key(p_key text) returns text
language sql immutable as $$
  select case when char_length(p_key) <= 200 then p_key else left(p_key, 150) || ':' || md5(p_key) end
$$;

create or replace function public.payment_exception_open(
  p_kind text, p_session uuid, p_event uuid, p_dedupe text, p_details jsonb
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  v_key text := public.payment_dedupe_key(p_dedupe);
begin
  insert into public.payment_exceptions (kind, session_id, event_id, dedupe_key, details)
  values (p_kind, p_session, p_event, v_key, coalesce(p_details, '{}'::jsonb))
  on conflict (dedupe_key) do nothing
  returning id into v_id;
  if v_id is null then
    select id into v_id from public.payment_exceptions where dedupe_key = v_key;
  end if;
  return v_id;
end $$;

create function public.payment_exception_resolve(p_dedupe text, p_resolution text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  update public.payment_exceptions
     set state = 'resolved', resolved_at = now(), resolution = left(btrim(p_resolution), 1000)
   where dedupe_key = public.payment_dedupe_key(p_dedupe) and state = 'open';
  return found;
end $$;

create index payment_exceptions_open_receivable_idx
  on public.payment_exceptions ((details ->> 'receivable_id')) where state = 'open';

create function public.payment_receivable_money_open(p_receivable uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.payment_exceptions e
     where e.state = 'open'
       and e.kind = any (array['refund_without_payment', 'amount_mismatch', 'currency_mismatch', 'orphan_payment',
                               'settle_failed', 'duplicate_charge', 'unknown_event'])
       and coalesce(e.details ->> 'reason', '') <> 'refund_matched_by_amount'
       and (e.details ->> 'receivable_id' = p_receivable::text
            or e.session_id in (select x.id from public.payment_sessions x where x.receivable_id = p_receivable)))
$$;

create function public.payment_actor_has_action(p_actor uuid, p_action text) returns boolean
language sql stable security definer set search_path = public as $$
  select p_actor is not null and exists (
    select 1 from public.profiles p
      join public.roles r on r.id = p.role_id
     where p.id = p_actor and p.status = 'approved'
       and ((r.key = 'admin' and r.is_system)
            or exists (select 1 from public.role_actions ra where ra.role_id = p.role_id and ra.action_key = p_action)))
$$;

create function public.payment_refund_json(f public.payment_refunds) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'refund_id', f.id, 'state', f.state, 'provider', f.provider, 'external_id', f.external_id,
    'receivable_id', f.receivable_id, 'original_payment_id', f.original_payment_id,
    'payment_external_ref', (select p.external_ref from public.payments p where p.id = f.original_payment_id),
    'amount_cents', f.amount_cents, 'currency', f.currency, 'idempotency_key', f.idempotency_key,
    'payment_id', f.payment_id)
$$;

create function public.payment_refund_ledger_post(
  p_original uuid, p_external_ref text, p_amount bigint, p_reason text, p_by uuid, p_event uuid, p_refund uuid,
  p_context text
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  orig public.payments;
  existing public.payments;
  v_pid uuid;
  v_error text;
  v_key text;
begin
  select * into orig from public.payments where id = p_original;
  if not found or orig.kind <> 'receipt' or orig.source <> 'gateway' then
    raise exception 'refund_original_invalid';
  end if;
  v_key := 'ledger_rejected:' || orig.provider || ':' || p_external_ref;

  select * into existing from public.payments where provider = orig.provider and external_ref = p_external_ref;
  if found then
    if existing.kind = 'refund' and existing.original_id = orig.id and existing.amount_cents = p_amount then
      perform public.payment_exception_resolve(v_key, 'ledger_posted');
      return jsonb_build_object('state', 'duplicate', 'payment_id', existing.id);
    end if;
    perform public.payment_exception_open('refund_without_payment', null, p_event, v_key,
      jsonb_build_object('reason', 'ledger_rejected', 'error', 'external_ref_conflict', 'context', p_context,
                         'refund_id', p_refund, 'receivable_id', orig.receivable_id, 'original_payment_id', orig.id,
                         'refund_ref', p_external_ref, 'amount_cents', p_amount));
    return jsonb_build_object('state', 'rejected', 'payment_id', null);
  end if;

  begin
    insert into public.payments
      (receivable_id, kind, method, amount_cents, effect_cents, effective_date, reason, original_id, batch_id,
       recorded_by, currency, source, provider, external_ref)
    values (orig.receivable_id, 'refund', orig.method, p_amount, -p_amount, current_date,
            left(coalesce(nullif(btrim(p_reason), ''), 'Reembolso'), 300), orig.id, gen_random_uuid(), p_by,
            orig.currency, 'gateway', orig.provider, p_external_ref)
    returning id into v_pid;
  exception when raise_exception or check_violation or unique_violation or foreign_key_violation
                  or not_null_violation then
    v_error := left(sqlerrm, 200);
  end;

  if v_pid is null then
    perform public.payment_exception_open('refund_without_payment', null, p_event, v_key,
      jsonb_build_object('reason', 'ledger_rejected', 'error', v_error, 'context', p_context, 'refund_id', p_refund,
                         'receivable_id', orig.receivable_id, 'original_payment_id', orig.id,
                         'refund_ref', p_external_ref, 'amount_cents', p_amount));
    return jsonb_build_object('state', 'rejected', 'payment_id', null);
  end if;
  perform public.payment_exception_resolve(v_key, 'ledger_posted');
  return jsonb_build_object('state', 'recorded', 'payment_id', v_pid);
end $$;

create function public.payment_refund_settle(p_refund uuid, p_state text, p_external_id text, p_event uuid)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_rid uuid;
  v_ext text := nullif(btrim(coalesce(p_external_id, '')), '');
  f public.payment_refunds;
  v_ledger jsonb;
  v_result text;
begin
  if p_state is null or p_state <> all (array['pending', 'succeeded', 'failed', 'canceled'])
     or char_length(coalesce(v_ext, '')) > 200 then
    raise exception 'gateway_record_invalid';
  end if;

  select receivable_id into v_rid from public.payment_refunds where id = p_refund;
  if v_rid is null then
    raise exception 'payment_refund_not_found';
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
                         'ledger', v_ledger ->> 'state'));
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

-- Staff and server entry points -----------------------------------------------------------------------------

create function public.payment_refund_request(
  p_receivable uuid,
  p_original_payment uuid,
  p_amount_cents bigint,
  p_reason text,
  p_idempotency_key text,
  p_actor uuid
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_key text := btrim(coalesce(p_idempotency_key, ''));
  v_reason text := left(btrim(coalesce(p_reason, '')), 300);
  orig public.payments;
  f public.payment_refunds;
  v_constraint text;
begin
  if not public.payment_actor_has_action(p_actor, 'payments.refund') then
    raise exception 'forbidden';
  end if;
  if v_reason = '' then
    raise exception 'reason_required';
  end if;
  if p_amount_cents is null or p_amount_cents <= 0 then
    raise exception 'payment_invalid';
  end if;
  if p_receivable is null or p_original_payment is null or char_length(v_key) not between 1 and 200 then
    raise exception 'gateway_record_invalid';
  end if;

  perform 1 from public.receivables where id = p_receivable for update;
  if not found then
    raise exception 'receivable_not_found';
  end if;

  select * into f from public.payment_refunds where idempotency_key = v_key;
  if found then
    if f.receivable_id <> p_receivable or f.original_payment_id <> p_original_payment
       or f.amount_cents <> p_amount_cents or f.reason <> v_reason then
      raise exception 'payment_refund_idempotency_conflict';
    end if;
    return public.payment_refund_json(f) || jsonb_build_object('created', false);
  end if;

  if public.payment_receivable_money_open(p_receivable) then
    raise exception 'receivable_money_exception_open';
  end if;

  select * into orig from public.payments where id = p_original_payment;
  if not found or orig.receivable_id <> p_receivable then
    raise exception 'refund_original_invalid';
  end if;

  begin
    insert into public.payment_refunds
      (receivable_id, original_payment_id, provider, amount_cents, currency, reason, requested_by, idempotency_key)
    values (p_receivable, orig.id, orig.provider, p_amount_cents, orig.currency, v_reason, p_actor, v_key)
    returning * into f;
  exception when unique_violation then
    get stacked diagnostics v_constraint = constraint_name;
    if v_constraint = 'payment_refunds_idempotency_uniq' then
      raise exception 'payment_refund_idempotency_conflict';
    end if;
    raise;
  end;

  return public.payment_refund_json(f) || jsonb_build_object('created', true);
end $$;

create function public.payment_refund_confirm(p_refund uuid, p_state text, p_external_id text default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  return public.payment_refund_settle(p_refund, p_state, p_external_id, null);
end $$;

-- Event branches --------------------------------------------------------------------------------------------

create function public.gateway_event_wait_receipt(ev public.payment_gateway_events, p_what text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform public.payment_exception_open('refund_without_payment', null, ev.id,
    'receipt_missing:' || ev.provider || ':' || ev.event_id,
    jsonb_build_object('reason', 'receipt_missing', 'what', p_what,
                       'payment_ref', left(ev.payload #>> '{refs,paymentId}', 200),
                       'refund_ref', left(ev.payload #>> '{refs,refundId}', 200),
                       'dispute_ref', left(ev.payload #>> '{refs,disputeId}', 200)));
  if ev.attempts >= 9 then
    return public.gateway_event_outcome('processed', null, null, null, 'receipt_missing');
  end if;
  return public.gateway_event_outcome('retry', 'receipt_missing', null, null, 'receipt_missing');
end $$;

create function public.gateway_event_refund(ev public.payment_gateway_events, p_amount bigint, p_currency text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_rowid uuid := case when (ev.payload #>> '{refs,refundRowId}')
                            ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                       then (ev.payload #>> '{refs,refundRowId}')::uuid end;
  v_cands int := 0;
  v_ref text := nullif(btrim(ev.payload #>> '{refs,refundId}'), '');
  v_pay text := nullif(btrim(ev.payload #>> '{refs,paymentId}'), '');
  v_status text := lower(coalesce(nullif(btrim(ev.payload ->> 'objectStatus'), ''), ''));
  v_state text;
  v_session uuid;
  orig public.payments;
  f public.payment_refunds;
  v_ledger jsonb;
  rec jsonb;
begin
  p_currency := upper(nullif(btrim(p_currency), ''));
  if v_ref is null or v_pay is null or char_length(v_ref) > 200 or char_length(v_pay) > 200
     or p_amount is null or p_amount <= 0 or p_currency is null then
    perform public.payment_exception_open('unknown_event', null, ev.id, 'unmappable:' || ev.provider || ':' || ev.event_id,
      jsonb_build_object('reason', 'refund_unmappable', 'refund_ref', left(v_ref, 200), 'payment_ref', left(v_pay, 200),
                         'amount_cents', p_amount, 'currency', p_currency));
    return public.gateway_event_outcome('processed', null, null, null, 'unmappable');
  end if;
  v_state := case v_status
    when 'succeeded' then 'succeeded'
    when 'pending' then 'pending'
    when 'requires_action' then 'pending'
    when 'failed' then 'failed'
    when 'canceled' then 'canceled'
  end;
  if v_state is null then
    return public.gateway_event_outcome('ignored', 'refund_status_unknown', null, null);
  end if;

  select * into orig from public.payments
   where provider = ev.provider and external_ref = v_pay and kind = 'receipt' and source = 'gateway';
  if not found then
    return public.gateway_event_wait_receipt(ev, 'refund');
  end if;
  v_session := public.gateway_event_peek_session(ev);
  perform 1 from public.receivables where id = orig.receivable_id for update;
  perform public.payment_exception_resolve('receipt_missing:' || ev.provider || ':' || ev.event_id, 'receipt_arrived');

  if p_currency <> orig.currency then
    perform public.payment_exception_open('currency_mismatch', null, ev.id,
      'refund_currency_mismatch:' || ev.provider || ':' || v_ref,
      jsonb_build_object('reason', 'refund', 'refund_ref', v_ref, 'payment_ref', v_pay, 'receivable_id', orig.receivable_id,
                         'expected_currency', orig.currency, 'received_currency', p_currency, 'amount_cents', p_amount));
    return public.gateway_event_outcome('processed', null, v_session, null, 'currency_mismatch');
  end if;

  select * into f from public.payment_refunds where provider = ev.provider and external_id = v_ref for update;
  if f.id is null and v_rowid is not null then
    select * into f from public.payment_refunds
     where id = v_rowid and original_payment_id = orig.id and state = 'requested' and external_id is null
     for update;
  end if;
  if f.id is null then
    select count(*) into v_cands from public.payment_refunds
     where original_payment_id = orig.id and state = 'requested' and external_id is null
       and amount_cents = p_amount and currency = orig.currency;
    if v_cands = 1 then
      select * into f from public.payment_refunds
       where original_payment_id = orig.id and state = 'requested' and external_id is null
         and amount_cents = p_amount and currency = orig.currency
       for update;
      perform public.payment_exception_open('refund_without_payment', null, ev.id,
        'refund_amount_match:' || ev.provider || ':' || v_ref,
        jsonb_build_object('reason', 'refund_matched_by_amount', 'refund_ref', v_ref, 'payment_ref', v_pay,
                           'refund_id', f.id, 'receivable_id', orig.receivable_id, 'amount_cents', p_amount));
    end if;
  end if;

  if f.id is not null then
    if f.original_payment_id <> orig.id or f.amount_cents <> p_amount then
      perform public.payment_exception_open('amount_mismatch', null, ev.id,
        'refund_amount_mismatch:' || ev.provider || ':' || v_ref,
        jsonb_build_object('reason', 'refund', 'refund_ref', v_ref, 'payment_ref', v_pay, 'refund_id', f.id,
                           'receivable_id', orig.receivable_id, 'expected_amount_cents', f.amount_cents,
                           'received_amount_cents', p_amount));
      return public.gateway_event_outcome('processed', null, v_session, null, 'amount_mismatch');
    end if;
    rec := public.payment_refund_settle(f.id, v_state, v_ref, ev.id);
    return public.gateway_event_outcome('processed', null, v_session, nullif(rec ->> 'payment_id', '')::uuid,
                                        'refund_' || (rec ->> 'result'));
  end if;

  if v_state <> 'succeeded' then
    return public.gateway_event_outcome('ignored', 'external_refund_not_final', v_session, null);
  end if;
  v_ledger := public.payment_refund_ledger_post(orig.id, v_ref, p_amount, 'Reembolso feito fora do app', null, ev.id, null,
                                                'external');
  perform public.payment_exception_open('refund_without_payment', null, ev.id,
    'external_refund:' || ev.provider || ':' || v_ref,
    jsonb_build_object('reason', 'external_refund', 'refund_ref', v_ref, 'payment_ref', v_pay,
                       'receivable_id', orig.receivable_id, 'original_payment_id', orig.id, 'amount_cents', p_amount,
                       'currency', orig.currency, 'ledger', v_ledger ->> 'state', 'candidates', v_cands));
  return public.gateway_event_outcome('processed', null, v_session, nullif(v_ledger ->> 'payment_id', '')::uuid,
                                      'external_refund');
end $$;

create function public.gateway_event_charge_refunded(ev public.payment_gateway_events) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_pay text := nullif(btrim(ev.payload #>> '{refs,paymentId}'), '');
  v_currency text := upper(nullif(btrim(ev.payload ->> 'currency'), ''));
  v_total bigint := case when (ev.payload ->> 'refundedTotalCents') ~ '^[0-9]{1,15}$'
                         then (ev.payload ->> 'refundedTotalCents')::bigint end;
  v_session uuid;
  orig public.payments;
  v_ledger bigint;
  v_open bigint;
begin
  if v_pay is null or char_length(v_pay) > 200 or v_total is null or v_currency is null then
    perform public.payment_exception_open('unknown_event', null, ev.id, 'unmappable:' || ev.provider || ':' || ev.event_id,
      jsonb_build_object('reason', 'charge_refunded_unmappable', 'payment_ref', left(v_pay, 200),
                         'refunded_total_cents', v_total, 'currency', v_currency));
    return public.gateway_event_outcome('processed', null, null, null, 'unmappable');
  end if;

  select * into orig from public.payments
   where provider = ev.provider and external_ref = v_pay and kind = 'receipt' and source = 'gateway';
  if not found then
    return public.gateway_event_wait_receipt(ev, 'charge_refunded');
  end if;
  v_session := public.gateway_event_peek_session(ev);
  perform 1 from public.receivables where id = orig.receivable_id for update;
  perform public.payment_exception_resolve('receipt_missing:' || ev.provider || ':' || ev.event_id, 'receipt_arrived');

  if v_currency <> orig.currency then
    perform public.payment_exception_open('currency_mismatch', null, ev.id,
      'charge_currency_mismatch:' || ev.provider || ':' || v_pay,
      jsonb_build_object('reason', 'charge_refunded', 'payment_ref', v_pay, 'receivable_id', orig.receivable_id,
                         'expected_currency', orig.currency, 'received_currency', v_currency,
                         'refunded_total_cents', v_total));
    return public.gateway_event_outcome('processed', null, v_session, null, 'currency_mismatch');
  end if;

  select coalesce(sum(x.amount_cents), 0) into v_ledger from public.payments x
   where x.kind = 'refund' and x.original_id = orig.id
     and not exists (select 1 from public.payments y where y.kind = 'reversal' and y.original_id = x.id);
  select coalesce(sum(f.amount_cents), 0) into v_open from public.payment_refunds f
   where f.original_payment_id = orig.id
     and (f.state in ('requested', 'pending') or (f.state = 'succeeded' and f.payment_id is null));

  if v_total < v_ledger then
    perform public.payment_exception_open('unknown_event', null, ev.id,
      'charge_below_ledger:' || ev.provider || ':' || v_pay || ':' || v_total,
      jsonb_build_object('reason', 'charge_refunded_below_ledger', 'payment_ref', v_pay,
                         'receivable_id', orig.receivable_id, 'original_payment_id', orig.id,
                         'refunded_total_cents', v_total, 'ledger_cents', v_ledger, 'currency', orig.currency));
    return public.gateway_event_outcome('processed', null, v_session, null, 'charge_refunded_below_ledger');
  end if;
  if v_total <= v_ledger + v_open then
    update public.payment_exceptions
       set state = 'resolved', resolved_at = now(), resolution = 'explained_by_ledger'
     where state = 'open' and kind = 'refund_without_payment'
       and details ->> 'reason' = 'external_refund_total' and details ->> 'original_payment_id' = orig.id::text;
    return public.gateway_event_outcome('processed', null, v_session, null,
                                        case when v_total <= v_ledger then 'charge_refunded_known'
                                             else 'charge_refunded_in_flight' end);
  end if;
  if ev.attempts < 2 then
    return public.gateway_event_outcome('retry', 'charge_refunded_unexplained', v_session, null,
                                        'charge_refunded_unexplained');
  end if;
  perform public.payment_exception_open('refund_without_payment', null, ev.id,
    'charge_refunded:' || ev.provider || ':' || v_pay || ':' || v_total,
    jsonb_build_object('reason', 'external_refund_total', 'payment_ref', v_pay, 'receivable_id', orig.receivable_id,
                       'original_payment_id', orig.id, 'refunded_total_cents', v_total, 'ledger_cents', v_ledger,
                       'open_cents', v_open, 'unexplained_cents', v_total - v_ledger - v_open,
                       'currency', orig.currency));
  return public.gateway_event_outcome('processed', null, v_session, null, 'charge_refunded_unexplained');
end $$;

create function public.gateway_event_dispute(ev public.payment_gateway_events, p_amount bigint, p_currency text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_kind text := ev.payload ->> 'kind';
  v_did text := nullif(btrim(ev.payload #>> '{refs,disputeId}'), '');
  v_pay text := nullif(btrim(ev.payload #>> '{refs,paymentId}'), '');
  v_status text := lower(coalesce(nullif(btrim(ev.payload ->> 'objectStatus'), ''), ''));
  v_state text;
  v_session uuid;
  orig public.payments;
  d public.payment_disputes;
  v_terminal boolean;
  v_details jsonb;
begin
  p_currency := upper(nullif(btrim(p_currency), ''));
  if v_did is null or v_pay is null or char_length(v_did) > 200 or char_length(v_pay) > 200
     or p_amount is null or p_amount <= 0 or p_currency is null then
    perform public.payment_exception_open('unknown_event', null, ev.id, 'unmappable:' || ev.provider || ':' || ev.event_id,
      jsonb_build_object('reason', 'dispute_unmappable', 'dispute_ref', left(v_did, 200), 'payment_ref', left(v_pay, 200),
                         'amount_cents', p_amount, 'currency', p_currency));
    return public.gateway_event_outcome('processed', null, null, null, 'unmappable');
  end if;
  v_state := case v_status
    when 'needs_response' then 'needs_response'
    when 'warning_needs_response' then 'needs_response'
    when 'under_review' then 'under_review'
    when 'warning_under_review' then 'under_review'
    when 'won' then 'won'
    when 'lost' then 'lost'
    when 'warning_closed' then 'closed'
    when 'charge_refunded' then 'closed'
  end;
  if v_state is null and v_kind = 'dispute.opened' then
    v_state := 'needs_response';
  end if;
  if v_state is null then
    return public.gateway_event_outcome('ignored', 'dispute_status_unknown', null, null);
  end if;
  v_terminal := v_state in ('won', 'lost', 'closed');

  select * into orig from public.payments
   where provider = ev.provider and external_ref = v_pay and kind = 'receipt' and source = 'gateway';
  if not found then
    return public.gateway_event_wait_receipt(ev, 'dispute');
  end if;
  v_session := public.gateway_event_peek_session(ev);
  perform 1 from public.receivables where id = orig.receivable_id for update;
  perform public.payment_exception_resolve('receipt_missing:' || ev.provider || ':' || ev.event_id, 'receipt_arrived');

  if p_currency <> orig.currency then
    perform public.payment_exception_open('currency_mismatch', null, ev.id,
      'dispute_currency_mismatch:' || ev.provider || ':' || v_did,
      jsonb_build_object('reason', 'dispute', 'dispute_ref', v_did, 'payment_ref', v_pay,
                         'receivable_id', orig.receivable_id, 'expected_currency', orig.currency,
                         'received_currency', p_currency, 'amount_cents', p_amount));
    return public.gateway_event_outcome('processed', null, v_session, null, 'currency_mismatch');
  end if;
  if p_amount > orig.amount_cents then
    perform public.payment_exception_open('amount_mismatch', null, ev.id,
      'dispute_amount_mismatch:' || ev.provider || ':' || v_did,
      jsonb_build_object('reason', 'dispute', 'dispute_ref', v_did, 'payment_ref', v_pay,
                         'receivable_id', orig.receivable_id, 'payment_amount_cents', orig.amount_cents,
                         'received_amount_cents', p_amount));
    return public.gateway_event_outcome('processed', null, v_session, null, 'amount_mismatch');
  end if;

  select * into d from public.payment_disputes where provider = ev.provider and external_id = v_did for update;
  if not found then
    insert into public.payment_disputes (provider, external_id, payment_id, state, amount_cents, currency, closed_at, outcome)
    values (ev.provider, v_did, orig.id, v_state, p_amount, orig.currency, case when v_terminal then now() end,
            case when v_terminal then left(v_status, 200) end)
    returning * into d;
  elsif d.payment_id <> orig.id then
    perform public.payment_exception_open('unknown_event', null, ev.id, 'dispute_payment_mismatch:' || ev.provider || ':' || v_did,
      jsonb_build_object('reason', 'dispute_payment_mismatch', 'dispute_ref', v_did, 'payment_ref', v_pay,
                         'receivable_id', orig.receivable_id));
    return public.gateway_event_outcome('processed', null, v_session, null, 'dispute_payment_mismatch');
  elsif v_state <> d.state
        and (d.state || '>' || v_state) = any (array[
          'needs_response>under_review', 'needs_response>won', 'needs_response>lost', 'needs_response>closed',
          'under_review>won', 'under_review>lost', 'under_review>closed']) then
    update public.payment_disputes
       set state = v_state, closed_at = case when v_terminal then now() end,
           outcome = case when v_terminal then left(v_status, 200) end
     where id = d.id
    returning * into d;
  end if;

  v_details := jsonb_build_object('dispute_ref', v_did, 'payment_id', orig.id, 'payment_ref', v_pay,
                                  'receivable_id', orig.receivable_id, 'amount_cents', d.amount_cents,
                                  'currency', d.currency, 'reason', d.reason, 'state', d.state);
  if d.state in ('needs_response', 'under_review') then
    perform public.payment_exception_open('dispute_open', v_session, ev.id, 'dispute:' || v_did || ':open', v_details);
  elsif d.state = 'lost' then
    perform public.payment_exception_open('dispute_lost', v_session, ev.id, 'dispute:' || v_did || ':lost', v_details);
  elsif d.state = 'won' then
    perform public.payment_exception_resolve('dispute:' || v_did || ':open', 'won');
  elsif d.state = 'closed' then
    perform public.payment_exception_resolve('dispute:' || v_did || ':open', 'closed');
  end if;

  if d.state in ('needs_response', 'under_review', 'lost')
     and public.payment_dispute_exposure(orig.id) > orig.amount_cents then
    perform public.payment_exception_open('unknown_event', v_session, ev.id, 'dispute_exposure:' || v_did,
      v_details || jsonb_build_object('reason', 'dispute_exposure_exceeds_payment',
                                      'exposure_cents', public.payment_dispute_exposure(orig.id),
                                      'payment_amount_cents', orig.amount_cents));
  end if;
  return public.gateway_event_outcome('processed', null, v_session, null, 'dispute_' || d.state);
end $$;

-- The hook of L19, now complete ------------------------------------------------------------------------------

create or replace function public.gateway_event_apply(ev public.payment_gateway_events, p_livemode boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_kind text := ev.payload ->> 'kind';
  v_money jsonb := ev.payload -> 'money';
  v_amount bigint;
  v_currency text;
  v_method text;
  v_ref text;
  v_reason text;
  v_detail jsonb := ev.payload -> 'methodDetail';
  s public.payment_sessions;
  rec jsonb;
begin
  v_amount := case when jsonb_typeof(v_money) = 'object' and (v_money ->> 'amountCents') ~ '^[0-9]{1,15}$'
                   then (v_money ->> 'amountCents')::bigint end;
  v_currency := case when jsonb_typeof(v_money) = 'object' then v_money ->> 'currency' end;

  if ev.livemode is distinct from p_livemode then
    if v_kind = any (array['payment.succeeded', 'refund.updated', 'charge.refunded', 'dispute.opened',
                           'dispute.updated', 'dispute.closed']) then
      perform public.payment_exception_open('unknown_event', null, ev.id,
        'livemode:' || ev.provider || ':' || ev.event_id,
        jsonb_build_object('reason', 'livemode_mismatch', 'kind', v_kind,
                           'session_ref', ev.payload #>> '{refs,sessionId}',
                           'payment_ref', ev.payload #>> '{refs,paymentId}',
                           'amount_cents', v_amount, 'currency', v_currency));
    end if;
    return public.gateway_event_outcome('ignored', 'livemode_mismatch', null, null);
  end if;

  if v_kind = any (array['payment.processing', 'payment.failed', 'session.expired']) then
    s := public.gateway_event_lock_session(ev);
    if s.id is null then
      return public.gateway_event_outcome('ignored', 'session_not_found', null, null);
    end if;
    if s.external_id is null then
      return public.gateway_event_outcome('ignored', 'session_not_attached', s.id, null);
    end if;
    if v_kind = 'payment.processing' and s.state in ('created', 'open') then
      update public.payment_sessions set state = 'processing' where id = s.id;
    elsif v_kind = 'payment.failed' and s.state in ('created', 'open', 'processing') then
      update public.payment_sessions set state = 'failed' where id = s.id;
    elsif v_kind = 'session.expired' and s.state in ('created', 'open') then
      update public.payment_sessions set state = 'expired' where id = s.id;
    end if;
    return public.gateway_event_outcome('processed', null, s.id, null, v_kind);
  end if;

  if v_kind = 'payment.succeeded' then
    s := public.gateway_event_lock_session(ev);
    v_ref := nullif(btrim(ev.payload #>> '{refs,paymentId}'), '');

    if s.id is null then
      perform public.payment_exception_open('orphan_payment', null, ev.id,
        'orphan_payment:' || ev.provider || ':' || coalesce(v_ref, ev.event_id),
        jsonb_build_object('session_ref', ev.payload #>> '{refs,sessionId}', 'payment_ref', v_ref,
                           'amount_cents', v_amount, 'currency', v_currency));
      return public.gateway_event_outcome('processed', null, null, null, 'orphan_payment');
    end if;
    if s.kind <> 'receivable' then
      perform public.payment_exception_open('settle_failed', s.id, ev.id,
        'settle_failed:' || ev.provider || ':' || ev.event_id,
        jsonb_build_object('reason', 'checkout_settle_unavailable', 'payment_ref', v_ref,
                           'amount_cents', v_amount, 'currency', v_currency));
      return public.gateway_event_outcome('processed', null, s.id, null, 'settle_failed');
    end if;
    if v_ref is null or (s.external_id is null and s.state = 'created') then
      perform public.payment_exception_open('unknown_event', s.id, ev.id,
        'unrecordable:' || ev.provider || ':' || ev.event_id,
        jsonb_build_object('reason', case when v_ref is null then 'payment_id_missing' else 'session_not_attached' end,
                           'amount_cents', v_amount, 'currency', v_currency));
      return public.gateway_event_outcome('processed', null, s.id, null, 'unrecordable');
    end if;

    v_method := coalesce(ev.payload ->> 'method', 'card');
    if v_method not in ('mbway', 'transfer', 'card', 'other') then
      v_method := 'other';
    end if;
    rec := public.payments_record_gateway(ev.provider, v_ref, s.id, v_amount, v_currency, v_method, v_detail, ev.id);
    return public.gateway_event_outcome('processed', null, s.id, nullif(rec ->> 'payment_id', '')::uuid, rec ->> 'state')
           || jsonb_build_object('expired_sessions', rec -> 'expired_sessions');
  end if;

  if v_kind = 'payment.attempt_failed' then
    return public.gateway_event_outcome('ignored', 'attempt_failed_not_terminal', null, null);
  end if;
  if v_kind = 'refund.updated' then
    return public.gateway_event_refund(ev, v_amount, v_currency);
  end if;
  if v_kind = 'charge.refunded' then
    return public.gateway_event_charge_refunded(ev);
  end if;
  if v_kind = any (array['dispute.opened', 'dispute.updated', 'dispute.closed']) then
    return public.gateway_event_dispute(ev, v_amount, v_currency);
  end if;
  if v_kind = 'ignored' then
    v_reason := left(regexp_replace(coalesce(ev.payload ->> 'reason', ''), '[^a-z0-9_.:-]', '', 'gi'), 100);
    return public.gateway_event_outcome('ignored', coalesce(nullif(v_reason, ''), 'unknown_type'), null, null);
  end if;
  return public.gateway_event_outcome('ignored', 'unknown_kind', null, null);
end $$;

create or replace function public.gateway_event_process(p_event uuid, p_expected_livemode boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  ev public.payment_gateway_events;
  v_result jsonb;
  v_error text;
  v_failed boolean := false;
begin
  if p_event is null or p_expected_livemode is null then
    raise exception 'gateway_record_invalid';
  end if;
  select * into ev from public.payment_gateway_events where id = p_event for update;
  if not found then
    raise exception 'gateway_event_not_found';
  end if;
  if ev.state in ('processed', 'ignored') then
    return jsonb_build_object('state', ev.state, 'event_id', ev.id, 'replayed', true,
                              'session_id', ev.session_id, 'payment_id', ev.payment_id);
  end if;

  update public.payment_gateway_events
     set state = 'processing', attempts = attempts + 1
   where id = ev.id;

  begin
    v_result := public.gateway_event_apply(ev, p_expected_livemode);
  exception when others then
    v_failed := true;
    v_error := left(sqlerrm, 500);
  end;

  if v_failed then
    update public.payment_gateway_events
       set state = 'failed', last_error = v_error,
           next_attempt_at = now() + make_interval(secs => least(3600, 30 * (1 << least(greatest(attempts - 1, 0), 7))))
     where id = ev.id;
    return jsonb_build_object('state', 'failed', 'event_id', ev.id, 'error', v_error);
  end if;

  if v_result ->> 'outcome' = 'retry' then
    update public.payment_gateway_events
       set state = 'failed', last_error = left(v_result ->> 'reason', 500),
           next_attempt_at = now() + make_interval(secs => least(3600, 30 * (1 << least(greatest(attempts - 1, 0), 7)))),
           session_id = coalesce(session_id, nullif(v_result ->> 'session_id', '')::uuid)
     where id = ev.id;
    return jsonb_build_object('state', 'failed', 'event_id', ev.id, 'error', v_result ->> 'reason', 'retry', true);
  end if;

  update public.payment_gateway_events
     set state = v_result ->> 'outcome', processed_at = now(), next_attempt_at = null,
         last_error = case when v_result ->> 'outcome' = 'ignored' then left(v_result ->> 'reason', 500) end,
         session_id = coalesce(session_id, nullif(v_result ->> 'session_id', '')::uuid),
         payment_id = coalesce(payment_id, nullif(v_result ->> 'payment_id', '')::uuid)
   where id = ev.id;
  return jsonb_build_object('state', v_result ->> 'outcome', 'event_id', ev.id, 'replayed', false,
                            'reason', v_result ->> 'reason', 'result', v_result ->> 'result',
                            'session_id', v_result -> 'session_id', 'payment_id', v_result -> 'payment_id',
                            'expired_sessions', v_result -> 'expired_sessions');
end $$;

-- Ledger helpers redefined (same signatures) -----------------------------------------------------------------

-- DI-31 (c): a commercial increase of the amount due may not leave an open gateway refund above
-- received - due. Without open gateway refunds nothing changes.
create or replace function public.receivable_set_due(
  p_receivable uuid, p_target bigint, p_reason text, p_source_type text, p_source_id uuid
) returns void
language plpgsql security definer set search_path = public as $$
declare
  delta bigint;
  remaining bigint;
  inst record;
  take bigint;
  open_gateway bigint;
begin
  perform 1 from public.receivables where id = p_receivable for update;
  delta := p_target - public.receivable_due(p_receivable);
  if delta = 0 then
    return;
  end if;

  if delta > 0 then
    if public.payment_receivable_money_open(p_receivable) then
      raise exception 'receivable_money_exception_open';
    end if;
    select coalesce(sum(f.amount_cents), 0) into open_gateway from public.payment_refunds f
     where f.receivable_id = p_receivable
       and (f.state in ('requested', 'pending') or (f.state = 'succeeded' and f.payment_id is null));
    if open_gateway > greatest(public.receivable_received(p_receivable) - p_target, 0) then
      raise exception 'refund_exceeds_after_adjustment';
    end if;
  end if;

  insert into public.receivable_adjustments (receivable_id, delta_cents, reason, source_type, source_id, created_by)
  values (p_receivable, delta, p_reason, p_source_type, p_source_id, auth.uid());

  if delta > 0 then
    update public.payment_installments set amount_cents = amount_cents + delta
     where id = (select id from public.payment_installments where receivable_id = p_receivable
                  order by position desc limit 1);
    if not found then
      insert into public.payment_installments (receivable_id, position, label, amount_cents, due_date)
      values (p_receivable, 1, 'remainder', delta, current_date);
    end if;
  else
    remaining := -delta;
    for inst in select id, amount_cents from public.payment_installments
                 where receivable_id = p_receivable order by position desc loop
      exit when remaining <= 0;
      take := least(inst.amount_cents, remaining);
      update public.payment_installments set amount_cents = amount_cents - take where id = inst.id;
      remaining := remaining - take;
    end loop;
  end if;
end $$;

-- A manual receipt is refused when payment_receivable_money_open says the receivable has an open gateway money
-- exception (details.receivable_id or one of its sessions). A receivable without such an exception (every PDV and
-- sales receivable today) never matches, so nothing changes for them. The rest is the original body.
create or replace function public.payments_record(p_receivable uuid, p_lines jsonb, p_idem text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  r public.receivables;
  line jsonb;
  n int := 0;
  total bigint := 0;
  amount bigint;
  method text;
  eff date;
  tendered bigint;
  batch uuid := gen_random_uuid();
  first_batch uuid;
begin
  select * into r from public.receivables where id = p_receivable for update;
  if not found then
    raise exception 'receivable_not_found';
  end if;

  if p_idem is not null then
    select batch_id into first_batch from public.payments where idempotency_key = p_idem || ':1';
    if found then
      return first_batch;
    end if;
  end if;
  if public.payment_receivable_money_open(p_receivable) then
    raise exception 'payment_manual_blocked_exception';
  end if;
  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'payment_invalid';
  end if;

  for line in select * from jsonb_array_elements(p_lines) loop
    n := n + 1;
    amount := (line ->> 'amountCents')::bigint;
    method := line ->> 'method';
    if amount is null or amount <= 0 or method not in ('cash', 'mbway', 'transfer', 'card', 'other') then
      raise exception 'payment_invalid';
    end if;
    if method <> 'cash' and not coalesce((line ->> 'verified')::boolean, false) then
      raise exception 'verification_required';
    end if;
    eff := coalesce((line ->> 'effectiveDate')::date, current_date);
    if eff > current_date then
      raise exception 'date_in_future';
    end if;
    tendered := case when method = 'cash' then coalesce((line ->> 'tenderedCents')::bigint, amount) end;
    if tendered is not null and tendered < amount then
      raise exception 'payment_invalid';
    end if;

    total := total + amount;
    insert into public.payments
      (receivable_id, kind, method, amount_cents, effect_cents, effective_date, tendered_cents,
       reference, batch_id, idempotency_key, recorded_by)
    values (p_receivable, 'receipt', method, amount, amount, eff, tendered,
            nullif(left(btrim(coalesce(line ->> 'reference', '')), 120), ''),
            batch, case when p_idem is not null then p_idem || ':' || n end, auth.uid());
  end loop;

  if total > public.receivable_due(p_receivable) - (public.receivable_received(p_receivable) - total) then
    raise exception 'payment_exceeds_balance';
  end if;

  if not exists (select 1 from public.installment_calc c
                  where c.receivable_id = p_receivable and c.due_date < current_date and c.paid_cents < c.amount_cents) then
    perform public.resolve_notifications('receivable', p_receivable, 'payment.overdue');
  end if;
  return batch;
end $$;

-- refund_payment and payment_session_create honour the same block (DI-34); the rest is the original body.
create or replace function public.refund_payment(
  p_receivable uuid, p_amount bigint, p_method text, p_date date, p_reason text, p_original uuid, p_idem text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  pid uuid;
  orig public.payments;
  refunded bigint;
  open_gateway bigint;
  manual_net bigint;
  eff date := coalesce(p_date, current_date);
begin
  if not public.has_action('payments.refund') then
    raise exception 'forbidden';
  end if;
  if nullif(btrim(p_reason), '') is null then
    raise exception 'reason_required';
  end if;
  if p_amount is null or p_amount <= 0 or p_method not in ('cash', 'mbway', 'transfer', 'card', 'other') then
    raise exception 'payment_invalid';
  end if;
  if eff > current_date then
    raise exception 'date_in_future';
  end if;

  perform 1 from public.receivables where id = p_receivable for update;
  if not found then
    raise exception 'receivable_not_found';
  end if;
  if p_idem is not null then
    select id into pid from public.payments where idempotency_key = p_idem;
    if found then
      return pid;
    end if;
  end if;
  if public.payment_receivable_money_open(p_receivable) then
    raise exception 'receivable_money_exception_open';
  end if;

  select coalesce(sum(f.amount_cents), 0) into open_gateway from public.payment_refunds f
   where f.receivable_id = p_receivable
     and (f.state in ('requested', 'pending') or (f.state = 'succeeded' and f.payment_id is null));
  if p_amount > greatest(public.receivable_received(p_receivable) - public.receivable_due(p_receivable), 0) - open_gateway then
    raise exception 'refund_exceeds';
  end if;

  if exists (select 1 from public.payment_disputes d join public.payments dp on dp.id = d.payment_id
              where dp.receivable_id = p_receivable and d.state in ('needs_response', 'under_review', 'lost')) then
    raise exception 'refund_blocked_dispute';
  end if;

  if p_original is not null then
    select * into orig from public.payments where id = p_original;
    if not found or orig.kind <> 'receipt' or orig.receivable_id <> p_receivable
       or exists (select 1 from public.payments x where x.kind = 'reversal' and x.original_id = orig.id) then
      raise exception 'refund_original_invalid';
    end if;
    if orig.source = 'gateway' then
      raise exception 'gateway_payment_manual_blocked';
    end if;
    select coalesce(sum(x.amount_cents), 0) into refunded from public.payments x
     where x.kind = 'refund' and x.original_id = orig.id
       and not exists (select 1 from public.payments y where y.kind = 'reversal' and y.original_id = x.id);
    if p_amount > orig.amount_cents - refunded then
      raise exception 'refund_exceeds';
    end if;
  end if;

  select coalesce(sum(m.effect_cents), 0) into manual_net from public.payments m
   where m.receivable_id = p_receivable and m.source = 'manual';
  if p_amount > manual_net then
    raise exception 'gateway_payment_manual_blocked';
  end if;

  insert into public.payments
    (receivable_id, kind, method, amount_cents, effect_cents, effective_date, reason, original_id,
     batch_id, idempotency_key, recorded_by)
  values (p_receivable, 'refund', p_method, p_amount, -p_amount, eff, left(btrim(p_reason), 300), p_original,
          gen_random_uuid(), p_idem, auth.uid())
  returning id into pid;
  return pid;
end $$;

create or replace function public.payment_session_create(
  p_idempotency_key text,
  p_receivable uuid default null,
  p_order uuid default null,
  p_amount_cents bigint default null,
  p_allowed_methods text[] default '{}'::text[],
  p_provider text default 'stripe',
  p_expires_minutes int default 31,
  p_actor uuid default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_key text := btrim(coalesce(p_idempotency_key, ''));
  v_provider text := lower(btrim(coalesce(p_provider, '')));
  v_minutes int := coalesce(p_expires_minutes, 31);
  v_rid uuid;
  r public.receivables;
  s public.payment_sessions;
  v_old public.payment_sessions;
  v_methods text[];
  v_to_collect bigint;
  v_amount bigint;
  v_constraint text;
begin
  if char_length(v_key) not between 1 and 200 or v_provider !~ '^[a-z][a-z0-9_]{0,39}$'
     or v_minutes > 1440 or (p_receivable is null) = (p_order is null) then
    raise exception 'gateway_record_invalid';
  end if;
  if v_minutes < 31 then
    raise exception 'payment_invalid';
  end if;

  select coalesce(array_agg(distinct q.m order by q.m), '{}'::text[]) into v_methods
    from (select lower(btrim(x)) as m from unnest(coalesce(p_allowed_methods, '{}'::text[])) x) q
   where q.m is not null and q.m <> '';
  if cardinality(v_methods) > 20
     or exists (select 1 from unnest(v_methods) m where m !~ '^[a-z][a-z0-9_]{0,39}$') then
    raise exception 'gateway_record_invalid';
  end if;

  if p_order is not null then
    select id into v_rid from public.receivables where order_id = p_order;
  else
    v_rid := p_receivable;
  end if;
  select * into r from public.receivables where id = v_rid for update;
  if not found then
    raise exception 'receivable_not_found';
  end if;

  select * into s from public.payment_sessions where idempotency_key = v_key;
  if found then
    if s.receivable_id is distinct from r.id or s.provider <> v_provider
       or (p_amount_cents is not null and p_amount_cents <> s.amount_cents) then
      raise exception 'payment_session_idempotency_conflict';
    end if;
    return public.payment_session_json(s) || jsonb_build_object('created', false);
  end if;

  if public.payment_receivable_money_open(r.id) then
    raise exception 'payment_session_blocked_exception';
  end if;

  v_to_collect := greatest(public.receivable_due(r.id) - public.receivable_received(r.id), 0);
  v_amount := coalesce(p_amount_cents, v_to_collect);
  if v_amount <= 0 and p_amount_cents is not null then
    raise exception 'payment_invalid';
  end if;
  if v_amount <= 0 or v_amount > v_to_collect then
    raise exception 'payment_exceeds_balance';
  end if;

  select * into v_old from public.payment_sessions
   where kind = 'receivable' and receivable_id = r.id and state in ('created', 'open', 'processing')
   for update;
  if found then
    if v_old.state = 'processing' then
      raise exception 'payment_session_in_progress';
    end if;
    update public.payment_sessions set state = 'expired' where id = v_old.id;
  end if;

  begin
    insert into public.payment_sessions
      (provider, kind, receivable_id, order_id, amount_cents, currency, allowed_methods, expires_at,
       idempotency_key, created_by)
    values (v_provider, 'receivable', r.id, r.order_id, v_amount, r.currency, v_methods,
            now() + make_interval(mins => v_minutes), v_key, p_actor)
    returning * into s;
  exception when unique_violation then
    get stacked diagnostics v_constraint = constraint_name;
    if v_constraint = 'payment_sessions_idempotency_uniq' then
      raise exception 'payment_session_idempotency_conflict';
    end if;
    raise;
  end;

  if v_old.id is not null then
    update public.payment_sessions set superseded_by = s.id where id = v_old.id;
  end if;

  return public.payment_session_json(s)
         || jsonb_build_object('created', true, 'superseded_session_id', v_old.id,
                               'superseded_external_id', v_old.external_id);
end $$;

-- Reversing a manual receipt lowers the received total: it may not leave an open gateway refund above
-- received - due. The rest is the body of 20261202000100.
create or replace function public.reverse_payment(p_payment uuid, p_reason text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  orig public.payments;
  pid uuid;
  manual_net bigint;
  open_gateway bigint;
begin
  if not public.has_action('payments.delete') then
    raise exception 'forbidden';
  end if;
  if nullif(btrim(p_reason), '') is null then
    raise exception 'reason_required';
  end if;

  select * into orig from public.payments where id = p_payment;
  if not found or orig.kind = 'reversal' then
    raise exception 'payment_not_found';
  end if;
  if orig.source = 'gateway' then
    raise exception 'gateway_payment_manual_blocked';
  end if;
  perform 1 from public.receivables where id = orig.receivable_id for update;
  if exists (select 1 from public.payments x where x.kind = 'reversal' and x.original_id = orig.id) then
    raise exception 'already_reversed';
  end if;
  if public.payment_receivable_money_open(orig.receivable_id) then
    raise exception 'receivable_money_exception_open';
  end if;
  if orig.kind = 'receipt' then
    if public.receivable_received(orig.receivable_id) - orig.amount_cents < 0 then
      raise exception 'reverse_blocked';
    end if;
    select coalesce(sum(m.effect_cents), 0) into manual_net from public.payments m
     where m.receivable_id = orig.receivable_id and m.source = 'manual';
    if manual_net - orig.amount_cents < 0 then
      raise exception 'reverse_blocked';
    end if;
    if exists (select 1 from public.payments x
                where x.kind = 'refund' and x.original_id = orig.id
                  and not exists (select 1 from public.payments y where y.kind = 'reversal' and y.original_id = x.id)) then
      raise exception 'reverse_blocked';
    end if;
    select coalesce(sum(f.amount_cents), 0) into open_gateway from public.payment_refunds f
     where f.receivable_id = orig.receivable_id
       and (f.state in ('requested', 'pending') or (f.state = 'succeeded' and f.payment_id is null));
    if open_gateway > 0
       and open_gateway > greatest(public.receivable_received(orig.receivable_id) - orig.amount_cents
                                   - public.receivable_due(orig.receivable_id), 0) then
      raise exception 'reverse_blocked';
    end if;
  end if;

  insert into public.payments
    (receivable_id, kind, method, amount_cents, effect_cents, effective_date, reason, original_id, batch_id, recorded_by)
  values (orig.receivable_id, 'reversal', orig.method, orig.amount_cents, -orig.effect_cents, current_date,
          left(btrim(p_reason), 300), orig.id, gen_random_uuid(), auth.uid())
  returning id into pid;
  return pid;
end $$;

-- Grants ----------------------------------------------------------------------------------------------------

revoke all on function public.payment_exception_resolve(text, text)
  from public, anon, authenticated, service_role;
revoke all on function public.payment_refund_json(public.payment_refunds)
  from public, anon, authenticated, service_role;
revoke all on function public.payment_refund_ledger_post(uuid, text, bigint, text, uuid, uuid, uuid, text)
  from public, anon, authenticated, service_role;
revoke all on function public.payment_refund_settle(uuid, text, text, uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.gateway_event_wait_receipt(public.payment_gateway_events, text)
  from public, anon, authenticated, service_role;
revoke all on function public.gateway_event_refund(public.payment_gateway_events, bigint, text)
  from public, anon, authenticated, service_role;
revoke all on function public.gateway_event_charge_refunded(public.payment_gateway_events)
  from public, anon, authenticated, service_role;
revoke all on function public.gateway_event_dispute(public.payment_gateway_events, bigint, text)
  from public, anon, authenticated, service_role;

revoke all on function public.payment_refund_request(uuid, uuid, bigint, text, text, uuid)
  from public, anon, authenticated;
grant execute on function public.payment_refund_request(uuid, uuid, bigint, text, text, uuid) to service_role;
revoke all on function public.payment_dedupe_key(text) from public, anon, authenticated, service_role;
revoke all on function public.payment_receivable_money_open(uuid) from public, anon, authenticated, service_role;
revoke all on function public.payment_actor_has_action(uuid, text) from public, anon, authenticated, service_role;
revoke all on function public.payment_refund_confirm(uuid, text, text) from public, anon, authenticated;
grant execute on function public.payment_refund_confirm(uuid, text, text) to service_role;
