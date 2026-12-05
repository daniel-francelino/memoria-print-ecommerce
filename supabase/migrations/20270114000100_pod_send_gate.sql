-- L43 (T4A.2, DI/EI): the single door to production. Nothing here is executed against a database yet.
--   * pod_order_paid(order): the order receivable, in the order currency, is fully received (received >= due > 0, from
--     payments.effect_cents in that currency; a refund un-pays it; a zero-value order is never auto-paid). Internal, revoked.
--   * pod_send_hard_blockers(order): reasons nobody may override (not even a manual send) and that the pod_orders guard enforces
--     on INSERT and on pending > submitting, so a direct service_role write cannot skip them: order_not_open (allowlist
--     confirmed/in_progress/ready), no_payment, payment_disputed (open dispute), refund_pending (requested/pending refund),
--     review_hold (open payment exception of the order sessions or open pod exception), market_closed (no market, closed,
--     waitlist), address_incomplete, art_not_approved ((art_approval or custom) line without approved_at). Internal, revoked.
--   * pod_send_blockers(order, manual): hard blockers + already_sent, invoice_required, no_items, no_variant_link,
--     provider_mismatch (lines on different providers), destination_unverified, print_file_invalid (art lines need a file whose
--     attachment belongs to this order), market_paused (only when manual is false: P8/DI-8). Priority-ordered, distinct. Internal.
--   * pod_send_gate(order, manual default false, reason default null): service_role only. manual = true without a reason of at
--     least 3 characters yields manual_reason_required first. The caller (L45) stores the reason.
--   * pod_order_blockers(order, manual) and shop_order_paid(order): authenticated; null without pod.view / shop.view.
--   * shop_order_overview (security_invoker, shop.view): site orders in an open or finished status; paid, ready_auto,
--     ready_manual, send_blockers (automatic view) and the live pod attempt. No ship_to or PII.
--   * pod_orders_guard and pod_order_items_guard are re-created (create or replace) from 20270113000100. pod_orders INSERT locks
--     the receivable then runs the hard blockers; so does pending > submitting. Items: a line needing art approval must be approved
--     and its print file must come from an attachment of the same order. Approval is not tied to an art version (no column).
-- Error codes: pod_send_blocked (new), pod_order_invalid, pod_reference_invalid, pod_item_invalid, pod_order_immutable,
--   pod_state_invalid (existing).

create function public.pod_order_paid(p_order uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((
    select d.due_cents > 0 and p.received_cents >= d.due_cents
      from public.receivables r
      join public.orders o on o.id = r.order_id and o.currency = r.currency
      cross join lateral (
        select r.base_cents + coalesce((select sum(a.delta_cents) from public.receivable_adjustments a
                                         where a.receivable_id = r.id), 0) as due_cents) d
      cross join lateral (
        select coalesce(sum(x.effect_cents), 0) as received_cents from public.payments x
         where x.receivable_id = r.id and x.currency = o.currency) p
     where r.order_id = p_order
  ), false)
$$;

create function public.pod_send_hard_blockers(p_order uuid) returns text[]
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
    r := r || 'order_not_open';
  end if;
  if not public.pod_order_paid(p_order) then
    r := r || 'no_payment';
  end if;
  if exists (
       select 1 from public.payment_disputes d
         join public.payments p on p.id = d.payment_id
         join public.receivables rc on rc.id = p.receivable_id
        where rc.order_id = p_order and d.state in ('needs_response', 'under_review')) then
    r := r || 'payment_disputed';
  end if;
  if exists (
       select 1 from public.payment_refunds pr
         join public.receivables rc on rc.id = pr.receivable_id
        where rc.order_id = p_order and pr.state in ('requested', 'pending')) then
    r := r || 'refund_pending';
  end if;
  if exists (
       select 1 from public.payment_exceptions e
         join public.payment_sessions s on s.id = e.session_id
        where s.order_id = p_order and e.state = 'open')
     or exists (select 1 from public.pod_exceptions x where x.order_id = p_order and x.state = 'open') then
    r := r || 'review_hold';
  end if;

  addr := case when jsonb_typeof(o.delivery_address) = 'object' then o.delivery_address else '{}'::jsonb end;
  country := upper(btrim(coalesce(addr ->> 'country', '')));
  if o.delivery_method <> 'shipping'
     or country !~ '^[A-Z]{2}$'
     or nullif(btrim(coalesce(addr ->> 'recipient', addr ->> 'name', '')), '') is null
     or nullif(btrim(coalesce(addr ->> 'line1', '')), '') is null
     or nullif(btrim(coalesce(addr ->> 'city', '')), '') is null
     or nullif(btrim(coalesce(addr ->> 'postalCode', '')), '') is null then
    r := r || 'address_incomplete';
  end if;
  if country ~ '^[A-Z]{2}$' then
    select m.state into m_state from public.markets m where m.country_code = country;
    if m_state is null or m_state in ('closed', 'waitlist') then
      r := r || 'market_closed';
    end if;
  end if;

  if exists (
       select 1 from public.order_items i
        where i.order_id = p_order and i.quantity - i.quantity_cancelled > 0
          and (i.art_approval or i.offer = 'custom') and i.approved_at is null) then
    r := r || 'art_not_approved';
  end if;
  return r;
end $$;

create function public.pod_send_blockers(p_order uuid, p_manual boolean) returns text[]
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
    r := r || 'already_sent';
  end if;
  if not public.shop_order_invoice_ok(p_order) then
    r := r || 'invoice_required';
  end if;

  country := upper(btrim(coalesce(case when jsonb_typeof(o.delivery_address) = 'object' then o.delivery_address ->> 'country' end, '')));
  if country ~ '^[A-Z]{2}$' then
    select m.state into m_state from public.markets m where m.country_code = country;
    if m_state = 'paused' and not coalesce(p_manual, false) then
      r := r || 'market_paused';
    end if;
  end if;

  for it in
    select * from public.order_items where order_id = p_order and quantity - quantity_cancelled > 0 order by line_no
  loop
    lines := lines + 1;
    select * into lk from public.pod_variant_links where variant_id = it.variant_id and status = 'verified';
    if not found then
      r := r || 'no_variant_link';
      continue;
    end if;
    providers := providers || lk.provider;
    if country ~ '^[A-Z]{2}$' and not exists (
         select 1 from public.pod_variant_destinations d
          where d.link_id = lk.id and d.country_code = country and d.status = 'verified') then
      r := r || 'destination_unverified';
    end if;
    if not exists (
         select 1 from public.print_files pf
          where pf.link_id = lk.id and pf.variant_id = it.variant_id and pf.status = 'ready'
            and case when it.art_approval or it.offer = 'custom'
                  then exists (select 1 from public.order_attachments oa
                                where oa.id = pf.order_attachment_id and oa.order_id = p_order)
                  else pf.order_attachment_id is null or exists (
                         select 1 from public.order_attachments oa
                          where oa.id = pf.order_attachment_id and oa.order_id = p_order)
                end) then
      r := r || 'print_file_invalid';
    end if;
  end loop;
  if lines = 0 then
    r := r || 'no_items';
  end if;
  if (select count(distinct x) from unnest(providers) as x) > 1 then
    r := r || 'provider_mismatch';
  end if;

  return coalesce((select array_agg(c order by ord) from unnest(c_order) with ordinality as t(c, ord) where c = any (r)), '{}');
end $$;

create function public.pod_send_gate(p_order uuid, p_manual boolean default false, p_reason text default null) returns text[]
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  r text[] := public.pod_send_blockers(p_order, coalesce(p_manual, false));
begin
  if coalesce(p_manual, false) and char_length(btrim(coalesce(p_reason, ''))) < 3 then
    r := array['manual_reason_required'] || r;
  end if;
  return r;
end $$;

create function public.pod_order_blockers(p_order uuid, p_manual boolean default false) returns text[]
language sql stable security definer set search_path = public, pg_temp as $$
  select case when public.has_action('pod.view') then public.pod_send_blockers(p_order, coalesce(p_manual, false)) end
$$;

create function public.shop_order_paid(p_order uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select case when public.has_action('shop.view') then public.pod_order_paid(p_order) end
$$;

create or replace function public.pod_orders_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  o public.orders;
  prev public.pod_orders;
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
  elsif new.cancel_from_state is distinct from old.cancel_from_state then
    raise exception 'pod_order_immutable';
  end if;
  if (to_jsonb(new) - mutable) is distinct from (to_jsonb(old) - mutable)
     or (old.external_id is not null and new.external_id is distinct from old.external_id)
     or (old.billed_cents is not null and new.billed_cents is distinct from old.billed_cents) then
    raise exception 'pod_order_immutable';
  end if;
  if new.state <> old.state and (old.state || '>' || new.state) <> all (transitions) then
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
  new.version := old.version + 1;
  new.updated_at := now();
  return new;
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
    if (oi.art_approval or oi.offer = 'custom') and oi.approved_at is null then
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

create view public.shop_order_overview with (security_invoker = true) as
select o.id as order_id, o.number as order_number, o.status as order_status, o.version as order_version,
       o.currency, upper(btrim(o.delivery_address ->> 'country')) as country_code,
       coalesce(public.shop_order_paid(o.id), false) as paid,
       cardinality(ba.blockers) = 0 as ready_auto,
       cardinality(bm.blockers) = 0 as ready_manual,
       ba.blockers as send_blockers,
       p.state as pod_state, p.provider as pod_provider, p.attempt_no as pod_attempt_no, p.external_id as pod_external_id
from public.orders o
cross join lateral (select public.pod_order_blockers(o.id, false) as blockers) ba
cross join lateral (select public.pod_order_blockers(o.id, true) as blockers) bm
left join lateral (
  select po.state, po.provider, po.attempt_no, po.external_id
    from public.pod_orders po
   where po.order_id = o.id and po.state not in ('superseded', 'canceled')
   limit 1
) p on true
where o.channel = 'site' and o.status in ('confirmed', 'in_progress', 'ready', 'delivering', 'completed')
  and public.has_action('shop.view');

revoke all on function public.pod_order_paid(uuid) from public, anon, authenticated, service_role;
revoke all on function public.pod_send_hard_blockers(uuid) from public, anon, authenticated, service_role;
revoke all on function public.pod_send_blockers(uuid, boolean) from public, anon, authenticated, service_role;
revoke all on function public.pod_send_gate(uuid, boolean, text) from public, anon, authenticated, service_role;
grant execute on function public.pod_send_gate(uuid, boolean, text) to service_role;
revoke all on function public.pod_order_blockers(uuid, boolean) from public, anon, service_role;
grant execute on function public.pod_order_blockers(uuid, boolean) to authenticated;
revoke all on function public.shop_order_paid(uuid) from public, anon, service_role;
grant execute on function public.shop_order_paid(uuid) to authenticated;
revoke all on function public.pod_orders_guard() from public, anon, authenticated, service_role;
revoke all on function public.pod_order_items_guard() from public, anon, authenticated, service_role;
revoke all on table public.shop_order_overview from public, anon, authenticated, service_role;
grant select on table public.shop_order_overview to authenticated;
