-- L46 (T4A.5): notification pod.unsent and the pod.resume schedule. Nothing here is executed against a database yet.
--   * Kind pod.unsent goes to users holding pod.send (no role is assigned here). One notification per order (dedupe key
--     pod.unsent:<order>:<highest attempt_no>, so a new attempt that stays unsent can alert again), resolved when the order has a copy at the provider.
--   * pod_unsent_notify(minutes, limit): service_role only. Site orders in an open or finished status whose payment is complete
--     (pod_order_paid) at least <minutes> after the checkout was paid, with no live provider copy (none, or only pending/submitting/failed/superseded; the resolve step uses the same list).
--     Returns the number of orders examined. Notification failures never abort the sweep (warning only).
--   * pg_cron (when available) enqueues pod.resume every 10 minutes; the handler resumes stuck sends and calls pod_unsent_notify.
-- No new error codes.

insert into public.notification_kinds
  (kind, title, required_action, severity, default_lead_days, schedulable, available)
values
  ('pod.unsent', 'Pedido pago sem envio à produção', 'pod.send', 'warning', null, false, true);

create function public.pod_unsent_notify(p_minutes int default 120, p_limit int default 100) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_minutes int := least(greatest(coalesce(p_minutes, 120), 5), 10080);
  v_limit int := least(greatest(coalesce(p_limit, 100), 1), 500);
  v_id uuid;
  v_number text;
  v_cycle int;
  v_count int := 0;
begin
  perform public.resolve_notifications('order', n.ref_id, 'pod.unsent')
    from (select distinct ref_id from public.notifications
           where kind = 'pod.unsent' and status = 'active' and ref_type = 'order') n
   where exists (select 1 from public.pod_orders po
                  where po.order_id = n.ref_id
                    and po.state not in ('pending', 'submitting', 'failed', 'superseded'));

  for v_id, v_number in
    select o.id, o.number
      from public.orders o
      join lateral (
        select min(ck.paid_at) as paid_at from public.shop_checkouts ck
         where ck.order_id = o.id and ck.paid_at is not null) c on c.paid_at is not null
     where o.channel = 'site'
       and o.status in ('confirmed', 'in_progress', 'ready', 'delivering', 'completed')
       and c.paid_at <= now() - make_interval(mins => v_minutes)
       and not exists (select 1 from public.pod_orders po
                        where po.order_id = o.id
                          and po.state not in ('pending', 'submitting', 'failed', 'superseded'))
       and public.pod_order_paid(o.id)
     order by c.paid_at
     limit v_limit
  loop
    v_count := v_count + 1;
    select coalesce(max(po.attempt_no), 0) into v_cycle from public.pod_orders po where po.order_id = v_id;
    begin
      perform public.notify_users(
        'pod.unsent', 'Pedido pago sem envio à produção',
        'O pedido ' || v_number || ' está pago e ainda não foi enviado à produção. Confira a fila de envio.',
        '/admin/orders', 'order', v_id, 'pod.unsent:' || v_id || ':' || v_cycle);
    exception when others then
      raise warning 'pod_unsent_notify failed: %', sqlerrm;
    end;
  end loop;
  return v_count;
end $$;

revoke all on function public.pod_unsent_notify(int, int) from public, anon, authenticated, service_role;
grant execute on function public.pod_unsent_notify(int, int) to service_role;

do $$
begin
  create extension if not exists pg_cron;
  if exists (select 1 from cron.job where jobname = 'pod-resume') then
    perform cron.unschedule('pod-resume');
  end if;
  perform cron.schedule(
    'pod-resume',
    '*/10 * * * *',
    $cmd$select public.jobs_enqueue('pod.resume', 'pod.resume:' || floor(extract(epoch from now()) / 600)::bigint::text)$cmd$
  );
exception when others then
  raise notice 'pg_cron unavailable (%): enqueue pod.resume (10 min) another way.', sqlerrm;
end $$;
