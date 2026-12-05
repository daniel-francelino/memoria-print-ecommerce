-- An expense points at a registered supplier by id (the name is kept next to it for search, duplicates and
-- older records). Old expenses are linked when their free text matches a supplier name.
--
-- Error codes raised by the functions (mapped to Portuguese in the app):
--   supplier_not_found.

update public.expenses e
   set supplier_id = s.id
  from public.suppliers s
 where e.supplier_id is null and e.supplier is not null and lower(btrim(e.supplier)) = lower(s.name);

create index expenses_supplier_id_idx on public.expenses (supplier_id);

-- Same columns as before, in the same order, plus the supplier link at the end.
create or replace view public.expense_overview as
  select e.id, e.description, e.nature, e.category_id, e.amount_cents, e.occurred_on, e.due_on, e.supplier,
         e.reference, e.status, e.void_reason, e.confirmed_at, e.voided_at, e.created_at, e.updated_at,
         e.created_by, e.updated_by,
         c.name as category_name,
         p.paid_cents,
         case when p.paid_cents = 0 then 'unpaid' when p.paid_cents < e.amount_cents then 'partial' else 'paid' end as settlement,
         e.supplier_id
    from public.expenses e
    left join public.expense_categories c on c.id = e.category_id
    cross join lateral (
      select coalesce(sum(case when x.kind = 'payment' then x.amount_cents else -x.amount_cents end), 0)::bigint as paid_cents
        from public.expense_payments x where x.expense_id = e.id) p
   where public.has_action('expenses.view');

drop function public.save_expense(uuid, text, text, uuid, bigint, date, date, text, text, jsonb, boolean, jsonb);

-- A registered supplier wins over the free text: its name is copied to the expense.
create function public.save_expense(
  p_id uuid, p_description text, p_nature text, p_category uuid, p_amount bigint, p_occurred date,
  p_due date, p_supplier text, p_reference text, p_allocations jsonb, p_confirm boolean,
  p_installments jsonb default null, p_supplier_id uuid default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  eid uuid := p_id;
  e public.expenses;
  was_draft boolean := true;
  supplier_name text := nullif(btrim(coalesce(p_supplier, '')), '');
begin
  if not public.has_action(case when p_id is null then 'expenses.create' else 'expenses.update' end) then
    raise exception 'forbidden';
  end if;
  if p_amount is null or p_amount <= 0 or p_occurred is null
     or p_nature not in ('stock_purchase', 'direct_production', 'general', 'fair', 'sale_delivery')
     or char_length(btrim(coalesce(p_description, ''))) < 2 then
    raise exception 'expense_invalid';
  end if;
  if p_supplier_id is not null then
    select name into supplier_name from public.suppliers where id = p_supplier_id;
    if not found then
      raise exception 'supplier_not_found';
    end if;
  end if;

  if p_id is null then
    insert into public.expenses
      (description, nature, category_id, amount_cents, occurred_on, due_on, supplier, supplier_id, reference, created_by, updated_by)
    values (btrim(p_description), p_nature, p_category, p_amount, p_occurred, p_due,
            supplier_name, p_supplier_id, nullif(btrim(coalesce(p_reference, '')), ''), auth.uid(), auth.uid())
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
           occurred_on = p_occurred, due_on = p_due, supplier = supplier_name, supplier_id = p_supplier_id,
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

revoke all on function public.save_expense(uuid, text, text, uuid, bigint, date, date, text, text, jsonb, boolean, jsonb, uuid) from public, anon;
