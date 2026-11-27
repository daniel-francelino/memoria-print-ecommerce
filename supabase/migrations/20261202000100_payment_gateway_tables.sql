-- Gateway tables (sessions, event inbox, refunds, disputes, exceptions) and the job queue.
-- This migration stores facts and enforces invariants; it processes nothing. The functions that write the
-- payment tables (payment_session_create, payments_record_gateway, gateway_event_process) arrive in L19.
--
-- Error codes raised here (mapped to Portuguese in the app):
--   gateway_record_immutable, gateway_record_invalid, payment_state_transition_invalid,
--   payment_session_order_mismatch, refund_payment_mismatch, gateway_payment_manual_blocked,
--   refund_blocked_dispute, job_invalid, job_not_found, job_lock_lost; reused: receivable_not_found,
--   currency_mismatch, refund_exceeds, refund_original_invalid, reverse_blocked.
--
-- Rules kept by the database:
--   * Money is bigint cents with an explicit currency (FK currencies). A currency other than the base needs the
--     owner's release (money_currency_guard) and must match the receivable / payment it refers to.
--   * States only move forward: a stuck event is recovered through failed, a dead job stays dead until a requeue
--     function exists (L22). Every table rejects delete and truncate (trigger) and nobody, service_role
--     included, holds the delete or truncate privilege.
--   * Staff read with payments.view (sessions, refunds, disputes) or payments.gateway (events, exceptions,
--     jobs). No write policy and no write privilege for authenticated: writes go through functions.
--   * The job functions run only as service_role (revoke from public, anon and authenticated).
--   * Payloads and last_error never hold card data; the raw event payload may hold the customer's e-mail and
--     address, so the table is read only with payments.gateway and the payload can be redacted once.
--
-- R3 (L14): refund_payment and reverse_payment may no longer touch a payments row with source = 'gateway'.
-- R6 (L14): payments.method_detail keeps only an allowed list of keys with short string values.
-- Also: a gateway row cannot be a cash movement (I1, L14).
--
-- BEFORE APPLYING ON A REMOTE DATABASE (B4): the two new CHECKs on payments validate existing rows, and payments
-- is immutable, so a violating row would abort the migration. Run first, expecting zero rows:
--   select id from public.payments
--    where not public.payments_method_detail_valid(method_detail) or (source <> 'manual' and method = 'cash');
-- (create the function in a scratch schema, or run the select after the function but before the alter).
--
-- DI-31 (refund limit = amount to refund), DI-32 (disputes open or lost block refunds, no automatic ledger
-- movement) and the L18 reviews (F1 to F3, M1 to M6, B1 to B4) are applied here: this file was never applied.

-- payments: method_detail allowed keys, no cash from the gateway --------------------------------------------

create function public.payments_method_detail_valid(d jsonb) returns boolean
language sql immutable as $$
  select case
    when d is null then true
    when jsonb_typeof(d) <> 'object' then false
    else not exists (
      select 1
        from jsonb_each(d) e
       where e.key <> all (array['brand', 'country', 'funding', 'last4', 'network', 'type', 'wallet'])
          or jsonb_typeof(e.value) <> 'string'
          or char_length(e.value #>> '{}') not between 1 and 40
          or regexp_replace(e.value #>> '{}', '[ ./_-]', '', 'g') ~ '[0-9]{12,}'
          or (e.key = 'last4' and (e.value #>> '{}') !~ '^[0-9]{4}$')
          or (e.key = 'country' and (e.value #>> '{}') !~ '^[A-Za-z]{2}$')
    )
  end
$$;

alter table public.payments
  add constraint payments_method_detail_keys_check check (public.payments_method_detail_valid(method_detail)),
  add constraint payments_gateway_method_check check (source = 'manual' or method <> 'cash');

-- Sessions --------------------------------------------------------------------------------------------------

create table public.payment_sessions (
  id              uuid primary key default gen_random_uuid(),
  provider        text not null constraint payment_sessions_provider_check
                    check (provider ~ '^[a-z][a-z0-9_]{0,39}$'),
  external_id     text constraint payment_sessions_external_id_check
                    check (external_id is null or char_length(external_id) between 1 and 200),
  kind            text not null constraint payment_sessions_kind_check check (kind in ('receivable', 'checkout')),
  receivable_id   uuid references public.receivables (id) on delete restrict,
  order_id        uuid references public.orders (id) on delete restrict,
  checkout_id     uuid,
  amount_cents    bigint not null constraint payment_sessions_amount_check check (amount_cents > 0),
  currency        char(3) not null references public.currencies (code) on delete restrict,
  allowed_methods text[] not null default '{}'::text[] constraint payment_sessions_methods_check
                    check (cardinality(allowed_methods) <= 20 and array_position(allowed_methods, null) is null),
  state           text not null default 'created' constraint payment_sessions_state_check
                    check (state in ('created', 'open', 'processing', 'succeeded', 'failed', 'expired', 'canceled')),
  expires_at      timestamptz not null,
  url_hint        text constraint payment_sessions_url_hint_check
                    check (url_hint is null or char_length(url_hint) <= 200),
  idempotency_key text not null constraint payment_sessions_idempotency_key_check
                    check (char_length(idempotency_key) between 1 and 200),
  superseded_by   uuid references public.payment_sessions (id) on delete restrict,
  version         int not null default 1,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  constraint payment_sessions_provider_external_uniq unique (provider, external_id),
  constraint payment_sessions_idempotency_uniq unique (idempotency_key),
  constraint payment_sessions_target_check check (
    (kind = 'receivable' and receivable_id is not null and checkout_id is null)
    or (kind = 'checkout' and checkout_id is not null and receivable_id is null)),
  constraint payment_sessions_external_required_check check (
    external_id is not null or state = 'created' or state = 'failed' or state = 'expired' or state = 'canceled'),
  constraint payment_sessions_expiry_check check (expires_at > created_at),
  constraint payment_sessions_superseded_check check (superseded_by is null or superseded_by <> id)
);
create unique index payment_sessions_one_active_receivable_uniq
  on public.payment_sessions (receivable_id)
  where kind = 'receivable' and state in ('created', 'open', 'processing');
create unique index payment_sessions_one_active_checkout_uniq
  on public.payment_sessions (checkout_id)
  where kind = 'checkout' and state in ('created', 'open', 'processing');
create index payment_sessions_receivable_idx on public.payment_sessions (receivable_id) where receivable_id is not null;
create index payment_sessions_checkout_idx on public.payment_sessions (checkout_id) where checkout_id is not null;
create index payment_sessions_order_idx on public.payment_sessions (order_id) where order_id is not null;
create index payment_sessions_expiry_idx on public.payment_sessions (expires_at)
  where state in ('created', 'open', 'processing');

-- Event inbox -----------------------------------------------------------------------------------------------

create table public.payment_gateway_events (
  id                  uuid primary key default gen_random_uuid(),
  provider            text not null constraint payment_gateway_events_provider_check
                        check (provider ~ '^[a-z][a-z0-9_]{0,39}$'),
  event_id            text not null constraint payment_gateway_events_event_id_check
                        check (char_length(event_id) between 1 and 200),
  type                text not null constraint payment_gateway_events_type_check
                        check (char_length(type) between 1 and 200),
  livemode            boolean not null,
  payload             jsonb not null constraint payment_gateway_events_payload_check
                        check (jsonb_typeof(payload) = 'object' and octet_length(payload::text) <= 1048576),
  state               text not null default 'received' constraint payment_gateway_events_state_check
                        check (state in ('received', 'processing', 'processed', 'ignored', 'failed')),
  attempts            int not null default 0 constraint payment_gateway_events_attempts_check check (attempts >= 0),
  next_attempt_at     timestamptz,
  last_error          text constraint payment_gateway_events_last_error_check
                        check (last_error is null or char_length(last_error) <= 500),
  received_at         timestamptz not null default now(),
  processed_at        timestamptz,
  payload_redacted_at timestamptz,
  session_id          uuid references public.payment_sessions (id) on delete restrict,
  payment_id          uuid references public.payments (id) on delete restrict,
  constraint payment_gateway_events_provider_event_uniq unique (provider, event_id),
  constraint payment_gateway_events_processed_check check (
    (state = 'processed' or state = 'ignored') = (processed_at is not null)),
  constraint payment_gateway_events_redacted_check check (
    payload_redacted_at is null or payload = '{"redacted": true}'::jsonb)
);
create index payment_gateway_events_queue_idx on public.payment_gateway_events (next_attempt_at, received_at)
  where state = 'received' or state = 'failed';
create index payment_gateway_events_received_idx on public.payment_gateway_events (received_at);
create index payment_gateway_events_session_idx on public.payment_gateway_events (session_id)
  where session_id is not null;
create index payment_gateway_events_payment_idx on public.payment_gateway_events (payment_id)
  where payment_id is not null;

-- Refunds ---------------------------------------------------------------------------------------------------

create table public.payment_refunds (
  id                  uuid primary key default gen_random_uuid(),
  receivable_id       uuid not null references public.receivables (id) on delete restrict,
  original_payment_id uuid not null references public.payments (id) on delete restrict,
  provider            text not null constraint payment_refunds_provider_check
                        check (provider ~ '^[a-z][a-z0-9_]{0,39}$'),
  external_id         text constraint payment_refunds_external_id_check
                        check (external_id is null or char_length(external_id) between 1 and 200),
  amount_cents        bigint not null constraint payment_refunds_amount_check check (amount_cents > 0),
  currency            char(3) not null references public.currencies (code) on delete restrict,
  state               text not null default 'requested' constraint payment_refunds_state_check
                        check (state in ('requested', 'pending', 'succeeded', 'failed', 'canceled')),
  reason              text not null constraint payment_refunds_reason_check
                        check (char_length(btrim(reason)) between 1 and 300),
  requested_by        uuid,
  idempotency_key     text not null constraint payment_refunds_idempotency_key_check
                        check (char_length(idempotency_key) between 1 and 200),
  payment_id          uuid references public.payments (id) on delete restrict,
  version             int not null default 1,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint payment_refunds_idempotency_uniq unique (idempotency_key),
  constraint payment_refunds_provider_external_uniq unique (provider, external_id),
  constraint payment_refunds_payment_uniq unique (payment_id),
  constraint payment_refunds_ledger_check check (payment_id is null or state = 'succeeded'),
  constraint payment_refunds_external_required_check check (
    external_id is not null or (state <> 'pending' and state <> 'succeeded'))
);
create index payment_refunds_receivable_idx on public.payment_refunds (receivable_id);
create index payment_refunds_original_idx on public.payment_refunds (original_payment_id);
create index payment_refunds_open_idx on public.payment_refunds (state) where state = 'requested' or state = 'pending';

-- Disputes --------------------------------------------------------------------------------------------------

create table public.payment_disputes (
  id              uuid primary key default gen_random_uuid(),
  provider        text not null constraint payment_disputes_provider_check
                    check (provider ~ '^[a-z][a-z0-9_]{0,39}$'),
  external_id     text not null constraint payment_disputes_external_id_check
                    check (char_length(external_id) between 1 and 200),
  payment_id      uuid not null references public.payments (id) on delete restrict,
  state           text not null default 'needs_response' constraint payment_disputes_state_check
                    check (state in ('needs_response', 'under_review', 'won', 'lost', 'closed')),
  reason          text constraint payment_disputes_reason_check check (reason is null or char_length(reason) <= 200),
  amount_cents    bigint not null constraint payment_disputes_amount_check check (amount_cents > 0),
  currency        char(3) not null references public.currencies (code) on delete restrict,
  evidence_due_at timestamptz,
  opened_at       timestamptz not null default now(),
  closed_at       timestamptz,
  outcome         text constraint payment_disputes_outcome_check check (outcome is null or char_length(outcome) <= 200),
  version         int not null default 1,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint payment_disputes_provider_external_uniq unique (provider, external_id),
  constraint payment_disputes_closed_check check (
    (state = 'won' or state = 'lost' or state = 'closed') = (closed_at is not null)),
  constraint payment_disputes_outcome_closed_check check (outcome is null or closed_at is not null)
);
create index payment_disputes_payment_idx on public.payment_disputes (payment_id);
create index payment_disputes_open_idx on public.payment_disputes (evidence_due_at)
  where state = 'needs_response' or state = 'under_review';

-- Exceptions ------------------------------------------------------------------------------------------------

create table public.payment_exceptions (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null constraint payment_exceptions_kind_check
                check (kind in ('amount_mismatch', 'currency_mismatch', 'orphan_payment', 'late_payment',
                                'settle_failed', 'refund_without_payment', 'duplicate_charge', 'unknown_event',
                                'dispute_open', 'dispute_lost')),
  session_id  uuid references public.payment_sessions (id) on delete restrict,
  event_id    uuid references public.payment_gateway_events (id) on delete restrict,
  details     jsonb not null default '{}'::jsonb constraint payment_exceptions_details_check
                check (jsonb_typeof(details) = 'object' and octet_length(details::text) <= 8000),
  state       text not null default 'open' constraint payment_exceptions_state_check
                check (state in ('open', 'resolved')),
  dedupe_key  text constraint payment_exceptions_dedupe_key_check
                check (dedupe_key is null or char_length(dedupe_key) between 1 and 200),
  resolved_by uuid,
  resolved_at timestamptz,
  resolution  text constraint payment_exceptions_resolution_check
                check (resolution is null or char_length(resolution) <= 1000),
  details_redacted_at timestamptz,
  version     int not null default 1,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint payment_exceptions_dedupe_uniq unique (dedupe_key),
  constraint payment_exceptions_redacted_check check (
    details_redacted_at is null or details = '{}'::jsonb),
  constraint payment_exceptions_resolved_check check (
    ((state = 'resolved') = (resolved_at is not null))
    and ((state = 'resolved') = (nullif(btrim(resolution), '') is not null)))
);
create index payment_exceptions_open_idx on public.payment_exceptions (created_at) where state = 'open';
create index payment_exceptions_session_idx on public.payment_exceptions (session_id) where session_id is not null;
create index payment_exceptions_event_idx on public.payment_exceptions (event_id) where event_id is not null;

-- Jobs ------------------------------------------------------------------------------------------------------

create table public.jobs (
  id           uuid primary key default gen_random_uuid(),
  kind         text not null constraint jobs_kind_check check (kind ~ '^[a-z][a-z0-9_.]{1,59}$'),
  dedupe_key   text not null constraint jobs_dedupe_key_check check (char_length(dedupe_key) between 1 and 200),
  payload      jsonb not null default '{}'::jsonb constraint jobs_payload_check
                 check (jsonb_typeof(payload) = 'object' and octet_length(payload::text) <= 16000),
  state        text not null default 'queued' constraint jobs_state_check
                 check (state in ('queued', 'running', 'done', 'failed', 'dead')),
  attempts     int not null default 0,
  max_attempts int not null default 5 constraint jobs_max_attempts_check check (max_attempts between 1 and 20),
  run_at       timestamptz not null default now(),
  locked_by    text constraint jobs_locked_by_check check (locked_by is null or char_length(locked_by) between 1 and 100),
  locked_until timestamptz,
  claim_token  uuid,
  payload_redacted_at timestamptz,
  last_error   text constraint jobs_last_error_check check (last_error is null or char_length(last_error) <= 500),
  completed_at timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint jobs_dedupe_key_uniq unique (dedupe_key),
  constraint jobs_attempts_check check (attempts >= 0 and attempts <= max_attempts),
  constraint jobs_lock_check check (
    ((state = 'running') = (locked_by is not null)) and ((locked_by is null) = (locked_until is null))
    and ((locked_by is null) = (claim_token is null))),
  constraint jobs_redacted_check check (payload_redacted_at is null or payload = '{}'::jsonb),
  constraint jobs_done_check check ((state = 'done') = (completed_at is not null))
);
create index jobs_ready_idx on public.jobs (run_at, created_at) where state = 'queued' or state = 'failed';
create index jobs_lease_idx on public.jobs (locked_until) where state = 'running';
create index jobs_kind_state_idx on public.jobs (kind, state);

-- Guards ----------------------------------------------------------------------------------------------------

create function public.gateway_block_change() returns trigger
language plpgsql as $$
begin
  raise exception 'gateway_record_immutable';
end $$;

create function public.payment_sessions_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  r public.receivables;
  check_parent boolean;
begin
  if tg_op = 'INSERT' then
    if new.state <> 'created' or new.superseded_by is not null then
      raise exception 'gateway_record_invalid';
    end if;
    new.version := 1;
    new.updated_at := new.created_at;
    check_parent := true;
  else
    if new.id is distinct from old.id or new.provider is distinct from old.provider
       or new.kind is distinct from old.kind or new.receivable_id is distinct from old.receivable_id
       or new.checkout_id is distinct from old.checkout_id or new.amount_cents is distinct from old.amount_cents
       or new.currency is distinct from old.currency or new.expires_at is distinct from old.expires_at
       or new.allowed_methods is distinct from old.allowed_methods
       or new.idempotency_key is distinct from old.idempotency_key
       or new.created_at is distinct from old.created_at or new.created_by is distinct from old.created_by
       or (old.external_id is not null and new.external_id is distinct from old.external_id)
       or (old.order_id is not null and new.order_id is distinct from old.order_id)
       or (old.url_hint is not null and new.url_hint is distinct from old.url_hint)
       or (old.superseded_by is not null and new.superseded_by is distinct from old.superseded_by) then
      raise exception 'gateway_record_immutable';
    end if;
    if new.state <> old.state and not ((old.state || '>' || new.state) = any (array[
         'created>open', 'created>processing', 'created>succeeded', 'created>failed', 'created>expired',
         'created>canceled', 'open>processing', 'open>succeeded', 'open>failed', 'open>expired',
         'open>canceled', 'processing>succeeded', 'processing>failed', 'processing>expired',
         'processing>canceled', 'expired>succeeded'])) then
      raise exception 'payment_state_transition_invalid';
    end if;
    if new.superseded_by is not null and old.superseded_by is null
       and not exists (select 1 from public.payment_sessions s
                        where s.id = new.superseded_by and s.id <> new.id and s.kind = new.kind
                          and s.receivable_id is not distinct from new.receivable_id
                          and s.checkout_id is not distinct from new.checkout_id) then
      raise exception 'gateway_record_invalid';
    end if;
    new.version := old.version + 1;
    new.updated_at := now();
    check_parent := new.order_id is distinct from old.order_id;
  end if;

  if new.receivable_id is not null and check_parent then
    select * into r from public.receivables where id = new.receivable_id;
    if not found then
      raise exception 'receivable_not_found';
    end if;
    if tg_op = 'INSERT' and r.currency <> new.currency then
      raise exception 'currency_mismatch';
    end if;
    if new.order_id is not null and r.order_id is distinct from new.order_id then
      raise exception 'payment_session_order_mismatch';
    end if;
  end if;
  return new;
end $$;

create function public.payment_gateway_events_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.state <> 'received' or new.attempts <> 0 or new.next_attempt_at is not null
       or new.last_error is not null or new.processed_at is not null or new.payload_redacted_at is not null
       or new.session_id is not null or new.payment_id is not null then
      raise exception 'gateway_record_invalid';
    end if;
  else
    if new.id is distinct from old.id or new.provider is distinct from old.provider
       or new.event_id is distinct from old.event_id or new.type is distinct from old.type
       or new.livemode is distinct from old.livemode or new.received_at is distinct from old.received_at
       or (old.session_id is not null and new.session_id is distinct from old.session_id)
       or (old.payment_id is not null and new.payment_id is distinct from old.payment_id)
       or (old.processed_at is not null and new.processed_at is distinct from old.processed_at)
       or (old.payload_redacted_at is not null and new.payload_redacted_at is distinct from old.payload_redacted_at)
       or (new.payload is distinct from old.payload
           and not (old.payload_redacted_at is null and new.payload_redacted_at is not null))
       or new.attempts < old.attempts then
      raise exception 'gateway_record_immutable';
    end if;
    if new.state <> old.state and not ((old.state || '>' || new.state) = any (array[
         'received>processing', 'received>ignored', 'processing>processed', 'processing>failed',
         'processing>ignored', 'failed>processing', 'failed>ignored'])) then
      raise exception 'payment_state_transition_invalid';
    end if;
  end if;
  return new;
end $$;

create function public.payment_refunds_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  r public.receivables;
  orig public.payments;
  m public.payments;
  open_total bigint;
  open_orig bigint;
  ledger_orig bigint;
begin
  if tg_op = 'INSERT' then
    if new.payment_id is not null or new.state <> 'requested' then
      raise exception 'gateway_record_invalid';
    end if;
    select * into r from public.receivables where id = new.receivable_id for update;
    if not found then
      raise exception 'receivable_not_found';
    end if;
    if r.currency <> new.currency then
      raise exception 'currency_mismatch';
    end if;
    select * into orig from public.payments where id = new.original_payment_id;
    if not found or orig.kind <> 'receipt' or orig.source <> 'gateway' or orig.receivable_id <> new.receivable_id
       or orig.provider <> new.provider or orig.currency <> new.currency
       or exists (select 1 from public.payments x where x.kind = 'reversal' and x.original_id = orig.id) then
      raise exception 'refund_original_invalid';
    end if;
    if exists (select 1 from public.payment_disputes d join public.payments dp on dp.id = d.payment_id
                where dp.receivable_id = new.receivable_id and d.state in ('needs_response', 'under_review', 'lost')) then
      raise exception 'refund_blocked_dispute';
    end if;
    select coalesce(sum(f.amount_cents), 0) into open_total from public.payment_refunds f
     where f.receivable_id = new.receivable_id
       and (f.state in ('requested', 'pending') or (f.state = 'succeeded' and f.payment_id is null));
    if new.amount_cents + open_total
       > greatest(public.receivable_received(new.receivable_id) - public.receivable_due(new.receivable_id), 0) then
      raise exception 'refund_exceeds';
    end if;
    select coalesce(sum(f.amount_cents), 0) into open_orig from public.payment_refunds f
     where f.original_payment_id = orig.id
       and (f.state in ('requested', 'pending') or (f.state = 'succeeded' and f.payment_id is null));
    select coalesce(sum(x.amount_cents), 0) into ledger_orig from public.payments x
     where x.kind = 'refund' and x.original_id = orig.id
       and not exists (select 1 from public.payments y where y.kind = 'reversal' and y.original_id = x.id);
    if new.amount_cents + open_orig + ledger_orig > orig.amount_cents then
      raise exception 'refund_exceeds';
    end if;
    new.version := 1;
    new.updated_at := new.created_at;
  else
    if new.id is distinct from old.id or new.receivable_id is distinct from old.receivable_id
       or new.original_payment_id is distinct from old.original_payment_id
       or new.provider is distinct from old.provider or new.amount_cents is distinct from old.amount_cents
       or new.currency is distinct from old.currency or new.reason is distinct from old.reason
       or new.requested_by is distinct from old.requested_by
       or new.idempotency_key is distinct from old.idempotency_key
       or new.created_at is distinct from old.created_at
       or (old.external_id is not null and new.external_id is distinct from old.external_id)
       or (old.payment_id is not null and new.payment_id is distinct from old.payment_id) then
      raise exception 'gateway_record_immutable';
    end if;
    if new.state <> old.state and not ((old.state || '>' || new.state) = any (array[
         'requested>pending', 'requested>succeeded', 'requested>failed', 'requested>canceled',
         'pending>succeeded', 'pending>failed', 'pending>canceled'])) then
      raise exception 'payment_state_transition_invalid';
    end if;
    if new.payment_id is not null and old.payment_id is null then
      select * into m from public.payments where id = new.payment_id;
      if not found or m.kind <> 'refund' or m.receivable_id <> new.receivable_id
         or m.amount_cents <> new.amount_cents or m.original_id is distinct from new.original_payment_id
         or m.source <> 'gateway' or m.provider is distinct from new.provider
         or new.external_id is null or m.external_ref is distinct from new.external_id then
        raise exception 'refund_payment_mismatch';
      end if;
    end if;
    new.version := old.version + 1;
    new.updated_at := now();
  end if;
  return new;
end $$;

create function public.payment_disputes_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  p public.payments;
begin
  if tg_op = 'INSERT' then
    select * into p from public.payments where id = new.payment_id;
    if not found or p.kind <> 'receipt' or p.source <> 'gateway' or p.provider <> new.provider
       or new.amount_cents > p.amount_cents then
      raise exception 'gateway_record_invalid';
    end if;
    if p.currency <> new.currency then
      raise exception 'currency_mismatch';
    end if;
    new.version := 1;
    new.updated_at := new.created_at;
  else
    if new.id is distinct from old.id or new.provider is distinct from old.provider
       or new.external_id is distinct from old.external_id or new.payment_id is distinct from old.payment_id
       or new.amount_cents is distinct from old.amount_cents or new.currency is distinct from old.currency
       or new.reason is distinct from old.reason or new.opened_at is distinct from old.opened_at
       or new.created_at is distinct from old.created_at
       or (old.closed_at is not null and new.closed_at is distinct from old.closed_at) then
      raise exception 'gateway_record_immutable';
    end if;
    if new.state <> old.state and not ((old.state || '>' || new.state) = any (array[
         'needs_response>under_review', 'needs_response>won', 'needs_response>lost',
         'needs_response>closed', 'under_review>won', 'under_review>lost', 'under_review>closed'])) then
      raise exception 'payment_state_transition_invalid';
    end if;
    new.version := old.version + 1;
    new.updated_at := now();
  end if;
  return new;
end $$;

create function public.payment_exceptions_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  redaction boolean;
begin
  if tg_op = 'INSERT' then
    if new.state <> 'open' or new.details_redacted_at is not null then
      raise exception 'gateway_record_invalid';
    end if;
    new.version := 1;
    new.updated_at := new.created_at;
  else
    redaction := old.details_redacted_at is null and new.details_redacted_at is not null
                 and new.details = '{}'::jsonb;
    if new.id is distinct from old.id or new.kind is distinct from old.kind
       or new.session_id is distinct from old.session_id or new.event_id is distinct from old.event_id
       or new.dedupe_key is distinct from old.dedupe_key or new.created_at is distinct from old.created_at
       or (old.details_redacted_at is not null and new.details_redacted_at is distinct from old.details_redacted_at)
       or (new.details is distinct from old.details and not redaction)
       or (redaction and (new.state is distinct from old.state or new.resolved_at is distinct from old.resolved_at
                          or new.resolved_by is distinct from old.resolved_by
                          or new.resolution is distinct from old.resolution))
       or (not redaction and old.state = 'resolved') then
      raise exception 'gateway_record_immutable';
    end if;
    new.version := old.version + 1;
    new.updated_at := now();
  end if;
  return new;
end $$;

create function public.jobs_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  redaction boolean;
begin
  if tg_op = 'INSERT' then
    if new.state <> 'queued' or new.attempts <> 0 or new.locked_by is not null or new.completed_at is not null
       or new.last_error is not null or new.payload_redacted_at is not null or new.claim_token is not null then
      raise exception 'gateway_record_invalid';
    end if;
  else
    redaction := old.payload_redacted_at is null and new.payload_redacted_at is not null
                 and new.payload = '{}'::jsonb;
    if new.id is distinct from old.id or new.kind is distinct from old.kind
       or new.dedupe_key is distinct from old.dedupe_key
       or new.max_attempts is distinct from old.max_attempts or new.created_at is distinct from old.created_at
       or new.attempts < old.attempts
       or (old.payload_redacted_at is not null and new.payload_redacted_at is distinct from old.payload_redacted_at)
       or (new.payload is distinct from old.payload and not redaction) then
      raise exception 'gateway_record_immutable';
    end if;
    if new.state <> old.state and not ((old.state || '>' || new.state) = any (array[
         'queued>running', 'failed>running', 'running>done', 'running>failed', 'running>dead'])) then
      raise exception 'payment_state_transition_invalid';
    end if;
  end if;
  return new;
end $$;

create trigger payment_sessions_a_currency_guard_trg
  before insert on public.payment_sessions
  for each row execute function public.money_currency_guard();
create trigger payment_sessions_b_guard_trg
  before insert or update on public.payment_sessions
  for each row execute function public.payment_sessions_guard();
create trigger payment_refunds_a_currency_guard_trg
  before insert on public.payment_refunds
  for each row execute function public.money_currency_guard();
create trigger payment_refunds_b_guard_trg
  before insert or update on public.payment_refunds
  for each row execute function public.payment_refunds_guard();
create trigger payment_disputes_a_currency_guard_trg
  before insert on public.payment_disputes
  for each row execute function public.money_currency_guard();
create trigger payment_disputes_b_guard_trg
  before insert or update on public.payment_disputes
  for each row execute function public.payment_disputes_guard();
create trigger payment_gateway_events_guard_trg
  before insert or update on public.payment_gateway_events
  for each row execute function public.payment_gateway_events_guard();
create trigger payment_exceptions_guard_trg
  before insert or update on public.payment_exceptions
  for each row execute function public.payment_exceptions_guard();
create trigger jobs_guard_trg
  before insert or update on public.jobs
  for each row execute function public.jobs_guard();

create trigger payment_sessions_no_delete_trg
  before delete on public.payment_sessions for each row execute function public.gateway_block_change();
create trigger payment_sessions_no_truncate_trg
  before truncate on public.payment_sessions for each statement execute function public.gateway_block_change();
create trigger payment_gateway_events_no_delete_trg
  before delete on public.payment_gateway_events for each row execute function public.gateway_block_change();
create trigger payment_gateway_events_no_truncate_trg
  before truncate on public.payment_gateway_events for each statement execute function public.gateway_block_change();
create trigger payment_refunds_no_delete_trg
  before delete on public.payment_refunds for each row execute function public.gateway_block_change();
create trigger payment_refunds_no_truncate_trg
  before truncate on public.payment_refunds for each statement execute function public.gateway_block_change();
create trigger payment_disputes_no_delete_trg
  before delete on public.payment_disputes for each row execute function public.gateway_block_change();
create trigger payment_disputes_no_truncate_trg
  before truncate on public.payment_disputes for each statement execute function public.gateway_block_change();
create trigger payment_exceptions_no_delete_trg
  before delete on public.payment_exceptions for each row execute function public.gateway_block_change();
create trigger payment_exceptions_no_truncate_trg
  before truncate on public.payment_exceptions for each statement execute function public.gateway_block_change();
create trigger jobs_no_delete_trg
  before delete on public.jobs for each row execute function public.gateway_block_change();
create trigger jobs_no_truncate_trg
  before truncate on public.jobs for each statement execute function public.gateway_block_change();

-- Job functions (service_role only) -------------------------------------------------------------------------

create function public.jobs_enqueue(
  p_kind text, p_dedupe_key text, p_payload jsonb default '{}'::jsonb, p_run_at timestamptz default null,
  p_max_attempts int default 5
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  v_kind text;
begin
  if p_kind is null or p_dedupe_key is null then
    raise exception 'job_invalid';
  end if;
  insert into public.jobs (kind, dedupe_key, payload, run_at, max_attempts)
  values (p_kind, p_dedupe_key, coalesce(p_payload, '{}'::jsonb), coalesce(p_run_at, now()),
          coalesce(p_max_attempts, 5))
  on conflict (dedupe_key) do nothing
  returning id into v_id;
  if v_id is null then
    select id, kind into v_id, v_kind from public.jobs where dedupe_key = p_dedupe_key;
    if v_kind is distinct from p_kind then
      raise exception 'job_invalid';
    end if;
  end if;
  return v_id;
end $$;

create function public.jobs_claim(p_limit int, p_worker text, p_lease interval default interval '5 minutes')
returns setof public.jobs
language plpgsql security definer set search_path = public as $$
declare
  v_worker text := btrim(coalesce(p_worker, ''));
begin
  if char_length(v_worker) not between 1 and 100 or p_limit is null or p_limit not between 1 and 100
     or p_lease is null or p_lease < interval '10 seconds' or p_lease > interval '1 hour' then
    raise exception 'job_invalid';
  end if;

  update public.jobs
     set state = 'dead', locked_by = null, locked_until = null, claim_token = null, last_error = 'lease_expired',
         updated_at = now()
   where state = 'running' and locked_until < now() and attempts >= max_attempts;

  return query
  with picked as (
    select j.id
      from public.jobs j
     where j.attempts < j.max_attempts
       and ((j.state in ('queued', 'failed') and j.run_at <= now())
            or (j.state = 'running' and j.locked_until < now()))
     order by j.run_at, j.created_at
     limit p_limit
     for update skip locked
  ), claimed as (
    update public.jobs j
       set state = 'running', attempts = j.attempts + 1, locked_by = v_worker, claim_token = gen_random_uuid(),
           locked_until = now() + p_lease, updated_at = now()
      from picked
     where j.id = picked.id
    returning j.*
  )
  select * from claimed;
end $$;

create function public.jobs_complete(p_id uuid, p_token uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  j public.jobs;
begin
  select * into j from public.jobs where id = p_id for update;
  if not found then
    raise exception 'job_not_found';
  end if;
  if j.state = 'done' then
    return;
  end if;
  if j.state <> 'running' or p_token is null or j.claim_token is distinct from p_token then
    raise exception 'job_lock_lost';
  end if;
  update public.jobs
     set state = 'done', locked_by = null, locked_until = null, claim_token = null, completed_at = now(),
         updated_at = now()
   where id = p_id;
end $$;

create function public.jobs_fail(
  p_id uuid, p_token uuid, p_error text, p_retryable boolean default true, p_base_seconds int default 30,
  p_max_seconds int default 3600
) returns text
language plpgsql security definer set search_path = public as $$
declare
  j public.jobs;
  v_base int := coalesce(p_base_seconds, 30);
  v_max int := coalesce(p_max_seconds, 3600);
  v_delay bigint;
  v_state text;
begin
  if v_base not between 1 and 86400 or v_max not between v_base and 86400 then
    raise exception 'job_invalid';
  end if;
  select * into j from public.jobs where id = p_id for update;
  if not found then
    raise exception 'job_not_found';
  end if;
  if j.state <> 'running' or p_token is null or j.claim_token is distinct from p_token then
    raise exception 'job_lock_lost';
  end if;

  if not coalesce(p_retryable, true) or j.attempts >= j.max_attempts then
    v_state := 'dead';
    v_delay := 0;
  else
    v_state := 'failed';
    v_delay := least(v_max::bigint, v_base::bigint * (1::bigint << least(greatest(j.attempts - 1, 0), 20)));
  end if;

  update public.jobs
     set state = v_state, locked_by = null, locked_until = null, claim_token = null,
         run_at = case when v_state = 'failed' then now() + make_interval(secs => v_delay) else run_at end,
         last_error = nullif(left(coalesce(p_error, ''), 500), ''), updated_at = now()
   where id = p_id;
  return v_state;
end $$;

create function public.jobs_redact(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  j public.jobs;
begin
  select * into j from public.jobs where id = p_id for update;
  if not found then
    raise exception 'job_not_found';
  end if;
  if j.payload_redacted_at is not null then
    return;
  end if;
  if j.state not in ('done', 'dead') then
    raise exception 'job_invalid';
  end if;
  update public.jobs
     set payload = '{}'::jsonb, payload_redacted_at = now(), updated_at = now()
   where id = p_id;
end $$;

create function public.payment_exception_redact(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  x public.payment_exceptions;
begin
  select * into x from public.payment_exceptions where id = p_id for update;
  if not found then
    raise exception 'gateway_record_invalid';
  end if;
  if x.details_redacted_at is not null then
    return;
  end if;
  if x.state <> 'resolved' then
    raise exception 'gateway_record_invalid';
  end if;
  update public.payment_exceptions
     set details = '{}'::jsonb, details_redacted_at = now()
   where id = p_id;
end $$;

-- R3: manual refund and reversal never act on money that came from the gateway ----------------------------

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
     batch_id, idempotency_key, recorded_by)
  values (p_receivable, 'refund', p_method, p_amount, -p_amount, eff, left(btrim(p_reason), 300), p_original,
          gen_random_uuid(), p_idem, auth.uid())
  returning id into pid;
  return pid;
end $$;

create or replace function public.reverse_payment(p_payment uuid, p_reason text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  orig public.payments;
  pid uuid;
  manual_net bigint;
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
  end if;

  insert into public.payments
    (receivable_id, kind, method, amount_cents, effect_cents, effective_date, reason, original_id, batch_id, recorded_by)
  values (orig.receivable_id, 'reversal', orig.method, orig.amount_cents, -orig.effect_cents, current_date,
          left(btrim(p_reason), 300), orig.id, gen_random_uuid(), auth.uid())
  returning id into pid;
  return pid;
end $$;

-- RLS and grants --------------------------------------------------------------------------------------------

alter table public.payment_sessions enable row level security;
alter table public.payment_gateway_events enable row level security;
alter table public.payment_refunds enable row level security;
alter table public.payment_disputes enable row level security;
alter table public.payment_exceptions enable row level security;
alter table public.jobs enable row level security;

create policy "read payment sessions" on public.payment_sessions
  for select to authenticated using (public.has_action('payments.view'));
create policy "read payment refunds" on public.payment_refunds
  for select to authenticated using (public.has_action('payments.view'));
create policy "read payment disputes" on public.payment_disputes
  for select to authenticated using (public.has_action('payments.view'));
create policy "read gateway events" on public.payment_gateway_events
  for select to authenticated using (public.has_action('payments.gateway'));
create policy "read payment exceptions" on public.payment_exceptions
  for select to authenticated using (public.has_action('payments.gateway'));
create policy "read jobs" on public.jobs
  for select to authenticated using (public.has_action('payments.gateway'));

revoke all on table public.payment_sessions, public.payment_gateway_events, public.payment_refunds,
  public.payment_disputes, public.payment_exceptions, public.jobs
  from public, anon, authenticated, service_role;
grant select on table public.payment_sessions, public.payment_gateway_events, public.payment_refunds,
  public.payment_disputes, public.payment_exceptions, public.jobs to authenticated;
grant select, insert, update on table public.payment_sessions, public.payment_gateway_events,
  public.payment_refunds, public.payment_disputes, public.payment_exceptions, public.jobs to service_role;

revoke all on function public.gateway_block_change() from public, anon, authenticated;
revoke all on function public.payment_sessions_guard() from public, anon, authenticated;
revoke all on function public.payment_gateway_events_guard() from public, anon, authenticated;
revoke all on function public.payment_refunds_guard() from public, anon, authenticated;
revoke all on function public.payment_disputes_guard() from public, anon, authenticated;
revoke all on function public.payment_exceptions_guard() from public, anon, authenticated;
revoke all on function public.jobs_guard() from public, anon, authenticated;

revoke all on function public.jobs_enqueue(text, text, jsonb, timestamptz, int)
  from public, anon, authenticated;
grant execute on function public.jobs_enqueue(text, text, jsonb, timestamptz, int) to service_role;
revoke all on function public.jobs_claim(int, text, interval) from public, anon, authenticated;
grant execute on function public.jobs_claim(int, text, interval) to service_role;
revoke all on function public.jobs_complete(uuid, uuid) from public, anon, authenticated;
grant execute on function public.jobs_complete(uuid, uuid) to service_role;
revoke all on function public.jobs_fail(uuid, uuid, text, boolean, int, int) from public, anon, authenticated;
grant execute on function public.jobs_fail(uuid, uuid, text, boolean, int, int) to service_role;
revoke all on function public.jobs_redact(uuid) from public, anon, authenticated;
grant execute on function public.jobs_redact(uuid) to service_role;
revoke all on function public.payment_exception_redact(uuid) from public, anon, authenticated;
grant execute on function public.payment_exception_redact(uuid) to service_role;

revoke all on function public.refund_payment(uuid, bigint, text, date, text, uuid, text) from public, anon;
revoke all on function public.reverse_payment(uuid, text) from public, anon;
