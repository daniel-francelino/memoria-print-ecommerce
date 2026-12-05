-- L27 (Phase 3): order charges, prepaid terms, currency on sales and in every money writer, internal store-order creation.
-- Existing migrations are untouched. Nothing here is executed against a database yet. multi_currency_ready stays false.
--   * order_charges (shipping, tax, duty): immutable, in the currency of the order. order_totals now adds them:
--     agreed_cents always, current_cents only while some line is still alive (a fully cancelled order owes no charge).
--   * orders.payment_terms accepts 'prepaid', only on insert of a confirmed 'site' order (staff paths cannot set it).
--   * sales.currency (F1, option A) follows the order and the receivable; sales of a fair or POS session, fairs orders and
--     POS deposits must be in the base currency.
--   * receivable_create derives the currency of the order (or of the sale); payments_record, refund_payment and
--     reverse_payment write the currency of the receivable; orders_generate_sale copies the currency and the charges.
--   * Views expose currency; notify_scan_payments, send_order_quote and resolve_order_portal carry it.
--   * sales.tax_cents (tax + duty charges): total = subtotal - discount + shipping + tax. Whether tax counts as revenue is open.
--   * shop_order_create: internal function (no grant) that L32 shop_checkout_settle will call; idempotent by orders.idempotency_key.
-- Error codes: terms_invalid, order_charge_invalid, order_charge_duplicate, order_charge_amount_invalid, order_charges_immutable, currency_not_base, shop_order_invalid,
--   plus existing ones (customer_required, due_date_required, address_required, items_required, order_price_required,
--   variant_unavailable, quantity_invalid, discount_exceeds, currency_mismatch, order_not_found, sale_not_found).

-- Terms --------------------------------------------------------------------------------------------------------------

alter table public.orders add column idempotency_key text
  constraint orders_idempotency_key_check check (idempotency_key is null or char_length(idempotency_key) between 1 and 200);
create unique index orders_idempotency_key_uniq on public.orders (idempotency_key) where idempotency_key is not null;

alter table public.orders drop constraint orders_payment_terms_check;
alter table public.orders
  add constraint orders_payment_terms_check
  check (payment_terms is null or payment_terms in ('on_delivery', 'deferred', 'prepaid'));

create function public.orders_prepaid_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.payment_terms is distinct from 'prepaid' then
    return new;
  end if;
  if tg_op = 'INSERT' and (new.status <> 'confirmed' or new.channel <> 'site') then
    raise exception 'terms_invalid';
  end if;
  if tg_op = 'UPDATE' and old.payment_terms is distinct from 'prepaid' then
    raise exception 'terms_invalid';
  end if;
  return new;
end $$;

create trigger orders_prepaid_guard_trg
  before insert or update of payment_terms on public.orders
  for each row execute function public.orders_prepaid_guard();

-- Charges ------------------------------------------------------------------------------------------------------------

create table public.order_charges (
  id           uuid primary key default gen_random_uuid(),
  order_id     uuid not null references public.orders (id) on delete restrict,
  kind         text not null check (kind in ('shipping', 'tax', 'duty')),
  amount_cents bigint not null check (amount_cents > 0 and amount_cents <= 100000000000),
  currency     char(3) not null references public.currencies (code) on delete restrict,
  label        text not null check (char_length(label) between 1 and 120),
  created_at   timestamptz not null default now(),
  constraint order_charges_kind_uniq unique (order_id, kind)
);

create function public.order_charges_currency_match() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  c char(3);
begin
  select currency into c from public.orders where id = new.order_id;
  if not found then
    raise exception 'order_not_found';
  end if;
  if c <> new.currency then
    raise exception 'currency_mismatch';
  end if;
  return new;
end $$;

create function public.order_charges_immutable() returns trigger
language plpgsql as $$
begin
  raise exception 'order_charges_immutable';
end $$;

create trigger order_charges_a_currency_guard_trg
  before insert on public.order_charges
  for each row execute function public.money_currency_guard();
create trigger order_charges_b_currency_match_trg
  before insert on public.order_charges
  for each row execute function public.order_charges_currency_match();
create trigger order_charges_immutable_trg
  before update or delete on public.order_charges
  for each row execute function public.order_charges_immutable();
create trigger order_charges_no_truncate_trg
  before truncate on public.order_charges
  for each statement execute function public.order_charges_immutable();

alter table public.order_charges enable row level security;
create policy "read order charges" on public.order_charges for select using (public.has_action('orders.view'));
revoke insert, update, delete, truncate on public.order_charges from public, anon, authenticated, service_role;

create or replace view public.order_totals with (security_invoker = true) as
  select o.id as order_id,
         (l.agreed + c.charges)::bigint as agreed_cents,
         (l.current_lines + case when l.alive then c.charges else 0 end)::bigint as current_cents,
         o.currency,
         c.charges::bigint as charges_cents
    from public.orders o
    cross join lateral (
      select coalesce(sum(i.quantity * i.unit_price_cents - i.discount_cents), 0)::bigint as agreed,
             coalesce(sum(round(
               (i.quantity - i.quantity_cancelled)::numeric * (i.quantity * i.unit_price_cents - i.discount_cents) / i.quantity
             )), 0)::bigint as current_lines,
             coalesce(bool_or(i.quantity > i.quantity_cancelled), false) as alive
        from public.order_items i where i.order_id = o.id) l
    cross join lateral (
      select coalesce(sum(ch.amount_cents), 0)::bigint as charges
        from public.order_charges ch where ch.order_id = o.id) c;

-- Sales currency (F1, option A) -----------------------------------------------------------------------------------

alter table public.sales
  add column tax_cents bigint not null default 0 constraint sales_tax_cents_check check (tax_cents >= 0),
  add column currency char(3) not null default 'EUR' references public.currencies (code) on delete restrict;

create function public.sales_currency_match() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  c char(3);
begin
  if new.order_id is not null then
    select currency into c from public.orders where id = new.order_id;
    if not found then
      raise exception 'order_not_found';
    end if;
    if c <> new.currency then
      raise exception 'currency_mismatch';
    end if;
  end if;
  if new.receivable_id is not null then
    select currency into c from public.receivables where id = new.receivable_id;
    if not found then
      raise exception 'receivable_not_found';
    end if;
    if c <> new.currency then
      raise exception 'currency_mismatch';
    end if;
  end if;
  return new;
end $$;

create function public.sales_physical_base_guard() returns trigger
language plpgsql as $$
begin
  if (new.fair_id is not null or new.pos_session_id is not null)
     and new.currency is distinct from public.money_base_currency() then
    raise exception 'currency_not_base';
  end if;
  return new;
end $$;

create function public.orders_physical_base_guard() returns trigger
language plpgsql as $$
begin
  if new.fair_id is not null and new.currency is distinct from public.money_base_currency() then
    raise exception 'currency_not_base';
  end if;
  return new;
end $$;

create function public.pos_order_deposits_base_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.orders where id = new.order_id and currency <> public.money_base_currency()) then
    raise exception 'currency_not_base';
  end if;
  return new;
end $$;

create trigger sales_a_currency_guard_trg
  before insert on public.sales
  for each row execute function public.money_currency_guard();
create trigger sales_b_currency_match_trg
  before insert on public.sales
  for each row execute function public.sales_currency_match();
create trigger sales_c_currency_match_upd_trg
  before update of receivable_id on public.sales
  for each row when (old.receivable_id is distinct from new.receivable_id and new.receivable_id is not null)
  execute function public.sales_currency_match();
create trigger sales_currency_immutable_trg
  before update on public.sales
  for each row when (old.currency is distinct from new.currency)
  execute function public.money_currency_immutable();
create trigger sales_physical_base_trg
  before insert or update of currency, fair_id, pos_session_id on public.sales
  for each row execute function public.sales_physical_base_guard();
create trigger orders_physical_base_trg
  before insert or update of fair_id on public.orders
  for each row execute function public.orders_physical_base_guard();
create trigger pos_order_deposits_base_trg
  before insert on public.pos_order_deposits
  for each row execute function public.pos_order_deposits_base_guard();

revoke truncate on public.sales from public, anon, authenticated, service_role;

create or replace function public.receivables_currency_match() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  c char(3);
begin
  if new.order_id is not null then
    select currency into c from public.orders where id = new.order_id;
    if not found then
      raise exception 'order_not_found';
    end if;
    if c <> new.currency then
      raise exception 'currency_mismatch';
    end if;
  end if;
  if new.sale_id is not null then
    select currency into c from public.sales where id = new.sale_id;
    if not found then
      raise exception 'sale_not_found';
    end if;
    if c <> new.currency then
      raise exception 'currency_mismatch';
    end if;
  end if;
  return new;
end $$;

create trigger receivables_d_currency_match_sale_trg
  before update of sale_id on public.receivables
  for each row when (old.sale_id is distinct from new.sale_id and new.sale_id is not null)
  execute function public.receivables_currency_match();

-- Writers carry the currency ---------------------------------------------------------------------------------------

create or replace function public.receivable_create(
  p_order uuid, p_sale uuid, p_customer uuid, p_base bigint, p_deposit bigint, p_due date
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  rid uuid;
  dep bigint := least(coalesce(p_deposit, 0), p_base);
  cur char(3);
begin
  if p_order is not null then
    select currency into cur from public.orders where id = p_order;
  elsif p_sale is not null then
    select currency into cur from public.sales where id = p_sale;
  end if;

  insert into public.receivables (order_id, sale_id, customer_id, base_cents, currency)
  values (p_order, p_sale, p_customer, p_base, coalesce(cur, public.money_base_currency()))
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

-- Body of 20261204000100 plus the receivable currency on the inserted receipts.
create or replace function public.payments_record(p_receivable uuid, p_lines jsonb, p_idem text) returns uuid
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
  if public.payment_receivable_money_open(p_receivable) then
    raise exception 'payment_manual_blocked_exception';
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
       reference, batch_id, idempotency_key, recorded_by, currency)
    values (p_receivable, 'receipt', method, amount, amount, eff, tendered,
            nullif(left(btrim(coalesce(line ->> 'reference', '')), 120), ''),
            batch, case when p_idem is not null then p_idem || ':' || n end, auth.uid(), r.currency);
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

-- Body of 20261204000100 plus the receivable currency on the inserted refund.
create or replace function public.refund_payment(
  p_receivable uuid, p_amount bigint, p_method text, p_date date, p_reason text, p_original uuid, p_idem text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  pid uuid;
  orig public.payments;
  refunded bigint;
  open_gateway bigint;
  manual_net bigint;
  rcur char(3);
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

  select currency into rcur from public.receivables where id = p_receivable for update;
  if not found then
    raise exception 'receivable_not_found';
  end if;
  if p_idem is not null then
    select id into pid from public.payments where idempotency_key = p_idem;
    if found then
      return pid;
    end if;
  end if;
  if public.payment_receivable_money_open(p_receivable) then
    raise exception 'receivable_money_exception_open';
  end if;

  select coalesce(sum(f.amount_cents), 0) into open_gateway from public.payment_refunds f
   where f.receivable_id = p_receivable
     and (f.state in ('requested', 'pending') or (f.state = 'succeeded' and f.payment_id is null));
  if p_amount > greatest(public.receivable_received(p_receivable) - public.receivable_due(p_receivable), 0) - open_gateway then
    raise exception 'refund_exceeds';
  end if;

  if exists (select 1 from public.payment_disputes d join public.payments dp on dp.id = d.payment_id
              where dp.receivable_id = p_receivable and d.state in ('needs_response', 'under_review', 'lost')) then
    raise exception 'refund_blocked_dispute';
  end if;

  if p_original is not null then
    select * into orig from public.payments where id = p_original;
    if not found or orig.kind <> 'receipt' or orig.receivable_id <> p_receivable
       or exists (select 1 from public.payments x where x.kind = 'reversal' and x.original_id = orig.id) then
      raise exception 'refund_original_invalid';
    end if;
    if orig.source = 'gateway' then
      raise exception 'gateway_payment_manual_blocked';
    end if;
    select coalesce(sum(x.amount_cents), 0) into refunded from public.payments x
     where x.kind = 'refund' and x.original_id = orig.id
       and not exists (select 1 from public.payments y where y.kind = 'reversal' and y.original_id = x.id);
    if p_amount > orig.amount_cents - refunded then
      raise exception 'refund_exceeds';
    end if;
  end if;

  select coalesce(sum(m.effect_cents), 0) into manual_net from public.payments m
   where m.receivable_id = p_receivable and m.source = 'manual';
  if p_amount > manual_net then
    raise exception 'gateway_payment_manual_blocked';
  end if;

  insert into public.payments
    (receivable_id, kind, method, amount_cents, effect_cents, effective_date, reason, original_id,
     batch_id, idempotency_key, recorded_by, currency)
  values (p_receivable, 'refund', p_method, p_amount, -p_amount, eff, left(btrim(p_reason), 300), p_original,
          gen_random_uuid(), p_idem, auth.uid(), rcur)
  returning id into pid;
  return pid;
end $$;

-- Body of 20261204000100 plus the currency of the original on the reversal.
create or replace function public.reverse_payment(p_payment uuid, p_reason text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  orig public.payments;
  pid uuid;
  manual_net bigint;
  open_gateway bigint;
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
  if orig.source = 'gateway' then
    raise exception 'gateway_payment_manual_blocked';
  end if;
  perform 1 from public.receivables where id = orig.receivable_id for update;
  if exists (select 1 from public.payments x where x.kind = 'reversal' and x.original_id = orig.id) then
    raise exception 'already_reversed';
  end if;
  if public.payment_receivable_money_open(orig.receivable_id) then
    raise exception 'receivable_money_exception_open';
  end if;
  if orig.kind = 'receipt' then
    if public.receivable_received(orig.receivable_id) - orig.amount_cents < 0 then
      raise exception 'reverse_blocked';
    end if;
    select coalesce(sum(m.effect_cents), 0) into manual_net from public.payments m
     where m.receivable_id = orig.receivable_id and m.source = 'manual';
    if manual_net - orig.amount_cents < 0 then
      raise exception 'reverse_blocked';
    end if;
    if exists (select 1 from public.payments x
                where x.kind = 'refund' and x.original_id = orig.id
                  and not exists (select 1 from public.payments y where y.kind = 'reversal' and y.original_id = x.id)) then
      raise exception 'reverse_blocked';
    end if;
    select coalesce(sum(f.amount_cents), 0) into open_gateway from public.payment_refunds f
     where f.receivable_id = orig.receivable_id
       and (f.state in ('requested', 'pending') or (f.state = 'succeeded' and f.payment_id is null));
    if open_gateway > 0
       and open_gateway > greatest(public.receivable_received(orig.receivable_id) - orig.amount_cents
                                   - public.receivable_due(orig.receivable_id), 0) then
      raise exception 'reverse_blocked';
    end if;
  end if;

  insert into public.payments
    (receivable_id, kind, method, amount_cents, effect_cents, effective_date, reason, original_id, batch_id,
     recorded_by, currency)
  values (orig.receivable_id, 'reversal', orig.method, orig.amount_cents, -orig.effect_cents, current_date,
          left(btrim(p_reason), 300), orig.id, gen_random_uuid(), auth.uid(), orig.currency)
  returning id into pid;
  return pid;
end $$;

-- Body of 20261005001300_fairs.sql plus the sale currency and the order charges (only when something was delivered).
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
  tax bigint := 0;
  shipping bigint := 0;
begin
  if new.status <> 'completed' or old.status = 'completed' or exists (select 1 from public.sales where order_id = new.id) then
    return new;
  end if;

  select id into rid from public.receivables where order_id = new.id;
  insert into public.sales (order_id, customer_id, channel, fair_id, sale_date, receivable_id, idempotency_key, currency)
  values (new.id, new.customer_id, new.channel, new.fair_id, current_date, rid, 'order:' || new.id, new.currency)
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

  if n > 0 then
    select coalesce(sum(amount_cents) filter (where kind <> 'shipping'), 0),
           coalesce(sum(amount_cents) filter (where kind = 'shipping'), 0)
      into tax, shipping
      from public.order_charges where order_id = new.id;
  end if;

  update public.sales
     set subtotal_cents = total + disc, discount_cents = disc, shipping_cents = shipping,
         tax_cents = tax, total_cents = total + shipping + tax
   where id = sid;

  if rid is null then
    rid := public.receivable_create(new.id, sid, new.customer_id, total + shipping + tax, 0, new.due_date);
    update public.sales set receivable_id = rid where id = sid;
  else
    update public.receivables set sale_id = sid where id = rid;
    perform public.receivable_set_due(rid, total + shipping + tax, 'Venda gerada pela encomenda', 'sale', sid);
  end if;

  perform public.sale_cost_snapshot(sid);
  return new;
end $$;

-- Views expose the currency (appended last: existing columns keep their position) -----------------------------------

create or replace view public.installment_calc as
  select i.id, i.receivable_id, i.position, i.label, i.amount_cents, i.due_date,
         least(i.amount_cents, greatest(
           coalesce((select sum(p.effect_cents) from public.payments p where p.receivable_id = i.receivable_id), 0)
           - (coalesce(sum(i.amount_cents) over (
               partition by i.receivable_id order by i.due_date, i.position
               rows between unbounded preceding and current row), 0) - i.amount_cents),
           0)) as paid_cents,
         (select r.currency from public.receivables r where r.id = i.receivable_id) as currency
    from public.payment_installments i;

create or replace view public.receivable_balances as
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
           where c.receivable_id = r.id and c.paid_cents < c.amount_cents) as next_due_date,
         r.currency
    from public.receivables r
    cross join lateral (
      select r.base_cents + coalesce((select sum(a.delta_cents) from public.receivable_adjustments a
                                       where a.receivable_id = r.id), 0) as due_cents) d
    cross join lateral (
      select coalesce(sum(x.effect_cents), 0) as received_cents from public.payments x
       where x.receivable_id = r.id) p
   where public.has_action('payments.view');

create or replace view public.receivable_overview as
  select b.receivable_id, b.order_id, b.sale_id, b.customer_id, b.due_cents, b.received_cents,
         b.to_collect_cents, b.to_refund_cents, b.status, b.overdue, b.next_due_date,
         o.number as order_number, s.number as sale_number, s.channel, c.name as customer_name,
         s.status as sale_status, b.currency
    from public.receivable_balances b
    left join public.orders o on o.id = b.order_id
    left join public.sales s on s.id = b.sale_id
    left join public.customers c on c.id = b.customer_id;

create or replace view public.sale_totals with (security_invoker = true) as
  select s.id as sale_id, s.total_cents,
         coalesce(sum(r.credit_cents), 0)::bigint as returned_cents,
         (s.total_cents - coalesce(sum(r.credit_cents), 0))::bigint as net_cents,
         s.currency, s.tax_cents
    from public.sales s
    left join public.sale_returns r on r.sale_id = s.id
   group by s.id;

-- Overdue alert: the amount carries the receivable currency instead of a fixed euro sign ---------------------------

create or replace function public.notify_scan_payments() returns void
language plpgsql security definer set search_path = public as $$
declare
  lead int;
  c record;
begin
  select coalesce(default_lead_days[1], 0) into lead from public.notification_kinds where kind = 'payment.overdue';

  for c in
    select ic.id, ic.receivable_id, ic.due_date, ic.amount_cents - ic.paid_cents as missing,
           r.currency, coalesce(cu.name, 'cliente por indicar') as customer
      from public.installment_calc ic
      join public.receivables r on r.id = ic.receivable_id
      left join public.customers cu on cu.id = r.customer_id
     where ic.paid_cents < ic.amount_cents and current_date - ic.due_date >= lead
  loop
    perform public.notify_users(
      'payment.overdue',
      'Pagamento em atraso',
      c.customer || ' — faltam ' || to_char(c.missing / 100.0, 'FM999990D00') || ' ' || c.currency
        || ' com vencimento a ' || to_char(c.due_date, 'DD/MM/YYYY') || '.',
      '/admin/payments', 'receivable', c.receivable_id,
      'payment.overdue:' || c.id || ':' || c.due_date
    );
  end loop;
end $$;

-- Quote snapshot and portal carry the currency (older quotes have no key: the app reads them as EUR) -----------------

create or replace function public.send_order_quote(p_order uuid, p_valid_days int, p_payment_notes text)
returns int
language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
  v int;
  days int := coalesce(p_valid_days, 7);
  snap jsonb;
  total bigint;
  notes text := nullif(left(btrim(coalesce(p_payment_notes, '')), 500), '');
begin
  if not (public.has_action('orders.share') and public.has_action('orders.view')
          and public.has_action('orders.update')) then
    raise exception 'forbidden';
  end if;
  if days < 1 or days > 60 then
    raise exception 'quote_invalid';
  end if;

  select * into o from public.orders where id = p_order for update;
  if not found then
    raise exception 'order_not_found';
  end if;
  if o.status <> 'draft' then
    raise exception 'order_not_draft';
  end if;
  if o.customer_id is null then
    raise exception 'customer_required';
  end if;
  if not exists (select 1 from public.order_items where order_id = p_order) then
    raise exception 'order_empty';
  end if;
  if exists (select 1 from public.order_items where order_id = p_order
              and quantity * unit_price_cents - discount_cents <= 0) then
    raise exception 'order_price_required';
  end if;

  select coalesce(sum(quantity * unit_price_cents - discount_cents), 0)
         + (select coalesce(sum(amount_cents), 0) from public.order_charges where order_id = p_order)
    into total
    from public.order_items where order_id = p_order;

  select jsonb_build_object(
           'lines', (select coalesce(jsonb_agg(jsonb_build_object(
                       'lineNo', i.line_no, 'name', i.product_name, 'description', i.description,
                       'quantity', i.quantity, 'unitPriceCents', i.unit_price_cents,
                       'discountCents', i.discount_cents,
                       'totalCents', i.quantity * i.unit_price_cents - i.discount_cents
                     ) order by i.line_no), '[]'::jsonb)
                     from public.order_items i where i.order_id = p_order),
           'charges', (select coalesce(jsonb_agg(jsonb_build_object('kind', ch.kind, 'amountCents', ch.amount_cents)
                                                  order by ch.kind), '[]'::jsonb)
                         from public.order_charges ch where ch.order_id = p_order),
           'totalCents', total,
           'currency', o.currency,
           'depositCents', o.deposit_cents,
           'dueDate', o.due_date,
           'paymentTerms', o.payment_terms,
           'deliveryMethod', o.delivery_method)
    into snap;

  update public.order_quotes
     set status = 'superseded'
   where order_id = p_order and status in ('sent', 'adjustments_requested', 'accepted', 'expired');

  select coalesce(max(version), 0) + 1 into v from public.order_quotes where order_id = p_order;
  insert into public.order_quotes (order_id, version, snapshot, valid_until, payment_notes)
  values (p_order, v, snap, now() + make_interval(days => days), notes);

  if not exists (select 1 from public.order_portal_links where order_id = p_order and status = 'active') then
    insert into public.order_portal_links (order_id) values (p_order);
  end if;

  insert into public.order_messages (order_id, number, author, kind, body, event_type)
  values (p_order, public.chat_next_number(p_order), 'system', 'event',
          'Orçamento enviado (versão ' || v || ').', 'quote_sent');
  perform public.order_log(p_order, 'quote_sent', o.status, o.status, 'Versão ' || v);
  return v;
end $$;

create or replace function public.resolve_order_portal(p_token text, p_record boolean default false)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  l public.order_portal_links;
  o public.orders;
  first_name text;
  lines jsonb;
  fulfil jsonb;
  money jsonb := null;
  agreed bigint;
  received bigint;
begin
  select * into l from public.order_portal_links where token = p_token;
  if not found or l.status <> 'active' or (l.expires_at is not null and l.expires_at <= now()) then
    return jsonb_build_object('state', 'unavailable');
  end if;

  select * into o from public.orders where id = l.order_id;
  if not found
     or (o.status = 'completed' and o.completed_at is not null
         and o.completed_at + interval '30 days' <= now())
     or (o.status = 'cancelled' and o.cancelled_at is not null
         and o.cancelled_at + interval '30 days' <= now()) then
    return jsonb_build_object('state', 'unavailable');
  end if;

  if p_record then
    update public.order_portal_links set last_accessed_at = now() where id = l.id;
    insert into public.order_portal_events (link_id, type) values (l.id, 'viewed');
  end if;

  select split_part(btrim(c.name), ' ', 1) into first_name
    from public.customers c where c.id = o.customer_id;

  select coalesce(jsonb_agg(jsonb_build_object(
           'lineNo', i.line_no,
           'name', i.product_name,
           'description', i.description,
           'quantity', i.quantity - i.quantity_cancelled,
           'step', case
             when i.quantity_delivered > 0 and i.quantity_delivered >= i.quantity - i.quantity_cancelled
               then 'delivered'
             when i.quantity_shipped > 0 then 'delivering'
             when i.stage = 'pending' then 'received'
             else i.stage end,
           'totalCents', case when l.show_prices then
             round((i.quantity - i.quantity_cancelled)::numeric
                   * (i.quantity * i.unit_price_cents - i.discount_cents) / i.quantity)::bigint
             else null end
         ) order by i.line_no), '[]'::jsonb)
    into lines
    from public.order_items i
   where i.order_id = o.id and i.quantity > i.quantity_cancelled;

  select coalesce(jsonb_agg(jsonb_build_object(
           'method', f.method, 'shippedAt', f.shipped_at, 'tracking', f.tracking,
           'receivedAt', f.received_at) order by f.shipped_at desc), '[]'::jsonb)
    into fulfil
    from public.order_fulfillments f where f.order_id = o.id;

  if l.show_prices then
    select t.current_cents into agreed from public.order_totals t where t.order_id = o.id;
    select coalesce(b.received_cents, 0) into received
      from public.receivable_balances b where b.order_id = o.id;
    money := jsonb_build_object(
      'totalCents', coalesce(agreed, 0),
      'currency', o.currency,
      'charges', (select coalesce(jsonb_agg(jsonb_build_object('kind', ch.kind, 'amountCents', ch.amount_cents)
                                             order by ch.kind), '[]'::jsonb)
                    from public.order_charges ch where ch.order_id = o.id),
      'depositCents', o.deposit_cents,
      'receivedCents', coalesce(received, 0),
      'toCollectCents', greatest(coalesce(agreed, 0) - coalesce(received, 0), 0)
    );
  end if;

  return jsonb_build_object(
    'state', 'ok',
    'order', jsonb_build_object(
      'number', o.number,
      'status', o.status,
      'firstName', nullif(first_name, ''),
      'createdAt', o.created_at,
      'dueDate', o.due_date,
      'deliveryMethod', o.delivery_method,
      'lines', lines,
      'fulfillments', fulfil,
      'money', money
    )
  );
end $$;

-- Internal store-order creation --------------------------------------------------------------------------------------
-- Called only by shop_checkout_settle (L32), in its transaction. The order is born confirmed, prepaid, channel site,
-- external supply, no receivable and no confirm_order (V4/V6): the settle function creates the receivable.
-- Repeating the same p_idem returns the order already created (the payload of the replay is ignored).
-- p_items: [{variantId, quantity, unitPriceCents, discountCents?, sku?, name?, description?}]
-- p_charges: [{kind, amountCents, label}] (zero amounts are skipped)

create function public.shop_order_create(
  p_customer uuid, p_currency char(3), p_due date, p_address jsonb, p_items jsonb, p_charges jsonb,
  p_idem text, p_notes text default null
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
begin
  if char_length(btrim(coalesce(p_idem, ''))) not between 1 and 200 then
    raise exception 'shop_order_invalid';
  end if;
  select id into oid from public.orders where idempotency_key = p_idem;
  if found then
    return oid;
  end if;

  if p_customer is null then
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
       confirmed_at, notes, idempotency_key)
    values
      (p_customer, 'site', 'confirmed', p_due, 'shipping', p_address, 'prepaid', p_currency, now(),
       nullif(left(btrim(coalesce(p_notes, '')), 2000), ''), p_idem)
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

  perform public.order_log(oid, 'confirmed', null, 'confirmed', null);
  return oid;
end $$;

-- Grants -----------------------------------------------------------------------------------------------------------------

revoke all on function public.orders_prepaid_guard() from public, anon, authenticated, service_role;
revoke all on function public.order_charges_currency_match() from public, anon, authenticated, service_role;
revoke all on function public.order_charges_immutable() from public, anon, authenticated, service_role;
revoke all on function public.sales_currency_match() from public, anon, authenticated, service_role;
revoke all on function public.sales_physical_base_guard() from public, anon, authenticated, service_role;
revoke all on function public.orders_physical_base_guard() from public, anon, authenticated, service_role;
revoke all on function public.pos_order_deposits_base_guard() from public, anon, authenticated, service_role;
revoke all on function public.shop_order_create(uuid, character, date, jsonb, jsonb, jsonb, text, text)
  from public, anon, authenticated, service_role;
