-- L45 (T4A.4, DI/EI): claim and record of the send to the print provider. Nothing here is executed against a database yet.
--   * pod_orders gets manual_send/manual_reason (write-once: not in the guard mutable list; reason trimmed, 3..300 characters,
--     manual_send = reason present). The claim is the ONLY writer; a direct service_role insert is held to the same shape.
--   * pod_send_claim(order, actor, manual, reason): service_role only. Locks the order, then:
--       - live attempt in submitting with a live lease: {status: in_progress} (double click, concurrent request);
--       - live attempt in submitting with an expired lease: lease renewed, {status: resume, create_called}: the caller finds by
--         reference when create_called, and may create only when the provider was never called (last_error null or pod_retry:*);
--       - any other live attempt: the gate says already_sent; a canceled/superseded one: {blocked: already_sent} (resend is L50);
--       - otherwise pod_send_gate (manual flag and reason included); blockers come back as {status: blocked, blockers};
--       - otherwise validates the recipient (pod_recipient_invalid), inserts the attempt (pending > submitting, 10 minute lease),
--         copies destination (ship_to) and lines (pod_order_items, ready print file), picks the shipment method (PROVISIONAL, G8/
--         DI-11: cheapest method quoted for every line in the order currency, by the verified link product, within 7 days, in the
--         provider environment) and returns {status: claimed, ...} with storage keys (the server signs the URLs).
--   * pod_send_record(attempt, version, outcome, state, external_id, error): service_role only. Outcomes:
--       calling (write-ahead, last_error pod_create_called, before the provider call), retry (provider NOT called: last_error
--       pod_retry:<code>, lease expires now so the next click resumes and may create), unknown (stays submitting, lease +5 min),
--       miss (resume found nothing: last_error pod_not_found:N, lease +5 min; becomes failed only after 30 minutes since sent_at
--       AND 3 misses, else the attempt waits for reconciliation), submitted (external id write-once; submitted/accepted/printed/
--       shipped; lease cleared), failed (last_error only a [a-z0-9_.:-] code, never a provider body or PII). A late submitted on an
--       attempt already failed changes nothing and returns {late: true} (the order exists at the provider: L50 MUST search by
--       reference and reconcile before any -R{n} resend). A stale version raises version_conflict.
--   * pod_send_stuck_list(limit): submitting attempts whose lease expired and whose provider call may have happened, for the resume sweeper (job pod.resume).
--   * pod_send_payload is internal (revoked). No new action, no role assignment.
-- Error codes: pod_send_actor_invalid, pod_send_reason_required, pod_recipient_invalid, pod_shipment_method_missing (new);
--   pod_order_invalid, pod_provider_inactive, pod_item_invalid, pod_state_invalid, version_conflict (existing).

alter table public.pod_orders
  add column manual_send   boolean not null default false,
  add column manual_reason text check (
    manual_reason is null or (manual_reason = btrim(manual_reason) and char_length(manual_reason) between 3 and 300)),
  add constraint pod_orders_manual_check check (manual_send = (manual_reason is not null));

grant select (manual_send, manual_reason) on table public.pod_orders to authenticated;

create function public.pod_send_payload(p_pod_order uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'pod_order_id', p.id,
    'order_id', p.order_id,
    'reference_id', p.reference_id,
    'customer_reference', o.number,
    'provider', p.provider,
    'currency', p.currency,
    'shipment_method', p.shipment_method,
    'ship_to', p.ship_to,
    'version', (select p2.version from public.pod_orders p2 where p2.id = p.id),
    'lease_expires_at', p.lease_expires_at,
    'create_called', p.last_error is not null and p.last_error not like 'pod_retry:%',
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
               'item_reference', i.item_reference, 'product_uid', i.product_uid, 'quantity', i.quantity,
               'storage_key', f.storage_key, 'mime', f.mime)
             order by i.item_reference)
        from public.pod_order_items i
        join public.print_files f on f.id = i.print_file_id
       where i.pod_order_id = p.id), '[]'::jsonb))
  from public.pod_orders p
  join public.orders o on o.id = p.order_id
  where p.id = p_pod_order
$$;

create function public.pod_send_claim(
  p_order uuid, p_actor uuid, p_manual boolean default false, p_reason text default null
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_lease constant interval := interval '10 minutes';
  v_manual boolean := coalesce(p_manual, false);
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  o public.orders;
  v_live public.pod_orders;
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
  if not found and exists (select 1 from public.pod_orders where order_id = p_order) then
    return jsonb_build_object('status', 'blocked', 'blockers', jsonb_build_array('already_sent'));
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

  insert into public.pod_orders
    (order_id, provider, attempt_no, reference_id, ship_to, shipment_method, currency, sent_by, manual_send, manual_reason)
  values (p_order, v_provider, 1, o.number, v_ship, v_method, o.currency, p_actor, v_manual, v_reason)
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

create function public.pod_send_record(
  p_pod_order uuid, p_version int, p_outcome text, p_state text default null,
  p_external_id text default null, p_error text default null
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_miss_age constant interval := interval '30 minutes';
  c_miss_max constant int := 3;
  c_wait constant interval := interval '5 minutes';
  v_pod public.pod_orders;
  v_external text := nullif(btrim(coalesce(p_external_id, '')), '');
  v_code text := case when p_error ~ '^[a-z0-9_.:-]{1,100}$' then p_error else 'pod_send_failed' end;
  v_misses int;
begin
  if p_pod_order is null or p_outcome is null
     or p_outcome <> all (array['submitted', 'failed', 'unknown', 'calling', 'retry', 'miss']) then
    raise exception 'pod_order_invalid';
  end if;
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

create function public.pod_send_stuck_list(p_limit int default 20) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'order_id', x.order_id, 'actor', x.sent_by, 'manual', x.manual_send, 'reason', x.manual_reason,
           'age_minutes', floor(extract(epoch from now() - x.sent_at) / 60)::int, 'last_error', x.last_error)
         order by x.sent_at), '[]'::jsonb)
    from (select * from public.pod_orders
           where state = 'submitting' and lease_expires_at <= now()
             and last_error is not null and last_error not like 'pod_retry:%'
           order by sent_at limit least(greatest(coalesce(p_limit, 20), 1), 100)) x
$$;

revoke all on function public.pod_send_payload(uuid) from public, anon, authenticated, service_role;
revoke all on function public.pod_send_claim(uuid, uuid, boolean, text) from public, anon, authenticated, service_role;
grant execute on function public.pod_send_claim(uuid, uuid, boolean, text) to service_role;
revoke all on function public.pod_send_record(uuid, int, text, text, text, text) from public, anon, authenticated, service_role;
grant execute on function public.pod_send_record(uuid, int, text, text, text, text) to service_role;
revoke all on function public.pod_send_stuck_list(int) from public, anon, authenticated, service_role;
grant execute on function public.pod_send_stuck_list(int) to service_role;
