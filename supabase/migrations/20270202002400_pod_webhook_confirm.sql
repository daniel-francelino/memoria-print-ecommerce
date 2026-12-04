-- S4 (Gelato webhook confirm + status vocabulary). Nothing here is executed against a database yet. Never apply to a remote DB.
-- Provider facts stay provisional [confirmar G10, G11, G17, G18]: the rows below are confirmed = false.
--   * H3: a webhook body is a hint, not proof. Events whose claim has a side effect (shipped, delivered, canceled, failed, or any
--     tracking code, which records a shipment and moves the attempt to shipped) are applied only after the server asked the provider
--     for the order (getOrder by the STORED external id) and recorded the answer on the event with pod_event_confirm. pod_event_apply
--     (redefined from 20270129000100) answers retry (event stays failed with backoff, attempts count, the existing alert sweep raises
--     at the failed-attempts threshold, the pod.events sweep retries up to 20 times) when the confirmation is missing, older than
--     15 minutes, for another external id, unknown to the status map, or does not cover the claim. Claim shipped or delivered is covered
--     when the confirmed state ranks the same or higher; claim failed or canceled only by the same state. A forged delivered for an order
--     the provider reports as printed is never applied. No attempt state moves backwards (unchanged rank rules).
--   * S4b: tracking-only claims use a 'tracking' claim, met when the confirmed order state is printed or higher (partial shipment:
--     the order-level state may lag the first shipment) [confirmar G10 partial shipment]; the stored external id must still match.
--     A failed or canceled status claim never adds a tracking claim and its tracking is skipped (tracking_skipped:status_claim).
--     draft/uploading never count as progress, so they open no provider_order_exists exception on dead attempts. pod_event_confirm_target
--     also returns fresh = true when the event already has a confirmation under 60 seconds old for the stored id, so redeliveries skip getOrder.
--   * pod_event_claims(event) and pod_event_claim_met(claim, confirmed): pure helpers, no grants.
--   * pod_event_confirm_target(event): service_role. Says whether the event needs confirmation and returns the stored external id and
--     reference of the attempt, so the caller never trusts ids from the body.
--   * pod_event_confirm(event, external id, provider state): service_role. Records confirmed_status, confirmed_external_id and
--     confirmed_at on an event still received or failed. Overwritable (a newer provider answer replaces an older one).
--   * M1: pod_status_map gains on_hold (internal state on_hold), in_production (accepted), draft and uploading (submitted); the last
--     three never move an attempt forward. on_hold opens a provider_failed exception noted pod_provider_on_hold on a live attempt and
--     changes no state. on_hold needs no confirmation (it only raises an alert). Statuses still unknown stay ignored (unknown_status).
--   * pod_events immutability: payload and identity remain frozen; only the three confirmed_* columns are new and writable by the
--     functions above (service_role has no table grant).
-- Error codes reused: pod_event_invalid, pod_event_not_found.

alter table public.pod_status_map drop constraint if exists pod_status_map_internal_state_check;
alter table public.pod_status_map add constraint pod_status_map_internal_state_check
  check (internal_state in ('submitted', 'accepted', 'printed', 'shipped', 'delivered', 'failed', 'canceled', 'on_hold'));

insert into public.pod_status_map (provider, provider_state, internal_state, rank_note) values
  ('gelato', 'on_hold', 'on_hold', 'provisional [confirmar G10]: opens an exception, no state change'),
  ('gelato', 'in_production', 'accepted', 'provisional [confirmar G10]: never moves an attempt forward past accepted'),
  ('gelato', 'draft', 'submitted', 'provisional [confirmar G10, G20]: no forward move'),
  ('gelato', 'uploading', 'submitted', 'provisional [confirmar G10]: no forward move')
on conflict (provider, provider_state) do nothing;

alter table public.pod_events
  add column confirmed_status text check (confirmed_status is null or confirmed_status ~ '^[a-z][a-z0-9_.:-]{0,59}$'),
  add column confirmed_external_id text check (confirmed_external_id is null or char_length(confirmed_external_id) between 1 and 200),
  add column confirmed_at timestamptz;
alter table public.pod_events add constraint pod_events_confirmed_check check (
  (confirmed_status is null) = (confirmed_at is null) and (confirmed_external_id is null) = (confirmed_at is null));

create function public.pod_event_claims(ev public.pod_events) returns text[]
language plpgsql stable set search_path = public, pg_temp as $$
declare
  v_status text := nullif(btrim(coalesce(ev.payload ->> 'status', '')), '');
  v_carrier text := nullif(btrim(coalesce(ev.payload #>> '{tracking,carrier}', '')), '');
  v_code text := nullif(btrim(coalesce(ev.payload #>> '{tracking,code}', '')), '');
  v_target text;
  v_claims text[] := '{}';
begin
  if v_status is not null then
    select m.internal_state into v_target
      from public.pod_status_map m where m.provider = ev.provider and m.provider_state = v_status;
  end if;
  if v_target = any (array['shipped', 'delivered', 'failed', 'canceled']) then
    v_claims := array[v_target];
  end if;
  if v_code is not null and v_carrier is not null
     and coalesce(v_target, '') <> all (array['delivered', 'failed', 'canceled'])
     and not ('shipped' = any (v_claims)) then
    v_claims := v_claims || 'tracking';
  end if;
  return v_claims;
end $$;

create function public.pod_event_claim_met(p_claim text, p_confirmed text) returns boolean
language sql immutable set search_path = public, pg_temp as $$
  select case
    when p_claim is null or p_confirmed is null then false
    when p_claim in ('failed', 'canceled') then p_confirmed = p_claim
    else coalesce(array_position(array['submitted', 'accepted', 'printed', 'shipped', 'delivered'], p_confirmed), 0)
         >= coalesce(array_position(array['submitted', 'accepted', 'printed', 'shipped', 'delivered'],
                                    case p_claim when 'tracking' then 'printed' else p_claim end), 2147483647)
  end
$$;

create function public.pod_event_confirm_target(p_event uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  ev public.pod_events;
  v_ext text;
  v_ref text;
  v_pod public.pod_orders;
  c_fresh constant interval := interval '60 seconds';
begin
  if p_event is null then
    raise exception 'pod_event_invalid';
  end if;
  select * into ev from public.pod_events where id = p_event;
  if not found then
    raise exception 'pod_event_not_found';
  end if;
  if ev.state not in ('received', 'failed') or cardinality(public.pod_event_claims(ev)) = 0 then
    return jsonb_build_object('required', false);
  end if;
  v_ext := nullif(btrim(coalesce(ev.payload ->> 'externalId', '')), '');
  v_ref := nullif(btrim(coalesce(ev.payload ->> 'orderReference', '')), '');
  if v_ext is not null then
    select * into v_pod from public.pod_orders po where po.provider = ev.provider and po.external_id = v_ext;
  end if;
  if v_pod.id is null and v_ref is not null then
    select * into v_pod from public.pod_orders po where po.provider = ev.provider and po.reference_id = v_ref;
  end if;
  return jsonb_strip_nulls(jsonb_build_object(
    'required', true, 'external_id', v_pod.external_id, 'reference_id', v_pod.reference_id,
    'fresh', ev.confirmed_at is not null and ev.confirmed_at > now() - c_fresh
             and ev.confirmed_external_id is not distinct from v_pod.external_id));
end $$;

create function public.pod_event_confirm(p_event uuid, p_external_id text, p_provider_state text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_ext text := btrim(coalesce(p_external_id, ''));
  v_state text := lower(btrim(coalesce(p_provider_state, '')));
  ev public.pod_events;
begin
  if p_event is null or char_length(v_ext) not between 1 and 200 or v_state !~ '^[a-z][a-z0-9_.:-]{0,59}$' then
    raise exception 'pod_event_invalid';
  end if;
  select * into ev from public.pod_events where id = p_event for update;
  if not found then
    raise exception 'pod_event_not_found';
  end if;
  if ev.state not in ('received', 'failed') then
    return jsonb_build_object('event_id', ev.id, 'confirmed', false);
  end if;
  update public.pod_events
     set confirmed_status = v_state, confirmed_external_id = v_ext, confirmed_at = now()
   where id = ev.id;
  return jsonb_build_object('event_id', ev.id, 'confirmed', true);
end $$;

create or replace function public.pod_event_apply(ev public.pod_events, p_expected_livemode boolean) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_ranks constant text[] := array['submitted', 'accepted', 'printed', 'shipped', 'delivered'];
  c_types constant text[] := array['order_status_updated', 'order_item_tracking_code_updated'];
  c_dead constant text[] := array['failed', 'superseded', 'canceled'];
  c_stops constant text[] := array[
    'submitted>failed', 'accepted>failed', 'printed>failed', 'cancel_requested>failed',
    'submitted>canceled', 'accepted>canceled', 'printed>canceled', 'cancel_requested>canceled', 'failed>canceled'];
  c_confirm_ttl constant interval := interval '15 minutes';
  c_live constant text[] := array['submitted', 'accepted', 'printed', 'shipped', 'cancel_requested'];
  c_draft constant text[] := array['draft', 'uploading'];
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
  v_claims text[];
  v_claim text;
  v_confirmed text;
  v_draft boolean;
  v_track_ok boolean;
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
  v_draft := coalesce(v_status = any (c_draft), false);
  v_progress := (v_code is not null and v_carrier is not null)
    or (coalesce(v_target = any (c_ranks), false) and not v_draft);
  v_track_ok := coalesce(v_target, '') <> all (array['failed', 'canceled']);

  if p.external_id is null then
    if p.state = 'submitting' then
      return public.pod_event_outcome('retry', 'pod_submitting', p.id);
    end if;
    if p.state = any (c_dead) and not v_draft then
      perform public.pod_event_exception_open(p, 'provider_order_exists', c_exists_text);
      return public.pod_event_outcome('processed', 'provider_order_exists', p.id);
    end if;
    return public.pod_event_outcome('ignored', 'external_id_unknown', p.id);
  end if;
  if v_ext is not null and p.external_id <> v_ext then
    return public.pod_event_outcome('ignored', 'external_id_mismatch', p.id);
  end if;
  if p.state = 'superseded' and exists (select 1 from public.pod_reprints rp where rp.previous_pod_order_id = p.id) then
    return public.pod_event_outcome('ignored', 'not_forward', p.id);
  end if;
  if p.state in ('superseded', 'canceled') then
    if not v_progress then
      return public.pod_event_outcome('ignored', 'attempt_closed', p.id);
    end if;
    perform public.pod_event_exception_open(p, 'provider_order_exists', c_exists_text);
    return public.pod_event_outcome('processed', 'provider_order_exists', p.id);
  end if;

  v_claims := public.pod_event_claims(ev);
  if cardinality(v_claims) > 0 then
    if ev.confirmed_at is null or ev.confirmed_at < now() - c_confirm_ttl then
      return public.pod_event_outcome('retry', 'confirmation_pending', p.id);
    end if;
    if ev.confirmed_external_id is distinct from p.external_id then
      return public.pod_event_outcome('retry', 'confirmation_mismatch', p.id);
    end if;
    select m.internal_state into v_confirmed
      from public.pod_status_map m where m.provider = ev.provider and m.provider_state = ev.confirmed_status;
    if v_confirmed is null then
      return public.pod_event_outcome('retry', 'confirmation_unknown', p.id);
    end if;
    foreach v_claim in array v_claims loop
      if not public.pod_event_claim_met(v_claim, v_confirmed) then
        return public.pod_event_outcome('retry', 'confirmation_mismatch', p.id);
      end if;
    end loop;
  end if;

  if v_code is not null and v_carrier is not null and not v_track_ok then
    v_note := 'tracking_skipped:status_claim';
  elsif v_code is not null and v_carrier is not null then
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
  elsif v_target = 'on_hold' then
    if p.state = any (c_live) then
      perform public.pod_event_exception_open(
        p, 'pod_provider_on_hold',
        'A Gelato colocou o pedido em espera. O estado do pedido não mudou; confira com a Gelato.');
      v_applied := true;
      v_note := coalesce(v_note, 'on_hold');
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
      if v_target = 'delivered' and p.reason <> 'reprint' and not exists (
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

revoke all on function public.pod_event_claims(public.pod_events) from public, anon, authenticated, service_role;
revoke all on function public.pod_event_claim_met(text, text) from public, anon, authenticated, service_role;
revoke all on function public.pod_event_apply(public.pod_events, boolean) from public, anon, authenticated, service_role;
revoke all on function public.pod_event_confirm_target(uuid) from public, anon, authenticated, service_role;
grant execute on function public.pod_event_confirm_target(uuid) to service_role;
revoke all on function public.pod_event_confirm(uuid, text, text) from public, anon, authenticated, service_role;
grant execute on function public.pod_event_confirm(uuid, text, text) to service_role;
