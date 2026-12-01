-- L57 (T4B.3, EI/DI): job pod.submit, the automatic send of paid orders to the print provider. Existing migrations are untouched. Nothing here is executed against a database yet.
--   * The ONLY gate stays pod_send_gate: the handler runs the same pod_send_claim as the manual path, with manual = false (a paused market blocks it,
--     the team can still send by hand). Nothing in this file lets an order skip a blocker or opens a second route to pod_orders.
--   * Flag: shop_settings.pod_auto_send (L28, default false, audited through shop_settings_set / shop.manage). No new setting is created.
--     While it is false nothing is enqueued and a queued job only waits (deferred, no attempt used).
--   * pod_submit_enqueue(order): internal (no grant). With the flag on, enqueues pod.submit with dedupe key 'pod.submit:' || order (one job per order, a
--     double settle or a sweep finds the same row). Swallows every error (warning with the sqlstate): it can never roll back the caller (received money).
--   * Trigger shop_checkouts_pod_submit_trg: after a checkout turns paid (settle, same transaction, outbox) it calls pod_submit_enqueue. shop_checkout_settle
--     is not redefined. Art approval and cleared blockers are NOT triggers: the job stays queued (deferred) while a blocker holds, and the sweep covers the rest.
--   * pod_submit_context(): service_role only. { enabled, actor }. The actor (pod_orders.sent_by is not null; there is no system-actor pattern) is the
--     FIRST approved profile (created_at, id) that is the system admin or holds pod.send; null when none (the job then waits).
--   * pod_submit_blocked_record(order, blockers): service_role only. Writes ONE order_status_log row (action pod_submit_blocked, status unchanged so the chat
--     trigger stays silent) when the blocker list differs from the last such row of the order; returns whether it wrote. No notification is sent here: the
--     existing pod.unsent alert (L46) already covers paid orders left unsent.
--   * pod_submit_sweep(limit): service_role only. With the flag on, enqueues pod.submit for site orders in confirmed/in_progress/ready, paid in the last 14
--     days (pod_order_paid), with no pod_orders row and either no pod.submit job yet (enqueue) or a DEAD one older than 6 hours whose payload is intact
--     (jobs_requeue, so a permanently failing order is retried at most every 6 hours). Orders with a live (queued/running/failed) or done job are skipped,
--     so they never starve the limit. Called by the pod.resume handler (every 10 minutes). Returns the number of orders acted on.
-- Error codes: none new (pod_order_invalid, order_not_found reused).

create function public.pod_submit_enqueue(p_order uuid) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_order is null or not exists (select 1 from public.shop_settings s where s.pod_auto_send) then
    return null;
  end if;
  return public.jobs_enqueue('pod.submit', 'pod.submit:' || p_order::text, jsonb_build_object('order_id', p_order), null, 5);
exception when others then
  raise warning 'pod_submit_enqueue_failed %', sqlstate;
  return null;
end $$;

create function public.shop_checkouts_pod_submit() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.pod_submit_enqueue(new.order_id);
  return null;
end $$;

create trigger shop_checkouts_pod_submit_trg
  after update of state on public.shop_checkouts
  for each row
  when (new.state = 'paid' and old.state is distinct from 'paid' and new.order_id is not null)
  execute function public.shop_checkouts_pod_submit();

create function public.pod_submit_context() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  s public.shop_settings;
  v_actor uuid;
begin
  select * into s from public.shop_settings;
  if not found or not s.pod_auto_send then
    return jsonb_build_object('enabled', false, 'actor', null);
  end if;
  select pr.id into v_actor
    from public.profiles pr
    join public.roles r on r.id = pr.role_id
   where pr.status = 'approved'
     and ((r.key = 'admin' and r.is_system)
          or exists (select 1 from public.role_actions ra where ra.role_id = r.id and ra.action_key = 'pod.send'))
   order by pr.created_at, pr.id
   limit 1;
  return jsonb_build_object('enabled', true, 'actor', v_actor);
end $$;

create function public.pod_submit_blocked_record(p_order uuid, p_blockers text[]) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_action constant text := 'pod_submit_blocked';
  o public.orders;
  v_reason text;
  v_last text;
begin
  if p_order is null or p_blockers is null then
    raise exception 'pod_order_invalid';
  end if;
  select string_agg(t.b, ',' order by t.ord) into v_reason
    from unnest(p_blockers) with ordinality as t(b, ord)
   where t.b ~ '^[a-z][a-z0-9_]{1,40}$';
  if v_reason is null then
    raise exception 'pod_order_invalid';
  end if;
  v_reason := left(v_reason, 300);

  o := public.order_lock(p_order, null);
  select l.reason into v_last from public.order_status_log l
   where l.order_id = p_order and l.action = c_action
   order by l.id desc limit 1;
  if found and v_last is not distinct from v_reason then
    return false;
  end if;
  insert into public.order_status_log (order_id, action, from_status, to_status, reason, actor_id)
  values (o.id, c_action, o.status, o.status, v_reason, null);
  return true;
end $$;

create function public.pod_submit_sweep(p_limit int default 100) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_window constant interval := interval '14 days';
  c_revive constant interval := interval '6 hours';
  v_limit int := least(greatest(coalesce(p_limit, 100), 1), 500);
  v_id uuid;
  v_job uuid;
  v_count int := 0;
begin
  if not exists (select 1 from public.shop_settings s where s.pod_auto_send) then
    return 0;
  end if;
  for v_id, v_job in
    select o.id, j.id
      from public.orders o
      join lateral (
        select min(ck.paid_at) as paid_at from public.shop_checkouts ck
         where ck.order_id = o.id and ck.paid_at is not null) c on c.paid_at is not null
      left join public.jobs j on j.dedupe_key = 'pod.submit:' || o.id::text
     where o.channel = 'site'
       and o.status in ('confirmed', 'in_progress', 'ready')
       and c.paid_at >= now() - c_window
       and not exists (select 1 from public.pod_orders po where po.order_id = o.id)
       and (j.id is null
            or (j.kind = 'pod.submit' and j.state = 'dead' and j.payload_redacted_at is null and j.updated_at < now() - c_revive))
       and public.pod_order_paid(o.id)
     order by c.paid_at
     limit v_limit
  loop
    begin
      if v_job is null then
        perform public.pod_submit_enqueue(v_id);
      else
        perform public.jobs_requeue(v_job);
      end if;
      v_count := v_count + 1;
    exception when others then
      raise warning 'pod_submit_sweep_failed %', sqlstate;
    end;
  end loop;
  return v_count;
end $$;

revoke all on function public.pod_submit_enqueue(uuid) from public, anon, authenticated, service_role;
revoke all on function public.shop_checkouts_pod_submit() from public, anon, authenticated, service_role;
revoke all on function public.pod_submit_context() from public, anon, authenticated, service_role;
grant execute on function public.pod_submit_context() to service_role;
revoke all on function public.pod_submit_blocked_record(uuid, text[]) from public, anon, authenticated, service_role;
grant execute on function public.pod_submit_blocked_record(uuid, text[]) to service_role;
revoke all on function public.pod_submit_sweep(int) from public, anon, authenticated, service_role;
grant execute on function public.pod_submit_sweep(int) to service_role;
