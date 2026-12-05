-- L42 (T4A.1, DI): print-on-demand order tables. Nothing here is executed against a database yet.
--   * pod_orders: one row per attempt to produce a paid shop order at a provider. reference_id is the deterministic
--     orderReferenceId (order number; "-R{n}" from the second attempt), unique, and checked against the order number by the guard.
--   * Partial unique index: at most ONE live attempt per order (states other than superseded/canceled). A failed attempt stays
--     live until a confirmed resend supersedes it (L50), so the database refuses a second live attempt.
--   * State machine that never regresses (pod_orders_guard): pending > submitting > submitted > accepted > printed > shipped >
--     delivered by rank; lateral failed, cancel_requested, canceled, superseded. failed never follows shipped. canceled and
--     superseded rows are frozen. Identity columns (order, provider, attempt, reference, ship_to copy, currency, sender) are frozen;
--     external_id and billed_cents are write-once.
--   * pod_order_items: append-only lines of a pending attempt (quantity within the order line, ready print file of the same variant).
--   * pod_shipments: tracking per attempt, forward-only (pending > shipped > delivered), delivered rows frozen.
--   * pod_exceptions: delivery/provider problems; append-only action_log; resolved rows frozen; one open per order and kind.
--   * Writes: service_role only (column-level UPDATE grants), reads: RLS with has_action('pod.view'). No row is ever deleted.
--   * ship_to (customer PII) is excluded from the authenticated column-level SELECT; only service_role reads it.
--   * A canceled attempt is final: it is not resent (a new live attempt requires the previous one to be superseded, from failed).
--   * cancel_requested keeps cancel_from_state (guard-controlled) so a refused cancel can only go back to a rank >= the prior one.
--   * L43 pod_send MUST run pod_send_gate (payment, address, links, files, market) before inserting; once it exists this insert
--     guard should re-check order status and payment as well.
--   * Money is in integer cents with an explicit currency. No new action, no role assignment.
-- Error codes: pod_order_invalid, pod_order_immutable, pod_state_invalid, pod_reference_invalid, pod_item_invalid,
--   shop_record_immutable (existing).

alter table public.order_items add constraint order_items_id_order_uniq unique (id, order_id);

create table public.pod_orders (
  id                           uuid primary key default gen_random_uuid(),
  order_id                     uuid not null references public.orders (id) on delete restrict,
  provider                     text not null references public.pod_providers (code) on delete restrict,
  cancel_from_state            text check (cancel_from_state is null or cancel_from_state in ('submitted', 'accepted')),
  attempt_no                  int not null default 1 check (attempt_no between 1 and 20),
  reference_id                 text not null
                                 check (reference_id ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$'),
  external_id                  text check (external_id is null or (external_id = btrim(external_id) and char_length(external_id) between 1 and 200)),
  state                        text not null default 'pending'
                                 check (state in ('pending', 'submitting', 'submitted', 'accepted', 'printed', 'shipped',
                                                  'delivered', 'failed', 'cancel_requested', 'canceled', 'superseded')),
  ship_to                      jsonb not null check (jsonb_typeof(ship_to) = 'object' and octet_length(ship_to::text) <= 4000),
  shipment_method              text check (shipment_method is null or char_length(shipment_method) between 1 and 200),
  currency                     char(3) not null references public.currencies (code) on delete restrict,
  billed_cents                 int check (billed_cents is null or billed_cents >= 0),
  last_error                   text check (last_error is null or char_length(last_error) <= 1000),
  blocked_reason               text check (blocked_reason is null or char_length(blocked_reason) <= 300),
  lease_expires_at             timestamptz,
  sent_by                      uuid not null references public.profiles (id) on delete restrict,
  sent_at                      timestamptz not null default now(),
  confirmed_previous_failed_by uuid references public.profiles (id) on delete restrict,
  confirmed_previous_failed_at timestamptz,
  version                      int not null default 1,
  created_at                   timestamptz not null default now(),
  updated_at                   timestamptz not null default now(),
  constraint pod_orders_reference_uniq unique (reference_id),
  constraint pod_orders_attempt_uniq unique (order_id, attempt_no),
  constraint pod_orders_id_order_uniq unique (id, order_id),
  constraint pod_orders_lease_check check ((state = 'submitting') = (lease_expires_at is not null)),
  constraint pod_orders_cancel_check check (state <> 'cancel_requested' or cancel_from_state is not null),
  constraint pod_orders_external_check check (
    state not in ('submitted', 'accepted', 'printed', 'shipped', 'delivered') or external_id is not null
  ),
  constraint pod_orders_resend_check check (
    (attempt_no > 1) = (confirmed_previous_failed_by is not null and confirmed_previous_failed_at is not null)
    and (confirmed_previous_failed_by is null) = (confirmed_previous_failed_at is null)
  )
);
create unique index pod_orders_active_uniq
  on public.pod_orders (order_id) where state not in ('superseded', 'canceled');
create unique index pod_orders_external_uniq
  on public.pod_orders (provider, external_id) where external_id is not null;
create index pod_orders_state_idx on public.pod_orders (state, sent_at);

create table public.pod_order_items (
  id                  uuid primary key default gen_random_uuid(),
  pod_order_id        uuid not null,
  order_id            uuid not null,
  order_item_id       uuid not null,
  item_reference      text not null check (item_reference ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$'),
  product_uid         text not null check (product_uid = btrim(product_uid) and char_length(product_uid) between 1 and 200),
  quantity            int not null check (quantity > 0),
  print_file_id       uuid not null references public.print_files (id) on delete restrict,
  file_url_expires_at timestamptz,
  created_at          timestamptz not null default now(),
  constraint pod_order_items_pod_order_fkey foreign key (pod_order_id, order_id)
    references public.pod_orders (id, order_id) on delete restrict,
  constraint pod_order_items_order_item_fkey foreign key (order_item_id, order_id)
    references public.order_items (id, order_id) on delete restrict,
  constraint pod_order_items_line_uniq unique (pod_order_id, order_item_id),
  constraint pod_order_items_reference_uniq unique (pod_order_id, item_reference)
);
create index pod_order_items_print_file_idx on public.pod_order_items (print_file_id);

create table public.pod_shipments (
  id           uuid primary key default gen_random_uuid(),
  pod_order_id uuid not null references public.pod_orders (id) on delete restrict,
  carrier      text check (carrier is null or (carrier = btrim(carrier) and char_length(carrier) between 1 and 80)),
  tracking_code text check (tracking_code is null or (tracking_code = btrim(tracking_code) and char_length(tracking_code) between 1 and 120)),
  tracking_url text check (tracking_url is null or (char_length(tracking_url) <= 500 and tracking_url ~ '^https://')),
  state        text not null default 'pending' check (state in ('pending', 'shipped', 'delivered')),
  shipped_at   timestamptz,
  delivered_at timestamptz,
  source       text not null check (source in ('manual', 'webhook')),
  version      int not null default 1,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  created_by   uuid default auth.uid(),
  constraint pod_shipments_tracking_pair_check check ((carrier is null) = (tracking_code is null)),
  constraint pod_shipments_state_shape_check check (
    (state = 'pending' and shipped_at is null and delivered_at is null)
    or (state = 'shipped' and shipped_at is not null and delivered_at is null and tracking_code is not null)
    or (state = 'delivered' and shipped_at is not null and delivered_at is not null and delivered_at >= shipped_at)
  ),
  constraint pod_shipments_tracking_uniq unique (pod_order_id, carrier, tracking_code)
);
create index pod_shipments_order_idx on public.pod_shipments (pod_order_id);
create unique index pod_shipments_pending_uniq on public.pod_shipments (pod_order_id) where state = 'pending';

create table public.pod_exceptions (
  id           uuid primary key default gen_random_uuid(),
  order_id     uuid not null references public.orders (id) on delete restrict,
  pod_order_id uuid,
  kind         text not null check (kind in ('delivery_failed', 'customs_held', 'address_issue', 'returned', 'provider_failed')),
  state        text not null default 'open' check (state in ('open', 'resolved')),
  carrier      text check (carrier is null or char_length(carrier) between 1 and 80),
  note         text check (note is null or char_length(note) <= 1000),
  action_log   jsonb not null default '[]'::jsonb
                 check (jsonb_typeof(action_log) = 'array' and octet_length(action_log::text) <= 20000),
  opened_at    timestamptz not null default now(),
  opened_by    uuid default auth.uid(),
  resolved_at  timestamptz,
  resolved_by  uuid references public.profiles (id) on delete restrict,
  version      int not null default 1,
  updated_at   timestamptz not null default now(),
  constraint pod_exceptions_pod_order_fkey foreign key (pod_order_id, order_id)
    references public.pod_orders (id, order_id) on delete restrict,
  constraint pod_exceptions_resolved_check check (
    (state = 'resolved') = (resolved_at is not null) and (state = 'resolved') = (resolved_by is not null)
  )
);
create unique index pod_exceptions_open_uniq on public.pod_exceptions (order_id, kind) where state = 'open';
create index pod_exceptions_pod_order_idx on public.pod_exceptions (pod_order_id);

create function public.pod_orders_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  o public.orders;
  prev public.pod_orders;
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
    if new.reference_id <> o.number || (case when new.attempt_no = 1 then '' else '-R' || new.attempt_no end) then
      raise exception 'pod_reference_invalid';
    end if;
    if exists (select 1 from public.pod_orders where order_id = new.order_id and attempt_no >= new.attempt_no) then
      raise exception 'pod_order_invalid';
    end if;
    if new.attempt_no > 1 then
      select * into prev from public.pod_orders
       where order_id = new.order_id and attempt_no = new.attempt_no - 1 for update;
      if not found or prev.state <> 'superseded' then
        raise exception 'pod_order_invalid';
      end if;
    end if;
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
  elsif new.cancel_from_state is distinct from old.cancel_from_state then
    raise exception 'pod_order_immutable';
  end if;
  if (to_jsonb(new) - mutable) is distinct from (to_jsonb(old) - mutable)
     or (old.external_id is not null and new.external_id is distinct from old.external_id)
     or (old.billed_cents is not null and new.billed_cents is distinct from old.billed_cents) then
    raise exception 'pod_order_immutable';
  end if;
  if new.state <> old.state and (old.state || '>' || new.state) <> all (transitions) then
    raise exception 'pod_state_invalid';
  end if;
  if old.state = 'cancel_requested' and new.state <> old.state
     and array_position(ranks, new.state) < array_position(ranks, old.cancel_from_state) then
    raise exception 'pod_state_invalid';
  end if;
  new.version := old.version + 1;
  new.updated_at := now();
  return new;
end $$;

create function public.pod_order_items_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  p public.pod_orders;
  oi public.order_items;
  pf public.print_files;
  lk public.pod_variant_links;
begin
  if tg_op = 'INSERT' then
    select * into p from public.pod_orders where id = new.pod_order_id for share;
    if not found or p.state <> 'pending' then
      raise exception 'pod_item_invalid';
    end if;
    select * into oi from public.order_items where id = new.order_item_id and order_id = new.order_id;
    if not found or new.quantity > oi.quantity - oi.quantity_cancelled then
      raise exception 'pod_item_invalid';
    end if;
    if new.item_reference <> p.reference_id || '-' || oi.line_no then
      raise exception 'pod_reference_invalid';
    end if;
    if oi.offer = 'custom' and oi.approved_at is null then
      raise exception 'pod_item_invalid';
    end if;
    select * into lk from public.pod_variant_links
     where variant_id = oi.variant_id and provider = p.provider and status = 'verified' and product_uid = new.product_uid;
    if not found then
      raise exception 'pod_item_invalid';
    end if;
    select * into pf from public.print_files where id = new.print_file_id;
    if not found or pf.status <> 'ready' or pf.variant_id <> oi.variant_id or pf.link_id <> lk.id then
      raise exception 'pod_item_invalid';
    end if;
    if pf.order_attachment_id is not null and not exists (
         select 1 from public.order_attachments where id = pf.order_attachment_id and order_id = new.order_id) then
      raise exception 'pod_item_invalid';
    end if;
    new.created_at := now();
    return new;
  end if;

  if (to_jsonb(new) - 'file_url_expires_at') is distinct from (to_jsonb(old) - 'file_url_expires_at') then
    raise exception 'pod_order_immutable';
  end if;
  select * into p from public.pod_orders where id = old.pod_order_id;
  if p.state in ('canceled', 'superseded') then
    raise exception 'pod_order_immutable';
  end if;
  return new;
end $$;

create function public.pod_shipments_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  p public.pod_orders;
  frozen text[] := array['id', 'pod_order_id', 'source', 'created_at', 'created_by'];
  mutable text[] := array['carrier', 'tracking_code', 'tracking_url', 'state', 'shipped_at', 'delivered_at', 'version', 'updated_at'];
begin
  if tg_op = 'INSERT' then
    select * into p from public.pod_orders where id = new.pod_order_id for share;
    if not found or p.state not in ('submitted', 'accepted', 'printed', 'shipped', 'delivered', 'cancel_requested')
       or new.state = 'delivered' then
      raise exception 'pod_order_invalid';
    end if;
    new.version := 1;
    new.created_at := now();
    new.updated_at := new.created_at;
    return new;
  end if;

  if old.state = 'delivered'
     or (to_jsonb(new) - mutable) is distinct from (to_jsonb(old) - mutable)
     or (old.carrier is not null and new.carrier is distinct from old.carrier)
     or (old.tracking_code is not null and new.tracking_code is distinct from old.tracking_code)
     or (old.shipped_at is not null and new.shipped_at is distinct from old.shipped_at) then
    raise exception 'pod_order_immutable';
  end if;
  if new.state <> old.state and (old.state || '>' || new.state) <> all (array['pending>shipped', 'pending>delivered', 'shipped>delivered']) then
    raise exception 'pod_state_invalid';
  end if;
  new.version := old.version + 1;
  new.updated_at := now();
  return new;
end $$;

create function public.pod_exceptions_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  p public.pod_orders;
  n int;
  mutable text[] := array['state', 'carrier', 'note', 'action_log', 'resolved_at', 'resolved_by', 'version', 'updated_at'];
begin
  if tg_op = 'INSERT' then
    if new.state <> 'open' or new.resolved_at is not null or new.resolved_by is not null
       or new.action_log <> '[]'::jsonb then
      raise exception 'pod_order_invalid';
    end if;
    if new.kind <> 'provider_failed' then
      select * into p from public.pod_orders where id = new.pod_order_id for share;
      if not found or p.state not in ('shipped', 'delivered', 'cancel_requested') then
        raise exception 'pod_order_invalid';
      end if;
    end if;
    new.version := 1;
    new.opened_at := now();
    new.updated_at := new.opened_at;
    return new;
  end if;

  if old.state = 'resolved' or (to_jsonb(new) - mutable) is distinct from (to_jsonb(old) - mutable) then
    raise exception 'pod_order_immutable';
  end if;
  n := jsonb_array_length(old.action_log);
  if jsonb_array_length(new.action_log) < n
     or (select coalesce(jsonb_agg(e.value order by e.ord), '[]'::jsonb)
           from jsonb_array_elements(new.action_log) with ordinality as e(value, ord) where e.ord <= n) <> old.action_log then
    raise exception 'pod_order_immutable';
  end if;
  new.version := old.version + 1;
  new.updated_at := now();
  return new;
end $$;

create trigger pod_orders_guard_trg
  before insert or update on public.pod_orders for each row execute function public.pod_orders_guard();
create trigger pod_orders_no_delete_trg
  before delete on public.pod_orders for each row execute function public.shop_block_change();
create trigger pod_orders_no_truncate_trg
  before truncate on public.pod_orders for each statement execute function public.shop_block_change();

create trigger pod_order_items_guard_trg
  before insert or update on public.pod_order_items for each row execute function public.pod_order_items_guard();
create trigger pod_order_items_no_delete_trg
  before delete on public.pod_order_items for each row execute function public.shop_block_change();
create trigger pod_order_items_no_truncate_trg
  before truncate on public.pod_order_items for each statement execute function public.shop_block_change();

create trigger pod_shipments_guard_trg
  before insert or update on public.pod_shipments for each row execute function public.pod_shipments_guard();
create trigger pod_shipments_no_delete_trg
  before delete on public.pod_shipments for each row execute function public.shop_block_change();
create trigger pod_shipments_no_truncate_trg
  before truncate on public.pod_shipments for each statement execute function public.shop_block_change();

create trigger pod_exceptions_guard_trg
  before insert or update on public.pod_exceptions for each row execute function public.pod_exceptions_guard();
create trigger pod_exceptions_no_delete_trg
  before delete on public.pod_exceptions for each row execute function public.shop_block_change();
create trigger pod_exceptions_no_truncate_trg
  before truncate on public.pod_exceptions for each statement execute function public.shop_block_change();

alter table public.pod_orders enable row level security;
alter table public.pod_order_items enable row level security;
alter table public.pod_shipments enable row level security;
alter table public.pod_exceptions enable row level security;

create policy "read pod orders" on public.pod_orders for select to authenticated using (public.has_action('pod.view'));
create policy "read pod order items" on public.pod_order_items for select to authenticated using (public.has_action('pod.view'));
create policy "read pod shipments" on public.pod_shipments for select to authenticated using (public.has_action('pod.view'));
create policy "read pod exceptions" on public.pod_exceptions for select to authenticated using (public.has_action('pod.view'));

revoke all on table public.pod_orders, public.pod_order_items, public.pod_shipments, public.pod_exceptions
  from public, anon, authenticated, service_role;
grant select on table public.pod_order_items, public.pod_shipments, public.pod_exceptions to authenticated;
grant select (id, order_id, provider, cancel_from_state, attempt_no, reference_id, external_id, state, shipment_method, currency,
              billed_cents, last_error, blocked_reason, lease_expires_at, sent_by, sent_at, confirmed_previous_failed_by,
              confirmed_previous_failed_at, version, created_at, updated_at)
  on table public.pod_orders to authenticated;
grant select, insert on table public.pod_orders, public.pod_order_items, public.pod_shipments, public.pod_exceptions to service_role;
grant update (state, external_id, last_error, blocked_reason, billed_cents, lease_expires_at)
  on table public.pod_orders to service_role;
grant update (file_url_expires_at) on table public.pod_order_items to service_role;
grant update (carrier, tracking_code, tracking_url, state, shipped_at, delivered_at)
  on table public.pod_shipments to service_role;
grant update (state, carrier, note, action_log, resolved_at, resolved_by)
  on table public.pod_exceptions to service_role;

revoke all on function public.pod_orders_guard() from public, anon, authenticated;
revoke all on function public.pod_order_items_guard() from public, anon, authenticated;
revoke all on function public.pod_shipments_guard() from public, anon, authenticated;
revoke all on function public.pod_exceptions_guard() from public, anon, authenticated;
