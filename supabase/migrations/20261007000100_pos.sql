-- Point of sale: cash sessions. See docs/espacos/pdv.md (phases 0 and 1).
--
-- A session groups the sales made by one person in one period (a fair day, a counter day). The PDV is only an
-- interface: sales, payments and stock keep living in the ERP; the session just links sales to a cash drawer.
--
-- Error codes raised by the functions (mapped to Portuguese in the app):
--   forbidden, session_already_open, session_not_open, session_not_found, session_not_yours, session_closed,
--   amount_invalid, reason_required, cash_count_required, cash_note_required, channel_invalid, fair_required,
--   session_not_closed.
--
-- Rules kept by the database:
--   * One open session per person (partial unique index).
--   * expected cash = float + net cash payments of the session (the change is never kept) + supplies - withdrawals.
--   * Movements and closed sessions are immutable; a correction is a reopening (admin only) with a reason, logged.
--   * Sales only attach to an open session of the same person (or an administrator of sessions).

insert into public.actions (key, module, description, admin_only, requires) values
  ('pos.use', 'pos', 'Usar o ponto de venda e a própria caixa', false, '{sales.create,products.view}'),
  ('pos.manage_sessions', 'pos', 'Ver todas as sessões de caixa e reabri-las', false, '{pos.use}');

insert into public.role_actions (role_id, action_key)
select r.id, 'pos.use' from public.roles r where r.key = 'operator'
on conflict do nothing;

-- Tables --------------------------------------------------------------------------------------------------

create table public.pos_sessions (
  id                  uuid primary key default gen_random_uuid(),
  number              int generated always as identity,
  status              text not null default 'open' check (status in ('open', 'closed')),
  channel             text not null references public.sales_channels (key),
  fair_id             uuid references public.fairs (id) on delete restrict,
  device_label        text check (device_label is null or char_length(device_label) <= 60),
  opened_by           uuid not null default auth.uid(),
  opened_at           timestamptz not null default now(),
  opening_float_cents bigint not null default 0 check (opening_float_cents >= 0),
  blind_count         boolean not null default false,
  closed_by           uuid,
  closed_at           timestamptz,
  expected_cash_cents bigint,
  counted_cash_cents  bigint check (counted_cash_cents is null or counted_cash_cents >= 0),
  difference_cents    bigint,
  close_note          text check (close_note is null or char_length(close_note) <= 300),
  reopened_count      int not null default 0
);
create unique index pos_one_open_per_person on public.pos_sessions (opened_by) where status = 'open';
create index pos_sessions_opened_idx on public.pos_sessions (opened_at desc);
create index pos_sessions_fair_idx on public.pos_sessions (fair_id) where fair_id is not null;

create table public.pos_cash_movements (
  id           uuid primary key default gen_random_uuid(),
  session_id   uuid not null references public.pos_sessions (id) on delete restrict,
  kind         text not null check (kind in ('supply', 'withdrawal')),
  amount_cents bigint not null check (amount_cents > 0),
  reason       text not null check (reason = btrim(reason) and char_length(reason) between 1 and 200),
  created_at   timestamptz not null default now(),
  created_by   uuid not null default auth.uid()
);
create index pos_cash_movements_session_idx on public.pos_cash_movements (session_id);

create table public.pos_session_events (
  id         bigint generated always as identity primary key,
  session_id uuid not null references public.pos_sessions (id) on delete cascade,
  action     text not null,
  detail     text check (detail is null or char_length(detail) <= 500),
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);
create index pos_session_events_idx on public.pos_session_events (session_id, created_at);

create function public.pos_movements_immutable() returns trigger
language plpgsql as $$
begin
  raise exception 'session_closed';
end $$;

create trigger pos_cash_movements_immutable
  before update or delete on public.pos_cash_movements
  for each row execute function public.pos_movements_immutable();

alter table public.sales add column pos_session_id uuid references public.pos_sessions (id) on delete restrict;
create index sales_pos_session_idx on public.sales (pos_session_id) where pos_session_id is not null;

-- Row level security: reads only; every write goes through the functions below -------------------------------

alter table public.pos_sessions enable row level security;
alter table public.pos_cash_movements enable row level security;
alter table public.pos_session_events enable row level security;

create policy "read own or managed sessions" on public.pos_sessions for select
  using (public.has_action('pos.use') and (opened_by = auth.uid() or public.has_action('pos.manage_sessions')));
create policy "read movements of visible sessions" on public.pos_cash_movements for select
  using (exists (select 1 from public.pos_sessions s where s.id = session_id));
create policy "read events of visible sessions" on public.pos_session_events for select
  using (exists (select 1 from public.pos_sessions s where s.id = session_id));

-- Helpers -------------------------------------------------------------------------------------------------

-- Locks the session and checks that the caller may use it (the owner, or an administrator of sessions).
create function public.pos_lock(p_session uuid) returns public.pos_sessions
language plpgsql security definer set search_path = public as $$
declare
  s public.pos_sessions;
begin
  select * into s from public.pos_sessions where id = p_session for update;
  if not found then
    raise exception 'session_not_found';
  end if;
  if s.opened_by is distinct from auth.uid() and not public.has_action('pos.manage_sessions') then
    raise exception 'session_not_yours';
  end if;
  return s;
end $$;

create function public.pos_log(p_session uuid, p_action text, p_detail text) returns void
language sql security definer set search_path = public as $$
  insert into public.pos_session_events (session_id, action, detail) values (p_session, p_action, left(p_detail, 500))
$$;

-- Totals of a session, always computed (never kept in editable counters). Cash payments count from the opening
-- until the closing (or now) and only for sales of the session.
create function public.pos_session_totals(p_session uuid) returns table (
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

  -- Net effect by method (receipts minus refunds; reversals undo their original).
  select coalesce(jsonb_object_agg(m.method, m.net), '{}'::jsonb), coalesce(sum(m.net) filter (where m.method = 'cash'), 0)
    into by_method, cash
    from (select p.method, sum(p.effect_cents)::bigint as net
            from public.payments p
            join public.receivables r on r.id = p.receivable_id
            join public.sales sa on sa.id = r.sale_id
           where sa.pos_session_id = p_session
             and p.recorded_at >= s.opened_at
             and p.recorded_at <= coalesce(s.closed_at, now())
           group by p.method) m;

  cash_cents := cash;
  select coalesce(sum(amount_cents) filter (where kind = 'supply'), 0),
         coalesce(sum(amount_cents) filter (where kind = 'withdrawal'), 0)
    into supplies_cents, withdrawals_cents
    from public.pos_cash_movements where session_id = p_session;

  expected_cash_cents := s.opening_float_cents + cash_cents + supplies_cents - withdrawals_cents;
  return next;
end $$;

-- Commands ------------------------------------------------------------------------------------------------

create function public.pos_open_session(
  p_channel text, p_fair uuid, p_float_cents bigint, p_device text, p_blind boolean
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  sid uuid;
begin
  if not public.has_action('pos.use') then
    raise exception 'forbidden';
  end if;
  if coalesce(p_float_cents, -1) < 0 then
    raise exception 'amount_invalid';
  end if;
  if not exists (select 1 from public.sales_channels where key = p_channel and active) then
    raise exception 'channel_invalid';
  end if;
  if p_channel = 'fair' and p_fair is null then
    raise exception 'fair_required';
  end if;
  if p_fair is not null and not exists (select 1 from public.fairs where id = p_fair) then
    raise exception 'fair_required';
  end if;
  if exists (select 1 from public.pos_sessions where opened_by = auth.uid() and status = 'open') then
    raise exception 'session_already_open';
  end if;

  insert into public.pos_sessions (channel, fair_id, opening_float_cents, device_label, blind_count)
  values (p_channel, p_fair, p_float_cents, nullif(btrim(p_device), ''), coalesce(p_blind, false))
  returning id into sid;
  perform public.pos_log(sid, 'opened', 'Fundo de maneio ' || p_float_cents || ' cêntimos');
  return sid;
end $$;

create function public.pos_add_cash_movement(p_session uuid, p_kind text, p_amount_cents bigint, p_reason text)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  s public.pos_sessions;
  mid uuid;
begin
  if not public.has_action('pos.use') then
    raise exception 'forbidden';
  end if;
  s := public.pos_lock(p_session);
  if s.status <> 'open' then
    raise exception 'session_not_open';
  end if;
  if p_kind not in ('supply', 'withdrawal') or coalesce(p_amount_cents, 0) <= 0 then
    raise exception 'amount_invalid';
  end if;
  if nullif(btrim(p_reason), '') is null then
    raise exception 'reason_required';
  end if;
  insert into public.pos_cash_movements (session_id, kind, amount_cents, reason)
  values (p_session, p_kind, p_amount_cents, btrim(p_reason))
  returning id into mid;
  perform public.pos_log(p_session, p_kind, p_amount_cents || ' cêntimos: ' || btrim(p_reason));
  return mid;
end $$;

-- A difference above the threshold (2 euros) needs a note. The expected cash is kept at closing as a snapshot.
create function public.pos_close_session(p_session uuid, p_counted_cents bigint, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare
  s public.pos_sessions;
  expected bigint;
  diff bigint;
begin
  if not public.has_action('pos.use') then
    raise exception 'forbidden';
  end if;
  s := public.pos_lock(p_session);
  if s.status <> 'open' then
    raise exception 'session_not_open';
  end if;
  if p_counted_cents is null or p_counted_cents < 0 then
    raise exception 'cash_count_required';
  end if;

  select t.expected_cash_cents into expected from public.pos_session_totals(p_session) t;
  diff := p_counted_cents - expected;
  if abs(diff) > 200 and nullif(btrim(p_note), '') is null then
    raise exception 'cash_note_required';
  end if;

  update public.pos_sessions
     set status = 'closed', closed_by = auth.uid(), closed_at = now(), expected_cash_cents = expected,
         counted_cash_cents = p_counted_cents, difference_cents = diff,
         close_note = nullif(left(btrim(coalesce(p_note, '')), 300), '')
   where id = p_session;
  perform public.pos_log(p_session, 'closed',
    'Esperado ' || expected || ', contado ' || p_counted_cents || ', diferença ' || diff || ' cêntimos');
end $$;

create function public.pos_reopen_session(p_session uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare
  s public.pos_sessions;
begin
  if not public.has_action('pos.manage_sessions') then
    raise exception 'forbidden';
  end if;
  if nullif(btrim(p_reason), '') is null then
    raise exception 'reason_required';
  end if;
  s := public.pos_lock(p_session);
  if s.status <> 'closed' then
    raise exception 'session_not_closed';
  end if;
  if exists (select 1 from public.pos_sessions where opened_by = s.opened_by and status = 'open') then
    raise exception 'session_already_open';
  end if;
  -- Closing figures are cleared: they are recomputed (and kept again) at the next closing.
  update public.pos_sessions
     set status = 'open', closed_by = null, closed_at = null, expected_cash_cents = null,
         counted_cash_cents = null, difference_cents = null, close_note = null,
         reopened_count = reopened_count + 1
   where id = p_session;
  perform public.pos_log(p_session, 'reopened', btrim(p_reason));
end $$;

-- The ERP sale in one step, linked to the session. It only wraps create_sale (same transaction), so every rule of
-- direct sales keeps applying and repeating the same idempotency key returns the same sale.
create function public.pos_create_sale(
  p_session uuid,
  p_customer uuid,
  p_items jsonb,
  p_discount_cents int,
  p_discount_percent numeric,
  p_zero_reason text,
  p_payments jsonb,
  p_due date,
  p_idem text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  s public.pos_sessions;
  sid uuid;
  fair_name text;
begin
  if not public.has_action('pos.use') then
    raise exception 'forbidden';
  end if;
  s := public.pos_lock(p_session);
  if s.status <> 'open' then
    raise exception 'session_not_open';
  end if;

  if s.fair_id is not null then
    select name || coalesce(' ' || edition, '') into fair_name from public.fairs where id = s.fair_id;
  end if;

  sid := public.create_sale(
    s.channel, fair_name, p_customer, p_items, p_discount_cents, p_discount_percent, 0, p_zero_reason,
    p_payments, p_due, p_idem, s.fair_id);

  update public.sales set pos_session_id = p_session where id = sid and pos_session_id is null;
  return sid;
end $$;

-- Listing used by the PDV screens (own sessions; every session for administrators of sessions).
create function public.pos_sessions_list(p_limit int default 30) returns table (
  id uuid, number int, status text, channel text, fair_id uuid, fair_name text, opened_by uuid, opener_name text,
  opened_at timestamptz, closed_at timestamptz, opening_float_cents bigint, expected_cash_cents bigint,
  counted_cash_cents bigint, difference_cents bigint, sales_count int, sales_cents bigint, reopened_count int,
  blind_count boolean
)
language sql stable security definer set search_path = public as $$
  select s.id, s.number, s.status, s.channel, s.fair_id, f.name, s.opened_by,
         coalesce(nullif(p.name, ''), p.username), s.opened_at, s.closed_at, s.opening_float_cents,
         s.expected_cash_cents, s.counted_cash_cents, s.difference_cents,
         (select count(*)::int from public.sales x where x.pos_session_id = s.id and x.status = 'confirmed'),
         (select coalesce(sum(x.total_cents), 0) from public.sales x where x.pos_session_id = s.id and x.status = 'confirmed'),
         s.reopened_count, s.blind_count
    from public.pos_sessions s
    left join public.fairs f on f.id = s.fair_id
    left join public.profiles p on p.id = s.opened_by
   where public.has_action('pos.use') and (s.opened_by = auth.uid() or public.has_action('pos.manage_sessions'))
   order by s.opened_at desc
   limit greatest(1, least(coalesce(p_limit, 30), 100))
$$;

revoke all on function public.pos_lock(uuid) from public, anon, authenticated;
revoke all on function public.pos_log(uuid, text, text) from public, anon, authenticated;
revoke all on function public.pos_session_totals(uuid) from public, anon;
revoke all on function public.pos_open_session(text, uuid, bigint, text, boolean) from public, anon;
revoke all on function public.pos_add_cash_movement(uuid, text, bigint, text) from public, anon;
revoke all on function public.pos_close_session(uuid, bigint, text) from public, anon;
revoke all on function public.pos_reopen_session(uuid, text) from public, anon;
revoke all on function public.pos_create_sale(uuid, uuid, jsonb, int, numeric, text, jsonb, date, text) from public, anon;
revoke all on function public.pos_sessions_list(int) from public, anon;
grant execute on function public.pos_session_totals(uuid) to authenticated;
grant execute on function public.pos_open_session(text, uuid, bigint, text, boolean) to authenticated;
grant execute on function public.pos_add_cash_movement(uuid, text, bigint, text) to authenticated;
grant execute on function public.pos_close_session(uuid, bigint, text) to authenticated;
grant execute on function public.pos_reopen_session(uuid, text) to authenticated;
grant execute on function public.pos_create_sale(uuid, uuid, jsonb, int, numeric, text, jsonb, date, text) to authenticated;
grant execute on function public.pos_sessions_list(int) to authenticated;
