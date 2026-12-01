-- L58 (T4B.4 + T4B.5): customer e-mail per delivery milestone, alerts for provider events, audited reprocessing and event history.
-- Nothing here is executed against a database yet. Existing migrations are untouched. No new action, no role assignment.
--   * Milestones. shipped keeps the L47 e-mail (shipping_notice, one per shipment, dedupe 'shipping_notice:<shipment id>'); no second
--     shipped e-mail is added. printed is NOT mailed (owner question Q4 is open). delivered is new: template delivery_notice, dedupe
--     'pod_milestone:<pod order id>:delivered' (once per attempt, a webhook replay or a manual re-touch changes nothing).
--       - pod_milestone_email(pod order, state): internal. Recipient resolution is the L47 one (latest shop checkout e-mail, else the
--         customer); invalid e-mail or a cancelled order = nothing queued; swallows every error. The payload has the order number and
--         the locale only (no name, no address). There is no e-mail suppression or consent table in the schema: these are transactional
--         messages about an order the customer paid for.
--       - trigger pod_orders_delivered_email_trg: after the state of an attempt really changes to delivered (so never for an ignored or
--         replayed event), in the same transaction as the transition. pod_event_apply is not redefined.
--       - pod_shipment_email: create or replace of the L47 definition (20270117000100). Differences: the payload also carries
--         trackingCode, and trackingUrl is sent only when it starts with https:// (otherwise null). Nothing else changed.
--   * Alerts. pod_events_alert_sweep(failed attempts, stuck hours, limit): service_role only. Reuses pod_exceptions (kind provider_failed,
--     one open per order; later alerts are appended to its log, no new kind, so no CHECK change). Three arms: a failed event with at
--     least p_failed_attempts attempts (note pod_event_failed_repeated), an ignored event with reason unknown_status received in the
--     last 7 days (note pod_event_unknown_status), an attempt left in submitted/accepted/printed for p_stuck_hours (note
--     pod_attempt_stuck, threshold [confirmar] Q6). Events are matched to an attempt by pod_order_id, external id or reference; an
--     event that matches no attempt raises no alert. Each alert carries a marker ('Ref.: <marker>') and is raised once per marker, even
--     after the exception is resolved. Lock order: order, pod_orders row, pod_exceptions.
--   * Reprocess. pod_event_reprocess(event, actor, reason, attempts seen, expected livemode): service_role only. The actor must be an
--     approved system admin or hold pod.send (same rule as pod_shipment_record). The reason is 3..300 characters. The event row is
--     locked first; only a received or failed event can be re-run: processed and ignored are terminal (the state machine, and the
--     guard, never reopen them) and answer pod_event_terminal. The caller sends the attempts counter it saw: a different value means
--     someone else ran the event meanwhile (version_conflict). A failed event gets next_attempt_at = now() and pod_event_process runs;
--     the outcome is written to pod_event_reprocess_log (append-only, read by pod.view). Ignored events cannot be reprocessed (open point).
--   * pod_events_history(order): authenticated, pod.view (else forbidden). Last 50 events whose attempt belongs to the order (by
--     pod_order_id, external id or reference), without payload, with the count of reprocess runs.
--   * Correction round: pod_alert_markers (RLS on, no grants) records each alert marker in the same transaction as the exception note, so a
--     full action_log never makes the sweep re-alert; candidates are re-checked after the locks; failed events older than 30 days are not
--     scanned (indexes added); provider text in notes is stripped to [A-Za-z0-9_ -] and capped at 40; history returns allowlisted error codes;
--     the shipped mail is not sent once the attempt is delivered and the https test is case-insensitive. Owner decision: retention/erasure of
--     pod_events, pod_event_reprocess_log and pod_alert_markers.
-- Error codes: pod_event_reason_invalid, pod_event_terminal (new); pod_event_invalid, pod_event_not_found, pod_send_actor_invalid,
--   version_conflict, forbidden (existing).

create table public.pod_event_reprocess_log (
  id            uuid primary key default gen_random_uuid(),
  event_id      uuid not null references public.pod_events (id) on delete restrict,
  actor_id      uuid not null references public.profiles (id) on delete restrict,
  reason        text not null check (char_length(reason) between 3 and 300),
  outcome       text not null check (char_length(outcome) between 1 and 40),
  attempts_seen int not null check (attempts_seen >= 0),
  created_at    timestamptz not null default now()
);
create index pod_event_reprocess_log_event_idx on public.pod_event_reprocess_log (event_id, created_at);

create trigger pod_event_reprocess_log_immutable_trg
  before update or delete on public.pod_event_reprocess_log for each row execute function public.shop_block_change();
create trigger pod_event_reprocess_log_no_truncate_trg
  before truncate on public.pod_event_reprocess_log for each statement execute function public.shop_block_change();

alter table public.pod_event_reprocess_log enable row level security;
create policy "read pod event reprocess log" on public.pod_event_reprocess_log
  for select to authenticated using (public.has_action('pod.view'));
revoke all on table public.pod_event_reprocess_log from public, anon, authenticated, service_role;
grant select on table public.pod_event_reprocess_log to authenticated;

create function public.pod_milestone_email(p_pod uuid, p_state text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_number text;
  v_email text;
  v_locale text;
begin
  if p_pod is null or p_state is distinct from 'delivered' then
    return;
  end if;
  select o.number,
         coalesce(
           (select c.customer_email from public.shop_checkouts c where c.order_id = o.id order by c.created_at desc limit 1),
           (select cu.email from public.customers cu where cu.id = o.customer_id)),
         coalesce(
           (select c.locale from public.shop_checkouts c where c.order_id = o.id order by c.created_at desc limit 1),
           'pt')
    into v_number, v_email, v_locale
    from public.pod_orders p
    join public.orders o on o.id = p.order_id
   where p.id = p_pod and o.status <> 'cancelled';
  v_email := lower(btrim(coalesce(v_email, '')));
  if v_number is null or char_length(v_email) > 254 or v_email !~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    return;
  end if;
  perform public.shop_email_enqueue('pod_milestone:' || p_pod::text || ':' || p_state, jsonb_build_object(
    'template', 'delivery_notice',
    'to', v_email,
    'locale', v_locale,
    'orderNumber', v_number));
exception when others then
  raise warning 'pod_milestone_email_failed %', sqlstate;
end $$;

create function public.pod_orders_delivered_email() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.pod_milestone_email(new.id, 'delivered');
  return null;
end $$;

create trigger pod_orders_delivered_email_trg
  after update of state on public.pod_orders
  for each row
  when (new.state = 'delivered' and old.state is distinct from 'delivered')
  execute function public.pod_orders_delivered_email();

create or replace function public.pod_shipment_email(p_shipment uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_number text;
  v_url text;
  v_code text;
  v_email text;
  v_locale text;
  v_state text;
begin
  select o.number, s.tracking_url, s.tracking_code, p.state,
         coalesce(
           (select c.customer_email from public.shop_checkouts c where c.order_id = o.id order by c.created_at desc limit 1),
           (select cu.email from public.customers cu where cu.id = o.customer_id)),
         coalesce(
           (select c.locale from public.shop_checkouts c where c.order_id = o.id order by c.created_at desc limit 1),
           'pt')
    into v_number, v_url, v_code, v_state, v_email, v_locale
    from public.pod_shipments s
    join public.pod_orders p on p.id = s.pod_order_id
    join public.orders o on o.id = p.order_id
   where s.id = p_shipment;
  v_email := lower(btrim(coalesce(v_email, '')));
  if v_number is null or v_state = 'delivered' or char_length(v_email) > 254
     or v_email !~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    return;
  end if;
  perform public.shop_email_enqueue('shipping_notice:' || p_shipment::text, jsonb_build_object(
    'template', 'shipping_notice',
    'to', v_email,
    'locale', v_locale,
    'orderNumber', v_number,
    'trackingCode', v_code,
    'trackingUrl', case when v_url ~* '^https://' then v_url end));
exception when others then
  raise warning 'pod_shipment_email_failed %', sqlstate;
end $$;

create table public.pod_alert_markers (
  marker     text primary key check (char_length(marker) between 1 and 200),
  order_id   uuid not null references public.orders (id) on delete restrict,
  created_at timestamptz not null default now()
);
alter table public.pod_alert_markers enable row level security;
revoke all on table public.pod_alert_markers from public, anon, authenticated, service_role;

create index pod_events_failed_idx on public.pod_events (received_at) where state = 'failed';
create index pod_events_unknown_status_idx on public.pod_events (received_at)
  where state = 'ignored' and last_error = 'unknown_status';

create function public.pod_alert_exists(p_order uuid, p_marker text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.pod_alert_markers m where m.marker = p_marker)
$$;

create function public.pod_alert_raise(p_pod public.pod_orders, p_marker text, p_note text, p_body text) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_rows int;
begin
  insert into public.pod_alert_markers (marker, order_id) values (p_marker, p_pod.order_id)
  on conflict (marker) do nothing;
  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    return false;
  end if;
  perform public.pod_event_exception_open(p_pod, p_note, p_body);
  return true;
end $$;

create function public.pod_events_alert_sweep(
  p_failed_attempts int default 5, p_stuck_hours int default 72, p_limit int default 50
) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_attempts int := least(greatest(coalesce(p_failed_attempts, 5), 1), 19);
  v_hours int := least(greatest(coalesce(p_stuck_hours, 72), 1), 720);
  v_limit int := least(greatest(coalesce(p_limit, 50), 1), 200);
  v_count int := 0;
  r record;
  o public.orders;
  p public.pod_orders;
begin
  for r in
    select q.kind, q.marker, q.event_id, q.pod_id, q.order_id, q.pod_state, q.note, q.body
      from (
        select 'event'::text as kind, 'pod_event:' || e.id::text as marker, e.id as event_id, m.pod_id, m.order_id,
               m.state as pod_state, 'pod_event_failed_repeated'::text as note,
               'A Gelato enviou um evento que falhou várias vezes ao ser processado. Reprocesse o evento ou confira o pedido no portal da Gelato. Ref.: pod_event:'
                 || e.id::text as body,
               e.received_at as seen_at
          from public.pod_events e
          cross join lateral (
            select po.id as pod_id, po.order_id, po.state from public.pod_orders po
             where po.provider = e.provider
               and (po.id = e.pod_order_id or po.external_id = e.payload ->> 'externalId'
                    or po.reference_id = e.payload ->> 'orderReference')
             order by po.attempt_no desc limit 1) m
         where e.state = 'failed' and e.attempts >= v_attempts and e.received_at > now() - interval '30 days'
        union all
        select 'status', 'pod_event:' || e.id::text, e.id, m.pod_id, m.order_id, m.state, 'pod_event_unknown_status',
               'A Gelato enviou o status "'
                 || left(regexp_replace(coalesce(e.payload ->> 'status', '?'), '[^A-Za-z0-9_ -]', '', 'g'), 40)
                 || '", que o sistema não conhece. O pedido não mudou. Evento ignorado não é reprocessado: depois de incluir o status no sistema, é preciso um novo evento da Gelato. Ref.: pod_event:'
                 || e.id::text,
               e.received_at
          from public.pod_events e
          cross join lateral (
            select po.id as pod_id, po.order_id, po.state from public.pod_orders po
             where po.provider = e.provider
               and (po.id = e.pod_order_id or po.external_id = e.payload ->> 'externalId'
                    or po.reference_id = e.payload ->> 'orderReference')
             order by po.attempt_no desc limit 1) m
         where e.state = 'ignored' and e.last_error = 'unknown_status' and e.received_at > now() - interval '7 days'
        union all
        select 'stuck', 'pod_stuck:' || po.id::text || ':' || po.state, null::uuid, po.id, po.order_id, po.state,
               'pod_attempt_stuck',
               'O pedido está há mais de ' || v_hours::text || ' horas sem novidade da Gelato (estado: ' || po.state
                 || '). Confira no portal da Gelato. Ref.: pod_stuck:' || po.id::text || ':' || po.state,
               po.updated_at
          from public.pod_orders po
          join public.orders ox on ox.id = po.order_id
         where po.state in ('submitted', 'accepted', 'printed')
           and po.updated_at < now() - make_interval(hours => v_hours)
           and ox.status not in ('draft', 'cancelled', 'completed')
      ) q
     where not public.pod_alert_exists(q.order_id, q.marker)
     order by q.seen_at
     limit v_limit
  loop
    begin
      o := public.order_lock(r.order_id, null);
      select * into p from public.pod_orders where id = r.pod_id for update;
      if r.kind = 'stuck' and (p.state <> r.pod_state or p.updated_at >= now() - make_interval(hours => v_hours)) then
        continue;
      end if;
      if r.kind = 'event' and not exists (
           select 1 from public.pod_events e where e.id = r.event_id and e.state = 'failed' and e.attempts >= v_attempts) then
        continue;
      end if;
      if public.pod_alert_raise(p, r.marker, r.note, r.body) then
        v_count := v_count + 1;
      end if;
    exception when others then
      raise warning 'pod_events_alert_failed %', sqlstate;
    end;
  end loop;
  return v_count;
end $$;

create function public.pod_event_reprocess(
  p_event uuid, p_actor uuid, p_reason text, p_attempts int, p_expected_livemode boolean
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_reason text := btrim(coalesce(p_reason, ''));
  ev public.pod_events;
  v_result jsonb;
begin
  if p_event is null or p_attempts is null or p_attempts < 0 or p_expected_livemode is null then
    raise exception 'pod_event_invalid';
  end if;
  if char_length(v_reason) not between 3 and 300 then
    raise exception 'pod_event_reason_invalid';
  end if;
  if p_actor is null or not exists (
       select 1 from public.profiles pr
         join public.roles r on r.id = pr.role_id
        where pr.id = p_actor and pr.status = 'approved'
          and ((r.key = 'admin' and r.is_system)
               or exists (select 1 from public.role_actions ra where ra.role_id = r.id and ra.action_key = 'pod.send'))) then
    raise exception 'pod_send_actor_invalid';
  end if;

  select * into ev from public.pod_events where id = p_event for update;
  if not found then
    raise exception 'pod_event_not_found';
  end if;
  if ev.state <> all (array['received', 'failed']) then
    raise exception 'pod_event_terminal';
  end if;
  if ev.attempts <> p_attempts then
    raise exception 'version_conflict';
  end if;

  if ev.state = 'failed' then
    update public.pod_events set next_attempt_at = now() where id = ev.id;
  end if;
  v_result := public.pod_event_process(ev.id, p_expected_livemode);

  insert into public.pod_event_reprocess_log (event_id, actor_id, reason, outcome, attempts_seen)
  values (ev.id, p_actor, v_reason, left(coalesce(v_result ->> 'state', 'unknown'), 40), p_attempts);
  return v_result || jsonb_build_object('reprocessed', true);
end $$;

create function public.pod_events_history(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not public.has_action('pod.view') then
    raise exception 'forbidden';
  end if;
  if p_order is null then
    raise exception 'pod_event_invalid';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', x.id, 'type', x.type, 'state', x.state,
             'status', left(regexp_replace(coalesce(x.payload ->> 'status', ''), '[^A-Za-z0-9_ -]', '', 'g'), 40),
             'attempts', x.attempts,
             'last_error', case
               when x.last_error is null then null
               when x.last_error like 'tracking_skipped:%' then 'tracking_skipped'
               when x.last_error = any (array['unknown_status', 'unknown_type', 'no_content', 'env_mismatch', 'unknown_order',
                    'unknown_order_pending', 'pod_submitting', 'external_id_unknown', 'external_id_mismatch', 'attempt_closed',
                    'not_forward', 'provider_order_exists', 'tracking_missing', 'env_unverified', 'exception_opened']) then x.last_error
               else 'error' end, 'received_at', x.received_at, 'processed_at', x.processed_at,
             'reprocess_count', (select count(*) from public.pod_event_reprocess_log l where l.event_id = x.id))
           order by x.received_at desc, x.id)
      from (
        select e.* from public.pod_events e
         where exists (
           select 1 from public.pod_orders po
            where po.order_id = p_order and po.provider = e.provider
              and (po.id = e.pod_order_id or po.external_id = e.payload ->> 'externalId'
                   or po.reference_id = e.payload ->> 'orderReference'))
         order by e.received_at desc, e.id
         limit 50) x), '[]'::jsonb);
end $$;

revoke all on function public.pod_milestone_email(uuid, text) from public, anon, authenticated, service_role;
revoke all on function public.pod_orders_delivered_email() from public, anon, authenticated, service_role;
revoke all on function public.pod_shipment_email(uuid) from public, anon, authenticated, service_role;
revoke all on function public.pod_alert_exists(uuid, text) from public, anon, authenticated, service_role;
revoke all on function public.pod_alert_raise(public.pod_orders, text, text, text) from public, anon, authenticated, service_role;
revoke all on function public.pod_events_alert_sweep(int, int, int) from public, anon, authenticated, service_role;
grant execute on function public.pod_events_alert_sweep(int, int, int) to service_role;
revoke all on function public.pod_event_reprocess(uuid, uuid, text, int, boolean) from public, anon, authenticated, service_role;
grant execute on function public.pod_event_reprocess(uuid, uuid, text, int, boolean) to service_role;
revoke all on function public.pod_events_history(uuid) from public, anon, authenticated, service_role;
grant execute on function public.pod_events_history(uuid) to authenticated;
