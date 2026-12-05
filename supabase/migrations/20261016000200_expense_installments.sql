-- Expenses paid in installments, and corrections of a confirmed expense.
--
-- Error codes raised by the functions (mapped to Portuguese in the app):
--   expense_amount_locked, installment_invalid, installments_mismatch, installment_paid_locked,
--   installment_not_found, installment_paid.
--
-- Rules kept by the database:
--   * An expense may have payment installments, each with its own due date; they add up to the document.
--   * An installment is paid by one supplier payment tied to it; the payment stays immutable.
--   * A confirmed expense can still be corrected (description, supplier, category, nature, destinations,
--     due dates and unpaid installments); its total and the installments already paid are locked.

create table public.expense_installments (
  id           uuid primary key default gen_random_uuid(),
  expense_id   uuid not null references public.expenses (id) on delete cascade,
  number       int not null check (number > 0),
  amount_cents bigint not null check (amount_cents > 0),
  due_on       date not null
);
create index expense_installments_expense_idx on public.expense_installments (expense_id);
create index expense_installments_due_idx on public.expense_installments (due_on);

alter table public.expense_payments
  add column installment_id uuid references public.expense_installments (id) on delete restrict;
create unique index expense_payments_installment_uniq on public.expense_payments (installment_id)
  where installment_id is not null;

create view public.expense_installment_status as
  select i.id, i.expense_id, i.number, i.amount_cents, i.due_on,
         p.id as payment_id, p.paid_on, p.method as paid_method
    from public.expense_installments i
    left join public.expense_payments p on p.installment_id = i.id
   where public.has_action('expenses.view');

alter table public.expense_installments enable row level security;
create policy "read expense installments" on public.expense_installments for select
  using (public.has_action('expenses.view'));

-- Replaces the installments of an expense. Installments with a payment cannot be removed nor changed.
create function public.expense_set_installments(p_expense uuid, p_amount bigint, p_installments jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  a jsonb;
  iid uuid;
  amt bigint;
  due date;
  n int := 0;
  kept uuid[] := '{}';
  total bigint;
begin
  if p_installments is null or jsonb_typeof(p_installments) <> 'array' then
    p_installments := '[]'::jsonb;
  end if;

  for a in select * from jsonb_array_elements(p_installments) loop
    amt := (a ->> 'amountCents')::bigint;
    due := nullif(a ->> 'dueOn', '')::date;
    if amt is null or amt <= 0 or due is null then
      raise exception 'installment_invalid';
    end if;
    iid := nullif(a ->> 'id', '')::uuid;
    if iid is not null then
      kept := kept || iid;
    end if;
  end loop;

  if exists (
    select 1 from public.expense_installments i
     where i.expense_id = p_expense and i.id <> all (kept)
       and exists (select 1 from public.expense_payments p where p.installment_id = i.id)
  ) then
    raise exception 'installment_paid_locked';
  end if;
  delete from public.expense_installments where expense_id = p_expense and id <> all (kept);

  for a in select * from jsonb_array_elements(p_installments) loop
    n := n + 1;
    amt := (a ->> 'amountCents')::bigint;
    due := (a ->> 'dueOn')::date;
    iid := nullif(a ->> 'id', '')::uuid;
    if iid is not null and exists (select 1 from public.expense_installments where id = iid and expense_id = p_expense) then
      if exists (select 1 from public.expense_payments where installment_id = iid) then
        update public.expense_installments set number = n where id = iid;
      else
        update public.expense_installments set number = n, amount_cents = amt, due_on = due where id = iid;
      end if;
    else
      insert into public.expense_installments (expense_id, number, amount_cents, due_on) values (p_expense, n, amt, due);
    end if;
  end loop;

  if n > 0 then
    select sum(amount_cents) into total from public.expense_installments where expense_id = p_expense;
    if total <> p_amount then
      raise exception 'installments_mismatch';
    end if;
    update public.expenses
       set due_on = (select min(due_on) from public.expense_installments where expense_id = p_expense)
     where id = p_expense;
  end if;
end $$;

-- Creates or edits an expense. A draft changes freely; a confirmed one keeps its total.
drop function public.save_expense(uuid, text, text, uuid, bigint, date, date, text, text, jsonb, boolean);

create function public.save_expense(
  p_id uuid, p_description text, p_nature text, p_category uuid, p_amount bigint, p_occurred date,
  p_due date, p_supplier text, p_reference text, p_allocations jsonb, p_confirm boolean,
  p_installments jsonb default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  eid uuid := p_id;
  e public.expenses;
  was_draft boolean := true;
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
    if e.status = 'voided' then
      raise exception 'expense_locked';
    end if;
    if e.status = 'confirmed' and p_amount <> e.amount_cents then
      raise exception 'expense_amount_locked';
    end if;
    was_draft := e.status = 'draft';
    update public.expenses
       set description = btrim(p_description), nature = p_nature, category_id = p_category, amount_cents = p_amount,
           occurred_on = p_occurred, due_on = p_due, supplier = nullif(btrim(coalesce(p_supplier, '')), ''),
           reference = nullif(btrim(coalesce(p_reference, '')), ''), updated_at = now(), updated_by = auth.uid()
     where id = p_id;
  end if;

  perform public.expense_set_allocations(eid, p_amount, p_nature, p_allocations);
  perform public.expense_set_installments(eid, p_amount, p_installments);

  if p_confirm and was_draft then
    update public.expenses set status = 'confirmed', confirmed_at = now() where id = eid;
  end if;
  return eid;
end $$;

-- A payment can settle one installment: it must be the installment's full amount, once.
drop function public.pay_expense(uuid, text, bigint, text, date, text, text);

create function public.pay_expense(
  p_id uuid, p_kind text, p_amount bigint, p_method text, p_date date, p_reason text, p_idem text,
  p_installment uuid default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  e public.expenses;
  inst public.expense_installments;
  pid uuid;
  net bigint;
  eff date := coalesce(p_date, current_date);
begin
  if not public.has_action('expenses.pay') then
    raise exception 'forbidden';
  end if;
  if p_kind not in ('payment', 'refund') or p_amount is null or p_amount <= 0
     or p_method not in ('cash', 'mbway', 'transfer', 'card', 'other') or eff > current_date
     or (p_installment is not null and p_kind <> 'payment') then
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

  if p_installment is not null then
    select * into inst from public.expense_installments where id = p_installment and expense_id = p_id for update;
    if not found then
      raise exception 'installment_not_found';
    end if;
    if exists (select 1 from public.expense_payments where installment_id = p_installment) then
      raise exception 'installment_paid';
    end if;
    if p_amount <> inst.amount_cents then
      raise exception 'payment_invalid';
    end if;
  end if;

  select coalesce(sum(case when kind = 'payment' then amount_cents else -amount_cents end), 0) into net
    from public.expense_payments where expense_id = p_id;
  if p_kind = 'payment' and p_amount > e.amount_cents - net then
    raise exception 'payment_exceeds_balance';
  end if;
  if p_kind = 'refund' and p_amount > net then
    raise exception 'refund_exceeds';
  end if;

  insert into public.expense_payments (expense_id, kind, amount_cents, method, paid_on, reason, idempotency_key, installment_id, created_by)
  values (p_id, p_kind, p_amount, p_method, eff, nullif(left(btrim(coalesce(p_reason, '')), 300), ''), p_idem, p_installment, auth.uid())
  returning id into pid;
  return pid;
end $$;

revoke all on function public.expense_set_installments(uuid, bigint, jsonb) from public, anon, authenticated;
revoke all on function public.save_expense(uuid, text, text, uuid, bigint, date, date, text, text, jsonb, boolean, jsonb) from public, anon;
revoke all on function public.pay_expense(uuid, text, bigint, text, date, text, text, uuid) from public, anon;
