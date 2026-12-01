-- L62 (T5.4, DI-17 D15/D35): reprint of a DELIVERED print-on-demand attempt, with the cost recorded. Nothing here is executed against a
-- database yet.
--   * A reprint is a human, audited decision for an attempt that ALREADY reached the customer (state delivered). It is NOT the L50
--     resend (a FAILED attempt the provider never saw): pod_resend_prepare and its rules are untouched. Shipped-but-not-delivered
--     attempts are refused (a late delivery event would hit a frozen row); that case stays an exception/owner decision.
--   * pod_orders.reason (initial | resend | reprint, default initial, frozen: not in the guard's mutable list). The guard sets it on
--     INSERT from the transaction-local flags (app.pod_reprint -> reprint, else attempt_no > 1 -> resend, else initial).
--   * pod_reprint_prepare(pod order, version, actor, reason code, cost bearer, note, confirmed): service_role only. Actor must be an
--     approved profile that is the system admin or holds pod.reprint AND pod.send (pod_send_claim re-checks pod.send). Locks orders
--     then pod_orders. Checks: confirmed (pod_reprint_unconfirmed), codes (pod_reprint_invalid), note 3..300 (pod_send_reason_required),
--     attempt is delivered (pod_reprint_not_allowed), version (version_conflict), per-order limit (pod_reprint_limit_reached), then
--     the SAME send gate (paid first, disputes, review hold, art, files, market; manual so a paused market passes) minus already_sent,
--     plus refund_exists (any refund requested/pending/succeeded) -> {status: blocked, blockers}. Otherwise the delivered attempt
--     becomes superseded (frozen) and pod_send_claim creates attempt n+1 (reference <number>-R<n>, manual, same recipient copy
--     rules as every send). The previous attempt is known to the provider (external id), so no provider search is required; the
--     claim fills resend_searched_reference/confirmed_previous_failed_* with the previous reference and the actor (existing columns,
--     required by pod_orders_resend_check for attempt > 1). One live attempt at a time stays enforced by pod_orders_active_uniq.
--   * pod_send_hard_blockers (create or replace, diffed against 20270127000100_custom_orders.sql): a COMPLETED order passes
--     order_not_open only while app.pod_reprint = 1 (set only by pod_reprint_prepare/preview). Everything else is unchanged.
--   * pod_orders_guard (create or replace, diffed against 20270120000100_pod_resend.sql): sets reason on INSERT and allows
--     delivered > superseded only with app.pod_reprint = 1 AND app.pod_resend = 1. No other change.
--   * pod_reprints: append-only record of each reprint (reason code production_defect | shipping_damage | wrong_item | other, cost
--     bearer gelato_claim | brand | customer, note, estimated cost from the latest cost quotes at request time, currency, actor).
--     The actual cost is the new attempt's billed_cents (write-once). No payments row, no receivable change, no revenue, no new
--     customer charge: a reprint is COST only. The L53 margin (ops_pod_attempts, ops_order_margin_rows, ops_panel_margin, replaced at the
--     end, diffed against 20270123000100) keeps the original delivered attempt's cost and its delivery date (revenue recognized once, at
--     the ORIGINAL delivery) and reports reprint cost in separate columns (reprint_cost_cents, reprint_attempts).
--     The cost bearer is only recorded (customer/brand/Gelato claim): no charge or claim is created automatically.
--   * Tracking/events for a reprint on a completed order: pod_shipment_record and pod_event_apply replaced (see the end of the file);
--     pod_cancel_refund_target refuses a reprint attempt. pod_orders.reason is backfilled (attempt_no > 1 -> resend) with the guard
--     trigger disabled inside this migration, then pod_orders_reason_attempt_check ties initial to attempt 1.
--   * pod_reprint_blockers also blocks dispute_lost and return_open (an L61 return still requested/approved/received). OWNER ITEMS: a
--     mixed order still in `delivering` stays refused (order_not_open); the claim reprints the WHOLE order, not only the defective
--     lines/quantities; the L61 return window ignores the superseded delivered attempt (falls back to completed_at).
--   * pod_reprint_settings.max_per_order (default 1, 0..10; 0 disables) caps reprints per order; pod_reprint_limit_set (shop.manage).
--   * pod_reprint_preview(order): read for the UI (pod.reprint + pod.view): eligibility, blockers, version, used/limit and estimate.
--   * Action pod.reprint (new, NOT assigned to any role). Locks: orders -> pod_orders -> pod_exceptions (read only).
-- Error codes (new; pod_cancel_refund_blocked already exists): pod_reprint_unconfirmed, pod_reprint_invalid, pod_reprint_not_allowed, pod_reprint_limit_reached,
--   pod_reprint_blocked, pod_reprint_limit_invalid; existing: pod_send_actor_invalid, pod_send_reason_required, pod_order_invalid,
--   version_conflict, forbidden, pod_state_invalid, pod_order_immutable, pod_send_blocked, pod_reference_invalid.

insert into public.actions (key, module, description, admin_only, requires) values
  ('pod.reprint', 'pod', 'Reimprimir na Gelato um pedido já entregue, registrando o motivo e quem paga o custo',
   false, '{pod.view,pod.send}')
on conflict (key) do nothing;

alter table public.pod_orders
  add column reason text not null default 'initial'
    constraint pod_orders_reason_check check (reason in ('initial', 'resend', 'reprint'));

alter table public.pod_orders disable trigger pod_orders_guard_trg;
update public.pod_orders set reason = 'resend' where attempt_no > 1;
alter table public.pod_orders enable trigger pod_orders_guard_trg;
alter table public.pod_orders
  add constraint pod_orders_reason_attempt_check check ((reason = 'initial') = (attempt_no = 1));

grant select (reason) on table public.pod_orders to authenticated;

create table public.pod_reprint_settings (
  singleton    boolean primary key default true check (singleton),
  max_per_order int not null default 1 constraint pod_reprint_settings_max_check check (max_per_order between 0 and 10),
  version      int not null default 1,
  updated_at   timestamptz not null default now(),
  updated_by   uuid
);
insert into public.pod_reprint_settings (singleton) values (true);

create table public.pod_reprints (
  id                   uuid primary key default gen_random_uuid(),
  order_id             uuid not null references public.orders (id) on delete restrict,
  pod_order_id         uuid not null,
  previous_pod_order_id uuid not null,
  reason_code          text not null constraint pod_reprints_reason_code_check
                         check (reason_code in ('production_defect', 'shipping_damage', 'wrong_item', 'other')),
  cost_bearer          text not null constraint pod_reprints_cost_bearer_check
                         check (cost_bearer in ('gelato_claim', 'brand', 'customer')),
  note                 text not null constraint pod_reprints_note_check check (char_length(note) between 3 and 300),
  estimated_cost_cents bigint constraint pod_reprints_estimate_check check (estimated_cost_cents is null or estimated_cost_cents >= 0),
  currency             char(3) not null references public.currencies (code) on delete restrict,
  requested_by         uuid not null references public.profiles (id) on delete restrict,
  created_at           timestamptz not null default now(),
  constraint pod_reprints_pod_order_fkey foreign key (pod_order_id, order_id)
    references public.pod_orders (id, order_id) on delete restrict,
  constraint pod_reprints_previous_fkey foreign key (previous_pod_order_id, order_id)
    references public.pod_orders (id, order_id) on delete restrict,
  constraint pod_reprints_pod_order_uniq unique (pod_order_id),
  constraint pod_reprints_previous_uniq unique (previous_pod_order_id),
  constraint pod_reprints_distinct_check check (pod_order_id <> previous_pod_order_id)
);
create index pod_reprints_order_idx on public.pod_reprints (order_id, created_at);

create trigger pod_reprint_settings_no_delete_trg
  before delete on public.pod_reprint_settings for each row execute function public.shop_block_change();
create trigger pod_reprint_settings_no_truncate_trg
  before truncate on public.pod_reprint_settings for each statement execute function public.shop_block_change();
create trigger pod_reprints_no_change_trg
  before update or delete on public.pod_reprints for each row execute function public.shop_block_change();
create trigger pod_reprints_no_truncate_trg
  before truncate on public.pod_reprints for each statement execute function public.shop_block_change();

alter table public.pod_reprint_settings enable row level security;
alter table public.pod_reprints enable row level security;

create policy "read pod reprint settings" on public.pod_reprint_settings for select to authenticated
  using (public.has_action('pod.view'));
create policy "read pod reprints" on public.pod_reprints for select to authenticated
  using (public.has_action('pod.view'));

revoke all on table public.pod_reprint_settings, public.pod_reprints from public, anon, authenticated, service_role;
grant select on table public.pod_reprint_settings, public.pod_reprints to authenticated;

create or replace function public.pod_send_hard_blockers(p_order uuid) returns text[]
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  o public.orders;
  r text[] := '{}';
  addr jsonb;
  country text;
  m_state text;
  v_reprint boolean := coalesce(current_setting('app.pod_reprint', true), '') = '1';
begin
  select * into o from public.orders where id = p_order;
  if not found then
    return array['order_not_found'];
  end if;

  if o.status <> all (array['confirmed', 'in_progress', 'ready'])
     and not (v_reprint and o.status = 'completed') then
    r := r || 'order_not_open'::text;
  end if;
  if not public.pod_order_paid(p_order) then
    r := r || 'no_payment'::text;
  end if;
  if exists (
       select 1 from public.payment_disputes d
         join public.payments p on p.id = d.payment_id
         join public.receivables rc on rc.id = p.receivable_id
        where rc.order_id = p_order and d.state in ('needs_response', 'under_review')) then
    r := r || 'payment_disputed'::text;
  end if;
  if exists (
       select 1 from public.payment_refunds pr
         join public.receivables rc on rc.id = pr.receivable_id
        where rc.order_id = p_order and pr.state in ('requested', 'pending')) then
    r := r || 'refund_pending'::text;
  end if;
  if exists (
       select 1 from public.payment_exceptions e
         join public.payment_sessions s on s.id = e.session_id
        where s.order_id = p_order and e.state = 'open')
     or exists (select 1 from public.pod_exceptions x where x.order_id = p_order and x.state = 'open') then
    r := r || 'review_hold'::text;
  end if;

  addr := case when jsonb_typeof(o.delivery_address) = 'object' then o.delivery_address else '{}'::jsonb end;
  country := upper(btrim(coalesce(addr ->> 'country', '')));
  if o.delivery_method <> 'shipping'
     or country !~ '^[A-Z]{2}$'
     or nullif(btrim(coalesce(addr ->> 'recipient', addr ->> 'name', '')), '') is null
     or nullif(btrim(coalesce(addr ->> 'line1', '')), '') is null
     or nullif(btrim(coalesce(addr ->> 'city', '')), '') is null
     or nullif(btrim(coalesce(addr ->> 'postalCode', '')), '') is null then
    r := r || 'address_incomplete'::text;
  end if;
  if country ~ '^[A-Z]{2}$' then
    select m.state into m_state from public.markets m where m.country_code = country;
    if m_state is null or m_state in ('closed', 'waitlist') then
      r := r || 'market_closed'::text;
    end if;
  end if;

  if exists (
       select 1 from public.order_items i
        where i.order_id = p_order and i.quantity - i.quantity_cancelled > 0
          and (i.art_approval or i.offer = 'custom') and not public.pod_art_approved(i.id)) then
    r := r || 'art_not_approved'::text;
  end if;
  return r;
end $$;

create or replace function public.pod_orders_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  o public.orders;
  prev public.pod_orders;
  v_retry boolean := coalesce(current_setting('app.pod_not_canceled', true), '') = '1';
  v_resend boolean := coalesce(current_setting('app.pod_resend', true), '') = '1';
  v_reprint boolean := coalesce(current_setting('app.pod_reprint', true), '') = '1';
  mutable text[] := array['state', 'external_id', 'last_error', 'blocked_reason', 'billed_cents', 'lease_expires_at',
                          'cancel_from_state', 'version', 'updated_at'];
  ranks text[] := array['pending', 'submitting', 'submitted', 'accepted', 'printed', 'shipped', 'delivered'];
  transitions text[] := array[
    'pending>submitting', 'pending>canceled',
    'submitting>submitted', 'submitting>accepted', 'submitting>printed', 'submitting>shipped', 'submitting>failed',
    'submitted>accepted', 'submitted>printed', 'submitted>shipped', 'submitted>delivered', 'submitted>failed',
    'submitted>cancel_requested', 'submitted>canceled',
    'accepted>printed', 'accepted>shipped', 'accepted>delivered', 'accepted>failed',
    'accepted>cancel_requested', 'accepted>canceled',
    'printed>shipped', 'printed>delivered', 'printed>failed', 'printed>canceled',
    'shipped>delivered',
    'failed>superseded', 'failed>canceled',
    'cancel_requested>accepted', 'cancel_requested>printed', 'cancel_requested>shipped',
    'cancel_requested>delivered', 'cancel_requested>failed', 'cancel_requested>canceled'
  ];
begin
  if tg_op = 'INSERT' then
    if new.state <> 'pending' or new.external_id is not null or new.billed_cents is not null or new.cancel_from_state is not null
       or new.lease_expires_at is not null or new.last_error is not null then
      raise exception 'pod_order_invalid';
    end if;
    select * into o from public.orders where id = new.order_id for share;
    if not found then
      raise exception 'pod_order_invalid';
    end if;
    perform 1 from public.receivables where order_id = new.order_id for share;
    if cardinality(public.pod_send_hard_blockers(new.order_id)) > 0 then
      raise exception 'pod_send_blocked';
    end if;
    if new.reference_id <> o.number || (case when new.attempt_no = 1 then '' else '-R' || new.attempt_no end) then
      raise exception 'pod_reference_invalid';
    end if;
    if exists (select 1 from public.pod_orders where order_id = new.order_id and attempt_no >= new.attempt_no) then
      raise exception 'pod_order_invalid';
    end if;
    if new.attempt_no > 1 and not v_resend then
      raise exception 'pod_order_invalid';
    end if;
    if new.attempt_no > 1 then
      select * into prev from public.pod_orders
       where order_id = new.order_id and attempt_no = new.attempt_no - 1 for update;
      if not found or prev.state <> 'superseded' then
        raise exception 'pod_order_invalid';
      end if;
    end if;
    new.reason := case when new.attempt_no > 1 and v_reprint then 'reprint'
                       when new.attempt_no > 1 then 'resend'
                       else 'initial' end;
    new.version := 1;
    new.created_at := now();
    new.updated_at := new.created_at;
    return new;
  end if;

  if old.state in ('canceled', 'superseded') then
    raise exception 'pod_order_immutable';
  end if;
  if new.state = 'cancel_requested' and old.state <> 'cancel_requested' then
    new.cancel_from_state := old.state;
  elsif v_retry and old.state = 'cancel_requested' and new.state = old.cancel_from_state and new.cancel_from_state is null then
    null;
  elsif new.cancel_from_state is distinct from old.cancel_from_state then
    raise exception 'pod_order_immutable';
  end if;
  if (to_jsonb(new) - mutable) is distinct from (to_jsonb(old) - mutable)
     or (old.external_id is not null and new.external_id is distinct from old.external_id)
     or (old.billed_cents is not null and new.billed_cents is distinct from old.billed_cents) then
    raise exception 'pod_order_immutable';
  end if;
  if old.state = 'failed' and new.state = 'superseded' and not v_resend then
    raise exception 'pod_state_invalid';
  end if;
  if new.state <> old.state and (old.state || '>' || new.state) <> all (transitions)
     and not (v_retry and old.state = 'cancel_requested' and new.state = old.cancel_from_state)
     and not (v_reprint and v_resend and old.state = 'delivered' and new.state = 'superseded') then
    raise exception 'pod_state_invalid';
  end if;
  if old.state = 'cancel_requested' and new.state <> old.state
     and array_position(ranks, new.state) < array_position(ranks, old.cancel_from_state) then
    raise exception 'pod_state_invalid';
  end if;
  if old.state = 'pending' and new.state = 'submitting' then
    perform 1 from public.orders where id = new.order_id for share;
    perform 1 from public.receivables where order_id = new.order_id for share;
    if cardinality(public.pod_send_hard_blockers(new.order_id)) > 0 then
      raise exception 'pod_send_blocked';
    end if;
  end if;
  if old.state = 'cancel_requested' and new.state in ('printed', 'shipped', 'delivered') then
    perform public.pod_cancel_refund_alert(old);
  end if;
  new.version := old.version + 1;
  new.updated_at := now();
  return new;
end $$;

create function public.pod_reprint_estimate(p_pod_order uuid) returns bigint
language sql stable security definer set search_path = public, pg_temp as $$
  select case
           when count(*) > 0 and count(*) = count(q.id) and bool_and(q.product_cents is not null)
                and bool_and(q.shipping_cents is not null)
                and count(distinct q.currency) = 1 and min(q.currency) = max(po.currency)
           then sum(q.product_cents::bigint * x.quantity) + max(q.shipping_cents)
         end
    from public.pod_orders po
    join public.pod_order_items x on x.pod_order_id = po.id
    join public.order_items oi on oi.id = x.order_item_id
    left join lateral (
      select pq.id, pq.currency, pq.product_cents, pq.shipping_cents
        from public.pod_cost_quotes pq
       where pq.variant_id = oi.variant_id and pq.provider = po.provider
         and pq.country_code = upper(btrim(po.ship_to ->> 'country'))
       order by pq.quoted_at desc, pq.id desc
       limit 1
    ) q on true
   where po.id = p_pod_order
$$;

create function public.pod_reprint_blockers(p_order uuid, p_note text) returns text[]
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_blockers text[];
begin
  perform set_config('app.pod_reprint', '1', true);
  select coalesce(array_agg(t.b order by t.ord), '{}') into v_blockers
    from unnest(public.pod_send_gate(p_order, true, p_note)) with ordinality as t(b, ord)
   where t.b <> 'already_sent';
  perform set_config('app.pod_reprint', '', true);
  if exists (select 1 from public.payment_refunds pr
               join public.receivables rc on rc.id = pr.receivable_id
              where rc.order_id = p_order and pr.state in ('requested', 'pending', 'succeeded')) then
    v_blockers := array_append(v_blockers, 'refund_exists'::text);
  end if;
  if exists (select 1 from public.payment_disputes d
               join public.payments py on py.id = d.payment_id
               join public.receivables rc on rc.id = py.receivable_id
              where rc.order_id = p_order and d.state = 'lost') then
    v_blockers := array_append(v_blockers, 'dispute_lost'::text);
  end if;
  if exists (select 1 from public.return_requests q
              where q.order_id = p_order and q.state in ('requested', 'approved', 'received')) then
    v_blockers := array_append(v_blockers, 'return_open'::text);
  end if;
  return v_blockers;
end $$;

create function public.pod_reprint_prepare(
  p_pod_order uuid, p_version int, p_actor uuid, p_reason_code text, p_cost_bearer text, p_note text, p_confirmed boolean
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_order uuid;
  o public.orders;
  p public.pod_orders;
  v_next public.pod_orders;
  v_limit int;
  v_blockers text[];
  v_estimate bigint;
  v_claim jsonb;
begin
  if not (public.payment_actor_has_action(p_actor, 'pod.reprint') and public.payment_actor_has_action(p_actor, 'pod.send')) then
    raise exception 'pod_send_actor_invalid';
  end if;
  if p_confirmed is distinct from true then
    raise exception 'pod_reprint_unconfirmed';
  end if;
  if p_pod_order is null or v_note is null or char_length(v_note) not between 3 and 300 then
    raise exception 'pod_send_reason_required';
  end if;
  if p_reason_code is null or p_reason_code <> all (array['production_defect', 'shipping_damage', 'wrong_item', 'other'])
     or p_cost_bearer is null or p_cost_bearer <> all (array['gelato_claim', 'brand', 'customer']) then
    raise exception 'pod_reprint_invalid';
  end if;

  select order_id into v_order from public.pod_orders where id = p_pod_order;
  if not found then
    raise exception 'pod_order_invalid';
  end if;
  o := public.order_lock(v_order, null);
  select * into p from public.pod_orders where id = p_pod_order for update;

  if p.state = 'superseded' then
    select n.* into v_next
      from public.pod_reprints r join public.pod_orders n on n.id = r.pod_order_id
     where r.previous_pod_order_id = p.id and n.state in ('pending', 'submitting');
    if found then
      return jsonb_build_object('status', 'in_progress', 'pod_order_id', v_next.id, 'reference_id', v_next.reference_id);
    end if;
  end if;
  if p.state <> 'delivered' then
    raise exception 'pod_reprint_not_allowed';
  end if;
  if p_version is distinct from p.version then
    raise exception 'version_conflict';
  end if;
  select s.max_per_order into v_limit from public.pod_reprint_settings s;
  if (select count(*) from public.pod_reprints x where x.order_id = v_order) >= v_limit then
    raise exception 'pod_reprint_limit_reached';
  end if;

  v_blockers := public.pod_reprint_blockers(v_order, v_note);
  if cardinality(v_blockers) > 0 then
    return jsonb_build_object('status', 'blocked', 'blockers', to_jsonb(v_blockers));
  end if;

  v_estimate := public.pod_reprint_estimate(p.id);
  perform set_config('app.pod_reprint', '1', true);
  perform set_config('app.pod_resend', '1', true);
  update public.pod_orders set state = 'superseded' where id = p.id;
  v_claim := public.pod_send_claim(v_order, p_actor, true, left(p_reason_code || ': ' || v_note, 300));
  perform set_config('app.pod_reprint', '', true);
  perform set_config('app.pod_resend', '', true);
  if v_claim ->> 'status' is distinct from 'claimed' then
    raise exception 'pod_reprint_blocked';
  end if;

  insert into public.pod_reprints
    (order_id, pod_order_id, previous_pod_order_id, reason_code, cost_bearer, note, estimated_cost_cents, currency, requested_by)
  values (v_order, (v_claim ->> 'pod_order_id')::uuid, p.id, p_reason_code, p_cost_bearer, v_note, v_estimate, p.currency, p_actor);
  insert into public.order_status_log (order_id, action, from_status, to_status, reason, actor_id)
  values (o.id, 'pod_reprint', o.status, o.status,
          left(p.reference_id || ' > ' || (v_claim ->> 'reference_id') || ' [' || p_reason_code || '/' || p_cost_bearer || ']: ' || v_note, 300),
          p_actor);
  return v_claim;
end $$;

create function public.pod_reprint_preview(p_order uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  p public.pod_orders;
  v_limit int;
  v_used int;
  v_blockers text[];
begin
  if not (public.has_action('pod.reprint') and public.has_action('pod.view')) then
    raise exception 'forbidden';
  end if;
  select s.max_per_order into v_limit from public.pod_reprint_settings s;
  select count(*)::int into v_used from public.pod_reprints x where x.order_id = p_order;
  select * into p from public.pod_orders where order_id = p_order and state = 'delivered';
  if not found then
    return jsonb_build_object('eligible', false, 'reprints_used', v_used, 'reprint_limit', v_limit, 'blockers', '[]'::jsonb);
  end if;
  v_blockers := public.pod_reprint_blockers(p_order, 'preview');
  return jsonb_build_object(
    'eligible', cardinality(v_blockers) = 0 and v_used < v_limit,
    'pod_order_id', p.id, 'version', p.version, 'reference_id', p.reference_id, 'currency', p.currency,
    'estimated_cents', public.pod_reprint_estimate(p.id),
    'reprints_used', v_used, 'reprint_limit', v_limit, 'blockers', to_jsonb(v_blockers));
end $$;

create function public.pod_reprint_limit_set(p_max int, p_version int) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  cur public.pod_reprint_settings;
begin
  if not public.has_action('shop.manage') then
    raise exception 'forbidden';
  end if;
  if p_max is null or p_max not between 0 and 10 then
    raise exception 'pod_reprint_limit_invalid';
  end if;
  select * into cur from public.pod_reprint_settings where singleton for update;
  if p_version is distinct from cur.version then
    raise exception 'version_conflict';
  end if;
  update public.pod_reprint_settings
     set max_per_order = p_max, version = version + 1, updated_at = now(), updated_by = auth.uid()
   where singleton;
  return cur.version + 1;
end $$;

revoke all on function public.pod_reprint_estimate(uuid) from public, anon, authenticated, service_role;
revoke all on function public.pod_reprint_blockers(uuid, text) from public, anon, authenticated, service_role;
revoke all on function public.pod_reprint_prepare(uuid, int, uuid, text, text, text, boolean)
  from public, anon, authenticated, service_role;
grant execute on function public.pod_reprint_prepare(uuid, int, uuid, text, text, text, boolean) to service_role;
revoke all on function public.pod_reprint_preview(uuid) from public, anon, service_role;
grant execute on function public.pod_reprint_preview(uuid) to authenticated;
revoke all on function public.pod_reprint_limit_set(int, int) from public, anon, service_role;
grant execute on function public.pod_reprint_limit_set(int, int) to authenticated;

-- Items diffed against LATEST: pod_event_apply (20270124000100), pod_shipment_record (20270124000100) and pod_cancel_refund_target
-- (20270119000100). Changes: late events on a SUPERSEDED attempt that a reprint replaced are ignored (not_forward) instead of opening the
-- provider_order_exists exception; a reprint attempt (reason = reprint) may record tracking on a COMPLETED order, creates no new fulfillment
-- (no stock or shipped-quantity change) and is exempt from tracking_missing; a reprint attempt never offers a refund target.

create or replace function public.pod_event_apply(ev public.pod_events, p_expected_livemode boolean) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_ranks constant text[] := array['submitted', 'accepted', 'printed', 'shipped', 'delivered'];
  c_types constant text[] := array['order_status_updated', 'order_item_tracking_code_updated'];
  c_dead constant text[] := array['failed', 'superseded', 'canceled'];
  c_stops constant text[] := array[
    'submitted>failed', 'accepted>failed', 'printed>failed', 'cancel_requested>failed',
    'submitted>canceled', 'accepted>canceled', 'printed>canceled', 'cancel_requested>canceled', 'failed>canceled'];
  c_exists_text constant text :=
    'A Gelato tem ou produziu este pedido, mas o envio está marcado como falho, substituído ou cancelado. Não reenvie; confira no portal da Gelato.';
  v_ext text := nullif(btrim(coalesce(ev.payload ->> 'externalId', '')), '');
  v_ref text := nullif(btrim(coalesce(ev.payload ->> 'orderReference', '')), '');
  v_status text := nullif(btrim(coalesce(ev.payload ->> 'status', '')), '');
  v_carrier text := nullif(btrim(coalesce(ev.payload #>> '{tracking,carrier}', '')), '');
  v_code text := nullif(btrim(coalesce(ev.payload #>> '{tracking,code}', '')), '');
  v_url text := nullif(btrim(coalesce(ev.payload #>> '{tracking,url}', '')), '');
  v_target text;
  v_pod uuid;
  v_order uuid;
  v_from text;
  v_rank_from int;
  v_rank_to int;
  v_progress boolean;
  v_applied boolean := false;
  v_changed boolean := false;
  v_note text;
  v_rec jsonb;
  v_rows int;
  o public.orders;
  p public.pod_orders;
begin
  if ev.livemode is distinct from p_expected_livemode then
    return public.pod_event_outcome('ignored', 'env_mismatch', null);
  end if;
  if ev.type <> all (c_types) then
    return public.pod_event_outcome('ignored', 'unknown_type', null);
  end if;
  if v_status is null and (v_code is null or v_carrier is null) then
    return public.pod_event_outcome('ignored', 'no_content', null);
  end if;
  if v_status is not null then
    select m.internal_state into v_target
      from public.pod_status_map m where m.provider = ev.provider and m.provider_state = v_status;
    if v_target is null then
      return public.pod_event_outcome('ignored', 'unknown_status', null);
    end if;
  end if;

  if v_ext is not null then
    select po.id, po.order_id into v_pod, v_order
      from public.pod_orders po where po.provider = ev.provider and po.external_id = v_ext;
  end if;
  if v_pod is null and v_ref is not null then
    select po.id, po.order_id into v_pod, v_order
      from public.pod_orders po where po.provider = ev.provider and po.reference_id = v_ref;
  end if;
  if v_pod is null then
    if v_ext is not null and v_ref is null and ev.received_at > now() - interval '1 hour' then
      return public.pod_event_outcome('retry', 'unknown_order_pending', null);
    end if;
    return public.pod_event_outcome('ignored', 'unknown_order', null);
  end if;

  o := public.order_lock(v_order, null);
  select * into p from public.pod_orders where id = v_pod for update;
  v_progress := (v_code is not null and v_carrier is not null) or coalesce(v_target = any (c_ranks), false);

  if p.external_id is null then
    if p.state = 'submitting' then
      return public.pod_event_outcome('retry', 'pod_submitting', p.id);
    end if;
    if p.state = any (c_dead) then
      perform public.pod_event_exception_open(p, 'provider_order_exists', c_exists_text);
      return public.pod_event_outcome('processed', 'provider_order_exists', p.id);
    end if;
    return public.pod_event_outcome('ignored', 'external_id_unknown', p.id);
  end if;
  if v_ext is not null and p.external_id <> v_ext then
    return public.pod_event_outcome('ignored', 'external_id_mismatch', p.id);
  end if;
  if p.state = 'superseded' and exists (select 1 from public.pod_reprints rp where rp.previous_pod_order_id = p.id) then
    return public.pod_event_outcome('ignored', 'not_forward', p.id);
  end if;
  if p.state in ('superseded', 'canceled') then
    if not v_progress then
      return public.pod_event_outcome('ignored', 'attempt_closed', p.id);
    end if;
    perform public.pod_event_exception_open(p, 'provider_order_exists', c_exists_text);
    return public.pod_event_outcome('processed', 'provider_order_exists', p.id);
  end if;

  if v_code is not null and v_carrier is not null then
    begin
      begin
        v_rec := public.pod_shipment_record(p.id, null, null, 'webhook', v_carrier, v_code, v_url, null);
      exception when others then
        if sqlerrm = 'pod_tracking_invalid' and v_url is not null then
          v_rec := public.pod_shipment_record(p.id, null, null, 'webhook', v_carrier, v_code, null, null);
          v_note := 'tracking_url_dropped';
        else
          raise;
        end if;
      end;
      if (v_rec ->> 'replay')::boolean is false then
        v_applied := true;
      end if;
    exception when others then
      if sqlerrm = any (array['pod_state_invalid', 'order_closed', 'pod_tracking_invalid', 'pod_shipment_items_invalid']) then
        v_note := 'tracking_skipped:' || sqlerrm;
      else
        raise;
      end if;
    end;
    select * into p from public.pod_orders where id = p.id;
  end if;

  if p.state = 'failed' and v_progress then
    perform public.pod_event_exception_open(p, 'provider_order_exists', c_exists_text);
    v_applied := true;
    v_note := coalesce(v_note, 'provider_order_exists');
  end if;

  if v_target in ('failed', 'canceled') then
    if p.state in ('shipped', 'delivered') then
      perform public.pod_event_exception_open(
        p, 'pod_provider_' || v_target || '_after_ship',
        case v_target
          when 'failed' then 'A Gelato informou falha depois do envio. O estado do pedido não mudou; confira com a Gelato.'
          else 'A Gelato informou cancelamento depois do envio. O estado do pedido não mudou; confira com a Gelato.'
        end);
      v_applied := true;
      v_note := coalesce(v_note, 'exception_opened');
    elsif (p.state || '>' || v_target) = any (c_stops) then
      v_from := p.state;
      update public.pod_orders
         set state = v_target, last_error = case v_target when 'failed' then 'pod_provider_failed' else 'pod_provider_canceled' end
       where id = p.id returning * into p;
      v_applied := true;
      if v_target = 'canceled' and v_from in ('submitted', 'accepted', 'printed') then
        perform public.pod_event_exception_open(
          p, 'pod_provider_canceled',
          'A Gelato cancelou o pedido sem pedido de cancelamento da equipe. Confira o pedido e o pagamento.');
      end if;
    end if;
  elsif v_target is not null then
    v_from := case when p.state = 'cancel_requested' then p.cancel_from_state else p.state end;
    v_rank_from := array_position(c_ranks, v_from);
    v_rank_to := array_position(c_ranks, v_target);
    if v_rank_from is not null and v_rank_to > v_rank_from
       and not (p.state = 'cancel_requested' and v_target = 'accepted') then
      update public.pod_orders set state = v_target, last_error = null where id = p.id returning * into p;
      v_applied := true;
      v_changed := true;
      if v_target = 'delivered' and p.reason <> 'reprint' and not exists (
           select 1 from public.pod_shipments s where s.pod_order_id = p.id and s.state in ('shipped', 'delivered')) then
        perform public.pod_event_exception_open(
          p, 'tracking_missing',
          'A Gelato informou a entrega sem código de rastreio. Registre o rastreio quando a Gelato o enviar.');
        v_note := coalesce(v_note, 'tracking_missing');
      end if;
    end if;
  end if;

  if v_changed then
    perform public.order_refresh_status(o.id);
  end if;

  if p.state = 'delivered' then
    update public.pod_shipments set state = 'delivered', delivered_at = now()
     where pod_order_id = p.id and state = 'shipped';
    get diagnostics v_rows = row_count;
    v_applied := v_applied or v_rows > 0;
  end if;

  if v_applied then
    return public.pod_event_outcome(
      'processed', coalesce(v_note, case when ev.payload ->> 'envUnverified' = 'true' then 'env_unverified' end), p.id);
  end if;
  return public.pod_event_outcome('ignored', coalesce(v_note, 'not_forward'), p.id);
end $$;

create or replace function public.pod_shipment_record(
  p_pod_order uuid, p_version int, p_actor uuid, p_source text, p_carrier text, p_tracking_code text,
  p_tracking_url text default null, p_items jsonb default null
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_uuid constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  v_carrier text := nullif(btrim(coalesce(p_carrier, '')), '');
  v_code text := nullif(btrim(coalesce(p_tracking_code, '')), '');
  v_url text := nullif(btrim(coalesce(p_tracking_url, '')), '');
  v_order uuid;
  v_key text;
  v_fid uuid;
  v_replay boolean := false;
  v_matched int := 0;
  v_remaining int;
  v_qty int;
  v_elem jsonb;
  o public.orders;
  p public.pod_orders;
  s public.pod_shipments;
  line record;
begin
  if p_pod_order is null or p_source is null or p_source <> all (array['manual', 'webhook']) then
    raise exception 'pod_order_invalid';
  end if;
  if v_carrier is null or char_length(v_carrier) > 80 or v_code is null or char_length(v_code) > 120
     or (v_url is not null and (char_length(v_url) > 500
          or v_url !~ '^https://[A-Za-z0-9][A-Za-z0-9-]*(\.[A-Za-z0-9][A-Za-z0-9-]*)+(:[0-9]{1,5})?([/?#][^[:space:][:cntrl:]\\<>"]*)?$')) then
    raise exception 'pod_tracking_invalid';
  end if;
  if p_source = 'manual' and p_version is null then
    raise exception 'pod_order_invalid';
  end if;
  if p_source = 'manual' and (
       p_actor is null
       or not exists (
         select 1 from public.profiles pr
           join public.roles r on r.id = pr.role_id
          where pr.id = p_actor and pr.status = 'approved'
            and ((r.key = 'admin' and r.is_system)
                 or exists (select 1 from public.role_actions ra where ra.role_id = r.id and ra.action_key = 'pod.send')))) then
    raise exception 'pod_send_actor_invalid';
  end if;
  if p_items is not null then
    if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 50 then
      raise exception 'pod_shipment_items_invalid';
    end if;
    for v_elem in select * from jsonb_array_elements(p_items) loop
      if jsonb_typeof(v_elem) <> 'object' or coalesce(v_elem ->> 'itemId', '') !~ c_uuid
         or coalesce(v_elem ->> 'quantity', '') !~ '^[0-9]{1,6}$' or (v_elem ->> 'quantity')::int < 1 then
        raise exception 'pod_shipment_items_invalid';
      end if;
    end loop;
    if (select count(distinct e ->> 'itemId') from jsonb_array_elements(p_items) e) <> jsonb_array_length(p_items) then
      raise exception 'pod_shipment_items_invalid';
    end if;
  end if;

  select order_id into v_order from public.pod_orders where id = p_pod_order;
  if not found then
    raise exception 'pod_order_invalid';
  end if;
  o := public.order_lock(v_order, null);
  select * into p from public.pod_orders where id = p_pod_order for update;

  select * into s from public.pod_shipments
   where pod_order_id = p.id and carrier = v_carrier and tracking_code = v_code for update;
  if found then
    v_replay := true;
    if v_url is not null and s.tracking_url is distinct from v_url and s.state <> 'delivered' then
      update public.pod_shipments set tracking_url = v_url where id = s.id returning * into s;
    end if;
  else
    if p_version is not null and p.version <> p_version then
      raise exception 'version_conflict';
    end if;
    if p.state <> all (array['submitted', 'accepted', 'printed', 'shipped', 'cancel_requested'])
       and not (p_source = 'webhook' and p.state = 'delivered'
                and not exists (select 1 from public.pod_shipments x
                                 where x.pod_order_id = p.id and x.state in ('shipped', 'delivered'))) then
      raise exception 'pod_state_invalid';
    end if;
    if o.status in ('draft', 'cancelled') or (o.status = 'completed' and p.reason <> 'reprint') then
      raise exception 'order_closed';
    end if;
    select * into s from public.pod_shipments where pod_order_id = p.id and state = 'pending' for update;
    if found then
      update public.pod_shipments
         set carrier = v_carrier, tracking_code = v_code, tracking_url = v_url, state = 'shipped', shipped_at = now()
       where id = s.id returning * into s;
    else
      insert into public.pod_shipments (pod_order_id, carrier, tracking_code, tracking_url, state, shipped_at, source, created_by)
      values (p.id, v_carrier, v_code, v_url, 'shipped', now(), p_source, p_actor)
      returning * into s;
    end if;
    if p.state not in ('shipped', 'delivered') then
      update public.pod_orders set state = 'shipped' where id = p.id returning * into p;
    end if;
  end if;

  v_key := 'pod_shipment:' || s.id::text;
  select id into v_fid from public.order_fulfillments where idempotency_key = v_key;
  if v_fid is null and not v_replay and p.reason <> 'reprint' then
    for line in
      select oi.*, poi.quantity as pod_qty
        from public.pod_order_items poi
        join public.order_items oi on oi.id = poi.order_item_id and oi.order_id = poi.order_id
       where poi.pod_order_id = p.id and oi.supply = 'external'
       order by oi.line_no
         for update of oi
    loop
      v_remaining := least(line.pod_qty, line.quantity - line.quantity_cancelled) - line.quantity_shipped;
      v_qty := 0;
      if p_items is null then
        v_qty := greatest(v_remaining, 0);
      else
        select (e ->> 'quantity')::int into v_qty
          from jsonb_array_elements(p_items) e where e ->> 'itemId' = line.id::text;
        if found then
          v_matched := v_matched + 1;
          if v_qty > v_remaining then
            raise exception 'pod_shipment_items_invalid';
          end if;
        else
          v_qty := 0;
        end if;
      end if;
      if v_qty > 0 then
        if v_fid is null then
          insert into public.order_fulfillments (order_id, method, tracking, idempotency_key, created_by)
          values (o.id, 'shipping', v_code, v_key, p_actor)
          returning id into v_fid;
        end if;
        update public.order_items set quantity_shipped = quantity_shipped + v_qty where id = line.id;
        insert into public.order_fulfillment_items (fulfillment_id, order_item_id, quantity, movement_id)
        values (v_fid, line.id, v_qty, null);
      end if;
    end loop;
    if v_fid is null or (p_items is not null and v_matched <> jsonb_array_length(p_items)) then
      raise exception 'pod_shipment_items_invalid';
    end if;
    insert into public.order_status_log (order_id, action, from_status, to_status, reason, actor_id)
    values (o.id, 'shipped', o.status, o.status, left(v_carrier || ' ' || v_code, 300), p_actor);
    perform public.order_refresh_status(o.id);
  end if;

  perform public.pod_shipment_email(s.id);
  return jsonb_build_object('shipment_id', s.id, 'fulfillment_id', v_fid, 'state', p.state, 'version', p.version,
                            'replay', v_replay);
end $$;

create or replace function public.pod_cancel_refund_target(
  p_pod_order uuid, p_actor uuid, p_override boolean, p_reason text
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_override boolean := coalesce(p_override, false);
  v_order uuid;
  o public.orders;
  p public.pod_orders;
  r public.receivables;
  f public.payment_refunds;
  v_prefix text;
  v_n int;
  v_cap bigint;
  v_amount bigint;
  orig public.payments;
  v_text text;
  v_others int;
  v_key text;
begin
  if not public.payment_actor_has_action(p_actor, 'pod.cancel') then
    raise exception 'pod_cancel_actor_invalid';
  end if;
  if p_pod_order is null or (v_override and (v_reason is null or char_length(v_reason) not between 3 and 300)) then
    raise exception 'pod_cancel_invalid';
  end if;

  select order_id into v_order from public.pod_orders where id = p_pod_order;
  if not found then
    raise exception 'pod_order_invalid';
  end if;
  o := public.order_lock(v_order, null);
  select * into p from public.pod_orders where id = p_pod_order for update;
  if not (p.state = 'canceled' or (v_override and p.state = 'cancel_requested')) then
    raise exception 'pod_cancel_refund_blocked';
  end if;
  if p.reason = 'reprint' then
    raise exception 'pod_cancel_refund_blocked';
  end if;
  if o.status <> all (array['cancelled', 'completed']) then
    raise exception 'pod_cancel_order_open';
  end if;

  select * into r from public.receivables where order_id = o.id for update;
  if not found then
    raise exception 'receivable_not_found';
  end if;

  v_prefix := 'pod_cancel:' || p.id::text || ':';
  v_text := 'Cancelamento na Gelato ' || p.reference_id;
  select * into f from public.payment_refunds
   where idempotency_key like 'refund:' || v_prefix || '%' order by created_at desc, id desc limit 1;
  if found and f.state in ('requested', 'pending', 'succeeded') then
    return jsonb_build_object(
      'receivable_id', f.receivable_id, 'original_payment_id', f.original_payment_id, 'amount_cents', f.amount_cents,
      'currency', f.currency, 'reason', f.reason, 'idempotency_key', substr(f.idempotency_key, 8), 'replay', true,
      'other_receipts', 0);
  end if;
  select count(*) + 1 into v_n from public.payment_refunds where idempotency_key like 'refund:' || v_prefix || '%';

  v_cap := greatest(public.receivable_received(r.id) - public.receivable_due(r.id), 0)
           - coalesce((select sum(x.amount_cents) from public.payment_refunds x
                        where x.receivable_id = r.id
                          and (x.state in ('requested', 'pending') or (x.state = 'succeeded' and x.payment_id is null))), 0);
  select * into orig from public.payments g
   where g.receivable_id = r.id and g.kind = 'receipt' and g.source = 'gateway'
     and not exists (select 1 from public.payments z where z.kind = 'reversal' and z.original_id = g.id)
   order by g.recorded_at, g.id limit 1;
  if not found then
    raise exception 'pod_cancel_refund_nothing';
  end if;
  v_amount := least(
    orig.amount_cents
      - coalesce((select sum(x.amount_cents) from public.payments x
                   where x.kind = 'refund' and x.original_id = orig.id
                     and not exists (select 1 from public.payments y where y.kind = 'reversal' and y.original_id = x.id)), 0)
      - coalesce((select sum(x.amount_cents) from public.payment_refunds x
                   where x.original_payment_id = orig.id
                     and (x.state in ('requested', 'pending') or (x.state = 'succeeded' and x.payment_id is null))), 0),
    v_cap);
  if v_amount <= 0 then
    raise exception 'pod_cancel_refund_nothing';
  end if;
  select count(*) into v_others from public.payments g
   where g.receivable_id = r.id and g.kind = 'receipt' and g.source = 'gateway' and g.id <> orig.id
     and not exists (select 1 from public.payments z where z.kind = 'reversal' and z.original_id = g.id);

  v_key := v_prefix || v_n::text;
  if not exists (select 1 from public.order_status_log l
                  where l.order_id = o.id and l.action = 'pod_cancel_refund_requested' and l.reason like '%' || v_key || '%') then
    insert into public.order_status_log (order_id, action, from_status, to_status, reason, actor_id)
    values (o.id, 'pod_cancel_refund_requested', o.status, o.status,
            left(v_key || case when v_override then ' (override): ' || v_reason else ': provider confirmed' end, 300), p_actor);
  end if;
  return jsonb_build_object(
    'receivable_id', r.id, 'original_payment_id', orig.id, 'amount_cents', v_amount, 'currency', orig.currency,
    'reason', v_text, 'idempotency_key', v_key, 'replay', false,
    'other_receipts', v_others);
end $$;

-- L53 margin made stable after a reprint (diffed against 20270123000100_ops_panels.sql). ops_pod_attempts gains reason, produced
-- (printed/shipped/delivered, or a delivered attempt later superseded by a reprint) and reprinted; the original delivered attempt keeps its
-- delivered_at, so revenue is recognized once, at the ORIGINAL delivery (reprint attempts never open a revenue window). Cost of every
-- produced attempt counts (billed_cents when present, else the estimate); reprint cost is a separate column (reprint_cost_cents) and count
-- (reprint_attempts). Any produced attempt without a usable cost marks the order as unknown cost. The function types change, so they are
-- dropped and recreated (internal, no grants).
drop function public.ops_order_margin_rows(timestamptz);
drop function public.ops_pod_attempts();

create function public.ops_pod_attempts()
returns table (
  pod_order_id uuid, order_id uuid, order_number text, country_code text, order_currency char(3), state text,
  attempt_no int, cost_currency char(3), billed_cents int, expected_cents bigint, sent_at timestamptz, delivered_at timestamptz,
  reason text, produced boolean
)
language sql stable security definer set search_path = public, pg_temp as $$
  select po.id, o.id, o.number, upper(btrim(po.ship_to ->> 'country')), o.currency, po.state, po.attempt_no, po.currency,
         po.billed_cents, e.expected, po.sent_at,
         case when po.state = 'delivered' or rp.previous_pod_order_id is not null then coalesce(
           (select max(s.delivered_at) from public.pod_shipments s where s.pod_order_id = po.id and s.state = 'delivered'),
           po.updated_at) end,
         po.reason,
         po.state in ('printed', 'shipped', 'delivered') or rp.previous_pod_order_id is not null
    from public.pod_orders po
    join public.orders o on o.id = po.order_id
    left join public.pod_reprints rp on rp.previous_pod_order_id = po.id
    left join lateral (
      select case
               when count(*) > 0 and count(*) = count(q.id) and bool_and(q.product_cents is not null)
                    and bool_and(q.shipping_cents is not null)
                    and count(distinct q.currency) = 1 and min(q.currency) = po.currency
               then sum(q.product_cents::bigint * x.quantity) + max(q.shipping_cents)
             end as expected
        from public.pod_order_items x
        join public.order_items oi on oi.id = x.order_item_id
        left join lateral (
          select pq.id, pq.currency, pq.product_cents, pq.shipping_cents
            from public.pod_cost_quotes pq
           where pq.variant_id = oi.variant_id and pq.provider = po.provider
             and pq.country_code = upper(btrim(po.ship_to ->> 'country')) and pq.quoted_at <= po.sent_at
           order by pq.quoted_at desc, pq.id desc
           limit 1
        ) q on true
       where x.pod_order_id = po.id
    ) e on true
   where public.pod_order_paid(o.id)
$$;

create function public.ops_order_margin_rows(p_since timestamptz)
returns table (
  order_id uuid, country_code text, order_currency char(3), cost_currency char(3), revenue_cents bigint, refunded_cents bigint,
  lost_dispute_cents bigint, billed_cents bigint, expected_cents bigint, has_estimate boolean, unknown_cost boolean,
  reprint_cost_cents bigint, reprint_attempts int
)
language sql stable security definer set search_path = public, pg_temp as $$
  select d.order_id, d.country_code, d.order_currency, d.cost_currency,
         t.current_cents - coalesce((select sum(c.amount_cents) from public.order_charges c
                                      where c.order_id = d.order_id and c.kind in ('tax', 'duty')), 0),
         coalesce((select sum(pr.amount_cents) from public.payment_refunds pr join public.receivables r on r.id = pr.receivable_id
                    where r.order_id = d.order_id and pr.state = 'succeeded' and pr.currency = d.order_currency), 0),
         coalesce((select sum(pd.amount_cents) from public.payment_disputes pd
                     join public.payments p on p.id = pd.payment_id join public.receivables r on r.id = p.receivable_id
                    where r.order_id = d.order_id and pd.state = 'lost' and pd.currency = d.order_currency), 0),
         coalesce(sum(a.billed_cents) filter (where a.reason <> 'reprint' and a.cost_currency = d.cost_currency), 0)::bigint,
         coalesce(sum(a.expected_cents) filter (where a.reason <> 'reprint' and a.billed_cents is null and a.produced
                                                  and a.cost_currency = d.cost_currency), 0)::bigint,
         coalesce(bool_or(a.reason <> 'reprint' and a.billed_cents is null and a.produced and a.cost_currency = d.cost_currency), false),
         coalesce(bool_or(a.billed_cents is null and a.produced and (a.expected_cents is null or a.cost_currency <> d.cost_currency)), false)
           or coalesce(bool_or(a.billed_cents is not null and a.cost_currency <> d.cost_currency), false),
         coalesce(sum(coalesce(a.billed_cents, a.expected_cents)) filter (where a.reason = 'reprint' and a.produced
                                                                            and a.cost_currency = d.cost_currency), 0)::bigint,
         (count(*) filter (where a.reason = 'reprint' and a.produced))::int
    from (
      select x.order_id, x.country_code, x.order_currency, x.cost_currency
        from public.ops_pod_attempts() x
       where x.reason <> 'reprint' and x.produced and x.delivered_at is not null and x.delivered_at >= p_since
    ) d
    join public.order_totals t on t.order_id = d.order_id
    join public.ops_pod_attempts() a on a.order_id = d.order_id
   group by d.order_id, d.country_code, d.order_currency, d.cost_currency, t.current_cents
$$;

create or replace function public.ops_panel_margin(p_days int default 30) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp set statement_timeout = '10s' as $$
declare
  v_since timestamptz;
begin
  if not (public.has_action('shop.view') and public.has_action('pod.view')) then
    raise exception 'forbidden';
  end if;
  if p_days is null or p_days not between 1 and 365 then
    raise exception 'ops_panel_invalid';
  end if;
  v_since := now() - make_interval(days => p_days);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'country_code', g.country_code, 'order_currency', g.order_currency, 'cost_currency', g.cost_currency,
             'delivered_orders', g.delivered_orders, 'in_production', g.in_production,
             'revenue_cents', g.revenue_cents, 'refunded_cents', g.refunded_cents, 'lost_dispute_cents', g.lost_dispute_cents,
             'billed_cents', g.billed_cents, 'expected_cents', g.expected_cents,
             'reprint_cost_cents', g.reprint_cost_cents, 'reprint_attempts', g.reprint_attempts,
             'estimated_orders', g.estimated_orders, 'unknown_cost_orders', g.unknown_cost_orders,
             'margin_cents', case when g.order_currency = g.cost_currency and g.delivered_orders > 0 and g.unknown_cost_orders = 0
                                  then g.revenue_cents - g.refunded_cents - g.lost_dispute_cents - g.billed_cents - g.expected_cents
                                       - g.reprint_cost_cents end)
           order by g.country_code, g.order_currency, g.cost_currency)
      from (
        select u.country_code, u.order_currency, u.cost_currency,
               sum(u.delivered)::int as delivered_orders, sum(u.production)::int as in_production,
               sum(u.revenue_cents)::bigint as revenue_cents, sum(u.refunded_cents)::bigint as refunded_cents,
               sum(u.lost_dispute_cents)::bigint as lost_dispute_cents, sum(u.billed_cents)::bigint as billed_cents,
               sum(u.expected_cents)::bigint as expected_cents, sum(u.reprint_cost_cents)::bigint as reprint_cost_cents,
               sum(u.reprint_attempts)::int as reprint_attempts, sum(u.estimated)::int as estimated_orders,
               sum(u.unknown)::int as unknown_cost_orders
          from (
            select r.country_code, r.order_currency, r.cost_currency, 1 as delivered, 0 as production, r.revenue_cents, r.refunded_cents,
                   r.lost_dispute_cents, r.billed_cents, r.expected_cents, r.reprint_cost_cents, r.reprint_attempts,
                   case when r.has_estimate then 1 else 0 end as estimated, case when r.unknown_cost then 1 else 0 end as unknown
              from public.ops_order_margin_rows(v_since) r
            union all
            select a.country_code, a.order_currency, a.cost_currency, 0, 1, 0::bigint, 0::bigint, 0::bigint, 0::bigint, 0::bigint,
                   0::bigint, 0, 0, 0
              from public.ops_pod_attempts() a
             where a.state in ('submitted', 'accepted', 'printed', 'shipped') and a.sent_at >= v_since
          ) u
         group by u.country_code, u.order_currency, u.cost_currency
      ) g
  ), '[]'::jsonb);
end $$;

revoke all on function public.ops_pod_attempts() from public, anon, authenticated, service_role;
revoke all on function public.ops_order_margin_rows(timestamptz) from public, anon, authenticated, service_role;
