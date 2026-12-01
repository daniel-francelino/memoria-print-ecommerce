-- L60 (T5.1 + T5.2, DI/EI): custom order -> quote accepted -> payment link, and the art approval bound to the file sent.
-- Nothing here is executed against a database yet. Verified against the real schema before adding anything: order_quotes
-- (accepted/superseded, versioned by send_order_quote), order_art_versions + finalize_order_art (a new art after approval
-- sends the line back to approval and clears approved_at), receivable created by confirm_order, payment_session_create
-- (kind receivable), pod_send_gate (art_not_approved already hard). Only these gaps are new:
--   * site_custom_requests.order_id (unique): one order per request; custom_request_attach_order(request, order, version),
--     authenticated, site.requests + orders.view; the customer must already exist (site_convert_custom_request). Idempotent
--     for the same pair; the order customer must be the request customer; cancelled orders refused. Lock order: orders, request.
--   * custom_order_link_prepare(order, idem, actor): service_role only. Requires a custom order (a custom line or a linked
--     request), an open order (confirmed/in_progress/ready), the CURRENT quote accepted (a new quote supersedes the
--     acceptance, and quotes only exist while the order is a draft, so no live session survives a re-quote), the
--     receivable due equal to the accepted total in the order currency (D10: paid in full, no deposit model), and an amount
--     left to collect. The amount is the one still to collect, derived here, never sent by the caller. The session is created by
--     payment_session_create (single open session per receivable, the previous one is superseded and returned to be expired
--     at the provider), valid 24 hours.
--   * pod_art_approved(item) / pod_art_file_ok(item, attachment): internal, revoked. The line is approved when approved_at
--     is set and the latest art version is approved. The print file must come from that approved
--     version. Only art_approval/custom lines are checked. pod_send_hard_blockers, pod_send_blockers (print_file_invalid)
--     and pod_order_items_guard are re-created from 20270114000100 with only that difference; no new blocker code.
-- Hardening: art/custom lines need an approved latest art version (no versions = not approved) whose attachment has purpose art;
--   attach refuses a null version; a bad quote snapshot is quote_total_mismatch; cancelled lines do not make an order custom;
--   site_update_custom_request refuses a request linked to an order (request_linked). No order delete flow exists (restrict is safe).
-- Error codes: custom_order_required, quote_not_accepted, quote_total_mismatch, payment_not_due, request_not_found,
--   request_linked, request_customer_required, request_already_converted, request_order_mismatch, order_already_linked, order_cancelled (new);
--   forbidden, order_not_found, order_not_open, version_conflict, receivable_not_found,
--   payment_session_* and gateway_record_invalid (existing).

alter table public.site_custom_requests
  add column order_id uuid unique references public.orders (id) on delete restrict;

create function public.pod_art_approved(p_item uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((
    select i.approved_at is not null
           and exists (select 1 from public.order_art_versions v
                        where v.item_id = i.id and v.state = 'approved'
                          and v.number = (select max(x.number) from public.order_art_versions x where x.item_id = i.id))
      from public.order_items i where i.id = p_item
  ), false)
$$;

create function public.pod_art_file_ok(p_item uuid, p_attachment uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.order_art_versions v
                   join public.order_attachments oa on oa.id = v.attachment_id
                  where v.item_id = p_item and v.state = 'approved' and v.attachment_id = p_attachment
                    and oa.purpose = 'art'
                    and v.number = (select max(x.number) from public.order_art_versions x where x.item_id = p_item))
$$;

create or replace function public.pod_send_hard_blockers(p_order uuid) returns text[]
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  o public.orders;
  r text[] := '{}';
  addr jsonb;
  country text;
  m_state text;
begin
  select * into o from public.orders where id = p_order;
  if not found then
    return array['order_not_found'];
  end if;

  if o.status <> all (array['confirmed', 'in_progress', 'ready']) then
    r := r || 'order_not_open'::text;
  end if;
  if not public.pod_order_paid(p_order) then
    r := r || 'no_payment'::text;
  end if;
  if exists (
       select 1 from public.payment_disputes d
         join public.payments p on p.id = d.payment_id
         join public.receivables rc on rc.id = p.receivable_id
        where rc.order_id = p_order and d.state in ('needs_response', 'under_review')) then
    r := r || 'payment_disputed'::text;
  end if;
  if exists (
       select 1 from public.payment_refunds pr
         join public.receivables rc on rc.id = pr.receivable_id
        where rc.order_id = p_order and pr.state in ('requested', 'pending')) then
    r := r || 'refund_pending'::text;
  end if;
  if exists (
       select 1 from public.payment_exceptions e
         join public.payment_sessions s on s.id = e.session_id
        where s.order_id = p_order and e.state = 'open')
     or exists (select 1 from public.pod_exceptions x where x.order_id = p_order and x.state = 'open') then
    r := r || 'review_hold'::text;
  end if;

  addr := case when jsonb_typeof(o.delivery_address) = 'object' then o.delivery_address else '{}'::jsonb end;
  country := upper(btrim(coalesce(addr ->> 'country', '')));
  if o.delivery_method <> 'shipping'
     or country !~ '^[A-Z]{2}$'
     or nullif(btrim(coalesce(addr ->> 'recipient', addr ->> 'name', '')), '') is null
     or nullif(btrim(coalesce(addr ->> 'line1', '')), '') is null
     or nullif(btrim(coalesce(addr ->> 'city', '')), '') is null
     or nullif(btrim(coalesce(addr ->> 'postalCode', '')), '') is null then
    r := r || 'address_incomplete'::text;
  end if;
  if country ~ '^[A-Z]{2}$' then
    select m.state into m_state from public.markets m where m.country_code = country;
    if m_state is null or m_state in ('closed', 'waitlist') then
      r := r || 'market_closed'::text;
    end if;
  end if;

  if exists (
       select 1 from public.order_items i
        where i.order_id = p_order and i.quantity - i.quantity_cancelled > 0
          and (i.art_approval or i.offer = 'custom') and not public.pod_art_approved(i.id)) then
    r := r || 'art_not_approved'::text;
  end if;
  return r;
end $$;

create or replace function public.pod_send_blockers(p_order uuid, p_manual boolean) returns text[]
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  c_order constant text[] := array[
    'order_not_found', 'manual_reason_required', 'order_not_open', 'no_payment', 'payment_disputed', 'refund_pending',
    'review_hold', 'market_closed', 'market_paused', 'address_incomplete', 'no_items', 'no_variant_link',
    'provider_mismatch', 'destination_unverified', 'print_file_invalid', 'art_not_approved', 'invoice_required',
    'already_sent'];
  o public.orders;
  r text[];
  country text;
  m_state text;
  it public.order_items;
  lk public.pod_variant_links;
  lines int := 0;
  providers text[] := '{}';
begin
  r := public.pod_send_hard_blockers(p_order);
  if r = array['order_not_found'] then
    return r;
  end if;
  select * into o from public.orders where id = p_order;

  if exists (select 1 from public.pod_orders where order_id = p_order and state not in ('superseded', 'canceled')) then
    r := r || 'already_sent'::text;
  end if;
  if not public.shop_order_invoice_ok(p_order) then
    r := r || 'invoice_required'::text;
  end if;

  country := upper(btrim(coalesce(case when jsonb_typeof(o.delivery_address) = 'object' then o.delivery_address ->> 'country' end, '')));
  if country ~ '^[A-Z]{2}$' then
    select m.state into m_state from public.markets m where m.country_code = country;
    if m_state = 'paused' and not coalesce(p_manual, false) then
      r := r || 'market_paused'::text;
    end if;
  end if;

  for it in
    select * from public.order_items where order_id = p_order and quantity - quantity_cancelled > 0 order by line_no
  loop
    lines := lines + 1;
    select * into lk from public.pod_variant_links where variant_id = it.variant_id and status = 'verified';
    if not found then
      r := r || 'no_variant_link'::text;
      continue;
    end if;
    providers := providers || lk.provider;
    if country ~ '^[A-Z]{2}$' and not exists (
         select 1 from public.pod_variant_destinations d
          where d.link_id = lk.id and d.country_code = country and d.status = 'verified') then
      r := r || 'destination_unverified'::text;
    end if;
    if not exists (
         select 1 from public.print_files pf
          where pf.link_id = lk.id and pf.variant_id = it.variant_id and pf.status = 'ready'
            and case when it.art_approval or it.offer = 'custom'
                  then exists (select 1 from public.order_attachments oa
                                where oa.id = pf.order_attachment_id and oa.order_id = p_order)
                       and public.pod_art_file_ok(it.id, pf.order_attachment_id)
                  else pf.order_attachment_id is null or exists (
                         select 1 from public.order_attachments oa
                          where oa.id = pf.order_attachment_id and oa.order_id = p_order)
                end) then
      r := r || 'print_file_invalid'::text;
    end if;
  end loop;
  if lines = 0 then
    r := r || 'no_items'::text;
  end if;
  if (select count(distinct x) from unnest(providers) as x) > 1 then
    r := r || 'provider_mismatch'::text;
  end if;

  return coalesce((select array_agg(c order by ord) from unnest(c_order) with ordinality as t(c, ord) where c = any (r)), '{}');
end $$;

create or replace function public.pod_order_items_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  p public.pod_orders;
  oi public.order_items;
  pf public.print_files;
  lk public.pod_variant_links;
begin
  if tg_op = 'INSERT' then
    select * into p from public.pod_orders where id = new.pod_order_id for share;
    if not found or p.state <> 'pending' then
      raise exception 'pod_item_invalid';
    end if;
    select * into oi from public.order_items where id = new.order_item_id and order_id = new.order_id;
    if not found or new.quantity > oi.quantity - oi.quantity_cancelled then
      raise exception 'pod_item_invalid';
    end if;
    if new.item_reference <> p.reference_id || '-' || oi.line_no then
      raise exception 'pod_reference_invalid';
    end if;
    if (oi.art_approval or oi.offer = 'custom') and not public.pod_art_approved(oi.id) then
      raise exception 'pod_item_invalid';
    end if;
    select * into lk from public.pod_variant_links
     where variant_id = oi.variant_id and provider = p.provider and status = 'verified' and product_uid = new.product_uid;
    if not found then
      raise exception 'pod_item_invalid';
    end if;
    select * into pf from public.print_files where id = new.print_file_id;
    if not found or pf.status <> 'ready' or pf.variant_id <> oi.variant_id or pf.link_id <> lk.id then
      raise exception 'pod_item_invalid';
    end if;
    if (pf.order_attachment_id is not null or oi.art_approval or oi.offer = 'custom') and not exists (
         select 1 from public.order_attachments where id = pf.order_attachment_id and order_id = new.order_id) then
      raise exception 'pod_item_invalid';
    end if;
    if (oi.art_approval or oi.offer = 'custom') and not public.pod_art_file_ok(oi.id, pf.order_attachment_id) then
      raise exception 'pod_item_invalid';
    end if;
    new.created_at := now();
    return new;
  end if;

  if (to_jsonb(new) - 'file_url_expires_at') is distinct from (to_jsonb(old) - 'file_url_expires_at') then
    raise exception 'pod_order_immutable';
  end if;
  select * into p from public.pod_orders where id = old.pod_order_id;
  if p.state in ('canceled', 'superseded') then
    raise exception 'pod_order_immutable';
  end if;
  return new;
end $$;

create function public.custom_request_attach_order(p_request uuid, p_order uuid, p_version int) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  o public.orders;
  q public.site_custom_requests;
begin
  if not (public.has_action('site.requests') and public.has_action('orders.view')) then
    raise exception 'forbidden';
  end if;
  if p_version is null then
    raise exception 'version_conflict';
  end if;
  select * into o from public.orders where id = p_order for update;
  if not found then
    raise exception 'order_not_found';
  end if;
  select * into q from public.site_custom_requests where id = p_request for update;
  if not found then
    raise exception 'request_not_found';
  end if;
  if q.order_id = p_order then
    return p_order;
  end if;
  if q.order_id is not null then
    raise exception 'request_already_converted';
  end if;
  if o.status = 'cancelled' then
    raise exception 'order_cancelled';
  end if;
  if q.customer_id is null then
    raise exception 'request_customer_required';
  end if;
  if o.customer_id is distinct from q.customer_id then
    raise exception 'request_order_mismatch';
  end if;
  if exists (select 1 from public.site_custom_requests x where x.order_id = p_order) then
    raise exception 'order_already_linked';
  end if;
  if q.version <> p_version then
    raise exception 'version_conflict';
  end if;
  update public.site_custom_requests
     set order_id = p_order, status = 'converted', handled_at = coalesce(handled_at, now()),
         handled_by = coalesce(handled_by, auth.uid()), version = version + 1
   where id = p_request;
  perform public.resolve_notifications('site_custom_request', p_request, 'site.custom_request');
  perform public.order_log(p_order, 'custom_request_linked', o.status, o.status, 'Pedido nº ' || q.number);
  return p_order;
end $$;

create function public.custom_order_link_prepare(p_order uuid, p_idem text, p_actor uuid default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  o public.orders;
  q public.order_quotes;
  r public.receivables;
  v_total bigint;
  v_collect bigint;
  v_session jsonb;
  v_email text;
  v_language text;
begin
  select * into o from public.orders where id = p_order for update;
  if not found then
    raise exception 'order_not_found';
  end if;
  if not (exists (select 1 from public.order_items i where i.order_id = p_order and i.offer = 'custom'
                    and i.quantity - i.quantity_cancelled > 0)
          or exists (select 1 from public.site_custom_requests x where x.order_id = p_order)) then
    raise exception 'custom_order_required';
  end if;
  if o.status <> all (array['confirmed', 'in_progress', 'ready']) then
    raise exception 'order_not_open';
  end if;

  select * into q from public.order_quotes
   where order_id = p_order and status <> 'superseded' order by version desc limit 1;
  if not found or q.status <> 'accepted' then
    raise exception 'quote_not_accepted';
  end if;

  select * into r from public.receivables where order_id = p_order for update;
  if not found then
    raise exception 'receivable_not_found';
  end if;
  v_total := case when q.snapshot ->> 'totalCents' ~ '^[0-9]{1,15}$' then (q.snapshot ->> 'totalCents')::bigint end;
  if coalesce(q.snapshot ->> 'currency', o.currency) <> o.currency or r.currency <> o.currency
     or v_total is distinct from public.receivable_due(r.id) then
    raise exception 'quote_total_mismatch';
  end if;
  v_collect := greatest(public.receivable_due(r.id) - public.receivable_received(r.id), 0);
  if v_collect <= 0 then
    raise exception 'payment_not_due';
  end if;

  v_session := public.payment_session_create(p_idem, r.id, null, v_collect, '{}'::text[], 'stripe', 1440, p_actor);

  select c.email into v_email from public.customers c where c.id = o.customer_id;
  select x.language into v_language from public.site_custom_requests x where x.order_id = p_order;
  return v_session || jsonb_build_object(
    'order_number', o.number, 'quote_version', q.version, 'customer_email', v_email, 'language', v_language);
end $$;

revoke all on function public.pod_art_approved(uuid) from public, anon, authenticated, service_role;
revoke all on function public.pod_art_file_ok(uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function public.pod_send_hard_blockers(uuid) from public, anon, authenticated, service_role;
revoke all on function public.pod_send_blockers(uuid, boolean) from public, anon, authenticated, service_role;
revoke all on function public.pod_order_items_guard() from public, anon, authenticated, service_role;
revoke all on function public.custom_request_attach_order(uuid, uuid, int) from public, anon, service_role;
grant execute on function public.custom_request_attach_order(uuid, uuid, int) to authenticated;
revoke all on function public.custom_order_link_prepare(uuid, text, uuid) from public, anon, authenticated, service_role;
grant execute on function public.custom_order_link_prepare(uuid, text, uuid) to service_role;

-- Body of 20261010000300 plus the guard: a request linked to an order cannot be reverted or discarded here.
create or replace function public.site_update_custom_request(p_id uuid, p_status text, p_note text, p_version int) returns int
language plpgsql security definer set search_path = public as $$
declare
  next_version int;
begin
  if not public.has_action('site.requests') then
    raise exception 'forbidden';
  end if;
  if exists (select 1 from public.site_custom_requests where id = p_id and order_id is not null) then
    raise exception 'request_linked';
  end if;
  update public.site_custom_requests
     set status = p_status, internal_note = nullif(btrim(p_note), ''), version = version + 1,
         handled_at = case when p_status = 'new' then null else now() end,
         handled_by = case when p_status = 'new' then null else auth.uid() end
   where id = p_id and version = p_version and order_id is null
  returning version into next_version;
  if not found then
    if exists (select 1 from public.site_custom_requests where id = p_id) then
      raise exception 'version_conflict';
    end if;
    raise exception 'request_not_found';
  end if;
  if p_status <> 'new' then
    perform public.resolve_notifications('site_custom_request', p_id, 'site.custom_request');
  end if;
  return next_version;
exception
  when check_violation then
    raise exception 'request_invalid';
end $$;
