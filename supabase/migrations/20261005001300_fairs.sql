-- Fairs and events: editions, preparation, stock taken to the stand, sales and orders captured there,
-- return and reconciliation. See docs/modulos/feiras.md.
--
-- Error codes raised by the functions (mapped to Portuguese in the app):
--   forbidden, fair_not_found, fair_invalid, fair_incomplete, fair_status_invalid, fair_has_activity,
--   fair_not_confirmed, fair_stock_missing, fair_not_carried, fair_already_carried, fair_item_in_use,
--   fair_stock_pending, fair_balance_closed, fair_archive_blocked, fair_delete_blocked, version_conflict,
--   reason_required, task_not_found, budget_not_found, quantity_invalid, return_exceeds, plus the stock codes.
--
-- Rules kept by the database:
--   * Reserving stock for a fair is all-or-nothing: conflicts are returned and nothing is reserved.
--   * Taking items to the stand does not move physical stock; the reservation only removes them from the
--     availability of other channels. Returning to the shop releases the reservation and creates no entry.
--   * A sale at the fair consumes the reservation of THAT edition only; selling more than is on the stand
--     is refused (a reinforcement has to be recorded first).
--   * Totals per item are derived from audited events (nothing editable):
--     carried + reinforcements + customer returns = sold + returned to shop + losses + still at the fair.
--   * Every stock command carries an idempotency key; repeating it changes nothing.

-- Tables -------------------------------------------------------------------------------------------------

create table public.fair_series (
  id   uuid primary key default gen_random_uuid(),
  name text not null check (name = btrim(name) and char_length(name) between 2 and 120)
);
create unique index fair_series_name_uniq on public.fair_series (lower(name));

create table public.fairs (
  id                uuid primary key default gen_random_uuid(),
  name              text not null check (name = btrim(name) and char_length(name) between 2 and 160),
  edition           text check (edition is null or char_length(edition) <= 80),
  series_id         uuid references public.fair_series (id) on delete set null,
  kind              text not null default 'fair' check (kind in ('fair', 'market', 'other')),
  organizer         text check (organizer is null or char_length(organizer) <= 160),
  contact           text check (contact is null or char_length(contact) <= 200),
  signup_url        text check (signup_url is null or char_length(signup_url) <= 400),
  venue_name        text check (venue_name is null or char_length(venue_name) <= 160),
  address           text check (address is null or char_length(address) <= 300),
  starts_on         date,
  ends_on           date,
  application_due   date,
  setup_on          date,
  teardown_on       date,
  responsible_id    uuid references public.profiles (id) on delete set null,
  stand_size        text check (stand_size is null or char_length(stand_size) <= 120),
  power             text check (power is null or char_length(power) <= 120),
  access_notes      text check (access_notes is null or char_length(access_notes) <= 1000),
  rules             text check (rules is null or char_length(rules) <= 2000),
  notes             text check (notes is null or char_length(notes) <= 2000),
  final_notes       text check (final_notes is null or char_length(final_notes) <= 2000),
  status            text not null default 'evaluating'
                      check (status in ('evaluating', 'applied', 'confirmed', 'held', 'cancelled', 'rejected')),
  cancel_reason     text check (cancel_reason is null or char_length(cancel_reason) <= 300),
  balance_closed_at timestamptz,
  archived          boolean not null default false,
  version           int not null default 1,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  created_by        uuid,
  updated_by        uuid,
  constraint fair_dates_order check (starts_on is null or ends_on is null or ends_on >= starts_on)
);
create index fairs_dates_idx on public.fairs (starts_on desc);
create index fairs_series_idx on public.fairs (series_id);

create table public.fair_events (
  id         bigint generated always as identity primary key,
  fair_id    uuid not null references public.fairs (id) on delete cascade,
  action     text not null,
  detail     text,
  actor_id   uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index fair_events_idx on public.fair_events (fair_id, created_at desc);

create table public.fair_tasks (
  id          uuid primary key default gen_random_uuid(),
  fair_id     uuid not null references public.fairs (id) on delete cascade,
  title       text not null check (char_length(btrim(title)) between 1 and 160),
  assignee_id uuid references public.profiles (id) on delete set null,
  due_date    date,
  done_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index fair_tasks_fair_idx on public.fair_tasks (fair_id);

-- Planned costs: no effect on money. A null amount is "still unknown", never zero.
create table public.fair_budget_items (
  id           uuid primary key default gen_random_uuid(),
  fair_id      uuid not null references public.fairs (id) on delete cascade,
  category     text not null check (char_length(btrim(category)) between 1 and 80),
  description  text check (description is null or char_length(description) <= 200),
  amount_cents bigint check (amount_cents is null or amount_cents >= 0)
);
create index fair_budget_fair_idx on public.fair_budget_items (fair_id);

create table public.fair_packing_items (
  id               uuid primary key default gen_random_uuid(),
  fair_id          uuid not null references public.fairs (id) on delete cascade,
  stock_item_id    uuid not null references public.stock_items (id) on delete restrict,
  planned_quantity numeric(12, 3) not null check (planned_quantity > 0),
  unique (fair_id, stock_item_id)
);

create table public.fair_stock_events (
  id              uuid primary key default gen_random_uuid(),
  packing_item_id uuid not null references public.fair_packing_items (id) on delete restrict,
  kind            text not null check (kind in ('reserve', 'carry', 'reinforce', 'sale', 'customer_return', 'return', 'loss')),
  quantity        numeric(12, 3) not null check (quantity >= 0),
  movement_id     uuid references public.stock_movements (id) on delete restrict,
  sale_id         uuid references public.sales (id) on delete restrict,
  note            text check (note is null or char_length(note) <= 300),
  idempotency_key text unique,
  actor_id        uuid default auth.uid(),
  created_at      timestamptz not null default now()
);
create index fair_stock_events_item_idx on public.fair_stock_events (packing_item_id, created_at);

create function public.fair_stock_events_immutable() returns trigger
language plpgsql as $$
begin
  raise exception 'fair_events_immutable';
end $$;
create trigger fair_stock_events_immutable_trg
  before update or delete on public.fair_stock_events
  for each row execute function public.fair_stock_events_immutable();

-- Links with the other modules --------------------------------------------------------------------------

alter table public.sales add column fair_id uuid references public.fairs (id) on delete restrict;
alter table public.orders add column fair_id uuid references public.fairs (id) on delete restrict;
alter table public.expense_allocations add column fair_id uuid references public.fairs (id) on delete restrict;
create index sales_fair_idx on public.sales (fair_id);
create index orders_fair_idx on public.orders (fair_id);
create index expense_allocations_fair_idx on public.expense_allocations (fair_id);

-- Derived view ---------------------------------------------------------------------------------------------

create view public.fair_packing_status as
  with ev as (
    select e.packing_item_id,
           coalesce(sum(e.quantity) filter (where e.kind in ('carry', 'reinforce')), 0) as carried,
           coalesce(sum(e.quantity) filter (where e.kind = 'reinforce'), 0) as reinforced,
           coalesce(sum(e.quantity) filter (where e.kind = 'sale'), 0) as sold,
           coalesce(sum(e.quantity) filter (where e.kind = 'customer_return'), 0) as customer_returns,
           coalesce(sum(e.quantity) filter (where e.kind = 'return'), 0) as returned,
           coalesce(sum(e.quantity) filter (where e.kind = 'loss'), 0) as lost,
           bool_or(e.kind = 'carry') as has_carry,
           bool_or(e.kind = 'reserve') as has_reserve
      from public.fair_stock_events e group by e.packing_item_id
  )
  select pi.id, pi.fair_id, pi.stock_item_id, si.name, si.unit, si.variant_id, pi.planned_quantity,
         coalesce((select sum(r.quantity_remaining) from public.stock_reservations r
                    where r.origin_type = 'fair' and r.origin_item_id = pi.id and r.status = 'active'), 0) as at_fair,
         coalesce(ev.carried, 0) as carried, coalesce(ev.reinforced, 0) as reinforced, coalesce(ev.sold, 0) as sold,
         coalesce(ev.customer_returns, 0) as customer_returns, coalesce(ev.returned, 0) as returned,
         coalesce(ev.lost, 0) as lost, coalesce(ev.has_carry, false) as is_carried,
         coalesce(ev.has_reserve, false) as is_reserved
    from public.fair_packing_items pi
    join public.stock_items si on si.id = pi.stock_item_id
    left join ev on ev.packing_item_id = pi.id
   where public.has_action('fairs.view');

-- Helpers --------------------------------------------------------------------------------------------------

create function public.fair_log(p_fair uuid, p_action text, p_detail text) returns void
language sql security definer set search_path = public as $$
  insert into public.fair_events (fair_id, action, detail) values (p_fair, p_action, left(p_detail, 500))
$$;

create function public.fair_lock(p_fair uuid, p_version int) returns public.fairs
language plpgsql security definer set search_path = public as $$
declare
  f public.fairs;
begin
  select * into f from public.fairs where id = p_fair for update;
  if not found then
    raise exception 'fair_not_found';
  end if;
  if p_version is not null and f.version <> p_version then
    raise exception 'version_conflict';
  end if;
  return f;
end $$;

-- Sets what is held for the fair on one packing line (reserve more, release some, or all).
create function public.fair_set_reserved(p_pack uuid, p_qty numeric) returns void
language plpgsql security definer set search_path = public as $$
declare
  pi public.fair_packing_items;
  it public.stock_items;
  rsv public.stock_reservations;
  cur numeric;
  avail numeric;
begin
  select * into pi from public.fair_packing_items where id = p_pack;
  select * into it from public.stock_items where id = pi.stock_item_id for update;
  if p_qty is null or p_qty < 0 then
    raise exception 'quantity_invalid';
  end if;
  if it.unit in ('unit', 'sheet') and p_qty <> trunc(p_qty) then
    raise exception 'quantity_not_integer';
  end if;

  select * into rsv from public.stock_reservations
   where origin_type = 'fair' and origin_item_id = p_pack and status = 'active' for update;
  cur := coalesce(rsv.quantity_remaining, 0);
  if p_qty = cur then
    return;
  end if;

  if p_qty > cur then
    select available into avail from public.stock_balances where item_id = pi.stock_item_id;
    if p_qty - cur > avail then
      raise exception 'insufficient_stock';
    end if;
    if rsv.id is null then
      insert into public.stock_reservations (item_id, origin_type, origin_id, origin_item_id, quantity_initial, quantity_remaining)
      values (pi.stock_item_id, 'fair', pi.fair_id, p_pack, p_qty, p_qty);
    else
      update public.stock_reservations
         set quantity_remaining = p_qty, quantity_initial = quantity_initial + (p_qty - cur), updated_at = now()
       where id = rsv.id;
    end if;
  elsif p_qty = 0 then
    update public.stock_reservations set status = 'released', quantity_remaining = 0, updated_at = now() where id = rsv.id;
  else
    update public.stock_reservations set quantity_remaining = p_qty, updated_at = now() where id = rsv.id;
  end if;
  perform public.stock_evaluate_alert(pi.stock_item_id);
end $$;

create function public.fair_event(
  p_pack uuid, p_kind text, p_qty numeric, p_movement uuid, p_sale uuid, p_note text, p_idem text
) returns void
language sql security definer set search_path = public as $$
  insert into public.fair_stock_events (packing_item_id, kind, quantity, movement_id, sale_id, note, idempotency_key)
  values (p_pack, p_kind, p_qty, p_movement, p_sale, left(p_note, 300), p_idem)
  on conflict (idempotency_key) do nothing
$$;

-- Edition data and status ----------------------------------------------------------------------------------

create function public.save_fair(
  p_id uuid, p_version int, p_name text, p_edition text, p_series text, p_kind text, p_organizer text,
  p_contact text, p_signup text, p_venue text, p_address text, p_starts date, p_ends date, p_application date,
  p_setup date, p_teardown date, p_responsible uuid, p_stand text, p_power text, p_access text, p_rules text,
  p_notes text, p_final_notes text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  fid uuid := p_id;
  f public.fairs;
  sid uuid;
  clean_series text := nullif(btrim(coalesce(p_series, '')), '');
begin
  if not public.has_action(case when p_id is null then 'fairs.create' else 'fairs.update' end) then
    raise exception 'forbidden';
  end if;
  if p_kind not in ('fair', 'market', 'other') or char_length(btrim(coalesce(p_name, ''))) < 2
     or (p_starts is not null and p_ends is not null and p_ends < p_starts) then
    raise exception 'fair_invalid';
  end if;

  if clean_series is not null then
    insert into public.fair_series (name) values (clean_series)
    on conflict (lower(name)) do update set name = public.fair_series.name
    returning id into sid;
  end if;

  if p_id is null then
    insert into public.fairs
      (name, edition, series_id, kind, organizer, contact, signup_url, venue_name, address, starts_on, ends_on,
       application_due, setup_on, teardown_on, responsible_id, stand_size, power, access_notes, rules, notes,
       final_notes, created_by, updated_by)
    values
      (btrim(p_name), nullif(btrim(coalesce(p_edition, '')), ''), sid, p_kind, nullif(btrim(coalesce(p_organizer, '')), ''),
       nullif(btrim(coalesce(p_contact, '')), ''), nullif(btrim(coalesce(p_signup, '')), ''),
       nullif(btrim(coalesce(p_venue, '')), ''), nullif(btrim(coalesce(p_address, '')), ''), p_starts, p_ends,
       p_application, p_setup, p_teardown, p_responsible, nullif(btrim(coalesce(p_stand, '')), ''),
       nullif(btrim(coalesce(p_power, '')), ''), nullif(btrim(coalesce(p_access, '')), ''),
       nullif(btrim(coalesce(p_rules, '')), ''), nullif(btrim(coalesce(p_notes, '')), ''),
       nullif(btrim(coalesce(p_final_notes, '')), ''), auth.uid(), auth.uid())
    returning id into fid;
    perform public.fair_log(fid, 'created', null);
  else
    f := public.fair_lock(p_id, p_version);
    if f.status in ('cancelled', 'rejected') then
      raise exception 'fair_status_invalid';
    end if;
    if f.starts_on is distinct from p_starts or f.ends_on is distinct from p_ends then
      perform public.fair_log(p_id, 'dates_changed',
        coalesce(f.starts_on::text, '?') || '–' || coalesce(f.ends_on::text, '?') || ' → ' || coalesce(p_starts::text, '?') || '–' || coalesce(p_ends::text, '?'));
    end if;
    update public.fairs
       set name = btrim(p_name), edition = nullif(btrim(coalesce(p_edition, '')), ''), series_id = sid, kind = p_kind,
           organizer = nullif(btrim(coalesce(p_organizer, '')), ''), contact = nullif(btrim(coalesce(p_contact, '')), ''),
           signup_url = nullif(btrim(coalesce(p_signup, '')), ''), venue_name = nullif(btrim(coalesce(p_venue, '')), ''),
           address = nullif(btrim(coalesce(p_address, '')), ''), starts_on = p_starts, ends_on = p_ends,
           application_due = p_application, setup_on = p_setup, teardown_on = p_teardown, responsible_id = p_responsible,
           stand_size = nullif(btrim(coalesce(p_stand, '')), ''), power = nullif(btrim(coalesce(p_power, '')), ''),
           access_notes = nullif(btrim(coalesce(p_access, '')), ''), rules = nullif(btrim(coalesce(p_rules, '')), ''),
           notes = nullif(btrim(coalesce(p_notes, '')), ''), final_notes = nullif(btrim(coalesce(p_final_notes, '')), ''),
           version = version + 1, updated_at = now(), updated_by = auth.uid()
     where id = p_id;
    -- Confirmed participations keep their required data.
    if f.status in ('confirmed', 'held') and (p_starts is null or p_ends is null or p_responsible is null
       or nullif(btrim(coalesce(p_venue, '')), '') is null or nullif(btrim(coalesce(p_address, '')), '') is null) then
      raise exception 'fair_incomplete';
    end if;
  end if;
  return fid;
end $$;

-- Status changes only through here: cancelling cannot be done with a generic edit.
create function public.set_fair_status(p_fair uuid, p_status text, p_reason text, p_version int) returns void
language plpgsql security definer set search_path = public as $$
declare
  f public.fairs;
  pack record;
begin
  if not public.has_action(case when p_status = 'cancelled' then 'fairs.delete' else 'fairs.update' end) then
    raise exception 'forbidden';
  end if;
  f := public.fair_lock(p_fair, p_version);

  if not (
       (f.status = 'evaluating' and p_status in ('applied', 'confirmed', 'rejected', 'cancelled'))
    or (f.status = 'applied' and p_status in ('confirmed', 'rejected', 'cancelled'))
    or (f.status = 'confirmed' and p_status in ('held', 'cancelled'))
  ) then
    raise exception 'fair_status_invalid';
  end if;

  if p_status = 'confirmed' and (f.starts_on is null or f.ends_on is null or f.responsible_id is null
     or nullif(btrim(coalesce(f.venue_name, '')), '') is null or nullif(btrim(coalesce(f.address, '')), '') is null) then
    raise exception 'fair_incomplete';
  end if;

  if p_status in ('cancelled', 'rejected') then
    if p_status = 'cancelled' and nullif(btrim(p_reason), '') is null then
      raise exception 'reason_required';
    end if;
    -- Once something happened (sales), the edition cannot just be cancelled: it is closed as held.
    if exists (select 1 from public.sales where fair_id = p_fair and status = 'confirmed') then
      raise exception 'fair_has_activity';
    end if;
    -- Unused reservations go back to the shop; expenses and sales are left untouched.
    for pack in select id from public.fair_packing_items where fair_id = p_fair loop
      perform public.fair_set_reserved(pack.id, 0);
    end loop;
    perform public.resolve_notifications('fair', p_fair);
  end if;

  update public.fairs
     set status = p_status, cancel_reason = case when p_status in ('cancelled', 'rejected') then left(btrim(p_reason), 300) else cancel_reason end,
         version = version + 1, updated_at = now(), updated_by = auth.uid()
   where id = p_fair;
  perform public.fair_log(p_fair, 'status', f.status || ' → ' || p_status || coalesce(': ' || nullif(btrim(p_reason), ''), ''));
end $$;

-- Done once everything is back from the stand (or accounted for).
create function public.close_fair_balance(p_fair uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  f public.fairs;
begin
  if not public.has_action('fairs.update') then
    raise exception 'forbidden';
  end if;
  f := public.fair_lock(p_fair, null);
  if f.status <> 'held' then
    raise exception 'fair_status_invalid';
  end if;
  if exists (select 1 from public.fair_packing_status where fair_id = p_fair and at_fair > 0) then
    raise exception 'fair_stock_pending';
  end if;
  update public.fairs set balance_closed_at = now(), version = version + 1, updated_at = now() where id = p_fair;
  perform public.fair_log(p_fair, 'balance_closed', null);
  perform public.resolve_notifications('fair', p_fair);
end $$;

create function public.archive_fair(p_fair uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  f public.fairs;
begin
  if not public.has_action('fairs.delete') then
    raise exception 'forbidden';
  end if;
  f := public.fair_lock(p_fair, null);
  if f.status in ('evaluating', 'applied', 'confirmed') or exists (select 1 from public.fair_packing_status where fair_id = p_fair and at_fair > 0) then
    raise exception 'fair_archive_blocked';
  end if;
  update public.fairs set archived = true, updated_at = now() where id = p_fair;
end $$;

create function public.unarchive_fair(p_fair uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.has_action('fairs.delete') then
    raise exception 'forbidden';
  end if;
  update public.fairs set archived = false, updated_at = now() where id = p_fair;
end $$;

-- Only a draft (still evaluating) without references can be deleted.
create function public.delete_fair(p_fair uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  f public.fairs;
begin
  if not public.has_action('fairs.delete') then
    raise exception 'forbidden';
  end if;
  f := public.fair_lock(p_fair, null);
  if f.status <> 'evaluating' or exists (select 1 from public.sales where fair_id = p_fair)
     or exists (select 1 from public.orders where fair_id = p_fair)
     or exists (select 1 from public.expense_allocations where fair_id = p_fair)
     or exists (select 1 from public.fair_stock_events e join public.fair_packing_items pi on pi.id = e.packing_item_id where pi.fair_id = p_fair) then
    raise exception 'fair_delete_blocked';
  end if;
  delete from public.fair_packing_items where fair_id = p_fair;
  delete from public.fairs where id = p_fair;
end $$;

-- A new edition from an old one: conditions, checklist, planned costs and packing list, as a draft.
create function public.duplicate_fair(p_fair uuid, p_edition text, p_starts date, p_ends date) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  f public.fairs;
  nid uuid;
begin
  if not public.has_action('fairs.create') then
    raise exception 'forbidden';
  end if;
  if p_starts is null or p_ends is null or p_ends < p_starts then
    raise exception 'fair_invalid';
  end if;
  select * into f from public.fairs where id = p_fair;
  if not found then
    raise exception 'fair_not_found';
  end if;

  insert into public.fairs
    (name, edition, series_id, kind, organizer, contact, signup_url, venue_name, address, starts_on, ends_on,
     responsible_id, stand_size, power, access_notes, rules, created_by, updated_by)
  values (f.name, nullif(btrim(coalesce(p_edition, '')), ''), f.series_id, f.kind, f.organizer, f.contact, f.signup_url,
          f.venue_name, f.address, p_starts, p_ends, f.responsible_id, f.stand_size, f.power, f.access_notes, f.rules,
          auth.uid(), auth.uid())
  returning id into nid;

  -- A series groups the editions; a fair without one gets one from its own name.
  if f.series_id is null then
    insert into public.fair_series (name) values (f.name)
    on conflict (lower(name)) do nothing;
    update public.fairs set series_id = (select id from public.fair_series where lower(name) = lower(f.name))
     where id in (p_fair, nid);
  end if;

  insert into public.fair_tasks (fair_id, title) select nid, title from public.fair_tasks where fair_id = p_fair;
  insert into public.fair_budget_items (fair_id, category, description, amount_cents)
    select nid, category, description, amount_cents from public.fair_budget_items where fair_id = p_fair;
  insert into public.fair_packing_items (fair_id, stock_item_id, planned_quantity)
    select nid, stock_item_id, planned_quantity from public.fair_packing_items where fair_id = p_fair;
  perform public.fair_log(nid, 'duplicated', 'a partir de ' || f.name || coalesce(' ' || f.edition, ''));
  return nid;
end $$;

-- Preparation --------------------------------------------------------------------------------------------------

create function public.add_fair_task(p_fair uuid, p_title text, p_assignee uuid, p_due date) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  tid uuid;
begin
  if not public.has_action('fairs.update') then
    raise exception 'forbidden';
  end if;
  perform public.fair_lock(p_fair, null);
  insert into public.fair_tasks (fair_id, title, assignee_id, due_date)
  values (p_fair, btrim(p_title), p_assignee, p_due) returning id into tid;
  return tid;
end $$;

create function public.set_fair_task_done(p_task uuid, p_done boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.has_action('fairs.update') then
    raise exception 'forbidden';
  end if;
  update public.fair_tasks set done_at = case when p_done then now() end where id = p_task;
  if not found then
    raise exception 'task_not_found';
  end if;
end $$;

create function public.delete_fair_task(p_task uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.has_action('fairs.update') then
    raise exception 'forbidden';
  end if;
  delete from public.fair_tasks where id = p_task;
end $$;

create function public.save_fair_budget_item(p_fair uuid, p_id uuid, p_category text, p_description text, p_amount bigint)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  bid uuid := p_id;
begin
  if not (public.has_action('fairs.update') and public.has_action('costs.manage')) then
    raise exception 'forbidden';
  end if;
  if p_amount is not null and p_amount < 0 then
    raise exception 'fair_invalid';
  end if;
  perform public.fair_lock(p_fair, null);
  if p_id is null then
    insert into public.fair_budget_items (fair_id, category, description, amount_cents)
    values (p_fair, btrim(p_category), nullif(btrim(coalesce(p_description, '')), ''), p_amount) returning id into bid;
  else
    update public.fair_budget_items
       set category = btrim(p_category), description = nullif(btrim(coalesce(p_description, '')), ''), amount_cents = p_amount
     where id = p_id and fair_id = p_fair;
    if not found then
      raise exception 'budget_not_found';
    end if;
  end if;
  return bid;
end $$;

create function public.delete_fair_budget_item(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (public.has_action('fairs.update') and public.has_action('costs.manage')) then
    raise exception 'forbidden';
  end if;
  delete from public.fair_budget_items where id = p_id;
end $$;

-- The planned list does not reserve anything.
create function public.save_fair_packing_item(p_fair uuid, p_stock_item uuid, p_planned numeric) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  pid uuid;
begin
  if not public.has_action('fairs.update') then
    raise exception 'forbidden';
  end if;
  if p_planned is null or p_planned <= 0 then
    raise exception 'quantity_invalid';
  end if;
  perform public.fair_lock(p_fair, null);
  insert into public.fair_packing_items (fair_id, stock_item_id, planned_quantity)
  values (p_fair, p_stock_item, p_planned)
  on conflict (fair_id, stock_item_id) do update set planned_quantity = excluded.planned_quantity
  returning id into pid;
  return pid;
end $$;

create function public.remove_fair_packing_item(p_pack uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.has_action('fairs.update') then
    raise exception 'forbidden';
  end if;
  if exists (select 1 from public.fair_stock_events where packing_item_id = p_pack) then
    raise exception 'fair_item_in_use';
  end if;
  delete from public.fair_packing_items where id = p_pack;
end $$;

-- Stock at the stand ---------------------------------------------------------------------------------------------

-- Reserves every planned line or none: conflicts are returned, nothing is reserved when there are any.
create function public.fair_reserve(p_fair uuid, p_idem text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  f public.fairs;
  pack record;
  conflicts jsonb := '[]'::jsonb;
  avail numeric;
  n int := 0;
begin
  if not (public.has_action('stock.adjust') and public.has_action('fairs.view')) then
    raise exception 'forbidden';
  end if;
  f := public.fair_lock(p_fair, null);
  if f.status <> 'confirmed' then
    raise exception 'fair_not_confirmed';
  end if;

  for pack in
    select pi.id, pi.planned_quantity, si.name, si.id as item_id
      from public.fair_packing_items pi join public.stock_items si on si.id = pi.stock_item_id
     where pi.fair_id = p_fair
       and not exists (select 1 from public.fair_stock_events e where e.packing_item_id = pi.id and e.kind = 'reserve')
  loop
    select available into avail from public.stock_balances where item_id = pack.item_id;
    if pack.planned_quantity > coalesce(avail, 0) then
      conflicts := conflicts || jsonb_build_object('name', pack.name, 'planned', pack.planned_quantity, 'available', coalesce(avail, 0));
    end if;
  end loop;
  if jsonb_array_length(conflicts) > 0 then
    return jsonb_build_object('ok', false, 'conflicts', conflicts);
  end if;

  for pack in
    select pi.id, pi.planned_quantity from public.fair_packing_items pi
     where pi.fair_id = p_fair
       and not exists (select 1 from public.fair_stock_events e where e.packing_item_id = pi.id and e.kind = 'reserve')
  loop
    perform public.fair_set_reserved(pack.id, pack.planned_quantity);
    perform public.fair_event(pack.id, 'reserve', pack.planned_quantity, null, null, null,
      case when p_idem is not null then p_idem || ':' || pack.id end);
    n := n + 1;
  end loop;
  perform public.fair_log(p_fair, 'reserved', n || ' linha(s)');
  return jsonb_build_object('ok', true, 'reserved', n);
end $$;

-- What was really taken. Fewer than reserved releases the difference; more reserves the extra (or fails).
create function public.fair_carry(p_fair uuid, p_items jsonb, p_idem text) returns void
language plpgsql security definer set search_path = public as $$
declare
  f public.fairs;
  item jsonb;
  pack public.fair_packing_items;
  qty numeric;
begin
  if not (public.has_action('stock.adjust') and public.has_action('fairs.view')) then
    raise exception 'forbidden';
  end if;
  f := public.fair_lock(p_fair, null);
  if f.status <> 'confirmed' then
    raise exception 'fair_not_confirmed';
  end if;

  for item in select * from jsonb_array_elements(coalesce(p_items, '[]')) loop
    select * into pack from public.fair_packing_items where id = (item ->> 'itemId')::uuid and fair_id = p_fair;
    qty := (item ->> 'quantity')::numeric;
    if not found or qty is null or qty < 0 then
      raise exception 'quantity_invalid';
    end if;
    if p_idem is not null and exists (select 1 from public.fair_stock_events where idempotency_key = p_idem || ':' || pack.id) then
      continue;
    end if;
    if exists (select 1 from public.fair_stock_events where packing_item_id = pack.id and kind = 'carry') then
      raise exception 'fair_already_carried';
    end if;
    perform public.fair_set_reserved(pack.id, qty);
    perform public.fair_event(pack.id, 'carry', qty, null, null, null, case when p_idem is not null then p_idem || ':' || pack.id end);
  end loop;
  perform public.fair_log(p_fair, 'carried', null);
end $$;

-- More stock to the stand during the event: recorded before it can be sold.
create function public.fair_reinforce(p_fair uuid, p_pack uuid, p_qty numeric, p_idem text) returns void
language plpgsql security definer set search_path = public as $$
declare
  f public.fairs;
  pack public.fair_packing_items;
  cur numeric;
begin
  if not (public.has_action('stock.adjust') and public.has_action('fairs.view')) then
    raise exception 'forbidden';
  end if;
  f := public.fair_lock(p_fair, null);
  if f.status <> 'confirmed' then
    raise exception 'fair_not_confirmed';
  end if;
  if p_qty is null or p_qty <= 0 then
    raise exception 'quantity_invalid';
  end if;
  select * into pack from public.fair_packing_items where id = p_pack and fair_id = p_fair;
  if not found then
    raise exception 'fair_not_found';
  end if;
  if p_idem is not null and exists (select 1 from public.fair_stock_events where idempotency_key = p_idem) then
    return;
  end if;
  if not exists (select 1 from public.fair_stock_events where packing_item_id = p_pack and kind = 'carry') then
    raise exception 'fair_not_carried';
  end if;
  select coalesce(sum(quantity_remaining), 0) into cur from public.stock_reservations
   where origin_type = 'fair' and origin_item_id = p_pack and status = 'active';
  perform public.fair_set_reserved(p_pack, cur + p_qty);
  perform public.fair_event(p_pack, 'reinforce', p_qty, null, null, null, p_idem);
end $$;

-- Back to the shop (releases the reservation: no entry, the item never left the physical stock)
-- and losses/damage (an exit that consumes the reservation).
create function public.fair_return(p_fair uuid, p_items jsonb, p_note text, p_idem text) returns void
language plpgsql security definer set search_path = public as $$
declare
  f public.fairs;
  item jsonb;
  pack public.fair_packing_items;
  rsv public.stock_reservations;
  ret numeric;
  lost numeric;
  mid uuid;
begin
  if not (public.has_action('stock.adjust') and public.has_action('fairs.view')) then
    raise exception 'forbidden';
  end if;
  f := public.fair_lock(p_fair, null);
  if f.status not in ('confirmed', 'held') or f.balance_closed_at is not null then
    raise exception 'fair_status_invalid';
  end if;

  for item in select * from jsonb_array_elements(coalesce(p_items, '[]')) loop
    select * into pack from public.fair_packing_items where id = (item ->> 'itemId')::uuid and fair_id = p_fair;
    ret := coalesce((item ->> 'returned')::numeric, 0);
    lost := coalesce((item ->> 'lost')::numeric, 0);
    if not found or ret < 0 or lost < 0 or ret + lost = 0 then
      raise exception 'quantity_invalid';
    end if;
    -- A repeated request does nothing.
    if p_idem is not null and exists (select 1 from public.fair_stock_events where idempotency_key like p_idem || ':' || pack.id || ':%') then
      continue;
    end if;
    select * into rsv from public.stock_reservations
     where origin_type = 'fair' and origin_item_id = pack.id and status = 'active' for update;
    if rsv.id is null or ret + lost > rsv.quantity_remaining then
      raise exception 'return_exceeds';
    end if;

    if lost > 0 then
      mid := public.stock_apply(pack.stock_item_id, 'exit', -lost, 'Perda/dano na feira ' || f.name, 'fair_loss', p_fair,
        case when p_idem is not null then p_idem || ':' || pack.id || ':loss' end, rsv.id);
      perform public.fair_event(pack.id, 'loss', lost, mid, null, p_note, case when p_idem is not null then p_idem || ':' || pack.id || ':loss' end);
    end if;
    if ret > 0 then
      perform public.fair_set_reserved(pack.id, (select coalesce(sum(quantity_remaining), 0) from public.stock_reservations
                                                  where origin_type = 'fair' and origin_item_id = pack.id and status = 'active') - ret);
      perform public.fair_event(pack.id, 'return', ret, null, null, p_note, case when p_idem is not null then p_idem || ':' || pack.id || ':ret' end);
    end if;
  end loop;
  perform public.fair_log(p_fair, 'returned', left(p_note, 200));
end $$;

-- Sales and orders ------------------------------------------------------------------------------------------------

-- Items that can be sold at the stand: what is on it (not the free stock of the shop).
create function public.search_fair_variants(p_fair uuid, p_search text)
returns table (id uuid, sku text, product_name text, label text, price_cents int, available numeric)
language sql stable security definer set search_path = public as $$
  select v.id, v.sku, p.name, public.variant_label(v.id), v.price_cents, s.at_fair
    from public.fair_packing_status s
    join public.product_variants v on v.id = s.variant_id
    join public.products p on p.id = v.product_id
   where public.has_action('sales.create') and s.fair_id = p_fair and s.is_carried
     and v.status = 'active' and p.status <> 'archived' and v.supply = 'stock'
     and (nullif(btrim(p_search), '') is null
          or v.sku ilike '%' || btrim(p_search) || '%' or p.name ilike '%' || btrim(p_search) || '%')
   order by p.name, v.sku
   limit 40
$$;

create function public.set_order_fair(p_order uuid, p_fair uuid) returns void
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
  if o.status in ('completed', 'cancelled') then
    raise exception 'order_closed';
  end if;
  if p_fair is not null and not exists (select 1 from public.fairs where id = p_fair) then
    raise exception 'fair_not_found';
  end if;
  update public.orders set fair_id = p_fair, channel = case when p_fair is null then channel else 'fair' end where id = p_order;
end $$;

-- The sale generated by an order keeps the fair where the order was captured.
create or replace function public.orders_generate_sale() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  sid uuid;
  rid uuid;
  total bigint := 0;
  disc bigint := 0;
  line record;
  n int := 0;
  line_disc int;
begin
  if new.status <> 'completed' or old.status = 'completed' or exists (select 1 from public.sales where order_id = new.id) then
    return new;
  end if;

  select id into rid from public.receivables where order_id = new.id;
  insert into public.sales (order_id, customer_id, channel, fair_id, sale_date, receivable_id, idempotency_key)
  values (new.id, new.customer_id, new.channel, new.fair_id, current_date, rid, 'order:' || new.id)
  returning id into sid;

  for line in
    select i.*, p.category_id, p.collection_id
      from public.order_items i
      join public.product_variants v on v.id = i.variant_id
      join public.products p on p.id = v.product_id
     where i.order_id = new.id and i.quantity_delivered > 0
     order by i.line_no
  loop
    n := n + 1;
    line_disc := round(line.discount_cents::numeric * line.quantity_delivered / line.quantity);
    insert into public.sale_items
      (sale_id, line_no, variant_id, order_item_id, stock_item_id, sku, description, offer, category_id,
       collection_id, quantity, unit_price_cents, discount_cents)
    values (sid, n, line.variant_id, line.id, line.stock_item_id, line.sku,
            line.product_name || ' · ' || line.description, line.offer, line.category_id, line.collection_id,
            line.quantity_delivered, line.unit_price_cents, line_disc);
    total := total + line.quantity_delivered::bigint * line.unit_price_cents - line_disc;
    disc := disc + line_disc;
  end loop;

  update public.sales set subtotal_cents = total + disc, discount_cents = disc, total_cents = total where id = sid;

  if rid is null then
    rid := public.receivable_create(new.id, sid, new.customer_id, total, 0, new.due_date);
    update public.sales set receivable_id = rid where id = sid;
  else
    update public.receivables set sale_id = sid where id = rid;
    perform public.receivable_set_due(rid, total, 'Venda gerada pela encomenda', 'sale', sid);
  end if;

  perform public.sale_cost_snapshot(sid);
  return new;
end $$;

-- Direct sale, now optionally at a fair: it consumes the reservation of THAT edition. -----------------------------

drop function public.create_sale(text, text, uuid, jsonb, int, numeric, int, text, jsonb, date, text);

create function public.create_sale(
  p_channel text,
  p_channel_ref text,
  p_customer uuid,
  p_items jsonb,
  p_discount_cents int,
  p_discount_percent numeric,
  p_shipping_cents int,
  p_zero_reason text,
  p_payments jsonb,
  p_due date,
  p_idem text,
  p_fair uuid default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  sid uuid;
  rid uuid;
  existing uuid;
  item jsonb;
  v public.product_variants;
  prod public.products;
  si uuid;
  n int := 0;
  qty int;
  price int;
  subtotal bigint := 0;
  disc bigint := 0;
  assigned bigint := 0;
  residual bigint;
  total bigint;
  paid bigint := 0;
  line record;
  share bigint;
  number_text text;
  fair public.fairs;
  channel text := p_channel;
  channel_ref text := nullif(btrim(p_channel_ref), '');
  pack public.fair_packing_items;
  rsv public.stock_reservations;
  mid uuid;
begin
  if not public.has_action('sales.create') then
    raise exception 'forbidden';
  end if;
  if p_idem is not null then
    select id into existing from public.sales where idempotency_key = p_idem;
    if found then
      return existing;
    end if;
  end if;

  if p_fair is not null then
    select * into fair from public.fairs where id = p_fair for share;
    if not found then
      raise exception 'fair_not_found';
    end if;
    if fair.status <> 'confirmed' then
      raise exception 'fair_not_confirmed';
    end if;
    channel := 'fair';
    channel_ref := fair.name || coalesce(' — ' || fair.edition, '');
  end if;

  if not exists (select 1 from public.sales_channels where key = channel and active) then
    raise exception 'channel_invalid';
  end if;
  if channel = 'fair' and channel_ref is null then
    raise exception 'fair_required';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'items_required';
  end if;

  insert into public.sales (customer_id, channel, channel_ref, fair_id, idempotency_key, created_by)
  values (p_customer, channel, channel_ref, p_fair, p_idem, auth.uid())
  returning id, number into sid, number_text;

  for item in select * from jsonb_array_elements(p_items) loop
    select * into v from public.product_variants where id = (item ->> 'variantId')::uuid;
    if not found or v.status <> 'active' then
      raise exception 'variant_unavailable';
    end if;
    select * into prod from public.products where id = v.product_id;
    if prod.status = 'archived' then
      raise exception 'variant_unavailable';
    end if;
    if v.supply <> 'stock' then
      raise exception 'variant_made_to_order';
    end if;
    select id into si from public.stock_items where variant_id = v.id;
    if si is null then
      raise exception 'stock_item_missing';
    end if;

    qty := (item ->> 'quantity')::int;
    if qty is null or qty < 1 then
      raise exception 'quantity_invalid';
    end if;
    price := coalesce((item ->> 'unitPriceCents')::int, v.price_cents);
    if price <> v.price_cents and not public.has_action('prices.update') then
      raise exception 'price_requires_permission';
    end if;

    n := n + 1;
    insert into public.sale_items
      (sale_id, line_no, variant_id, stock_item_id, sku, description, offer, category_id, collection_id,
       quantity, unit_price_cents)
    values
      (sid, n, v.id, si, v.sku, prod.name || ' · ' || public.variant_label(v.id), prod.offer, prod.category_id,
       prod.collection_id, qty, price);
    subtotal := subtotal + qty::bigint * price;

    if p_fair is null then
      -- Takes from what is free: never from stock reserved for another order or fair.
      perform public.stock_apply(si, 'exit', -qty, 'Venda ' || number_text, 'sale', sid, 'sale:' || sid || ':' || n);
    else
      -- At the fair only what is on the stand can be sold: the reservation of this edition.
      select * into pack from public.fair_packing_items where fair_id = p_fair and stock_item_id = si;
      if not found or not exists (select 1 from public.fair_stock_events where packing_item_id = pack.id and kind = 'carry') then
        raise exception 'fair_not_carried';
      end if;
      select * into rsv from public.stock_reservations
       where origin_type = 'fair' and origin_item_id = pack.id and status = 'active' for update;
      if rsv.id is null or rsv.quantity_remaining < qty then
        raise exception 'fair_stock_missing';
      end if;
      mid := public.stock_apply(si, 'exit', -qty, 'Venda ' || number_text || ' (' || fair.name || ')', 'sale', sid,
        'sale:' || sid || ':' || n, rsv.id);
      perform public.fair_event(pack.id, 'sale', qty, mid, sid, null, 'fairsale:' || sid || ':' || n);
    end if;
  end loop;

  if coalesce(p_discount_cents, 0) > 0 or coalesce(p_discount_percent, 0) > 0 then
    if not public.has_action('sales.apply_discount') then
      raise exception 'discount_requires_permission';
    end if;
    if coalesce(p_discount_cents, 0) > 0 and coalesce(p_discount_percent, 0) > 0 then
      raise exception 'discount_invalid';
    end if;
    if coalesce(p_discount_percent, 0) > 100 or coalesce(p_discount_cents, 0) < 0 or coalesce(p_discount_percent, 0) < 0 then
      raise exception 'discount_invalid';
    end if;
    disc := case when coalesce(p_discount_percent, 0) > 0 then round(subtotal * p_discount_percent / 100) else p_discount_cents end;
    if disc > subtotal then
      raise exception 'discount_exceeds';
    end if;

    for line in select id, quantity * unit_price_cents as gross from public.sale_items where sale_id = sid order by line_no loop
      share := case when subtotal = 0 then 0 else floor(disc::numeric * line.gross / subtotal) end;
      update public.sale_items set discount_cents = share where id = line.id;
      assigned := assigned + share;
    end loop;
    residual := disc - assigned;
    for line in select id, quantity * unit_price_cents as gross, discount_cents as d from public.sale_items
                 where sale_id = sid order by line_no loop
      exit when residual <= 0;
      if line.d < line.gross then
        update public.sale_items set discount_cents = discount_cents + 1 where id = line.id;
        residual := residual - 1;
      end if;
    end loop;
  end if;

  total := subtotal - disc + coalesce(p_shipping_cents, 0);
  if total = 0 and nullif(btrim(p_zero_reason), '') is null then
    raise exception 'zero_reason_required';
  end if;

  update public.sales
     set subtotal_cents = subtotal, discount_cents = disc, shipping_cents = coalesce(p_shipping_cents, 0),
         total_cents = total, zero_reason = case when total = 0 then left(btrim(p_zero_reason), 300) end
   where id = sid;

  rid := public.receivable_create(null, sid, p_customer, total, 0, p_due);
  update public.sales set receivable_id = rid where id = sid;

  if p_payments is not null and jsonb_typeof(p_payments) = 'array' and jsonb_array_length(p_payments) > 0 then
    if not public.has_action('payments.register') then
      raise exception 'forbidden';
    end if;
    perform public.payments_record(rid, p_payments, 'sale:' || sid);
  end if;

  select coalesce(sum(effect_cents), 0) into paid from public.payments where receivable_id = rid;
  if total - paid > 0 then
    if p_customer is null then
      raise exception 'customer_required';
    end if;
    if p_due is null then
      raise exception 'due_required';
    end if;
  end if;

  perform public.sale_cost_snapshot(sid);
  return sid;
end $$;

-- A reusable article returned during the fair goes back on the stand (reserved again) in one operation.
create or replace function public.register_sale_return(
  p_sale uuid, p_items jsonb, p_reason text, p_restock boolean, p_idem text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  s public.sales;
  rid uuid;
  existing uuid;
  item jsonb;
  line public.sale_items;
  qty int;
  returned int;
  credited bigint;
  net bigint;
  credit bigint;
  total_credit bigint := 0;
  mid uuid;
  pack public.fair_packing_items;
  fair_status text;
  cur numeric;
begin
  if not public.has_action('sales.void') then
    raise exception 'forbidden';
  end if;
  if nullif(btrim(p_reason), '') is null then
    raise exception 'reason_required';
  end if;
  if p_restock and not public.has_action('stock.adjust') then
    raise exception 'forbidden';
  end if;
  if p_idem is not null then
    select id into existing from public.sale_returns where idempotency_key = p_idem;
    if found then
      return existing;
    end if;
  end if;

  select * into s from public.sales where id = p_sale for update;
  if not found then
    raise exception 'sale_not_found';
  end if;
  if s.status <> 'confirmed' then
    raise exception 'sale_not_active';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'return_invalid';
  end if;
  if s.fair_id is not null then
    select status into fair_status from public.fairs where id = s.fair_id;
  end if;

  insert into public.sale_returns (sale_id, reason, restocked, credit_cents, idempotency_key, created_by)
  values (p_sale, left(btrim(p_reason), 300), coalesce(p_restock, false), 0, p_idem, auth.uid())
  returning id into rid;

  for item in select * from jsonb_array_elements(p_items) loop
    select * into line from public.sale_items where id = (item ->> 'itemId')::uuid and sale_id = p_sale;
    qty := (item ->> 'quantity')::int;
    if not found or qty is null or qty < 1 then
      raise exception 'return_invalid';
    end if;
    select coalesce(sum(ri.quantity), 0), coalesce(sum(ri.credit_cents), 0) into returned, credited
      from public.sale_return_items ri where ri.sale_item_id = line.id;
    if qty > line.quantity - returned then
      raise exception 'return_exceeds';
    end if;

    net := line.quantity::bigint * line.unit_price_cents - line.discount_cents;
    credit := case when returned + qty = line.quantity then net - credited
                   else round(net::numeric * qty / line.quantity) end;
    insert into public.sale_return_items (return_id, sale_item_id, quantity, credit_cents)
    values (rid, line.id, qty, credit);
    total_credit := total_credit + credit;

    if p_restock and line.stock_item_id is not null then
      mid := public.stock_apply(line.stock_item_id, 'entry', qty, 'Devolução ' || s.number,
        'sale_return', rid, 'return:' || rid || ':' || line.id);

      -- During the fair the article goes back on the stand: one entry, one new reservation.
      if s.fair_id is not null and fair_status = 'confirmed' then
        select * into pack from public.fair_packing_items where fair_id = s.fair_id and stock_item_id = line.stock_item_id;
        if found and exists (select 1 from public.fair_stock_events where packing_item_id = pack.id and kind = 'carry') then
          select coalesce(sum(quantity_remaining), 0) into cur from public.stock_reservations
           where origin_type = 'fair' and origin_item_id = pack.id and status = 'active';
          perform public.fair_set_reserved(pack.id, cur + qty);
          perform public.fair_event(pack.id, 'customer_return', qty, mid, p_sale, null, 'fairreturn:' || rid || ':' || line.id);
        end if;
      end if;
    end if;
  end loop;

  update public.sale_returns set credit_cents = total_credit where id = rid;
  if s.receivable_id is not null then
    perform public.receivable_set_due(s.receivable_id, public.receivable_due(s.receivable_id) - total_credit,
      'Devolução em ' || s.number, 'sale_return', rid);
  end if;
  return rid;
end $$;

-- Expenses: a parcel can point at the fair itself --------------------------------------------------------------------

create or replace function public.expense_set_allocations(p_expense uuid, p_amount bigint, p_nature text, p_allocations jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  a jsonb;
  total bigint := 0;
  amt bigint;
  nat text;
  comp text;
  label text;
  oid uuid;
  sid uuid;
  fid uuid;
begin
  delete from public.expense_allocations where expense_id = p_expense;

  if p_allocations is null or jsonb_typeof(p_allocations) <> 'array' or jsonb_array_length(p_allocations) = 0 then
    insert into public.expense_allocations (expense_id, amount_cents, nature) values (p_expense, p_amount, p_nature);
    return;
  end if;

  for a in select * from jsonb_array_elements(p_allocations) loop
    amt := (a ->> 'amountCents')::bigint;
    nat := coalesce(a ->> 'nature', p_nature);
    comp := nullif(a ->> 'component', '');
    label := nullif(btrim(coalesce(a ->> 'targetLabel', '')), '');
    oid := nullif(a ->> 'orderId', '')::uuid;
    sid := nullif(a ->> 'saleId', '')::uuid;
    fid := nullif(a ->> 'fairId', '')::uuid;
    if amt is null or amt <= 0
       or nat not in ('stock_purchase', 'direct_production', 'general', 'fair', 'sale_delivery')
       or (comp is not null and comp not in ('material', 'external', 'packaging', 'labor', 'other')) then
      raise exception 'allocation_invalid';
    end if;
    if (nat = 'direct_production' and oid is null and label is null)
       or (nat = 'fair' and label is null and fid is null)
       or (nat = 'sale_delivery' and oid is null and sid is null) then
      raise exception 'allocation_target_required';
    end if;
    total := total + amt;
    insert into public.expense_allocations
      (expense_id, amount_cents, nature, component, order_id, order_item_id, sale_id, fair_id, target_label)
    values (p_expense, amt, nat, comp, oid, nullif(a ->> 'orderItemId', '')::uuid, sid, fid, left(label, 120));
  end loop;

  if total <> p_amount then
    raise exception 'allocations_mismatch';
  end if;
end $$;

-- Reports: fairs are now real editions (the free-text label still works for older data) ------------------------------

create or replace function public.report_fairs(p_from date, p_to date, p_limit int, p_offset int)
returns table (
  label text, sales int, net_cents bigint, cost_cents bigint, expenses_cents bigint, result_cents bigint,
  cost_missing boolean, total_rows bigint
)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare
  profit boolean := public.has_action('reports.view_profit') and public.has_action('costs.view');
  see_expenses boolean := public.has_action('expenses.view');
  lim int := least(greatest(coalesce(p_limit, 20), 1), 200);
  off int := greatest(coalesce(p_offset, 0), 0);
begin
  perform public.report_check_range(p_from, p_to);
  return query
  with s as (
    select coalesce(sa.fair_id::text, lower(btrim(per.channel_ref))) as k,
           coalesce(max(f.name || coalesce(' — ' || f.edition, '')), min(per.channel_ref)) as label,
           count(*)::int as c, sum(per.revenue_cents)::bigint as n, sum(per.cost_cents)::bigint as k_cost,
           bool_or(per.missing_lines > 0) as missing
      from public.report_sales_base(p_from, p_to, 'fair', null, null, null, null, true) per
      join public.sales sa on sa.id = per.sale_id
      left join public.fairs f on f.id = sa.fair_id
     where sa.fair_id is not null or per.channel_ref is not null
     group by 1
  ),
  e as (
    select coalesce(al.fair_id::text, lower(btrim(al.target_label))) as k,
           coalesce(max(f.name || coalesce(' — ' || f.edition, '')), min(al.target_label)) as label,
           sum(al.amount_cents)::bigint as amt
      from public.expense_allocations al
      join public.expenses ex on ex.id = al.expense_id
      left join public.fairs f on f.id = al.fair_id
     where ex.status = 'confirmed' and al.nature = 'fair' and (al.fair_id is not null or al.target_label is not null)
       and ex.occurred_on between p_from and p_to
     group by 1
  ),
  j as (
    select coalesce(s.label, e.label) as label, coalesce(s.c, 0) as c, coalesce(s.n, 0) as n, s.k_cost,
           e.amt, coalesce(s.missing, false) as missing
      from s full join e on e.k = s.k
  )
  select j.label, j.c, j.n,
         case when profit then j.k_cost end,
         case when see_expenses then coalesce(j.amt, 0) end,
         case when profit and see_expenses and not j.missing then j.n - coalesce(j.k_cost, 0) - coalesce(j.amt, 0) end,
         case when profit then j.missing end,
         count(*) over ()
    from j
   order by j.n desc, j.label
   limit lim offset off;
end $$;

-- Balance of one edition: the WHOLE edition, whatever the dates of the stand -----------------------------------------

create function public.fair_balance(p_fair uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare
  f public.fairs;
  profit boolean := public.has_action('reports.view_profit') and public.has_action('costs.view');
  commercial boolean := public.has_action('sales.view') or public.has_action('reports.view');
  a record;
  during record;
  later record;
  oc int := null;
  oa bigint := null;
  exp bigint := null;
  exp_delivery bigint := null;
  state text;
  paid jsonb := null;
  top jsonb;
begin
  if not public.has_action('fairs.view') then
    raise exception 'forbidden';
  end if;
  select * into f from public.fairs where id = p_fair;
  if not found then
    raise exception 'fair_not_found';
  end if;
  if not commercial then
    return jsonb_build_object('commercial', false, 'status', f.status);
  end if;

  -- One row per sale (lines aggregated first), then split by origin and moment.
  select count(*)::int as sales, coalesce(sum(t.rev), 0)::bigint as net, coalesce(sum(t.units), 0)::bigint as units,
         sum(t.cost)::bigint as cost, coalesce(sum(t.missing), 0)::int as missing,
         coalesce(sum(t.estimated + t.partial), 0)::int as unfinished
    into a
    from (
      select s.id,
             (s.total_cents - coalesce((select sum(r.credit_cents) from public.sale_returns r where r.sale_id = s.id), 0))::bigint as rev,
             (select coalesce(sum(i.quantity), 0) - coalesce((select sum(ri.quantity) from public.sale_return_items ri
                                                              join public.sale_returns r2 on r2.id = ri.return_id
                                                             where r2.sale_id = s.id), 0)
                from public.sale_items i where i.sale_id = s.id) as units,
             (select sum(sc.cost_cents) from public.sale_items i join public.sale_item_costs sc on sc.sale_item_id = i.id where i.sale_id = s.id) as cost,
             (select count(*) from public.sale_items i left join public.sale_item_costs sc on sc.sale_item_id = i.id
               where i.sale_id = s.id and sc.cost_cents is null) as missing,
             (select count(*) from public.sale_items i join public.sale_item_costs sc on sc.sale_item_id = i.id
               where i.sale_id = s.id and sc.cost_cents is not null and sc.quality = 'estimated') as estimated,
             (select count(*) from public.sale_items i join public.sale_item_costs sc on sc.sale_item_id = i.id
               where i.sale_id = s.id and sc.cost_cents is not null and sc.quality = 'partial') as partial
        from public.sales s where s.fair_id = p_fair and s.status = 'confirmed'
    ) t;

  select count(*)::int as c,
         coalesce(sum(s.total_cents - coalesce((select sum(r.credit_cents) from public.sale_returns r where r.sale_id = s.id), 0)), 0)::bigint as net
    into during
    from public.sales s
   where s.fair_id = p_fair and s.status = 'confirmed' and s.order_id is null
     and (f.starts_on is null or f.ends_on is null or s.sale_date between f.starts_on and f.ends_on);

  select count(*)::int as c,
         coalesce(sum(s.total_cents - coalesce((select sum(r.credit_cents) from public.sale_returns r where r.sale_id = s.id), 0)), 0)::bigint as net
    into later from public.sales s where s.fair_id = p_fair and s.status = 'confirmed' and s.order_id is not null;

  if public.has_action('orders.view') then
    select count(*)::int, coalesce(sum(t.current_cents), 0)::bigint
      into oc, oa
      from public.orders o join public.order_totals t on t.order_id = o.id
     where o.fair_id = p_fair and o.status in ('confirmed', 'in_progress', 'ready', 'delivering');
  end if;

  if public.has_action('expenses.view') then
    select coalesce(sum(al.amount_cents) filter (where al.nature = 'fair'), 0)::bigint,
           coalesce(sum(al.amount_cents) filter (where al.nature = 'sale_delivery'), 0)::bigint
      into exp, exp_delivery
      from public.expense_allocations al join public.expenses e on e.id = al.expense_id
     where e.status = 'confirmed' and al.fair_id = p_fair;
  end if;

  if public.has_action('payments.view') then
    select jsonb_build_object('toCollectCents', coalesce(sum(b.to_collect_cents), 0), 'receivedCents', coalesce(sum(b.received_cents), 0))
      into paid
      from public.receivable_balances b join public.sales s on s.id = b.sale_id where s.fair_id = p_fair;
  end if;

  select coalesce(jsonb_agg(x order by x.units desc), '[]'::jsonb) into top from (
    select max(i.description) as label, sum(i.quantity)::int as units
      from public.sale_items i join public.sales s on s.id = i.sale_id
     where s.fair_id = p_fair and s.status = 'confirmed' group by i.variant_id order by sum(i.quantity) desc limit 5
  ) x;

  state := case when a.missing > 0 then 'pending' when a.unfinished > 0 then 'estimated' else 'definitive' end;

  return jsonb_build_object(
    'commercial', true, 'status', f.status, 'balanceClosedAt', f.balance_closed_at, 'generatedAt', now(),
    'sales', jsonb_build_object(
      'count', a.sales, 'netCents', a.net, 'units', a.units,
      'averageCents', case when a.sales > 0 then round(a.net::numeric / a.sales) end,
      'duringEventCount', during.c, 'duringEventCents', during.net,
      'fromOrdersCount', later.c, 'fromOrdersCents', later.net),
    'openOrders', case when oc is null then null else jsonb_build_object('count', oc, 'agreedCents', oa) end,
    'topItems', top,
    'payments', paid,
    'profit', case when profit then jsonb_build_object(
        'costCents', coalesce(a.cost, 0), 'costState', state,
        'marginCents', a.net - coalesce(a.cost, 0),
        'fairExpensesCents', exp, 'deliveryExpensesCents', exp_delivery,
        -- Provisional while orders are open or a cost is still missing.
        'resultCents', case when state = 'pending' or exp is null then null
                            else a.net - coalesce(a.cost, 0) - coalesce(exp, 0) - coalesce(exp_delivery, 0) end,
        'provisional', state <> 'definitive' or coalesce(oc, 0) > 0)
      else null end,
    'expensesCents', exp
  );
end $$;

-- Notifications ---------------------------------------------------------------------------------------------------------

update public.notification_kinds set available = true where kind in ('fair.upcoming', 'fair.packing_pending');

create function public.notify_scan_fairs() returns void
language plpgsql security definer set search_path = public as $$
declare
  f record;
  lead int;
  leads int[];
  pack_lead int;
begin
  select default_lead_days into leads from public.notification_kinds where kind = 'fair.upcoming';
  select coalesce(default_lead_days[1], 2) into pack_lead from public.notification_kinds where kind = 'fair.packing_pending';

  for f in select * from public.fairs where status in ('applied', 'confirmed') and starts_on is not null and starts_on >= current_date and not archived loop
    foreach lead in array coalesce(leads, '{}') loop
      if f.starts_on - current_date = lead then
        -- The date is part of the key: moving the fair starts a new cycle.
        perform public.notify_users('fair.upcoming', 'Feira a aproximar-se',
          f.name || coalesce(' — ' || f.edition, '') || ' começa a ' || to_char(f.starts_on, 'DD/MM/YYYY') || '.',
          '/admin/fairs/' || f.id, 'fair', f.id, 'fair.upcoming:' || f.id || ':' || f.starts_on || ':' || lead);
      end if;
    end loop;

    if f.status = 'confirmed' and f.starts_on - current_date <= pack_lead
       and (not exists (select 1 from public.fair_packing_items where fair_id = f.id)
            or exists (select 1 from public.fair_packing_items pi
                        where pi.fair_id = f.id
                          and not exists (select 1 from public.fair_stock_events e where e.packing_item_id = pi.id and e.kind = 'carry'))) then
      perform public.notify_users('fair.packing_pending', 'Lista da feira por fechar',
        f.name || ' começa a ' || to_char(f.starts_on, 'DD/MM/YYYY') || ' e a lista de artigos não está levada.',
        '/admin/fairs/' || f.id, 'fair', f.id, 'fair.packing_pending:' || f.id || ':' || f.starts_on);
    end if;
  end loop;
end $$;

-- RLS -------------------------------------------------------------------------------------------------------------------------

alter table public.fair_series enable row level security;
alter table public.fairs enable row level security;
alter table public.fair_events enable row level security;
alter table public.fair_tasks enable row level security;
alter table public.fair_budget_items enable row level security;
alter table public.fair_packing_items enable row level security;
alter table public.fair_stock_events enable row level security;

create policy "read fair series" on public.fair_series for select using (public.has_action('fairs.view'));
create policy "read fairs" on public.fairs for select using (public.has_action('fairs.view'));
create policy "read fair events" on public.fair_events for select using (public.has_action('fairs.view'));
create policy "read fair tasks" on public.fair_tasks for select using (public.has_action('fairs.view'));
create policy "read fair budget" on public.fair_budget_items for select using (public.has_action('costs.view'));
create policy "read fair packing" on public.fair_packing_items for select using (public.has_action('fairs.view'));
create policy "read fair stock events" on public.fair_stock_events for select using (public.has_action('fairs.view'));
-- No write policies: every change goes through the functions above.

revoke all on function public.fair_stock_events_immutable() from public, anon, authenticated;
revoke all on function public.fair_log(uuid, text, text) from public, anon, authenticated;
revoke all on function public.fair_lock(uuid, int) from public, anon, authenticated;
revoke all on function public.fair_set_reserved(uuid, numeric) from public, anon, authenticated;
revoke all on function public.fair_event(uuid, text, numeric, uuid, uuid, text, text) from public, anon, authenticated;
revoke all on function public.notify_scan_fairs() from public, anon, authenticated;
revoke all on function public.orders_generate_sale() from public, anon, authenticated;
revoke all on function public.expense_set_allocations(uuid, bigint, text, jsonb) from public, anon, authenticated;
revoke all on function public.save_fair(uuid, int, text, text, text, text, text, text, text, text, text, date, date, date, date, date, uuid, text, text, text, text, text, text) from public, anon;
revoke all on function public.set_fair_status(uuid, text, text, int) from public, anon;
revoke all on function public.close_fair_balance(uuid) from public, anon;
revoke all on function public.archive_fair(uuid) from public, anon;
revoke all on function public.unarchive_fair(uuid) from public, anon;
revoke all on function public.delete_fair(uuid) from public, anon;
revoke all on function public.duplicate_fair(uuid, text, date, date) from public, anon;
revoke all on function public.add_fair_task(uuid, text, uuid, date) from public, anon;
revoke all on function public.set_fair_task_done(uuid, boolean) from public, anon;
revoke all on function public.delete_fair_task(uuid) from public, anon;
revoke all on function public.save_fair_budget_item(uuid, uuid, text, text, bigint) from public, anon;
revoke all on function public.delete_fair_budget_item(uuid) from public, anon;
revoke all on function public.save_fair_packing_item(uuid, uuid, numeric) from public, anon;
revoke all on function public.remove_fair_packing_item(uuid) from public, anon;
revoke all on function public.fair_reserve(uuid, text) from public, anon;
revoke all on function public.fair_carry(uuid, jsonb, text) from public, anon;
revoke all on function public.fair_reinforce(uuid, uuid, numeric, text) from public, anon;
revoke all on function public.fair_return(uuid, jsonb, text, text) from public, anon;
revoke all on function public.search_fair_variants(uuid, text) from public, anon;
revoke all on function public.set_order_fair(uuid, uuid) from public, anon;
revoke all on function public.fair_balance(uuid) from public, anon;
revoke all on function public.create_sale(text, text, uuid, jsonb, int, numeric, int, text, jsonb, date, text, uuid) from public, anon;
revoke all on function public.register_sale_return(uuid, jsonb, text, boolean, text) from public, anon;
revoke all on function public.report_fairs(date, date, int, int) from public, anon;
