-- L56 (T4B.1 + T4B.2): print-provider webhook inbox and monotonic processor. Nothing here is executed against a database yet.
-- Every provider fact below (event types, status names, payload field names, dedupe by event id) is provisional [confirmar G10, G11,
-- G17, G18] until the Gelato sandbox confirms it. The route that calls these functions rejects unverifiable requests before any call.
--   * pod_status_map(provider, provider_state, internal_state, confirmed, rank_note): data, not code. Seeded for 'gelato' with the
--     proposed names (confirmed = false). An unknown provider state is stored and the event is ignored (reason unknown_status).
--     Read by pod.view; no role (service_role included) can write it: changes go through a migration.
--   * pod_events: webhook inbox, unique (provider, event_id), payload sanitized to a whitelist (no address, no e-mail, no name),
--     capped at 8 KB. state received|processing|processed|ignored|failed with attempts, next_attempt_at, last_error. Immutable identity,
--     no delete/truncate, forward-only state machine (same shape as payment_gateway_events). Read by pod.view; writes only through the
--     functions below (service_role has no table grant).
--   * pod_event_ingest(provider, event id, type, livemode, payload): service_role only. Inserts on conflict do nothing; a repeat returns
--     the stored row and state and never overwrites the payload.
--   * pod_event_process(event, expected livemode): service_role only. Locks the event, then (inside pod_event_apply) the order
--     (order_lock) and the pod_orders row, then pod_exceptions: same order as pod_shipment_record. Rules:
--       - livemode differs from the expected one: ignored (env_mismatch); unknown type, no status and no tracking, unknown status,
--         unknown order/external id, attempt superseded/canceled: ignored with the reason in last_error;
--       - the attempt is found by (provider, external_id), else by (provider, reference_id); a match by reference whose attempt has no
--         external id yet and is submitting parks the event as failed/retry (backoff) until pod_send_record lands; any other attempt
--         without external id, or with a different one, is ignored;
--       - tracking (carrier and code) is recorded FIRST through pod_shipment_record(source 'webhook', no version), so tracking on a
--         late event is still recorded; a new tracking on an attempt that cannot take it (delivered, failed, closed order, invalid
--         data) is skipped with the reason, never fails the event;
--       - status maps to submitted < accepted < printed < shipped < delivered: only a higher rank is applied (ranks may be skipped,
--         equal or lower is ignored as not_forward); from cancel_requested only printed, shipped or delivered apply (the cancel was
--         refused de facto; the guard alerts when a refund exists), accepted is ignored; the attempt state goes through pod_orders_guard;
--         a tracking that pod_shipment_record cannot take (state, closed order, invalid data, nothing left to ship) is skipped with a
--         tracking_skipped:<code> note and does not fail the event;
--       - failed/canceled apply only from submitted, accepted, printed, cancel_requested (canceled also from failed); from shipped or
--         delivered the state is left alone and a provider_failed exception is opened (once while one is open); a provider-initiated
--         cancel of submitted/accepted/printed also opens one;
--       - delivered also marks the shipped pod_shipments rows delivered (quantity_delivered of order items is NOT touched here).
--     A failure rolls the apply back, stores state failed with bounded backoff and answers state failed (the route still answers 2xx).
--   * pod_orders_guard is not redefined: its latest body (20270120000100) already allows every transition used here.
--   * Correction round: pod_events_due(limit) lists received (older than 1 minute) / failed events whose next_attempt_at has come
--     (attempts < 20) for the pod.events sweep job (pg_cron every 2 minutes); pod_event_process answers deferred (no work) for a failed
--     event still in backoff. An event on a failed/superseded/canceled attempt that carries provider progress (accepted..delivered or
--     tracking), or any event found by reference on such an attempt without external id, opens (or appends to) a provider_failed
--     exception noted provider_order_exists, so a resend cannot duplicate silently. An external-id-only event for an unknown order
--     younger than 1 hour parks as failed/retry (the send may not be recorded yet), then is ignored. submitted>delivered without any
--     shipment opens tracking_missing; pod_shipment_record (create or replace, diffed against 20270117000100) then accepts a webhook
--     tracking on a delivered attempt that has no shipped/delivered shipment yet and never moves a delivered attempt back to shipped;
--     apply marks the shipments delivered. A tracking whose url is invalid is recorded again without the url (tracking_url_dropped).
--     pod_event_exception_open appends to the already open provider_failed exception. A payload flag envUnverified (provider sent no
--     livemode) yields the note env_unverified on processed events.
-- Error codes: pod_event_invalid, pod_event_not_found (new).

create table public.pod_status_map (
  provider       text not null references public.pod_providers (code) on delete restrict,
  provider_state text not null check (provider_state ~ '^[a-z][a-z0-9_.:-]{0,59}$'),
  internal_state text not null check (internal_state in ('submitted', 'accepted', 'printed', 'shipped', 'delivered', 'failed', 'canceled')),
  confirmed      boolean not null default false,
  rank_note      text check (rank_note is null or char_length(rank_note) <= 200),
  primary key (provider, provider_state)
);

insert into public.pod_status_map (provider, provider_state, internal_state, rank_note) values
  ('gelato', 'created', 'submitted', 'provisional [confirmar G10]'),
  ('gelato', 'passed', 'accepted', 'provisional [confirmar G10]'),
  ('gelato', 'printed', 'printed', 'provisional [confirmar G10, G17]'),
  ('gelato', 'shipped', 'shipped', 'provisional [confirmar G10, G17]'),
  ('gelato', 'delivered', 'delivered', 'provisional [confirmar G10]'),
  ('gelato', 'failed', 'failed', 'provisional [confirmar G10]'),
  ('gelato', 'canceled', 'canceled', 'provisional [confirmar G10]');

create table public.pod_events (
  id              uuid primary key default gen_random_uuid(),
  provider        text not null references public.pod_providers (code) on delete restrict,
  event_id        text not null check (char_length(event_id) between 1 and 200),
  type            text not null check (char_length(type) between 1 and 200),
  livemode        boolean not null,
  payload         jsonb not null check (jsonb_typeof(payload) = 'object' and octet_length(payload::text) <= 8192),
  state           text not null default 'received' check (state in ('received', 'processing', 'processed', 'ignored', 'failed')),
  attempts        int not null default 0 check (attempts >= 0),
  next_attempt_at timestamptz,
  last_error      text check (last_error is null or char_length(last_error) <= 500),
  received_at     timestamptz not null default now(),
  processed_at    timestamptz,
  pod_order_id    uuid references public.pod_orders (id) on delete restrict,
  constraint pod_events_provider_event_uniq unique (provider, event_id),
  constraint pod_events_processed_check check ((state = 'processed' or state = 'ignored') = (processed_at is not null))
);
create index pod_events_queue_idx on public.pod_events (next_attempt_at, received_at)
  where state = 'received' or state = 'failed';
create index pod_events_pod_order_idx on public.pod_events (pod_order_id) where pod_order_id is not null;

create function public.pod_events_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_op = 'INSERT' then
    if new.state <> 'received' or new.attempts <> 0 or new.next_attempt_at is not null
       or new.last_error is not null or new.processed_at is not null or new.pod_order_id is not null then
      raise exception 'pod_event_invalid';
    end if;
    return new;
  end if;
  if new.id is distinct from old.id or new.provider is distinct from old.provider
     or new.event_id is distinct from old.event_id or new.type is distinct from old.type
     or new.livemode is distinct from old.livemode or new.received_at is distinct from old.received_at
     or new.payload is distinct from old.payload
     or (old.pod_order_id is not null and new.pod_order_id is distinct from old.pod_order_id)
     or (old.processed_at is not null and new.processed_at is distinct from old.processed_at)
     or new.attempts < old.attempts then
    raise exception 'shop_record_immutable';
  end if;
  if new.state <> old.state and not ((old.state || '>' || new.state) = any (array[
       'received>processing', 'received>ignored', 'processing>processed', 'processing>failed',
       'processing>ignored', 'failed>processing', 'failed>ignored'])) then
    raise exception 'pod_state_invalid';
  end if;
  return new;
end $$;

create trigger pod_events_guard_trg
  before insert or update on public.pod_events for each row execute function public.pod_events_guard();
create trigger pod_events_no_delete_trg
  before delete on public.pod_events for each row execute function public.shop_block_change();
create trigger pod_events_no_truncate_trg
  before truncate on public.pod_events for each statement execute function public.shop_block_change();

alter table public.pod_status_map enable row level security;
alter table public.pod_events enable row level security;
create policy "read pod status map" on public.pod_status_map for select to authenticated using (public.has_action('pod.view'));
create policy "read pod events" on public.pod_events for select to authenticated using (public.has_action('pod.view'));

revoke all on table public.pod_status_map, public.pod_events from public, anon, authenticated, service_role;
grant select on table public.pod_status_map, public.pod_events to authenticated;

create function public.pod_event_payload_sanitize(p jsonb) returns jsonb
language sql immutable set search_path = public as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'externalId', case when jsonb_typeof(p -> 'externalId') = 'string' then left(btrim(p ->> 'externalId'), 200) end,
    'orderReference', case when jsonb_typeof(p -> 'orderReference') = 'string' then left(btrim(p ->> 'orderReference'), 64) end,
    'status', case when jsonb_typeof(p -> 'status') = 'string'
                   then left(regexp_replace(lower(p ->> 'status'), '[^a-z0-9_.:-]', '', 'g'), 60) end,
    'occurredAt', case when jsonb_typeof(p -> 'occurredAt') = 'string' then left(btrim(p ->> 'occurredAt'), 40) end,
    'envUnverified', case when p -> 'envUnverified' = 'true'::jsonb then true end,
    'tracking', case when jsonb_typeof(p -> 'tracking') = 'object'
                     then jsonb_strip_nulls(jsonb_build_object(
                       'carrier', case when jsonb_typeof(p #> '{tracking,carrier}') = 'string'
                                       then left(btrim(p #>> '{tracking,carrier}'), 80) end,
                       'code', case when jsonb_typeof(p #> '{tracking,code}') = 'string'
                                    then left(btrim(p #>> '{tracking,code}'), 120) end,
                       'url', case when jsonb_typeof(p #> '{tracking,url}') = 'string'
                                   then left(btrim(p #>> '{tracking,url}'), 500) end)) end))
$$;

create function public.pod_event_outcome(p_outcome text, p_reason text, p_pod uuid) returns jsonb
language sql immutable set search_path = public as $$
  select jsonb_strip_nulls(jsonb_build_object('outcome', p_outcome, 'reason', p_reason, 'pod_order_id', p_pod))
$$;

create function public.pod_event_ingest(
  p_provider text, p_event_id text, p_type text, p_livemode boolean, p_payload jsonb
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_provider text := lower(btrim(coalesce(p_provider, '')));
  v_event text := btrim(coalesce(p_event_id, ''));
  v_type text := btrim(coalesce(p_type, ''));
  v_id uuid;
  e public.pod_events;
begin
  if v_provider !~ '^[a-z][a-z0-9_]{0,39}$' or char_length(v_event) not between 1 and 200
     or char_length(v_type) not between 1 and 200 or p_livemode is null
     or jsonb_typeof(p_payload) is distinct from 'object'
     or not exists (select 1 from public.pod_providers pp where pp.code = v_provider) then
    raise exception 'pod_event_invalid';
  end if;

  insert into public.pod_events (provider, event_id, type, livemode, payload)
  values (v_provider, v_event, v_type, p_livemode, public.pod_event_payload_sanitize(p_payload))
  on conflict (provider, event_id) do nothing
  returning id into v_id;

  if v_id is not null then
    return jsonb_build_object('event_id', v_id, 'state', 'received', 'duplicate', false);
  end if;
  select * into e from public.pod_events where provider = v_provider and event_id = v_event;
  if not found then
    raise exception 'pod_event_invalid';
  end if;
  return jsonb_build_object('event_id', e.id, 'state', e.state, 'duplicate', true);
end $$;

create function public.pod_event_exception_open(p_pod public.pod_orders, p_note text, p_text text) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  e public.pod_exceptions;
begin
  select * into e from public.pod_exceptions x
   where x.order_id = p_pod.order_id and x.kind = 'provider_failed' and x.state = 'open' for update;
  if found then
    if octet_length(e.action_log::text) + 600 <= 20000 then
      update public.pod_exceptions
         set action_log = e.action_log || jsonb_build_array(jsonb_build_object('at', now(), 'type', 'note', 'text', p_text))
       where id = e.id;
    end if;
    return false;
  end if;
  insert into public.pod_exceptions (order_id, pod_order_id, kind, note)
  values (p_pod.order_id, p_pod.id, 'provider_failed', p_note)
  returning * into e;
  update public.pod_exceptions
     set action_log = e.action_log || jsonb_build_array(jsonb_build_object('at', now(), 'type', 'opened', 'text', p_text))
   where id = e.id;
  return true;
end $$;

create function public.pod_event_apply(ev public.pod_events, p_expected_livemode boolean) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_ranks constant text[] := array['submitted', 'accepted', 'printed', 'shipped', 'delivered'];
  c_types constant text[] := array['order_status_updated', 'order_item_tracking_code_updated'];
  c_dead constant text[] := array['failed', 'superseded', 'canceled'];
  c_stops constant text[] := array[
    'submitted>failed', 'accepted>failed', 'printed>failed', 'cancel_requested>failed',
    'submitted>canceled', 'accepted>canceled', 'printed>canceled', 'cancel_requested>canceled', 'failed>canceled'];
  c_exists_text constant text :=
    'A Gelato tem ou produziu este pedido, mas o envio está marcado como falho, substituído ou cancelado. Não reenvie; confira no portal da Gelato.';
  v_ext text := nullif(btrim(coalesce(ev.payload ->> 'externalId', '')), '');
  v_ref text := nullif(btrim(coalesce(ev.payload ->> 'orderReference', '')), '');
  v_status text := nullif(btrim(coalesce(ev.payload ->> 'status', '')), '');
  v_carrier text := nullif(btrim(coalesce(ev.payload #>> '{tracking,carrier}', '')), '');
  v_code text := nullif(btrim(coalesce(ev.payload #>> '{tracking,code}', '')), '');
  v_url text := nullif(btrim(coalesce(ev.payload #>> '{tracking,url}', '')), '');
  v_target text;
  v_pod uuid;
  v_order uuid;
  v_from text;
  v_rank_from int;
  v_rank_to int;
  v_progress boolean;
  v_applied boolean := false;
  v_changed boolean := false;
  v_note text;
  v_rec jsonb;
  v_rows int;
  o public.orders;
  p public.pod_orders;
begin
  if ev.livemode is distinct from p_expected_livemode then
    return public.pod_event_outcome('ignored', 'env_mismatch', null);
  end if;
  if ev.type <> all (c_types) then
    return public.pod_event_outcome('ignored', 'unknown_type', null);
  end if;
  if v_status is null and (v_code is null or v_carrier is null) then
    return public.pod_event_outcome('ignored', 'no_content', null);
  end if;
  if v_status is not null then
    select m.internal_state into v_target
      from public.pod_status_map m where m.provider = ev.provider and m.provider_state = v_status;
    if v_target is null then
      return public.pod_event_outcome('ignored', 'unknown_status', null);
    end if;
  end if;

  if v_ext is not null then
    select po.id, po.order_id into v_pod, v_order
      from public.pod_orders po where po.provider = ev.provider and po.external_id = v_ext;
  end if;
  if v_pod is null and v_ref is not null then
    select po.id, po.order_id into v_pod, v_order
      from public.pod_orders po where po.provider = ev.provider and po.reference_id = v_ref;
  end if;
  if v_pod is null then
    if v_ext is not null and v_ref is null and ev.received_at > now() - interval '1 hour' then
      return public.pod_event_outcome('retry', 'unknown_order_pending', null);
    end if;
    return public.pod_event_outcome('ignored', 'unknown_order', null);
  end if;

  o := public.order_lock(v_order, null);
  select * into p from public.pod_orders where id = v_pod for update;
  v_progress := (v_code is not null and v_carrier is not null) or coalesce(v_target = any (c_ranks), false);

  if p.external_id is null then
    if p.state = 'submitting' then
      return public.pod_event_outcome('retry', 'pod_submitting', p.id);
    end if;
    if p.state = any (c_dead) then
      perform public.pod_event_exception_open(p, 'provider_order_exists', c_exists_text);
      return public.pod_event_outcome('processed', 'provider_order_exists', p.id);
    end if;
    return public.pod_event_outcome('ignored', 'external_id_unknown', p.id);
  end if;
  if v_ext is not null and p.external_id <> v_ext then
    return public.pod_event_outcome('ignored', 'external_id_mismatch', p.id);
  end if;
  if p.state in ('superseded', 'canceled') then
    if not v_progress then
      return public.pod_event_outcome('ignored', 'attempt_closed', p.id);
    end if;
    perform public.pod_event_exception_open(p, 'provider_order_exists', c_exists_text);
    return public.pod_event_outcome('processed', 'provider_order_exists', p.id);
  end if;

  if v_code is not null and v_carrier is not null then
    begin
      begin
        v_rec := public.pod_shipment_record(p.id, null, null, 'webhook', v_carrier, v_code, v_url, null);
      exception when others then
        if sqlerrm = 'pod_tracking_invalid' and v_url is not null then
          v_rec := public.pod_shipment_record(p.id, null, null, 'webhook', v_carrier, v_code, null, null);
          v_note := 'tracking_url_dropped';
        else
          raise;
        end if;
      end;
      if (v_rec ->> 'replay')::boolean is false then
        v_applied := true;
      end if;
    exception when others then
      if sqlerrm = any (array['pod_state_invalid', 'order_closed', 'pod_tracking_invalid', 'pod_shipment_items_invalid']) then
        v_note := 'tracking_skipped:' || sqlerrm;
      else
        raise;
      end if;
    end;
    select * into p from public.pod_orders where id = p.id;
  end if;

  if p.state = 'failed' and v_progress then
    perform public.pod_event_exception_open(p, 'provider_order_exists', c_exists_text);
    v_applied := true;
    v_note := coalesce(v_note, 'provider_order_exists');
  end if;

  if v_target in ('failed', 'canceled') then
    if p.state in ('shipped', 'delivered') then
      perform public.pod_event_exception_open(
        p, 'pod_provider_' || v_target || '_after_ship',
        case v_target
          when 'failed' then 'A Gelato informou falha depois do envio. O estado do pedido não mudou; confira com a Gelato.'
          else 'A Gelato informou cancelamento depois do envio. O estado do pedido não mudou; confira com a Gelato.'
        end);
      v_applied := true;
      v_note := coalesce(v_note, 'exception_opened');
    elsif (p.state || '>' || v_target) = any (c_stops) then
      v_from := p.state;
      update public.pod_orders
         set state = v_target, last_error = case v_target when 'failed' then 'pod_provider_failed' else 'pod_provider_canceled' end
       where id = p.id returning * into p;
      v_applied := true;
      if v_target = 'canceled' and v_from in ('submitted', 'accepted', 'printed') then
        perform public.pod_event_exception_open(
          p, 'pod_provider_canceled',
          'A Gelato cancelou o pedido sem pedido de cancelamento da equipe. Confira o pedido e o pagamento.');
      end if;
    end if;
  elsif v_target is not null then
    v_from := case when p.state = 'cancel_requested' then p.cancel_from_state else p.state end;
    v_rank_from := array_position(c_ranks, v_from);
    v_rank_to := array_position(c_ranks, v_target);
    if v_rank_from is not null and v_rank_to > v_rank_from
       and not (p.state = 'cancel_requested' and v_target = 'accepted') then
      update public.pod_orders set state = v_target, last_error = null where id = p.id returning * into p;
      v_applied := true;
      v_changed := true;
      if v_target = 'delivered' and not exists (
           select 1 from public.pod_shipments s where s.pod_order_id = p.id and s.state in ('shipped', 'delivered')) then
        perform public.pod_event_exception_open(
          p, 'tracking_missing',
          'A Gelato informou a entrega sem código de rastreio. Registre o rastreio quando a Gelato o enviar.');
        v_note := coalesce(v_note, 'tracking_missing');
      end if;
    end if;
  end if;

  if v_changed then
    perform public.order_refresh_status(o.id);
  end if;

  if p.state = 'delivered' then
    update public.pod_shipments set state = 'delivered', delivered_at = now()
     where pod_order_id = p.id and state = 'shipped';
    get diagnostics v_rows = row_count;
    v_applied := v_applied or v_rows > 0;
  end if;

  if v_applied then
    return public.pod_event_outcome(
      'processed', coalesce(v_note, case when ev.payload ->> 'envUnverified' = 'true' then 'env_unverified' end), p.id);
  end if;
  return public.pod_event_outcome('ignored', coalesce(v_note, 'not_forward'), p.id);
end $$;

create function public.pod_event_process(p_event uuid, p_expected_livemode boolean) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  ev public.pod_events;
  v_result jsonb;
  v_error text;
  v_failed boolean := false;
begin
  if p_event is null or p_expected_livemode is null then
    raise exception 'pod_event_invalid';
  end if;
  select * into ev from public.pod_events where id = p_event for update;
  if not found then
    raise exception 'pod_event_not_found';
  end if;
  if ev.state in ('processed', 'ignored') then
    return jsonb_build_object('state', ev.state, 'event_id', ev.id, 'replayed', true);
  end if;

  if ev.state = 'failed' and ev.next_attempt_at is not null and ev.next_attempt_at > now() then
    return jsonb_build_object('state', 'failed', 'event_id', ev.id, 'deferred', true);
  end if;

  update public.pod_events set state = 'processing', attempts = attempts + 1 where id = ev.id;

  begin
    v_result := public.pod_event_apply(ev, p_expected_livemode);
  exception when others then
    v_failed := true;
    v_error := left(sqlerrm, 500);
  end;

  if v_failed then
    update public.pod_events
       set state = 'failed', last_error = v_error,
           next_attempt_at = now() + make_interval(secs => least(3600, 30 * (1 << least(greatest(attempts - 1, 0), 7))))
     where id = ev.id;
    return jsonb_build_object('state', 'failed', 'event_id', ev.id, 'error', v_error);
  end if;

  if v_result ->> 'outcome' = 'retry' then
    update public.pod_events
       set state = 'failed', last_error = left(v_result ->> 'reason', 500),
           next_attempt_at = now() + make_interval(secs => least(3600, 30 * (1 << least(greatest(attempts - 1, 0), 7)))),
           pod_order_id = coalesce(pod_order_id, nullif(v_result ->> 'pod_order_id', '')::uuid)
     where id = ev.id;
    return jsonb_build_object('state', 'failed', 'event_id', ev.id, 'error', v_result ->> 'reason', 'retry', true);
  end if;

  update public.pod_events
     set state = v_result ->> 'outcome', processed_at = now(), next_attempt_at = null,
         last_error = left(v_result ->> 'reason', 500),
         pod_order_id = coalesce(pod_order_id, nullif(v_result ->> 'pod_order_id', '')::uuid)
   where id = ev.id;
  return jsonb_build_object('state', v_result ->> 'outcome', 'event_id', ev.id, 'replayed', false,
                            'reason', v_result ->> 'reason', 'pod_order_id', v_result -> 'pod_order_id');
end $$;

create function public.pod_events_due(p_limit int default 20) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(x.id order by x.received_at), '[]'::jsonb)
    from (select e.id, e.received_at from public.pod_events e
           where e.state in ('received', 'failed') and e.attempts < 20
             and (e.state = 'failed' or e.received_at < now() - interval '1 minute')
             and (e.next_attempt_at is null or e.next_attempt_at <= now())
           order by e.received_at limit least(greatest(coalesce(p_limit, 20), 1), 100)) x
$$;

create or replace function public.pod_shipment_record(
  p_pod_order uuid, p_version int, p_actor uuid, p_source text, p_carrier text, p_tracking_code text,
  p_tracking_url text default null, p_items jsonb default null
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_uuid constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  v_carrier text := nullif(btrim(coalesce(p_carrier, '')), '');
  v_code text := nullif(btrim(coalesce(p_tracking_code, '')), '');
  v_url text := nullif(btrim(coalesce(p_tracking_url, '')), '');
  v_order uuid;
  v_key text;
  v_fid uuid;
  v_replay boolean := false;
  v_matched int := 0;
  v_remaining int;
  v_qty int;
  v_elem jsonb;
  o public.orders;
  p public.pod_orders;
  s public.pod_shipments;
  line record;
begin
  if p_pod_order is null or p_source is null or p_source <> all (array['manual', 'webhook']) then
    raise exception 'pod_order_invalid';
  end if;
  if v_carrier is null or char_length(v_carrier) > 80 or v_code is null or char_length(v_code) > 120
     or (v_url is not null and (char_length(v_url) > 500
          or v_url !~ '^https://[A-Za-z0-9][A-Za-z0-9-]*(\.[A-Za-z0-9][A-Za-z0-9-]*)+(:[0-9]{1,5})?([/?#][^[:space:][:cntrl:]\\<>"]*)?$')) then
    raise exception 'pod_tracking_invalid';
  end if;
  if p_source = 'manual' and p_version is null then
    raise exception 'pod_order_invalid';
  end if;
  if p_source = 'manual' and (
       p_actor is null
       or not exists (
         select 1 from public.profiles pr
           join public.roles r on r.id = pr.role_id
          where pr.id = p_actor and pr.status = 'approved'
            and ((r.key = 'admin' and r.is_system)
                 or exists (select 1 from public.role_actions ra where ra.role_id = r.id and ra.action_key = 'pod.send')))) then
    raise exception 'pod_send_actor_invalid';
  end if;
  if p_items is not null then
    if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 50 then
      raise exception 'pod_shipment_items_invalid';
    end if;
    for v_elem in select * from jsonb_array_elements(p_items) loop
      if jsonb_typeof(v_elem) <> 'object' or coalesce(v_elem ->> 'itemId', '') !~ c_uuid
         or coalesce(v_elem ->> 'quantity', '') !~ '^[0-9]{1,6}$' or (v_elem ->> 'quantity')::int < 1 then
        raise exception 'pod_shipment_items_invalid';
      end if;
    end loop;
    if (select count(distinct e ->> 'itemId') from jsonb_array_elements(p_items) e) <> jsonb_array_length(p_items) then
      raise exception 'pod_shipment_items_invalid';
    end if;
  end if;

  select order_id into v_order from public.pod_orders where id = p_pod_order;
  if not found then
    raise exception 'pod_order_invalid';
  end if;
  o := public.order_lock(v_order, null);
  select * into p from public.pod_orders where id = p_pod_order for update;

  select * into s from public.pod_shipments
   where pod_order_id = p.id and carrier = v_carrier and tracking_code = v_code for update;
  if found then
    v_replay := true;
    if v_url is not null and s.tracking_url is distinct from v_url and s.state <> 'delivered' then
      update public.pod_shipments set tracking_url = v_url where id = s.id returning * into s;
    end if;
  else
    if p_version is not null and p.version <> p_version then
      raise exception 'version_conflict';
    end if;
    if p.state <> all (array['submitted', 'accepted', 'printed', 'shipped', 'cancel_requested'])
       and not (p_source = 'webhook' and p.state = 'delivered'
                and not exists (select 1 from public.pod_shipments x
                                 where x.pod_order_id = p.id and x.state in ('shipped', 'delivered'))) then
      raise exception 'pod_state_invalid';
    end if;
    if o.status in ('draft', 'cancelled', 'completed') then
      raise exception 'order_closed';
    end if;
    select * into s from public.pod_shipments where pod_order_id = p.id and state = 'pending' for update;
    if found then
      update public.pod_shipments
         set carrier = v_carrier, tracking_code = v_code, tracking_url = v_url, state = 'shipped', shipped_at = now()
       where id = s.id returning * into s;
    else
      insert into public.pod_shipments (pod_order_id, carrier, tracking_code, tracking_url, state, shipped_at, source, created_by)
      values (p.id, v_carrier, v_code, v_url, 'shipped', now(), p_source, p_actor)
      returning * into s;
    end if;
    if p.state not in ('shipped', 'delivered') then
      update public.pod_orders set state = 'shipped' where id = p.id returning * into p;
    end if;
  end if;

  v_key := 'pod_shipment:' || s.id::text;
  select id into v_fid from public.order_fulfillments where idempotency_key = v_key;
  if v_fid is null and not v_replay then
    for line in
      select oi.*, poi.quantity as pod_qty
        from public.pod_order_items poi
        join public.order_items oi on oi.id = poi.order_item_id and oi.order_id = poi.order_id
       where poi.pod_order_id = p.id and oi.supply = 'external'
       order by oi.line_no
         for update of oi
    loop
      v_remaining := least(line.pod_qty, line.quantity - line.quantity_cancelled) - line.quantity_shipped;
      v_qty := 0;
      if p_items is null then
        v_qty := greatest(v_remaining, 0);
      else
        select (e ->> 'quantity')::int into v_qty
          from jsonb_array_elements(p_items) e where e ->> 'itemId' = line.id::text;
        if found then
          v_matched := v_matched + 1;
          if v_qty > v_remaining then
            raise exception 'pod_shipment_items_invalid';
          end if;
        else
          v_qty := 0;
        end if;
      end if;
      if v_qty > 0 then
        if v_fid is null then
          insert into public.order_fulfillments (order_id, method, tracking, idempotency_key, created_by)
          values (o.id, 'shipping', v_code, v_key, p_actor)
          returning id into v_fid;
        end if;
        update public.order_items set quantity_shipped = quantity_shipped + v_qty where id = line.id;
        insert into public.order_fulfillment_items (fulfillment_id, order_item_id, quantity, movement_id)
        values (v_fid, line.id, v_qty, null);
      end if;
    end loop;
    if v_fid is null or (p_items is not null and v_matched <> jsonb_array_length(p_items)) then
      raise exception 'pod_shipment_items_invalid';
    end if;
    insert into public.order_status_log (order_id, action, from_status, to_status, reason, actor_id)
    values (o.id, 'shipped', o.status, o.status, left(v_carrier || ' ' || v_code, 300), p_actor);
    perform public.order_refresh_status(o.id);
  end if;

  perform public.pod_shipment_email(s.id);
  return jsonb_build_object('shipment_id', s.id, 'fulfillment_id', v_fid, 'state', p.state, 'version', p.version,
                            'replay', v_replay);
end $$;


do $$
begin
  create extension if not exists pg_cron;
  if exists (select 1 from cron.job where jobname = 'pod-events') then
    perform cron.unschedule('pod-events');
  end if;
  perform cron.schedule(
    'pod-events',
    '*/2 * * * *',
    $cmd$select public.jobs_enqueue('pod.events', 'pod.events:' || floor(extract(epoch from now()) / 120)::bigint::text)$cmd$
  );
exception when others then
  raise notice 'pg_cron unavailable (%): enqueue pod.events (2 min) another way.', sqlerrm;
end $$;

revoke all on function public.pod_events_guard() from public, anon, authenticated, service_role;
revoke all on function public.pod_event_payload_sanitize(jsonb) from public, anon, authenticated, service_role;
revoke all on function public.pod_event_outcome(text, text, uuid) from public, anon, authenticated, service_role;
revoke all on function public.pod_event_exception_open(public.pod_orders, text, text) from public, anon, authenticated, service_role;
revoke all on function public.pod_event_apply(public.pod_events, boolean) from public, anon, authenticated, service_role;
revoke all on function public.pod_event_ingest(text, text, text, boolean, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.pod_event_ingest(text, text, text, boolean, jsonb) to service_role;
revoke all on function public.pod_event_process(uuid, boolean) from public, anon, authenticated, service_role;
grant execute on function public.pod_event_process(uuid, boolean) to service_role;
revoke all on function public.pod_events_due(int) from public, anon, authenticated, service_role;
grant execute on function public.pod_events_due(int) to service_role;
revoke all on function public.pod_shipment_record(uuid, int, uuid, text, text, text, text, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.pod_shipment_record(uuid, int, uuid, text, text, text, text, jsonb) to service_role;
