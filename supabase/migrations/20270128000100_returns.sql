-- L61 (T5.3, DI-17 D14/D35): returns (devolucao) and return_requests. Nothing here is executed against a database yet.
-- Staff only (no customer-side opening: the spec only says "customer or team"; default is staff, owner decision pending).
--   * return_policies(country_code, window_days): the withdrawal window per destination country, DATA with NO default and NO
--     legal advice. A country without a row cannot receive a return (return_window_unset). The value, the start of the count
--     (here: the delivered date of the POD shipment, else orders.completed_at) and the custom-goods exception are OWNER/JURIST
--     PENDING. return_policy_set(country, days, version): markets.configure; days null removes the row.
--   * return_requests (+ return_request_items, return_request_events): states requested -> approved | rejected -> received ->
--     refunded | closed (forward only, enforced by a guard trigger; terminal rows are frozen). Window, country, currency, line
--     values and the delivered date are SNAPSHOTS taken at opening. Custom lines are always refused (return_custom_excluded)
--     until the jurist confirms the country rule. One line cannot be returned beyond its quantity across live requests.
--   * Actions returns.view / returns.decide (new, NOT assigned to any role). Opening, decision, reception and closing are
--     authenticated functions guarded by has_action('returns.decide'); reads by RLS on returns.view. Version lock on every change.
--   * Refund ONLY through the existing gateway flow. return_refund_target(return, actor) (service_role) computes the amount
--     actually refundable now (remaining approved amount, capped by the first non-reversed gateway receipt), lowers the receivable
--     due by EXACTLY that amount (receivable_adjustments, source return_request; the refund guard only allows received - due) and
--     returns what payment_refund_request needs (key return:<id>:<n>, order currency). The due lowered for an attempt that never
--     produced a live/succeeded refund row (gateway failed before insert, failed/canceled refund) is restored by the next target call
--     or by close. A capped or partial refund keeps the return in received with a refund_partial event and the remainder can be
--     refunded by another attempt; refunded only when the sum of succeeded refunds of the key family reaches the approved amount,
--     by trigger on payment_refunds (webhook truth, never the browser; payments are never edited). return_request_refund_link
--     only links (refund_id changes only from a failed/canceled refund, enforced by the guard) and never starts a refund.
--     Close is refused (return_refund_open) while a family refund is requested/pending/succeeded (linked or not), while a gateway
--     refund ledger row not tied to any payment_refunds row exists on the receivable (gap: also blocks for unrelated refunds), or
--     while a money exception is open; otherwise it restores the lowered due. Only the first receipt is refunded.
--   * Money: integer cents, explicit currency. Gelato cost already incurred (pod_orders.billed_cents) is NOT recovered here: it stays
--     a production cost in the margin panels; no loss account is invented. Return shipping bearer (brand|customer) is only recorded.
--   * No stock movement (DI-18: POD lines are external; stock returns are an owner decision).
--   * Locks: orders, then receivables, then return_requests (so the settle trigger, which holds the receivable, cannot deadlock).
-- Error codes (new): return_policy_invalid, return_window_unset, return_window_expired, return_not_delivered, return_country_missing,
--   return_order_invalid, return_items_invalid, return_custom_excluded, return_quantity_exceeds, return_not_found, return_state_invalid,
--   return_record_immutable, return_reason_invalid, return_decision_invalid, return_refund_exceeds_lines, return_refund_not_ready,
--   return_refund_nothing, return_refund_actor_invalid, return_refund_mismatch, return_refund_open;
--   existing: forbidden, version_conflict, order_not_found, receivable_not_found, shop_record_immutable.

insert into public.actions (key, module, description, admin_only, requires) values
  ('returns.view', 'returns', 'Ver as devoluções e os prazos por país', false, '{orders.view}'),
  ('returns.decide', 'returns', 'Abrir, aprovar, recusar, receber e encerrar devoluções e pedir o reembolso',
   false, '{returns.view,orders.view}')
on conflict (key) do nothing;

create table public.return_policies (
  country_code char(2) primary key references public.markets (country_code) on delete restrict,
  window_days  int not null constraint return_policies_window_check check (window_days between 1 and 365),
  version      int not null default 1,
  updated_at   timestamptz not null default now(),
  updated_by   uuid
);

create table public.return_requests (
  id                   uuid primary key default gen_random_uuid(),
  order_id             uuid not null references public.orders (id) on delete restrict,
  country              char(2) not null constraint return_requests_country_check check (country ~ '^[A-Z]{2}$'),
  currency             char(3) not null references public.currencies (code) on delete restrict,
  reason               text not null constraint return_requests_reason_check check (char_length(reason) between 3 and 300),
  state                text not null default 'requested' constraint return_requests_state_check
                         check (state in ('requested', 'approved', 'rejected', 'received', 'refunded', 'closed')),
  window_days          int not null constraint return_requests_window_check check (window_days between 1 and 365),
  delivered_at         timestamptz not null,
  lines_cents          bigint not null constraint return_requests_lines_check check (lines_cents > 0),
  requested_at         timestamptz not null default now(),
  requested_by         uuid,
  decided_at           timestamptz,
  decided_by           uuid,
  decision_note        text constraint return_requests_note_check
                         check (decision_note is null or char_length(decision_note) between 3 and 300),
  shipping_cost_bearer text constraint return_requests_bearer_check
                         check (shipping_cost_bearer is null or shipping_cost_bearer in ('brand', 'customer')),
  refund_cents         bigint constraint return_requests_refund_check check (refund_cents is null or refund_cents > 0),
  received_at          timestamptz,
  received_by          uuid,
  refund_id            uuid references public.payment_refunds (id) on delete restrict,
  closed_at            timestamptz,
  closed_by            uuid,
  version              int not null default 1,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  constraint return_requests_refund_within_lines check (refund_cents is null or refund_cents <= lines_cents),
  constraint return_requests_shape_check check (
    (state = 'requested' and decided_by is null and refund_cents is null and received_at is null
       and closed_at is null and refund_id is null)
    or (state = 'approved' and decided_by is not null and shipping_cost_bearer is not null and refund_cents is not null
       and received_at is null and closed_at is null and refund_id is null)
    or (state = 'rejected' and decided_by is not null and decision_note is not null and received_at is null
       and closed_at is null and refund_id is null)
    or (state = 'received' and refund_cents is not null and received_at is not null and closed_at is null)
    or (state = 'refunded' and refund_id is not null and received_at is not null and closed_at is null)
    or (state = 'closed' and closed_at is not null))
);
create index return_requests_order_idx on public.return_requests (order_id);
create index return_requests_state_idx on public.return_requests (state, requested_at);
create unique index return_requests_refund_uniq on public.return_requests (refund_id) where refund_id is not null;

create table public.return_request_items (
  id            uuid primary key default gen_random_uuid(),
  return_id     uuid not null references public.return_requests (id) on delete restrict,
  order_item_id uuid not null references public.order_items (id) on delete restrict,
  quantity      int not null constraint return_request_items_quantity_check check (quantity > 0),
  value_cents   bigint not null constraint return_request_items_value_check check (value_cents >= 0),
  created_at    timestamptz not null default now(),
  constraint return_request_items_uniq unique (return_id, order_item_id)
);
create index return_request_items_item_idx on public.return_request_items (order_item_id);

create table public.return_request_events (
  id         bigint generated always as identity primary key,
  return_id  uuid not null references public.return_requests (id) on delete restrict,
  action     text not null constraint return_request_events_action_check check (char_length(action) between 1 and 60),
  from_state text,
  to_state   text,
  actor_id   uuid,
  note       text constraint return_request_events_note_check check (note is null or char_length(note) <= 300),
  created_at timestamptz not null default now()
);
create index return_request_events_return_idx on public.return_request_events (return_id, id);

create function public.return_requests_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  mutable text[] := array['state', 'decided_at', 'decided_by', 'decision_note', 'shipping_cost_bearer', 'refund_cents',
                          'received_at', 'received_by', 'refund_id', 'closed_at', 'closed_by', 'version', 'updated_at'];
  allowed boolean;
begin
  if tg_op = 'INSERT' then
    if new.state <> 'requested' or new.decided_by is not null or new.refund_id is not null or new.refund_cents is not null then
      raise exception 'return_state_invalid';
    end if;
    new.version := 1;
    new.requested_at := now();
    new.created_at := new.requested_at;
    new.updated_at := new.requested_at;
    return new;
  end if;

  if old.state in ('refunded', 'closed') or (to_jsonb(new) - mutable) is distinct from (to_jsonb(old) - mutable) then
    raise exception 'return_record_immutable';
  end if;
  allowed := case old.state
    when 'requested' then new.state in ('requested', 'approved', 'rejected')
    when 'approved' then new.state in ('approved', 'received', 'closed')
    when 'rejected' then new.state in ('rejected', 'closed')
    when 'received' then new.state in ('received', 'refunded', 'closed')
    else false
  end;
  if not allowed then
    raise exception 'return_state_invalid';
  end if;
  if old.decided_by is not null
     and (new.decided_by, new.decided_at, new.decision_note, new.shipping_cost_bearer, new.refund_cents)
         is distinct from (old.decided_by, old.decided_at, old.decision_note, old.shipping_cost_bearer, old.refund_cents) then
    raise exception 'return_record_immutable';
  end if;
  if old.received_at is not null and (new.received_at, new.received_by) is distinct from (old.received_at, old.received_by) then
    raise exception 'return_record_immutable';
  end if;
  if old.refund_id is not null and new.refund_id is distinct from old.refund_id
     and (old.state <> 'received' or not exists (
            select 1 from public.payment_refunds z where z.id = old.refund_id and z.state in ('failed', 'canceled'))) then
    raise exception 'return_record_immutable';
  end if;
  if new.version <> old.version + 1 and (to_jsonb(new) is distinct from to_jsonb(old)) then
    raise exception 'return_state_invalid';
  end if;
  new.updated_at := now();
  return new;
end $$;

create trigger return_requests_guard_trg
  before insert or update on public.return_requests for each row execute function public.return_requests_guard();
create trigger return_requests_no_delete_trg
  before delete on public.return_requests for each row execute function public.shop_block_change();
create trigger return_requests_no_truncate_trg
  before truncate on public.return_requests for each statement execute function public.shop_block_change();
create trigger return_request_items_no_change_trg
  before update or delete on public.return_request_items for each row execute function public.shop_block_change();
create trigger return_request_items_no_truncate_trg
  before truncate on public.return_request_items for each statement execute function public.shop_block_change();
create trigger return_request_events_no_change_trg
  before update or delete on public.return_request_events for each row execute function public.shop_block_change();
create trigger return_request_events_no_truncate_trg
  before truncate on public.return_request_events for each statement execute function public.shop_block_change();

alter table public.return_policies enable row level security;
alter table public.return_requests enable row level security;
alter table public.return_request_items enable row level security;
alter table public.return_request_events enable row level security;

create policy "read return policies" on public.return_policies for select to authenticated
  using (public.has_action('returns.view') or public.has_action('markets.view'));
create policy "read return requests" on public.return_requests for select to authenticated
  using (public.has_action('returns.view'));
create policy "read return request items" on public.return_request_items for select to authenticated
  using (public.has_action('returns.view'));
create policy "read return request events" on public.return_request_events for select to authenticated
  using (public.has_action('returns.view'));

revoke all on table public.return_policies, public.return_requests, public.return_request_items, public.return_request_events
  from public, anon, authenticated, service_role;
grant select on table public.return_policies, public.return_requests, public.return_request_items,
  public.return_request_events to authenticated;

create function public.return_event(p_return uuid, p_action text, p_from text, p_to text, p_actor uuid, p_note text)
returns void
language sql security definer set search_path = public, pg_temp as $$
  insert into public.return_request_events (return_id, action, from_state, to_state, actor_id, note)
  values (p_return, p_action, p_from, p_to, p_actor, left(p_note, 300))
$$;

create function public.return_applied_cents(p_receivable uuid, p_return uuid) returns bigint
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(-sum(a.delta_cents), 0)::bigint from public.receivable_adjustments a
   where a.receivable_id = p_receivable and a.source_type = 'return_request' and a.source_id = p_return
$$;

create function public.return_policy_set(p_country text, p_days int, p_version int) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_country text := upper(btrim(coalesce(p_country, '')));
  cur public.return_policies;
begin
  if not public.has_action('markets.configure') then
    raise exception 'forbidden';
  end if;
  if v_country !~ '^[A-Z]{2}$' or (p_days is not null and p_days not between 1 and 365)
     or not exists (select 1 from public.markets m where m.country_code = v_country) then
    raise exception 'return_policy_invalid';
  end if;
  select * into cur from public.return_policies where country_code = v_country for update;
  if not found then
    if p_days is null then
      return 0;
    end if;
    if p_version is not null then
      raise exception 'version_conflict';
    end if;
    insert into public.return_policies (country_code, window_days, updated_by) values (v_country, p_days, auth.uid());
    return 1;
  end if;
  if p_version is distinct from cur.version then
    raise exception 'version_conflict';
  end if;
  if p_days is null then
    delete from public.return_policies where country_code = v_country;
    return 0;
  end if;
  update public.return_policies
     set window_days = p_days, version = version + 1, updated_at = now(), updated_by = auth.uid()
   where country_code = v_country;
  return cur.version + 1;
end $$;

create function public.return_request_open(p_order uuid, p_reason text, p_items jsonb) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_reason text := btrim(coalesce(p_reason, ''));
  o public.orders;
  v_country text;
  v_days int;
  v_delivered timestamptz;
  v_return uuid;
  v_total bigint := 0;
  v_line bigint;
  v_live int;
  v_ids uuid[] := '{}';
  v_qtys int[] := '{}';
  v_vals bigint[] := '{}';
  entry jsonb;
  it public.order_items;
  v_item uuid;
  v_qty int;
begin
  if not public.has_action('returns.decide') then
    raise exception 'forbidden';
  end if;
  if char_length(v_reason) not between 3 and 300 then
    raise exception 'return_reason_invalid';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 50 then
    raise exception 'return_items_invalid';
  end if;

  o := public.order_lock(p_order, null);
  if o.status = any (array['draft', 'cancelled']) then
    raise exception 'return_order_invalid';
  end if;
  v_country := upper(btrim(coalesce(case when jsonb_typeof(o.delivery_address) = 'object'
                                         then o.delivery_address ->> 'country' end, '')));
  if v_country !~ '^[A-Z]{2}$' then
    raise exception 'return_country_missing';
  end if;
  select window_days into v_days from public.return_policies where country_code = v_country;
  if not found then
    raise exception 'return_window_unset';
  end if;
  select coalesce(
           (select max(s.delivered_at) from public.pod_shipments s join public.pod_orders p on p.id = s.pod_order_id
             where p.order_id = o.id and s.state = 'delivered' and p.state not in ('superseded', 'canceled')),
           o.completed_at)
    into v_delivered;
  if v_delivered is null or v_delivered > now() then
    raise exception 'return_not_delivered';
  end if;
  if now() > v_delivered + make_interval(days => v_days) then
    raise exception 'return_window_expired';
  end if;

  for entry in select value from jsonb_array_elements(p_items) loop
    if jsonb_typeof(entry) <> 'object'
       or coalesce(entry ->> 'itemId', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       or coalesce(entry ->> 'quantity', '') !~ '^[0-9]{1,6}$' then
      raise exception 'return_items_invalid';
    end if;
    v_item := (entry ->> 'itemId')::uuid;
    v_qty := (entry ->> 'quantity')::int;
    if v_qty < 1 or v_item = any (v_ids) then
      raise exception 'return_items_invalid';
    end if;
    select * into it from public.order_items where id = v_item and order_id = o.id for update;
    if not found then
      raise exception 'return_items_invalid';
    end if;
    if it.offer <> 'authorial' then
      raise exception 'return_custom_excluded';
    end if;
    select coalesce(sum(x.quantity), 0) into v_live
      from public.return_request_items x join public.return_requests q on q.id = x.return_id
     where x.order_item_id = it.id and q.state not in ('rejected', 'closed');
    if v_qty + v_live > it.quantity - it.quantity_cancelled then
      raise exception 'return_quantity_exceeds';
    end if;
    v_line := ((it.unit_price_cents::bigint * it.quantity - it.discount_cents) * v_qty) / it.quantity;
    v_ids := v_ids || v_item;
    v_qtys := v_qtys || v_qty;
    v_vals := v_vals || v_line;
    v_total := v_total + v_line;
  end loop;
  if v_total <= 0 then
    raise exception 'return_items_invalid';
  end if;

  insert into public.return_requests (order_id, country, currency, reason, window_days, delivered_at, lines_cents, requested_by)
  values (o.id, v_country, o.currency, v_reason, v_days, v_delivered, v_total, auth.uid())
  returning id into v_return;
  insert into public.return_request_items (return_id, order_item_id, quantity, value_cents)
  select v_return, t.item, t.qty, t.val from unnest(v_ids, v_qtys, v_vals) as t(item, qty, val);

  perform public.return_event(v_return, 'opened', null, 'requested', auth.uid(), v_reason);
  perform public.order_log(o.id, 'return_requested', o.status, o.status, 'Devolução ' || v_return::text);
  return v_return;
end $$;

create function public.return_request_decide(
  p_id uuid, p_version int, p_approve boolean, p_note text, p_bearer text, p_refund_cents bigint
) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_order uuid;
  q public.return_requests;
  v_refund bigint;
begin
  if not public.has_action('returns.decide') then
    raise exception 'forbidden';
  end if;
  if p_approve is null or p_version is null then
    raise exception 'return_decision_invalid';
  end if;
  select order_id into v_order from public.return_requests where id = p_id;
  if not found then
    raise exception 'return_not_found';
  end if;
  perform public.order_lock(v_order, null);
  select * into q from public.return_requests where id = p_id for update;
  if q.version <> p_version then
    raise exception 'version_conflict';
  end if;
  if q.state <> 'requested' then
    raise exception 'return_state_invalid';
  end if;
  if v_note is not null and char_length(v_note) not between 3 and 300 then
    raise exception 'return_decision_invalid';
  end if;

  if p_approve then
    if p_bearer is null or p_bearer <> all (array['brand', 'customer']) then
      raise exception 'return_decision_invalid';
    end if;
    v_refund := coalesce(p_refund_cents, q.lines_cents);
    if v_refund < 1 or v_refund > q.lines_cents then
      raise exception 'return_refund_exceeds_lines';
    end if;
    update public.return_requests
       set state = 'approved', decided_at = now(), decided_by = auth.uid(), decision_note = v_note,
           shipping_cost_bearer = p_bearer, refund_cents = v_refund, version = version + 1
     where id = q.id;
  else
    if v_note is null then
      raise exception 'return_decision_invalid';
    end if;
    update public.return_requests
       set state = 'rejected', decided_at = now(), decided_by = auth.uid(), decision_note = v_note, version = version + 1
     where id = q.id;
  end if;
  perform public.return_event(q.id, case when p_approve then 'approved' else 'rejected' end, 'requested',
                              case when p_approve then 'approved' else 'rejected' end, auth.uid(), v_note);
  return q.version + 1;
end $$;

create function public.return_request_receive(p_id uuid, p_version int, p_note text) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_order uuid;
  q public.return_requests;
begin
  if not public.has_action('returns.decide') then
    raise exception 'forbidden';
  end if;
  if p_version is null or (v_note is not null and char_length(v_note) > 300) then
    raise exception 'return_decision_invalid';
  end if;
  select order_id into v_order from public.return_requests where id = p_id;
  if not found then
    raise exception 'return_not_found';
  end if;
  perform public.order_lock(v_order, null);
  select * into q from public.return_requests where id = p_id for update;
  if q.version <> p_version then
    raise exception 'version_conflict';
  end if;
  if q.state <> 'approved' then
    raise exception 'return_state_invalid';
  end if;
  update public.return_requests
     set state = 'received', received_at = now(), received_by = auth.uid(), version = version + 1
   where id = q.id;
  perform public.return_event(q.id, 'received', 'approved', 'received', auth.uid(), v_note);
  return q.version + 1;
end $$;

create function public.return_request_close(p_id uuid, p_version int, p_note text) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_order uuid;
  o public.orders;
  q public.return_requests;
  r public.receivables;
  v_applied bigint;
begin
  if not public.has_action('returns.decide') then
    raise exception 'forbidden';
  end if;
  if p_version is null or v_note is null or char_length(v_note) not between 3 and 300 then
    raise exception 'return_decision_invalid';
  end if;
  select order_id into v_order from public.return_requests where id = p_id;
  if not found then
    raise exception 'return_not_found';
  end if;
  o := public.order_lock(v_order, null);
  select * into r from public.receivables where order_id = o.id for update;
  select * into q from public.return_requests where id = p_id for update;
  if q.version <> p_version then
    raise exception 'version_conflict';
  end if;
  if q.state <> all (array['approved', 'rejected', 'received']) then
    raise exception 'return_state_invalid';
  end if;
  if r.id is not null then
    if exists (select 1 from public.payment_refunds f
                where f.receivable_id = r.id and f.idempotency_key like 'refund:return:' || q.id::text || ':%'
                  and f.state in ('requested', 'pending', 'succeeded'))
       or exists (select 1 from public.payments g
                   where g.receivable_id = r.id and g.kind = 'refund' and g.source = 'gateway'
                     and not exists (select 1 from public.payment_refunds x where x.payment_id = g.id))
       or public.payment_receivable_money_open(r.id) then
      raise exception 'return_refund_open';
    end if;
    v_applied := public.return_applied_cents(r.id, q.id);
    if v_applied > 0 then
      perform public.receivable_set_due(r.id, public.receivable_due(r.id) + v_applied,
                                        'Devolução encerrada sem reembolso', 'return_request', q.id);
    end if;
  end if;
  update public.return_requests
     set state = 'closed', closed_at = now(), closed_by = auth.uid(), version = version + 1
   where id = q.id;
  perform public.return_event(q.id, 'closed', q.state, 'closed', auth.uid(), v_note);
  return q.version + 1;
end $$;

create function public.return_refund_target(p_return uuid, p_actor uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_order uuid;
  o public.orders;
  q public.return_requests;
  r public.receivables;
  f public.payment_refunds;
  orig public.payments;
  v_prefix text;
  v_n int;
  v_due bigint;
  v_applied bigint;
  v_paid bigint;
  v_remaining bigint;
  v_open bigint;
  v_amount bigint;
  v_others int;
begin
  if not public.payment_actor_has_action(p_actor, 'returns.decide') then
    raise exception 'return_refund_actor_invalid';
  end if;
  select order_id into v_order from public.return_requests where id = p_return;
  if not found then
    raise exception 'return_not_found';
  end if;
  o := public.order_lock(v_order, null);
  select * into r from public.receivables where order_id = o.id for update;
  if not found then
    raise exception 'receivable_not_found';
  end if;
  select * into q from public.return_requests where id = p_return for update;
  if q.state <> 'received' then
    raise exception 'return_refund_not_ready';
  end if;
  if q.currency <> r.currency then
    raise exception 'return_refund_mismatch';
  end if;

  v_prefix := 'return:' || q.id::text || ':';
  select * into f from public.payment_refunds
   where idempotency_key like 'refund:' || v_prefix || '%' and state in ('requested', 'pending')
   order by created_at desc, id desc limit 1;
  if found then
    return jsonb_build_object(
      'receivable_id', f.receivable_id, 'original_payment_id', f.original_payment_id, 'amount_cents', f.amount_cents,
      'currency', f.currency, 'reason', f.reason, 'idempotency_key', substr(f.idempotency_key, 8), 'replay', true,
      'other_receipts', 0, 'capped', f.amount_cents < q.refund_cents);
  end if;
  select coalesce(sum(x.amount_cents), 0) into v_paid from public.payment_refunds x
   where x.idempotency_key like 'refund:' || v_prefix || '%' and x.state = 'succeeded';
  v_remaining := q.refund_cents - v_paid;
  if v_remaining <= 0 then
    raise exception 'return_refund_not_ready';
  end if;
  select count(*) + 1 into v_n from public.payment_refunds where idempotency_key like 'refund:' || v_prefix || '%';

  v_due := public.receivable_due(r.id);
  v_applied := public.return_applied_cents(r.id, q.id);
  if v_applied > v_paid then
    perform public.receivable_set_due(r.id, v_due + (v_applied - v_paid),
                                      'Devolução sem reembolso em andamento ' || o.number, 'return_request', q.id);
    v_due := v_due + (v_applied - v_paid);
  end if;

  select * into orig from public.payments g
   where g.receivable_id = r.id and g.kind = 'receipt' and g.source = 'gateway'
     and not exists (select 1 from public.payments z where z.kind = 'reversal' and z.original_id = g.id)
   order by g.recorded_at, g.id limit 1;
  if not found or orig.currency <> q.currency then
    raise exception 'return_refund_nothing';
  end if;
  select coalesce(sum(x.amount_cents), 0) into v_open from public.payment_refunds x
   where x.receivable_id = r.id
     and (x.state in ('requested', 'pending') or (x.state = 'succeeded' and x.payment_id is null));
  v_amount := least(
    v_remaining,
    orig.amount_cents
      - coalesce((select sum(x.amount_cents) from public.payments x
                   where x.kind = 'refund' and x.original_id = orig.id
                     and not exists (select 1 from public.payments y where y.kind = 'reversal' and y.original_id = x.id)), 0)
      - coalesce((select sum(x.amount_cents) from public.payment_refunds x
                   where x.original_payment_id = orig.id
                     and (x.state in ('requested', 'pending') or (x.state = 'succeeded' and x.payment_id is null))), 0));
  if v_amount <= 0 or public.receivable_received(r.id) - v_due - v_open < 0 then
    raise exception 'return_refund_nothing';
  end if;
  if v_due - v_amount < 0 then
    raise exception 'return_refund_exceeds_lines';
  end if;
  select count(*) into v_others from public.payments g
   where g.receivable_id = r.id and g.kind = 'receipt' and g.source = 'gateway' and g.id <> orig.id
     and not exists (select 1 from public.payments z where z.kind = 'reversal' and z.original_id = g.id);

  perform public.receivable_set_due(r.id, v_due - v_amount, 'Devolução ' || o.number, 'return_request', q.id);
  perform public.return_event(q.id, 'refund_requested', 'received', 'received', p_actor,
                              v_prefix || v_n::text || ' ' || v_amount::text || ' ' || orig.currency::text);
  return jsonb_build_object(
    'receivable_id', r.id, 'original_payment_id', orig.id, 'amount_cents', v_amount, 'currency', orig.currency,
    'reason', 'Devolução ' || o.number, 'idempotency_key', v_prefix || v_n::text, 'replay', false,
    'other_receipts', v_others, 'capped', v_amount < v_remaining);
end $$;

create function public.return_request_refund_link(p_return uuid, p_refund uuid, p_actor uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_order uuid;
  o public.orders;
  q public.return_requests;
  r public.receivables;
  f public.payment_refunds;
  old_f public.payment_refunds;
begin
  if not public.payment_actor_has_action(p_actor, 'returns.decide') then
    raise exception 'return_refund_actor_invalid';
  end if;
  select order_id into v_order from public.return_requests where id = p_return;
  if not found then
    raise exception 'return_not_found';
  end if;
  o := public.order_lock(v_order, null);
  select * into r from public.receivables where order_id = o.id for update;
  if not found then
    raise exception 'receivable_not_found';
  end if;
  select * into q from public.return_requests where id = p_return for update;
  select * into f from public.payment_refunds where id = p_refund;
  if not found or f.receivable_id <> r.id or f.currency <> q.currency
     or f.idempotency_key not like 'refund:return:' || q.id::text || ':%' then
    raise exception 'return_refund_mismatch';
  end if;
  if q.refund_id = f.id then
    return jsonb_build_object('state', q.state, 'refund_state', f.state, 'replay', true);
  end if;
  if q.state not in ('received', 'refunded') or f.state in ('failed', 'canceled') then
    raise exception 'return_refund_not_ready';
  end if;
  if exists (select 1 from public.payment_refunds x
              where x.idempotency_key like 'refund:return:' || q.id::text || ':%' and x.id <> f.id
                and x.state in ('requested', 'pending')) then
    raise exception 'return_refund_open';
  end if;
  if q.refund_id is not null then
    select * into old_f from public.payment_refunds where id = q.refund_id;
    if old_f.state in ('requested', 'pending') then
      raise exception 'return_refund_open';
    end if;
    if old_f.state = 'succeeded' then
      perform public.return_event(q.id, 'refund_linked_extra', q.state, q.state, p_actor, f.idempotency_key);
      return jsonb_build_object('state', q.state, 'refund_state', f.state, 'replay', false);
    end if;
  end if;
  update public.return_requests set refund_id = f.id, version = version + 1 where id = q.id;
  perform public.return_event(q.id, 'refund_linked', q.state, q.state, p_actor, f.idempotency_key);
  return jsonb_build_object('state', q.state, 'refund_state', f.state, 'replay', false);
end $$;

create function public.return_refund_settled() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  q public.return_requests;
  v_id uuid;
  v_paid bigint;
  v_text text;
begin
  if new.state <> 'succeeded' or old.state is not distinct from 'succeeded' then
    return new;
  end if;
  v_text := (regexp_match(new.idempotency_key,
    '^refund:return:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}):'))[1];
  if v_text is null then
    return new;
  end if;
  v_id := v_text::uuid;
  select * into q from public.return_requests where id = v_id and state = 'received' for update;
  if not found then
    return new;
  end if;
  select coalesce(sum(x.amount_cents), 0) into v_paid from public.payment_refunds x
   where x.idempotency_key like 'refund:return:' || v_text || ':%' and x.state = 'succeeded';
  if v_paid >= q.refund_cents then
    update public.return_requests
       set state = 'refunded', version = version + 1,
           refund_id = case when refund_id is null
                              or exists (select 1 from public.payment_refunds z
                                          where z.id = refund_id and z.state in ('failed', 'canceled'))
                            then new.id else refund_id end
     where id = q.id;
    perform public.return_event(q.id, 'refunded', 'received', 'refunded', null, new.id::text);
  else
    perform public.return_event(q.id, 'refund_partial', 'received', 'received', null,
                                'remaining ' || (q.refund_cents - v_paid)::text);
  end if;
  return new;
end $$;

create trigger payment_refunds_return_settled_trg
  after update of state on public.payment_refunds for each row execute function public.return_refund_settled();

revoke all on function public.return_requests_guard() from public, anon, authenticated, service_role;
revoke all on function public.return_event(uuid, text, text, text, uuid, text) from public, anon, authenticated, service_role;
revoke all on function public.return_applied_cents(uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function public.return_refund_settled() from public, anon, authenticated, service_role;
revoke all on function public.return_policy_set(text, int, int) from public, anon, service_role;
grant execute on function public.return_policy_set(text, int, int) to authenticated;
revoke all on function public.return_request_open(uuid, text, jsonb) from public, anon, service_role;
grant execute on function public.return_request_open(uuid, text, jsonb) to authenticated;
revoke all on function public.return_request_decide(uuid, int, boolean, text, text, bigint) from public, anon, service_role;
grant execute on function public.return_request_decide(uuid, int, boolean, text, text, bigint) to authenticated;
revoke all on function public.return_request_receive(uuid, int, text) from public, anon, service_role;
grant execute on function public.return_request_receive(uuid, int, text) to authenticated;
revoke all on function public.return_request_close(uuid, int, text) from public, anon, service_role;
grant execute on function public.return_request_close(uuid, int, text) to authenticated;
revoke all on function public.return_refund_target(uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.return_refund_target(uuid, uuid) to service_role;
revoke all on function public.return_request_refund_link(uuid, uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.return_request_refund_link(uuid, uuid, uuid) to service_role;
