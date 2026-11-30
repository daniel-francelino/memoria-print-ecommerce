-- L24: reads for the gateway refund screen and the orphan-refund sweep. No change to existing functions.
--   * payment_refundable_list (staff, payments.view): gateway receipts of a receivable with what can still be refunded,
--     using the same limits as payment_refunds_guard (receivable cap and per-payment cap). 'blocked' tells the UI why a
--     new request would be refused (the server still decides in payment_refund_request).
--   * payment_refunds_list (staff, payments.view): gateway refunds of a receivable with their state.
--   * payment_refund_orphans_list (service_role): refunds still 'requested' without external_id after a delay.
--   * payment_refund_lookup_failed (service_role, only for state requested without external_id): counts failed lookups
--     per refund (payment_refund_lookup_attempts) and opens the unknown_event exception only from the 3rd consecutive
--     failure; the exception is resolved and the counter dropped by a trigger when the refund leaves 'requested'.
--     The orphan list puts refunds with 3+ failures last and orders by last attempt, so none starves the others.
--   * pg_cron: enqueues 'payments.refund_orphans' every 15 minutes (tolerant, as in 20261206000100).

create function public.payment_refundable_list(p_receivable uuid)
returns table (
  payment_id uuid,
  method text,
  currency text,
  amount_cents bigint,
  refunded_cents bigint,
  open_cents bigint,
  refundable_cents bigint,
  blocked text
)
language plpgsql stable security definer set search_path = public as $$
declare
  v_cap bigint;
  v_blocked text;
begin
  if not public.has_action('payments.view') then
    raise exception 'forbidden';
  end if;
  v_cap := greatest(public.receivable_received(p_receivable) - public.receivable_due(p_receivable), 0)
           - coalesce((select sum(f.amount_cents) from public.payment_refunds f
                        where f.receivable_id = p_receivable
                          and (f.state in ('requested', 'pending') or (f.state = 'succeeded' and f.payment_id is null))), 0);
  v_blocked := case
    when exists (select 1 from public.payment_disputes d join public.payments dp on dp.id = d.payment_id
                  where dp.receivable_id = p_receivable and d.state in ('needs_response', 'under_review', 'lost'))
      then 'dispute'
    when public.payment_receivable_money_open(p_receivable) then 'exception'
  end;
  return query
    select o.id, o.method::text, o.currency::text, o.amount_cents,
           l.refunded, l.open_total,
           case when v_blocked is not null then 0::bigint
                else greatest(least(o.amount_cents - l.refunded - l.open_total, v_cap), 0)::bigint end,
           v_blocked
      from public.payments o
      cross join lateral (
        select coalesce((select sum(x.amount_cents) from public.payments x
                          where x.kind = 'refund' and x.original_id = o.id
                            and not exists (select 1 from public.payments y
                                             where y.kind = 'reversal' and y.original_id = x.id)), 0)::bigint as refunded,
               coalesce((select sum(f.amount_cents) from public.payment_refunds f
                          where f.original_payment_id = o.id
                            and (f.state in ('requested', 'pending')
                                 or (f.state = 'succeeded' and f.payment_id is null))), 0)::bigint as open_total) l
     where o.receivable_id = p_receivable and o.kind = 'receipt' and o.source = 'gateway'
       and not exists (select 1 from public.payments r where r.kind = 'reversal' and r.original_id = o.id)
     order by o.recorded_at, o.id;
end $$;

create function public.payment_refunds_list(p_receivable uuid)
returns table (
  refund_id uuid,
  state text,
  amount_cents bigint,
  currency text,
  reason text,
  original_payment_id uuid,
  created_at timestamptz
)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.has_action('payments.view') then
    raise exception 'forbidden';
  end if;
  return query
    select f.id, f.state, f.amount_cents, f.currency::text, f.reason, f.original_payment_id, f.created_at
      from public.payment_refunds f
     where f.receivable_id = p_receivable
     order by f.created_at desc, f.id
     limit 50;
end $$;

create table public.payment_refund_lookup_attempts (
  refund_id       uuid primary key references public.payment_refunds (id) on delete restrict,
  attempts        int not null default 0 constraint payment_refund_lookup_attempts_check check (attempts >= 0),
  last_attempt_at timestamptz not null default now(),
  last_error      text constraint payment_refund_lookup_attempts_error_check
                    check (last_error is null or char_length(last_error) <= 200)
);
alter table public.payment_refund_lookup_attempts enable row level security;
revoke all on table public.payment_refund_lookup_attempts from public, anon, authenticated;

create function public.payment_refund_orphans_list(p_older_than_seconds int, p_limit int)
returns table (
  refund_id uuid,
  receivable_id uuid,
  payment_external_ref text,
  amount_cents bigint,
  currency text,
  created_at timestamptz
)
language sql stable security definer set search_path = public as $$
  select f.id, f.receivable_id, p.external_ref, f.amount_cents, f.currency::text, f.created_at
    from public.payment_refunds f
    join public.payments p on p.id = f.original_payment_id
    left join public.payment_refund_lookup_attempts a on a.refund_id = f.id
   where f.state = 'requested' and f.external_id is null
     and f.created_at < now() - make_interval(secs => greatest(coalesce(p_older_than_seconds, 3600), 0))
   order by (a.attempts >= 3) nulls first, coalesce(a.last_attempt_at, f.created_at), f.id
   limit least(greatest(coalesce(p_limit, 20), 1), 100)
$$;

create function public.payment_refund_lookup_failed(p_refund uuid, p_error text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  f public.payment_refunds;
  a public.payment_refund_lookup_attempts;
  v_id uuid;
begin
  select * into f from public.payment_refunds where id = p_refund for update;
  if not found then
    raise exception 'payment_refund_not_found';
  end if;
  if f.state <> 'requested' or f.external_id is not null then
    raise exception 'gateway_record_invalid';
  end if;
  insert into public.payment_refund_lookup_attempts (refund_id, attempts, last_attempt_at, last_error)
  values (f.id, 1, now(), left(btrim(coalesce(p_error, '')), 200))
  on conflict (refund_id) do update
    set attempts = public.payment_refund_lookup_attempts.attempts + 1, last_attempt_at = now(),
        last_error = excluded.last_error
  returning * into a;
  if a.attempts >= 3 then
    v_id := public.payment_exception_open('unknown_event', null, null, 'refund_lookup_failed:' || f.id,
      jsonb_build_object('reason', 'refund_lookup_failed', 'refund_id', f.id, 'receivable_id', f.receivable_id,
                         'attempts', a.attempts, 'error', a.last_error));
  end if;
  return jsonb_build_object('refund_id', f.id, 'attempts', a.attempts, 'exception_id', v_id);
end $$;

create function public.payment_refund_lookup_clear() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.state = 'requested' and new.state <> 'requested' then
    perform public.payment_exception_resolve('refund_lookup_failed:' || new.id, 'refund_settled');
    delete from public.payment_refund_lookup_attempts where refund_id = new.id;
  end if;
  return new;
end $$;

create trigger payment_refunds_lookup_clear_trg
  after update on public.payment_refunds
  for each row execute function public.payment_refund_lookup_clear();

revoke all on function public.payment_refundable_list(uuid) from public, anon;
grant execute on function public.payment_refundable_list(uuid) to authenticated;
revoke all on function public.payment_refunds_list(uuid) from public, anon;
grant execute on function public.payment_refunds_list(uuid) to authenticated;
revoke all on function public.payment_refund_orphans_list(int, int) from public, anon, authenticated;
grant execute on function public.payment_refund_orphans_list(int, int) to service_role;
revoke all on function public.payment_refund_lookup_failed(uuid, text) from public, anon, authenticated;
revoke all on function public.payment_refund_lookup_clear() from public, anon, authenticated;
grant execute on function public.payment_refund_lookup_failed(uuid, text) to service_role;

do $$
begin
  create extension if not exists pg_cron;
  if exists (select 1 from cron.job where jobname = 'payments-refund-orphans') then
    perform cron.unschedule('payments-refund-orphans');
  end if;
  perform cron.schedule(
    'payments-refund-orphans',
    '*/15 * * * *',
    $cmd$select public.jobs_enqueue('payments.refund_orphans', 'payments.refund_orphans:' || floor(extract(epoch from now()) / 900)::bigint::text)$cmd$
  );
exception when others then
  raise notice 'pg_cron unavailable (%): enqueue payments.refund_orphans another way (jobs_enqueue every 15 min).', sqlerrm;
end $$;
