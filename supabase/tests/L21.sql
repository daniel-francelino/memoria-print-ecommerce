-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L21.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY)
-- Needs the migrations up to 20261205000100. Runs as the connecting (owner) role.
begin;

do $$
declare
  r jsonb;
  p jsonb;
begin
  r := public.gateway_event_ingest('Stripe', 'evt_l21_a', 'checkout.session.completed', false, jsonb_build_object(
    'kind', 'payment.succeeded',
    'refs', jsonb_build_object('sessionId', 'cs_1', 'paymentId', 'pi_1', 'email', 'ana@example.com'),
    'money', jsonb_build_object('amountCents', 5300, 'currency', 'eur'),
    'method', 'card',
    'methodDetail', jsonb_build_object('type', 'card', 'email', 'ana@example.com'),
    'raw', jsonb_build_object('customer_details', jsonb_build_object('email', 'ana@example.com')),
    'customer_details', jsonb_build_object('email', 'ana@example.com')));
  assert r ->> 'state' = 'received' and (r ->> 'duplicate')::boolean = false, 'first ingest';

  select payload into p from public.payment_gateway_events where id = (r ->> 'event_id')::uuid;
  assert p::text not like '%ana@example.com%' and p::text not like '%raw%' and p::text not like '%customer_details%',
    'payload has no PII or raw';
  assert p #>> '{money,currency}' = 'EUR' and p #>> '{refs,paymentId}' = 'pi_1' and p #>> '{methodDetail,type}' = 'card',
    'whitelisted fields kept';

  r := public.gateway_event_ingest('stripe', 'evt_l21_a', 'checkout.session.completed', false,
    jsonb_build_object('kind', 'ignored'));
  assert (r ->> 'duplicate')::boolean = true and r ->> 'state' = 'received', 'duplicate returns the stored row';
  assert (select payload ->> 'kind' from public.payment_gateway_events where provider = 'stripe' and event_id = 'evt_l21_a')
    = 'payment.succeeded', 'duplicate does not overwrite the payload';

  begin
    perform public.gateway_event_ingest('stripe', '', 't', false, '{}'::jsonb);
    raise exception 'expected gateway_record_invalid';
  exception when others then
    assert sqlerrm = 'gateway_record_invalid', 'empty event id is rejected';
  end;
  begin
    perform public.gateway_event_ingest('stripe', 'e', 't', null, '{}'::jsonb);
    raise exception 'expected gateway_record_invalid';
  exception when others then
    assert sqlerrm = 'gateway_record_invalid', 'null livemode is rejected';
  end;

  r := public.gateway_event_ingest('stripe', 'evt_l21_live', 'checkout.session.completed', true, jsonb_build_object(
    'kind', 'payment.succeeded', 'refs', jsonb_build_object('sessionId', 'cs_live', 'paymentId', 'pi_live'),
    'money', jsonb_build_object('amountCents', 100, 'currency', 'EUR')));
  r := public.gateway_event_process((r ->> 'event_id')::uuid, false);
  assert r ->> 'state' = 'ignored' and r ->> 'reason' = 'livemode_mismatch', 'other livemode is ignored by the SQL';
  assert exists (select 1 from public.payment_exceptions where kind = 'unknown_event'
                   and dedupe_key = 'livemode:stripe:evt_l21_live'), 'livemode mismatch opens the exception';

  assert has_function_privilege('service_role', 'public.gateway_event_ingest(text, text, text, boolean, jsonb)', 'execute')
    and not has_function_privilege('authenticated', 'public.gateway_event_ingest(text, text, text, boolean, jsonb)', 'execute')
    and not has_function_privilege('anon', 'public.gateway_event_ingest(text, text, text, boolean, jsonb)', 'execute'),
    'ingest is service_role only';
end $$;

rollback;
