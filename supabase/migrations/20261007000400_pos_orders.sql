-- Point of sale, phase 4: an order created from the cart (made-to-order or custom items, with a deposit).
-- See docs/espacos/pdv.md. The order, its confirmation and the deposit are one transaction; no stock leaves the shop:
-- stock lines are only reserved, exactly as when the order is confirmed in the ERP.
--
-- Error codes: those of create_order, confirm_order and register_payments, plus session_not_open,
-- session_not_found, session_not_yours and forbidden.

-- Deposits received at the counter, linked to the session so the cash drawer adds up. The idempotency key makes
-- repeating the same request return the same order.
create table public.pos_order_deposits (
  id              uuid primary key default gen_random_uuid(),
  session_id      uuid not null references public.pos_sessions (id) on delete restrict,
  order_id        uuid not null unique references public.orders (id) on delete restrict,
  batch_id        uuid,
  idempotency_key text not null unique,
  created_at      timestamptz not null default now(),
  created_by      uuid not null default auth.uid()
);
create index pos_order_deposits_session_idx on public.pos_order_deposits (session_id);

alter table public.pos_order_deposits enable row level security;
create policy "read deposits of visible sessions" on public.pos_order_deposits for select
  using (exists (select 1 from public.pos_sessions s where s.id = session_id));

-- Totals of a session now also count the deposits taken in it. Same shape as before.
create or replace function public.pos_session_totals(p_session uuid) returns table (
  sales_count int,
  sales_cents bigint,
  cash_cents bigint,
  supplies_cents bigint,
  withdrawals_cents bigint,
  expected_cash_cents bigint,
  by_method jsonb
)
language plpgsql stable security definer set search_path = public as $$
declare
  s public.pos_sessions;
  cash bigint;
begin
  if not public.has_action('pos.use') then
    raise exception 'forbidden';
  end if;
  select * into s from public.pos_sessions where id = p_session;
  if not found then
    raise exception 'session_not_found';
  end if;
  if s.opened_by is distinct from auth.uid() and not public.has_action('pos.manage_sessions') then
    raise exception 'session_not_yours';
  end if;

  select count(*)::int, coalesce(sum(x.total_cents), 0)
    into sales_count, sales_cents
    from public.sales x where x.pos_session_id = p_session and x.status = 'confirmed';

  -- Net effect by method: payments of the session's sales (between opening and closing) and the deposits of the
  -- orders created in it.
  select coalesce(jsonb_object_agg(m.method, m.net), '{}'::jsonb),
         coalesce(sum(m.net) filter (where m.method = 'cash'), 0)
    into by_method, cash
    from (select u.method, sum(u.effect_cents)::bigint as net
            from (
              select p.method, p.effect_cents
                from public.payments p
                join public.receivables r on r.id = p.receivable_id
                join public.sales sa on sa.id = r.sale_id
               where sa.pos_session_id = p_session
                 and p.recorded_at >= s.opened_at
                 and p.recorded_at <= coalesce(s.closed_at, now())
              union all
              select p.method, p.effect_cents
                from public.payments p
               where p.batch_id in (select d.batch_id from public.pos_order_deposits d
                                     where d.session_id = p_session and d.batch_id is not null)
            ) u
           group by u.method) m;

  cash_cents := cash;
  select coalesce(sum(amount_cents) filter (where kind = 'supply'), 0),
         coalesce(sum(amount_cents) filter (where kind = 'withdrawal'), 0)
    into supplies_cents, withdrawals_cents
    from public.pos_cash_movements where session_id = p_session;

  expected_cash_cents := s.opening_float_cents + cash_cents + supplies_cents - withdrawals_cents;
  return next;
end $$;

-- Order from the cart: draft, confirmation and deposit in one step.
create function public.pos_create_order(
  p_session uuid,
  p_customer uuid,
  p_due date,
  p_responsible uuid,
  p_notes text,
  p_delivery text,
  p_terms text,
  p_items jsonb,
  p_payments jsonb,
  p_idem text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  s public.pos_sessions;
  existing uuid;
  oid uuid;
  rid uuid;
  deposit bigint := 0;
  line jsonb;
  batch uuid;
  channel text;
begin
  if not (public.has_action('pos.use') and public.has_action('orders.create')) then
    raise exception 'forbidden';
  end if;
  if p_idem is null or char_length(p_idem) < 8 then
    raise exception 'payment_invalid';
  end if;

  select order_id into existing from public.pos_order_deposits where idempotency_key = p_idem;
  if found then
    return existing;
  end if;

  s := public.pos_lock(p_session);
  if s.status <> 'open' then
    raise exception 'session_not_open';
  end if;

  -- The deposit agreed with the customer is what is received now.
  for line in select * from jsonb_array_elements(coalesce(p_payments, '[]'::jsonb)) loop
    deposit := deposit + coalesce((line ->> 'amountCents')::bigint, 0);
  end loop;

  channel := case when s.channel in ('direct', 'fair', 'site', 'social', 'other') then s.channel else 'other' end;

  oid := public.create_order(
    p_customer, channel, p_due, p_responsible, 'normal', p_notes, coalesce(p_delivery, 'pickup'),
    deposit::int, p_terms, p_items);

  if s.fair_id is not null then
    update public.orders set fair_id = s.fair_id where id = oid;
  end if;

  perform public.confirm_order(oid, null);

  if deposit > 0 then
    select id into rid from public.receivables where order_id = oid;
    batch := public.register_payments(rid, p_payments, p_idem);
  end if;

  insert into public.pos_order_deposits (session_id, order_id, batch_id, idempotency_key)
  values (p_session, oid, batch, p_idem);
  perform public.pos_log(p_session, 'order', 'Encomenda criada a partir do carrinho');
  return oid;
end $$;

revoke all on function public.pos_session_totals(uuid) from public, anon;
revoke all on function public.pos_create_order(uuid, uuid, date, uuid, text, text, text, jsonb, jsonb, text) from public, anon;
grant execute on function public.pos_session_totals(uuid) to authenticated;
grant execute on function public.pos_create_order(uuid, uuid, date, uuid, text, text, text, jsonb, jsonb, text) to authenticated;
