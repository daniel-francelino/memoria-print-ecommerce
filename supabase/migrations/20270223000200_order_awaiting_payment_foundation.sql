alter table public.orders add column checkout_id uuid references public.shop_checkouts (id) on delete restrict;
create unique index orders_checkout_id_uniq on public.orders (checkout_id) where checkout_id is not null;
alter table public.orders add constraint orders_checkout_channel_check
  check (checkout_id is null or channel = 'site');

create function public.orders_checkout_id_immutable() returns trigger
language plpgsql as $$
begin
  raise exception 'order_checkout_immutable';
end $$;
create trigger orders_checkout_id_immutable_trg
  before update on public.orders
  for each row when (old.checkout_id is distinct from new.checkout_id)
  execute function public.orders_checkout_id_immutable();

alter table public.orders alter column number drop default;
alter table public.orders add constraint orders_number_status_check
  check (number is not null or public.order_status_unpaid(status));

create function public.orders_number_assign() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.number is null
     and ((tg_op = 'INSERT' and not public.order_status_unpaid(new.status))
          or (tg_op = 'UPDATE' and old.status = 'awaiting_payment' and new.status = 'confirmed')) then
    new.number := 'OS-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.order_number_seq')::text, 4, '0');
  end if;
  return new;
end $$;
create trigger orders_number_assign_trg
  before insert or update on public.orders
  for each row execute function public.orders_number_assign();

create function public.orders_number_guard() returns trigger
language plpgsql as $$
begin
  raise exception 'order_number_immutable';
end $$;
create trigger orders_number_guard_trg
  before update on public.orders
  for each row when (old.number is not null and old.number is distinct from new.number)
  execute function public.orders_number_guard();

revoke all on function public.orders_checkout_id_immutable() from public, anon, authenticated, service_role;
revoke all on function public.orders_number_assign() from public, anon, authenticated, service_role;
revoke all on function public.orders_number_guard() from public, anon, authenticated, service_role;

create or replace function public.orders_prepaid_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.payment_terms is distinct from 'prepaid' then
    return new;
  end if;
  if tg_op = 'INSERT' and (new.status not in ('confirmed', 'awaiting_payment') or new.channel <> 'site') then
    raise exception 'terms_invalid';
  end if;
  if tg_op = 'UPDATE' and old.payment_terms is distinct from 'prepaid' then
    raise exception 'terms_invalid';
  end if;
  return new;
end $$;

create or replace function public.order_lock(p_order uuid, p_version int) returns public.orders
language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
begin
  select * into o from public.orders where id = p_order for update;
  if not found then
    raise exception 'order_not_found';
  end if;
  if public.order_status_unpaid(o.status) then
    raise exception 'order_awaiting_payment';
  end if;
  if p_version is not null and o.version <> p_version then
    raise exception 'version_conflict';
  end if;
  return o;
end $$;

create or replace function public.order_lock_for_lines(p_order uuid, p_version int) returns public.orders
language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
begin
  o := public.order_lock(p_order, p_version);
  if o.status = 'draft' then
    raise exception 'order_not_confirmed';
  end if;
  if o.status in ('completed', 'cancelled') then
    raise exception 'order_closed';
  end if;
  return o;
end $$;

create function public.order_unpaid_child_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if exists (select 1 from public.orders o where o.id = new.order_id and public.order_status_unpaid(o.status)) then
    raise exception 'order_awaiting_payment';
  end if;
  return new;
end $$;
revoke all on function public.order_unpaid_child_guard() from public, anon, authenticated, service_role;
create trigger order_attachments_unpaid_guard_trg
  before insert on public.order_attachments
  for each row execute function public.order_unpaid_child_guard();
create trigger order_reference_links_unpaid_guard_trg
  before insert on public.order_reference_links
  for each row execute function public.order_unpaid_child_guard();

create or replace function public.set_order_fair(p_order uuid, p_fair uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
begin
  if not public.has_action('orders.update') then
    raise exception 'forbidden';
  end if;
  select * into o from public.orders where id = p_order for update;
  if not found then
    raise exception 'order_not_found';
  end if;
  if public.order_status_unpaid(o.status) then
    raise exception 'order_awaiting_payment';
  end if;
  if o.status in ('completed', 'cancelled') then
    raise exception 'order_closed';
  end if;
  if p_fair is not null and not exists (select 1 from public.fairs where id = p_fair) then
    raise exception 'fair_not_found';
  end if;
  update public.orders set fair_id = p_fair, channel = case when p_fair is null then channel else 'fair' end where id = p_order;
end $$;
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
  if o.status in ('draft', 'cancelled', 'completed') or public.order_status_unpaid(o.status) then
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
create or replace function public.pod_send_hard_blockers(p_order uuid) returns text[]
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  o public.orders;
  r text[] := '{}';
  addr jsonb;
  country text;
  m_state text;
  v_reprint boolean := coalesce(current_setting('app.pod_reprint', true), '') = '1';
begin
  select * into o from public.orders where id = p_order;
  if not found then
    return array['order_not_found'];
  end if;

  if o.number is null then
    r := r || 'order_number_missing'::text;
  end if;
  if o.status <> all (array['confirmed', 'in_progress', 'ready'])
     and not (v_reprint and o.status = 'completed') then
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
create or replace function public.pod_orders_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  o public.orders;
  prev public.pod_orders;
  v_retry boolean := coalesce(current_setting('app.pod_not_canceled', true), '') = '1';
  v_resend boolean := coalesce(current_setting('app.pod_resend', true), '') = '1';
  v_reprint boolean := coalesce(current_setting('app.pod_reprint', true), '') = '1';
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
    if new.reference_id is distinct from o.number || (case when new.attempt_no = 1 then '' else '-R' || new.attempt_no end) then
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
    new.reason := case when new.attempt_no > 1 and v_reprint then 'reprint'
                       when new.attempt_no > 1 then 'resend'
                       else 'initial' end;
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
     and not (v_retry and old.state = 'cancel_requested' and new.state = old.cancel_from_state)
     and not (v_reprint and v_resend and old.state = 'delivered' and new.state = 'superseded') then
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
create or replace function public.orders_shipping_snapshot() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c public.shop_checkouts;
begin
  new.shipment_method := null;
  new.shipment_price_cents := null;
  new.shipment_eta_min_days := null;
  new.shipment_eta_max_days := null;
  new.shipment_options := null;
  new.shipment_quotes_valid_until := null;
  new.shipment_blocked_reason := null;
  new.shipment_blocked_at := null;
  new.shipment_override_method := null;
  new.shipment_override_reason := null;
  new.shipment_override_by := null;
  new.shipment_override_at := null;
  new.shipment_live_quote_id := null;
  if new.channel = 'site' and new.idempotency_key ~ '^checkout:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    select * into c from public.shop_checkouts where id = substr(new.idempotency_key, 10)::uuid;
    if found and c.shipment_method is not null and c.currency = new.currency
       and c.state in ('created', 'awaiting_payment', 'processing', 'paid', 'review', 'expired')
       and (c.order_id is null or c.order_id = new.id) then
      new.shipment_method := c.shipment_method;
      new.shipment_price_cents := c.shipping_cents;
      new.shipment_eta_min_days := c.shipping_eta_min;
      new.shipment_eta_max_days := c.shipping_eta_max;
      new.shipment_options := c.shipping_options;
      new.shipment_quotes_valid_until := c.shipping_quotes_valid_until;
      new.shipment_live_quote_id := c.shipping_live_quote_id;
    end if;
  end if;
  return new;
end $$;
drop function public.shop_order_create(uuid, character, date, jsonb, jsonb, jsonb, text, text);

create function public.shop_order_create(
  p_customer uuid, p_currency char(3), p_due date, p_address jsonb, p_items jsonb, p_charges jsonb,
  p_idem text, p_notes text default null, p_awaiting boolean default false
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  oid uuid;
  item jsonb;
  charge jsonb;
  v public.product_variants;
  prod public.products;
  n int := 0;
  qty int;
  price int;
  discount int;
  amount bigint;
  kinds text[] := '{}';
  v_checkout uuid;
begin
  if char_length(btrim(coalesce(p_idem, ''))) not between 1 and 200 then
    raise exception 'shop_order_invalid';
  end if;
  if p_awaiting then
    if p_idem !~ '^checkout:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' or p_customer is not null then
      raise exception 'shop_order_invalid';
    end if;
    v_checkout := substr(p_idem, 10)::uuid;
  end if;
  select id into oid from public.orders where idempotency_key = p_idem;
  if found then
    return oid;
  end if;

  if p_customer is null and not p_awaiting then
    raise exception 'customer_required';
  end if;
  if p_due is null then
    raise exception 'due_date_required';
  end if;
  if p_currency is null or p_address is null or jsonb_typeof(p_address) <> 'object' then
    raise exception 'address_required';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'items_required';
  end if;
  if jsonb_array_length(p_items) > 50 or jsonb_typeof(coalesce(p_charges, '[]'::jsonb)) <> 'array' then
    raise exception 'shop_order_invalid';
  end if;

  for charge in select * from jsonb_array_elements(coalesce(p_charges, '[]'::jsonb)) loop
    if charge ->> 'kind' is null or charge ->> 'kind' not in ('shipping', 'tax', 'duty')
       or char_length(btrim(coalesce(charge ->> 'label', ''))) not between 1 and 120 then
      raise exception 'order_charge_invalid';
    end if;
    if coalesce(charge ->> 'amountCents', '') !~ '^[0-9]{1,12}$' then
      raise exception 'order_charge_amount_invalid';
    end if;
    if charge ->> 'kind' = any (kinds) then
      raise exception 'order_charge_duplicate';
    end if;
    kinds := kinds || (charge ->> 'kind');
  end loop;

  begin
    insert into public.orders
      (customer_id, channel, status, due_date, delivery_method, delivery_address, payment_terms, currency,
       confirmed_at, notes, idempotency_key, checkout_id)
    values
      (p_customer, 'site', case when p_awaiting then 'awaiting_payment' else 'confirmed' end, p_due, 'shipping', p_address,
       'prepaid', p_currency, case when p_awaiting then null else now() end,
       nullif(left(btrim(coalesce(p_notes, '')), 2000), ''), p_idem, v_checkout)
    returning id into oid;
  exception when unique_violation then
    select id into oid from public.orders where idempotency_key = p_idem;
    if found then
      return oid;
    end if;
    raise;
  end;

  for item in select * from jsonb_array_elements(p_items) loop
    if coalesce(item ->> 'variantId', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise exception 'variant_unavailable';
    end if;
    select * into v from public.product_variants where id = (item ->> 'variantId')::uuid;
    if not found or v.status <> 'active' then
      raise exception 'variant_unavailable';
    end if;
    select * into prod from public.products where id = v.product_id;
    if prod.status <> 'active' then
      raise exception 'variant_unavailable';
    end if;

    if coalesce(item ->> 'quantity', '') !~ '^[0-9]{1,3}$' or (item ->> 'quantity')::int < 1 then
      raise exception 'quantity_invalid';
    end if;
    qty := (item ->> 'quantity')::int;
    if coalesce(item ->> 'unitPriceCents', '') !~ '^[0-9]{1,9}$' or (item ->> 'unitPriceCents')::bigint not between 1 and 2147483647 then
      raise exception 'order_price_required';
    end if;
    price := (item ->> 'unitPriceCents')::int;
    if coalesce(item ->> 'discountCents', '0') !~ '^[0-9]{1,9}$' then
      raise exception 'discount_exceeds';
    end if;
    discount := coalesce(item ->> 'discountCents', '0')::int;
    if discount >= price::bigint * qty then
      raise exception 'discount_exceeds';
    end if;

    n := n + 1;
    insert into public.order_items
      (order_id, line_no, variant_id, sku, product_name, description, offer, supply, lead_time_days,
       unit_price_cents, discount_cents, quantity, stage, stage_changed_at)
    values
      (oid, n, v.id, coalesce(nullif(btrim(item ->> 'sku'), ''), v.sku),
       coalesce(nullif(btrim(item ->> 'name'), ''), prod.name),
       coalesce(nullif(btrim(item ->> 'description'), ''), public.variant_label(v.id)),
       prod.offer, 'external', v.lead_time_days, price, discount, qty, 'production', now());
  end loop;

  update public.order_items set stage = 'briefing' where order_id = oid and art_approval;

  for charge in select * from jsonb_array_elements(coalesce(p_charges, '[]'::jsonb)) loop
    amount := (charge ->> 'amountCents')::bigint;
    if amount > 0 then
      insert into public.order_charges (order_id, kind, amount_cents, currency, label)
      values (oid, charge ->> 'kind', amount, p_currency, left(btrim(charge ->> 'label'), 120));
    end if;
  end loop;

  perform public.order_log(oid, case when p_awaiting then 'awaiting_payment' else 'confirmed' end, null,
                           case when p_awaiting then 'awaiting_payment' else 'confirmed' end, null);
  return oid;
end $$;
revoke all on function public.shop_order_create(uuid, character, date, jsonb, jsonb, jsonb, text, text, boolean)
  from public, anon, authenticated, service_role;


alter table public.shop_settings add column order_before_payment_enabled boolean not null default false;

create table public.shop_order_before_payment_log (
  id          bigint generated always as identity primary key,
  enabled     boolean not null,
  actor_id    uuid,
  created_at  timestamptz not null default now()
);
create trigger shop_order_before_payment_log_immutable_trg
  before update or delete on public.shop_order_before_payment_log for each row execute function public.shop_block_change();
create trigger shop_order_before_payment_log_no_truncate_trg
  before truncate on public.shop_order_before_payment_log for each statement execute function public.shop_block_change();
alter table public.shop_order_before_payment_log enable row level security;
create policy "read shop order before payment log" on public.shop_order_before_payment_log
  for select to authenticated using (public.has_action('shop.view'));
revoke all on table public.shop_order_before_payment_log from public, anon, authenticated, service_role;
grant select on table public.shop_order_before_payment_log to authenticated;

create or replace function public.shop_settings_set(p_patch jsonb, p_version int) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  s public.shop_settings;
  allowed text[] := array[
    'max_quantity_per_item', 'max_cart_lines', 'cart_ttl_days', 'checkout_ttl_minutes',
    'weekly_order_cap_default', 'weekly_order_cap_active', 'checkout_retention_days', 'checkout_retention_active',
    'pii_retention_days', 'pod_auto_send',
    'tracking_code_ttl_minutes', 'tracking_max_attempts', 'tracking_max_failures_per_day',
    'previous_price_display', 'order_before_payment_enabled'
  ];
begin
  if not public.has_action('shop.manage') then
    raise exception 'forbidden';
  end if;
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' or p_patch = '{}'::jsonb then
    raise exception 'setting_invalid';
  end if;
  if exists (select 1 from jsonb_object_keys(p_patch) k where k <> all (allowed)) then
    raise exception 'setting_invalid';
  end if;

  select * into s from public.shop_settings for update;
  if p_version is not null and s.version <> p_version then
    raise exception 'version_conflict';
  end if;

  if p_patch ? 'order_before_payment_enabled' and jsonb_typeof(p_patch->'order_before_payment_enabled') <> 'boolean' then
    raise exception 'setting_invalid';
  end if;
  if p_patch ? 'order_before_payment_enabled'
     and (p_patch->>'order_before_payment_enabled')::boolean is distinct from s.order_before_payment_enabled then
    insert into public.shop_order_before_payment_log (enabled, actor_id)
    values ((p_patch->>'order_before_payment_enabled')::boolean, auth.uid());
  end if;

  begin
    update public.shop_settings set
      max_quantity_per_item = case when p_patch ? 'max_quantity_per_item'
                                   then (p_patch->>'max_quantity_per_item')::int else max_quantity_per_item end,
      max_cart_lines = case when p_patch ? 'max_cart_lines' then (p_patch->>'max_cart_lines')::int else max_cart_lines end,
      cart_ttl_days = case when p_patch ? 'cart_ttl_days' then (p_patch->>'cart_ttl_days')::int else cart_ttl_days end,
      checkout_ttl_minutes = case when p_patch ? 'checkout_ttl_minutes'
                                  then (p_patch->>'checkout_ttl_minutes')::int else checkout_ttl_minutes end,
      weekly_order_cap_default = case when p_patch ? 'weekly_order_cap_default'
                                      then (p_patch->>'weekly_order_cap_default')::int else weekly_order_cap_default end,
      weekly_order_cap_active = case when p_patch ? 'weekly_order_cap_active'
                                     then (p_patch->>'weekly_order_cap_active')::boolean else weekly_order_cap_active end,
      checkout_retention_days = case when p_patch ? 'checkout_retention_days'
                                     then (p_patch->>'checkout_retention_days')::int else checkout_retention_days end,
      checkout_retention_active = case when p_patch ? 'checkout_retention_active'
                                       then (p_patch->>'checkout_retention_active')::boolean else checkout_retention_active end,
      pii_retention_days = case when p_patch ? 'pii_retention_days'
                                then (p_patch->>'pii_retention_days')::int else pii_retention_days end,
      pod_auto_send = case when p_patch ? 'pod_auto_send' then (p_patch->>'pod_auto_send')::boolean else pod_auto_send end,
      tracking_code_ttl_minutes = case when p_patch ? 'tracking_code_ttl_minutes'
                                       then (p_patch->>'tracking_code_ttl_minutes')::int else tracking_code_ttl_minutes end,
      tracking_max_attempts = case when p_patch ? 'tracking_max_attempts'
                                       then (p_patch->>'tracking_max_attempts')::int else tracking_max_attempts end,
      tracking_max_failures_per_day = case when p_patch ? 'tracking_max_failures_per_day'
                                       then (p_patch->>'tracking_max_failures_per_day')::int else tracking_max_failures_per_day end,
      previous_price_display = case when p_patch ? 'previous_price_display'
                                    then (p_patch->>'previous_price_display')::boolean else previous_price_display end,
      order_before_payment_enabled = case when p_patch ? 'order_before_payment_enabled'
                                          then (p_patch->>'order_before_payment_enabled')::boolean else order_before_payment_enabled end,
      version = version + 1,
      updated_at = now(),
      updated_by = auth.uid();
  exception
    when check_violation or not_null_violation or invalid_text_representation or numeric_value_out_of_range
      or invalid_parameter_value or datatype_mismatch then
      raise exception 'setting_invalid';
  end;
end $$;

insert into public.actions (key, module, description, admin_only, requires) values
  ('orders.view_awaiting', 'orders', 'Ver encomendas aguardando pagamento, expiradas ou que falharam', false, '{orders.view}'),
  ('orders.resolve_awaiting', 'orders', 'Resolver encomendas aguardando pagamento em revisão', false, '{orders.view_awaiting}')
on conflict (key) do nothing;

drop policy "read orders" on public.orders;
create policy "read orders" on public.orders for select
  using (public.has_action('orders.view') and (not public.order_status_unpaid(status) or public.has_action('orders.view_awaiting')));
drop policy "read order items" on public.order_items;
create policy "read order items" on public.order_items for select
  using (public.has_action('orders.view') and exists (select 1 from public.orders o where o.id = order_items.order_id));

create or replace function public.shop_invoice_register(
  p_order uuid, p_kind text, p_series text, p_number text, p_issued_at date, p_issuer_ref text,
  p_attachment uuid, p_order_version int, p_credits uuid default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
  a public.order_attachments;
  c public.shop_invoices;
  today date := (now() at time zone 'Europe/Lisbon')::date;
  new_id uuid;
begin
  if not public.has_action('shop.invoice') then
    raise exception 'forbidden';
  end if;
  if p_order is null or p_attachment is null or p_issued_at is null or p_order_version is null
     or p_kind is null or p_kind not in ('invoice', 'credit_note') then
    raise exception 'invoice_data_invalid';
  end if;

  select * into o from public.orders where id = p_order for update;
  if found and public.order_status_unpaid(o.status) then
    raise exception 'order_awaiting_payment';
  end if;
  if not found or o.channel <> 'site' or (p_kind = 'invoice' and o.status = 'cancelled') then
    raise exception 'invoice_order_invalid';
  end if;
  if o.version <> p_order_version then
    raise exception 'version_conflict';
  end if;
  if p_issued_at > today or p_issued_at < (o.created_at at time zone 'Europe/Lisbon')::date then
    raise exception 'invoice_date_invalid';
  end if;

  select * into a from public.order_attachments where id = p_attachment for share;
  if not found or a.order_id <> p_order or a.status <> 'active' or a.mime <> 'application/pdf' or a.source <> 'team' then
    raise exception 'invoice_document_invalid';
  end if;

  if p_kind = 'invoice' then
    if p_credits is not null then
      raise exception 'invoice_data_invalid';
    end if;
    if exists (select 1 from public.shop_invoices where order_id = p_order and kind = 'invoice' and voided_at is null) then
      raise exception 'invoice_already_registered';
    end if;
  else
    select * into c from public.shop_invoices where id = p_credits for update;
    if not found or c.order_id <> p_order or c.kind <> 'invoice' or c.voided_at is not null then
      raise exception 'invoice_credit_without_invoice';
    end if;
  end if;

  begin
    insert into public.shop_invoices
      (order_id, kind, series, number, issued_at, issuer_ref, document_attachment_id, credits_invoice_id)
    values (p_order, p_kind, coalesce(btrim(p_series), ''), btrim(p_number), p_issued_at, btrim(p_issuer_ref),
            p_attachment, case when p_kind = 'credit_note' then p_credits end)
    returning id into new_id;
  exception
    when unique_violation then
      raise exception 'invoice_duplicate';
    when check_violation or not_null_violation then
      raise exception 'invoice_data_invalid';
  end;
  perform public.order_log(p_order, 'invoice_registered', o.status, o.status,
                           p_kind || ' ' || btrim(coalesce(p_series, '')) || ' ' || btrim(p_number));
  return new_id;
end $$;

create or replace function public.chat_team_send(p_order uuid, p_kind text, p_body text) returns int
language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
  clean_body text := btrim(replace(coalesce(p_body, ''), chr(0), ''));
  n int;
begin
  if not (public.has_action('orders.chat') and public.has_action('orders.view')) then
    raise exception 'forbidden';
  end if;
  if p_kind not in ('message', 'internal_note') or clean_body = '' or char_length(clean_body) > 2000 then
    raise exception 'message_invalid';
  end if;
  select * into o from public.orders where id = p_order for update;
  if not found then
    raise exception 'order_not_found';
  end if;
  if public.order_status_unpaid(o.status) then
    raise exception 'order_awaiting_payment';
  end if;
  if o.status = 'cancelled' then
    raise exception 'order_cancelled';
  end if;

  n := public.chat_next_number(p_order);
  insert into public.order_messages (order_id, number, author, kind, body, author_user_id)
  values (p_order, n, 'team', p_kind, clean_body, auth.uid());

  -- Answering means having read everything so far.
  insert into public.order_message_reads (order_id, side, last_read_number)
  values (p_order, 'team', n)
  on conflict (order_id, side) do update
    set last_read_number = greatest(public.order_message_reads.last_read_number, n), updated_at = now();
  perform public.resolve_notifications('order', p_order, 'order.customer_message');
  return n;
end $$;

create or replace function public.custom_request_attach_order(p_request uuid, p_order uuid, p_version int) returns uuid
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
  if public.order_status_unpaid(o.status) then
    raise exception 'order_awaiting_payment';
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

create or replace function public.custom_order_link_prepare(p_order uuid, p_idem text, p_actor uuid default null) returns jsonb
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
  if public.order_status_unpaid(o.status) then
    raise exception 'order_awaiting_payment';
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

create or replace function public.pod_shipping_method_override(p_order uuid, p_method text, p_reason text, p_version int) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  o public.orders;
  v_method text := nullif(btrim(coalesce(p_method, '')), '');
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_provider text;
  v_env text;
  v_country text;
begin
  if not public.has_action('pod.shipping_override') then
    raise exception 'forbidden';
  end if;
  if p_version is null then
    raise exception 'setting_invalid';
  end if;
  if v_method is null or char_length(v_method) > 200 or v_method ~ '[[:cntrl:]]' then
    raise exception 'shipping_method_invalid';
  end if;
  if v_reason is null or char_length(v_reason) < 3 or char_length(v_reason) > 300 then
    raise exception 'pod_send_reason_required';
  end if;
  select * into o from public.orders where id = p_order for update;
  if not found then
    raise exception 'pod_order_invalid';
  end if;
  if public.order_status_unpaid(o.status) then
    raise exception 'order_awaiting_payment';
  end if;
  if o.version <> p_version then
    raise exception 'version_conflict';
  end if;
  if o.channel <> 'site' or o.shipment_method is null or o.status in ('cancelled', 'completed')
     or not public.pod_order_paid(p_order) then
    raise exception 'pod_order_invalid';
  end if;
  if exists (
       select 1 from public.pod_orders po
        where po.order_id = p_order and po.state not in ('superseded', 'canceled')) then
    raise exception 'pod_order_invalid';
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
  v_country := upper(btrim(coalesce(o.delivery_address ->> 'country', '')));
  if public.pod_order_method_shipping(p_order, v_method, v_provider, v_env, v_country, o.currency::text, true) is null then
    raise exception 'shipping_method_unavailable';
  end if;
  insert into public.order_shipping_overrides (order_id, from_method, to_method, reason, actor_id)
  values (p_order, coalesce(o.shipment_override_method, o.shipment_method), v_method, v_reason, auth.uid());
  perform set_config('app.order_shipping_override', '1', true);
  update public.orders
     set shipment_override_method = v_method, shipment_override_reason = v_reason,
         shipment_override_by = auth.uid(), shipment_override_at = now(),
         shipment_blocked_reason = null, shipment_blocked_at = null,
         version = version + 1, updated_at = now()
   where id = p_order;
  perform set_config('app.order_shipping_override', '', true);
end $$;

alter table public.orders add constraint orders_unpaid_requires_checkout_check
  check (not public.order_status_unpaid(status) or (checkout_id is not null and coalesce(payment_terms, '') = 'prepaid'));

drop policy "read order log" on public.order_status_log;
create policy "read order log" on public.order_status_log for select
  using (public.has_action('orders.view') and exists (select 1 from public.orders o where o.id = order_status_log.order_id));
drop policy "read order charges" on public.order_charges;
create policy "read order charges" on public.order_charges for select
  using (public.has_action('orders.view') and exists (select 1 from public.orders o where o.id = order_charges.order_id));
drop policy "read order tasks" on public.order_tasks;
create policy "read order tasks" on public.order_tasks for select
  using (public.has_action('orders.view') and exists (select 1 from public.orders o where o.id = order_tasks.order_id));
drop policy "read fulfillments" on public.order_fulfillments;
create policy "read fulfillments" on public.order_fulfillments for select
  using (public.has_action('orders.view') and exists (select 1 from public.orders o where o.id = order_fulfillments.order_id));
