-- L47 (T4A.6, DI-18): tracking entry, fulfillment of external lines without stock, order status for external supply, shipped e-mail.
-- Nothing here is executed against a database yet. Existing migrations are untouched.
--   * order_items.line_quantities (20261005000800) is recreated: shipped <= prepared now applies to every supply except 'external'
--     (an external line is never "prepared": no reservation, no stock; DI-18). All other bounds are unchanged.
--   * order_refresh_status: create or replace of the LATEST definition (20261012000800_art_approval_flag.sql; 20261016000100 does not
--     redefine it). Differences against it, nothing else changed:
--       - ready: only non-external lines count (prepared = active over non-external lines, and at least one such line);
--       - external lines count as "moved" (order in_progress) once a live attempt has an external id (submitted..delivered,
--         cancel_requested; never failed/canceled/superseded);
--       - shipped/delivered quantities of external lines count as before (delivering, completed).
--   * pod_send_record: create or replace of the LATEST definition (20270115000100). Differences: locks the order row (no key update)
--     BEFORE the attempt row (same order as pod_send_claim and pod_shipment_record, no deadlock) and calls order_refresh_status after
--     'submitted' (accepted by the provider moves the order to in_progress). Nothing else changed.
--   * pod_shipment_record(attempt, version, actor, source, carrier, tracking, url, items): service_role only. Source 'manual' needs an
--     approved actor holding pod.send (admin system role or role_actions), 'webhook' (L51+) does not. Locks order then attempt;
--     stale version -> version_conflict. Attempt must be submitted/accepted/printed/shipped/cancel_requested (delivered/others:
--     pod_state_invalid; a replay of an existing shipment is accepted). One pod_shipments row per (attempt, carrier, tracking);
--     a pending row (webhook) is completed instead of inserting. The attempt moves to shipped (forward only; already shipped stays).
--     One order_fulfillments row per shipment (idempotency_key 'pod_shipment:<id>', method shipping, NO stock movement, movement_id
--     null) with order_fulfillment_items for the external lines of the attempt: default = all remaining quantity, or p_items
--     [{itemId, quantity}]; quantity_shipped goes up, quantity_prepared is left alone. Order log entry 'shipped' with the actor.
--     Then order_refresh_status. A replay (same carrier and tracking) changes nothing but a new tracking url and re-offers the e-mail.
--   * pod_shipment_email(shipment): internal. Enqueues the email.send job (template shipping_notice) with dedupe key
--     'shipping_notice:<shipment id>': one e-mail per shipment, replays and a lost enqueue are healed by the dedupe. Recipient from the
--     latest shop checkout, else the customer; invalid e-mail = nothing queued. Never fails the caller.
--   * No new action, no role assignment.
--   * Review round: (a) a NEW shipment that ships nothing (no line gets a quantity > 0) raises pod_shipment_items_invalid, nothing is
--     stored, logged or mailed; an existing shipment (same carrier and tracking) only gets its url refreshed; (b) the replay lookup runs
--     BEFORE the version check (double click answers replay = true); p_version is required for source 'manual', optional for 'webhook';
--     (c) created_by = p_actor on pod_shipments and order_fulfillments; (d) pod_shipment_record locks the order with order_lock
--     (FOR UPDATE), pod_send_claim/pod_send_record with FOR NO KEY UPDATE, always order before attempt; (e) order_refresh_status is
--     also revoked from service_role (only security definer functions call it); (f) advance_order_item, prepare_order_item and
--     fulfill_order are re-created from their LATEST definitions (advance_order_item 20261016000100; the other two 20261005000800)
--     and reject supply 'external' lines with supply_external_locked (DI-18: no preparation, reservation or stock for them; shipping
--     goes only through pod_shipment_record); (g) tracking url regex: host with a dot, no userinfo, no space/control/quote/angle chars.
-- Error codes: supply_external_locked, pod_tracking_invalid, pod_shipment_items_invalid (new); order_closed, order_not_found, pod_order_invalid,
--   pod_state_invalid, pod_send_actor_invalid, version_conflict (existing).

alter table public.order_items drop constraint line_quantities;
alter table public.order_items add constraint line_quantities check (
  quantity_delivered <= quantity_shipped
  and quantity_shipped <= quantity - quantity_cancelled
  and (supply = 'external' or quantity_shipped <= quantity_prepared)
  and quantity_prepared <= quantity - quantity_cancelled
  and quantity_cancelled >= 0
);

create or replace function public.order_refresh_status(p_order uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  o public.orders;
  active_qty int;
  plain_qty int;
  prepared int;
  shipped int;
  delivered int;
  moved boolean;
  accepted boolean;
  next text;
begin
  select * into o from public.orders where id = p_order;
  if o.status in ('draft', 'cancelled', 'completed') then
    return;
  end if;

  select exists (
           select 1 from public.pod_orders po
            where po.order_id = p_order and po.external_id is not null
              and po.state in ('submitted', 'accepted', 'printed', 'shipped', 'delivered', 'cancel_requested'))
    into accepted;

  select coalesce(sum(quantity - quantity_cancelled), 0),
         coalesce(sum(quantity - quantity_cancelled) filter (where supply <> 'external'), 0),
         coalesce(sum(quantity_prepared) filter (where supply <> 'external'), 0),
         coalesce(sum(quantity_shipped), 0), coalesce(sum(quantity_delivered), 0),
         bool_or(case
                   when supply = 'external' then accepted
                   when art_approval and supply = 'made_to_order' then stage <> 'briefing'
                   when supply = 'made_to_order' then stage <> 'production'
                   else quantity_prepared > 0
                 end)
    into active_qty, plain_qty, prepared, shipped, delivered, moved
    from public.order_items where order_id = p_order;

  next := case
    when active_qty > 0 and delivered = active_qty then 'completed'
    when shipped > 0 or delivered > 0 then 'delivering'
    when plain_qty > 0 and prepared = plain_qty then 'ready'
    when coalesce(moved, false) then 'in_progress'
    else o.status
  end;

  if next <> o.status then
    update public.orders
       set status = next, completed_at = case when next = 'completed' then now() else completed_at end,
           updated_at = now()
     where id = p_order;
    perform public.order_log(p_order, 'status_changed', o.status, next, null);
  end if;
end $$;

create or replace function public.pod_send_record(
  p_pod_order uuid, p_version int, p_outcome text, p_state text default null,
  p_external_id text default null, p_error text default null
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_miss_age constant interval := interval '30 minutes';
  c_miss_max constant int := 3;
  c_wait constant interval := interval '5 minutes';
  v_pod public.pod_orders;
  v_order uuid;
  v_external text := nullif(btrim(coalesce(p_external_id, '')), '');
  v_code text := case when p_error ~ '^[a-z0-9_.:-]{1,100}$' then p_error else 'pod_send_failed' end;
  v_misses int;
begin
  if p_pod_order is null or p_outcome is null
     or p_outcome <> all (array['submitted', 'failed', 'unknown', 'calling', 'retry', 'miss']) then
    raise exception 'pod_order_invalid';
  end if;
  select order_id into v_order from public.pod_orders where id = p_pod_order;
  if not found then
    raise exception 'pod_order_invalid';
  end if;
  perform 1 from public.orders where id = v_order for no key update;
  select * into v_pod from public.pod_orders where id = p_pod_order for update;
  if not found then
    raise exception 'pod_order_invalid';
  end if;

  if v_pod.state <> 'submitting' then
    if p_outcome = 'submitted' and v_external is not null and v_pod.external_id = v_external then
      return jsonb_build_object('status', v_pod.state, 'version', v_pod.version, 'replay', true);
    end if;
    if p_outcome = 'submitted' and v_pod.state = 'failed' then
      return jsonb_build_object('status', v_pod.state, 'version', v_pod.version, 'replay', false, 'late', true);
    end if;
    raise exception 'pod_state_invalid';
  end if;
  if p_version is distinct from v_pod.version then
    raise exception 'version_conflict';
  end if;

  if p_outcome = 'submitted' then
    if v_external is null or p_state is null or p_state <> all (array['submitted', 'accepted', 'printed', 'shipped']) then
      raise exception 'pod_order_invalid';
    end if;
    update public.pod_orders
       set state = p_state, external_id = v_external, lease_expires_at = null, last_error = null
     where id = v_pod.id returning * into v_pod;
    perform public.order_refresh_status(v_pod.order_id);
  elsif p_outcome = 'failed' then
    update public.pod_orders
       set state = 'failed', lease_expires_at = null, last_error = v_code
     where id = v_pod.id returning * into v_pod;
  elsif p_outcome = 'calling' then
    update public.pod_orders set last_error = 'pod_create_called', lease_expires_at = now() + interval '10 minutes'
     where id = v_pod.id returning * into v_pod;
  elsif p_outcome = 'retry' then
    if v_pod.last_error = 'pod_outcome_unknown' or v_pod.last_error like 'pod_not_found:%' then
      raise exception 'pod_state_invalid';
    end if;
    update public.pod_orders set last_error = 'pod_retry:' || left(v_code, 80), lease_expires_at = now()
     where id = v_pod.id returning * into v_pod;
  elsif p_outcome = 'unknown' then
    update public.pod_orders set last_error = 'pod_outcome_unknown', lease_expires_at = now() + c_wait
     where id = v_pod.id returning * into v_pod;
  else
    v_misses := coalesce(nullif(substring(v_pod.last_error from '^pod_not_found:([0-9]{1,3})$'), '')::int, 0) + 1;
    if v_misses >= c_miss_max and now() - v_pod.sent_at >= c_miss_age then
      update public.pod_orders set state = 'failed', lease_expires_at = null, last_error = 'pod_not_found_at_provider'
       where id = v_pod.id returning * into v_pod;
    else
      update public.pod_orders set last_error = 'pod_not_found:' || least(v_misses, 999), lease_expires_at = now() + c_wait
       where id = v_pod.id returning * into v_pod;
    end if;
  end if;
  return jsonb_build_object('status', v_pod.state, 'version', v_pod.version, 'replay', false);
end $$;

create or replace function public.advance_order_item(p_item uuid, p_action text, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare
  line public.order_items;
  o public.orders;
  v_target text;
  v_expected text;
begin
  if not public.has_action('orders.change_status') then
    raise exception 'forbidden';
  end if;

  select * into line from public.order_items where id = p_item for update;
  if not found then
    raise exception 'order_not_found';
  end if;
  if line.supply = 'external' then
    raise exception 'supply_external_locked';
  end if;
  o := public.order_lock(line.order_id, null);
  if o.status not in ('confirmed', 'in_progress', 'ready', 'delivering') then
    raise exception 'status_invalid';
  end if;

  select s.step_from, s.step_to into v_expected, v_target
    from (values
      ('start_creation', 'briefing', 'creation'),
      ('request_approval', 'creation', 'approval'),
      ('approve', 'approval', 'production'),
      ('reject', 'approval', 'creation'),
      ('complete_production', 'production', 'preparation')
    ) as s(action, step_from, step_to)
   where s.action = p_action;

  if v_target is null or line.stage <> v_expected then
    raise exception 'stage_invalid';
  end if;

  update public.order_items
     set stage = v_target, stage_changed_at = now(),
         approved_at = case p_action when 'approve' then now() when 'reject' then null else approved_at end
   where id = p_item;

  perform public.order_log(line.order_id, 'line_' || p_action, line.stage, v_target,
    'Linha ' || line.line_no || coalesce(': ' || nullif(btrim(p_note), ''), ''));
  perform public.order_refresh_status(line.order_id);
end $$;

create or replace function public.prepare_order_item(p_item uuid, p_quantity int) returns void
language plpgsql security definer set search_path = public as $$
declare
  line public.order_items;
  o public.orders;
begin
  if not public.has_action('orders.change_status') then
    raise exception 'forbidden';
  end if;
  if p_quantity is null or p_quantity < 1 then
    raise exception 'quantity_invalid';
  end if;

  select * into line from public.order_items where id = p_item for update;
  if not found then
    raise exception 'order_not_found';
  end if;
  if line.supply = 'external' then
    raise exception 'supply_external_locked';
  end if;
  o := public.order_lock(line.order_id, null);
  if o.status not in ('confirmed', 'in_progress', 'ready', 'delivering') then
    raise exception 'status_invalid';
  end if;
  if line.stage <> 'preparation' then
    raise exception 'stage_invalid';
  end if;
  if line.quantity_prepared + p_quantity > line.quantity - line.quantity_cancelled then
    raise exception 'quantity_invalid';
  end if;

  update public.order_items set quantity_prepared = quantity_prepared + p_quantity where id = p_item;
  perform public.order_log(line.order_id, 'line_prepared', null, null,
    'Linha ' || line.line_no || ': ' || p_quantity || ' preparada(s)');
  perform public.order_refresh_status(line.order_id);
end $$;

create or replace function public.fulfill_order(
  p_order uuid,
  p_method text,
  p_tracking text,
  p_items jsonb,
  p_idem text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
  fid uuid;
  item jsonb;
  line public.order_items;
  qty int;
  mid uuid;
  rid uuid;
begin
  if not public.has_action('orders.change_status') then
    raise exception 'forbidden';
  end if;
  if p_method not in ('pickup', 'shipping') then
    raise exception 'fulfillment_invalid';
  end if;

  if p_idem is not null then
    select id into fid from public.order_fulfillments where idempotency_key = p_idem;
    if found then
      return fid;
    end if;
  end if;

  o := public.order_lock(p_order, null);
  if o.status not in ('in_progress', 'ready', 'delivering') then
    raise exception 'status_invalid';
  end if;
  if jsonb_array_length(coalesce(p_items, '[]')) = 0 then
    raise exception 'fulfillment_invalid';
  end if;

  insert into public.order_fulfillments (order_id, method, tracking, idempotency_key, received_at)
  values (p_order, p_method, nullif(btrim(p_tracking), ''), p_idem, case when p_method = 'pickup' then now() end)
  returning id into fid;

  for item in select * from jsonb_array_elements(p_items) loop
    qty := (item ->> 'quantity')::int;
    select * into line from public.order_items
     where id = (item ->> 'itemId')::uuid and order_id = p_order for update;
    if found and line.supply = 'external' then
      raise exception 'supply_external_locked';
    end if;
    if not found or qty is null or qty < 1 or qty > line.quantity_prepared - line.quantity_shipped then
      raise exception 'fulfillment_invalid';
    end if;

    mid := null;
    if line.supply = 'stock' then
      select id into rid from public.stock_reservations
       where origin_type = 'order' and origin_item_id = line.id and status = 'active';
      if not found then
        raise exception 'reservation_not_found';
      end if;
      mid := public.stock_apply(line.stock_item_id, 'exit', -qty,
        'Entrega ' || o.number, 'order_fulfillment', fid,
        coalesce(p_idem, fid::text) || ':' || line.id::text, rid);
    end if;

    update public.order_items
       set quantity_shipped = quantity_shipped + qty,
           quantity_delivered = quantity_delivered + case when p_method = 'pickup' then qty else 0 end
     where id = line.id;
    insert into public.order_fulfillment_items (fulfillment_id, order_item_id, quantity, movement_id)
    values (fid, line.id, qty, mid);
  end loop;

  perform public.order_log(p_order, case when p_method = 'pickup' then 'picked_up' else 'shipped' end,
    o.status, o.status, nullif(btrim(p_tracking), ''));
  perform public.order_refresh_status(p_order);
  return fid;
end $$;

create function public.pod_shipment_email(p_shipment uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_number text;
  v_url text;
  v_email text;
  v_locale text;
begin
  select o.number, s.tracking_url,
         coalesce(
           (select c.customer_email from public.shop_checkouts c where c.order_id = o.id order by c.created_at desc limit 1),
           (select cu.email from public.customers cu where cu.id = o.customer_id)),
         coalesce(
           (select c.locale from public.shop_checkouts c where c.order_id = o.id order by c.created_at desc limit 1),
           'pt')
    into v_number, v_url, v_email, v_locale
    from public.pod_shipments s
    join public.pod_orders p on p.id = s.pod_order_id
    join public.orders o on o.id = p.order_id
   where s.id = p_shipment;
  v_email := lower(btrim(coalesce(v_email, '')));
  if v_number is null or char_length(v_email) > 254 or v_email !~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    return;
  end if;
  perform public.shop_email_enqueue('shipping_notice:' || p_shipment::text, jsonb_build_object(
    'template', 'shipping_notice',
    'to', v_email,
    'locale', v_locale,
    'orderNumber', v_number,
    'trackingUrl', v_url));
exception when others then
  raise warning 'pod_shipment_email_failed %', sqlstate;
end $$;

create function public.pod_shipment_record(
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
    if p.state <> all (array['submitted', 'accepted', 'printed', 'shipped', 'cancel_requested']) then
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
    if p.state <> 'shipped' then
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

revoke all on function public.order_refresh_status(uuid) from public, anon, authenticated, service_role;
revoke all on function public.pod_send_record(uuid, int, text, text, text, text) from public, anon, authenticated, service_role;
grant execute on function public.pod_send_record(uuid, int, text, text, text, text) to service_role;
revoke all on function public.pod_shipment_email(uuid) from public, anon, authenticated, service_role;
revoke all on function public.pod_shipment_record(uuid, int, uuid, text, text, text, text, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.pod_shipment_record(uuid, int, uuid, text, text, text, text, jsonb) to service_role;
