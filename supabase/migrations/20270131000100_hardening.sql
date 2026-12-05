-- L64A hardening (never edits an existing migration; nothing here is executed against a database yet).
--   * pod_exception_open (latest definition: 20270118000100_pod_exceptions.sql, not replaced later): same behavior, but the lock order is now
--     orders -> pod_orders (live attempt, for update) -> pod_exceptions, matching pod_exception_cost_record and the send/event paths. A live
--     attempt that no longer exists still answers an already-open row with replay = true before raising pod_order_invalid.
--   * pod_exception_cost_record (latest: 20270130000100_disputes_exceptions.sql): identical body except the actor must now hold payments.resolve
--     (or be the system admin) instead of pod.send, via the new pod_exception_cost_actor_check. Cost data is financial; the TS gate matches.
--   * Append-only guard on pod_alert_markers (insert-only: written with on conflict do nothing, never updated or deleted).
--     Skipped on purpose: payment_refund_lookup_attempts (upserted and deleted), payment_reconcile_checks (upserted),
--     shop_funnel_events (purged by retention).
-- Grants are unchanged (service_role only).

create function public.pod_exception_cost_actor_check(p_actor uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_actor is null or not exists (
       select 1 from public.profiles pr
         join public.roles r on r.id = pr.role_id
        where pr.id = p_actor and pr.status = 'approved'
          and ((r.key = 'admin' and r.is_system)
               or exists (select 1 from public.role_actions ra where ra.role_id = r.id and ra.action_key = 'payments.resolve'))) then
    raise exception 'pod_exception_actor_invalid';
  end if;
end $$;

create or replace function public.pod_exception_open(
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
  v_live boolean;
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

  select * into p from public.pod_orders where order_id = o.id and state not in ('superseded', 'canceled') for update;
  v_live := found;

  select * into e from public.pod_exceptions where order_id = o.id and kind = p_kind and state = 'open' for update;
  if found then
    return jsonb_build_object('exception_id', e.id, 'version', e.version, 'state', e.state, 'replay', true);
  end if;

  if not v_live then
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

create or replace function public.pod_exception_cost_record(
  p_exception uuid, p_version int, p_actor uuid, p_request_key text, p_cost_kind text, p_bearer text, p_amount_cents bigint,
  p_currency text, p_reprint_pod_order uuid, p_note text
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_key text := nullif(btrim(coalesce(p_request_key, '')), '');
  v_currency text := upper(nullif(btrim(coalesce(p_currency, '')), ''));
  v_order uuid;
  v_bearer text := p_bearer;
  v_amount bigint := p_amount_cents;
  v_country text;
  o public.orders;
  p public.pod_orders;
  e public.pod_exceptions;
  c public.pod_exception_costs;
  rp public.pod_reprints;
  v_id uuid;
begin
  perform public.pod_exception_cost_actor_check(p_actor);
  if p_exception is null or v_key is null or char_length(v_key) not between 8 and 100
     or v_note is null or char_length(v_note) not between 3 and 300
     or p_cost_kind is null or p_cost_kind <> all (array['reshipment', 'return_shipping', 'customs_duty']) then
    raise exception 'pod_exception_cost_invalid';
  end if;
  if p_reprint_pod_order is null then
    if p_bearer is null or p_bearer <> all (array['brand', 'customer', 'gelato_claim'])
       or p_amount_cents is null or p_amount_cents not between 0 and 2147483647
       or v_currency is null or v_currency !~ '^[A-Z]{3}$'
       or not exists (select 1 from public.currencies cu where cu.code = v_currency) then
      raise exception 'pod_exception_cost_invalid';
    end if;
  elsif p_bearer is not null or p_amount_cents is not null or p_cost_kind <> 'reshipment' then
    raise exception 'pod_exception_cost_invalid';
  end if;

  select order_id into v_order from public.pod_exceptions where id = p_exception;
  if not found then
    raise exception 'pod_exception_not_found';
  end if;
  o := public.order_lock(v_order, null);
  select * into e from public.pod_exceptions where id = p_exception;
  if e.pod_order_id is null then
    raise exception 'pod_order_invalid';
  end if;
  select * into p from public.pod_orders where id = e.pod_order_id for share;
  select * into e from public.pod_exceptions where id = p_exception for update;

  if p_reprint_pod_order is not null then
    select * into rp from public.pod_reprints
     where pod_order_id = p_reprint_pod_order and order_id = e.order_id and previous_pod_order_id = e.pod_order_id;
    if not found then
      raise exception 'pod_exception_cost_invalid';
    end if;
    v_bearer := rp.cost_bearer;
    v_currency := rp.currency;
    v_amount := null;
  end if;

  select * into c from public.pod_exception_costs where exception_id = e.id and request_key = v_key;
  if found then
    if c.cost_kind <> p_cost_kind or c.bearer <> v_bearer or c.amount_cents is distinct from v_amount
       or c.currency <> v_currency or c.reprint_pod_order_id is distinct from p_reprint_pod_order then
      raise exception 'pod_exception_cost_conflict';
    end if;
    return jsonb_build_object('cost_id', c.id, 'exception_id', e.id, 'version', e.version, 'state', e.state, 'replay', true);
  end if;
  if v_currency <> all (array[o.currency::text, p.currency::text]) then
    raise exception 'pod_exception_cost_currency';
  end if;
  if e.state = 'open' and (p_version is null or p_version <> e.version) then
    raise exception 'version_conflict';
  end if;
  if (select count(*) from public.pod_exception_costs x where x.exception_id = e.id) >= 20 then
    raise exception 'pod_exception_cost_limit';
  end if;

  v_country := upper(btrim(coalesce(p.ship_to ->> 'country', '')));
  if v_country !~ '^[A-Z]{2}$' then
    raise exception 'pod_order_invalid';
  end if;
  if e.state = 'open' and octet_length(e.action_log::text) + 600 > 20000 then
    raise exception 'pod_exception_log_full';
  end if;

  insert into public.pod_exception_costs
    (exception_id, order_id, pod_order_id, country_code, cost_kind, bearer, amount_cents, currency, reprint_pod_order_id,
     request_key, note, recorded_by)
  values (e.id, e.order_id, p.id, v_country, p_cost_kind, v_bearer, v_amount, v_currency, p_reprint_pod_order, v_key, v_note, p_actor)
  returning id into v_id;
  if e.state = 'open' then
    update public.pod_exceptions
       set action_log = e.action_log || jsonb_build_array(jsonb_build_object(
             'at', now(), 'by', p_actor, 'type', 'cost',
             'text', left(p_cost_kind || '/' || v_bearer || ' ' || coalesce(v_amount::text || ' ' || v_currency, 'reprint') || ': ' || v_note, 300)))
     where id = e.id returning * into e;
  end if;

  insert into public.order_status_log (order_id, action, from_status, to_status, reason, actor_id)
  values (o.id, 'pod_exception_cost', o.status, o.status,
          left(e.kind || ' ' || v_country || ' ' || p_cost_kind || '/' || v_bearer || ' ' || coalesce(v_amount::text || ' ' || v_currency, 'reprint'), 300),
          p_actor);
  return jsonb_build_object('cost_id', v_id, 'exception_id', e.id, 'version', e.version, 'state', e.state, 'replay', false);
end $$;

create trigger pod_alert_markers_no_change_trg
  before update or delete on public.pod_alert_markers for each row execute function public.shop_block_change();
create trigger pod_alert_markers_no_truncate_trg
  before truncate on public.pod_alert_markers for each statement execute function public.shop_block_change();

revoke all on function public.pod_exception_cost_actor_check(uuid) from public, anon, authenticated, service_role;
revoke all on function public.pod_exception_open(text, text, uuid, text, text) from public, anon, authenticated, service_role;
grant execute on function public.pod_exception_open(text, text, uuid, text, text) to service_role;
revoke all on function public.pod_exception_cost_record(uuid, int, uuid, text, text, text, bigint, text, uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function public.pod_exception_cost_record(uuid, int, uuid, text, text, text, bigint, text, uuid, text) to service_role;
