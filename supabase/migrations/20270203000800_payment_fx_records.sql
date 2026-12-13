-- Phase C step 12: what the gateway really charged and settled, per payment, refund and dispute (docs/espacos/market-restructure.md 7.6, 7.6b).
-- Existing migrations are untouched. Nothing here is executed against a database yet. Provider field names are [confirmar] against test mode.
--   * payment_fx_records is append-only (update, delete and truncate blocked); payments, payment_refunds and payment_disputes are never edited.
--   * Money is integer cents with an explicit currency. presentment_* is what the customer was charged; settled_* is what the provider
--     booked in the settlement currency. Refund and dispute rows carry negative settled_gross_cents (money leaving); settled_net_cents = gross - fee.
--   * RATE DIRECTIONS DIFFER, compare them only as inverses. provider_rate_pres_to_settled is the provider's applied rate as decimal text,
--     1 presentment unit in settled units (Stripe balance_transaction.exchange_rate [confirmar]); null when none or no conversion.
--     reference_rate_settled_to_pres_micro/reference_as_of is the latest fx_reference_rates row at or before the event, 1 settled unit
--     in presentment units times 1,000,000; null when none or same currency. It is what the price gate assumed, kept for calibrating fx_buffer_bps.
--   * One row per provider balance transaction (unique provider + balance_transaction_id): reprocessing is idempotent.
--     A dispute can own several rows (withdrawal, reversal, fee refund); the zero-gross exception below is only for disputes (fee-only movements).
--   * payment_fx_record_service and payment_fx_pending: service_role only. Read: payments.view (existing action, nothing new).
--   * Amount and currency of the charge are cross-checked against the payment, refund or dispute row; any divergence fails closed
--     (gateway_record_invalid). The webhook-time comparison against shop_checkouts.currency and its payment_exceptions are unchanged.
--   * pending listing feeds the payment.fx_record job (every 10 minutes through pg_cron when available), so the webhook response never waits.
--     It rotates: never-tried items first, then least recently tried (payment_fx_attempts side table), so stuck items cannot starve others.
--     Unrecorded items that just left the window raise a deduplicated payment_exceptions row (kind settle_failed, reason fx_record_expired).

create table public.payment_fx_records (
  id                         bigint generated always as identity primary key,
  provider                   text not null check (provider ~ '^[a-z][a-z0-9_]{0,39}$'),
  balance_transaction_id     text not null check (char_length(balance_transaction_id) between 1 and 200),
  kind                       text not null check (kind in ('payment', 'refund', 'dispute')),
  payment_id                 uuid not null references public.payments (id) on delete restrict,
  refund_id                  uuid references public.payment_refunds (id) on delete restrict,
  dispute_id                 uuid references public.payment_disputes (id) on delete restrict,
  checkout_id                uuid references public.shop_checkouts (id) on delete restrict,
  presentment_currency       char(3) not null references public.currencies (code) on delete restrict,
  presentment_amount_cents   bigint not null check (presentment_amount_cents > 0),
  settled_currency           char(3) not null references public.currencies (code) on delete restrict,
  settled_gross_cents        bigint not null,
  stripe_fee_cents           bigint not null,
  settled_net_cents          bigint not null,
  provider_rate_pres_to_settled text check (provider_rate_pres_to_settled is null or provider_rate_pres_to_settled ~ '^[0-9]{1,6}(\.[0-9]{1,12})?$'),
  reference_rate_settled_to_pres_micro bigint check (reference_rate_settled_to_pres_micro is null or reference_rate_settled_to_pres_micro > 0),
  reference_as_of            timestamptz,
  occurred_at                timestamptz not null,
  created_at                 timestamptz not null default now(),
  constraint payment_fx_records_balance_uniq unique (provider, balance_transaction_id),
  constraint payment_fx_records_net_check check (settled_net_cents = settled_gross_cents - stripe_fee_cents),
  constraint payment_fx_records_gross_check check (settled_gross_cents <> 0 or kind = 'dispute'),
  constraint payment_fx_records_payment_sign_check check (kind <> 'payment' or settled_gross_cents > 0),
  constraint payment_fx_records_links_check check (
    (kind = 'payment' and refund_id is null and dispute_id is null)
    or (kind = 'refund' and refund_id is not null and dispute_id is null)
    or (kind = 'dispute' and dispute_id is not null and refund_id is null)),
  constraint payment_fx_records_reference_check check ((reference_rate_settled_to_pres_micro is null) = (reference_as_of is null))
);
create index payment_fx_records_payment_idx on public.payment_fx_records (payment_id, kind);
create index payment_fx_records_refund_idx on public.payment_fx_records (refund_id) where refund_id is not null;
create index payment_fx_records_dispute_idx on public.payment_fx_records (dispute_id) where dispute_id is not null;
create index payment_fx_records_checkout_idx on public.payment_fx_records (checkout_id) where checkout_id is not null;

create table public.payment_fx_attempts (
  subject_kind    text not null check (subject_kind in ('payment', 'refund', 'dispute')),
  subject_id      uuid not null,
  attempts        int not null default 1,
  last_attempt_at timestamptz not null default now(),
  primary key (subject_kind, subject_id)
);
create index payment_fx_attempts_last_idx on public.payment_fx_attempts (last_attempt_at);
alter table public.payment_fx_attempts enable row level security;
revoke all on table public.payment_fx_attempts from public, anon, authenticated, service_role;

create trigger payment_fx_records_immutable_trg
  before update or delete on public.payment_fx_records for each row execute function public.shop_block_change();
create trigger payment_fx_records_no_truncate_trg
  before truncate on public.payment_fx_records for each statement execute function public.shop_block_change();

alter table public.payment_fx_records enable row level security;
create policy "read payment fx records" on public.payment_fx_records
  for select to authenticated using (public.has_action('payments.view'));
revoke all on table public.payment_fx_records from public, anon, authenticated, service_role;
grant select on table public.payment_fx_records to authenticated;

create function public.payment_fx_record_service(
  p_payment uuid,
  p_kind text,
  p_refund uuid,
  p_dispute uuid,
  p_provider text,
  p_balance_transaction text,
  p_presentment_currency text,
  p_presentment_amount_cents bigint,
  p_settled_currency text,
  p_settled_gross_cents bigint,
  p_stripe_fee_cents bigint,
  p_settled_net_cents bigint,
  p_provider_rate_pres_to_settled text,
  p_occurred_at timestamptz
) returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_provider text := lower(btrim(coalesce(p_provider, '')));
  v_txn text := btrim(coalesce(p_balance_transaction, ''));
  v_kind text := btrim(coalesce(p_kind, ''));
  v_pres text := upper(btrim(coalesce(p_presentment_currency, '')));
  v_settled text := upper(btrim(coalesce(p_settled_currency, '')));
  v_rate text := nullif(btrim(coalesce(p_provider_rate_pres_to_settled, '')), '');
  pay public.payments;
  v_expected_cur text;
  v_expected_amount bigint;
  v_checkout uuid;
  v_ref_micro bigint;
  v_ref_as_of timestamptz;
  v_id bigint;
  existing public.payment_fx_records;
begin
  if p_payment is null or v_kind not in ('payment', 'refund', 'dispute')
     or v_provider !~ '^[a-z][a-z0-9_]{0,39}$' or char_length(v_txn) not between 1 and 200
     or v_pres !~ '^[A-Z]{3}$' or v_settled !~ '^[A-Z]{3}$'
     or p_presentment_amount_cents is null or p_presentment_amount_cents <= 0
     or p_settled_gross_cents is null or (p_settled_gross_cents = 0 and v_kind <> 'dispute')
     or p_stripe_fee_cents is null or p_settled_net_cents is null
     or p_settled_net_cents <> p_settled_gross_cents - p_stripe_fee_cents
     or p_occurred_at is null
     or (v_rate is not null and v_rate !~ '^[0-9]{1,6}(\.[0-9]{1,12})?$')
     or (v_kind = 'payment' and (p_refund is not null or p_dispute is not null or p_settled_gross_cents < 0))
     or (v_kind = 'refund' and (p_refund is null or p_dispute is not null))
     or (v_kind = 'dispute' and (p_dispute is null or p_refund is not null)) then
    raise exception 'gateway_record_invalid';
  end if;

  select * into pay from public.payments where id = p_payment;
  if not found or pay.kind <> 'receipt' or pay.provider is distinct from v_provider then
    raise exception 'gateway_record_invalid';
  end if;

  if v_kind = 'payment' then
    v_expected_cur := pay.currency::text;
    v_expected_amount := pay.amount_cents;
  elsif v_kind = 'refund' then
    select r.currency::text, r.amount_cents into v_expected_cur, v_expected_amount
      from public.payment_refunds r
     where r.id = p_refund and r.original_payment_id = p_payment and r.provider = v_provider and r.state = 'succeeded';
  else
    select d.currency::text, d.amount_cents into v_expected_cur, v_expected_amount
      from public.payment_disputes d
     where d.id = p_dispute and d.payment_id = p_payment and d.provider = v_provider;
  end if;
  if v_expected_cur is null or v_expected_cur <> v_pres or v_expected_amount <> p_presentment_amount_cents then
    raise exception 'gateway_record_invalid';
  end if;

  select c.id into v_checkout
    from public.receivables rc
    join public.shop_checkouts c on c.order_id = rc.order_id
   where rc.id = pay.receivable_id
   order by (c.currency::text = v_pres) desc, c.created_at, c.id
   limit 1;

  if v_pres <> v_settled then
    select r.rate_micro, r.as_of into v_ref_micro, v_ref_as_of
      from public.fx_reference_rates r
     where r.base = v_settled and r.quote = v_pres and r.as_of <= p_occurred_at
     order by r.as_of desc, r.id desc
     limit 1;
  end if;

  insert into public.payment_fx_records
    (provider, balance_transaction_id, kind, payment_id, refund_id, dispute_id, checkout_id,
     presentment_currency, presentment_amount_cents, settled_currency, settled_gross_cents,
     stripe_fee_cents, settled_net_cents, provider_rate_pres_to_settled, reference_rate_settled_to_pres_micro, reference_as_of, occurred_at)
  values (v_provider, v_txn, v_kind, p_payment, p_refund, p_dispute, v_checkout,
          v_pres, p_presentment_amount_cents, v_settled, p_settled_gross_cents,
          p_stripe_fee_cents, p_settled_net_cents, v_rate, v_ref_micro, v_ref_as_of, p_occurred_at)
  on conflict (provider, balance_transaction_id) do nothing
  returning id into v_id;
  if v_id is not null then
    return v_id;
  end if;

  select * into existing from public.payment_fx_records where provider = v_provider and balance_transaction_id = v_txn;
  if existing.payment_id <> p_payment or existing.kind <> v_kind
     or existing.refund_id is distinct from p_refund or existing.dispute_id is distinct from p_dispute
     or existing.settled_gross_cents <> p_settled_gross_cents or existing.settled_currency::text <> v_settled then
    raise exception 'gateway_record_invalid';
  end if;
  return existing.id;
end $$;

create function public.payment_fx_pending(p_limit int default 20, p_window interval default interval '14 days') returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_limit int := least(greatest(coalesce(p_limit, 20), 1), 100);
  v_window interval := least(greatest(coalesce(p_window, interval '14 days'), interval '1 day'), interval '3650 days');
  v_grace interval := interval '2 days';
  v_out jsonb := '[]'::jsonb;
  v_part jsonb;
  v_expired record;
begin
  with picked as (
    select p.id, p.recorded_at as at, jsonb_build_object(
             'kind', 'payment', 'provider', p.provider, 'payment_id', p.id, 'refund_id', null, 'dispute_id', null,
             'external_id', p.external_ref, 'currency', p.currency::text, 'amount_cents', p.amount_cents) as item
      from public.payments p
      left join public.payment_fx_attempts a on a.subject_kind = 'payment' and a.subject_id = p.id
     where p.kind = 'receipt' and p.source = 'gateway' and p.external_ref is not null and p.provider is not null
       and p.recorded_at > now() - v_window
       and not exists (select 1 from public.payment_fx_records f where f.payment_id = p.id and f.kind = 'payment')
     order by coalesce(a.last_attempt_at, '-infinity'::timestamptz), p.recorded_at, p.id
     limit v_limit
  ), stamped as (
    insert into public.payment_fx_attempts (subject_kind, subject_id)
    select 'payment', id from picked
    on conflict (subject_kind, subject_id)
      do update set attempts = payment_fx_attempts.attempts + 1, last_attempt_at = now()
    returning 1
  )
  select coalesce(jsonb_agg(item order by at, id), '[]'::jsonb) into v_part from picked;
  v_out := v_out || v_part;

  with picked as (
    select r.id, r.updated_at as at, jsonb_build_object(
             'kind', 'refund', 'provider', r.provider, 'payment_id', r.original_payment_id, 'refund_id', r.id,
             'dispute_id', null, 'external_id', r.external_id, 'currency', r.currency::text,
             'amount_cents', r.amount_cents) as item
      from public.payment_refunds r
      join public.payments p on p.id = r.original_payment_id and p.kind = 'receipt'
      left join public.payment_fx_attempts a on a.subject_kind = 'refund' and a.subject_id = r.id
     where r.state = 'succeeded' and r.external_id is not null and r.updated_at > now() - v_window
       and not exists (select 1 from public.payment_fx_records f where f.refund_id = r.id)
     order by coalesce(a.last_attempt_at, '-infinity'::timestamptz), r.updated_at, r.id
     limit v_limit
  ), stamped as (
    insert into public.payment_fx_attempts (subject_kind, subject_id)
    select 'refund', id from picked
    on conflict (subject_kind, subject_id)
      do update set attempts = payment_fx_attempts.attempts + 1, last_attempt_at = now()
    returning 1
  )
  select coalesce(jsonb_agg(item order by at, id), '[]'::jsonb) into v_part from picked;
  v_out := v_out || v_part;

  with picked as (
    select d.id, d.created_at as at, jsonb_build_object(
             'kind', 'dispute', 'provider', d.provider, 'payment_id', d.payment_id, 'refund_id', null,
             'dispute_id', d.id, 'external_id', d.external_id, 'currency', d.currency::text,
             'amount_cents', d.amount_cents) as item
      from public.payment_disputes d
      join public.payments p on p.id = d.payment_id and p.kind = 'receipt'
      left join public.payment_fx_attempts a on a.subject_kind = 'dispute' and a.subject_id = d.id
     where d.created_at > now() - v_window
       and (d.closed_at is null or d.closed_at > now() - interval '7 days'
            or not exists (select 1 from public.payment_fx_records f where f.dispute_id = d.id))
     order by coalesce(a.last_attempt_at, '-infinity'::timestamptz), d.created_at, d.id
     limit v_limit
  ), stamped as (
    insert into public.payment_fx_attempts (subject_kind, subject_id)
    select 'dispute', id from picked
    on conflict (subject_kind, subject_id)
      do update set attempts = payment_fx_attempts.attempts + 1, last_attempt_at = now()
    returning 1
  )
  select coalesce(jsonb_agg(item order by at, id), '[]'::jsonb) into v_part from picked;
  v_out := v_out || v_part;

  for v_expired in
    select 'payment'::text as kind, p.id as subject_id, p.provider as provider, p.id as payment_id
      from public.payments p
     where p.kind = 'receipt' and p.source = 'gateway' and p.external_ref is not null and p.provider is not null
       and p.recorded_at <= now() - v_window and p.recorded_at > now() - v_window - v_grace
       and not exists (select 1 from public.payment_fx_records f where f.payment_id = p.id and f.kind = 'payment')
    union all
    select 'refund', r.id, r.provider, r.original_payment_id
      from public.payment_refunds r
      join public.payments p on p.id = r.original_payment_id and p.kind = 'receipt'
     where r.state = 'succeeded' and r.external_id is not null
       and r.updated_at <= now() - v_window and r.updated_at > now() - v_window - v_grace
       and not exists (select 1 from public.payment_fx_records f where f.refund_id = r.id)
    union all
    select 'dispute', d.id, d.provider, d.payment_id
      from public.payment_disputes d
      join public.payments p on p.id = d.payment_id and p.kind = 'receipt'
     where d.created_at <= now() - v_window and d.created_at > now() - v_window - v_grace
       and not exists (select 1 from public.payment_fx_records f where f.dispute_id = d.id)
     limit 50
  loop
    perform public.payment_exception_open(
      'settle_failed', null, null, 'fx_record_expired:' || v_expired.kind || ':' || v_expired.subject_id,
      jsonb_build_object('reason', 'fx_record_expired', 'subject_kind', v_expired.kind,
                         'subject_id', v_expired.subject_id, 'payment_id', v_expired.payment_id,
                         'provider', v_expired.provider));
  end loop;
  return v_out;
end $$;

revoke all on function public.payment_fx_record_service(uuid, text, uuid, uuid, text, text, text, bigint, text, bigint, bigint, bigint, text, timestamptz)
  from public, anon, authenticated;
revoke all on function public.payment_fx_pending(int, interval) from public, anon, authenticated;
grant execute on function public.payment_fx_record_service(uuid, text, uuid, uuid, text, text, text, bigint, text, bigint, bigint, bigint, text, timestamptz)
  to service_role;
grant execute on function public.payment_fx_pending(int, interval) to service_role;

do $$
begin
  create extension if not exists pg_cron;
  if exists (select 1 from cron.job where jobname = 'payment-fx-record') then
    perform cron.unschedule('payment-fx-record');
  end if;
  perform cron.schedule(
    'payment-fx-record',
    '*/10 * * * *',
    $cmd$select public.jobs_enqueue('payment.fx_record', 'payment.fx_record:' || floor(extract(epoch from now()) / 600)::bigint::text)$cmd$
  );
exception
  when undefined_file or feature_not_supported or insufficient_privilege or invalid_schema_name or undefined_table then
    raise notice 'pg_cron unavailable (%): enqueue payment.fx_record (every 10 minutes) another way.', sqlerrm;
end $$;
