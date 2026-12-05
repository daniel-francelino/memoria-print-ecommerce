-- Webhook inbox writer (L21, T2.6). service_role only (revoke from public, anon, authenticated).
-- The server verifies the provider signature first, then calls this function with the normalized event. The payload is
-- rebuilt here from a whitelist of the contract in 20261203000100 / 20261204000100, so the raw provider body (customer
-- e-mail, address) can never reach the table even if the caller sends it. Idempotent by (provider, event_id): a repeat
-- returns the stored row and state and never overwrites the payload.
-- Error codes raised: gateway_record_invalid.

create function public.gateway_event_payload_sanitize(p jsonb) returns jsonb
language sql immutable set search_path = public as $$
  with t as (
    select
      case when jsonb_typeof(p -> 'refs') = 'object' then p -> 'refs' else '{}'::jsonb end as refs,
      case when jsonb_typeof(p -> 'money') = 'object' then p -> 'money' else null end as money
  ), r as (
    select t.*,
      case when jsonb_typeof(t.refs -> 'reference') = 'object' then t.refs -> 'reference' else null end as ref
      from t
  )
  select jsonb_strip_nulls(jsonb_build_object(
    'kind', case when jsonb_typeof(p -> 'kind') = 'string' then left(p ->> 'kind', 40) end,
    'apiVersion', case when jsonb_typeof(p -> 'apiVersion') = 'string' then left(p ->> 'apiVersion', 40) end,
    'reason', case when jsonb_typeof(p -> 'reason') = 'string'
                   then left(regexp_replace(p ->> 'reason', '[^a-z0-9_.:-]', '', 'gi'), 100) end,
    'refs', (select jsonb_build_object(
        'sessionId', case when jsonb_typeof(r.refs -> 'sessionId') = 'string' then left(r.refs ->> 'sessionId', 200) end,
        'paymentId', case when jsonb_typeof(r.refs -> 'paymentId') = 'string' then left(r.refs ->> 'paymentId', 200) end,
        'chargeId', case when jsonb_typeof(r.refs -> 'chargeId') = 'string' then left(r.refs ->> 'chargeId', 200) end,
        'refundId', case when jsonb_typeof(r.refs -> 'refundId') = 'string' then left(r.refs ->> 'refundId', 200) end,
        'refundRowId', case when jsonb_typeof(r.refs -> 'refundRowId') = 'string'
                            then left(r.refs ->> 'refundRowId', 200) end,
        'disputeId', case when jsonb_typeof(r.refs -> 'disputeId') = 'string' then left(r.refs ->> 'disputeId', 200) end,
        'reference', case when r.ref is not null and r.ref ->> 'kind' in ('receivable', 'checkout')
                               and jsonb_typeof(r.ref -> 'id') = 'string'
                          then jsonb_build_object('kind', r.ref ->> 'kind', 'id', left(r.ref ->> 'id', 200)) end)
        from r),
    'money', (select case when r.money is not null
                          then jsonb_build_object(
                            'amountCents', case when jsonb_typeof(r.money -> 'amountCents') = 'number'
                                                 and (r.money ->> 'amountCents') ~ '^[0-9]{1,15}$'
                                                then (r.money ->> 'amountCents')::bigint end,
                            'currency', case when jsonb_typeof(r.money -> 'currency') = 'string'
                                             then left(upper(r.money ->> 'currency'), 10) end) end
                from r),
    'method', case when p ->> 'method' in ('card', 'mbway', 'transfer', 'other') then p ->> 'method' end,
    'methodDetail', public.payments_method_detail_sanitize(p -> 'methodDetail'),
    'objectStatus', case when jsonb_typeof(p -> 'objectStatus') = 'string' then left(p ->> 'objectStatus', 100) end,
    'refundedTotalCents', case when jsonb_typeof(p -> 'refundedTotalCents') = 'number'
                                and (p ->> 'refundedTotalCents') ~ '^[0-9]{1,15}$'
                               then (p ->> 'refundedTotalCents')::bigint end,
    'currency', case when jsonb_typeof(p -> 'currency') = 'string' then left(upper(p ->> 'currency'), 10) end))
$$;

create function public.gateway_event_ingest(
  p_provider text,
  p_event_id text,
  p_type text,
  p_livemode boolean,
  p_payload jsonb
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_provider text := lower(btrim(coalesce(p_provider, '')));
  v_event text := btrim(coalesce(p_event_id, ''));
  v_type text := btrim(coalesce(p_type, ''));
  v_id uuid;
  e public.payment_gateway_events;
begin
  if v_provider !~ '^[a-z][a-z0-9_]{0,39}$' or char_length(v_event) not between 1 and 200
     or char_length(v_type) not between 1 and 200 or p_livemode is null
     or jsonb_typeof(p_payload) is distinct from 'object' then
    raise exception 'gateway_record_invalid';
  end if;

  insert into public.payment_gateway_events (provider, event_id, type, livemode, payload)
  values (v_provider, v_event, v_type, p_livemode, public.gateway_event_payload_sanitize(p_payload))
  on conflict (provider, event_id) do nothing
  returning id into v_id;

  if v_id is not null then
    return jsonb_build_object('event_id', v_id, 'state', 'received', 'duplicate', false);
  end if;

  select * into e from public.payment_gateway_events where provider = v_provider and event_id = v_event;
  if not found then
    raise exception 'gateway_record_invalid';
  end if;
  return jsonb_build_object('event_id', e.id, 'state', e.state, 'duplicate', true);
end $$;

revoke all on function public.gateway_event_payload_sanitize(jsonb) from public, anon, authenticated, service_role;
revoke all on function public.gateway_event_ingest(text, text, text, boolean, jsonb)
  from public, anon, authenticated;
grant execute on function public.gateway_event_ingest(text, text, text, boolean, jsonb) to service_role;
