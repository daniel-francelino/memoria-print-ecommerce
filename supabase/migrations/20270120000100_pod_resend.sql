-- L50 (T4A.9, DI/EI): safe resend of a failed attempt to the print provider. Nothing here is executed against a database yet.
--   * A resend is a human decision, never automatic. pod_resend_prepare(pod order, version, actor, reason, confirmed,
--     searched reference, search outcome): service_role only. The actor must be an approved profile that is the system admin or
--     holds pod.send (re-checked here); p_confirmed must be true (pod_resend_unconfirmed); the reason has 3..300 characters
--     (pod_send_reason_required). Locks the order (order_lock) before the attempt, then:
--       - the attempt is already superseded and its direct successor is live: {status: in_progress} (double click, nothing changes);
--       - only a FAILED attempt without an external id can be resent (pod_resend_not_allowed): never canceled (documented, final),
--         never submitted/accepted/printed/shipped/delivered/cancel_requested, never one the provider already knows;
--       - stale version -> version_conflict;
--       - the server must have searched the provider by the PREVIOUS reference: p_searched_reference = the attempt reference and
--         p_search_outcome = none, else pod_resend_search_required; found -> pod_resend_found (the order exists at the provider:
--         reconcile, never resend; a late create replay already answers late);
--       - blockers come back as {status: blocked, blockers}: every send gate blocker except already_sent (manual send, so a paused
--         market passes; pay first, refund_pending, payment_disputed, review_hold, approvals, files still apply), plus
--         refund_exists (any refund of the order requested, pending or succeeded);
--       - otherwise the attempt becomes superseded, pod_send_claim creates attempt n+1 (reference <number>-R<n>, manual send with
--         the reason, confirmed_previous_failed_by/at, resend_searched_reference/at) and its answer (status claimed) is returned.
--         Anything but claimed raises pod_resend_blocked, which rolls the supersede back. One order_status_log entry
--         (pod_resend) records actor, references and reason.
--   * pod_orders gets resend_searched_reference/resend_searched_at (write-once, set only by the claim; both set from attempt 2).
--   * pod_send_claim (create or replace, diffed against 20270115000100_pod_send.sql): attempt_no and reference come from the
--     previous attempt (1 when none); with no live attempt and a previous one it still answers {blocked: already_sent} unless the
--     transaction-local flag app.pod_resend = 1 is set (only pod_resend_prepare) and the previous attempt is superseded.
--   * pod_orders_guard (create or replace, diffed against 20270119000200_pod_cancel_retry.sql): failed > superseded and an INSERT
--     with attempt_no > 1 now also require the transaction-local flag app.pod_resend (only pod_resend_prepare sets it), so no
--     direct write can skip the search proof, the confirmation or the gate. Everything else (incl. the L49 cancel retry) is unchanged.
--   * Extra rules: the failed attempt must be at least 15 minutes old (updated_at; the provider search may lag) else
--     {blocked: resend_too_soon}; p_searched_at (the search time, from the caller) must be at most 5 minutes old and is stored as
--     resend_searched_at; in_progress is answered only when the successor is pending or submitting (else pod_resend_not_allowed).
--     A provider that already has the order is NOT reconciled here (failed never returns to submitted): the UI asks for a manual check.
--   * No new action, no role assignment.
-- Error codes: pod_resend_unconfirmed, pod_resend_not_allowed, pod_resend_search_required, pod_resend_found, pod_resend_blocked
--   (new); pod_send_actor_invalid, pod_send_reason_required, pod_order_invalid, version_conflict (existing).

alter table public.pod_orders
  add column resend_searched_reference text check (
    resend_searched_reference is null or resend_searched_reference ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$'),
  add column resend_searched_at timestamptz,
  add constraint pod_orders_resend_search_check check (
    (resend_searched_reference is null) = (resend_searched_at is null)
    and (attempt_no = 1 or resend_searched_reference is not null)) not valid;

grant select (resend_searched_reference, resend_searched_at) on table public.pod_orders to authenticated;

create or replace function public.pod_send_claim(
  p_order uuid, p_actor uuid, p_manual boolean default false, p_reason text default null
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_lease constant interval := interval '10 minutes';
  v_manual boolean := coalesce(p_manual, false);
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  o public.orders;
  v_live public.pod_orders;
  v_prev public.pod_orders;
  v_resend boolean := coalesce(current_setting('app.pod_resend', true), '') = '1';
  v_attempt int;
  v_pod public.pod_orders;
  v_blockers text[];
  v_provider text;
  v_env text;
  v_country text;
  v_addr jsonb;
  v_email text;
  v_phone text;
  v_phone_c text;
  v_name text;
  v_method text;
  v_ship jsonb;
  v_item public.order_items;
  v_link public.pod_variant_links;
  v_file public.print_files;
begin
  if p_order is null or p_actor is null
     or not exists (select 1 from public.profiles pr where pr.id = p_actor and pr.status = 'approved') then
    raise exception 'pod_send_actor_invalid';
  end if;
  if v_manual then
    if v_reason is null or char_length(v_reason) < 3 or char_length(v_reason) > 300 then
      raise exception 'pod_send_reason_required';
    end if;
    if not exists (
         select 1 from public.profiles pr
           join public.roles r on r.id = pr.role_id
          where pr.id = p_actor and pr.status = 'approved'
            and ((r.key = 'admin' and r.is_system)
                 or exists (select 1 from public.role_actions ra where ra.role_id = r.id and ra.action_key = 'pod.send'))) then
      raise exception 'pod_send_actor_invalid';
    end if;
  else
    v_reason := null;
  end if;

  select * into o from public.orders where id = p_order for no key update;
  if not found then
    raise exception 'pod_order_invalid';
  end if;

  select * into v_live from public.pod_orders
   where order_id = p_order and state not in ('superseded', 'canceled') for update;
  if found and v_live.state = 'submitting' then
    if v_live.lease_expires_at > now() then
      return jsonb_build_object('status', 'in_progress', 'pod_order_id', v_live.id, 'reference_id', v_live.reference_id);
    end if;
    update public.pod_orders set lease_expires_at = now() + c_lease where id = v_live.id;
    return jsonb_build_object('status', 'resume') || public.pod_send_payload(v_live.id);
  end if;
  if not found then
    select * into v_prev from public.pod_orders where order_id = p_order order by attempt_no desc limit 1;
    if found and not (v_resend and v_prev.state = 'superseded') then
      return jsonb_build_object('status', 'blocked', 'blockers', jsonb_build_array('already_sent'));
    end if;
  end if;

  v_blockers := public.pod_send_gate(p_order, v_manual, v_reason);
  if cardinality(v_blockers) > 0 then
    return jsonb_build_object('status', 'blocked', 'blockers', to_jsonb(v_blockers));
  end if;

  select l.provider into v_provider
    from public.order_items i
    join public.pod_variant_links l on l.variant_id = i.variant_id and l.status = 'verified'
   where i.order_id = p_order and i.quantity - i.quantity_cancelled > 0
   order by i.line_no limit 1;
  if v_provider is null then
    raise exception 'pod_order_invalid';
  end if;
  select pp.environment into v_env from public.pod_providers pp where pp.code = v_provider and pp.active;
  if not found then
    raise exception 'pod_provider_inactive';
  end if;

  v_addr := case when jsonb_typeof(o.delivery_address) = 'object' then o.delivery_address else '{}'::jsonb end;
  v_country := upper(btrim(coalesce(v_addr ->> 'country', '')));
  select c.customer_email, c.customer_phone into v_email, v_phone
    from public.shop_checkouts c where c.order_id = p_order order by c.created_at desc limit 1;
  if v_email is null and o.customer_id is not null then
    select cu.email, cu.phone into v_email, v_phone_c from public.customers cu where cu.id = o.customer_id;
    v_phone := coalesce(nullif(btrim(coalesce(v_phone, '')), ''), v_phone_c);
  end if;
  v_email := nullif(btrim(coalesce(v_email, '')), '');
  v_name := nullif(btrim(coalesce(v_addr ->> 'recipient', v_addr ->> 'name', '')), '');
  if v_email is null or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+$' or char_length(v_email) > 254
     or v_name is null
     or nullif(btrim(coalesce(v_addr ->> 'line1', '')), '') is null
     or nullif(btrim(coalesce(v_addr ->> 'city', '')), '') is null
     or nullif(btrim(coalesce(v_addr ->> 'postalCode', '')), '') is null
     or v_country !~ '^[A-Z]{2}$' then
    raise exception 'pod_recipient_invalid';
  end if;
  v_ship := jsonb_strip_nulls(jsonb_build_object(
    'name', v_name,
    'email', v_email,
    'phone', nullif(btrim(coalesce(v_phone, '')), ''),
    'line1', btrim(v_addr ->> 'line1'),
    'line2', nullif(btrim(coalesce(v_addr ->> 'line2', '')), ''),
    'city', btrim(v_addr ->> 'city'),
    'region', nullif(btrim(coalesce(v_addr ->> 'region', '')), ''),
    'postalCode', btrim(v_addr ->> 'postalCode'),
    'country', v_country));

  with lines as (
    select distinct i.variant_id from public.order_items i
     where i.order_id = p_order and i.quantity - i.quantity_cancelled > 0
  ), latest as (
    select distinct on (q.variant_id, q.shipment_method) q.variant_id, q.shipment_method, q.shipping_cents
      from public.pod_cost_quotes q
      join lines l on l.variant_id = q.variant_id
      join public.pod_variant_links lk on lk.id = q.link_id and lk.status = 'verified' and lk.product_uid = q.product_uid
     where q.provider = v_provider and q.environment = v_env and q.country_code = v_country
       and q.currency = o.currency and q.quoted_at > now() - interval '7 days'
       and q.shipment_method is not null
     order by q.variant_id, q.shipment_method, q.quoted_at desc, q.id desc
  )
  select t.shipment_method into v_method
    from latest t
   group by t.shipment_method
  having count(*) = (select count(*) from lines)
   order by sum(coalesce(t.shipping_cents, 2147483647)::bigint), t.shipment_method
   limit 1;
  if v_method is null then
    raise exception 'pod_shipment_method_missing';
  end if;

  v_attempt := coalesce(v_prev.attempt_no, 0) + 1;
  insert into public.pod_orders
    (order_id, provider, attempt_no, reference_id, ship_to, shipment_method, currency, sent_by, manual_send, manual_reason,
     confirmed_previous_failed_by, confirmed_previous_failed_at, resend_searched_reference, resend_searched_at)
  values (p_order, v_provider, v_attempt, o.number || case when v_attempt = 1 then '' else '-R' || v_attempt end, v_ship,
          v_method, o.currency, p_actor, v_manual, v_reason,
          case when v_attempt > 1 then p_actor end, case when v_attempt > 1 then now() end,
          case when v_attempt > 1 then v_prev.reference_id end,
          case when v_attempt > 1 then coalesce(nullif(current_setting('app.pod_resend_searched_at', true), '')::timestamptz, now()) end)
  returning * into v_pod;

  for v_item in
    select * from public.order_items where order_id = p_order and quantity - quantity_cancelled > 0 order by line_no
  loop
    select * into v_link from public.pod_variant_links
     where variant_id = v_item.variant_id and provider = v_provider and status = 'verified';
    select f.* into v_file from public.print_files f
     where f.link_id = v_link.id and f.variant_id = v_item.variant_id and f.status = 'ready'
       and case when v_item.art_approval or v_item.offer = 'custom'
             then exists (select 1 from public.order_attachments oa where oa.id = f.order_attachment_id and oa.order_id = p_order)
             else f.order_attachment_id is null
                  or exists (select 1 from public.order_attachments oa where oa.id = f.order_attachment_id and oa.order_id = p_order)
           end
     order by (f.order_attachment_id is not null) desc, f.created_at desc, f.id
     limit 1;
    if not found then
      raise exception 'pod_item_invalid';
    end if;
    insert into public.pod_order_items
      (pod_order_id, order_id, order_item_id, item_reference, product_uid, quantity, print_file_id)
    values (v_pod.id, p_order, v_item.id, v_pod.reference_id || '-' || v_item.line_no, v_link.product_uid,
            v_item.quantity - v_item.quantity_cancelled, v_file.id);
  end loop;

  update public.pod_orders set state = 'submitting', lease_expires_at = now() + c_lease where id = v_pod.id;
  return jsonb_build_object('status', 'claimed') || public.pod_send_payload(v_pod.id);
end $$;

create or replace function public.pod_orders_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  o public.orders;
  prev public.pod_orders;
  v_retry boolean := coalesce(current_setting('app.pod_not_canceled', true), '') = '1';
  v_resend boolean := coalesce(current_setting('app.pod_resend', true), '') = '1';
  mutable text[] := array['state', 'external_id', 'last_error', 'blocked_reason', 'billed_cents', 'lease_expires_at',
                          'cancel_from_state', 'version', 'updated_at'];
  ranks text[] := array['pending', 'submitting', 'submitted', 'accepted', 'printed', 'shipped', 'delivered'];
  transitions text[] := array[
    'pending>submitting', 'pending>canceled',
    'submitting>submitted', 'submitting>accepted', 'submitting>printed', 'submitting>shipped', 'submitting>failed',
    'submitted>accepted', 'submitted>printed', 'submitted>shipped', 'submitted>delivered', 'submitted>failed',
    'submitted>cancel_requested', 'submitted>canceled',
    'accepted>printed', 'accepted>shipped', 'accepted>delivered', 'accepted>failed',
    'accepted>cancel_requested', 'accepted>canceled',
    'printed>shipped', 'printed>delivered', 'printed>failed', 'printed>canceled',
    'shipped>delivered',
    'failed>superseded', 'failed>canceled',
    'cancel_requested>accepted', 'cancel_requested>printed', 'cancel_requested>shipped',
    'cancel_requested>delivered', 'cancel_requested>failed', 'cancel_requested>canceled'
  ];
begin
  if tg_op = 'INSERT' then
    if new.state <> 'pending' or new.external_id is not null or new.billed_cents is not null or new.cancel_from_state is not null
       or new.lease_expires_at is not null or new.last_error is not null then
      raise exception 'pod_order_invalid';
    end if;
    select * into o from public.orders where id = new.order_id for share;
    if not found then
      raise exception 'pod_order_invalid';
    end if;
    perform 1 from public.receivables where order_id = new.order_id for share;
    if cardinality(public.pod_send_hard_blockers(new.order_id)) > 0 then
      raise exception 'pod_send_blocked';
    end if;
    if new.reference_id <> o.number || (case when new.attempt_no = 1 then '' else '-R' || new.attempt_no end) then
      raise exception 'pod_reference_invalid';
    end if;
    if exists (select 1 from public.pod_orders where order_id = new.order_id and attempt_no >= new.attempt_no) then
      raise exception 'pod_order_invalid';
    end if;
    if new.attempt_no > 1 and not v_resend then
      raise exception 'pod_order_invalid';
    end if;
    if new.attempt_no > 1 then
      select * into prev from public.pod_orders
       where order_id = new.order_id and attempt_no = new.attempt_no - 1 for update;
      if not found or prev.state <> 'superseded' then
        raise exception 'pod_order_invalid';
      end if;
    end if;
    new.version := 1;
    new.created_at := now();
    new.updated_at := new.created_at;
    return new;
  end if;

  if old.state in ('canceled', 'superseded') then
    raise exception 'pod_order_immutable';
  end if;
  if new.state = 'cancel_requested' and old.state <> 'cancel_requested' then
    new.cancel_from_state := old.state;
  elsif v_retry and old.state = 'cancel_requested' and new.state = old.cancel_from_state and new.cancel_from_state is null then
    null;
  elsif new.cancel_from_state is distinct from old.cancel_from_state then
    raise exception 'pod_order_immutable';
  end if;
  if (to_jsonb(new) - mutable) is distinct from (to_jsonb(old) - mutable)
     or (old.external_id is not null and new.external_id is distinct from old.external_id)
     or (old.billed_cents is not null and new.billed_cents is distinct from old.billed_cents) then
    raise exception 'pod_order_immutable';
  end if;
  if old.state = 'failed' and new.state = 'superseded' and not v_resend then
    raise exception 'pod_state_invalid';
  end if;
  if new.state <> old.state and (old.state || '>' || new.state) <> all (transitions)
     and not (v_retry and old.state = 'cancel_requested' and new.state = old.cancel_from_state) then
    raise exception 'pod_state_invalid';
  end if;
  if old.state = 'cancel_requested' and new.state <> old.state
     and array_position(ranks, new.state) < array_position(ranks, old.cancel_from_state) then
    raise exception 'pod_state_invalid';
  end if;
  if old.state = 'pending' and new.state = 'submitting' then
    perform 1 from public.orders where id = new.order_id for share;
    perform 1 from public.receivables where order_id = new.order_id for share;
    if cardinality(public.pod_send_hard_blockers(new.order_id)) > 0 then
      raise exception 'pod_send_blocked';
    end if;
  end if;
  if old.state = 'cancel_requested' and new.state in ('printed', 'shipped', 'delivered') then
    perform public.pod_cancel_refund_alert(old);
  end if;
  new.version := old.version + 1;
  new.updated_at := now();
  return new;
end $$;

create function public.pod_resend_prepare(
  p_pod_order uuid, p_version int, p_actor uuid, p_reason text, p_confirmed boolean,
  p_searched_reference text, p_search_outcome text, p_searched_at timestamptz
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_min_age constant interval := interval '15 minutes';
  c_search_max_age constant interval := interval '5 minutes';
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_order uuid;
  o public.orders;
  p public.pod_orders;
  v_next public.pod_orders;
  v_blockers text[];
  v_claim jsonb;
begin
  if not public.payment_actor_has_action(p_actor, 'pod.send') then
    raise exception 'pod_send_actor_invalid';
  end if;
  if p_confirmed is distinct from true then
    raise exception 'pod_resend_unconfirmed';
  end if;
  if p_pod_order is null or v_reason is null or char_length(v_reason) not between 3 and 300 then
    raise exception 'pod_send_reason_required';
  end if;

  select order_id into v_order from public.pod_orders where id = p_pod_order;
  if not found then
    raise exception 'pod_order_invalid';
  end if;
  o := public.order_lock(v_order, null);
  select * into p from public.pod_orders where id = p_pod_order for update;

  if p.state = 'superseded' then
    select * into v_next from public.pod_orders
     where order_id = v_order and attempt_no = p.attempt_no + 1 and state in ('pending', 'submitting');
    if found then
      return jsonb_build_object('status', 'in_progress', 'pod_order_id', v_next.id, 'reference_id', v_next.reference_id);
    end if;
  end if;
  if p.state <> 'failed' or p.external_id is not null then
    raise exception 'pod_resend_not_allowed';
  end if;
  if p_version is distinct from p.version then
    raise exception 'version_conflict';
  end if;
  if now() - p.updated_at < c_min_age then
    return jsonb_build_object('status', 'blocked', 'blockers', jsonb_build_array('resend_too_soon'));
  end if;

  if p_search_outcome = 'found' then
    raise exception 'pod_resend_found';
  end if;
  if p_search_outcome is distinct from 'none' or p_searched_reference is distinct from p.reference_id
     or p_searched_at is null or p_searched_at < now() - c_search_max_age or p_searched_at > now() + interval '1 minute' then
    raise exception 'pod_resend_search_required';
  end if;

  select coalesce(array_agg(t.b order by t.ord), '{}') into v_blockers
    from unnest(public.pod_send_gate(v_order, true, v_reason)) with ordinality as t(b, ord)
   where t.b <> 'already_sent';
  if exists (select 1 from public.payment_refunds pr
               join public.receivables rc on rc.id = pr.receivable_id
              where rc.order_id = v_order and pr.state in ('requested', 'pending', 'succeeded')) then
    v_blockers := array_append(v_blockers, 'refund_exists'::text);
  end if;
  if cardinality(v_blockers) > 0 then
    return jsonb_build_object('status', 'blocked', 'blockers', to_jsonb(v_blockers));
  end if;

  perform set_config('app.pod_resend', '1', true);
  perform set_config('app.pod_resend_searched_at', p_searched_at::text, true);
  update public.pod_orders set state = 'superseded' where id = p.id;
  v_claim := public.pod_send_claim(v_order, p_actor, true, v_reason);
  perform set_config('app.pod_resend', '', true);
  perform set_config('app.pod_resend_searched_at', '', true);
  if v_claim ->> 'status' is distinct from 'claimed' then
    raise exception 'pod_resend_blocked';
  end if;

  insert into public.order_status_log (order_id, action, from_status, to_status, reason, actor_id)
  values (o.id, 'pod_resend', o.status, o.status,
          left(p.reference_id || ' > ' || (v_claim ->> 'reference_id') || ': ' || v_reason, 300), p_actor);
  return v_claim;
end $$;

revoke all on function public.pod_send_claim(uuid, uuid, boolean, text) from public, anon, authenticated, service_role;
grant execute on function public.pod_send_claim(uuid, uuid, boolean, text) to service_role;
revoke all on function public.pod_resend_prepare(uuid, int, uuid, text, boolean, text, text, timestamptz)
  from public, anon, authenticated, service_role;
grant execute on function public.pod_resend_prepare(uuid, int, uuid, text, boolean, text, text, timestamptz) to service_role;
