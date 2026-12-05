-- Orders / service orders (docs/modulos/encomendas.md), first slice: draft -> agreement -> confirmation
-- (stock reserved) -> execution by line -> preparation -> pickup/shipping -> completion or
-- cancellation, with the status history and delivery reminders.
--
-- Not here yet (they depend on modules that do not exist): payments and the deposit gate, the
-- automatic sale on completion, costs/material consumption, art versions, revisions of an
-- accepted agreement, private attachments and the calendar.
--
-- Everything is written through the security definer functions below, which check the
-- permissions of the caller; the tables have read policies only.
--
-- Error codes: version_conflict, order_not_found, order_closed, order_locked, status_invalid,
--   customer_required, items_required, due_date_required, responsible_required, terms_required,
--   contact_required, address_required, order_price_required, variant_unavailable, quantity_invalid,
--   discount_requires_permission, price_requires_permission, stage_invalid, in_transit,
--   reason_required, fulfillment_invalid, insufficient_stock (from Stock)

create sequence public.order_number_seq;

create table public.orders (
  id               uuid primary key default gen_random_uuid(),
  number           text not null unique
                     default ('OS-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.order_number_seq')::text, 4, '0')),
  customer_id      uuid references public.customers (id) on delete restrict,
  channel          text not null default 'direct' check (channel in ('direct', 'fair', 'site', 'social', 'other')),
  responsible_id   uuid references public.profiles (id) on delete set null,
  priority         text not null default 'normal' check (priority in ('normal', 'high')),
  status           text not null default 'draft'
                     check (status in ('draft', 'confirmed', 'in_progress', 'ready', 'delivering', 'completed', 'cancelled')),
  due_date         date,
  deposit_cents    int not null default 0 check (deposit_cents >= 0),
  payment_terms    text check (payment_terms is null or payment_terms in ('on_delivery', 'deferred')),
  delivery_method  text not null default 'pickup' check (delivery_method in ('pickup', 'shipping')),
  delivery_address jsonb,
  notes            text check (notes is null or char_length(notes) <= 2000),
  blocked_reason   text check (blocked_reason is null or char_length(blocked_reason) <= 300),
  blocked_at       timestamptz,
  cancel_reason    text check (cancel_reason is null or char_length(cancel_reason) <= 300),
  confirmed_at     timestamptz,
  completed_at     timestamptz,
  cancelled_at     timestamptz,
  version          int not null default 1,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid
);
create index orders_customer_idx on public.orders (customer_id);
create index orders_status_idx on public.orders (status, due_date);

create table public.order_items (
  id                 uuid primary key default gen_random_uuid(),
  order_id           uuid not null references public.orders (id) on delete cascade,
  line_no            int not null,
  variant_id         uuid not null references public.product_variants (id) on delete restrict,
  -- Copies of what was agreed: later catalog changes never touch the order.
  sku                text not null,
  product_name       text not null,
  description        text not null,
  offer              text not null check (offer in ('authorial', 'custom')),
  supply             text not null check (supply in ('stock', 'made_to_order')),
  lead_time_days     int,
  unit_price_cents   int not null check (unit_price_cents >= 0),
  discount_cents     int not null default 0 check (discount_cents >= 0),
  quantity           int not null check (quantity > 0),
  quantity_prepared  int not null default 0,
  quantity_shipped   int not null default 0,
  quantity_delivered int not null default 0,
  quantity_cancelled int not null default 0,
  briefing           text check (briefing is null or char_length(briefing) <= 2000),
  personalization    text check (personalization is null or char_length(personalization) <= 1000),
  stage              text not null default 'pending'
                       check (stage in ('pending', 'briefing', 'creation', 'approval', 'production', 'preparation')),
  stage_changed_at   timestamptz,
  approved_at        timestamptz,
  stock_item_id      uuid references public.stock_items (id) on delete restrict,
  created_at         timestamptz not null default now(),
  unique (order_id, line_no),
  constraint line_discount_within_total check (discount_cents <= unit_price_cents * quantity),
  constraint line_quantities check (
    quantity_delivered <= quantity_shipped
    and quantity_shipped <= quantity_prepared
    and quantity_prepared <= quantity - quantity_cancelled
    and quantity_cancelled >= 0
  )
);
create index order_items_order_idx on public.order_items (order_id);
create index order_items_variant_idx on public.order_items (variant_id);

create table public.order_status_log (
  id         bigint generated always as identity primary key,
  order_id   uuid not null references public.orders (id) on delete cascade,
  from_status text,
  to_status  text,
  action     text not null,
  reason     text check (reason is null or char_length(reason) <= 300),
  actor_id   uuid,
  created_at timestamptz not null default now()
);
create index order_status_log_order_idx on public.order_status_log (order_id, created_at);

create table public.order_tasks (
  id            uuid primary key default gen_random_uuid(),
  order_id      uuid not null references public.orders (id) on delete cascade,
  order_item_id uuid references public.order_items (id) on delete cascade,
  title         text not null check (btrim(title) <> '' and char_length(title) <= 160),
  assignee_id   uuid references public.profiles (id) on delete set null,
  due_date      date,
  status        text not null default 'todo' check (status in ('todo', 'doing', 'done')),
  created_at    timestamptz not null default now(),
  created_by    uuid default auth.uid()
);
create index order_tasks_order_idx on public.order_tasks (order_id);

create table public.order_fulfillments (
  id              uuid primary key default gen_random_uuid(),
  order_id        uuid not null references public.orders (id) on delete cascade,
  method          text not null check (method in ('pickup', 'shipping')),
  tracking        text check (tracking is null or char_length(tracking) <= 120),
  shipped_at      timestamptz not null default now(),
  received_at     timestamptz,
  idempotency_key text unique,
  created_at      timestamptz not null default now(),
  created_by      uuid default auth.uid()
);
create index order_fulfillments_order_idx on public.order_fulfillments (order_id);

create table public.order_fulfillment_items (
  fulfillment_id uuid not null references public.order_fulfillments (id) on delete cascade,
  order_item_id  uuid not null references public.order_items (id) on delete restrict,
  quantity       int not null check (quantity > 0),
  movement_id    uuid references public.stock_movements (id),
  primary key (fulfillment_id, order_item_id)
);

-- Money per order: what was agreed, and what stands after cancelling part of it.
create view public.order_totals with (security_invoker = true) as
  select o.id as order_id,
         coalesce(sum(i.quantity * i.unit_price_cents - i.discount_cents), 0)::bigint as agreed_cents,
         coalesce(sum(round(
           (i.quantity - i.quantity_cancelled)::numeric * (i.quantity * i.unit_price_cents - i.discount_cents) / i.quantity
         )), 0)::bigint as current_cents
    from public.orders o
    left join public.order_items i on i.order_id = o.id
   group by o.id;

-- Helpers ---------------------------------------------------------------------------------

create function public.variant_label(p_variant uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(string_agg(o.name, ' / ' order by a.sort_order), 'Padrão')
    from public.product_variant_options vo
    join public.product_attribute_options o on o.id = vo.option_id
    join public.product_attributes a on a.id = vo.attribute_id
   where vo.variant_id = p_variant
$$;

create function public.order_log(p_order uuid, p_action text, p_from text, p_to text, p_reason text) returns void
language sql security definer set search_path = public as $$
  insert into public.order_status_log (order_id, action, from_status, to_status, reason, actor_id)
  values (p_order, p_action, p_from, p_to, left(p_reason, 300), auth.uid())
$$;

-- Locks the order and checks the version the caller saw (concurrent edits).
create function public.order_lock(p_order uuid, p_version int) returns public.orders
language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
begin
  select * into o from public.orders where id = p_order for update;
  if not found then
    raise exception 'order_not_found';
  end if;
  if p_version is not null and o.version <> p_version then
    raise exception 'version_conflict';
  end if;
  return o;
end $$;

-- Replaces the lines of a draft. Prices come from the catalog unless the caller may change
-- them; discounts need sales.apply_discount. Each line keeps a copy of what it sold.
create function public.order_set_items(p_order uuid, p_items jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  item jsonb;
  v public.product_variants;
  prod public.products;
  n int := 0;
  qty int;
  price int;
  discount int;
  previous int;
  -- Prices already on the draft stay valid for people who cannot change prices.
  prices jsonb := (
    select coalesce(jsonb_object_agg(variant_id::text, unit_price_cents), '{}'::jsonb)
      from public.order_items where order_id = p_order
  );
begin
  delete from public.order_items where order_id = p_order;

  for item in select * from jsonb_array_elements(coalesce(p_items, '[]')) loop
    select * into v from public.product_variants where id = (item ->> 'variantId')::uuid;
    if not found or v.status <> 'active' then
      raise exception 'variant_unavailable';
    end if;
    select * into prod from public.products where id = v.product_id;
    if prod.status = 'archived' then
      raise exception 'variant_unavailable';
    end if;

    qty := (item ->> 'quantity')::int;
    if qty is null or qty < 1 then
      raise exception 'quantity_invalid';
    end if;

    price := coalesce((item ->> 'unitPriceCents')::int, v.price_cents);
    previous := (prices ->> v.id::text)::int;
    if price <> v.price_cents and price is distinct from previous and not public.has_action('prices.update') then
      raise exception 'price_requires_permission';
    end if;

    discount := coalesce((item ->> 'discountCents')::int, 0);
    if discount > 0 and not public.has_action('sales.apply_discount') then
      raise exception 'discount_requires_permission';
    end if;

    n := n + 1;
    insert into public.order_items
      (order_id, line_no, variant_id, sku, product_name, description, offer, supply, lead_time_days,
       unit_price_cents, discount_cents, quantity, briefing, personalization)
    values
      (p_order, n, v.id, v.sku, prod.name, public.variant_label(v.id), prod.offer, v.supply, v.lead_time_days,
       price, discount, qty, nullif(btrim(item ->> 'briefing'), ''), nullif(btrim(item ->> 'personalization'), ''));
  end loop;
end $$;

-- Drafts ----------------------------------------------------------------------------------------

create function public.create_order(
  p_customer uuid,
  p_channel text,
  p_due date,
  p_responsible uuid,
  p_priority text,
  p_notes text,
  p_delivery text,
  p_deposit int,
  p_terms text,
  p_items jsonb
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  oid uuid;
begin
  if not public.has_action('orders.create') then
    raise exception 'forbidden';
  end if;

  insert into public.orders
    (customer_id, channel, due_date, responsible_id, priority, notes, delivery_method,
     deposit_cents, payment_terms, created_by, updated_by)
  values
    (p_customer, coalesce(p_channel, 'direct'), p_due, p_responsible, coalesce(p_priority, 'normal'),
     nullif(btrim(p_notes), ''), coalesce(p_delivery, 'pickup'), coalesce(p_deposit, 0), p_terms,
     auth.uid(), auth.uid())
  returning id into oid;

  perform public.order_set_items(oid, p_items);
  perform public.order_log(oid, 'created', null, 'draft', null);
  return oid;
end $$;

-- Draft: everything. After confirmation: only the responsible person, the priority, the notes
-- and the due date (with a reason). The agreement itself changes through a revision (later).
create function public.update_order(
  p_order uuid,
  p_version int,
  p_customer uuid,
  p_channel text,
  p_due date,
  p_responsible uuid,
  p_priority text,
  p_notes text,
  p_delivery text,
  p_deposit int,
  p_terms text,
  p_items jsonb,
  p_reason text
) returns int
language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
begin
  if not public.has_action('orders.update') then
    raise exception 'forbidden';
  end if;
  o := public.order_lock(p_order, p_version);

  if o.status in ('completed', 'cancelled') then
    raise exception 'order_closed';
  end if;

  if o.status = 'draft' then
    update public.orders
       set customer_id = p_customer, channel = coalesce(p_channel, channel), due_date = p_due,
           responsible_id = p_responsible, priority = coalesce(p_priority, priority),
           notes = nullif(btrim(p_notes), ''), delivery_method = coalesce(p_delivery, delivery_method),
           deposit_cents = coalesce(p_deposit, deposit_cents), payment_terms = p_terms,
           version = version + 1, updated_at = now(), updated_by = auth.uid()
     where id = p_order;
    if p_items is not null then
      perform public.order_set_items(p_order, p_items);
    end if;
    return o.version + 1;
  end if;

  if p_items is not null or p_customer is distinct from o.customer_id
     or coalesce(p_deposit, o.deposit_cents) <> o.deposit_cents
     or p_terms is distinct from o.payment_terms
     or coalesce(p_delivery, o.delivery_method) <> o.delivery_method then
    raise exception 'order_locked';
  end if;
  if p_due is distinct from o.due_date and nullif(btrim(p_reason), '') is null then
    raise exception 'reason_required';
  end if;

  update public.orders
     set due_date = p_due, responsible_id = p_responsible, priority = coalesce(p_priority, priority),
         notes = nullif(btrim(p_notes), ''), version = version + 1, updated_at = now(), updated_by = auth.uid()
   where id = p_order;

  if p_due is distinct from o.due_date then
    perform public.order_log(p_order, 'due_date_changed', o.status, o.status,
      coalesce(o.due_date::text, '—') || ' → ' || coalesce(p_due::text, '—') || ': ' || p_reason);
    perform public.resolve_notifications('order', p_order, 'order.due_soon');
    perform public.resolve_notifications('order', p_order, 'order.overdue');
  end if;
  return o.version + 1;
end $$;

-- Confirmation -----------------------------------------------------------------------------------

-- Validates the agreement, reserves the stock of the lines supplied from stock (all or
-- nothing) and sets the stage of each line. Repeating it on a confirmed order does nothing.
create function public.confirm_order(p_order uuid, p_version int) returns void
language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
  c public.customers;
  line public.order_items;
  sid uuid;
  addr jsonb;
begin
  if not public.has_action('orders.change_status') then
    raise exception 'forbidden';
  end if;
  o := public.order_lock(p_order, null);
  if o.status <> 'draft' then
    return;
  end if;
  if p_version is not null and o.version <> p_version then
    raise exception 'version_conflict';
  end if;

  if o.customer_id is null then raise exception 'customer_required'; end if;
  if not exists (select 1 from public.order_items where order_id = p_order) then raise exception 'items_required'; end if;
  if o.due_date is null then raise exception 'due_date_required'; end if;
  if o.responsible_id is null then raise exception 'responsible_required'; end if;
  if o.payment_terms is null then raise exception 'terms_required'; end if;
  if exists (select 1 from public.order_items where order_id = p_order
              and quantity * unit_price_cents - discount_cents <= 0) then
    raise exception 'order_price_required';
  end if;

  select * into c from public.customers where id = o.customer_id;
  if exists (select 1 from public.order_items where order_id = p_order and offer = 'custom')
     and c.email is null and c.phone is null then
    raise exception 'contact_required';
  end if;

  if o.delivery_method = 'shipping' then
    if c.address_line1 is null or c.postal_code is null or c.city is null or c.country is null then
      raise exception 'address_required';
    end if;
    -- The order keeps its own copy of the address: editing the customer later does not move it.
    addr := jsonb_build_object(
      'recipient', coalesce(c.address_recipient, c.name), 'line1', c.address_line1, 'line2', c.address_line2,
      'postalCode', c.postal_code, 'city', c.city, 'country', c.country
    );
  end if;

  for line in select * from public.order_items where order_id = p_order order by line_no loop
    if line.supply = 'stock' then
      sid := public.ensure_variant_stock_item(line.variant_id);
      if sid is null then
        raise exception 'variant_unavailable';
      end if;
      perform public.stock_reserve(sid, 'order', p_order, line.id, line.quantity);
      update public.order_items
         set stock_item_id = sid, stage = 'preparation', stage_changed_at = now()
       where id = line.id;
    else
      update public.order_items
         set stage = case when offer = 'custom' then 'briefing' else 'production' end,
             stage_changed_at = now()
       where id = line.id;
    end if;
  end loop;

  update public.orders
     set status = 'confirmed', confirmed_at = now(), delivery_address = addr,
         version = version + 1, updated_at = now(), updated_by = auth.uid()
   where id = p_order;
  perform public.order_log(p_order, 'confirmed', 'draft', 'confirmed', null);
end $$;

-- Status ---------------------------------------------------------------------------------------

-- Derives the status from the quantities of the lines (never from what a screen asks for).
create function public.order_refresh_status(p_order uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
  active_qty int;
  prepared int;
  shipped int;
  delivered int;
  moved boolean;
  next text;
begin
  select * into o from public.orders where id = p_order;
  if o.status in ('draft', 'cancelled', 'completed') then
    return;
  end if;

  select coalesce(sum(quantity - quantity_cancelled), 0), coalesce(sum(quantity_prepared), 0),
         coalesce(sum(quantity_shipped), 0), coalesce(sum(quantity_delivered), 0),
         bool_or(case
                   when offer = 'custom' and supply = 'made_to_order' then stage <> 'briefing'
                   when supply = 'made_to_order' then stage <> 'production'
                   else quantity_prepared > 0
                 end)
    into active_qty, prepared, shipped, delivered, moved
    from public.order_items where order_id = p_order;

  next := case
    when active_qty > 0 and delivered = active_qty then 'completed'
    when shipped > 0 or delivered > 0 then 'delivering'
    when active_qty > 0 and prepared = active_qty then 'ready'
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

-- Execution by line: briefing -> creation -> approval -> production -> preparation.
create function public.advance_order_item(p_item uuid, p_action text, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare
  line public.order_items;
  o public.orders;
  v_target text;
  v_expected text;
begin
  if not public.has_action('orders.change_status') then
    raise exception 'forbidden';
  end if;

  select * into line from public.order_items where id = p_item for update;
  if not found then
    raise exception 'order_not_found';
  end if;
  o := public.order_lock(line.order_id, null);
  if o.status not in ('confirmed', 'in_progress', 'ready') then
    raise exception 'status_invalid';
  end if;

  select s.step_from, s.step_to into v_expected, v_target
    from (values
      ('start_creation', 'briefing', 'creation'),
      ('request_approval', 'creation', 'approval'),
      ('approve', 'approval', 'production'),
      ('reject', 'approval', 'creation'),
      ('complete_production', 'production', 'preparation')
    ) as s(action, step_from, step_to)
   where s.action = p_action;

  if v_target is null or line.stage <> v_expected then
    raise exception 'stage_invalid';
  end if;

  update public.order_items
     set stage = v_target, stage_changed_at = now(),
         approved_at = case p_action when 'approve' then now() when 'reject' then null else approved_at end
   where id = p_item;

  perform public.order_log(line.order_id, 'line_' || p_action, line.stage, v_target,
    'Linha ' || line.line_no || coalesce(': ' || nullif(btrim(p_note), ''), ''));
  perform public.order_refresh_status(line.order_id);
end $$;

create function public.prepare_order_item(p_item uuid, p_quantity int) returns void
language plpgsql security definer set search_path = public as $$
declare
  line public.order_items;
  o public.orders;
begin
  if not public.has_action('orders.change_status') then
    raise exception 'forbidden';
  end if;
  if p_quantity is null or p_quantity < 1 then
    raise exception 'quantity_invalid';
  end if;

  select * into line from public.order_items where id = p_item for update;
  if not found then
    raise exception 'order_not_found';
  end if;
  o := public.order_lock(line.order_id, null);
  if o.status not in ('confirmed', 'in_progress', 'ready', 'delivering') then
    raise exception 'status_invalid';
  end if;
  if line.stage <> 'preparation' then
    raise exception 'stage_invalid';
  end if;
  if line.quantity_prepared + p_quantity > line.quantity - line.quantity_cancelled then
    raise exception 'quantity_invalid';
  end if;

  update public.order_items set quantity_prepared = quantity_prepared + p_quantity where id = p_item;
  perform public.order_log(line.order_id, 'line_prepared', null, null,
    'Linha ' || line.line_no || ': ' || p_quantity || ' preparada(s)');
  perform public.order_refresh_status(line.order_id);
end $$;

create function public.set_order_blocked(p_order uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
begin
  if not public.has_action('orders.change_status') then
    raise exception 'forbidden';
  end if;
  o := public.order_lock(p_order, null);
  if o.status in ('draft', 'completed', 'cancelled') then
    raise exception 'status_invalid';
  end if;

  update public.orders
     set blocked_reason = nullif(btrim(p_reason), ''),
         blocked_at = case when nullif(btrim(p_reason), '') is null then null else now() end,
         updated_at = now()
   where id = p_order;
  perform public.order_log(p_order, case when nullif(btrim(p_reason), '') is null then 'unblocked' else 'blocked' end,
    o.status, o.status, p_reason);
end $$;

-- Delivery ---------------------------------------------------------------------------------------

-- Ships or hands over prepared quantities. Lines supplied from stock leave the shelf now: the
-- reservation is consumed together with the stock movement (once per fulfillment, whatever the
-- number of retries). Pickup delivers at once; shipping waits for confirm_fulfillment_receipt.
create function public.fulfill_order(
  p_order uuid,
  p_method text,
  p_tracking text,
  p_items jsonb,
  p_idem text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
  fid uuid;
  item jsonb;
  line public.order_items;
  qty int;
  mid uuid;
  rid uuid;
begin
  if not public.has_action('orders.change_status') then
    raise exception 'forbidden';
  end if;
  if p_method not in ('pickup', 'shipping') then
    raise exception 'fulfillment_invalid';
  end if;

  if p_idem is not null then
    select id into fid from public.order_fulfillments where idempotency_key = p_idem;
    if found then
      return fid;
    end if;
  end if;

  o := public.order_lock(p_order, null);
  if o.status not in ('in_progress', 'ready', 'delivering') then
    raise exception 'status_invalid';
  end if;
  if jsonb_array_length(coalesce(p_items, '[]')) = 0 then
    raise exception 'fulfillment_invalid';
  end if;

  insert into public.order_fulfillments (order_id, method, tracking, idempotency_key, received_at)
  values (p_order, p_method, nullif(btrim(p_tracking), ''), p_idem, case when p_method = 'pickup' then now() end)
  returning id into fid;

  for item in select * from jsonb_array_elements(p_items) loop
    qty := (item ->> 'quantity')::int;
    select * into line from public.order_items
     where id = (item ->> 'itemId')::uuid and order_id = p_order for update;
    if not found or qty is null or qty < 1 or qty > line.quantity_prepared - line.quantity_shipped then
      raise exception 'fulfillment_invalid';
    end if;

    mid := null;
    if line.supply = 'stock' then
      select id into rid from public.stock_reservations
       where origin_type = 'order' and origin_item_id = line.id and status = 'active';
      if not found then
        raise exception 'reservation_not_found';
      end if;
      mid := public.stock_apply(line.stock_item_id, 'exit', -qty,
        'Entrega ' || o.number, 'order_fulfillment', fid,
        coalesce(p_idem, fid::text) || ':' || line.id::text, rid);
    end if;

    update public.order_items
       set quantity_shipped = quantity_shipped + qty,
           quantity_delivered = quantity_delivered + case when p_method = 'pickup' then qty else 0 end
     where id = line.id;
    insert into public.order_fulfillment_items (fulfillment_id, order_item_id, quantity, movement_id)
    values (fid, line.id, qty, mid);
  end loop;

  perform public.order_log(p_order, case when p_method = 'pickup' then 'picked_up' else 'shipped' end,
    o.status, o.status, nullif(btrim(p_tracking), ''));
  perform public.order_refresh_status(p_order);
  return fid;
end $$;

-- The customer received a shipment: delivered quantities go up; no second stock movement.
create function public.confirm_fulfillment_receipt(p_fulfillment uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  f public.order_fulfillments;
  fi record;
begin
  if not public.has_action('orders.change_status') then
    raise exception 'forbidden';
  end if;

  select * into f from public.order_fulfillments where id = p_fulfillment for update;
  if not found then
    raise exception 'order_not_found';
  end if;
  if f.received_at is not null then
    return;
  end if;
  perform public.order_lock(f.order_id, null);

  for fi in select * from public.order_fulfillment_items where fulfillment_id = p_fulfillment loop
    update public.order_items set quantity_delivered = quantity_delivered + fi.quantity where id = fi.order_item_id;
  end loop;
  update public.order_fulfillments set received_at = now() where id = p_fulfillment;

  perform public.order_log(f.order_id, 'received', null, null, null);
  perform public.order_refresh_status(f.order_id);
end $$;

-- Cancellation ---------------------------------------------------------------------------------

-- Nothing delivered: the order is cancelled. Something delivered: only the rest is cancelled
-- and the order completes with what was delivered. Reservations are released either way, and
-- shipments still in transit have to be reconciled first.
create function public.cancel_order(p_order uuid, p_reason text, p_version int) returns void
language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
  line public.order_items;
  delivered_total int;
begin
  if not public.has_action('orders.cancel') then
    raise exception 'forbidden';
  end if;
  if nullif(btrim(p_reason), '') is null then
    raise exception 'reason_required';
  end if;
  o := public.order_lock(p_order, p_version);
  if o.status in ('completed', 'cancelled') then
    raise exception 'order_closed';
  end if;
  if exists (select 1 from public.order_items where order_id = p_order and quantity_shipped > quantity_delivered) then
    raise exception 'in_transit';
  end if;

  for line in select * from public.order_items where order_id = p_order loop
    perform public.stock_release('order', line.id);
  end loop;

  select coalesce(sum(quantity_delivered), 0) into delivered_total from public.order_items where order_id = p_order;

  update public.order_items
     set quantity_cancelled = quantity - quantity_delivered,
         quantity_prepared = quantity_delivered,
         quantity_shipped = quantity_delivered
   where order_id = p_order;

  update public.orders
     set status = case when delivered_total = 0 then 'cancelled' else 'completed' end,
         cancel_reason = left(btrim(p_reason), 300),
         cancelled_at = now(),
         completed_at = case when delivered_total = 0 then completed_at else now() end,
         version = version + 1, updated_at = now(), updated_by = auth.uid()
   where id = p_order;

  perform public.order_log(p_order, case when delivered_total = 0 then 'cancelled' else 'remainder_cancelled' end,
    o.status, case when delivered_total = 0 then 'cancelled' else 'completed' end, p_reason);
end $$;

-- Tasks -------------------------------------------------------------------------------------------

create function public.add_order_task(p_order uuid, p_item uuid, p_title text, p_assignee uuid, p_due date) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  tid uuid;
  o public.orders;
begin
  if not public.has_action('orders.update') then
    raise exception 'forbidden';
  end if;
  o := public.order_lock(p_order, null);
  if o.status in ('completed', 'cancelled') then
    raise exception 'order_closed';
  end if;
  insert into public.order_tasks (order_id, order_item_id, title, assignee_id, due_date)
  values (p_order, p_item, btrim(p_title), p_assignee, p_due)
  returning id into tid;
  return tid;
end $$;

create function public.set_order_task_status(p_task uuid, p_status text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.has_action('orders.update') then
    raise exception 'forbidden';
  end if;
  if p_status not in ('todo', 'doing', 'done') then
    raise exception 'status_invalid';
  end if;
  update public.order_tasks set status = p_status where id = p_task;
end $$;

-- Lookups for the order form --------------------------------------------------------------------------

-- People an order can be assigned to (approved accounts). Needs orders.view.
create function public.order_assignees() returns table (id uuid, name text)
language sql stable security definer set search_path = public as $$
  select p.id, coalesce(nullif(p.name, ''), p.username) as name
    from public.profiles p
   where p.status = 'approved' and public.has_action('orders.view')
   order by 2
$$;

-- Active variations offered when building an order, with the price and, for stock lines, what
-- is available. Needs orders.create or orders.update (variants.view is not required).
create function public.search_order_variants(p_search text)
returns table (
  id uuid, sku text, product_name text, label text, price_cents int, supply text, offer text,
  available numeric
)
language sql stable security definer set search_path = public as $$
  select v.id, v.sku, p.name, public.variant_label(v.id), v.price_cents, v.supply, p.offer,
         case when public.has_action('stock.view') then b.available end
    from public.product_variants v
    join public.products p on p.id = v.product_id
    left join public.stock_items si on si.variant_id = v.id
    left join public.stock_balances b on b.item_id = si.id
   where (public.has_action('orders.create') or public.has_action('orders.update'))
     and v.status = 'active' and p.status <> 'archived'
     and (nullif(btrim(p_search), '') is null
          or v.sku ilike '%' || btrim(p_search) || '%' or p.name ilike '%' || btrim(p_search) || '%')
   order by p.name, v.sku
   limit 30
$$;

-- Reminders ----------------------------------------------------------------------------------------

update public.notification_kinds set available = true where kind in ('order.due_soon', 'order.overdue');

-- A finished order no longer needs its reminders.
create function public.orders_resolve_notifications() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status in ('completed', 'cancelled') and old.status not in ('completed', 'cancelled') then
    perform public.resolve_notifications('order', new.id);
  end if;
  return new;
end $$;

create trigger orders_resolve_notifications_trg
  after update of status on public.orders
  for each row execute function public.orders_resolve_notifications();

-- Run by the daily job (generate_due_notifications discovers it by its name).
create function public.notify_scan_orders() returns void
language plpgsql security definer set search_path = public as $$
declare
  o record;
  lead int;
  leads int[];
  who text;
begin
  select default_lead_days into leads from public.notification_kinds where kind = 'order.due_soon';

  for o in
    select ord.id, ord.number, ord.due_date, coalesce(c.name, 'cliente por indicar') as customer
      from public.orders ord
      left join public.customers c on c.id = ord.customer_id
     where ord.status in ('confirmed', 'in_progress', 'ready', 'delivering') and ord.due_date is not null
  loop
    who := o.number || ' · ' || o.customer;

    foreach lead in array coalesce(leads, '{}') loop
      if o.due_date - current_date = lead then
        perform public.notify_users(
          'order.due_soon',
          case when lead = 0 then 'Entrega hoje' else 'Entrega daqui a ' || lead || ' dias' end,
          who || ' — prazo a ' || to_char(o.due_date, 'DD/MM/YYYY') || '.',
          '/admin/orders/' || o.id, 'order', o.id,
          'order.due_soon:' || o.id || ':' || o.due_date || ':' || lead
        );
      end if;
    end loop;

    if o.due_date < current_date then
      perform public.notify_users(
        'order.overdue',
        'Entrega em atraso',
        who || ' devia ter sido entregue a ' || to_char(o.due_date, 'DD/MM/YYYY') || '.',
        '/admin/orders/' || o.id, 'order', o.id,
        'order.overdue:' || o.id || ':' || current_date
      );
    end if;
  end loop;
end $$;

-- RLS --------------------------------------------------------------------------------------------------

alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.order_status_log enable row level security;
alter table public.order_tasks enable row level security;
alter table public.order_fulfillments enable row level security;
alter table public.order_fulfillment_items enable row level security;

create policy "read orders" on public.orders for select using (public.has_action('orders.view'));
create policy "read order items" on public.order_items for select using (public.has_action('orders.view'));
create policy "read order log" on public.order_status_log for select using (public.has_action('orders.view'));
create policy "read order tasks" on public.order_tasks for select using (public.has_action('orders.view'));
create policy "read fulfillments" on public.order_fulfillments for select using (public.has_action('orders.view'));
create policy "read fulfillment items" on public.order_fulfillment_items for select using (public.has_action('orders.view'));
-- No write policies: every change goes through the functions above, which check the permissions.

revoke all on function public.variant_label(uuid) from public, anon, authenticated;
revoke all on function public.order_assignees() from public, anon;
revoke all on function public.search_order_variants(text) from public, anon;
revoke all on function public.order_log(uuid, text, text, text, text) from public, anon, authenticated;
revoke all on function public.order_lock(uuid, int) from public, anon, authenticated;
revoke all on function public.order_set_items(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.order_refresh_status(uuid) from public, anon, authenticated;
revoke all on function public.orders_resolve_notifications() from public, anon, authenticated;
revoke all on function public.notify_scan_orders() from public, anon, authenticated;
revoke all on function public.create_order(uuid, text, date, uuid, text, text, text, int, text, jsonb) from public, anon;
revoke all on function public.update_order(uuid, int, uuid, text, date, uuid, text, text, text, int, text, jsonb, text) from public, anon;
revoke all on function public.confirm_order(uuid, int) from public, anon;
revoke all on function public.advance_order_item(uuid, text, text) from public, anon;
revoke all on function public.prepare_order_item(uuid, int) from public, anon;
revoke all on function public.set_order_blocked(uuid, text) from public, anon;
revoke all on function public.fulfill_order(uuid, text, text, jsonb, text) from public, anon;
revoke all on function public.confirm_fulfillment_receipt(uuid) from public, anon;
revoke all on function public.cancel_order(uuid, text, int) from public, anon;
revoke all on function public.add_order_task(uuid, uuid, text, uuid, date) from public, anon;
revoke all on function public.set_order_task_status(uuid, text) from public, anon;
