-- L33 (Phase 3, T3.7): checkout events in the gateway event path. Existing migrations are untouched. Nothing here is executed against a database yet.
--   * gateway_event_apply is redefined from its latest body (20261204000100): every previous branch is unchanged. A session of kind
--     'checkout' is now routed to gateway_event_checkout instead of the L19 'checkout_settle_unavailable' exception; receivable
--     sessions behave exactly as before.
--   * Resolution: the server-created session external_id (refs.sessionId) first; else the client_reference_id the server set
--     ('checkout_<payment_sessions.id>', refs.reference) for a session that has no external_id yet. Never a request body: the event
--     payload is rebuilt from a whitelist at ingest. A session found only by reference has no external_id yet: the event answers retry
--     (state failed with backoff) until shop_checkout_attach has run, then settles.
--   * payment.succeeded (paid, no_payment_required, async_payment_succeeded) -> shop_checkout_settle(checkout, session, facts) with
--     paymentRef = payment_intent id, amountCents/currency = amount_total/currency of the event, method/methodDetail = normalized
--     payment type, eventId = stored event uuid. settled -> processed (result checkout_settled or checkout_replayed, payment_id,
--     expired_sessions [{session_id, external_id}] for the caller to expire at the gateway). review -> processed with the exception
--     already opened by settle (result checkout_review, never an error); if settle could not open it, it is opened here, else retry.
--   * payment.processing (completed, async unpaid) -> session processing and checkout processing (only from created/open and
--     awaiting_payment); no order. payment.failed (async_payment_failed) -> session failed, and the checkout failed when no other live
--     session remains. session.expired -> session expired (created/open only), checkout expired when no other live session remains.
--     No state regresses: a late event leaves paid, review, failed, expired or succeeded rows as they are; a payment after expiry or
--     failure is decided by settle (late_payment exception, or review when the checkout cannot reach paid).
--   * An unknown session on payment.succeeded opens orphan_payment (processed); on other kinds the event is ignored (session_not_found).
--   * Lock order is checkout first, then session (as attach, begin and expire_due): gateway_event_checkout_lock resolves the session
--     without locking (gateway_event_peek_session, or the client_reference_id of a created session without external_id), locks the
--     checkout FOR UPDATE, locks the session and re-validates it (checkout match; reference path needs state created and no
--     external_id, so a failed or canceled unattached session is an orphan_payment, processed). Settle locks siblings in id order.
--   * An unattached session on payment.succeeded retries (state failed, sweep reprocesses with backoff) until the 8th attempt, then
--     opens settle_failed (reason session_not_attached) and the event is processed (result checkout_unattached): visible, not lost.
--     Other kinds on an unattached session are ignored.
--   * Sibling expiry is durable: gateway_expired_siblings lists expired sessions with an external_id whose checkout or receivable has
--     a succeeded session. It feeds the replayed branch of gateway_event_process and the sweep answer (last 30 minutes), so the
--     TypeScript callers (ingest, reprocess, gateway.sweep job) expire them at the gateway, best effort and idempotent.
--   * payment_session_expire_stale also expires the checkout when no live session is left (checkout locked first).
-- Reasons used (outcome fields, not raised): session_not_attached, exception_not_opened, checkout_not_found.

create function public.gateway_event_checkout_lock(ev public.payment_gateway_events) returns public.payment_sessions
language plpgsql security definer set search_path = public as $$
declare
  c_uuid constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  v_refid text := ev.payload #>> '{refs,reference,id}';
  v_peek uuid := public.gateway_event_peek_session(ev);
  v_cid uuid;
  v_by_ref boolean := false;
  s public.payment_sessions;
begin
  if v_peek is null and ev.payload #>> '{refs,reference,kind}' = 'checkout' and v_refid ~* c_uuid then
    select id into v_peek from public.payment_sessions
     where id = v_refid::uuid and kind = 'checkout' and provider = ev.provider
       and state = 'created' and external_id is null;
    v_by_ref := v_peek is not null;
  end if;
  if v_peek is null then
    return s;
  end if;
  select checkout_id into v_cid from public.payment_sessions where id = v_peek and kind = 'checkout';
  perform 1 from public.shop_checkouts where id = v_cid for update;
  if v_by_ref then
    s := public.payment_session_lock(v_peek);
    if s.id is null or s.state <> 'created' or s.external_id is not null or s.checkout_id is distinct from v_cid then
      select * into s from public.payment_sessions where false;
    end if;
    return s;
  end if;
  s := public.gateway_event_lock_session(ev);
  if s.id is not null and s.kind = 'checkout' and s.checkout_id is distinct from v_cid then
    select * into s from public.payment_sessions where false;
  end if;
  return s;
end $$;

create function public.gateway_expired_siblings(p_session uuid, p_since interval) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('session_id', z.id, 'external_id', z.external_id) order by z.id), '[]'::jsonb)
    from (
      select x.id, x.external_id
        from public.payment_sessions x
       where x.state = 'expired' and x.external_id is not null and x.updated_at > now() - p_since
         and exists (select 1 from public.payment_sessions p
                      where p.state = 'succeeded' and p.id <> x.id and p.kind = x.kind
                        and (p_session is null or p.id = p_session)
                        and ((p.checkout_id is not null and p.checkout_id = x.checkout_id)
                             or (p.receivable_id is not null and p.receivable_id = x.receivable_id)))
       order by x.id
       limit 100
    ) z
$$;

create function public.gateway_event_checkout(
  ev public.payment_gateway_events, s public.payment_sessions, p_kind text, p_amount bigint, p_currency text
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  c public.shop_checkouts;
  v_ref text := nullif(btrim(ev.payload #>> '{refs,paymentId}'), '');
  v_live boolean;
  v_facts jsonb;
  r jsonb;
  v_expired jsonb;
begin
  if s.external_id is null and p_kind <> 'payment.succeeded' then
    return public.gateway_event_outcome('ignored', 'session_not_attached', s.id, null);
  end if;
  if s.external_id is null and ev.attempts + 1 < 8 then
    return public.gateway_event_outcome('retry', 'session_not_attached', s.id, null);
  end if;
  if s.external_id is null then
    perform public.payment_exception_open('settle_failed', s.id, ev.id,
      'settle_failed:' || ev.provider || ':' || ev.event_id,
      jsonb_build_object('reason', 'session_not_attached', 'checkout_id', s.checkout_id, 'event_id', ev.id,
                         'payment_ref', v_ref, 'amount_cents', p_amount, 'currency', p_currency));
    return public.gateway_event_outcome('processed', null, s.id, null, 'checkout_unattached');
  end if;
  select * into c from public.shop_checkouts where id = s.checkout_id for update;
  if not found then
    return public.gateway_event_outcome('ignored', 'checkout_not_found', s.id, null);
  end if;

  if p_kind = 'payment.processing' then
    v_live := s.state in ('created', 'open');
    if v_live then
      update public.payment_sessions set state = 'processing' where id = s.id;
    end if;
    if v_live and c.state = 'awaiting_payment' then
      update public.shop_checkouts set state = 'processing' where id = c.id;
    end if;
    return public.gateway_event_outcome('processed', null, s.id, null, p_kind);
  end if;

  if p_kind = 'payment.failed' then
    v_live := s.state in ('created', 'open', 'processing');
    if v_live then
      update public.payment_sessions set state = 'failed' where id = s.id;
    end if;
    if v_live and c.state in ('created', 'awaiting_payment', 'processing') and c.order_id is null
       and not exists (select 1 from public.payment_sessions x
                        where x.checkout_id = c.id and x.kind = 'checkout' and x.state in ('created', 'open', 'processing')) then
      update public.shop_checkouts set state = 'failed' where id = c.id;
    end if;
    return public.gateway_event_outcome('processed', null, s.id, null, p_kind);
  end if;

  if p_kind = 'session.expired' then
    v_live := s.state in ('created', 'open');
    if v_live then
      update public.payment_sessions set state = 'expired' where id = s.id;
    end if;
    if v_live and c.state in ('created', 'awaiting_payment', 'processing') and c.order_id is null
       and not exists (select 1 from public.payment_sessions x
                        where x.checkout_id = c.id and x.kind = 'checkout' and x.state in ('created', 'open', 'processing')) then
      update public.shop_checkouts set state = 'expired' where id = c.id;
    end if;
    return public.gateway_event_outcome('processed', null, s.id, null, p_kind);
  end if;

  v_facts := jsonb_strip_nulls(jsonb_build_object(
    'paymentRef', v_ref, 'amountCents', p_amount, 'currency', p_currency,
    'method', ev.payload ->> 'method', 'methodDetail', ev.payload -> 'methodDetail', 'eventId', ev.id));
  r := public.shop_checkout_settle(c.id, s.id, v_facts);

  if r ->> 'status' = 'settled' then
    select coalesce(jsonb_agg(jsonb_build_object('session_id', e ->> 'sessionId', 'external_id', e ->> 'externalId')),
                    '[]'::jsonb)
      into v_expired
      from jsonb_array_elements(coalesce(r -> 'expiredSessions', '[]'::jsonb)) as t(e);
    return public.gateway_event_outcome(
             'processed', null, s.id, nullif(r ->> 'paymentId', '')::uuid,
             case when (r ->> 'replayed')::boolean then 'checkout_replayed' else 'checkout_settled' end)
           || jsonb_build_object('expired_sessions', v_expired);
  end if;

  if r ->> 'exceptionOpened' = 'false' then
    begin
      perform public.payment_exception_open('settle_failed', s.id, ev.id,
        'settle_failed:' || ev.provider || ':' || ev.event_id,
        jsonb_build_object('reason', r ->> 'reason', 'checkout_id', c.id, 'event_id', ev.id,
                           'payment_ref', v_ref, 'amount_cents', p_amount, 'currency', p_currency));
    exception when others then
      return public.gateway_event_outcome('retry', 'exception_not_opened', s.id, null);
    end;
  end if;
  return public.gateway_event_outcome('processed', null, s.id, null, 'checkout_review');
end $$;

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
    s := public.gateway_event_checkout_lock(ev);
    if s.id is null then
      return public.gateway_event_outcome('ignored', 'session_not_found', null, null);
    end if;
    if s.kind = 'checkout' then
      return public.gateway_event_checkout(ev, s, v_kind, v_amount, v_currency);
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
    s := public.gateway_event_checkout_lock(ev);
    v_ref := nullif(btrim(ev.payload #>> '{refs,paymentId}'), '');

    if s.id is null then
      perform public.payment_exception_open('orphan_payment', null, ev.id,
        'orphan_payment:' || ev.provider || ':' || coalesce(v_ref, ev.event_id),
        jsonb_build_object('session_ref', ev.payload #>> '{refs,sessionId}', 'payment_ref', v_ref,
                           'amount_cents', v_amount, 'currency', v_currency));
      return public.gateway_event_outcome('processed', null, null, null, 'orphan_payment');
    end if;
    if s.kind = 'checkout' then
      return public.gateway_event_checkout(ev, s, v_kind, v_amount, v_currency);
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

-- gateway_event_process, gateway_events_sweep and payment_session_expire_stale: latest bodies plus the changes above ------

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
                              'session_id', ev.session_id, 'payment_id', ev.payment_id,
                              'expired_sessions', case when ev.payment_id is not null and ev.session_id is not null
                                then public.gateway_expired_siblings(ev.session_id, interval '1 day') end);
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

create or replace function public.gateway_events_sweep(
  p_expected_livemode boolean,
  p_limit int default 10,
  p_older_than interval default interval '2 minutes',
  p_max_attempts int default 10
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  v_e public.payment_gateway_events;
  v_out jsonb;
  v_limit int;
  v_max int;
  v_picked int := 0;
  v_processed int := 0;
  v_ignored int := 0;
  v_failed int := 0;
  v_exhausted int := 0;
  v_stale jsonb;
begin
  if p_expected_livemode is null or p_limit is null or p_limit not between 1 and 100
     or p_older_than is null or p_older_than < interval '0 seconds' or p_older_than > interval '1 day'
     or p_max_attempts is null or p_max_attempts not between 1 and 100 then
    raise exception 'gateway_record_invalid';
  end if;
  if not pg_try_advisory_xact_lock(hashtextextended('gateway_events_sweep', 0)) then
    return jsonb_build_object('picked', 0, 'skipped', true);
  end if;
  v_limit := least(p_limit, 20);
  v_max := 10;

  for v_id in
    select e.id
      from public.payment_gateway_events e
     where (e.state = 'received' and e.received_at <= now() - p_older_than
            and (e.next_attempt_at is null or e.next_attempt_at <= now()))
        or (e.state = 'failed' and e.attempts < v_max
            and (e.next_attempt_at is null or e.next_attempt_at <= now()))
        or (e.state = 'processing' and e.received_at <= now() - p_older_than)
     order by e.received_at
     limit v_limit
     for update skip locked
  loop
    v_picked := v_picked + 1;
    begin
      v_out := public.gateway_event_process(v_id, p_expected_livemode);
    exception when others then
      v_out := jsonb_build_object('state', 'failed');
    end;
    if v_out ->> 'state' = 'processed' then
      v_processed := v_processed + 1;
    elsif v_out ->> 'state' = 'ignored' then
      v_ignored := v_ignored + 1;
    else
      v_failed := v_failed + 1;
    end if;
  end loop;

  begin
    for v_e in
      select e.* from public.payment_gateway_events e
       where e.state = 'failed' and e.attempts >= v_max
         and not exists (select 1 from public.payment_exceptions x where x.dedupe_key = 'event_exhausted:' || e.id)
       order by e.received_at
       limit 50
    loop
      v_exhausted := v_exhausted + 1;
      perform public.payment_exception_open('unknown_event', coalesce(v_e.session_id, public.gateway_event_peek_session(v_e)),
        v_e.id, 'event_exhausted:' || v_e.id,
        jsonb_build_object('reason', 'event_exhausted', 'provider', v_e.provider, 'event_id', v_e.event_id,
                           'type', v_e.type, 'attempts', v_e.attempts, 'last_error', left(coalesce(v_e.last_error, ''), 200)));
    end loop;
  exception when others then
    null;
  end;

  begin
    v_stale := public.payment_session_expire_stale();
  exception when others then
    v_stale := null;
  end;
  return jsonb_build_object('picked', v_picked, 'processed', v_processed, 'ignored', v_ignored,
                            'failed', v_failed, 'exhausted', v_exhausted, 'stale_sessions', v_stale,
                            'expired_sessions', public.gateway_expired_siblings(null, interval '30 minutes'));
end $$;

create or replace function public.payment_session_expire_stale(
  p_grace interval default interval '24 hours',
  p_limit int default 50
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  s public.payment_sessions;
  v_list jsonb := '[]'::jsonb;
begin
  if p_grace is null or p_grace < interval '1 hour' or p_grace > interval '30 days'
     or p_limit is null or p_limit not between 1 and 200 then
    raise exception 'gateway_record_invalid';
  end if;
  for v_id in
    select id from public.payment_sessions
     where state = 'processing' and expires_at <= now() - p_grace
     order by expires_at
     limit p_limit
  loop
    perform 1 from public.shop_checkouts
     where id = (select x.checkout_id from public.payment_sessions x where x.id = v_id) for update;
    s := public.payment_session_lock(v_id);
    if s.id is not null and s.state = 'processing' then
      update public.payment_sessions set state = 'expired' where id = s.id;
      update public.shop_checkouts set state = 'expired'
       where id = s.checkout_id and state in ('created', 'awaiting_payment', 'processing') and order_id is null
         and not exists (select 1 from public.payment_sessions y
                          where y.checkout_id = s.checkout_id and y.kind = 'checkout'
                            and y.state in ('created', 'open', 'processing'));
      perform public.payment_exception_open('unknown_event', s.id, null, 'stale_processing:' || s.id,
        jsonb_build_object('reason', 'processing_stale', 'session_id', s.id, 'receivable_id', s.receivable_id,
                           'amount_cents', s.amount_cents, 'currency', s.currency));
      v_list := v_list || jsonb_build_object('session_id', s.id, 'external_id', s.external_id);
    end if;
  end loop;
  return jsonb_build_object('expired', jsonb_array_length(v_list), 'sessions', v_list);
end $$;

revoke all on function public.gateway_event_checkout_lock(public.payment_gateway_events)
  from public, anon, authenticated, service_role;
revoke all on function public.gateway_event_checkout(public.payment_gateway_events, public.payment_sessions, text, bigint, text)
  from public, anon, authenticated, service_role;
revoke all on function public.gateway_event_apply(public.payment_gateway_events, boolean)
  from public, anon, authenticated, service_role;
revoke all on function public.gateway_expired_siblings(uuid, interval) from public, anon, authenticated, service_role;
