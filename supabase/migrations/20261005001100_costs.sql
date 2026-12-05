-- Costs: expenses (with allocations and supplier payments), production cost per order line
-- (estimated vs. accrued), material consumption, and the cost kept on each sale.
-- See docs/modulos/custos.md.
--
-- Error codes raised by the functions (mapped to Portuguese in the app):
--   forbidden, expense_not_found, expense_locked, expense_invalid, allocations_mismatch, allocation_invalid,
--   allocation_target_required, expense_not_confirmed, expense_has_payments, payment_invalid,
--   payment_exceeds_balance, refund_exceeds, reason_required, order_item_not_found, order_not_active,
--   material_invalid, cost_invalid, cost_closed, entry_not_found, quantity_invalid, plus the stock codes.
--
-- Rules kept by the database:
--   * Unknown is never zero: no cost row means "to be determined", shown as such.
--   * Per order line the cost is the accrued one once the line is closed; before that the estimate is
--     shown next to what is accrued so far, never the sum of both.
--   * A material consumption creates exactly one cost entry, tied to its stock movement (unique).
--   * Expenses are never deleted once confirmed: they are voided with a reason; supplier payments
--     are immutable and never create a new expense.
--   * Costs and margins are only readable with costs.view; whoever records quantities (stock.adjust)
--     does not need to see them.

insert into public.actions (key, module, description, admin_only, requires) values
  ('costs.manage', 'costs',    'Apurar e rever custos de produção e custos de referência', false, '{costs.view}'),
  ('expenses.pay', 'expenses', 'Registar pagamentos e devoluções de fornecedores',         false, '{expenses.view}');

-- Reference cost of materials and packaging ----------------------------------------------------------

create table public.stock_item_costs (
  item_id    uuid primary key references public.stock_items (id) on delete cascade,
  cost_cents int not null check (cost_cents >= 0),
  updated_at timestamptz not null default now(),
  updated_by uuid
);

-- Expenses ----------------------------------------------------------------------------------------------

create table public.expense_categories (
  id     uuid primary key default gen_random_uuid(),
  name   text not null check (name = btrim(name) and char_length(name) between 2 and 60),
  active boolean not null default true
);
create unique index expense_categories_name_uniq on public.expense_categories (lower(name));

insert into public.expense_categories (name) values
  ('Impressão'), ('Materiais'), ('Embalagem'), ('Transporte'), ('Taxas e comissões'), ('Ferramentas e subscrições'), ('Outros');

create table public.expenses (
  id           uuid primary key default gen_random_uuid(),
  description  text not null check (char_length(btrim(description)) between 2 and 200),
  nature       text not null check (nature in ('stock_purchase', 'direct_production', 'general', 'fair', 'sale_delivery')),
  category_id  uuid references public.expense_categories (id) on delete restrict,
  amount_cents bigint not null check (amount_cents > 0),
  occurred_on  date not null,
  due_on       date,
  supplier     text check (supplier is null or char_length(supplier) <= 120),
  reference    text check (reference is null or char_length(reference) <= 120),
  status       text not null default 'draft' check (status in ('draft', 'confirmed', 'voided')),
  void_reason  text check (void_reason is null or char_length(void_reason) <= 300),
  confirmed_at timestamptz,
  voided_at    timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  created_by   uuid,
  updated_by   uuid
);
create index expenses_date_idx on public.expenses (occurred_on desc);
create index expenses_supplier_ref_idx on public.expenses (lower(supplier), lower(reference));

create table public.expense_allocations (
  id            uuid primary key default gen_random_uuid(),
  expense_id    uuid not null references public.expenses (id) on delete cascade,
  amount_cents  bigint not null check (amount_cents > 0),
  nature        text not null check (nature in ('stock_purchase', 'direct_production', 'general', 'fair', 'sale_delivery')),
  component     text check (component is null or component in ('material', 'external', 'packaging', 'labor', 'other')),
  order_id      uuid references public.orders (id) on delete restrict,
  order_item_id uuid references public.order_items (id) on delete restrict,
  sale_id       uuid references public.sales (id) on delete restrict,
  -- Fair or batch the amount belongs to (the fairs module is not implemented yet: free text).
  target_label  text check (target_label is null or char_length(target_label) <= 120)
);
create index expense_allocations_expense_idx on public.expense_allocations (expense_id);
create index expense_allocations_order_idx on public.expense_allocations (order_id);

create table public.expense_payments (
  id              uuid primary key default gen_random_uuid(),
  expense_id      uuid not null references public.expenses (id) on delete restrict,
  kind            text not null check (kind in ('payment', 'refund')),
  amount_cents    bigint not null check (amount_cents > 0),
  method          text not null check (method in ('cash', 'mbway', 'transfer', 'card', 'other')),
  paid_on         date not null,
  reason          text check (reason is null or char_length(reason) <= 300),
  idempotency_key text unique,
  created_at      timestamptz not null default now(),
  created_by      uuid
);

create function public.expense_payments_immutable() returns trigger
language plpgsql as $$
begin
  raise exception 'payments_immutable';
end $$;
create trigger expense_payments_immutable_trg
  before update or delete on public.expense_payments
  for each row execute function public.expense_payments_immutable();

create view public.expense_overview as
  select e.*, c.name as category_name,
         p.paid_cents,
         case when p.paid_cents = 0 then 'unpaid' when p.paid_cents < e.amount_cents then 'partial' else 'paid' end as settlement
    from public.expenses e
    left join public.expense_categories c on c.id = e.category_id
    cross join lateral (
      select coalesce(sum(case when x.kind = 'payment' then x.amount_cents else -x.amount_cents end), 0)::bigint as paid_cents
        from public.expense_payments x where x.expense_id = e.id) p
   where public.has_action('expenses.view');

-- Production cost per order line ---------------------------------------------------------------------------

-- Estimate copied when the order is confirmed (unknown stays unknown).
create table public.order_item_cost_estimates (
  order_item_id uuid primary key references public.order_items (id) on delete cascade,
  unit_cost_cents int check (unit_cost_cents is null or unit_cost_cents >= 0),
  created_at    timestamptz not null default now()
);

-- Accrued components. A null amount means "cost still to be determined".
create table public.production_cost_entries (
  id            uuid primary key default gen_random_uuid(),
  order_item_id uuid not null references public.order_items (id) on delete restrict,
  component     text not null check (component in ('material', 'external', 'packaging', 'labor', 'other')),
  amount_cents  bigint check (amount_cents is null or amount_cents >= 0),
  quantity      numeric(12, 3),
  movement_id   uuid unique references public.stock_movements (id) on delete restrict,
  note          text check (note is null or char_length(note) <= 200),
  created_at    timestamptz not null default now(),
  created_by    uuid
);
create index production_cost_entries_item_idx on public.production_cost_entries (order_item_id);

-- The line has all its cost accrued: from then on the accrued value replaces the estimate.
create table public.cost_closures (
  order_item_id uuid primary key references public.order_items (id) on delete cascade,
  closed_at     timestamptz not null default now(),
  closed_by     uuid
);

create table public.cost_revisions (
  id           bigint generated always as identity primary key,
  sale_item_id uuid not null references public.sale_items (id) on delete cascade,
  old_cost     bigint,
  old_quality  text,
  new_cost     bigint,
  new_quality  text not null,
  reason       text not null,
  created_by   uuid,
  created_at   timestamptz not null default now()
);

-- Unfiltered calculation (callers filter by permission).
create view public.order_item_costs_calc as
  with dir as (
    select a.order_item_id, sum(a.amount_cents)::bigint as amt
      from public.expense_allocations a
      join public.expenses e on e.id = a.expense_id and e.status = 'confirmed'
     where a.nature = 'direct_production' and a.order_item_id is not null
     group by a.order_item_id
  ),
  order_level as (
    select a.order_id, sum(a.amount_cents)::bigint as total
      from public.expense_allocations a
      join public.expenses e on e.id = a.expense_id and e.status = 'confirmed'
     where a.nature = 'direct_production' and a.order_id is not null and a.order_item_id is null
     group by a.order_id
  ),
  spread as (
    -- An amount given to the whole order is split over its lines by quantity, to the cent.
    select i.id as order_item_id,
           (round(t.total * (sum(i.quantity) over w)::numeric / (sum(i.quantity) over (partition by i.order_id)))
            - round(t.total * ((sum(i.quantity) over w) - i.quantity)::numeric / (sum(i.quantity) over (partition by i.order_id))))::bigint as amt
      from public.order_items i
      join order_level t on t.order_id = i.order_id
    window w as (partition by i.order_id order by i.line_no)
  ),
  entries as (
    select order_item_id, coalesce(sum(amount_cents), 0)::bigint as amt, count(*)::int as n,
           count(*) filter (where amount_cents is null)::int as pending
      from public.production_cost_entries group by order_item_id
  )
  select i.id as order_item_id, i.order_id, i.quantity,
         case when est.unit_cost_cents is null then null else est.unit_cost_cents::bigint * i.quantity end as estimated_cents,
         (coalesce(en.amt, 0) + coalesce(d.amt, 0) + coalesce(sp.amt, 0))::bigint as actual_cents,
         coalesce(en.pending, 0) as pending_entries,
         (cl.order_item_id is not null) as closed,
         case when cl.order_item_id is not null then 'actual'
              when coalesce(en.n, 0) > 0 or coalesce(d.amt, 0) + coalesce(sp.amt, 0) > 0 then 'partial'
              when est.unit_cost_cents is not null then 'estimated'
              else 'missing' end as quality
    from public.order_items i
    left join public.order_item_cost_estimates est on est.order_item_id = i.id
    left join entries en on en.order_item_id = i.id
    left join dir d on d.order_item_id = i.id
    left join spread sp on sp.order_item_id = i.id
    left join public.cost_closures cl on cl.order_item_id = i.id;

revoke all on public.order_item_costs_calc from anon, authenticated;

create view public.order_item_costs as
  select c.*,
         case when c.closed then c.actual_cents
              when c.estimated_cents is not null then greatest(c.estimated_cents, c.actual_cents)
              when c.quality = 'partial' then c.actual_cents end as effective_cents
    from public.order_item_costs_calc c
   where public.has_action('costs.view');

-- One row per order: estimated vs. accrued, and how reliable the figure is.
create view public.order_cost_summary as
  select o.id as order_id, o.number, o.status, cu.name as customer_name,
         sum(c.estimated_cents)::bigint as estimated_cents,
         bool_or(c.estimated_cents is null) as estimate_incomplete,
         sum(c.actual_cents)::bigint as actual_cents,
         sum(case when c.closed then c.actual_cents
                  when c.estimated_cents is not null then greatest(c.estimated_cents, c.actual_cents)
                  when c.quality = 'partial' then c.actual_cents end)::bigint as effective_cents,
         count(*)::int as lines,
         count(*) filter (where c.closed)::int as closed_lines,
         case when bool_and(c.closed) then 'actual'
              when bool_or(c.quality = 'missing') then 'missing'
              when bool_or(c.quality = 'partial' or c.closed) then 'partial'
              else 'estimated' end as quality
    from public.orders o
    join public.order_item_costs_calc c on c.order_id = o.id
    left join public.customers cu on cu.id = o.customer_id
   where o.status <> 'draft' and public.has_action('costs.view')
   group by o.id, o.number, o.status, cu.name;

-- Cost kept on each sale -----------------------------------------------------------------------------------

-- Replaces the estimate-only version of the sales migration: lines that came from an order take the
-- cost accrued on it (scaled to the delivered quantity); direct sales use the variation estimate.
create or replace function public.sale_cost_snapshot(p_sale uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into public.sale_item_costs (sale_item_id, cost_cents, quality)
  select i.id,
         case when i.order_item_id is not null then
                round(case when c.closed then c.actual_cents
                           when c.estimated_cents is not null then greatest(c.estimated_cents, c.actual_cents)
                           when c.quality = 'partial' then c.actual_cents end::numeric * i.quantity / c.quantity)::bigint
              else vc.cost_cents::bigint * i.quantity end,
         case when i.order_item_id is not null then
                case when c.quality = 'estimated' and c.estimated_cents is null then 'missing' else c.quality end
              when vc.cost_cents is null then 'missing' else 'estimated' end
    from public.sale_items i
    left join public.order_item_costs_calc c on c.order_item_id = i.order_item_id
    left join public.product_variant_costs vc on vc.variant_id = i.variant_id
   where i.sale_id = p_sale
  on conflict (sale_item_id) do nothing;
end $$;

-- Margin per sale (provisional while any line has an unknown or non-final cost).
create view public.sale_margin as
  select s.id as sale_id, s.number, s.sale_date, s.channel, t.net_cents,
         sum(sc.cost_cents)::bigint as cost_cents,
         (t.net_cents - coalesce(sum(sc.cost_cents), 0))::bigint as margin_cents,
         (bool_or(sc.cost_cents is null) or bool_or(sc.quality <> 'actual')) as provisional
    from public.sales s
    join public.sale_totals t on t.sale_id = s.id
    join public.sale_items i on i.sale_id = s.id
    left join public.sale_item_costs sc on sc.sale_item_id = i.id
   where s.status = 'confirmed' and public.has_action('costs.view')
   group by s.id, s.number, s.sale_date, s.channel, t.net_cents;

-- Estimates when an order is confirmed ----------------------------------------------------------------------

create function public.orders_cost_estimates() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.status = 'draft' and new.status not in ('draft', 'cancelled') then
    insert into public.order_item_cost_estimates (order_item_id, unit_cost_cents)
    select i.id, vc.cost_cents
      from public.order_items i
      left join public.product_variant_costs vc on vc.variant_id = i.variant_id
     where i.order_id = new.id
    on conflict (order_item_id) do nothing;
  end if;
  return new;
end $$;

create trigger orders_c_cost_estimates_trg
  after update of status on public.orders
  for each row execute function public.orders_cost_estimates();

insert into public.order_item_cost_estimates (order_item_id, unit_cost_cents)
select i.id, vc.cost_cents
  from public.order_items i
  join public.orders o on o.id = i.order_id and o.status <> 'draft'
  left join public.product_variant_costs vc on vc.variant_id = i.variant_id
on conflict (order_item_id) do nothing;

-- Cost commands -----------------------------------------------------------------------------------------------

create function public.set_stock_item_cost(p_item uuid, p_cost int) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.has_action('costs.manage') then
    raise exception 'forbidden';
  end if;
  if p_cost is null then
    delete from public.stock_item_costs where item_id = p_item;
    return;
  end if;
  if p_cost < 0 then
    raise exception 'cost_invalid';
  end if;
  insert into public.stock_item_costs (item_id, cost_cents, updated_by) values (p_item, p_cost, auth.uid())
  on conflict (item_id) do update set cost_cents = excluded.cost_cents, updated_at = now(), updated_by = auth.uid();
end $$;

-- Takes a material or packaging from stock for an order line and records its cost once, tied to the
-- movement. Needs only stock.adjust: the person who consumes does not have to see the cost.
create function public.consume_material_for_order(p_order_item uuid, p_stock_item uuid, p_quantity numeric, p_idem text)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  line public.order_items;
  o public.orders;
  it public.stock_items;
  mid uuid;
  unit_cost int;
  idem text := coalesce(p_idem, gen_random_uuid()::text);
begin
  if not public.has_action('stock.adjust') then
    raise exception 'forbidden';
  end if;
  if p_quantity is null or p_quantity <= 0 then
    raise exception 'quantity_invalid';
  end if;
  select * into line from public.order_items where id = p_order_item;
  if not found then
    raise exception 'order_item_not_found';
  end if;
  select * into o from public.orders where id = line.order_id;
  if o.status in ('draft', 'cancelled') then
    raise exception 'order_not_active';
  end if;
  select * into it from public.stock_items where id = p_stock_item;
  if not found or it.kind not in ('material', 'packaging') then
    raise exception 'material_invalid';
  end if;

  mid := public.stock_apply(p_stock_item, 'exit', -p_quantity, 'Consumo em ' || o.number, 'order_item', p_order_item, idem);
  select cost_cents into unit_cost from public.stock_item_costs where item_id = p_stock_item;

  insert into public.production_cost_entries (order_item_id, component, amount_cents, quantity, movement_id, note, created_by)
  values (p_order_item, case when it.kind = 'packaging' then 'packaging' else 'material' end,
          case when unit_cost is null then null else round(unit_cost * p_quantity)::bigint end,
          p_quantity, mid, left(it.name, 200), auth.uid())
  on conflict (movement_id) do nothing;
  return mid;
end $$;

create function public.add_cost_entry(p_order_item uuid, p_component text, p_amount bigint, p_note text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  eid uuid;
begin
  if not public.has_action('costs.manage') then
    raise exception 'forbidden';
  end if;
  if p_component not in ('material', 'external', 'packaging', 'labor', 'other') or p_amount is null or p_amount < 0 then
    raise exception 'cost_invalid';
  end if;
  if not exists (select 1 from public.order_items where id = p_order_item) then
    raise exception 'order_item_not_found';
  end if;
  if exists (select 1 from public.cost_closures where order_item_id = p_order_item) then
    raise exception 'cost_closed';
  end if;
  insert into public.production_cost_entries (order_item_id, component, amount_cents, note, created_by)
  values (p_order_item, p_component, p_amount, nullif(left(btrim(coalesce(p_note, '')), 200), ''), auth.uid())
  returning id into eid;
  return eid;
end $$;

-- Fills in an entry whose cost was unknown when the material was consumed.
create function public.set_cost_entry_amount(p_entry uuid, p_amount bigint) returns void
language plpgsql security definer set search_path = public as $$
declare
  e public.production_cost_entries;
begin
  if not public.has_action('costs.manage') then
    raise exception 'forbidden';
  end if;
  if p_amount is null or p_amount < 0 then
    raise exception 'cost_invalid';
  end if;
  select * into e from public.production_cost_entries where id = p_entry for update;
  if not found or e.amount_cents is not null then
    raise exception 'entry_not_found';
  end if;
  update public.production_cost_entries set amount_cents = p_amount where id = p_entry;
end $$;

create function public.close_item_cost(p_order_item uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.has_action('costs.manage') then
    raise exception 'forbidden';
  end if;
  if not exists (select 1 from public.order_items where id = p_order_item) then
    raise exception 'order_item_not_found';
  end if;
  if exists (select 1 from public.production_cost_entries where order_item_id = p_order_item and amount_cents is null) then
    raise exception 'cost_invalid';
  end if;
  insert into public.cost_closures (order_item_id, closed_by) values (p_order_item, auth.uid())
  on conflict (order_item_id) do nothing;
end $$;

-- A later accrual changes the cost of a sale already made: versioned, never silent.
create function public.refresh_sale_costs(p_sale uuid, p_reason text) returns int
language plpgsql security definer set search_path = public as $$
declare
  rec record;
  changed int := 0;
  new_cost bigint;
  new_quality text;
begin
  if not public.has_action('costs.manage') then
    raise exception 'forbidden';
  end if;
  if nullif(btrim(p_reason), '') is null then
    raise exception 'reason_required';
  end if;

  for rec in
    select i.id as item_id, i.quantity, sc.cost_cents as old_cost, sc.quality as old_quality,
           c.closed, c.actual_cents, c.estimated_cents, c.quality, c.quantity as order_qty
      from public.sale_items i
      join public.sale_item_costs sc on sc.sale_item_id = i.id
      join public.order_item_costs_calc c on c.order_item_id = i.order_item_id
     where i.sale_id = p_sale
  loop
    new_cost := round(case when rec.closed then rec.actual_cents
                           when rec.estimated_cents is not null then greatest(rec.estimated_cents, rec.actual_cents)
                           when rec.quality = 'partial' then rec.actual_cents end::numeric * rec.quantity / rec.order_qty)::bigint;
    new_quality := case when rec.quality = 'estimated' and rec.estimated_cents is null then 'missing' else rec.quality end;

    if new_cost is distinct from rec.old_cost or new_quality is distinct from rec.old_quality then
      insert into public.cost_revisions (sale_item_id, old_cost, old_quality, new_cost, new_quality, reason, created_by)
      values (rec.item_id, rec.old_cost, rec.old_quality, new_cost, new_quality, left(btrim(p_reason), 300), auth.uid());
      update public.sale_item_costs set cost_cents = new_cost, quality = new_quality, updated_at = now()
       where sale_item_id = rec.item_id;
      changed := changed + 1;
    end if;
  end loop;
  return changed;
end $$;

-- Expense commands ------------------------------------------------------------------------------------------

create function public.expense_set_allocations(p_expense uuid, p_amount bigint, p_nature text, p_allocations jsonb) returns void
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
begin
  delete from public.expense_allocations where expense_id = p_expense;

  -- Without a split the whole amount goes to the expense's own nature.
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
    if amt is null or amt <= 0
       or nat not in ('stock_purchase', 'direct_production', 'general', 'fair', 'sale_delivery')
       or (comp is not null and comp not in ('material', 'external', 'packaging', 'labor', 'other')) then
      raise exception 'allocation_invalid';
    end if;
    if (nat = 'direct_production' and oid is null and label is null)
       or (nat = 'fair' and label is null)
       or (nat = 'sale_delivery' and oid is null and sid is null) then
      raise exception 'allocation_target_required';
    end if;
    total := total + amt;
    insert into public.expense_allocations
      (expense_id, amount_cents, nature, component, order_id, order_item_id, sale_id, target_label)
    values (p_expense, amt, nat, comp, oid, nullif(a ->> 'orderItemId', '')::uuid, sid, left(label, 120));
  end loop;

  if total <> p_amount then
    raise exception 'allocations_mismatch';
  end if;
end $$;

-- Creates or edits a draft; confirms it when asked. The allocations always add up to the document.
create function public.save_expense(
  p_id uuid, p_description text, p_nature text, p_category uuid, p_amount bigint, p_occurred date,
  p_due date, p_supplier text, p_reference text, p_allocations jsonb, p_confirm boolean
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  eid uuid := p_id;
  e public.expenses;
begin
  if not public.has_action(case when p_id is null then 'expenses.create' else 'expenses.update' end) then
    raise exception 'forbidden';
  end if;
  if p_amount is null or p_amount <= 0 or p_occurred is null
     or p_nature not in ('stock_purchase', 'direct_production', 'general', 'fair', 'sale_delivery')
     or char_length(btrim(coalesce(p_description, ''))) < 2 then
    raise exception 'expense_invalid';
  end if;

  if p_id is null then
    insert into public.expenses
      (description, nature, category_id, amount_cents, occurred_on, due_on, supplier, reference, created_by, updated_by)
    values (btrim(p_description), p_nature, p_category, p_amount, p_occurred, p_due,
            nullif(btrim(coalesce(p_supplier, '')), ''), nullif(btrim(coalesce(p_reference, '')), ''), auth.uid(), auth.uid())
    returning id into eid;
  else
    select * into e from public.expenses where id = p_id for update;
    if not found then
      raise exception 'expense_not_found';
    end if;
    if e.status <> 'draft' then
      raise exception 'expense_locked';
    end if;
    update public.expenses
       set description = btrim(p_description), nature = p_nature, category_id = p_category, amount_cents = p_amount,
           occurred_on = p_occurred, due_on = p_due, supplier = nullif(btrim(coalesce(p_supplier, '')), ''),
           reference = nullif(btrim(coalesce(p_reference, '')), ''), updated_at = now(), updated_by = auth.uid()
     where id = p_id;
  end if;

  perform public.expense_set_allocations(eid, p_amount, p_nature, p_allocations);

  if p_confirm then
    update public.expenses set status = 'confirmed', confirmed_at = now() where id = eid;
  end if;
  return eid;
end $$;

create function public.confirm_expense(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  e public.expenses;
begin
  if not public.has_action('expenses.update') then
    raise exception 'forbidden';
  end if;
  select * into e from public.expenses where id = p_id for update;
  if not found then
    raise exception 'expense_not_found';
  end if;
  if e.status <> 'draft' then
    raise exception 'expense_locked';
  end if;
  if (select coalesce(sum(amount_cents), 0) from public.expense_allocations where expense_id = p_id) <> e.amount_cents then
    raise exception 'allocations_mismatch';
  end if;
  update public.expenses set status = 'confirmed', confirmed_at = now(), updated_at = now(), updated_by = auth.uid() where id = p_id;
end $$;

-- A confirmed expense is never deleted: it is voided. That does not prove the supplier gave the
-- money back; a refund is recorded separately in the settlement.
create function public.void_expense(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare
  e public.expenses;
begin
  if not public.has_action('expenses.delete') then
    raise exception 'forbidden';
  end if;
  if nullif(btrim(p_reason), '') is null then
    raise exception 'reason_required';
  end if;
  select * into e from public.expenses where id = p_id for update;
  if not found then
    raise exception 'expense_not_found';
  end if;
  if e.status <> 'confirmed' then
    raise exception 'expense_locked';
  end if;
  update public.expenses
     set status = 'voided', void_reason = left(btrim(p_reason), 300), voided_at = now(), updated_at = now(), updated_by = auth.uid()
   where id = p_id;
end $$;

create function public.delete_expense_draft(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  e public.expenses;
begin
  if not public.has_action('expenses.delete') then
    raise exception 'forbidden';
  end if;
  select * into e from public.expenses where id = p_id for update;
  if not found then
    raise exception 'expense_not_found';
  end if;
  if e.status <> 'draft' then
    raise exception 'expense_locked';
  end if;
  delete from public.expenses where id = p_id;
end $$;

create function public.pay_expense(
  p_id uuid, p_kind text, p_amount bigint, p_method text, p_date date, p_reason text, p_idem text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  e public.expenses;
  pid uuid;
  net bigint;
  eff date := coalesce(p_date, current_date);
begin
  if not public.has_action('expenses.pay') then
    raise exception 'forbidden';
  end if;
  if p_kind not in ('payment', 'refund') or p_amount is null or p_amount <= 0
     or p_method not in ('cash', 'mbway', 'transfer', 'card', 'other') or eff > current_date then
    raise exception 'payment_invalid';
  end if;
  if p_kind = 'refund' and nullif(btrim(p_reason), '') is null then
    raise exception 'reason_required';
  end if;

  select * into e from public.expenses where id = p_id for update;
  if not found then
    raise exception 'expense_not_found';
  end if;
  if p_idem is not null then
    select id into pid from public.expense_payments where idempotency_key = p_idem;
    if found then
      return pid;
    end if;
  end if;
  if e.status = 'draft' or (e.status = 'voided' and p_kind = 'payment') then
    raise exception 'expense_not_confirmed';
  end if;

  select coalesce(sum(case when kind = 'payment' then amount_cents else -amount_cents end), 0) into net
    from public.expense_payments where expense_id = p_id;
  if p_kind = 'payment' and p_amount > e.amount_cents - net then
    raise exception 'payment_exceeds_balance';
  end if;
  if p_kind = 'refund' and p_amount > net then
    raise exception 'refund_exceeds';
  end if;

  insert into public.expense_payments (expense_id, kind, amount_cents, method, paid_on, reason, idempotency_key, created_by)
  values (p_id, p_kind, p_amount, p_method, eff, nullif(left(btrim(coalesce(p_reason, '')), 300), ''), p_idem, auth.uid())
  returning id into pid;
  return pid;
end $$;

-- Possible duplicates of a document (same supplier and reference); a warning, not a block.
create function public.find_expense_duplicates(p_supplier text, p_reference text, p_exclude uuid)
returns table (id uuid, description text, amount_cents bigint, occurred_on date, status text)
language sql stable security definer set search_path = public as $$
  select e.id, e.description, e.amount_cents, e.occurred_on, e.status
    from public.expenses e
   where public.has_action('expenses.view')
     and nullif(btrim(p_supplier), '') is not null and nullif(btrim(p_reference), '') is not null
     and lower(e.supplier) = lower(btrim(p_supplier)) and lower(e.reference) = lower(btrim(p_reference))
     and e.status <> 'voided' and (p_exclude is null or e.id <> p_exclude)
   limit 5
$$;

-- RLS -----------------------------------------------------------------------------------------------------------

alter table public.stock_item_costs enable row level security;
alter table public.expense_categories enable row level security;
alter table public.expenses enable row level security;
alter table public.expense_allocations enable row level security;
alter table public.expense_payments enable row level security;
alter table public.order_item_cost_estimates enable row level security;
alter table public.production_cost_entries enable row level security;
alter table public.cost_closures enable row level security;
alter table public.cost_revisions enable row level security;

create policy "read stock costs" on public.stock_item_costs for select using (public.has_action('costs.view'));
create policy "read expense categories" on public.expense_categories for select using (public.has_action('expenses.view'));
create policy "manage expense categories" on public.expense_categories for all
  using (public.has_action('settings.manage')) with check (public.has_action('settings.manage'));
create policy "read expenses" on public.expenses for select using (public.has_action('expenses.view'));
create policy "read expense allocations" on public.expense_allocations for select using (public.has_action('expenses.view'));
create policy "read expense payments" on public.expense_payments for select using (public.has_action('expenses.view'));
create policy "read cost estimates" on public.order_item_cost_estimates for select using (public.has_action('costs.view'));
create policy "read cost entries" on public.production_cost_entries for select using (public.has_action('costs.view'));
create policy "read cost closures" on public.cost_closures for select using (public.has_action('costs.view'));
create policy "read cost revisions" on public.cost_revisions for select using (public.has_action('costs.view'));
-- No write policies: every change goes through the functions above.

revoke all on function public.expense_payments_immutable() from public, anon, authenticated;
revoke all on function public.orders_cost_estimates() from public, anon, authenticated;
revoke all on function public.expense_set_allocations(uuid, bigint, text, jsonb) from public, anon, authenticated;
revoke all on function public.sale_cost_snapshot(uuid) from public, anon, authenticated;
revoke all on function public.set_stock_item_cost(uuid, int) from public, anon;
revoke all on function public.consume_material_for_order(uuid, uuid, numeric, text) from public, anon;
revoke all on function public.add_cost_entry(uuid, text, bigint, text) from public, anon;
revoke all on function public.set_cost_entry_amount(uuid, bigint) from public, anon;
revoke all on function public.close_item_cost(uuid) from public, anon;
revoke all on function public.refresh_sale_costs(uuid, text) from public, anon;
revoke all on function public.save_expense(uuid, text, text, uuid, bigint, date, date, text, text, jsonb, boolean) from public, anon;
revoke all on function public.confirm_expense(uuid) from public, anon;
revoke all on function public.void_expense(uuid, text) from public, anon;
revoke all on function public.delete_expense_draft(uuid) from public, anon;
revoke all on function public.pay_expense(uuid, text, bigint, text, date, text, text) from public, anon;
revoke all on function public.find_expense_duplicates(text, text, uuid) from public, anon;
