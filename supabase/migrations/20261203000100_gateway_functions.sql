-- Gateway functions: payment sessions, gateway receipts and the event processor (L19, T2.5a).
-- Everything here runs only as service_role (revoke from public, anon, authenticated). Staff never call these:
-- the server checks the staff action first and then calls through the ServiceRpc allowlist.
--
-- Error codes raised here (mapped to Portuguese in the app):
--   gateway_record_invalid, receivable_not_found, payment_invalid, payment_exceeds_balance,
--   payment_session_not_found, payment_session_in_progress, payment_session_idempotency_conflict,
--   payment_session_blocked_exception, payment_session_not_attached, gateway_event_not_found,
--   refund_exceeds, refund_original_invalid.
--
-- Contract of payment_gateway_events.payload (written by the ingestion, L21): the normalized event, not the raw
-- provider body (the raw body can hold the customer's e-mail and address and must not be stored; this supersedes the
-- remark about the raw payload in the header of 20261202000100, which is never edited):
--   { "kind": "payment.succeeded" | "payment.processing" | "payment.failed" | "payment.attempt_failed"
--             | "session.expired" | "refund.updated" | "charge.refunded" | "dispute.opened"
--             | "dispute.updated" | "dispute.closed" | "ignored",
--     "reason": text (only with kind ignored; reduced to [a-z0-9_.:-], 100 characters),
--     "refs": { "sessionId": text, "paymentId": text, "reference": { "kind": "receivable" | "checkout", "id": text } },
--     "money": { "amountCents": integer, "currency": "EUR" },
--     "method": "card" | "mbway" | "transfer" | "other" (OPTIONAL, default card),
--     "methodDetail": { brand, country, funding, last4, network, type, wallet } (OPTIONAL, filtered) }
-- method and methodDetail are not part of NormalizedGatewayEvent today: the ingestion (L21) must produce them
-- (from the charge / payment method) or the receipt is recorded as card without detail.
-- payment.succeeded REQUIRES refs.paymentId (the provider's payment id is the external_ref of the receipt and the
-- key refunds and disputes use): without it nothing is recorded and an unknown_event exception is opened (F2).
-- reference.id of a receivable session is payment_sessions.id (client_reference_id on the provider side).
--
-- What the functions decide:
--   * payment_session_create: the server fixes the amount. It is the amount to collect of the receivable
--     (due - received); the caller may ask for less (a deposit), never more. Currency = the receivable's. The
--     session lives 31 minutes by default (DI-33: 30 minimum of the provider + 1 minute of margin); less is
--     payment_invalid. expires_at is the value the caller sends to the provider. An active session of the same
--     receivable is expired and superseded; one in processing blocks the new one. An open money exception
--     (amount_mismatch, currency_mismatch, orphan_payment, settle_failed, duplicate_charge, unknown_event) tied to a
--     session of the receivable blocks new sessions until staff resolves it (F1).
--   * payments_record_gateway: records a receipt with source = gateway, idempotent by (provider, external_ref).
--     A value or currency that does not match the session does NOT record money: it opens an exception and returns
--     the state. Money above the amount to collect, or a second confirmation of a session already paid, IS recorded
--     (DI-33) and opens duplicate_charge for staff; there is no automatic refund. After a receipt the other active
--     sessions of the receivable are expired (created/open; the caller expires them at the provider using the
--     returned expired_sessions) or, when processing, flagged by an exception. The receivable is locked before the
--     session (same order as payment_session_create).
--   * gateway_event_process: one transaction per event. The work runs in a subtransaction: a failure rolls the
--     effects back, marks the event failed with backoff and returns the state (it does not raise), so the caller can
--     always answer 2xx. Refund and dispute kinds are ignored with reason handled_by_l20: L20 redefines
--     gateway_event_apply (create or replace).
--   * gateway_events_sweep: a small batch (at most 20 events, each in its own subtransaction) of events left in
--     received (older than a threshold), processing (never committed by gateway_event_process, defensive) or failed
--     and due. One sweep at a time (advisory lock; another call returns skipped). It opens an exception, with the
--     session when it can be resolved (that arms the F1 block), for every event that exhausted its attempts (cap 10,
--     fixed here: p_max_attempts is only validated, never lowers it) and expires
--     sessions stuck in processing (payment_session_expire_stale). A production worker should prefer one
--     gateway_event_process call per event over a long sweep, which holds locks until it ends.
--
-- Also: R3 follow-ups of L18 (the gateway refund movement has its own ledger limit, F6), the dispute insert now
-- locks the receivable (B-d, M2) and payment_dispute_exposure measures refunds + disputes of a payment for L20.
-- Not done here (L20): reverse_payment counting open gateway refunds and refund_exceeds_after_adjustment (DI-31 c);
-- checkout sessions (checkout_id has no foreign key until the checkout table exists, L31).

create function public.payments_method_detail_sanitize(d jsonb) returns jsonb
language sql immutable as $$
  select nullif(coalesce((
    select jsonb_object_agg(e.key, e.value)
      from jsonb_each(case when jsonb_typeof(d) = 'object' then d else '{}'::jsonb end) e
     where e.key = any (array['brand', 'country', 'funding', 'last4', 'network', 'type', 'wallet'])
       and jsonb_typeof(e.value) = 'string'
       and char_length(e.value #>> '{}') between 1 and 40
       and regexp_replace(e.value #>> '{}', '[ ./_-]', '', 'g') !~ '[0-9]{12,}'
       and (e.key <> 'last4' or (e.value #>> '{}') ~ '^[0-9]{4}$')
       and (e.key <> 'country' or (e.value #>> '{}') ~ '^[A-Za-z]{2}$')
  ), '{}'::jsonb), '{}'::jsonb)
$$;

create function public.payment_exception_open(
  p_kind text, p_session uuid, p_event uuid, p_dedupe text, p_details jsonb
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
begin
  insert into public.payment_exceptions (kind, session_id, event_id, dedupe_key, details)
  values (p_kind, p_session, p_event, p_dedupe, coalesce(p_details, '{}'::jsonb))
  on conflict (dedupe_key) do nothing
  returning id into v_id;
  if v_id is null then
    select id into v_id from public.payment_exceptions where dedupe_key = p_dedupe;
  end if;
  return v_id;
end $$;

create function public.payment_session_json(s public.payment_sessions) returns jsonb
language sql stable as $$
  select jsonb_build_object(
    'session_id', s.id, 'state', s.state, 'provider', s.provider, 'external_id', s.external_id,
    'receivable_id', s.receivable_id, 'order_id', s.order_id, 'amount_cents', s.amount_cents,
    'currency', s.currency, 'allowed_methods', to_jsonb(s.allowed_methods), 'expires_at', s.expires_at)
$$;

create function public.payment_session_lock(p_session uuid) returns public.payment_sessions
language plpgsql security definer set search_path = public as $$
declare
  v_receivable uuid;
  s public.payment_sessions;
begin
  select receivable_id into v_receivable from public.payment_sessions where id = p_session;
  if v_receivable is not null then
    perform 1 from public.receivables where id = v_receivable for update;
  end if;
  select * into s from public.payment_sessions where id = p_session for update;
  return s;
end $$;

-- Sessions --------------------------------------------------------------------------------------------------

create function public.payment_session_create(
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

  if exists (select 1 from public.payment_exceptions e
               join public.payment_sessions x on x.id = e.session_id
              where x.receivable_id = r.id and e.state = 'open'
                and e.kind = any (array['amount_mismatch', 'currency_mismatch', 'orphan_payment', 'settle_failed',
                                        'duplicate_charge', 'unknown_event'])) then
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

create function public.payment_session_attach(
  p_session uuid,
  p_external_id text default null,
  p_url_hint text default null,
  p_failed boolean default false
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  s public.payment_sessions;
  v_ext text := btrim(coalesce(p_external_id, ''));
begin
  s := public.payment_session_lock(p_session);
  if s.id is null then
    raise exception 'payment_session_not_found';
  end if;

  if coalesce(p_failed, false) then
    if s.state = 'created' then
      update public.payment_sessions set state = 'failed' where id = s.id returning * into s;
    end if;
    return public.payment_session_json(s);
  end if;

  if char_length(v_ext) not between 1 and 200 or char_length(coalesce(p_url_hint, '')) > 200
     or (s.external_id is not null and s.external_id <> v_ext) then
    raise exception 'gateway_record_invalid';
  end if;

  if s.external_id is null or s.state = 'created' then
    update public.payment_sessions
       set external_id = v_ext, url_hint = coalesce(s.url_hint, nullif(p_url_hint, '')),
           state = case when s.state = 'created' then 'open' else s.state end
     where id = s.id
    returning * into s;
  end if;
  return public.payment_session_json(s);
end $$;

create function public.payment_session_expire_stale(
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
    s := public.payment_session_lock(v_id);
    if s.id is not null and s.state = 'processing' then
      update public.payment_sessions set state = 'expired' where id = s.id;
      perform public.payment_exception_open('unknown_event', s.id, null, 'stale_processing:' || s.id,
        jsonb_build_object('reason', 'processing_stale', 'session_id', s.id, 'receivable_id', s.receivable_id,
                           'amount_cents', s.amount_cents, 'currency', s.currency));
      v_list := v_list || jsonb_build_object('session_id', s.id, 'external_id', s.external_id);
    end if;
  end loop;
  return jsonb_build_object('expired', jsonb_array_length(v_list), 'sessions', v_list);
end $$;

-- Gateway receipts ------------------------------------------------------------------------------------------

create function public.payments_record_gateway(
  p_provider text,
  p_external_ref text,
  p_session uuid,
  p_amount_cents bigint,
  p_currency text,
  p_method text default 'card',
  p_method_detail jsonb default null,
  p_event uuid default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_provider text := lower(btrim(coalesce(p_provider, '')));
  v_ref text := btrim(coalesce(p_external_ref, ''));
  v_currency text := upper(btrim(coalesce(p_currency, '')));
  v_method text := coalesce(btrim(p_method), 'card');
  s public.payment_sessions;
  existing public.payments;
  sib public.payment_sessions;
  v_pid uuid;
  v_to_collect bigint;
  v_late boolean;
  v_dup text;
  v_details jsonb;
  v_expired jsonb := '[]'::jsonb;
begin
  if v_provider !~ '^[a-z][a-z0-9_]{0,39}$' or char_length(v_ref) not between 1 and 200 or p_session is null then
    raise exception 'gateway_record_invalid';
  end if;
  if v_method not in ('mbway', 'transfer', 'card', 'other') then
    raise exception 'payment_invalid';
  end if;

  s := public.payment_session_lock(p_session);
  if s.id is null then
    raise exception 'payment_session_not_found';
  end if;
  if s.kind <> 'receivable' or s.provider <> v_provider then
    raise exception 'gateway_record_invalid';
  end if;

  select * into existing from public.payments where provider = v_provider and external_ref = v_ref;
  if found then
    if existing.receivable_id <> s.receivable_id or existing.kind <> 'receipt' then
      raise exception 'gateway_record_invalid';
    end if;
    return jsonb_build_object('state', 'duplicate', 'payment_id', existing.id, 'session_id', s.id,
                              'receivable_id', s.receivable_id);
  end if;

  v_details := jsonb_build_object(
    'external_ref', v_ref, 'session_id', s.id, 'receivable_id', s.receivable_id,
    'expected_amount_cents', s.amount_cents, 'expected_currency', s.currency,
    'received_amount_cents', p_amount_cents, 'received_currency', nullif(v_currency, ''));

  if p_amount_cents is not null and v_currency <> s.currency then
    perform public.payment_exception_open('currency_mismatch', s.id, p_event,
      'currency_mismatch:' || v_provider || ':' || v_ref, v_details);
    return jsonb_build_object('state', 'currency_mismatch', 'payment_id', null, 'session_id', s.id,
                              'receivable_id', s.receivable_id);
  end if;
  if p_amount_cents is distinct from s.amount_cents then
    perform public.payment_exception_open('amount_mismatch', s.id, p_event,
      'amount_mismatch:' || v_provider || ':' || v_ref, v_details);
    return jsonb_build_object('state', 'amount_mismatch', 'payment_id', null, 'session_id', s.id,
                              'receivable_id', s.receivable_id);
  end if;

  if s.external_id is null and s.state = 'created' then
    raise exception 'payment_session_not_attached';
  end if;

  v_to_collect := greatest(public.receivable_due(s.receivable_id) - public.receivable_received(s.receivable_id), 0);
  if s.state = 'succeeded' then
    v_dup := 'session_succeeded';
  elsif p_amount_cents > v_to_collect then
    v_dup := 'exceeds_balance';
  end if;

  insert into public.payments
    (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, currency, source,
     provider, external_ref, method_detail)
  values (s.receivable_id, 'receipt', v_method, p_amount_cents, p_amount_cents, current_date,
          gen_random_uuid(), s.currency, 'gateway', v_provider, v_ref,
          public.payments_method_detail_sanitize(p_method_detail))
  on conflict (provider, external_ref) where external_ref is not null do nothing
  returning id into v_pid;
  if v_pid is null then
    select * into existing from public.payments where provider = v_provider and external_ref = v_ref;
    if existing.receivable_id <> s.receivable_id or existing.kind <> 'receipt' then
      raise exception 'gateway_record_invalid';
    end if;
    return jsonb_build_object('state', 'duplicate', 'payment_id', existing.id, 'session_id', s.id,
                              'receivable_id', s.receivable_id);
  end if;

  v_late := s.state in ('expired', 'failed', 'canceled');
  if s.external_id is not null and s.state in ('created', 'open', 'processing', 'expired') then
    update public.payment_sessions set state = 'succeeded' where id = s.id;
  end if;
  if v_late then
    perform public.payment_exception_open('late_payment', s.id, p_event,
      'late_payment:' || v_provider || ':' || v_ref, v_details || jsonb_build_object('session_state', s.state));
  end if;
  if v_dup is not null then
    perform public.payment_exception_open('duplicate_charge', s.id, p_event,
      'duplicate_charge:' || v_provider || ':' || v_ref,
      v_details || jsonb_build_object('reason', v_dup, 'to_collect_cents', v_to_collect, 'payment_id', v_pid));
  end if;

  for sib in
    select * from public.payment_sessions
     where kind = 'receivable' and receivable_id = s.receivable_id and id <> s.id
       and state in ('created', 'open', 'processing')
     order by created_at
  loop
    if sib.state = 'processing' then
      perform public.payment_exception_open('duplicate_charge', sib.id, p_event, 'duplicate_charge:session:' || sib.id,
        jsonb_build_object('reason', 'other_session_processing', 'session_id', sib.id, 'paid_session_id', s.id,
                           'payment_id', v_pid));
    else
      update public.payment_sessions set state = 'expired' where id = sib.id;
      v_expired := v_expired || jsonb_build_object('session_id', sib.id, 'external_id', sib.external_id);
    end if;
  end loop;

  if not exists (select 1 from public.installment_calc c
                  where c.receivable_id = s.receivable_id and c.due_date < current_date and c.paid_cents < c.amount_cents) then
    perform public.resolve_notifications('receivable', s.receivable_id, 'payment.overdue');
  end if;

  return jsonb_build_object('state', 'recorded', 'payment_id', v_pid, 'session_id', s.id,
                            'receivable_id', s.receivable_id, 'late', v_late,
                            'duplicate_charge', v_dup is not null, 'expired_sessions', v_expired);
end $$;

-- Event processing ------------------------------------------------------------------------------------------

create function public.gateway_event_outcome(
  p_outcome text, p_reason text, p_session uuid, p_payment uuid, p_result text default null
) returns jsonb
language sql immutable as $$
  select jsonb_build_object('outcome', p_outcome, 'reason', p_reason, 'session_id', p_session,
                            'payment_id', p_payment, 'result', p_result)
$$;

create function public.gateway_event_lock_session(ev public.payment_gateway_events) returns public.payment_sessions
language plpgsql security definer set search_path = public as $$
declare
  v_sid text := nullif(btrim(ev.payload #>> '{refs,sessionId}'), '');
  v_pi text := nullif(btrim(ev.payload #>> '{refs,paymentId}'), '');
  v_refkind text := ev.payload #>> '{refs,reference,kind}';
  v_refid text := ev.payload #>> '{refs,reference,id}';
  v_id uuid;
  s public.payment_sessions;
begin
  if v_sid is not null then
    select id into v_id from public.payment_sessions where provider = ev.provider and external_id = v_sid;
  end if;
  if v_id is null and v_refkind = 'receivable'
     and v_refid ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    select id into v_id from public.payment_sessions
     where id = v_refid::uuid and provider = ev.provider
       and (external_id is null or v_sid is null or external_id = v_sid);
  end if;
  if v_id is null and v_pi is not null then
    select e.session_id into v_id
      from public.payment_gateway_events e
      join public.payments p on p.id = e.payment_id
     where p.provider = ev.provider and p.external_ref = v_pi and e.session_id is not null
     limit 1;
  end if;
  if v_id is null then
    return s;
  end if;
  s := public.payment_session_lock(v_id);
  if s.id is not null and v_sid is not null and s.external_id is not null and s.external_id <> v_sid then
    select * into s from public.payment_sessions where false;
    return s;
  end if;
  if s.id is not null and s.external_id is null and v_sid is not null then
    update public.payment_sessions set external_id = v_sid where id = s.id returning * into s;
  end if;
  return s;
end $$;

create function public.gateway_event_apply(ev public.payment_gateway_events, p_livemode boolean) returns jsonb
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
    if v_kind = 'payment.succeeded' then
      perform public.payment_exception_open('unknown_event', null, ev.id,
        'livemode:' || ev.provider || ':' || ev.event_id,
        jsonb_build_object('reason', 'livemode_mismatch', 'session_ref', ev.payload #>> '{refs,sessionId}',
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
  if v_kind = any (array['refund.updated', 'charge.refunded', 'dispute.opened', 'dispute.updated', 'dispute.closed']) then
    return public.gateway_event_outcome('ignored', 'handled_by_l20', null, null);
  end if;
  if v_kind = 'ignored' then
    v_reason := left(regexp_replace(coalesce(ev.payload ->> 'reason', ''), '[^a-z0-9_.:-]', '', 'gi'), 100);
    return public.gateway_event_outcome('ignored', coalesce(nullif(v_reason, ''), 'unknown_type'), null, null);
  end if;
  return public.gateway_event_outcome('ignored', 'unknown_kind', null, null);
end $$;

create function public.gateway_event_process(p_event uuid, p_expected_livemode boolean) returns jsonb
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

create function public.gateway_event_peek_session(ev public.payment_gateway_events) returns uuid
language plpgsql stable security definer set search_path = public as $$
declare
  v_sid text := nullif(btrim(ev.payload #>> '{refs,sessionId}'), '');
  v_pi text := nullif(btrim(ev.payload #>> '{refs,paymentId}'), '');
  v_refkind text := ev.payload #>> '{refs,reference,kind}';
  v_refid text := ev.payload #>> '{refs,reference,id}';
  v_id uuid;
begin
  if v_sid is not null then
    select id into v_id from public.payment_sessions where provider = ev.provider and external_id = v_sid;
  end if;
  if v_id is null and v_refkind = 'receivable'
     and v_refid ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    select id into v_id from public.payment_sessions where id = v_refid::uuid and provider = ev.provider;
  end if;
  if v_id is null and v_pi is not null then
    select e.session_id into v_id
      from public.payment_gateway_events e
      join public.payments p on p.id = e.payment_id
     where p.provider = ev.provider and p.external_ref = v_pi and e.session_id is not null
     limit 1;
  end if;
  return v_id;
end $$;

create function public.gateway_events_sweep(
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
                            'failed', v_failed, 'exhausted', v_exhausted, 'stale_sessions', v_stale);
end $$;

create function public.payments_gateway_refund_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  orig public.payments;
  ledger bigint;
begin
  if new.original_id is null then
    raise exception 'refund_original_invalid';
  end if;
  perform 1 from public.receivables where id = new.receivable_id for update;
  select * into orig from public.payments where id = new.original_id;
  if not found or orig.kind <> 'receipt' or orig.source <> 'gateway' or orig.receivable_id <> new.receivable_id
     or orig.provider is distinct from new.provider or orig.currency <> new.currency
     or exists (select 1 from public.payments x where x.kind = 'reversal' and x.original_id = orig.id) then
    raise exception 'refund_original_invalid';
  end if;
  select coalesce(sum(x.amount_cents), 0) into ledger from public.payments x
   where x.kind = 'refund' and x.original_id = orig.id
     and not exists (select 1 from public.payments y where y.kind = 'reversal' and y.original_id = x.id);
  if new.amount_cents + ledger > orig.amount_cents
     or public.receivable_received(new.receivable_id) - new.amount_cents < 0 then
    raise exception 'refund_exceeds';
  end if;
  return new;
end $$;

create trigger payments_c_gateway_refund_trg
  before insert on public.payments
  for each row when (new.kind = 'refund' and new.source = 'gateway')
  execute function public.payments_gateway_refund_guard();

-- Disputes: the insert serializes with refunds on the receivable (B-d) --------------------------------------

create or replace function public.payment_disputes_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  p public.payments;
begin
  if tg_op = 'INSERT' then
    select * into p from public.payments where id = new.payment_id;
    if not found or p.kind <> 'receipt' or p.source <> 'gateway' or p.provider <> new.provider
       or new.amount_cents > p.amount_cents then
      raise exception 'gateway_record_invalid';
    end if;
    perform 1 from public.receivables where id = p.receivable_id for update;
    if p.currency <> new.currency then
      raise exception 'currency_mismatch';
    end if;
    new.version := 1;
    new.updated_at := new.created_at;
  else
    if new.id is distinct from old.id or new.provider is distinct from old.provider
       or new.external_id is distinct from old.external_id or new.payment_id is distinct from old.payment_id
       or new.amount_cents is distinct from old.amount_cents or new.currency is distinct from old.currency
       or new.reason is distinct from old.reason or new.opened_at is distinct from old.opened_at
       or new.created_at is distinct from old.created_at
       or (old.closed_at is not null and new.closed_at is distinct from old.closed_at) then
      raise exception 'gateway_record_immutable';
    end if;
    if new.state <> old.state and not ((old.state || '>' || new.state) = any (array[
         'needs_response>under_review', 'needs_response>won', 'needs_response>lost',
         'needs_response>closed', 'under_review>won', 'under_review>lost', 'under_review>closed'])) then
      raise exception 'payment_state_transition_invalid';
    end if;
    new.version := old.version + 1;
    new.updated_at := now();
  end if;
  return new;
end $$;

create function public.payment_dispute_exposure(p_payment uuid) returns bigint
language sql stable security definer set search_path = public as $$
  select (coalesce((select sum(d.amount_cents) from public.payment_disputes d
                    where d.payment_id = p_payment and d.state in ('needs_response', 'under_review', 'lost')), 0)
       + coalesce((select sum(f.amount_cents) from public.payment_refunds f
                    where f.original_payment_id = p_payment
                      and (f.state in ('requested', 'pending') or (f.state = 'succeeded' and f.payment_id is null))), 0)
       + coalesce((select sum(x.amount_cents) from public.payments x
                    where x.kind = 'refund' and x.original_id = p_payment
                      and not exists (select 1 from public.payments y where y.kind = 'reversal' and y.original_id = x.id)), 0))::bigint
$$;

-- Grants ----------------------------------------------------------------------------------------------------

revoke all on function public.payments_method_detail_sanitize(jsonb) from public, anon, authenticated;
revoke all on function public.payment_exception_open(text, uuid, uuid, text, jsonb)
  from public, anon, authenticated, service_role;
revoke all on function public.payment_session_json(public.payment_sessions)
  from public, anon, authenticated, service_role;
revoke all on function public.payment_session_lock(uuid) from public, anon, authenticated, service_role;
revoke all on function public.gateway_event_outcome(text, text, uuid, uuid, text)
  from public, anon, authenticated, service_role;
revoke all on function public.gateway_event_lock_session(public.payment_gateway_events)
  from public, anon, authenticated, service_role;
revoke all on function public.gateway_event_peek_session(public.payment_gateway_events)
  from public, anon, authenticated, service_role;
revoke all on function public.gateway_event_apply(public.payment_gateway_events, boolean)
  from public, anon, authenticated, service_role;
revoke all on function public.payments_gateway_refund_guard() from public, anon, authenticated;
revoke all on function public.payment_dispute_exposure(uuid) from public, anon, authenticated, service_role;

revoke all on function public.payment_session_create(text, uuid, uuid, bigint, text[], text, int, uuid)
  from public, anon, authenticated;
grant execute on function public.payment_session_create(text, uuid, uuid, bigint, text[], text, int, uuid)
  to service_role;
revoke all on function public.payment_session_attach(uuid, text, text, boolean) from public, anon, authenticated;
grant execute on function public.payment_session_attach(uuid, text, text, boolean) to service_role;
revoke all on function public.payment_session_expire_stale(interval, int) from public, anon, authenticated;
grant execute on function public.payment_session_expire_stale(interval, int) to service_role;
revoke all on function public.payments_record_gateway(text, text, uuid, bigint, text, text, jsonb, uuid)
  from public, anon, authenticated;
grant execute on function public.payments_record_gateway(text, text, uuid, bigint, text, text, jsonb, uuid)
  to service_role;
revoke all on function public.gateway_event_process(uuid, boolean) from public, anon, authenticated;
grant execute on function public.gateway_event_process(uuid, boolean) to service_role;
revoke all on function public.gateway_events_sweep(boolean, int, interval, int) from public, anon, authenticated;
grant execute on function public.gateway_events_sweep(boolean, int, interval, int) to service_role;
