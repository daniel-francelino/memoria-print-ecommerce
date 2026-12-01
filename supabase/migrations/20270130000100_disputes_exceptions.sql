-- L63 (T5.5 + T5.6, DI-17 D31/D35): dispute evidence pack and cost of cross-country delivery exceptions. Nothing here is executed against a
-- database yet. No new action, no role assignment: both halves reuse existing actions (payments.resolve for disputes, pod.send for exceptions).
-- T5.5 dispute evidence pack
--   * dispute_evidence_packs: immutable snapshot (jsonb, cap 60 KB) per dispute and revision, built from data that already exists: dispute,
--     order and lines (with the art approval flag), the payment (id, method, amount, reference), the shipping address copy (allowlisted keys,
--     no phone), tracking (pod_shipments), delivery events (status words only, no payload), customer communications (template name and
--     delivery state of the queued e-mails; no recipient and no body), terms version accepted (label, hash, accepted_at) and the customer
--     name and e-mail the dispute asks for. NEVER card data, IP hash, phone or raw provider payloads. A "gaps" list names what is missing
--     (tracking, delivery, terms, communications) so the team sees a weak pack before approving it. snapshot_hash = sha256 of the snapshot.
--   * dispute_evidence_reviews: append-only audit of decisions (approved | rejected | exported | submitted). Pack status is DERIVED from it
--     (draft, approved, rejected, submitted), so nothing mutable exists. Both tables are immutable (no update/delete/truncate).
--   * dispute_evidence_build(dispute): payments.resolve; only while the dispute needs a response; locks orders then the dispute row; a new
--     revision only when the data changed since the latest unrejected revision (same hash = replay); at most 5 revisions; none after a pack
--     was submitted.
--   * dispute_evidence_decide(pack, action, note): payments.resolve; only the latest revision; approve/reject once, while needs_response and
--     before evidence_due_at; export needs an approved pack (every export is logged); 'submitted' records that the team sent the evidence in
--     the Stripe dashboard (the PaymentGateway interface has NO dispute-evidence method, so the app never calls Stripe). Replays answer
--     replay = true. It never changes payment_disputes: won/lost/under_review come only from the Stripe webhook (gateway_event_apply).
--   * dispute_evidence_overview(order or null): payments.resolve; disputes with deadline flags (overdue, due_soon within 72 h) and the latest
--     pack status. The existing dispute_open payment exception stays the alert; the flags make the deadline visible next to the pack.
--   * payments is never touched; the disputed amount and the loss stay in payment_disputes (the L53 margin already reads lost disputes).
--   * Correction round: export is dispute_evidence_export (the snapshot column has no direct grant; every export is logged, only while the dispute is
--     needs_response/under_review and the pack approved); full street address only for reasons fraudulent/product_not_received/unrecognized (else
--     city + country); payment.reference only when it looks like a Stripe id; order_status_log keeps only 'rev N'; lists are capped and a snapshot over
--     60 KB raises dispute_evidence_too_large; the webhook now stores dispute reason and evidence_due_at (see the end of the file).
-- T5.6 cross-country exceptions
--   * pod_exception_costs: append-only cost lines of a pod_exceptions row (reshipment | return_shipping | customs_duty), bearer (brand |
--     customer | gelato_claim), integer cents with explicit currency, destination country copied from the attempt. The bearer is only
--     recorded: no receivable, charge, claim or payment row is created (revenue != cash != profit; customer charge and claim are owner items).
--     A line linked to an L62 reprint (reprint_pod_order_id) carries NO amount: its cost is already the new attempt's billed_cents, and the
--     bearer is copied from pod_reprints (no double count). Duties and taxes are accountant-pending (no DDP/IOSS rule invented).
--   * pod_exception_cost_record(...): service_role only (money). Actor is the L48 one (admin or pod.send). Locks orders -> pod_orders ->
--     pod_exceptions. Idempotent per (exception, request_key). On an OPEN exception the version is checked and a 'cost' entry is appended
--     to the append-only action_log; a resolved exception stays frozen (the cost line is still recorded). At most 20 lines per exception.
--   * No new exception kind: delivery_failed, customs_held, address_issue and returned already exist (CHECK untouched).
-- Error codes (new): dispute_evidence_too_large, pod_exception_cost_conflict, pod_exception_cost_currency, dispute_evidence_not_found, dispute_evidence_not_open, dispute_evidence_invalid, dispute_evidence_limit,
--   dispute_evidence_submitted, dispute_evidence_stale, dispute_evidence_decided, dispute_evidence_overdue, dispute_evidence_not_approved,
--   pod_exception_cost_invalid, pod_exception_cost_limit; existing: forbidden, order_not_found, pod_exception_not_found, pod_order_invalid,
--   pod_exception_actor_invalid, pod_exception_log_full, version_conflict.

create table public.dispute_evidence_packs (
  id            uuid primary key default gen_random_uuid(),
  dispute_id    uuid not null references public.payment_disputes (id) on delete restrict,
  revision      int not null constraint dispute_evidence_packs_revision_check check (revision between 1 and 5),
  order_id      uuid not null references public.orders (id) on delete restrict,
  payment_id    uuid not null references public.payments (id) on delete restrict,
  amount_cents  bigint not null constraint dispute_evidence_packs_amount_check check (amount_cents > 0),
  currency      char(3) not null references public.currencies (code) on delete restrict,
  snapshot      jsonb not null constraint dispute_evidence_packs_snapshot_check
                  check (jsonb_typeof(snapshot) = 'object' and octet_length(snapshot::text) <= 60000),
  snapshot_hash text not null constraint dispute_evidence_packs_hash_check check (snapshot_hash ~ '^[0-9a-f]{64}$'),
  built_by      uuid not null references public.profiles (id) on delete restrict,
  created_at    timestamptz not null default now(),
  constraint dispute_evidence_packs_revision_uniq unique (dispute_id, revision)
);
create index dispute_evidence_packs_order_idx on public.dispute_evidence_packs (order_id);

create table public.dispute_evidence_reviews (
  id         uuid primary key default gen_random_uuid(),
  pack_id    uuid not null references public.dispute_evidence_packs (id) on delete restrict,
  dispute_id uuid not null references public.payment_disputes (id) on delete restrict,
  action     text not null constraint dispute_evidence_reviews_action_check
               check (action in ('approved', 'rejected', 'exported', 'submitted')),
  note       text constraint dispute_evidence_reviews_note_check check (note is null or char_length(note) between 3 and 300),
  actor_id   uuid not null references public.profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  constraint dispute_evidence_reviews_note_required_check check (action in ('approved', 'exported') or note is not null)
);
create index dispute_evidence_reviews_pack_idx on public.dispute_evidence_reviews (pack_id, created_at);

create table public.pod_exception_costs (
  id                   uuid primary key default gen_random_uuid(),
  exception_id         uuid not null references public.pod_exceptions (id) on delete restrict,
  order_id             uuid not null references public.orders (id) on delete restrict,
  pod_order_id         uuid not null,
  country_code         char(2) not null constraint pod_exception_costs_country_check check (country_code ~ '^[A-Z]{2}$'),
  cost_kind            text not null constraint pod_exception_costs_kind_check
                         check (cost_kind in ('reshipment', 'return_shipping', 'customs_duty')),
  bearer               text not null constraint pod_exception_costs_bearer_check
                         check (bearer in ('brand', 'customer', 'gelato_claim')),
  amount_cents         bigint constraint pod_exception_costs_amount_check
                         check (amount_cents is null or amount_cents between 0 and 2147483647),
  currency             char(3) not null references public.currencies (code) on delete restrict,
  reprint_pod_order_id uuid references public.pod_reprints (pod_order_id) on delete restrict,
  request_key          text not null constraint pod_exception_costs_key_check check (char_length(request_key) between 8 and 100),
  note                 text not null constraint pod_exception_costs_note_check check (char_length(note) between 3 and 300),
  recorded_by          uuid not null references public.profiles (id) on delete restrict,
  created_at           timestamptz not null default now(),
  constraint pod_exception_costs_pod_order_fkey foreign key (pod_order_id, order_id)
    references public.pod_orders (id, order_id) on delete restrict,
  constraint pod_exception_costs_key_uniq unique (exception_id, request_key),
  constraint pod_exception_costs_reprint_uniq unique (reprint_pod_order_id),
  constraint pod_exception_costs_reprint_check check (
    (reprint_pod_order_id is null and amount_cents is not null)
    or (reprint_pod_order_id is not null and amount_cents is null and cost_kind = 'reshipment'))
);
create index pod_exception_costs_exception_idx on public.pod_exception_costs (exception_id, created_at);

create trigger dispute_evidence_packs_no_change_trg
  before update or delete on public.dispute_evidence_packs for each row execute function public.shop_block_change();
create trigger dispute_evidence_packs_no_truncate_trg
  before truncate on public.dispute_evidence_packs for each statement execute function public.shop_block_change();
create trigger dispute_evidence_reviews_no_change_trg
  before update or delete on public.dispute_evidence_reviews for each row execute function public.shop_block_change();
create trigger dispute_evidence_reviews_no_truncate_trg
  before truncate on public.dispute_evidence_reviews for each statement execute function public.shop_block_change();
create trigger pod_exception_costs_no_change_trg
  before update or delete on public.pod_exception_costs for each row execute function public.shop_block_change();
create trigger pod_exception_costs_no_truncate_trg
  before truncate on public.pod_exception_costs for each statement execute function public.shop_block_change();

alter table public.dispute_evidence_packs enable row level security;
alter table public.dispute_evidence_reviews enable row level security;
alter table public.pod_exception_costs enable row level security;

create policy "read dispute evidence packs" on public.dispute_evidence_packs for select to authenticated
  using (public.has_action('payments.resolve'));
create policy "read dispute evidence reviews" on public.dispute_evidence_reviews for select to authenticated
  using (public.has_action('payments.resolve'));
create policy "read pod exception costs" on public.pod_exception_costs for select to authenticated
  using (public.has_action('pod.view'));

revoke all on table public.dispute_evidence_packs, public.dispute_evidence_reviews, public.pod_exception_costs
  from public, anon, authenticated, service_role;
grant select on table public.dispute_evidence_reviews, public.pod_exception_costs to authenticated;
grant select (id, dispute_id, revision, order_id, payment_id, amount_cents, currency, snapshot_hash, built_by, created_at)
  on table public.dispute_evidence_packs to authenticated;

create function public.dispute_evidence_cap(p jsonb, p_max int) returns jsonb
language sql immutable set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(q.e order by q.n), '[]'::jsonb)
    from (select t.e, t.n from jsonb_array_elements(p) with ordinality as t(e, n) order by t.n limit p_max) q
$$;

create function public.dispute_evidence_snapshot(p_dispute uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  d public.payment_disputes;
  py public.payments;
  o public.orders;
  c public.shop_checkouts;
  addr jsonb;
  v_name text;
  v_email text;
  v_items jsonb;
  v_ships jsonb;
  v_events jsonb;
  v_mails jsonb;
  v_terms jsonb;
  v_gaps text[] := '{}';
  v_full boolean;
begin
  select * into d from public.payment_disputes where id = p_dispute;
  select * into py from public.payments where id = d.payment_id;
  select o2.* into o from public.orders o2 join public.receivables rc on rc.order_id = o2.id where rc.id = py.receivable_id;
  select * into c from public.shop_checkouts k where k.order_id = o.id order by k.created_at desc limit 1;

  select coalesce(c.customer_name, cu.name), coalesce(c.customer_email, cu.email)
    into v_name, v_email
    from (select 1) x left join public.customers cu on cu.id = o.customer_id;

  select coalesce(
           (select po.ship_to from public.pod_orders po where po.order_id = o.id and po.state not in ('canceled') order by po.attempt_no desc limit 1),
           o.delivery_address, '{}'::jsonb)
    into addr;
  if jsonb_typeof(addr) <> 'object' then
    addr := '{}'::jsonb;
  end if;
  v_full := coalesce(d.reason, '') in ('fraudulent', 'product_not_received', 'unrecognized');

  select coalesce(jsonb_agg(t.j order by t.ord), '[]'::jsonb) into v_items
    from (select jsonb_build_object(
                   'name', left(i.product_name, 200), 'quantity', i.quantity, 'unit_price_cents', i.unit_price_cents,
                   'offer', i.offer, 'art_approved', public.pod_art_approved(i.id)) as j, i.line_no as ord
            from public.order_items i where i.order_id = o.id order by i.line_no limit 50) t;

  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
           'state', s.state, 'carrier', s.carrier, 'tracking_code', s.tracking_code,
           'tracking_url', case when s.tracking_url ~* '^https://' then s.tracking_url end,
           'shipped_at', s.shipped_at, 'delivered_at', s.delivered_at)) order by s.created_at), '[]'::jsonb)
    into v_ships
    from public.pod_shipments s join public.pod_orders po on po.id = s.pod_order_id where po.order_id = o.id;

  select coalesce(jsonb_agg(jsonb_build_object(
           'received_at', e.received_at, 'status', left(regexp_replace(coalesce(e.payload ->> 'status', ''), '[^A-Za-z0-9_ -]', '', 'g'), 40))
           order by e.received_at), '[]'::jsonb)
    into v_events
    from public.pod_events e join public.pod_orders po on po.id = e.pod_order_id
   where po.order_id = o.id and e.state = 'processed';

  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
           'template', split_part(j.dedupe_key, ':', 2), 'state', j.state, 'completed_at', j.completed_at)) order by j.created_at), '[]'::jsonb)
    into v_mails
    from public.jobs j
   where j.kind = 'email.send'
     and (j.dedupe_key = 'email.send:order_confirmation:' || o.id::text
          or j.dedupe_key in (select 'email.send:shipping_notice:' || s.id::text
                                from public.pod_shipments s join public.pod_orders po on po.id = s.pod_order_id where po.order_id = o.id)
          or j.dedupe_key in (select 'email.send:pod_milestone:' || po.id::text || ':delivered'
                                from public.pod_orders po where po.order_id = o.id));

  v_ships := public.dispute_evidence_cap(v_ships, 20);
  v_events := public.dispute_evidence_cap(v_events, 50);
  v_mails := public.dispute_evidence_cap(v_mails, 50);

  if c.id is not null then
    select jsonb_build_object('kind', v.kind, 'locale', v.locale, 'version_label', v.version_label,
                              'content_hash', v.content_hash, 'accepted_at', c.terms_accepted_at)
      into v_terms from public.legal_document_versions v where v.id = c.terms_version_id;
  end if;

  if jsonb_array_length(v_ships) = 0 then
    v_gaps := v_gaps || 'tracking'::text;
  end if;
  if not exists (select 1 from jsonb_array_elements(v_ships) e where e ->> 'state' = 'delivered') then
    v_gaps := v_gaps || 'delivery'::text;
  end if;
  if v_terms is null then
    v_gaps := v_gaps || 'terms'::text;
  end if;
  if jsonb_array_length(v_mails) = 0 then
    v_gaps := v_gaps || 'communications'::text;
  end if;

  return jsonb_strip_nulls(jsonb_build_object(
    'schema', 1,
    'dispute', jsonb_build_object('external_id', d.external_id, 'provider', d.provider, 'reason', d.reason,
                                  'amount_cents', d.amount_cents, 'currency', d.currency, 'opened_at', d.opened_at,
                                  'evidence_due_at', d.evidence_due_at),
    'order', jsonb_build_object('number', o.number, 'created_at', o.created_at, 'currency', o.currency, 'status', o.status),
    'customer', jsonb_build_object('name', left(v_name, 120), 'email', left(v_email, 254)),
    'payment', jsonb_build_object('id', py.id, 'method', py.method, 'amount_cents', py.amount_cents, 'currency', py.currency,
                                  'reference', case when py.reference ~ '^(pi|ch|py)_[A-Za-z0-9]+$' then py.reference end, 'recorded_at', py.recorded_at),
    'items', v_items,
    'shipping_address', jsonb_build_object(
      'recipient', case when v_full then left(coalesce(addr ->> 'recipient', addr ->> 'name'), 120) end,
      'line1', case when v_full then left(addr ->> 'line1', 200) end,
      'line2', case when v_full then left(addr ->> 'line2', 200) end,
      'city', left(addr ->> 'city', 120), 'region', case when v_full then left(addr ->> 'region', 120) end,
      'postalCode', case when v_full then left(addr ->> 'postalCode', 40) end, 'country', left(addr ->> 'country', 2)),
    'shipments', v_ships,
    'delivery_events', v_events,
    'communications', v_mails,
    'terms', v_terms,
    'gaps', to_jsonb(v_gaps)));
end $$;

create function public.dispute_evidence_build(p_dispute uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_actor uuid := auth.uid();
  v_order uuid;
  d public.payment_disputes;
  prev public.dispute_evidence_packs;
  v_has_prev boolean;
  v_snapshot jsonb;
  v_hash text;
  v_id uuid;
begin
  if v_actor is null or not public.has_action('payments.resolve') then
    raise exception 'forbidden';
  end if;
  if p_dispute is null then
    raise exception 'dispute_evidence_invalid';
  end if;
  select rc.order_id into v_order
    from public.payment_disputes x
    join public.payments py on py.id = x.payment_id
    join public.receivables rc on rc.id = py.receivable_id
   where x.id = p_dispute;
  if not found then
    raise exception 'dispute_evidence_not_found';
  end if;
  perform public.order_lock(v_order, null);
  select * into d from public.payment_disputes where id = p_dispute for update;
  if d.state <> 'needs_response' then
    raise exception 'dispute_evidence_not_open';
  end if;

  select * into prev from public.dispute_evidence_packs where dispute_id = d.id order by revision desc limit 1;
  v_has_prev := found;
  if v_has_prev and exists (select 1 from public.dispute_evidence_reviews r where r.pack_id = prev.id and r.action = 'submitted') then
    raise exception 'dispute_evidence_submitted';
  end if;

  v_snapshot := public.dispute_evidence_snapshot(d.id);
  if octet_length(v_snapshot::text) > 60000 then
    raise exception 'dispute_evidence_too_large';
  end if;
  v_hash := encode(sha256(convert_to(v_snapshot::text, 'UTF8')), 'hex');
  if v_has_prev and prev.snapshot_hash = v_hash
     and not exists (select 1 from public.dispute_evidence_reviews r where r.pack_id = prev.id and r.action = 'rejected') then
    return jsonb_build_object('pack_id', prev.id, 'revision', prev.revision, 'snapshot_hash', prev.snapshot_hash, 'replay', true);
  end if;
  if v_has_prev and prev.revision >= 5 then
    raise exception 'dispute_evidence_limit';
  end if;

  insert into public.dispute_evidence_packs
    (dispute_id, revision, order_id, payment_id, amount_cents, currency, snapshot, snapshot_hash, built_by)
  values (d.id, coalesce(prev.revision, 0) + 1, v_order, d.payment_id, d.amount_cents, d.currency, v_snapshot, v_hash, v_actor)
  returning id into v_id;
  insert into public.order_status_log (order_id, action, from_status, to_status, reason, actor_id)
  select o.id, 'dispute_evidence_built', o.status, o.status, left('rev ' || (coalesce(prev.revision, 0) + 1)::text || ' ' || v_hash, 300), v_actor
    from public.orders o where o.id = v_order;
  return jsonb_build_object('pack_id', v_id, 'revision', coalesce(prev.revision, 0) + 1, 'snapshot_hash', v_hash, 'replay', false);
end $$;

create function public.dispute_evidence_decide(p_pack uuid, p_action text, p_note text default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_actor uuid := auth.uid();
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  pk public.dispute_evidence_packs;
  d public.payment_disputes;
  v_latest int;
  v_approved boolean;
  v_rejected boolean;
  v_submitted boolean;
begin
  if v_actor is null or not public.has_action('payments.resolve') then
    raise exception 'forbidden';
  end if;
  if p_pack is null or p_action is null or p_action <> all (array['approved', 'rejected', 'submitted'])
     or (v_note is not null and char_length(v_note) not between 3 and 300)
     or (p_action in ('rejected', 'submitted') and v_note is null) then
    raise exception 'dispute_evidence_invalid';
  end if;
  select * into pk from public.dispute_evidence_packs where id = p_pack;
  if not found then
    raise exception 'dispute_evidence_not_found';
  end if;
  perform public.order_lock(pk.order_id, null);
  select * into d from public.payment_disputes where id = pk.dispute_id for update;
  select max(revision) into v_latest from public.dispute_evidence_packs where dispute_id = pk.dispute_id;
  if pk.revision <> v_latest then
    raise exception 'dispute_evidence_stale';
  end if;

  select coalesce(bool_or(r.action = 'approved'), false), coalesce(bool_or(r.action = 'rejected'), false),
         coalesce(bool_or(r.action = 'submitted'), false)
    into v_approved, v_rejected, v_submitted
    from public.dispute_evidence_reviews r where r.pack_id = pk.id;

  if p_action = 'approved' then
    if v_approved then
      return jsonb_build_object('pack_id', pk.id, 'action', p_action, 'replay', true);
    end if;
    if v_rejected or v_submitted then
      raise exception 'dispute_evidence_decided';
    end if;
    if d.state <> 'needs_response' then
      raise exception 'dispute_evidence_not_open';
    end if;
    if d.evidence_due_at is not null and d.evidence_due_at <= now() then
      raise exception 'dispute_evidence_overdue';
    end if;
  elsif p_action = 'rejected' then
    if v_rejected then
      return jsonb_build_object('pack_id', pk.id, 'action', p_action, 'replay', true);
    end if;
    if v_approved or v_submitted then
      raise exception 'dispute_evidence_decided';
    end if;
    if d.state <> 'needs_response' then
      raise exception 'dispute_evidence_not_open';
    end if;
  else
    if not v_approved or v_rejected then
      raise exception 'dispute_evidence_not_approved';
    end if;
    if v_submitted then
      return jsonb_build_object('pack_id', pk.id, 'action', p_action, 'replay', true);
    end if;
    if d.state <> all (array['needs_response', 'under_review']) then
      raise exception 'dispute_evidence_not_open';
    end if;
  end if;

  insert into public.dispute_evidence_reviews (pack_id, dispute_id, action, note, actor_id)
  values (pk.id, pk.dispute_id, p_action, v_note, v_actor);
  insert into public.order_status_log (order_id, action, from_status, to_status, reason, actor_id)
  select o.id, 'dispute_evidence_' || p_action, o.status, o.status, 'rev ' || pk.revision::text, v_actor
    from public.orders o where o.id = pk.order_id;
  return jsonb_build_object('pack_id', pk.id, 'action', p_action, 'replay', false);
end $$;

create function public.dispute_evidence_export(p_pack uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_actor uuid := auth.uid();
  pk public.dispute_evidence_packs;
  d public.payment_disputes;
  v_latest int;
  v_approved boolean;
  v_rejected boolean;
begin
  if v_actor is null or not public.has_action('payments.resolve') then
    raise exception 'forbidden';
  end if;
  if p_pack is null then
    raise exception 'dispute_evidence_invalid';
  end if;
  select * into pk from public.dispute_evidence_packs where id = p_pack;
  if not found then
    raise exception 'dispute_evidence_not_found';
  end if;
  perform public.order_lock(pk.order_id, null);
  select * into d from public.payment_disputes where id = pk.dispute_id for update;
  select max(revision) into v_latest from public.dispute_evidence_packs where dispute_id = pk.dispute_id;
  if pk.revision <> v_latest then
    raise exception 'dispute_evidence_stale';
  end if;
  select coalesce(bool_or(r.action = 'approved'), false), coalesce(bool_or(r.action = 'rejected'), false)
    into v_approved, v_rejected from public.dispute_evidence_reviews r where r.pack_id = pk.id;
  if not v_approved or v_rejected then
    raise exception 'dispute_evidence_not_approved';
  end if;
  if d.state <> all (array['needs_response', 'under_review']) then
    raise exception 'dispute_evidence_not_open';
  end if;
  insert into public.dispute_evidence_reviews (pack_id, dispute_id, action, actor_id)
  values (pk.id, pk.dispute_id, 'exported', v_actor);
  insert into public.order_status_log (order_id, action, from_status, to_status, reason, actor_id)
  select o.id, 'dispute_evidence_exported', o.status, o.status, 'rev ' || pk.revision::text, v_actor
    from public.orders o where o.id = pk.order_id;
  return jsonb_build_object('id', pk.id, 'revision', pk.revision, 'snapshot_hash', pk.snapshot_hash, 'snapshot', pk.snapshot);
end $$;

create function public.dispute_evidence_overview(p_order uuid default null) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null or not public.has_action('payments.resolve') then
    raise exception 'forbidden';
  end if;
  return coalesce((
    select jsonb_agg(q.item order by q.due_at nulls last, q.opened_at)
      from (
        select d.evidence_due_at as due_at, d.opened_at,
               jsonb_strip_nulls(jsonb_build_object(
                 'dispute_id', d.id, 'external_id', d.external_id, 'order_id', rc.order_id, 'order_number', o.number,
                 'state', d.state, 'reason', d.reason, 'amount_cents', d.amount_cents, 'currency', d.currency,
                 'opened_at', d.opened_at, 'evidence_due_at', d.evidence_due_at,
                 'due_state', case when d.state <> 'needs_response' or d.evidence_due_at is null then null
                                   when d.evidence_due_at <= now() then 'overdue'
                                   when d.evidence_due_at <= now() + interval '72 hours' then 'due_soon'
                                   else 'ok' end,
                 'pack_id', pk.id, 'pack_revision', pk.revision, 'pack_hash', pk.snapshot_hash, 'pack_built_at', pk.created_at,
                 'pack_status', case when pk.id is null then null
                                     when st.submitted then 'submitted'
                                     when st.rejected then 'rejected'
                                     when st.approved then 'approved'
                                     else 'draft' end)) as item
          from public.payment_disputes d
          join public.payments py on py.id = d.payment_id
          join public.receivables rc on rc.id = py.receivable_id
          join public.orders o on o.id = rc.order_id
          left join lateral (
            select x.* from public.dispute_evidence_packs x where x.dispute_id = d.id order by x.revision desc limit 1
          ) pk on true
          left join lateral (
            select coalesce(bool_or(r.action = 'approved'), false) as approved, coalesce(bool_or(r.action = 'rejected'), false) as rejected,
                   coalesce(bool_or(r.action = 'submitted'), false) as submitted
              from public.dispute_evidence_reviews r where r.pack_id = pk.id
          ) st on true
         where (p_order is not null and rc.order_id = p_order)
            or (p_order is null and d.state in ('needs_response', 'under_review'))
         order by d.evidence_due_at nulls last, d.opened_at
         limit 50
      ) q), '[]'::jsonb);
end $$;

create function public.pod_exception_cost_record(
  p_exception uuid, p_version int, p_actor uuid, p_request_key text, p_cost_kind text, p_bearer text, p_amount_cents bigint,
  p_currency text, p_reprint_pod_order uuid, p_note text
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_key text := nullif(btrim(coalesce(p_request_key, '')), '');
  v_currency text := upper(nullif(btrim(coalesce(p_currency, '')), ''));
  v_order uuid;
  v_bearer text := p_bearer;
  v_amount bigint := p_amount_cents;
  v_country text;
  o public.orders;
  p public.pod_orders;
  e public.pod_exceptions;
  c public.pod_exception_costs;
  rp public.pod_reprints;
  v_id uuid;
begin
  perform public.pod_exception_actor_check(p_actor);
  if p_exception is null or v_key is null or char_length(v_key) not between 8 and 100
     or v_note is null or char_length(v_note) not between 3 and 300
     or p_cost_kind is null or p_cost_kind <> all (array['reshipment', 'return_shipping', 'customs_duty']) then
    raise exception 'pod_exception_cost_invalid';
  end if;
  if p_reprint_pod_order is null then
    if p_bearer is null or p_bearer <> all (array['brand', 'customer', 'gelato_claim'])
       or p_amount_cents is null or p_amount_cents not between 0 and 2147483647
       or v_currency is null or v_currency !~ '^[A-Z]{3}$'
       or not exists (select 1 from public.currencies cu where cu.code = v_currency) then
      raise exception 'pod_exception_cost_invalid';
    end if;
  elsif p_bearer is not null or p_amount_cents is not null or p_cost_kind <> 'reshipment' then
    raise exception 'pod_exception_cost_invalid';
  end if;

  select order_id into v_order from public.pod_exceptions where id = p_exception;
  if not found then
    raise exception 'pod_exception_not_found';
  end if;
  o := public.order_lock(v_order, null);
  select * into e from public.pod_exceptions where id = p_exception;
  if e.pod_order_id is null then
    raise exception 'pod_order_invalid';
  end if;
  select * into p from public.pod_orders where id = e.pod_order_id for share;
  select * into e from public.pod_exceptions where id = p_exception for update;

  if p_reprint_pod_order is not null then
    select * into rp from public.pod_reprints
     where pod_order_id = p_reprint_pod_order and order_id = e.order_id and previous_pod_order_id = e.pod_order_id;
    if not found then
      raise exception 'pod_exception_cost_invalid';
    end if;
    v_bearer := rp.cost_bearer;
    v_currency := rp.currency;
    v_amount := null;
  end if;

  select * into c from public.pod_exception_costs where exception_id = e.id and request_key = v_key;
  if found then
    if c.cost_kind <> p_cost_kind or c.bearer <> v_bearer or c.amount_cents is distinct from v_amount
       or c.currency <> v_currency or c.reprint_pod_order_id is distinct from p_reprint_pod_order then
      raise exception 'pod_exception_cost_conflict';
    end if;
    return jsonb_build_object('cost_id', c.id, 'exception_id', e.id, 'version', e.version, 'state', e.state, 'replay', true);
  end if;
  if v_currency <> all (array[o.currency::text, p.currency::text]) then
    raise exception 'pod_exception_cost_currency';
  end if;
  if e.state = 'open' and (p_version is null or p_version <> e.version) then
    raise exception 'version_conflict';
  end if;
  if (select count(*) from public.pod_exception_costs x where x.exception_id = e.id) >= 20 then
    raise exception 'pod_exception_cost_limit';
  end if;

  v_country := upper(btrim(coalesce(p.ship_to ->> 'country', '')));
  if v_country !~ '^[A-Z]{2}$' then
    raise exception 'pod_order_invalid';
  end if;
  if e.state = 'open' and octet_length(e.action_log::text) + 600 > 20000 then
    raise exception 'pod_exception_log_full';
  end if;

  insert into public.pod_exception_costs
    (exception_id, order_id, pod_order_id, country_code, cost_kind, bearer, amount_cents, currency, reprint_pod_order_id,
     request_key, note, recorded_by)
  values (e.id, e.order_id, p.id, v_country, p_cost_kind, v_bearer, v_amount, v_currency, p_reprint_pod_order, v_key, v_note, p_actor)
  returning id into v_id;
  if e.state = 'open' then
    update public.pod_exceptions
       set action_log = e.action_log || jsonb_build_array(jsonb_build_object(
             'at', now(), 'by', p_actor, 'type', 'cost',
             'text', left(p_cost_kind || '/' || v_bearer || ' ' || coalesce(v_amount::text || ' ' || v_currency, 'reprint') || ': ' || v_note, 300)))
     where id = e.id returning * into e;
  end if;

  insert into public.order_status_log (order_id, action, from_status, to_status, reason, actor_id)
  values (o.id, 'pod_exception_cost', o.status, o.status,
          left(e.kind || ' ' || v_country || ' ' || p_cost_kind || '/' || v_bearer || ' ' || coalesce(v_amount::text || ' ' || v_currency, 'reprint'), 300),
          p_actor);
  return jsonb_build_object('cost_id', v_id, 'exception_id', e.id, 'version', e.version, 'state', e.state, 'replay', false);
end $$;

revoke all on function public.dispute_evidence_snapshot(uuid) from public, anon, authenticated, service_role;
revoke all on function public.dispute_evidence_build(uuid) from public, anon, service_role;
grant execute on function public.dispute_evidence_build(uuid) to authenticated;
revoke all on function public.dispute_evidence_decide(uuid, text, text) from public, anon, service_role;
grant execute on function public.dispute_evidence_decide(uuid, text, text) to authenticated;
revoke all on function public.dispute_evidence_export(uuid) from public, anon, service_role;
grant execute on function public.dispute_evidence_export(uuid) to authenticated;
revoke all on function public.dispute_evidence_cap(jsonb, int) from public, anon, authenticated, service_role;
revoke all on function public.dispute_evidence_overview(uuid) from public, anon, service_role;
grant execute on function public.dispute_evidence_overview(uuid) to authenticated;
revoke all on function public.pod_exception_cost_record(uuid, int, uuid, text, text, text, bigint, text, uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function public.pod_exception_cost_record(uuid, int, uuid, text, text, text, bigint, text, uuid, text) to service_role;

-- Dispute facts from the webhook (diffed against LATEST: gateway_event_payload_sanitize in 20261205000100_gateway_event_ingest.sql and
-- gateway_event_dispute in 20261204000100_refunds_disputes.sql). The sanitized inbox payload now keeps dispute.reason (a-z0-9_, 100) and
-- dispute.evidenceDueAt (ISO UTC); gateway_event_dispute stores reason on insert (immutable afterwards, guard) and evidence_due_at on insert and
-- on later events while the dispute is still open. Nothing else changed.

create or replace function public.gateway_event_payload_sanitize(p jsonb) returns jsonb
language sql immutable set search_path = public as $$
  with t as (
    select
      case when jsonb_typeof(p -> 'refs') = 'object' then p -> 'refs' else '{}'::jsonb end as refs,
      case when jsonb_typeof(p -> 'money') = 'object' then p -> 'money' else null end as money
  ), r as (
    select t.*,
      case when jsonb_typeof(t.refs -> 'reference') = 'object' then t.refs -> 'reference' else null end as ref
      from t
  )
  select jsonb_strip_nulls(jsonb_build_object(
    'kind', case when jsonb_typeof(p -> 'kind') = 'string' then left(p ->> 'kind', 40) end,
    'apiVersion', case when jsonb_typeof(p -> 'apiVersion') = 'string' then left(p ->> 'apiVersion', 40) end,
    'reason', case when jsonb_typeof(p -> 'reason') = 'string'
                   then left(regexp_replace(p ->> 'reason', '[^a-z0-9_.:-]', '', 'gi'), 100) end,
    'refs', (select jsonb_build_object(
        'sessionId', case when jsonb_typeof(r.refs -> 'sessionId') = 'string' then left(r.refs ->> 'sessionId', 200) end,
        'paymentId', case when jsonb_typeof(r.refs -> 'paymentId') = 'string' then left(r.refs ->> 'paymentId', 200) end,
        'chargeId', case when jsonb_typeof(r.refs -> 'chargeId') = 'string' then left(r.refs ->> 'chargeId', 200) end,
        'refundId', case when jsonb_typeof(r.refs -> 'refundId') = 'string' then left(r.refs ->> 'refundId', 200) end,
        'refundRowId', case when jsonb_typeof(r.refs -> 'refundRowId') = 'string'
                            then left(r.refs ->> 'refundRowId', 200) end,
        'disputeId', case when jsonb_typeof(r.refs -> 'disputeId') = 'string' then left(r.refs ->> 'disputeId', 200) end,
        'reference', case when r.ref is not null and r.ref ->> 'kind' in ('receivable', 'checkout')
                               and jsonb_typeof(r.ref -> 'id') = 'string'
                          then jsonb_build_object('kind', r.ref ->> 'kind', 'id', left(r.ref ->> 'id', 200)) end)
        from r),
    'money', (select case when r.money is not null
                          then jsonb_build_object(
                            'amountCents', case when jsonb_typeof(r.money -> 'amountCents') = 'number'
                                                 and (r.money ->> 'amountCents') ~ '^[0-9]{1,15}$'
                                                then (r.money ->> 'amountCents')::bigint end,
                            'currency', case when jsonb_typeof(r.money -> 'currency') = 'string'
                                             then left(upper(r.money ->> 'currency'), 10) end) end
                from r),
    'method', case when p ->> 'method' in ('card', 'mbway', 'transfer', 'other') then p ->> 'method' end,
    'methodDetail', public.payments_method_detail_sanitize(p -> 'methodDetail'),
    'objectStatus', case when jsonb_typeof(p -> 'objectStatus') = 'string' then left(p ->> 'objectStatus', 100) end,
    'refundedTotalCents', case when jsonb_typeof(p -> 'refundedTotalCents') = 'number'
                                and (p ->> 'refundedTotalCents') ~ '^[0-9]{1,15}$'
                               then (p ->> 'refundedTotalCents')::bigint end,
    'currency', case when jsonb_typeof(p -> 'currency') = 'string' then left(upper(p ->> 'currency'), 10) end,
    'dispute', case when jsonb_typeof(p -> 'dispute') = 'object' then jsonb_build_object(
        'reason', case when jsonb_typeof(p #> '{dispute,reason}') = 'string'
                        then left(regexp_replace(lower(p #>> '{dispute,reason}'), '[^a-z0-9_]', '', 'g'), 100) end,
        'evidenceDueAt', case when jsonb_typeof(p #> '{dispute,evidenceDueAt}') = 'string'
                                  and (p #>> '{dispute,evidenceDueAt}') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(.[0-9]+)?Z$'
                             then p #>> '{dispute,evidenceDueAt}' end) end))
$$;

create or replace function public.gateway_event_dispute(ev public.payment_gateway_events, p_amount bigint, p_currency text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_kind text := ev.payload ->> 'kind';
  v_did text := nullif(btrim(ev.payload #>> '{refs,disputeId}'), '');
  v_pay text := nullif(btrim(ev.payload #>> '{refs,paymentId}'), '');
  v_status text := lower(coalesce(nullif(btrim(ev.payload ->> 'objectStatus'), ''), ''));
  v_state text;
  v_session uuid;
  orig public.payments;
  d public.payment_disputes;
  v_terminal boolean;
  v_details jsonb;
  v_reason text := nullif(left(regexp_replace(lower(coalesce(ev.payload #>> '{dispute,reason}', '')), '[^a-z0-9_]', '', 'g'), 100), '');
  v_due timestamptz;
begin
  begin
    v_due := (ev.payload #>> '{dispute,evidenceDueAt}')::timestamptz;
  exception when others then
    v_due := null;
  end;
  p_currency := upper(nullif(btrim(p_currency), ''));
  if v_did is null or v_pay is null or char_length(v_did) > 200 or char_length(v_pay) > 200
     or p_amount is null or p_amount <= 0 or p_currency is null then
    perform public.payment_exception_open('unknown_event', null, ev.id, 'unmappable:' || ev.provider || ':' || ev.event_id,
      jsonb_build_object('reason', 'dispute_unmappable', 'dispute_ref', left(v_did, 200), 'payment_ref', left(v_pay, 200),
                         'amount_cents', p_amount, 'currency', p_currency));
    return public.gateway_event_outcome('processed', null, null, null, 'unmappable');
  end if;
  v_state := case v_status
    when 'needs_response' then 'needs_response'
    when 'warning_needs_response' then 'needs_response'
    when 'under_review' then 'under_review'
    when 'warning_under_review' then 'under_review'
    when 'won' then 'won'
    when 'lost' then 'lost'
    when 'warning_closed' then 'closed'
    when 'charge_refunded' then 'closed'
  end;
  if v_state is null and v_kind = 'dispute.opened' then
    v_state := 'needs_response';
  end if;
  if v_state is null then
    return public.gateway_event_outcome('ignored', 'dispute_status_unknown', null, null);
  end if;
  v_terminal := v_state in ('won', 'lost', 'closed');

  select * into orig from public.payments
   where provider = ev.provider and external_ref = v_pay and kind = 'receipt' and source = 'gateway';
  if not found then
    return public.gateway_event_wait_receipt(ev, 'dispute');
  end if;
  v_session := public.gateway_event_peek_session(ev);
  perform 1 from public.receivables where id = orig.receivable_id for update;
  perform public.payment_exception_resolve('receipt_missing:' || ev.provider || ':' || ev.event_id, 'receipt_arrived');

  if p_currency <> orig.currency then
    perform public.payment_exception_open('currency_mismatch', null, ev.id,
      'dispute_currency_mismatch:' || ev.provider || ':' || v_did,
      jsonb_build_object('reason', 'dispute', 'dispute_ref', v_did, 'payment_ref', v_pay,
                         'receivable_id', orig.receivable_id, 'expected_currency', orig.currency,
                         'received_currency', p_currency, 'amount_cents', p_amount));
    return public.gateway_event_outcome('processed', null, v_session, null, 'currency_mismatch');
  end if;
  if p_amount > orig.amount_cents then
    perform public.payment_exception_open('amount_mismatch', null, ev.id,
      'dispute_amount_mismatch:' || ev.provider || ':' || v_did,
      jsonb_build_object('reason', 'dispute', 'dispute_ref', v_did, 'payment_ref', v_pay,
                         'receivable_id', orig.receivable_id, 'payment_amount_cents', orig.amount_cents,
                         'received_amount_cents', p_amount));
    return public.gateway_event_outcome('processed', null, v_session, null, 'amount_mismatch');
  end if;

  select * into d from public.payment_disputes where provider = ev.provider and external_id = v_did for update;
  if not found then
    insert into public.payment_disputes (provider, external_id, payment_id, state, amount_cents, currency, closed_at, outcome, reason, evidence_due_at)
    values (ev.provider, v_did, orig.id, v_state, p_amount, orig.currency, case when v_terminal then now() end,
            case when v_terminal then left(v_status, 200) end, v_reason, v_due)
    returning * into d;
  elsif d.payment_id <> orig.id then
    perform public.payment_exception_open('unknown_event', null, ev.id, 'dispute_payment_mismatch:' || ev.provider || ':' || v_did,
      jsonb_build_object('reason', 'dispute_payment_mismatch', 'dispute_ref', v_did, 'payment_ref', v_pay,
                         'receivable_id', orig.receivable_id));
    return public.gateway_event_outcome('processed', null, v_session, null, 'dispute_payment_mismatch');
  elsif v_state <> d.state
        and (d.state || '>' || v_state) = any (array[
          'needs_response>under_review', 'needs_response>won', 'needs_response>lost', 'needs_response>closed',
          'under_review>won', 'under_review>lost', 'under_review>closed']) then
    update public.payment_disputes
       set state = v_state, closed_at = case when v_terminal then now() end,
           outcome = case when v_terminal then left(v_status, 200) end
     where id = d.id
    returning * into d;
  end if;
  if v_due is not null and d.state in ('needs_response', 'under_review') and d.evidence_due_at is distinct from v_due then
    update public.payment_disputes set evidence_due_at = v_due where id = d.id returning * into d;
  end if;

  v_details := jsonb_build_object('dispute_ref', v_did, 'payment_id', orig.id, 'payment_ref', v_pay,
                                  'receivable_id', orig.receivable_id, 'amount_cents', d.amount_cents,
                                  'currency', d.currency, 'reason', d.reason, 'state', d.state);
  if d.state in ('needs_response', 'under_review') then
    perform public.payment_exception_open('dispute_open', v_session, ev.id, 'dispute:' || v_did || ':open', v_details);
  elsif d.state = 'lost' then
    perform public.payment_exception_open('dispute_lost', v_session, ev.id, 'dispute:' || v_did || ':lost', v_details);
  elsif d.state = 'won' then
    perform public.payment_exception_resolve('dispute:' || v_did || ':open', 'won');
  elsif d.state = 'closed' then
    perform public.payment_exception_resolve('dispute:' || v_did || ':open', 'closed');
  end if;

  if d.state in ('needs_response', 'under_review', 'lost')
     and public.payment_dispute_exposure(orig.id) > orig.amount_cents then
    perform public.payment_exception_open('unknown_event', v_session, ev.id, 'dispute_exposure:' || v_did,
      v_details || jsonb_build_object('reason', 'dispute_exposure_exceeds_payment',
                                      'exposure_cents', public.payment_dispute_exposure(orig.id),
                                      'payment_amount_cents', orig.amount_cents));
  end if;
  return public.gateway_event_outcome('processed', null, v_session, null, 'dispute_' || d.state);
end $$;
