-- Suppliers and purchases of material -----------------------------------------------------------------------
-- Who supplies what, what is missing, what was ordered and what arrived. Stock still says how much there is and
-- expenses still say what it cost and whether it was paid: a purchase is the request to the supplier, a receipt is
-- the arrival (and the stock entry), the invoice is an expense. See docs/modulos/compras-fornecedores.md.

insert into public.actions (key, module, description, admin_only, requires) values
  ('supply.receive', 'supply', 'Confirmar a chegada de material (entra no stock)', false, '{supply.view,stock.adjust}')
on conflict (key) do nothing;

update public.notification_kinds set available = true where kind in ('supply.arriving', 'supply.late');

-- Suppliers ------------------------------------------------------------------------------------------------------------

create table public.suppliers (
  id                 uuid primary key default gen_random_uuid(),
  name               text not null check (name = btrim(name) and char_length(name) between 2 and 120),
  kind               text not null default 'other'
                       check (kind in ('printer', 'stationery', 'textile', 'packaging', 'online', 'other')),
  contact_name       text check (contact_name is null or char_length(contact_name) <= 120),
  email              text check (email is null or char_length(email) <= 160),
  phone              text check (phone is null or char_length(phone) <= 40),
  address            text check (address is null or char_length(address) <= 300),
  website            text check (website is null or char_length(website) <= 300),
  tax_id             text check (tax_id is null or char_length(tax_id) <= 20),
  lead_time_days     int check (lead_time_days is null or lead_time_days between 0 and 365),
  min_order_cents    int check (min_order_cents is null or min_order_cents >= 0),
  free_shipping_cents int check (free_shipping_cents is null or free_shipping_cents >= 0),
  payment_terms_days int check (payment_terms_days is null or payment_terms_days between 0 and 365),
  notes              text check (notes is null or char_length(notes) <= 1000),
  status             text not null default 'active' check (status in ('active', 'inactive')),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  created_by         uuid,
  updated_by         uuid
);
create unique index suppliers_name_uniq on public.suppliers (lower(name));
create trigger suppliers_stamp_trg before insert or update on public.suppliers
  for each row execute function public.catalog_stamp();

-- What each supplier sells, as a stock item when there is one (services and things that are not counted have none).
create table public.supplier_items (
  id               uuid primary key default gen_random_uuid(),
  supplier_id      uuid not null references public.suppliers (id) on delete cascade,
  stock_item_id    uuid references public.stock_items (id) on delete restrict,
  name             text not null check (name = btrim(name) and char_length(name) between 2 and 160),
  code             text check (code is null or char_length(code) <= 60),
  url              text check (url is null or char_length(url) <= 400),
  unit_label       text not null default 'unidade' check (btrim(unit_label) <> '' and char_length(unit_label) <= 30),
  -- Stock units in one purchase unit: a ream of 500 sheets is 500.
  unit_factor      numeric(12, 3) not null default 1 check (unit_factor > 0),
  price_cents      int check (price_cents is null or price_cents >= 0),
  last_price_cents int check (last_price_cents is null or last_price_cents >= 0),
  last_paid_on     date,
  min_order_qty    numeric(12, 3) check (min_order_qty is null or min_order_qty > 0),
  lead_time_days   int check (lead_time_days is null or lead_time_days between 0 and 365),
  preferred        boolean not null default false,
  status           text not null default 'active' check (status in ('active', 'inactive')),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  constraint preferred_needs_stock_item check (not preferred or stock_item_id is not null)
);
create unique index supplier_items_name_uniq on public.supplier_items (supplier_id, lower(name));
create unique index supplier_items_preferred_uniq on public.supplier_items (stock_item_id)
  where preferred and status = 'active';
create index supplier_items_stock_idx on public.supplier_items (stock_item_id);
create trigger supplier_items_stamp_trg before insert or update on public.supplier_items
  for each row execute function public.catalog_stamp();

-- Stock items: not everything is counted -----------------------------------------------------------------------------
-- Business cards or a roll of tape are bought, not counted. They have no balance and no low-stock alert; instead
-- someone says "I need to buy this" and it shows in the list of what to buy until it arrives.
alter table public.stock_items add column track_quantity boolean not null default true;
alter table public.stock_items add column buy_flagged_at timestamptz;
alter table public.stock_items add column buy_flagged_by uuid;

create or replace function public.stock_items_guard() returns trigger
language plpgsql set search_path = public as $$
declare
  phys numeric;
  res numeric;
begin
  if tg_op = 'INSERT' then
    -- Finished products are created from their variation, never by hand.
    if new.kind = 'finished_product' and current_user in ('authenticated', 'anon') then
      raise exception 'forbidden';
    end if;
    if new.kind = 'finished_product' then
      new.track_quantity := true;
    end if;
    return new;
  end if;

  new.kind := old.kind;
  new.variant_id := old.variant_id;
  new.created_at := old.created_at;
  new.created_by := old.created_by;
  -- The alert state and the buy flag belong to the system, not to the people editing the item.
  if current_user in ('authenticated', 'anon') then
    new.low_alert := old.low_alert;
    new.alert_cycle := old.alert_cycle;
    new.buy_flagged_at := old.buy_flagged_at;
    new.buy_flagged_by := old.buy_flagged_by;
  end if;

  if new.unit is distinct from old.unit
     and exists (select 1 from public.stock_movements where item_id = old.id) then
    raise exception 'unit_locked';
  end if;

  -- Finished products are always counted; the others cannot change once they have movements.
  if new.track_quantity is distinct from old.track_quantity then
    if new.kind = 'finished_product'
       or exists (select 1 from public.stock_movements where item_id = old.id)
       or exists (select 1 from public.stock_reservations where item_id = old.id) then
      raise exception 'tracking_locked';
    end if;
  end if;

  if new.status = 'inactive' and old.status = 'active' then
    select coalesce(sum(quantity), 0) into phys from public.stock_movements where item_id = old.id;
    select coalesce(sum(quantity_remaining), 0) into res
      from public.stock_reservations where item_id = old.id and status = 'active';
    if phys <> 0 or res <> 0 then
      raise exception 'stock_not_empty';
    end if;
  end if;
  return new;
end $$;

-- Uncounted items never raise the low-stock alert.
create or replace function public.stock_evaluate_alert(p_item uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  it public.stock_items;
  avail numeric;
  low boolean;
begin
  select * into it from public.stock_items where id = p_item for update;
  if not found then
    return;
  end if;

  select available into avail from public.stock_balances where item_id = p_item;
  low := it.status = 'active' and it.track_quantity and avail <= it.min_quantity;

  if low and not it.low_alert then
    update public.stock_items set low_alert = true, alert_cycle = alert_cycle + 1 where id = p_item
    returning * into it;
    perform public.notify_users(
      'stock.low',
      case when avail <= 0 then 'Sem disponibilidade' else 'Stock baixo' end,
      it.name || ' tem ' || trim(trailing '.' from trim(trailing '0' from avail::text))
        || ' disponíveis (mínimo: ' || trim(trailing '.' from trim(trailing '0' from it.min_quantity::text)) || ').',
      '/admin/stock/' || it.id,
      'stock_item',
      it.id,
      'stock.low:' || it.id || ':' || it.alert_cycle
    );
  elsif not low and it.low_alert then
    update public.stock_items set low_alert = false where id = p_item;
    perform public.resolve_notifications('stock_item', p_item, 'stock.low');
  end if;
end $$;

create or replace function public.stock_items_after_change() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT'
     or new.min_quantity is distinct from old.min_quantity
     or new.status is distinct from old.status
     or new.track_quantity is distinct from old.track_quantity then
    perform public.stock_evaluate_alert(new.id);
  end if;
  return null;
end $$;

-- Lists and filters: the new columns go at the end, and "low" / "empty" only apply to counted items.
create or replace view public.stock_overview with (security_invoker = true) as
  select i.id, i.kind, i.variant_id, i.name, i.unit, i.min_quantity, i.status,
         b.physical, b.reserved, b.available,
         (i.status = 'active' and i.track_quantity and b.available <= i.min_quantity) as is_low,
         (i.track_quantity and b.available <= 0) as is_empty,
         i.track_quantity, i.buy_flagged_at
    from public.stock_items i
    join public.stock_balances b on b.item_id = i.id;

-- Purchases -------------------------------------------------------------------------------------------------------------

create sequence public.purchase_number_seq;

create table public.purchases (
  id            uuid primary key default gen_random_uuid(),
  number        text not null unique
                  default ('CP-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.purchase_number_seq')::text, 4, '0')),
  supplier_id   uuid not null references public.suppliers (id) on delete restrict,
  status        text not null default 'draft' check (status in ('draft', 'ordered', 'cancelled')),
  ordered_on    date,
  expected_on   date,
  placed_via    text check (placed_via is null or placed_via in ('shop', 'phone', 'email', 'online', 'other')),
  supplier_ref  text check (supplier_ref is null or char_length(supplier_ref) <= 120),
  shipping_cents int not null default 0 check (shipping_cents >= 0),
  notes         text check (notes is null or char_length(notes) <= 1000),
  cancel_reason text check (cancel_reason is null or char_length(cancel_reason) <= 300),
  version       int not null default 1,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  created_by    uuid,
  updated_by    uuid
);
create index purchases_supplier_idx on public.purchases (supplier_id);
create index purchases_status_idx on public.purchases (status, expected_on);
create trigger purchases_stamp_trg before insert or update on public.purchases
  for each row execute function public.catalog_stamp();

create table public.purchase_lines (
  id                 uuid primary key default gen_random_uuid(),
  purchase_id        uuid not null references public.purchases (id) on delete cascade,
  line_no            int not null,
  stock_item_id      uuid references public.stock_items (id) on delete restrict,
  supplier_item_id   uuid references public.supplier_items (id) on delete set null,
  description        text not null check (btrim(description) <> '' and char_length(description) <= 200),
  unit_label         text not null default 'unidade' check (char_length(unit_label) <= 30),
  unit_factor        numeric(12, 3) not null default 1 check (unit_factor > 0),
  quantity           numeric(12, 3) not null check (quantity > 0),
  unit_price_cents   int check (unit_price_cents is null or unit_price_cents >= 0),
  quantity_received  numeric(12, 3) not null default 0 check (quantity_received >= 0),
  quantity_cancelled numeric(12, 3) not null default 0 check (quantity_cancelled >= 0 and quantity_cancelled <= quantity),
  unique (purchase_id, line_no)
);
create index purchase_lines_stock_idx on public.purchase_lines (stock_item_id);

create table public.purchase_receipts (
  id              uuid primary key default gen_random_uuid(),
  purchase_id     uuid not null references public.purchases (id) on delete restrict,
  received_on     date not null,
  note            text check (note is null or char_length(note) <= 300),
  idempotency_key text unique,
  reversed_at     timestamptz,
  reverse_reason  text check (reverse_reason is null or char_length(reverse_reason) <= 300),
  created_at      timestamptz not null default now(),
  created_by      uuid default auth.uid()
);
create index purchase_receipts_purchase_idx on public.purchase_receipts (purchase_id);

create table public.purchase_receipt_lines (
  id                uuid primary key default gen_random_uuid(),
  receipt_id        uuid not null references public.purchase_receipts (id) on delete cascade,
  line_id           uuid not null references public.purchase_lines (id) on delete restrict,
  quantity          numeric(12, 3) not null check (quantity > 0),
  unit_price_cents  int check (unit_price_cents is null or unit_price_cents >= 0),
  stock_movement_id uuid references public.stock_movements (id) on delete restrict
);

-- An expense can come from a purchase (an invoice) and name its supplier; the old free text stays.
alter table public.expenses add column supplier_id uuid references public.suppliers (id) on delete restrict;
alter table public.expenses add column purchase_id uuid references public.purchases (id) on delete restrict;
create index expenses_purchase_idx on public.expenses (purchase_id);

-- Purchases with their totals and real state (what was received decides, nobody picks "received") ---------------

create view public.purchase_overview as
  select p.id, p.number, p.supplier_id, s.name as supplier_name, p.status, p.ordered_on, p.expected_on,
         p.placed_via, p.supplier_ref, p.shipping_cents, p.notes, p.cancel_reason, p.version, p.created_at,
         t.line_count, t.open_lines, t.received_lines, t.total_cents,
         case when p.status <> 'ordered' then p.status
              when t.open_lines = 0 then 'received'
              when t.received_lines > 0 then 'partial'
              else 'ordered' end as effective_status,
         (p.status = 'ordered' and t.open_lines > 0 and p.expected_on is not null
            and p.expected_on < current_date) as overdue
    from public.purchases p
    join public.suppliers s on s.id = p.supplier_id
    cross join lateral (
      select count(*)::int as line_count,
             count(*) filter (where l.quantity - l.quantity_cancelled - l.quantity_received > 0)::int as open_lines,
             count(*) filter (where l.quantity_received > 0)::int as received_lines,
             (coalesce(sum(round((l.quantity - l.quantity_cancelled) * coalesce(l.unit_price_cents, 0))), 0)
                + p.shipping_cents)::bigint as total_cents
        from public.purchase_lines l where l.purchase_id = p.id) t
   where public.has_action('supply.view');

-- Commands --------------------------------------------------------------------------------------------------------------

-- Creates or edits a draft purchase with all its lines. Lines: stockItemId?, supplierItemId?, description,
-- unitLabel, unitFactor, quantity, unitPriceCents?.
create function public.save_purchase(
  p_id uuid, p_supplier uuid, p_expected date, p_via text, p_ref text, p_shipping int, p_notes text,
  p_lines jsonb, p_version int
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  pid uuid := p_id;
  p public.purchases;
  s public.suppliers;
  l jsonb;
  n int := 0;
  stock_id uuid;
  qty numeric;
  fac numeric;
begin
  if not public.has_action('supply.manage') then
    raise exception 'forbidden';
  end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0
     or jsonb_array_length(p_lines) > 100 then
    raise exception 'purchase_lines_required';
  end if;
  if coalesce(p_shipping, 0) < 0 then
    raise exception 'purchase_invalid';
  end if;

  select * into s from public.suppliers where id = p_supplier;
  if not found or s.status <> 'active' then
    raise exception 'supplier_inactive';
  end if;

  if p_id is null then
    insert into public.purchases (supplier_id, expected_on, placed_via, supplier_ref, shipping_cents, notes)
    values (p_supplier, p_expected, p_via, nullif(btrim(coalesce(p_ref, '')), ''), coalesce(p_shipping, 0),
            nullif(btrim(coalesce(p_notes, '')), ''))
    returning id into pid;
  else
    select * into p from public.purchases where id = p_id for update;
    if not found then
      raise exception 'purchase_not_found';
    end if;
    if p.status <> 'draft' then
      raise exception 'purchase_locked';
    end if;
    if p_version is not null and p.version <> p_version then
      raise exception 'version_conflict';
    end if;
    update public.purchases
       set supplier_id = p_supplier, expected_on = p_expected, placed_via = p_via,
           supplier_ref = nullif(btrim(coalesce(p_ref, '')), ''), shipping_cents = coalesce(p_shipping, 0),
           notes = nullif(btrim(coalesce(p_notes, '')), ''), version = version + 1
     where id = p_id;
    delete from public.purchase_lines where purchase_id = p_id;
  end if;

  for l in select * from jsonb_array_elements(p_lines) loop
    n := n + 1;
    qty := (l ->> 'quantity')::numeric;
    fac := coalesce((l ->> 'unitFactor')::numeric, 1);
    stock_id := nullif(l ->> 'stockItemId', '')::uuid;
    if qty is null or qty <= 0 or qty <> round(qty, 3) or fac <= 0
       or char_length(btrim(coalesce(l ->> 'description', ''))) < 1
       or ((l ->> 'unitPriceCents') is not null and (l ->> 'unitPriceCents')::int < 0) then
      raise exception 'purchase_line_invalid';
    end if;
    if stock_id is not null and not exists (select 1 from public.stock_items where id = stock_id and kind <> 'finished_product') then
      raise exception 'stock_item_not_found';
    end if;
    insert into public.purchase_lines
      (purchase_id, line_no, stock_item_id, supplier_item_id, description, unit_label, unit_factor, quantity, unit_price_cents)
    values (pid, n, stock_id, nullif(l ->> 'supplierItemId', '')::uuid, left(btrim(l ->> 'description'), 200),
            left(btrim(coalesce(nullif(l ->> 'unitLabel', ''), 'unidade')), 30), fac, qty,
            (l ->> 'unitPriceCents')::int);
  end loop;
  return pid;
end $$;

create function public.order_purchase(p_id uuid, p_expected date) returns void
language plpgsql security definer set search_path = public as $$
declare
  p public.purchases;
  s public.suppliers;
begin
  if not public.has_action('supply.manage') then
    raise exception 'forbidden';
  end if;
  select * into p from public.purchases where id = p_id for update;
  if not found then
    raise exception 'purchase_not_found';
  end if;
  if p.status <> 'draft' then
    raise exception 'purchase_locked';
  end if;
  select * into s from public.suppliers where id = p.supplier_id;
  if s.status <> 'active' then
    raise exception 'supplier_inactive';
  end if;
  if not exists (select 1 from public.purchase_lines where purchase_id = p_id) then
    raise exception 'purchase_lines_required';
  end if;
  update public.purchases
     set status = 'ordered', ordered_on = current_date,
         expected_on = coalesce(p_expected, expected_on,
                                case when s.lead_time_days is not null then current_date + s.lead_time_days end),
         version = version + 1
   where id = p_id;
end $$;

-- A new expected date for what is still to arrive (kept in the notes so the change is not silent).
create function public.set_purchase_expected(p_id uuid, p_expected date) returns void
language plpgsql security definer set search_path = public as $$
declare
  p public.purchases;
begin
  if not public.has_action('supply.manage') then
    raise exception 'forbidden';
  end if;
  select * into p from public.purchases where id = p_id for update;
  if not found then
    raise exception 'purchase_not_found';
  end if;
  if p.status <> 'ordered' then
    raise exception 'purchase_locked';
  end if;
  update public.purchases
     set expected_on = p_expected, version = version + 1,
         notes = left(coalesce(notes || E'\n', '')
                      || to_char(current_date, 'DD/MM/YYYY') || ': nova previsão '
                      || coalesce(to_char(p_expected, 'DD/MM/YYYY'), 'por confirmar'), 1000)
   where id = p_id;
  -- A new date opens a new cycle of reminders.
  perform public.resolve_notifications('purchase', p_id);
end $$;

-- Cancels a draft or an order that received nothing; with receipts, cancels only what is still to arrive.
create function public.cancel_purchase(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare
  p public.purchases;
  got numeric;
begin
  if not public.has_action('supply.manage') then
    raise exception 'forbidden';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'reason_required';
  end if;
  select * into p from public.purchases where id = p_id for update;
  if not found then
    raise exception 'purchase_not_found';
  end if;
  if p.status = 'cancelled' then
    return;
  end if;

  select coalesce(sum(quantity_received), 0) into got from public.purchase_lines where purchase_id = p_id;
  if got = 0 then
    update public.purchases set status = 'cancelled', cancel_reason = left(btrim(p_reason), 300), version = version + 1
     where id = p_id;
  else
    update public.purchase_lines
       set quantity_cancelled = greatest(quantity - quantity_received, quantity_cancelled)
     where purchase_id = p_id and quantity - quantity_cancelled - quantity_received > 0;
    update public.purchases
       set notes = left(coalesce(notes || E'\n', '') || 'Restante cancelado: ' || btrim(p_reason), 1000),
           version = version + 1
     where id = p_id;
  end if;
  perform public.resolve_notifications('purchase', p_id);
end $$;

-- Confirms what arrived: one stock entry per counted line, once. Lines: lineId, quantity, unitPriceCents?.
create function public.receive_purchase(
  p_purchase uuid, p_lines jsonb, p_received_on date, p_note text, p_idem text, p_allow_over boolean default false
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  p public.purchases;
  rid uuid;
  l jsonb;
  pl public.purchase_lines;
  it public.stock_items;
  qty numeric;
  price int;
  mid uuid;
  open_qty numeric;
  remaining int;
begin
  if not public.has_action('supply.receive') then
    raise exception 'forbidden';
  end if;
  if p_idem is not null then
    select id into rid from public.purchase_receipts where idempotency_key = p_idem;
    if found then
      return rid;
    end if;
  end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'receipt_empty';
  end if;
  if p_received_on is null or p_received_on > current_date then
    raise exception 'receipt_date_invalid';
  end if;

  select * into p from public.purchases where id = p_purchase for update;
  if not found then
    raise exception 'purchase_not_found';
  end if;
  if p.status <> 'ordered' then
    raise exception 'purchase_locked';
  end if;

  insert into public.purchase_receipts (purchase_id, received_on, note, idempotency_key)
  values (p_purchase, p_received_on, left(nullif(btrim(coalesce(p_note, '')), ''), 300), p_idem)
  returning id into rid;

  for l in select * from jsonb_array_elements(p_lines) loop
    qty := (l ->> 'quantity')::numeric;
    price := (l ->> 'unitPriceCents')::int;
    if qty is null or qty <= 0 or qty <> round(qty, 3) or (price is not null and price < 0) then
      raise exception 'receipt_invalid';
    end if;

    select * into pl from public.purchase_lines where id = (l ->> 'lineId')::uuid and purchase_id = p_purchase for update;
    if not found then
      raise exception 'receipt_invalid';
    end if;
    open_qty := pl.quantity - pl.quantity_cancelled - pl.quantity_received;
    if qty > open_qty and not coalesce(p_allow_over, false) then
      raise exception 'receipt_over';
    end if;

    mid := null;
    if pl.stock_item_id is not null then
      select * into it from public.stock_items where id = pl.stock_item_id;
      if it.track_quantity then
        mid := public.stock_apply(
          pl.stock_item_id, 'entry', qty * pl.unit_factor, 'Compra ' || p.number,
          'purchase_receipt', rid, 'receipt:' || rid || ':' || pl.id, null, null, null, p_received_on::timestamptz);
      end if;
      -- It arrived: the "I need to buy this" flag is done.
      update public.stock_items set buy_flagged_at = null, buy_flagged_by = null
       where id = pl.stock_item_id and buy_flagged_at is not null;
    end if;

    insert into public.purchase_receipt_lines (receipt_id, line_id, quantity, unit_price_cents, stock_movement_id)
    values (rid, pl.id, qty, price, mid);

    update public.purchase_lines
       set quantity_received = quantity_received + qty,
           unit_price_cents = coalesce(price, unit_price_cents)
     where id = pl.id;

    if price is not null and pl.supplier_item_id is not null then
      update public.supplier_items set last_price_cents = price, last_paid_on = p_received_on
       where id = pl.supplier_item_id;
    end if;
  end loop;

  select count(*) into remaining from public.purchase_lines
   where purchase_id = p_purchase and quantity - quantity_cancelled - quantity_received > 0;
  if remaining = 0 then
    perform public.resolve_notifications('purchase', p_purchase);
  end if;
  return rid;
end $$;

-- Compensates a receipt (the stock leaves again) when something was received by mistake.
create function public.reverse_purchase_receipt(p_receipt uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare
  r public.purchase_receipts;
  rl record;
  pl public.purchase_lines;
begin
  if not public.has_action('supply.receive') then
    raise exception 'forbidden';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'reason_required';
  end if;
  select * into r from public.purchase_receipts where id = p_receipt for update;
  if not found then
    raise exception 'receipt_not_found';
  end if;
  if r.reversed_at is not null then
    raise exception 'receipt_reversed';
  end if;

  for rl in select * from public.purchase_receipt_lines where receipt_id = p_receipt loop
    select * into pl from public.purchase_lines where id = rl.line_id for update;
    if rl.stock_movement_id is not null then
      perform public.stock_apply(
        pl.stock_item_id, 'reversal', -(rl.quantity * pl.unit_factor), 'Estorno da receção: ' || btrim(p_reason),
        'purchase_receipt_reversal', p_receipt, 'receipt-reversal:' || rl.id, null, rl.stock_movement_id);
    end if;
    update public.purchase_lines set quantity_received = greatest(quantity_received - rl.quantity, 0) where id = rl.line_id;
  end loop;

  update public.purchase_receipts set reversed_at = now(), reverse_reason = left(btrim(p_reason), 300)
   where id = p_receipt;
end $$;

-- A purchase made and received in one go (bought in the shop): history by supplier without the waiting.
create function public.create_received_purchase(
  p_supplier uuid, p_received_on date, p_via text, p_ref text, p_shipping int, p_notes text,
  p_lines jsonb, p_idem text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  pid uuid;
  rid uuid;
  receipt_lines jsonb;
begin
  if not (public.has_action('supply.manage') and public.has_action('supply.receive')) then
    raise exception 'forbidden';
  end if;
  if p_idem is not null then
    select purchase_id into pid from public.purchase_receipts where idempotency_key = p_idem;
    if found then
      return pid;
    end if;
  end if;

  pid := public.save_purchase(null, p_supplier, p_received_on, p_via, p_ref, p_shipping, p_notes, p_lines, null);
  perform public.order_purchase(pid, p_received_on);
  update public.purchases set ordered_on = p_received_on where id = pid;

  select jsonb_agg(jsonb_build_object('lineId', id, 'quantity', quantity, 'unitPriceCents', unit_price_cents)
                   order by line_no) into receipt_lines
    from public.purchase_lines where purchase_id = pid;
  rid := public.receive_purchase(pid, receipt_lines, p_received_on, null, p_idem, false);
  return pid;
end $$;

-- Starts the invoice of a purchase as a draft expense: stock lines are a stock purchase, everything else
-- (uncounted items, free lines, shipping) a general expense. Prices are final amounts.
create function public.purchase_to_expense(p_purchase uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  p public.purchases;
  s public.suppliers;
  stock_total bigint;
  general_total bigint;
  total bigint;
  allocations jsonb := '[]'::jsonb;
  got numeric;
  eid uuid;
begin
  if not public.has_action('supply.view') then
    raise exception 'forbidden';
  end if;
  select * into p from public.purchases where id = p_purchase;
  if not found then
    raise exception 'purchase_not_found';
  end if;
  if p.status <> 'ordered' then
    raise exception 'purchase_locked';
  end if;
  select * into s from public.suppliers where id = p.supplier_id;
  select coalesce(sum(quantity_received), 0) into got from public.purchase_lines where purchase_id = p_purchase;

  -- Billed: what arrived, or what was ordered while nothing has arrived yet.
  select coalesce(sum(round((case when got > 0 then l.quantity_received else l.quantity - l.quantity_cancelled end)
                            * coalesce(l.unit_price_cents, 0)))
                  filter (where i.id is not null and i.track_quantity), 0)::bigint,
         coalesce(sum(round((case when got > 0 then l.quantity_received else l.quantity - l.quantity_cancelled end)
                            * coalesce(l.unit_price_cents, 0)))
                  filter (where i.id is null or not i.track_quantity), 0)::bigint
    into stock_total, general_total
    from public.purchase_lines l
    left join public.stock_items i on i.id = l.stock_item_id
   where l.purchase_id = p_purchase;
  general_total := general_total + p.shipping_cents;
  total := stock_total + general_total;
  if total <= 0 then
    raise exception 'nothing_to_invoice';
  end if;

  if stock_total > 0 then
    allocations := allocations || jsonb_build_array(jsonb_build_object('amountCents', stock_total, 'nature', 'stock_purchase'));
  end if;
  if general_total > 0 then
    allocations := allocations || jsonb_build_array(jsonb_build_object('amountCents', general_total, 'nature', 'general'));
  end if;

  eid := public.save_expense(
    null, 'Compra ' || p.number || ' — ' || s.name, case when stock_total > 0 then 'stock_purchase' else 'general' end,
    null, total, current_date, null, s.name, p.supplier_ref, allocations, false);
  update public.expenses set supplier_id = p.supplier_id, purchase_id = p.id where id = eid;
  return eid;
end $$;

-- "I need to buy this": for items nobody counts (or to force a purchase of a counted one).
create function public.set_buy_flag(p_item uuid, p_flag boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (public.has_action('supply.manage') or public.has_action('stock.adjust')) then
    raise exception 'forbidden';
  end if;
  update public.stock_items
     set buy_flagged_at = case when p_flag then coalesce(buy_flagged_at, now()) end,
         buy_flagged_by = case when p_flag then coalesce(buy_flagged_by, auth.uid()) end
   where id = p_item and status = 'active' and kind <> 'finished_product';
  if not found then
    raise exception 'stock_item_not_found';
  end if;
end $$;

-- Saves a supplier item; making it preferred takes the mark off the others of the same stock item.
create function public.save_supplier_item(
  p_id uuid, p_supplier uuid, p_stock_item uuid, p_name text, p_code text, p_url text, p_unit_label text,
  p_unit_factor numeric, p_price int, p_min_qty numeric, p_lead int, p_preferred boolean, p_status text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  sid uuid := p_id;
  pref boolean := coalesce(p_preferred, false) and p_stock_item is not null and p_status = 'active';
begin
  if not public.has_action('supply.manage') then
    raise exception 'forbidden';
  end if;
  if pref then
    update public.supplier_items set preferred = false
     where stock_item_id = p_stock_item and preferred and id is distinct from p_id;
  end if;

  if p_id is null then
    insert into public.supplier_items
      (supplier_id, stock_item_id, name, code, url, unit_label, unit_factor, price_cents, min_order_qty,
       lead_time_days, preferred, status)
    values (p_supplier, p_stock_item, btrim(p_name), nullif(btrim(coalesce(p_code, '')), ''),
            nullif(btrim(coalesce(p_url, '')), ''), coalesce(nullif(btrim(coalesce(p_unit_label, '')), ''), 'unidade'),
            coalesce(p_unit_factor, 1), p_price, p_min_qty, p_lead, pref, p_status)
    returning id into sid;
  else
    update public.supplier_items
       set supplier_id = p_supplier, stock_item_id = p_stock_item, name = btrim(p_name),
           code = nullif(btrim(coalesce(p_code, '')), ''), url = nullif(btrim(coalesce(p_url, '')), ''),
           unit_label = coalesce(nullif(btrim(coalesce(p_unit_label, '')), ''), 'unidade'),
           unit_factor = coalesce(p_unit_factor, 1), price_cents = p_price, min_order_qty = p_min_qty,
           lead_time_days = p_lead, preferred = pref, status = p_status
     where id = p_id;
    if not found then
      raise exception 'supplier_item_not_found';
    end if;
  end if;
  return sid;
end $$;

-- What needs buying: counted items below the minimum (counting what is already on the way) and items someone
-- flagged, minus whatever is already ordered. One definition, used by the list and by the dashboard.
create function public.purchase_needs() returns table (
  item_id uuid, name text, kind text, unit text, min_quantity numeric, tracked boolean, available numeric,
  incoming numeric, shortage numeric, flagged_at timestamptz,
  supplier_id uuid, supplier_name text, supplier_item_id uuid, supplier_item_name text, unit_label text,
  unit_factor numeric, price_cents int, suggested numeric
)
language sql stable security definer set search_path = public as $$
  select i.id, i.name, i.kind, i.unit, i.min_quantity, i.track_quantity,
         case when i.track_quantity then b.available else null end,
         inc.qty,
         case when i.track_quantity then greatest(i.min_quantity - (b.available + inc.qty), 0) else 0 end,
         i.buy_flagged_at,
         sup.supplier_id, sup.supplier_name, sup.id, sup.name, coalesce(sup.unit_label, 'unidade'),
         coalesce(sup.unit_factor, 1), sup.price_cents,
         greatest(
           ceil(case when i.track_quantity then greatest(i.min_quantity - (b.available + inc.qty), 0) else 0 end
                / coalesce(sup.unit_factor, 1)),
           coalesce(sup.min_order_qty, 0), 1)
    from public.stock_items i
    join public.stock_balances b on b.item_id = i.id
    cross join lateral (
      select coalesce(sum((l.quantity - l.quantity_cancelled - l.quantity_received) * l.unit_factor), 0) as qty
        from public.purchase_lines l
        join public.purchases p on p.id = l.purchase_id and p.status = 'ordered'
       where l.stock_item_id = i.id and l.quantity - l.quantity_cancelled - l.quantity_received > 0) inc
    left join lateral (
      select si.id, si.name, si.unit_label, si.unit_factor, si.price_cents, si.min_order_qty,
             s.id as supplier_id, s.name as supplier_name
        from public.supplier_items si
        join public.suppliers s on s.id = si.supplier_id and s.status = 'active'
       where si.stock_item_id = i.id and si.status = 'active'
       order by si.preferred desc, si.price_cents asc nulls last, si.id
       limit 1) sup on true
   where public.has_action('supply.view')
     and i.status = 'active' and i.kind in ('material', 'packaging')
     and ((i.track_quantity and i.min_quantity - (b.available + inc.qty) > 0)
          or (i.buy_flagged_at is not null and inc.qty <= 0))
   order by sup.supplier_name nulls last, i.name
$$;

-- Reminders: material arriving soon and late ------------------------------------------------------------------------

create function public.notify_scan_supply() returns void
language plpgsql security definer set search_path = public as $$
declare
  p record;
  lead int;
  leads int[];
begin
  select default_lead_days into leads from public.notification_kinds where kind = 'supply.arriving';

  for p in
    select pu.id, pu.number, pu.expected_on, s.name as supplier_name
      from public.purchases pu
      join public.suppliers s on s.id = pu.supplier_id
     where pu.status = 'ordered' and pu.expected_on is not null
       and exists (select 1 from public.purchase_lines l
                    where l.purchase_id = pu.id and l.quantity - l.quantity_cancelled - l.quantity_received > 0)
  loop
    foreach lead in array coalesce(leads, '{}') loop
      if p.expected_on - current_date = lead then
        perform public.notify_users(
          'supply.arriving',
          case when lead = 0 then 'Material a chegar hoje' else 'Material a chegar daqui a ' || lead || ' dias' end,
          p.number || ' · ' || p.supplier_name || ' — previsto para ' || to_char(p.expected_on, 'DD/MM/YYYY') || '.',
          '/admin/purchases/' || p.id, 'purchase', p.id,
          'supply.arriving:' || p.id || ':' || p.expected_on || ':' || lead);
      end if;
    end loop;

    if p.expected_on < current_date then
      perform public.notify_users(
        'supply.late',
        'Material em atraso',
        p.number || ' · ' || p.supplier_name || ' devia ter chegado a ' || to_char(p.expected_on, 'DD/MM/YYYY') || '.',
        '/admin/purchases/' || p.id, 'purchase', p.id,
        'supply.late:' || p.id || ':' || p.expected_on);
    end if;
  end loop;
end $$;

-- Dashboard: what to buy and what is late --------------------------------------------------------------------------

create or replace function public.dashboard_focus_ids(p_kind text) returns setof uuid
language plpgsql stable security definer set search_path = public as $$
begin
  case p_kind
    when 'orders_overdue' then
      if public.has_action('orders.view') then
        return query select o.id from public.orders o
          where o.status in ('confirmed', 'in_progress', 'ready', 'delivering') and o.due_date < current_date;
      end if;
    when 'orders_blocked' then
      if public.has_action('orders.view') then
        return query select o.id from public.orders o
          where o.status in ('confirmed', 'in_progress', 'ready', 'delivering') and o.blocked_reason is not null;
      end if;
    when 'orders_approval' then
      if public.has_action('orders.view') then
        return query select distinct o.id from public.orders o
          join public.order_items i on i.order_id = o.id
          where o.status in ('confirmed', 'in_progress', 'ready', 'delivering')
            and i.stage = 'approval' and i.quantity_cancelled < i.quantity;
      end if;
    when 'orders_stale' then
      if public.has_action('orders.view') then
        return query select o.id from public.orders o
          where o.status = 'draft' and o.created_at < now() - interval '14 days';
      end if;
    when 'expenses_stale' then
      if public.has_action('expenses.view') then
        return query select e.id from public.expenses e
          where e.status = 'draft' and e.created_at < now() - interval '7 days';
      end if;
    when 'fairs_balance' then
      if public.has_action('fairs.view') then
        return query select f.id from public.fairs f
          where not f.archived and f.status = 'held' and f.balance_closed_at is null;
      end if;
    when 'fairs_packing' then
      if public.has_action('fairs.view') then
        return query select f.id from public.fairs f
          where not f.archived and f.status = 'confirmed'
            and f.starts_on between current_date and current_date + 14
            and exists (select 1 from public.fair_tasks t where t.fair_id = f.id and t.done_at is null);
      end if;
    when 'purchases_late' then
      if public.has_action('supply.view') then
        return query select o.id from public.purchase_overview o where o.overdue;
      end if;
    else
      raise exception 'unknown_focus';
  end case;
  return;
end $$;

create or replace function public.dashboard_attention() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  out jsonb := '{}'::jsonb;
  n bigint;
  m bigint;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;

  if public.has_action('orders.view') then
    out := out || jsonb_build_object(
      'orders_overdue', (select count(*) from public.dashboard_focus_ids('orders_overdue')),
      'orders_blocked', (select count(*) from public.dashboard_focus_ids('orders_blocked')),
      'orders_approval', (select count(*) from public.dashboard_focus_ids('orders_approval')),
      'orders_stale', (select count(*) from public.dashboard_focus_ids('orders_stale')));
  end if;

  if public.has_action('payments.view') then
    select count(*) filter (where overdue and to_collect_cents > 0),
           count(*) filter (where to_refund_cents > 0)
      into n, m from public.receivable_overview;
    out := out || jsonb_build_object('receivables_overdue', n, 'refunds_pending', m);
  end if;

  if public.has_action('stock.view') then
    select count(*) filter (where is_low and status = 'active'),
           count(*) filter (where is_empty and status = 'active')
      into n, m from public.stock_overview;
    out := out || jsonb_build_object('stock_low', n, 'stock_empty', m);
  end if;

  if public.has_action('supply.view') then
    out := out || jsonb_build_object(
      'purchase_needs', (select count(*) from public.purchase_needs()),
      'purchases_late', (select count(*) from public.dashboard_focus_ids('purchases_late')));
  end if;

  if public.has_action('fairs.view') then
    out := out || jsonb_build_object(
      'fairs_balance', (select count(*) from public.dashboard_focus_ids('fairs_balance')),
      'fairs_packing', (select count(*) from public.dashboard_focus_ids('fairs_packing')));
  end if;

  if public.has_action('expenses.view') then
    out := out || jsonb_build_object(
      'expenses_stale', (select count(*) from public.dashboard_focus_ids('expenses_stale')));
  end if;

  return out || jsonb_build_object('generated_at', now());
end $$;

create or replace function public.dashboard_week(p_to date, p_limit int default 15) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  total int;
  items jsonb;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;

  with src as (
    select 'order_due'::text as kind, o.id as ref_id, o.number as title, c.name as subtitle,
           o.due_date as on_date, o.due_date < current_date as overdue, '/admin/orders/' || o.id as link
      from public.orders o
      left join public.customers c on c.id = o.customer_id
     where public.has_action('orders.view')
       and o.status in ('confirmed', 'in_progress', 'ready', 'delivering')
       and o.due_date is not null and o.due_date <= p_to
    union all
    select 'fair', f.id, f.name || coalesce(' — ' || f.edition, ''), f.venue_name,
           greatest(f.starts_on, current_date), false, '/admin/fairs/' || f.id
      from public.fairs f
     where public.has_action('fairs.view')
       and not f.archived and f.status = 'confirmed' and f.starts_on is not null
       and f.starts_on <= p_to and coalesce(f.ends_on, f.starts_on) >= current_date
    union all
    select 'fair_task', t.id, t.title, f.name || coalesce(' — ' || f.edition, ''), t.due_date,
           t.due_date < current_date, '/admin/fairs/' || f.id
      from public.fair_tasks t
      join public.fairs f on f.id = t.fair_id
     where public.has_action('fairs.view')
       and t.done_at is null and t.due_date is not null and t.due_date <= p_to
       and not f.archived and f.status in ('applied', 'confirmed')
    union all
    select 'installment', i.id, coalesce(o.number, s.number), c.name, i.due_date, i.due_date < current_date,
           case when r.order_id is not null then '/admin/orders/' || r.order_id
                when r.sale_id is not null then '/admin/sales/' || r.sale_id
                else '/admin/payments' end
      from public.installment_calc i
      join public.receivables r on r.id = i.receivable_id
      left join public.orders o on o.id = r.order_id
      left join public.sales s on s.id = r.sale_id
      left join public.customers c on c.id = r.customer_id
     where public.has_action('payments.view')
       and i.paid_cents < i.amount_cents and i.due_date <= p_to
       and coalesce(o.status, 'confirmed') <> 'cancelled'
       and coalesce(s.status, 'confirmed') <> 'voided'
    union all
    select 'purchase_arrival', o.id, o.number, o.supplier_name, o.expected_on, o.overdue, '/admin/purchases/' || o.id
      from public.purchase_overview o
     where public.has_action('supply.view')
       and o.status = 'ordered' and o.open_lines > 0 and o.expected_on is not null and o.expected_on <= p_to
  )
  select (select count(*) from src),
         coalesce((select jsonb_agg(to_jsonb(x) order by x.on_date, x.kind, x.ref_id)
                     from (select * from src order by on_date, kind, ref_id limit greatest(p_limit, 1)) x),
                  '[]'::jsonb)
    into total, items;

  return jsonb_build_object('items', items, 'total', total, 'generated_at', now());
end $$;

-- Row level security --------------------------------------------------------------------------------------------------
-- Reads need supply.view; writes to suppliers need supply.manage; everything else is written by the functions above.

alter table public.suppliers enable row level security;
alter table public.supplier_items enable row level security;
alter table public.purchases enable row level security;
alter table public.purchase_lines enable row level security;
alter table public.purchase_receipts enable row level security;
alter table public.purchase_receipt_lines enable row level security;

create policy "read suppliers" on public.suppliers for select using (public.has_action('supply.view'));
create policy "create suppliers" on public.suppliers for insert with check (public.has_action('supply.manage'));
create policy "update suppliers" on public.suppliers for update
  using (public.has_action('supply.manage')) with check (public.has_action('supply.manage'));
create policy "delete suppliers" on public.suppliers for delete using (public.has_action('supply.manage'));

create policy "read supplier items" on public.supplier_items for select using (public.has_action('supply.view'));
create policy "delete supplier items" on public.supplier_items for delete using (public.has_action('supply.manage'));
create policy "read purchases" on public.purchases for select using (public.has_action('supply.view'));
create policy "read purchase lines" on public.purchase_lines for select using (public.has_action('supply.view'));
create policy "read purchase receipts" on public.purchase_receipts for select using (public.has_action('supply.view'));
create policy "read purchase receipt lines" on public.purchase_receipt_lines for select using (public.has_action('supply.view'));

-- Permissions -----------------------------------------------------------------------------------------------------------

revoke all on function public.save_purchase(uuid, uuid, date, text, text, int, text, jsonb, int) from public, anon;
revoke all on function public.order_purchase(uuid, date) from public, anon;
revoke all on function public.set_purchase_expected(uuid, date) from public, anon;
revoke all on function public.cancel_purchase(uuid, text) from public, anon;
revoke all on function public.receive_purchase(uuid, jsonb, date, text, text, boolean) from public, anon;
revoke all on function public.reverse_purchase_receipt(uuid, text) from public, anon;
revoke all on function public.create_received_purchase(uuid, date, text, text, int, text, jsonb, text) from public, anon;
revoke all on function public.purchase_to_expense(uuid) from public, anon;
revoke all on function public.set_buy_flag(uuid, boolean) from public, anon;
revoke all on function public.save_supplier_item(uuid, uuid, uuid, text, text, text, text, numeric, int, numeric, int, boolean, text) from public, anon;
revoke all on function public.purchase_needs() from public, anon;
revoke all on function public.notify_scan_supply() from public, anon, authenticated;
grant execute on function public.save_purchase(uuid, uuid, date, text, text, int, text, jsonb, int) to authenticated;
grant execute on function public.order_purchase(uuid, date) to authenticated;
grant execute on function public.set_purchase_expected(uuid, date) to authenticated;
grant execute on function public.cancel_purchase(uuid, text) to authenticated;
grant execute on function public.receive_purchase(uuid, jsonb, date, text, text, boolean) to authenticated;
grant execute on function public.reverse_purchase_receipt(uuid, text) to authenticated;
grant execute on function public.create_received_purchase(uuid, date, text, text, int, text, jsonb, text) to authenticated;
grant execute on function public.purchase_to_expense(uuid) to authenticated;
grant execute on function public.set_buy_flag(uuid, boolean) to authenticated;
grant execute on function public.save_supplier_item(uuid, uuid, uuid, text, text, text, text, numeric, int, numeric, int, boolean, text) to authenticated;
grant execute on function public.purchase_needs() to authenticated;
