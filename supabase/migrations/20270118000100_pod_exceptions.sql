-- L48 (T4A.7): manual handling of failed-delivery and customs exceptions. Nothing here is executed against a database yet.
--   * pod_exception_open(order number, kind, actor, reason, tracking url): service_role only. Kinds allowed by hand: delivery_failed,
--     customs_held, address_issue, returned (provider_failed stays system-only). The exception attaches to the LIVE attempt of the
--     order (not superseded/canceled); pod_exceptions_guard still requires that attempt to be shipped, delivered or cancel_requested.
--     A second call for the same order and kind answers the open row with replay = true (double click safe). The reason becomes the
--     row note; the first action_log entry carries the optional https tracking link (customs). The guard requires an empty log on insert, so the row is
--     inserted empty and the 'opened' entry is appended by an UPDATE in the same call (a new row is therefore at version 2).
--   * pod_exception_note(exception, version, actor, text): appends one entry to the append-only action_log (open rows only; version check;
--     log size cap -> pod_exception_log_full).
--   * pod_exception_resolve(exception, version, actor, text): state resolved, resolved_at/resolved_by = actor, closing entry in the log.
--   * Every function: actor re-checked in SQL (approved profile that is the system admin or holds pod.send), order locked (order_lock)
--     BEFORE the exception row, order_status_log entry with the actor. pod_orders is never touched (no state regression).
--   * No new action, no role assignment. Writes: service_role only; reads stay on RLS (pod.view).
-- Error codes: pod_exception_actor_invalid, pod_exception_invalid, pod_exception_not_found, pod_exception_resolved,
--   pod_exception_log_full (new); order_not_found, version_conflict, pod_order_invalid (existing).

create function public.pod_exception_actor_check(p_actor uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_actor is null or not exists (
       select 1 from public.profiles pr
         join public.roles r on r.id = pr.role_id
        where pr.id = p_actor and pr.status = 'approved'
          and ((r.key = 'admin' and r.is_system)
               or exists (select 1 from public.role_actions ra where ra.role_id = r.id and ra.action_key = 'pod.send'))) then
    raise exception 'pod_exception_actor_invalid';
  end if;
end $$;

create function public.pod_exception_open(
  p_order_number text, p_kind text, p_actor uuid, p_reason text, p_tracking_url text default null
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_number text := nullif(btrim(coalesce(p_order_number, '')), '');
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_url text := nullif(btrim(coalesce(p_tracking_url, '')), '');
  v_order uuid;
  v_carrier text;
  o public.orders;
  p public.pod_orders;
  e public.pod_exceptions;
begin
  perform public.pod_exception_actor_check(p_actor);
  if v_number is null or char_length(v_number) > 40 or p_kind is null
     or p_kind <> all (array['delivery_failed', 'customs_held', 'address_issue', 'returned'])
     or v_reason is null or char_length(v_reason) not between 3 and 300
     or (v_url is not null and (char_length(v_url) > 500
          or v_url !~ '^https://[A-Za-z0-9][A-Za-z0-9-]*(\.[A-Za-z0-9][A-Za-z0-9-]*)+(:[0-9]{1,5})?([/?#][^[:space:][:cntrl:]\\<>"]*)?$')) then
    raise exception 'pod_exception_invalid';
  end if;

  select id into v_order from public.orders where number = v_number;
  if not found then
    raise exception 'order_not_found';
  end if;
  o := public.order_lock(v_order, null);

  select * into e from public.pod_exceptions where order_id = o.id and kind = p_kind and state = 'open' for update;
  if found then
    return jsonb_build_object('exception_id', e.id, 'version', e.version, 'state', e.state, 'replay', true);
  end if;

  select * into p from public.pod_orders where order_id = o.id and state not in ('superseded', 'canceled') for update;
  if not found then
    raise exception 'pod_order_invalid';
  end if;
  select s.carrier into v_carrier from public.pod_shipments s
   where s.pod_order_id = p.id and s.carrier is not null order by s.created_at desc limit 1;

  insert into public.pod_exceptions (order_id, pod_order_id, kind, carrier, note, opened_by)
  values (o.id, p.id, p_kind, v_carrier, v_reason, p_actor)
  returning * into e;
  update public.pod_exceptions
     set action_log = e.action_log || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
           'at', now(), 'by', p_actor, 'type', 'opened', 'text', v_reason, 'url', v_url)))
   where id = e.id returning * into e;

  insert into public.order_status_log (order_id, action, from_status, to_status, reason, actor_id)
  values (o.id, 'pod_exception_opened', o.status, o.status, left(p_kind || ': ' || v_reason, 300), p_actor);
  return jsonb_build_object('exception_id', e.id, 'version', e.version, 'state', e.state, 'replay', false);
end $$;

create function public.pod_exception_note(p_exception uuid, p_version int, p_actor uuid, p_text text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_text text := nullif(btrim(coalesce(p_text, '')), '');
  v_order uuid;
  o public.orders;
  e public.pod_exceptions;
begin
  perform public.pod_exception_actor_check(p_actor);
  if p_exception is null or p_version is null or v_text is null or char_length(v_text) not between 3 and 300 then
    raise exception 'pod_exception_invalid';
  end if;
  select order_id into v_order from public.pod_exceptions where id = p_exception;
  if not found then
    raise exception 'pod_exception_not_found';
  end if;
  o := public.order_lock(v_order, null);
  select * into e from public.pod_exceptions where id = p_exception for update;
  if e.state <> 'open' then
    raise exception 'pod_exception_resolved';
  end if;
  if e.version <> p_version then
    raise exception 'version_conflict';
  end if;
  if octet_length(e.action_log::text) + 600 > 20000 then
    raise exception 'pod_exception_log_full';
  end if;

  update public.pod_exceptions
     set action_log = e.action_log || jsonb_build_array(jsonb_build_object(
           'at', now(), 'by', p_actor, 'type', 'note', 'text', v_text))
   where id = e.id returning * into e;

  insert into public.order_status_log (order_id, action, from_status, to_status, reason, actor_id)
  values (o.id, 'pod_exception_note', o.status, o.status, left(e.kind || ': ' || v_text, 300), p_actor);
  return jsonb_build_object('exception_id', e.id, 'version', e.version, 'state', e.state, 'replay', false);
end $$;

create function public.pod_exception_resolve(p_exception uuid, p_version int, p_actor uuid, p_text text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_text text := nullif(btrim(coalesce(p_text, '')), '');
  v_order uuid;
  o public.orders;
  e public.pod_exceptions;
begin
  perform public.pod_exception_actor_check(p_actor);
  if p_exception is null or p_version is null or v_text is null or char_length(v_text) not between 3 and 300 then
    raise exception 'pod_exception_invalid';
  end if;
  select order_id into v_order from public.pod_exceptions where id = p_exception;
  if not found then
    raise exception 'pod_exception_not_found';
  end if;
  o := public.order_lock(v_order, null);
  select * into e from public.pod_exceptions where id = p_exception for update;
  if e.state <> 'open' then
    if e.resolved_by = p_actor and e.version = p_version + 1 then
      return jsonb_build_object('exception_id', e.id, 'version', e.version, 'state', e.state, 'replay', true);
    end if;
    raise exception 'pod_exception_resolved';
  end if;
  if e.version <> p_version then
    raise exception 'version_conflict';
  end if;
  if octet_length(e.action_log::text) + 600 > 20000 then
    raise exception 'pod_exception_log_full';
  end if;

  update public.pod_exceptions
     set state = 'resolved', resolved_at = now(), resolved_by = p_actor,
         action_log = e.action_log || jsonb_build_array(jsonb_build_object(
           'at', now(), 'by', p_actor, 'type', 'resolved', 'text', v_text))
   where id = e.id returning * into e;

  insert into public.order_status_log (order_id, action, from_status, to_status, reason, actor_id)
  values (o.id, 'pod_exception_resolved', o.status, o.status, left(e.kind || ': ' || v_text, 300), p_actor);
  return jsonb_build_object('exception_id', e.id, 'version', e.version, 'state', e.state, 'replay', false);
end $$;

revoke all on function public.pod_exception_actor_check(uuid) from public, anon, authenticated, service_role;
revoke all on function public.pod_exception_open(text, text, uuid, text, text) from public, anon, authenticated, service_role;
grant execute on function public.pod_exception_open(text, text, uuid, text, text) to service_role;
revoke all on function public.pod_exception_note(uuid, int, uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.pod_exception_note(uuid, int, uuid, text) to service_role;
revoke all on function public.pod_exception_resolve(uuid, int, uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.pod_exception_resolve(uuid, int, uuid, text) to service_role;
