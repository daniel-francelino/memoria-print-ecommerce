-- WP8 (Gelato store-product webhook, D10). Nothing here is executed against a database yet. Never apply to a remote DB.
-- Authenticity of store events is [confirm]: the route reuses the shared-secret header check; the Gelato portal must be able to send it.
--   * The webhook body is a trigger, not truth. The server re-reads Get product (or sees 404) and records that observation on the
--     event (pod_store_event_observe); the processor applies only that observation, never the body.
--   * pod_events payload whitelist gains storeProductId and storeId (id patterns only). pod_events gains store_observation and
--     store_observed_at (writable by the service function only; payload and identity stay frozen by pod_events_guard).
--   * pod_event_confirm_target (redefined from 20270202002400, order branch unchanged) answers a store branch for store_product_*
--     events so the existing confirm step can observe them without extra calls for order events.
--   * pod_event_process (redefined from 20270124000100, same body) dispatches store_product_* types to pod_store_event_process;
--     order events still go to pod_event_apply untouched.
--   * pod_store_remote_apply: the transition logic of pod_store_record_remote moved out unchanged so the webhook (service role, no
--     auth.uid()) and the authenticated path share the single place where an observation enters. pod_store_record_remote keeps its
--     signature, permission check and version lock, then calls it.
--   * pod_store_webhook_apply / pod_store_event_process: internal (no direct grant). Rules: found by gelato id -> apply observation
--     (never backward, older ignored); Get 404 -> delete evidence (any live state -> deleting -> deleted, links retired);
--     not found by id -> correlation tag: a creating row with an active lease retries, a create_unknown row (or expired lease) is
--     adopted as draft with variants matched by expected product uid, a foreign product is ignored. Nothing is created from a
--     store product the ERP does not manage.
--   * Out-of-band delete retires the mapped links and an out-of-band disconnect sets verified links to draft directly (service role
--     has no pod.link action); the active-price gate of pod_set_link_status is deliberately not applied: the supply is gone.
-- Error codes reused: pod_event_invalid, pod_event_not_found, setting_invalid, store_state_invalid, forbidden.

alter table public.pod_events
  add column store_observation jsonb
    check (store_observation is null or (jsonb_typeof(store_observation) = 'object' and octet_length(store_observation::text) <= 32768)),
  add column store_observed_at timestamptz;
alter table public.pod_events add constraint pod_events_store_observed_check check (
  (store_observation is null) = (store_observed_at is null));

create or replace function public.pod_event_payload_sanitize(p jsonb) returns jsonb
language sql immutable set search_path = public as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'externalId', case when jsonb_typeof(p -> 'externalId') = 'string' then left(btrim(p ->> 'externalId'), 200) end,
    'orderReference', case when jsonb_typeof(p -> 'orderReference') = 'string' then left(btrim(p ->> 'orderReference'), 64) end,
    'storeProductId', case when jsonb_typeof(p -> 'storeProductId') = 'string' and (p ->> 'storeProductId') ~ '^[A-Za-z0-9_-]{1,100}$'
                           then p ->> 'storeProductId' end,
    'storeId', case when jsonb_typeof(p -> 'storeId') = 'string' and (p ->> 'storeId') ~ '^[A-Za-z0-9_-]{1,100}$'
                    then p ->> 'storeId' end,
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

create or replace function public.pod_event_confirm_target(p_event uuid) returns jsonb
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
  if ev.type = any (array['store_product_created', 'store_product_updated', 'store_product_deleted']) then
    if ev.state not in ('received', 'failed') then
      return jsonb_build_object('required', false);
    end if;
    return jsonb_strip_nulls(jsonb_build_object(
      'required', false,
      'store', jsonb_build_object(
        'product_id', nullif(btrim(coalesce(ev.payload ->> 'storeProductId', '')), ''),
        'store_id', nullif(btrim(coalesce(ev.payload ->> 'storeId', '')), ''),
        'adoptable', exists (
          select 1 from public.pod_store_products sp
           where sp.provider = ev.provider and sp.gelato_product_id is null and sp.state in ('creating', 'create_unknown')),
        'fresh', ev.store_observed_at is not null and ev.store_observed_at > now() - c_fresh)));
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

create function public.pod_store_event_observe(p_event uuid, p_observation jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  ev public.pod_events;
begin
  if p_event is null or jsonb_typeof(p_observation) is distinct from 'object'
     or coalesce(p_observation ->> 'kind', '') <> all (array['found', 'not_found', 'store_mismatch'])
     or octet_length(p_observation::text) > 32768 then
    raise exception 'pod_event_invalid';
  end if;
  select * into ev from public.pod_events where id = p_event for update;
  if not found then
    raise exception 'pod_event_not_found';
  end if;
  if ev.state not in ('received', 'failed') or left(ev.type, 14) <> 'store_product_' then
    return jsonb_build_object('event_id', ev.id, 'recorded', false);
  end if;
  update public.pod_events set store_observation = p_observation, store_observed_at = now() where id = ev.id;
  return jsonb_build_object('event_id', ev.id, 'recorded', true);
end $$;

create function public.pod_store_remote_apply(
  p_row public.pod_store_products, p_gelato_status text, p_error_code text, p_variants jsonb,
  p_observed_at timestamptz, p_source text, p_advance boolean
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r public.pod_store_products := p_row;
  v_status text := nullif(btrim(coalesce(p_gelato_status, '')), '');
  v_error text := nullif(btrim(coalesce(p_error_code, '')), '');
  v_observed timestamptz := least(coalesce(p_observed_at, now()), now());
  v_variants jsonb := coalesce(p_variants, '[]'::jsonb);
  v_elem jsonb;
  v_conn text;
  v_target text;
  v_to text;
  v_drift boolean := false;
  v_all_off boolean;
  v_action text;
  v_clear boolean;
  v_gid text;
  v_fill int;
  sv public.pod_store_variants;
begin
  if p_source is null or p_source not in ('refresh', 'webhook', 'reconcile', 'action')
     or (v_status is not null and v_status !~ '^[a-z0-9_.:-]{1,60}$')
     or (v_error is not null and v_error !~ '^[A-Za-z0-9_.:-]{1,80}$')
     or jsonb_typeof(v_variants) <> 'array' then
    raise exception 'setting_invalid';
  end if;
  if r.state in ('creating', 'create_unknown', 'create_failed', 'deleted') then
    raise exception 'store_state_invalid';
  end if;
  if r.last_observed_at is not null and v_observed < r.last_observed_at then
    return jsonb_build_object('ignored', true, 'state', r.state, 'version', r.version);
  end if;

  for v_elem in select * from jsonb_array_elements(v_variants) loop
    if jsonb_typeof(v_elem) <> 'object' then
      raise exception 'setting_invalid';
    end if;
    perform 1 from public.pod_store_variants x
     where x.store_product_id = r.id
       and x.gelato_variant_id = nullif(btrim(coalesce(v_elem ->> 'gelatoVariantId', '')), '')
       and nullif(btrim(coalesce(v_elem ->> 'productUid', '')), '') is not null
       and btrim(v_elem ->> 'productUid') <> x.expected_product_uid;
    if found then
      update public.pod_store_products
         set last_error_code = 'store_uid_mismatch', last_observed_at = v_observed, updated_at = now()
       where id = r.id;
      perform public.pod_store_log(r.id, case p_source when 'action' then 'refresh' else p_source end,
                                   r.state, r.state, 'failed', 'store_uid_mismatch', null, v_status);
      return jsonb_build_object('ok', false, 'code', 'store_uid_mismatch', 'state', r.state, 'version', r.version);
    end if;
  end loop;

  for v_elem in select * from jsonb_array_elements(v_variants) loop
    select * into sv from public.pod_store_variants
     where store_product_id = r.id and gelato_variant_id = nullif(btrim(coalesce(v_elem ->> 'gelatoVariantId', '')), '');
    if not found then
      v_gid := nullif(btrim(coalesce(v_elem ->> 'gelatoVariantId', '')), '');
      if v_gid is null or nullif(btrim(coalesce(v_elem ->> 'productUid', '')), '') is null then
        continue;
      end if;
      select count(*) into v_fill from public.pod_store_variants
       where store_product_id = r.id and gelato_variant_id is null
         and expected_product_uid = btrim(v_elem ->> 'productUid');
      if v_fill <> 1 then
        continue;
      end if;
      select * into sv from public.pod_store_variants
       where store_product_id = r.id and gelato_variant_id is null
         and expected_product_uid = btrim(v_elem ->> 'productUid');
      update public.pod_store_variants
         set gelato_variant_id = v_gid, product_uid = expected_product_uid, version = version + 1, updated_at = now()
       where id = sv.id;
    end if;
    v_conn := coalesce(nullif(btrim(coalesce(v_elem ->> 'connectionStatus', '')), ''), 'unknown');
    if v_conn not in ('created', 'connected', 'not_connected', 'ignored', 'unknown') then
      v_conn := 'unknown';
    end if;
    update public.pod_store_variants
       set connection_status = v_conn, version = version + 1, updated_at = now()
     where id = sv.id and connection_status is distinct from v_conn;
  end loop;

  select bool_and(connection_status = 'not_connected') into v_all_off
    from public.pod_store_variants where store_product_id = r.id;

  v_target := public.pod_store_status_state(v_status);
  if coalesce(v_all_off, false) and r.op is distinct from 'publish'
     and (r.state in ('publishing', 'active') or (r.op = 'disconnect' and r.state in ('draft', 'publish_failed'))) then
    v_target := 'disconnected';
  end if;
  if r.state = 'deleting' then
    v_target := null;
  end if;
  if not p_advance and r.op is distinct from 'publish' and v_target in ('publishing', 'active')
     and r.state in ('draft', 'publish_failed', 'disconnected') then
    v_target := null;
  end if;

  v_to := r.state;
  if v_target is not null and v_target <> r.state then
    if public.pod_store_transition_ok(r.state, v_target) then
      v_to := v_target;
    elsif not (v_target = 'draft' or (v_target = 'publishing' and r.state = 'active')) then
      v_drift := true;
    end if;
  end if;

  if v_to = 'disconnected' and r.state <> 'disconnected' then
    perform public.pod_store_links_set(r.id, 'draft');
  end if;

  v_clear := r.op is not null and (
    (r.op = 'publish' and v_to in ('publishing', 'active', 'publish_failed'))
    or (r.op = 'disconnect' and v_to = 'disconnected')
    or (r.op = 'update' and p_source = 'action'));

  update public.pod_store_products
     set state = v_to,
         gelato_status = coalesce(v_status, gelato_status),
         last_observed_at = v_observed,
         last_webhook_at = case when p_source = 'webhook' then now() else last_webhook_at end,
         remote_missing = false,
         last_error_code = case
           when v_drift then 'remote_drift'
           when v_to = 'publish_failed' then coalesce(v_error, 'publishing_error')
           when r.state = 'deleting' then last_error_code
           else null end,
         op = case when v_clear then null else op end,
         op_lease_expires_at = case when v_clear then null else op_lease_expires_at end,
         updated_at = now()
   where id = r.id;

  v_action := case p_source when 'action' then coalesce(case when r.op = 'create' then null else r.op end, 'refresh') else p_source end;
  perform public.pod_store_log(r.id, v_action, r.state, v_to, case when v_drift then 'failed' else 'ok' end,
                               case when v_drift then 'remote_drift' end, null, v_status);
  return jsonb_build_object('state', v_to, 'drift', v_drift, 'version', r.version);
end $$;

create function public.pod_store_remote_missing(
  p_row public.pod_store_products, p_observed_store text, p_event_deleted boolean,
  p_observed_at timestamptz, p_source text
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r public.pod_store_products := p_row;
  v_store text := nullif(btrim(coalesce(p_observed_store, '')), '');
  v_observed timestamptz := least(coalesce(p_observed_at, now()), now());
  v_log text;
begin
  if p_source is null or p_source not in ('refresh', 'webhook', 'reconcile', 'action') then
    raise exception 'setting_invalid';
  end if;
  if r.state in ('creating', 'create_unknown', 'create_failed', 'deleted') then
    raise exception 'store_state_invalid';
  end if;
  if r.last_observed_at is not null and v_observed < r.last_observed_at then
    return jsonb_build_object('ignored', true, 'state', r.state, 'version', r.version);
  end if;
  v_log := case p_source when 'action' then 'refresh' else p_source end;

  if v_store is not null and v_store = r.store_id and (coalesce(p_event_deleted, false) or r.state = 'deleting') then
    if r.state <> 'deleting' then
      update public.pod_store_products set state = 'deleting', updated_at = now() where id = r.id;
    end if;
    perform public.pod_store_links_set(r.id, 'retired');
    update public.pod_store_products
       set state = 'deleted', op = null, op_lease_expires_at = null, last_error_code = null, last_error = null,
           remote_missing = false, last_observed_at = v_observed,
           last_webhook_at = case when p_source = 'webhook' then now() else last_webhook_at end, updated_at = now()
     where id = r.id;
    perform public.pod_store_log(r.id, v_log, r.state, 'deleted', 'ok', 'remote_deleted', null, r.gelato_status);
    return jsonb_build_object('state', 'deleted', 'deleted', true, 'version', r.version);
  end if;

  perform public.pod_store_links_set(r.id, 'draft');
  update public.pod_store_products
     set remote_missing = true, last_error_code = 'remote_missing', last_observed_at = v_observed,
         last_webhook_at = case when p_source = 'webhook' then now() else last_webhook_at end, updated_at = now()
   where id = r.id;
  perform public.pod_store_log(r.id, v_log, r.state, r.state, 'failed', 'remote_missing', null, r.gelato_status);
  return jsonb_build_object('ok', false, 'code', 'remote_missing', 'state', r.state, 'version', r.version);
end $$;

create function public.pod_store_record_remote(
  p_id uuid, p_version int, p_gelato_status text, p_error_code text, p_variants jsonb,
  p_observed_at timestamptz, p_source text
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r public.pod_store_products;
begin
  if not public.has_action('pod.store_manage') then
    raise exception 'forbidden';
  end if;
  if p_source is null or p_source not in ('refresh', 'reconcile', 'action') then
    raise exception 'setting_invalid';
  end if;
  r := public.pod_store_lock(p_id, p_version);
  return public.pod_store_remote_apply(r, p_gelato_status, p_error_code, p_variants, p_observed_at, p_source,
                                       public.has_action('pod.store_publish'));
end $$;

create function public.pod_store_record_missing(
  p_id uuid, p_version int, p_observed_store_id text, p_observed_at timestamptz, p_source text
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r public.pod_store_products;
begin
  if not public.has_action('pod.store_manage') then
    raise exception 'forbidden';
  end if;
  if p_source is null or p_source not in ('refresh', 'reconcile', 'action') then
    raise exception 'setting_invalid';
  end if;
  r := public.pod_store_lock(p_id, p_version);
  return public.pod_store_remote_missing(r, p_observed_store_id, false, p_observed_at, p_source);
end $$;

create function public.pod_store_webhook_apply(p_event uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_retry_window constant interval := interval '30 minutes';
  ev public.pod_events;
  r public.pod_store_products;
  sv public.pod_store_variants;
  v_obs jsonb;
  v_kind text;
  v_pid text;
  v_store text;
  v_tag text;
  v_status text;
  v_variants jsonb;
  v_adopt jsonb;
  v_elem jsonb;
  v_pairs jsonb := '[]'::jsonb;
  v_pair jsonb;
  v_used text[] := '{}';
  v_conn text;
  v_title text;
  v_hash text;
  v_local int;
  v_mismatch boolean := false;
  v_from text;
  v_res jsonb;
  v_reason text;
begin
  if p_event is null then
    raise exception 'pod_event_invalid';
  end if;
  select * into ev from public.pod_events where id = p_event;
  if not found then
    raise exception 'pod_event_not_found';
  end if;
  v_obs := ev.store_observation;
  v_pid := nullif(btrim(coalesce(ev.payload ->> 'storeProductId', '')), '');
  v_store := nullif(btrim(coalesce(ev.payload ->> 'storeId', '')), '');
  if v_pid is null or jsonb_typeof(v_obs) is distinct from 'object' then
    raise exception 'pod_event_invalid';
  end if;
  v_kind := v_obs ->> 'kind';
  v_status := nullif(btrim(coalesce(v_obs ->> 'status', '')), '');
  v_tag := nullif(btrim(coalesce(v_obs ->> 'tag', '')), '');
  v_variants := case when jsonb_typeof(v_obs -> 'variants') = 'array' then v_obs -> 'variants' else '[]'::jsonb end;
  if v_kind is null or v_kind <> all (array['found', 'not_found']) then
    return public.pod_event_outcome('ignored', 'invalid_observation', null);
  end if;

  select * into r from public.pod_store_products
   where provider = ev.provider and gelato_product_id = v_pid and (v_store is null or store_id = v_store)
   order by created_at limit 1 for update;

  if found then
    if nullif(btrim(coalesce(v_obs ->> 'storeId', '')), '') is not null and (v_obs ->> 'storeId') <> r.store_id then
      return public.pod_event_outcome('ignored', 'store_mismatch', null);
    end if;
    if r.state = 'deleted' then
      return public.pod_event_outcome('ignored', 'already_deleted', null);
    end if;
    if r.state in ('creating', 'create_unknown', 'create_failed') then
      return public.pod_event_outcome('ignored', 'store_not_live', null);
    end if;
    if r.op = 'delete' and r.op_lease_expires_at > now() then
      return public.pod_event_outcome('retry', 'store_delete_in_flight', null);
    end if;

    if v_kind = 'not_found' then
      v_res := public.pod_store_remote_missing(r, v_obs ->> 'storeId', ev.type = 'store_product_deleted',
                                               ev.store_observed_at, 'webhook');
      if coalesce((v_res ->> 'ignored')::boolean, false) then
        return public.pod_event_outcome('ignored', 'not_forward', null);
      end if;
      return public.pod_event_outcome('processed', coalesce(v_res ->> 'code', 'remote_deleted'), null);
    end if;

    v_from := r.state;
    v_res := public.pod_store_remote_apply(r, v_status, v_obs ->> 'errorCode', v_variants, ev.store_observed_at, 'webhook', true);
    if coalesce((v_res ->> 'ignored')::boolean, false) then
      return public.pod_event_outcome('ignored', 'not_forward', null);
    end if;
    if v_res ->> 'code' = 'store_uid_mismatch' then
      return public.pod_event_outcome('processed', 'store_uid_mismatch', null);
    end if;
    v_reason := case when coalesce((v_res ->> 'drift')::boolean, false) then 'remote_drift' end;
    return public.pod_event_outcome('processed', v_reason, null);
  end if;

  if v_kind = 'not_found' then
    return public.pod_event_outcome('ignored', 'remote_gone_unmanaged', null);
  end if;
  if v_tag is null then
    return public.pod_event_outcome('ignored', 'store_not_managed', null);
  end if;
  select * into r from public.pod_store_products where provider = ev.provider and correlation_tag = v_tag for update;
  if not found then
    return public.pod_event_outcome('ignored', 'store_not_managed', null);
  end if;
  if r.gelato_product_id is not null or r.state not in ('creating', 'create_unknown') then
    return public.pod_event_outcome('ignored', 'store_tag_conflict', null);
  end if;
  if v_store is not null and r.store_id <> v_store then
    return public.pod_event_outcome('ignored', 'store_mismatch', null);
  end if;
  if r.op = 'create' and r.op_lease_expires_at > now() then
    if ev.received_at <= now() - c_retry_window then
      return public.pod_event_outcome('ignored', 'store_create_unresolved', null);
    end if;
    return public.pod_event_outcome('retry', 'store_create_in_flight', null);
  end if;

  v_adopt := v_obs -> 'adopt';
  if jsonb_typeof(v_adopt) is distinct from 'object' then
    return public.pod_event_outcome('retry', 'adopt_data_missing', null);
  end if;
  v_title := btrim(coalesce(v_adopt ->> 'title', ''));
  v_hash := coalesce(v_adopt ->> 'descriptionHash', '');
  if char_length(v_title) not between 1 and 500 or v_hash !~ '^[0-9a-f]{64}$'
     or (v_status is not null and v_status !~ '^[a-z0-9_.:-]{1,60}$') then
    raise exception 'setting_invalid';
  end if;

  select count(*) into v_local from public.pod_store_variants where store_product_id = r.id;
  if jsonb_array_length(v_variants) <> v_local then
    v_mismatch := true;
  else
    for sv in
      select * from public.pod_store_variants where store_product_id = r.id order by template_variant_id for update
    loop
      v_elem := null;
      select x.value into v_elem from jsonb_array_elements(v_variants) x
       where jsonb_typeof(x.value) = 'object' and x.value ->> 'productUid' = sv.expected_product_uid
         and coalesce(x.value ->> 'gelatoVariantId', '') <> ''
         and (x.value ->> 'gelatoVariantId') <> all (v_used)
       limit 1;
      if v_elem is null then
        v_mismatch := true;
        exit;
      end if;
      v_used := v_used || (v_elem ->> 'gelatoVariantId');
      v_conn := coalesce(nullif(btrim(coalesce(v_elem ->> 'connectionStatus', '')), ''), 'unknown');
      if v_conn not in ('created', 'connected', 'not_connected', 'ignored', 'unknown') then
        v_conn := 'unknown';
      end if;
      v_pairs := v_pairs || jsonb_build_array(jsonb_build_object('id', sv.id, 'gid', v_elem ->> 'gelatoVariantId', 'conn', v_conn));
    end loop;
  end if;

  if v_mismatch then
    update public.pod_store_products
       set state = 'create_unknown', op = null, op_lease_expires_at = null, last_error_code = 'store_uid_mismatch',
           last_error = null, last_webhook_at = now(), version = version + 1, updated_at = now()
     where id = r.id;
    perform public.pod_store_log(r.id, 'webhook', r.state, 'create_unknown', 'failed', 'store_uid_mismatch', null, v_status);
    return public.pod_event_outcome('processed', 'adopt_uid_mismatch', null);
  end if;

  for v_pair in select * from jsonb_array_elements(v_pairs) loop
    update public.pod_store_variants
       set gelato_variant_id = v_pair ->> 'gid', product_uid = expected_product_uid, connection_status = v_pair ->> 'conn',
           version = version + 1, updated_at = now()
     where id = (v_pair ->> 'id')::uuid;
  end loop;
  v_from := r.state;
  update public.pod_store_products
     set gelato_product_id = v_pid, gelato_status = v_status, last_observed_at = coalesce(ev.store_observed_at, now()),
         state = 'draft', pushed_title = v_title, pushed_description_hash = v_hash, pushed_at = now(),
         op = null, op_lease_expires_at = null, last_error_code = null, last_error = null,
         version = version + 1, updated_at = now()
   where id = r.id
   returning * into r;
  perform public.pod_store_log(r.id, 'create', v_from, 'draft', 'ok', 'adopted_by_tag', null, v_status);
  perform public.pod_store_remote_apply(r, v_status, v_obs ->> 'errorCode', v_variants, ev.store_observed_at, 'webhook', true);
  return public.pod_event_outcome('processed', 'adopted_by_tag', null);
end $$;

create function public.pod_store_event_process(p_event uuid, p_expected_livemode boolean) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_types constant text[] := array['store_product_created', 'store_product_updated', 'store_product_deleted'];
  c_obs_ttl constant interval := interval '15 minutes';
  ev public.pod_events;
begin
  if p_event is null or p_expected_livemode is null then
    raise exception 'pod_event_invalid';
  end if;
  select * into ev from public.pod_events where id = p_event;
  if not found then
    raise exception 'pod_event_not_found';
  end if;
  if ev.type <> all (c_types) then
    return public.pod_event_outcome('ignored', 'unknown_type', null);
  end if;
  if ev.livemode is distinct from p_expected_livemode then
    return public.pod_event_outcome('ignored', 'env_mismatch', null);
  end if;
  if nullif(btrim(coalesce(ev.payload ->> 'storeProductId', '')), '') is null then
    return public.pod_event_outcome('ignored', 'no_content', null);
  end if;
  if ev.store_observation is null or ev.store_observed_at < now() - c_obs_ttl then
    return public.pod_event_outcome('retry', 'observation_pending', null);
  end if;
  if ev.store_observation ->> 'kind' = 'store_mismatch' then
    return public.pod_event_outcome('ignored', 'store_mismatch', null);
  end if;
  return public.pod_store_webhook_apply(ev.id);
end $$;

create or replace function public.pod_event_process(p_event uuid, p_expected_livemode boolean) returns jsonb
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
    v_result := case
      when left(ev.type, 14) = 'store_product_' then public.pod_store_event_process(ev.id, p_expected_livemode)
      else public.pod_event_apply(ev, p_expected_livemode)
    end;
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

revoke all on function public.pod_store_remote_apply(public.pod_store_products, text, text, jsonb, timestamptz, text, boolean)
  from public, anon, authenticated, service_role;
revoke all on function public.pod_store_remote_missing(public.pod_store_products, text, boolean, timestamptz, text)
  from public, anon, authenticated, service_role;
revoke all on function public.pod_store_record_remote(uuid, int, text, text, jsonb, timestamptz, text) from public, anon;
revoke all on function public.pod_store_record_missing(uuid, int, text, timestamptz, text) from public, anon;
grant execute on function public.pod_store_record_remote(uuid, int, text, text, jsonb, timestamptz, text) to authenticated;
grant execute on function public.pod_store_record_missing(uuid, int, text, timestamptz, text) to authenticated;
revoke all on function public.pod_store_webhook_apply(uuid) from public, anon, authenticated, service_role;
revoke all on function public.pod_store_event_process(uuid, boolean) from public, anon, authenticated, service_role;
revoke all on function public.pod_store_event_observe(uuid, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.pod_store_event_observe(uuid, jsonb) to service_role;
