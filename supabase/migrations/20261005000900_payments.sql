-- Payments: one receivable per order or direct sale, immutable money movements, installments
-- and the derived balances (due, received, to collect, to refund). See docs/modulos/pagamentos.md.
--
-- Error codes raised by the functions (mapped to Portuguese in the app):
--   forbidden, receivable_not_found, payment_invalid, payment_exceeds_balance, verification_required,
--   date_in_future, reason_required, refund_exceeds, refund_original_invalid, payment_not_found,
--   already_reversed, reverse_blocked, payments_immutable.
--
-- Rules kept by the database:
--   * The amount due (D) is never edited by hand: it is the base plus commercial adjustments.
--   * Received (R) is the sum of the signed effects of the movements; movements are immutable and a
--     correction is a new "reversal" movement that points at the original.
--   * Every command locks the receivable first, so two concurrent receipts cannot exceed the balance.
--   * A command carries an idempotency key: repeating it returns the first result.

insert into public.actions (key, module, description, admin_only, requires) values
  ('payments.refund', 'payments', 'Registar reembolsos a clientes', false, '{payments.view}');

-- Tables --------------------------------------------------------------------------------------------

create table public.receivables (
  id          uuid primary key default gen_random_uuid(),
  order_id    uuid unique references public.orders (id) on delete restrict,
  -- The foreign key to sales is added by the sales migration.
  sale_id     uuid unique,
  customer_id uuid references public.customers (id) on delete restrict,
  base_cents  bigint not null check (base_cents >= 0),
  created_at  timestamptz not null default now(),
  constraint receivable_has_origin check (order_id is not null or sale_id is not null)
);
create index receivables_customer_idx on public.receivables (customer_id);

create table public.receivable_adjustments (
  id          bigint generated always as identity primary key,
  receivable_id uuid not null references public.receivables (id) on delete cascade,
  delta_cents bigint not null check (delta_cents <> 0),
  reason      text not null,
  source_type text not null,
  source_id   uuid,
  created_by  uuid,
  created_at  timestamptz not null default now()
);
create index receivable_adjustments_idx on public.receivable_adjustments (receivable_id);

create table public.payment_installments (
  id            uuid primary key default gen_random_uuid(),
  receivable_id uuid not null references public.receivables (id) on delete cascade,
  position      int not null,
  label         text not null check (label in ('deposit', 'remainder', 'other')),
  amount_cents  bigint not null check (amount_cents >= 0),
  due_date      date not null,
  unique (receivable_id, position)
);

create table public.payments (
  id              uuid primary key default gen_random_uuid(),
  receivable_id   uuid not null references public.receivables (id) on delete restrict,
  kind            text not null check (kind in ('receipt', 'refund', 'reversal')),
  method          text not null check (method in ('cash', 'mbway', 'transfer', 'card', 'other')),
  amount_cents    bigint not null check (amount_cents > 0),
  -- Signed effect on the received total: + receipts, - refunds; a reversal undoes its original.
  effect_cents    bigint not null,
  effective_date  date not null,
  -- Cash only: what the customer handed over (change = tendered - amount; only the amount is kept as received).
  tendered_cents  bigint,
  reference       text check (reference is null or char_length(reference) <= 120),
  reason          text check (reason is null or char_length(reason) <= 300),
  original_id     uuid references public.payments (id) on delete restrict,
  batch_id        uuid not null,
  idempotency_key text unique,
  recorded_by     uuid,
  recorded_at     timestamptz not null default now(),
  constraint reversal_has_original check ((kind = 'reversal') = (original_id is not null) or kind = 'refund')
);
create index payments_receivable_idx on public.payments (receivable_id);
create index payments_date_idx on public.payments (effective_date);
-- A movement is reversed at most once.
create unique index payments_one_reversal on public.payments (original_id) where kind = 'reversal';

create function public.payments_immutable() returns trigger
language plpgsql as $$
begin
  raise exception 'payments_immutable';
end $$;

create trigger payments_immutable_trg
  before update or delete on public.payments
  for each row execute function public.payments_immutable();

-- Derived values ------------------------------------------------------------------------------------

-- Installments with how much of each one is covered: received money goes to the earliest due date first.
create view public.installment_calc as
  select i.id, i.receivable_id, i.position, i.label, i.amount_cents, i.due_date,
         least(i.amount_cents, greatest(
           coalesce((select sum(p.effect_cents) from public.payments p where p.receivable_id = i.receivable_id), 0)
           - (coalesce(sum(i.amount_cents) over (
               partition by i.receivable_id order by i.due_date, i.position
               rows between unbounded preceding and current row), 0) - i.amount_cents),
           0)) as paid_cents
    from public.payment_installments i;

create view public.installment_status as
  select * from public.installment_calc where public.has_action('payments.view');

create view public.receivable_balances as
  select r.id as receivable_id, r.order_id, r.sale_id, r.customer_id,
         d.due_cents, p.received_cents,
         greatest(d.due_cents - p.received_cents, 0) as to_collect_cents,
         greatest(p.received_cents - d.due_cents, 0) as to_refund_cents,
         case when p.received_cents > d.due_cents then 'refund_pending'
              when d.due_cents = 0 then 'no_amount'
              when p.received_cents = 0 then 'pending'
              when p.received_cents < d.due_cents then 'partial'
              else 'paid' end as status,
         exists (select 1 from public.installment_calc c
                  where c.receivable_id = r.id and c.due_date < current_date and c.paid_cents < c.amount_cents) as overdue,
         (select min(c.due_date) from public.installment_calc c
           where c.receivable_id = r.id and c.paid_cents < c.amount_cents) as next_due_date
    from public.receivables r
    cross join lateral (
      select r.base_cents + coalesce((select sum(a.delta_cents) from public.receivable_adjustments a
                                       where a.receivable_id = r.id), 0) as due_cents) d
    cross join lateral (
      select coalesce(sum(x.effect_cents), 0) as received_cents from public.payments x
       where x.receivable_id = r.id) p
   where public.has_action('payments.view');

revoke all on public.installment_calc from anon, authenticated;

-- Internal helpers (no permission checks: callers check) --------------------------------------------

create function public.receivable_due(p_receivable uuid) returns bigint
language sql stable security definer set search_path = public as $$
  select r.base_cents + coalesce((select sum(a.delta_cents) from public.receivable_adjustments a
                                   where a.receivable_id = r.id), 0)
    from public.receivables r where r.id = p_receivable
$$;

create function public.receivable_received(p_receivable uuid) returns bigint
language sql stable security definer set search_path = public as $$
  select coalesce(sum(effect_cents), 0) from public.payments where receivable_id = p_receivable
$$;

-- New receivable with its plan: deposit (when agreed) due at once, the rest on the agreed date.
create function public.receivable_create(
  p_order uuid, p_sale uuid, p_customer uuid, p_base bigint, p_deposit bigint, p_due date
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  rid uuid;
  dep bigint := least(coalesce(p_deposit, 0), p_base);
begin
  insert into public.receivables (order_id, sale_id, customer_id, base_cents)
  values (p_order, p_sale, p_customer, p_base)
  returning id into rid;

  if dep > 0 then
    insert into public.payment_installments (receivable_id, position, label, amount_cents, due_date)
    values (rid, 1, 'deposit', dep, current_date);
  end if;
  if p_base - dep > 0 then
    insert into public.payment_installments (receivable_id, position, label, amount_cents, due_date)
    values (rid, 2, 'remainder', p_base - dep, coalesce(p_due, current_date));
  end if;
  return rid;
end $$;

-- A commercial change (revision, cancellation, return, void) moves the amount due; the plan follows:
-- an increase goes to the last installment, a decrease is taken from the last ones backwards.
create function public.receivable_set_due(
  p_receivable uuid, p_target bigint, p_reason text, p_source_type text, p_source_id uuid
) returns void
language plpgsql security definer set search_path = public as $$
declare
  delta bigint;
  remaining bigint;
  inst record;
  take bigint;
begin
  perform 1 from public.receivables where id = p_receivable for update;
  delta := p_target - public.receivable_due(p_receivable);
  if delta = 0 then
    return;
  end if;

  insert into public.receivable_adjustments (receivable_id, delta_cents, reason, source_type, source_id, created_by)
  values (p_receivable, delta, p_reason, p_source_type, p_source_id, auth.uid());

  if delta > 0 then
    update public.payment_installments set amount_cents = amount_cents + delta
     where id = (select id from public.payment_installments where receivable_id = p_receivable
                  order by position desc limit 1);
    if not found then
      insert into public.payment_installments (receivable_id, position, label, amount_cents, due_date)
      values (p_receivable, 1, 'remainder', delta, current_date);
    end if;
  else
    remaining := -delta;
    for inst in select id, amount_cents from public.payment_installments
                 where receivable_id = p_receivable order by position desc loop
      exit when remaining <= 0;
      take := least(inst.amount_cents, remaining);
      update public.payment_installments set amount_cents = amount_cents - take where id = inst.id;
      remaining := remaining - take;
    end loop;
  end if;
end $$;

-- Records one or more receipts in a single transaction (split between methods).
create function public.payments_record(p_receivable uuid, p_lines jsonb, p_idem text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  r public.receivables;
  line jsonb;
  n int := 0;
  total bigint := 0;
  amount bigint;
  method text;
  eff date;
  tendered bigint;
  batch uuid := gen_random_uuid();
  first_batch uuid;
begin
  select * into r from public.receivables where id = p_receivable for update;
  if not found then
    raise exception 'receivable_not_found';
  end if;

  if p_idem is not null then
    select batch_id into first_batch from public.payments where idempotency_key = p_idem || ':1';
    if found then
      return first_batch;
    end if;
  end if;
  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'payment_invalid';
  end if;

  for line in select * from jsonb_array_elements(p_lines) loop
    n := n + 1;
    amount := (line ->> 'amountCents')::bigint;
    method := line ->> 'method';
    if amount is null or amount <= 0 or method not in ('cash', 'mbway', 'transfer', 'card', 'other') then
      raise exception 'payment_invalid';
    end if;
    if method <> 'cash' and not coalesce((line ->> 'verified')::boolean, false) then
      raise exception 'verification_required';
    end if;
    eff := coalesce((line ->> 'effectiveDate')::date, current_date);
    if eff > current_date then
      raise exception 'date_in_future';
    end if;
    tendered := case when method = 'cash' then coalesce((line ->> 'tenderedCents')::bigint, amount) end;
    if tendered is not null and tendered < amount then
      raise exception 'payment_invalid';
    end if;

    total := total + amount;
    insert into public.payments
      (receivable_id, kind, method, amount_cents, effect_cents, effective_date, tendered_cents,
       reference, batch_id, idempotency_key, recorded_by)
    values (p_receivable, 'receipt', method, amount, amount, eff, tendered,
            nullif(left(btrim(coalesce(line ->> 'reference', '')), 120), ''),
            batch, case when p_idem is not null then p_idem || ':' || n end, auth.uid());
  end loop;

  if total > public.receivable_due(p_receivable) - (public.receivable_received(p_receivable) - total) then
    raise exception 'payment_exceeds_balance';
  end if;

  if not exists (select 1 from public.installment_calc c
                  where c.receivable_id = p_receivable and c.due_date < current_date and c.paid_cents < c.amount_cents) then
    perform public.resolve_notifications('receivable', p_receivable, 'payment.overdue');
  end if;
  return batch;
end $$;

-- Commands -------------------------------------------------------------------------------------------

create function public.register_payments(p_receivable uuid, p_lines jsonb, p_idem text) returns uuid
language plpgsql security definer set search_path = public as $$
begin
  if not public.has_action('payments.register') then
    raise exception 'forbidden';
  end if;
  return public.payments_record(p_receivable, p_lines, p_idem);
end $$;

-- Money given back to the customer. Never more than what is to be refunded, and never more than
-- what the chosen original receipt still allows.
create function public.refund_payment(
  p_receivable uuid, p_amount bigint, p_method text, p_date date, p_reason text, p_original uuid, p_idem text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  pid uuid;
  orig public.payments;
  refunded bigint;
  eff date := coalesce(p_date, current_date);
begin
  if not public.has_action('payments.refund') then
    raise exception 'forbidden';
  end if;
  if nullif(btrim(p_reason), '') is null then
    raise exception 'reason_required';
  end if;
  if p_amount is null or p_amount <= 0 or p_method not in ('cash', 'mbway', 'transfer', 'card', 'other') then
    raise exception 'payment_invalid';
  end if;
  if eff > current_date then
    raise exception 'date_in_future';
  end if;

  perform 1 from public.receivables where id = p_receivable for update;
  if not found then
    raise exception 'receivable_not_found';
  end if;
  if p_idem is not null then
    select id into pid from public.payments where idempotency_key = p_idem;
    if found then
      return pid;
    end if;
  end if;

  if p_amount > greatest(public.receivable_received(p_receivable) - public.receivable_due(p_receivable), 0) then
    raise exception 'refund_exceeds';
  end if;

  if p_original is not null then
    select * into orig from public.payments where id = p_original;
    if not found or orig.kind <> 'receipt' or orig.receivable_id <> p_receivable
       or exists (select 1 from public.payments x where x.kind = 'reversal' and x.original_id = orig.id) then
      raise exception 'refund_original_invalid';
    end if;
    select coalesce(sum(x.amount_cents), 0) into refunded from public.payments x
     where x.kind = 'refund' and x.original_id = orig.id
       and not exists (select 1 from public.payments y where y.kind = 'reversal' and y.original_id = x.id);
    if p_amount > orig.amount_cents - refunded then
      raise exception 'refund_exceeds';
    end if;
  end if;

  insert into public.payments
    (receivable_id, kind, method, amount_cents, effect_cents, effective_date, reason, original_id,
     batch_id, idempotency_key, recorded_by)
  values (p_receivable, 'refund', p_method, p_amount, -p_amount, eff, left(btrim(p_reason), 300), p_original,
          gen_random_uuid(), p_idem, auth.uid())
  returning id into pid;
  return pid;
end $$;

-- "The entry was wrong": keeps the original and adds the compensation.
create function public.reverse_payment(p_payment uuid, p_reason text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  orig public.payments;
  pid uuid;
begin
  if not public.has_action('payments.delete') then
    raise exception 'forbidden';
  end if;
  if nullif(btrim(p_reason), '') is null then
    raise exception 'reason_required';
  end if;

  select * into orig from public.payments where id = p_payment;
  if not found or orig.kind = 'reversal' then
    raise exception 'payment_not_found';
  end if;
  perform 1 from public.receivables where id = orig.receivable_id for update;
  if exists (select 1 from public.payments x where x.kind = 'reversal' and x.original_id = orig.id) then
    raise exception 'already_reversed';
  end if;
  if orig.kind = 'receipt' and public.receivable_received(orig.receivable_id) - orig.amount_cents < 0 then
    raise exception 'reverse_blocked';
  end if;

  insert into public.payments
    (receivable_id, kind, method, amount_cents, effect_cents, effective_date, reason, original_id, batch_id, recorded_by)
  values (orig.receivable_id, 'reversal', orig.method, orig.amount_cents, -orig.effect_cents, current_date,
          left(btrim(p_reason), 300), orig.id, gen_random_uuid(), auth.uid())
  returning id into pid;
  return pid;
end $$;

-- Order lifecycle -------------------------------------------------------------------------------------

-- Confirming an order opens its receivable; cancelling it moves the amount due to what was delivered.
-- (Completion is handled by the sale generated from the order, see the sales migration.)
create function public.orders_receivable() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  rid uuid;
  total bigint;
begin
  select current_cents into total from public.order_totals where order_id = new.id;
  select id into rid from public.receivables where order_id = new.id;

  if old.status = 'draft' and new.status not in ('draft', 'cancelled') and rid is null then
    perform public.receivable_create(new.id, null, new.customer_id, coalesce(total, 0), new.deposit_cents, new.due_date);
  elsif new.status = 'cancelled' and old.status <> 'cancelled' and rid is not null then
    perform public.receivable_set_due(rid, coalesce(total, 0), 'Encomenda cancelada', 'order', new.id);
  end if;
  return new;
end $$;

create trigger orders_a_receivable_trg
  after update of status on public.orders
  for each row execute function public.orders_receivable();

-- Backfill: orders confirmed before this module existed.
do $$
declare
  o record;
begin
  for o in select ord.*, coalesce(t.current_cents, 0) as total
             from public.orders ord left join public.order_totals t on t.order_id = ord.id
            where ord.status <> 'draft'
              and not exists (select 1 from public.receivables r where r.order_id = ord.id) loop
    perform public.receivable_create(o.id, null, o.customer_id, o.total, o.deposit_cents, o.due_date);
  end loop;
end $$;

-- Notifications ---------------------------------------------------------------------------------------

create function public.notify_scan_payments() returns void
language plpgsql security definer set search_path = public as $$
declare
  lead int;
  c record;
begin
  select coalesce(default_lead_days[1], 0) into lead from public.notification_kinds where kind = 'payment.overdue';

  for c in
    select ic.id, ic.receivable_id, ic.due_date, ic.amount_cents - ic.paid_cents as missing,
           coalesce(cu.name, 'cliente por indicar') as customer
      from public.installment_calc ic
      join public.receivables r on r.id = ic.receivable_id
      left join public.customers cu on cu.id = r.customer_id
     where ic.paid_cents < ic.amount_cents and current_date - ic.due_date >= lead
  loop
    -- One alert per installment and due date: a new due date starts a new cycle.
    perform public.notify_users(
      'payment.overdue',
      'Pagamento em atraso',
      c.customer || ' — faltam ' || to_char(c.missing / 100.0, 'FM999990D00') || ' € com vencimento a '
        || to_char(c.due_date, 'DD/MM/YYYY') || '.',
      '/admin/payments', 'receivable', c.receivable_id,
      'payment.overdue:' || c.id || ':' || c.due_date
    );
  end loop;
end $$;

update public.notification_kinds set available = true where kind = 'payment.overdue';

-- RLS -----------------------------------------------------------------------------------------------------

alter table public.receivables enable row level security;
alter table public.receivable_adjustments enable row level security;
alter table public.payment_installments enable row level security;
alter table public.payments enable row level security;

create policy "read receivables" on public.receivables for select using (public.has_action('payments.view'));
create policy "read adjustments" on public.receivable_adjustments for select using (public.has_action('payments.view'));
create policy "read installments" on public.payment_installments for select using (public.has_action('payments.view'));
create policy "read payments" on public.payments for select using (public.has_action('payments.view'));
-- No write policies: every change goes through the functions above.

revoke all on function public.payments_immutable() from public, anon, authenticated;
revoke all on function public.receivable_due(uuid) from public, anon, authenticated;
revoke all on function public.receivable_received(uuid) from public, anon, authenticated;
revoke all on function public.receivable_create(uuid, uuid, uuid, bigint, bigint, date) from public, anon, authenticated;
revoke all on function public.receivable_set_due(uuid, bigint, text, text, uuid) from public, anon, authenticated;
revoke all on function public.payments_record(uuid, jsonb, text) from public, anon, authenticated;
revoke all on function public.orders_receivable() from public, anon, authenticated;
revoke all on function public.notify_scan_payments() from public, anon, authenticated;
revoke all on function public.register_payments(uuid, jsonb, text) from public, anon;
revoke all on function public.refund_payment(uuid, bigint, text, date, text, uuid, text) from public, anon;
revoke all on function public.reverse_payment(uuid, text) from public, anon;
