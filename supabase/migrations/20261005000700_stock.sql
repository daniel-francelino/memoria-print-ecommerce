-- Stock (docs/modulos/stock.md): items, immutable movements, reservations and low-stock alerts.
--
-- Movements are the source of the physical quantity. Every change goes through the security
-- definer functions below, which lock the item row, so two requests can never take the last
-- unit. Reserved quantities come from orders (and, later, fairs).
--
-- Error codes: insufficient_stock, quantity_invalid, quantity_not_integer, count_below_reserved,
--   no_difference, stock_item_not_found, item_inactive, movement_immutable, already_reversed,
--   movement_automatic, stock_not_empty, stock_in_use, unit_locked, reservation_not_found

-- Items ----------------------------------------------------------------------------------

create table public.stock_items (
  id           uuid primary key default gen_random_uuid(),
  kind         text not null check (kind in ('finished_product', 'packaging', 'material')),
  -- Deleting a variation removes its (empty) stock item; movements and reservations block it.
  variant_id   uuid unique references public.product_variants (id) on delete cascade,
  name         text not null check (name = btrim(name) and char_length(name) between 2 and 160),
  unit         text not null default 'unit' check (unit in ('unit', 'sheet', 'meter', 'milliliter')),
  min_quantity numeric(12, 3) not null default 0 check (min_quantity >= 0),
  status       text not null default 'active' check (status in ('active', 'inactive')),
  -- Low-stock alert: one active alert per item; the cycle makes the next one a new alert.
  low_alert    boolean not null default false,
  alert_cycle  int not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  created_by   uuid,
  updated_by   uuid,
  constraint finished_product_has_variant check ((kind = 'finished_product') = (variant_id is not null)),
  constraint whole_minimum check (unit in ('meter', 'milliliter') or min_quantity = trunc(min_quantity))
);
create unique index stock_items_name_uniq on public.stock_items (lower(name)) where variant_id is null;

create table public.stock_movements (
  id               uuid primary key default gen_random_uuid(),
  item_id          uuid not null references public.stock_items (id) on delete restrict,
  kind             text not null check (kind in ('entry', 'exit', 'adjustment', 'reversal')),
  quantity         numeric(12, 3) not null check (quantity <> 0), -- signed
  counted_quantity numeric(12, 3) check (counted_quantity is null or counted_quantity >= 0),
  reason           text not null check (btrim(reason) <> '' and char_length(reason) <= 300),
  origin_type      text,
  origin_id        uuid,
  reverses_id      uuid unique references public.stock_movements (id),
  idempotency_key  text unique,
  occurred_at      timestamptz not null default now(),
  created_at       timestamptz not null default now(),
  created_by       uuid default auth.uid()
);
create index stock_movements_item_idx on public.stock_movements (item_id, occurred_at desc);
create index stock_movements_origin_idx on public.stock_movements (origin_type, origin_id);

create table public.stock_reservations (
  id                 uuid primary key default gen_random_uuid(),
  item_id            uuid not null references public.stock_items (id) on delete restrict,
  origin_type        text not null check (origin_type in ('order', 'fair')),
  origin_id          uuid not null,
  origin_item_id     uuid not null,
  quantity_initial   numeric(12, 3) not null check (quantity_initial > 0),
  quantity_remaining numeric(12, 3) not null check (quantity_remaining >= 0),
  status             text not null default 'active' check (status in ('active', 'consumed', 'released')),
  created_at         timestamptz not null default now(),
  created_by         uuid default auth.uid(),
  updated_at         timestamptz not null default now()
);
create unique index stock_reservations_active_uniq
  on public.stock_reservations (origin_type, origin_item_id) where status = 'active';
create index stock_reservations_item_idx on public.stock_reservations (item_id) where status = 'active';

-- Physical, reserved and available per item. Nothing is stored: it is always derived.
create view public.stock_balances with (security_invoker = true) as
  select i.id as item_id,
         coalesce((select sum(m.quantity) from public.stock_movements m where m.item_id = i.id), 0) as physical,
         coalesce((select sum(r.quantity_remaining) from public.stock_reservations r
                    where r.item_id = i.id and r.status = 'active'), 0) as reserved,
         coalesce((select sum(m.quantity) from public.stock_movements m where m.item_id = i.id), 0)
           - coalesce((select sum(r.quantity_remaining) from public.stock_reservations r
                        where r.item_id = i.id and r.status = 'active'), 0) as available
    from public.stock_items i;

-- Items with their balances, for lists and filters.
create view public.stock_overview with (security_invoker = true) as
  select i.id, i.kind, i.variant_id, i.name, i.unit, i.min_quantity, i.status,
         b.physical, b.reserved, b.available,
         (i.status = 'active' and b.available <= i.min_quantity) as is_low,
         (b.available <= 0) as is_empty
    from public.stock_items i
    join public.stock_balances b on b.item_id = i.id;

-- Guards -----------------------------------------------------------------------------------

create function public.stock_movements_immutable() returns trigger
language plpgsql set search_path = public as $$
begin
  raise exception 'movement_immutable';
end $$;

create trigger stock_movements_immutable_trg
  before update or delete on public.stock_movements
  for each row execute function public.stock_movements_immutable();

-- Security invoker on purpose: the finished-product rule relies on current_user, which is the
-- function owner inside the security definer functions that create those items.
create function public.stock_items_guard() returns trigger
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
    return new;
  end if;

  new.kind := old.kind;
  new.variant_id := old.variant_id;
  new.created_at := old.created_at;
  new.created_by := old.created_by;
  -- The alert state belongs to the system, not to the people editing the item.
  if current_user in ('authenticated', 'anon') then
    new.low_alert := old.low_alert;
    new.alert_cycle := old.alert_cycle;
  end if;

  if new.unit is distinct from old.unit
     and exists (select 1 from public.stock_movements where item_id = old.id) then
    raise exception 'unit_locked';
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

create trigger stock_items_guard_trg
  before insert or update on public.stock_items
  for each row execute function public.stock_items_guard();
create trigger stock_items_stamp_trg
  before insert or update on public.stock_items
  for each row execute function public.catalog_stamp();

-- Alerts -------------------------------------------------------------------------------------

update public.notification_kinds set available = true where kind = 'stock.low';

-- Opens the low-stock alert when available <= minimum (once per cycle) and resolves it when
-- the item is back above the minimum or inactive.
create function public.stock_evaluate_alert(p_item uuid) returns void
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
  low := it.status = 'active' and avail <= it.min_quantity;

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

-- A new minimum (or status) re-evaluates the alert straight away.
create function public.stock_items_after_change() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT'
     or new.min_quantity is distinct from old.min_quantity
     or new.status is distinct from old.status then
    perform public.stock_evaluate_alert(new.id);
  end if;
  return null;
end $$;

create trigger stock_items_after_change_trg
  after insert or update on public.stock_items
  for each row execute function public.stock_items_after_change();

-- Movements (internal core) -----------------------------------------------------------------

-- Applies a signed movement under a lock on the item. Rejects anything that would leave the
-- physical or the available quantity negative. `p_consume` is a reservation that the same
-- operation consumes (physical and reserved go down together). Idempotent per key.
create function public.stock_apply(
  p_item uuid,
  p_kind text,
  p_delta numeric,
  p_reason text,
  p_origin_type text,
  p_origin_id uuid,
  p_idem text,
  p_consume uuid default null,
  p_reverses uuid default null,
  p_counted numeric default null,
  p_occurred timestamptz default now()
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  it public.stock_items;
  existing uuid;
  phys numeric;
  res numeric;
  mid uuid;
  rsv public.stock_reservations;
begin
  if p_idem is not null then
    select id into existing from public.stock_movements where idempotency_key = p_idem;
    if found then
      return existing;
    end if;
  end if;

  select * into it from public.stock_items where id = p_item for update;
  if not found then
    raise exception 'stock_item_not_found';
  end if;
  if it.status <> 'active' then
    raise exception 'item_inactive';
  end if;
  if it.unit in ('unit', 'sheet') and p_delta <> trunc(p_delta) then
    raise exception 'quantity_not_integer';
  end if;

  select coalesce(sum(quantity), 0) into phys from public.stock_movements where item_id = p_item;
  select coalesce(sum(quantity_remaining), 0) into res
    from public.stock_reservations where item_id = p_item and status = 'active';

  if p_consume is not null then
    select * into rsv from public.stock_reservations where id = p_consume for update;
    if not found or rsv.status <> 'active' or rsv.item_id <> p_item or rsv.quantity_remaining < -p_delta then
      raise exception 'reservation_not_found';
    end if;
    res := res + p_delta; -- p_delta is negative: the reservation shrinks as the stock leaves
  end if;

  phys := phys + p_delta;
  if phys < 0 or phys - res < 0 then
    raise exception 'insufficient_stock';
  end if;

  insert into public.stock_movements
    (item_id, kind, quantity, counted_quantity, reason, origin_type, origin_id, reverses_id,
     idempotency_key, occurred_at)
  values (p_item, p_kind, p_delta, p_counted, left(btrim(p_reason), 300), p_origin_type, p_origin_id,
          p_reverses, p_idem, p_occurred)
  returning id into mid;

  if p_consume is not null then
    update public.stock_reservations
       set quantity_remaining = quantity_remaining + p_delta,
           status = case when quantity_remaining + p_delta = 0 then 'consumed' else status end,
           updated_at = now()
     where id = p_consume;
  end if;

  perform public.stock_evaluate_alert(p_item);
  return mid;
end $$;

-- Manual movements (stock.adjust) --------------------------------------------------------------

-- 'entry' and 'exit' take a positive quantity; 'adjustment' takes the counted quantity and
-- the system works out the difference. A count below what is reserved is refused.
create function public.register_stock_movement(
  p_item uuid,
  p_kind text,
  p_quantity numeric,
  p_reason text,
  p_occurred timestamptz default now(),
  p_idem text default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  phys numeric;
  res numeric;
  delta numeric;
begin
  if not public.has_action('stock.adjust') then
    raise exception 'forbidden';
  end if;
  if p_kind not in ('entry', 'exit', 'adjustment') then
    raise exception 'quantity_invalid';
  end if;
  if p_quantity is null or p_quantity < 0 or (p_kind <> 'adjustment' and p_quantity <= 0)
     or p_quantity <> round(p_quantity, 3) then
    raise exception 'quantity_invalid';
  end if;

  if p_kind = 'adjustment' then
    perform 1 from public.stock_items where id = p_item for update;
    select coalesce(sum(quantity), 0) into phys from public.stock_movements where item_id = p_item;
    select coalesce(sum(quantity_remaining), 0) into res
      from public.stock_reservations where item_id = p_item and status = 'active';
    if p_quantity < res then
      raise exception 'count_below_reserved';
    end if;
    delta := p_quantity - phys;
    if delta = 0 then
      raise exception 'no_difference';
    end if;
    return public.stock_apply(p_item, 'adjustment', delta, p_reason, null, null, p_idem, null, null, p_quantity, p_occurred);
  end if;

  return public.stock_apply(
    p_item, p_kind, case when p_kind = 'exit' then -p_quantity else p_quantity end,
    p_reason, null, null, p_idem, null, null, null, p_occurred
  );
end $$;

-- Compensates a manual movement. Automatic movements (orders, fairs) are reversed by the
-- module that created them. A movement can only be reversed once.
create function public.reverse_stock_movement(p_movement uuid, p_reason text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  orig public.stock_movements;
begin
  if not public.has_action('stock.adjust') then
    raise exception 'forbidden';
  end if;

  select * into orig from public.stock_movements where id = p_movement;
  if not found then
    raise exception 'stock_item_not_found';
  end if;
  if orig.kind = 'reversal' or orig.reverses_id is not null then
    raise exception 'already_reversed';
  end if;
  if orig.origin_type is not null then
    raise exception 'movement_automatic';
  end if;
  if exists (select 1 from public.stock_movements where reverses_id = p_movement) then
    raise exception 'already_reversed';
  end if;

  return public.stock_apply(orig.item_id, 'reversal', -orig.quantity, p_reason, null, null, null, null, p_movement);
end $$;

-- Reservations (used by orders; fairs later) -------------------------------------------------

create function public.stock_reserve(
  p_item uuid,
  p_origin_type text,
  p_origin_id uuid,
  p_origin_item uuid,
  p_quantity numeric
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  it public.stock_items;
  avail numeric;
  rid uuid;
begin
  select * into it from public.stock_items where id = p_item for update;
  if not found then
    raise exception 'stock_item_not_found';
  end if;
  if it.status <> 'active' then
    raise exception 'item_inactive';
  end if;
  if it.unit in ('unit', 'sheet') and p_quantity <> trunc(p_quantity) then
    raise exception 'quantity_not_integer';
  end if;

  -- Already reserved for this line (repeated request): keep it.
  select id into rid from public.stock_reservations
   where origin_type = p_origin_type and origin_item_id = p_origin_item and status = 'active';
  if found then
    return rid;
  end if;

  select available into avail from public.stock_balances where item_id = p_item;
  if p_quantity > avail then
    raise exception 'insufficient_stock';
  end if;

  insert into public.stock_reservations
    (item_id, origin_type, origin_id, origin_item_id, quantity_initial, quantity_remaining)
  values (p_item, p_origin_type, p_origin_id, p_origin_item, p_quantity, p_quantity)
  returning id into rid;

  perform public.stock_evaluate_alert(p_item);
  return rid;
end $$;

-- Releases what is left of the reservation of a line (cancellation).
create function public.stock_release(p_origin_type text, p_origin_item uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  rsv public.stock_reservations;
begin
  select * into rsv from public.stock_reservations
   where origin_type = p_origin_type and origin_item_id = p_origin_item and status = 'active'
   for update;
  if not found then
    return;
  end if;

  perform 1 from public.stock_items where id = rsv.item_id for update;
  update public.stock_reservations
     set status = 'released', quantity_remaining = 0, updated_at = now()
   where id = rsv.id;
  perform public.stock_evaluate_alert(rsv.item_id);
end $$;

-- Finished products come from variations ----------------------------------------------------

-- Makes sure a variation supplied from stock has its stock item (created without quantity;
-- the first quantity is an entry movement).
create function public.ensure_variant_stock_item(p_variant uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v public.product_variants;
  iid uuid;
  label text;
  product_name text;
begin
  select * into v from public.product_variants where id = p_variant;
  if not found or v.supply <> 'stock' or v.status <> 'active' then
    return null;
  end if;

  select id into iid from public.stock_items where variant_id = p_variant;
  if found then
    return iid;
  end if;

  select name into product_name from public.products where id = v.product_id;
  select coalesce(string_agg(o.name, ' / ' order by a.sort_order), 'Padrão') into label
    from public.product_variant_options vo
    join public.product_attribute_options o on o.id = vo.option_id
    join public.product_attributes a on a.id = vo.attribute_id
   where vo.variant_id = p_variant;

  insert into public.stock_items (kind, variant_id, name)
  values ('finished_product', p_variant, left(product_name || ' · ' || label || ' (' || v.sku || ')', 160))
  returning id into iid;
  return iid;
end $$;

-- A variation with stock or reservations cannot simply become "made to order".
create function public.variant_supply_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  iid uuid;
begin
  if new.supply = 'made_to_order' and old.supply = 'stock' then
    select id into iid from public.stock_items where variant_id = old.id;
    if found and (
      exists (select 1 from public.stock_balances where item_id = iid and (physical <> 0 or reserved <> 0))
    ) then
      raise exception 'stock_in_use';
    end if;
  end if;
  return new;
end $$;

create trigger variant_supply_guard_trg
  before update of supply on public.product_variants
  for each row execute function public.variant_supply_guard();

-- Same as before, plus the stock item of a variation supplied from stock.
create or replace function public.save_variant(
  p_id uuid,
  p_product uuid,
  p_sku text,
  p_option_ids uuid[],
  p_price int,
  p_supply text,
  p_lead int,
  p_status text,
  p_set_cost boolean,
  p_cost int,
  p_expected_version int
) returns uuid
language plpgsql set search_path = public as $$
declare
  vid uuid := p_id;
  sig text;
begin
  if not exists (select 1 from public.products where id = p_product) then
    raise exception 'product_not_found';
  end if;
  if p_id is null and not public.has_action('variants.create') then
    raise exception 'forbidden';
  end if;
  if p_id is not null and not public.has_action('variants.update') then
    raise exception 'forbidden';
  end if;
  if p_set_cost and not (public.has_action('costs.view') and public.has_action('prices.update')) then
    raise exception 'cost_requires_permission';
  end if;

  sig := public.variant_signature(p_product, p_option_ids, p_id, p_status);

  if p_id is null then
    insert into public.product_variants
      (product_id, sku, signature, price_cents, supply, lead_time_days, status)
    values (p_product, p_sku, sig, p_price, p_supply, p_lead, p_status)
    returning id into vid;
  else
    update public.product_variants
       set sku = p_sku, signature = sig, price_cents = p_price, supply = p_supply,
           lead_time_days = p_lead, status = p_status
     where id = p_id and product_id = p_product and version = p_expected_version;
    if not found then
      if exists (select 1 from public.product_variants where id = p_id) then
        raise exception 'version_conflict';
      end if;
      raise exception 'variant_not_found';
    end if;
  end if;

  perform public.set_variant_options(vid, p_option_ids);

  if p_set_cost then
    if p_cost is null then
      delete from public.product_variant_costs where variant_id = vid;
    else
      insert into public.product_variant_costs (variant_id, cost_cents)
      values (vid, p_cost)
      on conflict (variant_id) do update set cost_cents = excluded.cost_cents;
    end if;
  end if;

  perform public.ensure_variant_stock_item(vid);
  return vid;
end $$;

-- Items for the variations that already exist.
do $$
declare
  v record;
begin
  for v in select id from public.product_variants where supply = 'stock' and status = 'active' loop
    perform public.ensure_variant_stock_item(v.id);
  end loop;
end $$;

-- RLS -----------------------------------------------------------------------------------------

alter table public.stock_items enable row level security;
alter table public.stock_movements enable row level security;
alter table public.stock_reservations enable row level security;

create policy "read stock items" on public.stock_items
  for select using (public.has_action('stock.view'));
create policy "create stock items" on public.stock_items
  for insert with check (public.has_action('stock.manage_items'));
create policy "update stock items" on public.stock_items
  for update using (public.has_action('stock.manage_items'))
  with check (public.has_action('stock.manage_items'));
create policy "delete stock items" on public.stock_items
  for delete using (public.has_action('stock.manage_items'));

create policy "read stock movements" on public.stock_movements
  for select using (public.has_action('stock.view'));
create policy "read stock reservations" on public.stock_reservations
  for select using (public.has_action('stock.view'));
-- No write policies on movements and reservations: only the functions above write them.

revoke all on function public.stock_apply(uuid, text, numeric, text, text, uuid, text, uuid, uuid, numeric, timestamptz) from public, anon, authenticated;
revoke all on function public.stock_evaluate_alert(uuid) from public, anon, authenticated;
revoke all on function public.stock_items_after_change() from public, anon, authenticated;
revoke all on function public.stock_reserve(uuid, text, uuid, uuid, numeric) from public, anon, authenticated;
revoke all on function public.stock_release(text, uuid) from public, anon, authenticated;
revoke all on function public.ensure_variant_stock_item(uuid) from public, anon;
revoke all on function public.variant_supply_guard() from public, anon, authenticated;
revoke all on function public.register_stock_movement(uuid, text, numeric, text, timestamptz, text) from public, anon;
revoke all on function public.reverse_stock_movement(uuid, text) from public, anon;
