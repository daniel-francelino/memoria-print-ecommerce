-- L26: payment.expire and payment.reconcile jobs, finance alerts and the confirmation e-mail outbox.
-- Existing migrations are untouched. Nothing here is executed against a database yet.
--   * Kinds payment.exception (every new payment_exceptions row) and job.dead (a job that ran out of attempts) go to
--     users holding payments.gateway; both resolve themselves (exception resolved).
--   * payment_sessions_expire_due: created/open sessions past expires_at + grace become expired (no exception; a late
--     payment on them is still handled as late_payment).
--   * payment_reconcile_candidates / payment_reconcile_record: sessions the provider may have paid while the ERP has
--     no payment row; a divergence opens unknown_event (reason gateway_paid_not_recorded), which blocks the receivable
--     (payment_receivable_money_open). The reverse direction (ERP paid, provider not) is not checked.
--   * A recorded gateway receipt resolves the gateway_paid_not_recorded exceptions of its receivable's sessions.
--   * Notification failures never roll back the exception insert or the job state change (warning only).
--   * The confirmation e-mail outbox is NOT here: no email.send handler or provider exists yet (e-mail batch).
-- Error codes: gateway_record_invalid, payment_session_not_found

insert into public.notification_kinds
  (kind, title, required_action, severity, default_lead_days, schedulable, available)
values
  ('payment.exception', 'Exceção de pagamento',          'payments.gateway', 'urgent',  null, false, true),
  ('job.dead',          'Tarefa em segundo plano parou', 'payments.gateway', 'warning', null, false, true);

-- Finance alerts --------------------------------------------------------------------------------------------

create function public.payment_exception_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_label text := case new.kind
    when 'amount_mismatch' then 'Valor recebido diferente do esperado'
    when 'currency_mismatch' then 'Moeda recebida diferente da esperada'
    when 'orphan_payment' then 'Pagamento sem sessão correspondente'
    when 'late_payment' then 'Pagamento recebido depois de a sessão terminar'
    when 'settle_failed' then 'Pagamento recebido que não foi baixado'
    when 'refund_without_payment' then 'Reembolso sem pagamento correspondente'
    when 'duplicate_charge' then 'Cobrança duplicada ou em excesso'
    when 'dispute_open' then 'Disputa aberta'
    when 'dispute_lost' then 'Disputa perdida'
    else 'Evento de pagamento a verificar'
  end;
begin
  if new.state = 'open' then
    begin
      perform public.notify_users(
        'payment.exception', 'Exceção de pagamento', v_label || '. Confira a aba Exceções.',
        '/admin/payments', 'payment_exception', new.id, 'payment.exception:' || new.id);
    exception when others then
      raise warning 'payment_exception_notify failed: %', sqlerrm;
    end;
  end if;
  return new;
end $$;

create trigger payment_exceptions_notify_trg
  after insert on public.payment_exceptions
  for each row execute function public.payment_exception_notify();

create function public.payment_exception_notify_resolve() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.state = 'open' and new.state = 'resolved' then
    perform public.resolve_notifications('payment_exception', new.id, 'payment.exception');
  end if;
  return new;
end $$;

create trigger payment_exceptions_notify_resolve_trg
  after update of state on public.payment_exceptions
  for each row execute function public.payment_exception_notify_resolve();

create function public.job_dead_notify() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  begin
    if new.state = 'dead' and old.state is distinct from 'dead' then
      perform public.notify_users(
        'job.dead', 'Tarefa em segundo plano parou',
        'A tarefa ' || new.kind || ' esgotou as tentativas.',
        '/admin/payments', 'job', new.id,
        'job.dead:' || new.id || ':' || floor(extract(epoch from now()))::bigint::text);
    elsif old.state = 'dead' and new.state in ('queued', 'done') then
      perform public.resolve_notifications('job', new.id, 'job.dead');
    end if;
  exception when others then
    raise warning 'job_dead_notify failed: %', sqlerrm;
  end;
  return new;
end $$;

create trigger jobs_dead_notify_trg
  after update of state on public.jobs
  for each row execute function public.job_dead_notify();

revoke all on function public.payment_exception_notify() from public, anon, authenticated;
revoke all on function public.payment_exception_notify_resolve() from public, anon, authenticated;
revoke all on function public.job_dead_notify() from public, anon, authenticated;

-- Receipt recorded: resolve the reconcile exception ----------------------------------------------------------

create function public.payments_reconcile_resolve() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
begin
  if new.source = 'gateway' and new.kind = 'receipt' then
    for v_id in
      select id from public.payment_sessions
       where kind = 'receivable' and receivable_id = new.receivable_id and provider = new.provider
    loop
      perform public.payment_exception_resolve('reconcile:' || v_id, 'payment_recorded');
    end loop;
  end if;
  return new;
end $$;

create trigger payments_d_reconcile_resolve_trg
  after insert on public.payments
  for each row execute function public.payments_reconcile_resolve();

revoke all on function public.payments_reconcile_resolve() from public, anon, authenticated;

-- payment.expire --------------------------------------------------------------------------------------------

create function public.payment_sessions_expire_due(
  p_grace interval default interval '1 hour',
  p_limit int default 50
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  s public.payment_sessions;
  v_list jsonb := '[]'::jsonb;
begin
  if p_grace is null or p_grace < interval '5 minutes' or p_grace > interval '24 hours'
     or p_limit is null or p_limit not between 1 and 200 then
    raise exception 'gateway_record_invalid';
  end if;
  for v_id in
    select id from public.payment_sessions
     where state in ('created', 'open') and expires_at <= now() - p_grace
     order by expires_at
     limit p_limit
  loop
    s := public.payment_session_lock(v_id);
    if s.id is not null and s.state in ('created', 'open') then
      update public.payment_sessions set state = 'expired' where id = s.id;
      v_list := v_list || jsonb_build_object('session_id', s.id, 'external_id', s.external_id);
    end if;
  end loop;
  return jsonb_build_object('expired', jsonb_array_length(v_list), 'sessions', v_list);
end $$;

-- payment.reconcile -----------------------------------------------------------------------------------------

create table public.payment_reconcile_checks (
  session_id uuid primary key references public.payment_sessions (id) on delete cascade,
  checked_at timestamptz not null default now(),
  checks     int not null default 1 constraint payment_reconcile_checks_checks_check check (checks >= 1)
);
alter table public.payment_reconcile_checks enable row level security;
revoke all on table public.payment_reconcile_checks from public, anon, authenticated;

create function public.payment_reconcile_candidates(p_limit int default 20)
returns table (
  session_id uuid,
  provider text,
  external_id text,
  receivable_id uuid,
  amount_cents bigint,
  currency text
)
language sql stable security definer set search_path = public as $$
  select s.id, s.provider, s.external_id, s.receivable_id, s.amount_cents, s.currency::text
    from public.payment_sessions s
    left join public.payment_reconcile_checks c on c.session_id = s.id
   where s.kind = 'receivable' and s.external_id is not null
     and s.state not in ('created', 'succeeded')
     and s.created_at < now() - interval '1 hour'
     and s.created_at > now() - interval '7 days'
     and (c.checked_at is null or c.checked_at < now() - interval '6 hours')
     and not exists (select 1 from public.payment_exceptions e where e.session_id = s.id and e.state = 'open')
   order by c.checked_at nulls first, s.created_at, s.id
   limit least(greatest(coalesce(p_limit, 20), 1), 100)
$$;

create function public.payment_reconcile_record(
  p_session uuid,
  p_paid boolean,
  p_payment_ref text default null,
  p_amount_cents bigint default null,
  p_currency text default null,
  p_livemode_mismatch boolean default false
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  s public.payment_sessions;
  v_ref text := nullif(btrim(coalesce(p_payment_ref, '')), '');
  v_diverged boolean := false;
begin
  if p_session is null then
    raise exception 'gateway_record_invalid';
  end if;
  s := public.payment_session_lock(p_session);
  if s.id is null then
    raise exception 'payment_session_not_found';
  end if;

  insert into public.payment_reconcile_checks (session_id) values (s.id)
  on conflict (session_id) do update
    set checked_at = now(), checks = public.payment_reconcile_checks.checks + 1;

  if coalesce(p_livemode_mismatch, false) then
    perform public.payment_exception_open('unknown_event', s.id, null, 'reconcile_livemode:' || s.id,
      jsonb_build_object('reason', 'livemode_mismatch', 'session_id', s.id, 'receivable_id', s.receivable_id,
                         'amount_cents', s.amount_cents, 'currency', s.currency));
  end if;

  if coalesce(p_paid, false)
     and not exists (select 1 from public.payments
                      where provider = s.provider and external_ref is not null and external_ref = v_ref) then
    v_diverged := true;
    perform public.payment_exception_open('unknown_event', s.id, null, 'reconcile:' || s.id,
      jsonb_build_object('reason', 'gateway_paid_not_recorded', 'session_id', s.id,
                         'receivable_id', s.receivable_id, 'payment_ref', v_ref,
                         'amount_cents', s.amount_cents, 'currency', s.currency,
                         'gateway_amount_cents', p_amount_cents,
                         'gateway_currency', upper(left(btrim(coalesce(p_currency, '')), 3))));
  end if;
  return jsonb_build_object('session_id', s.id, 'diverged', v_diverged);
end $$;

revoke all on function public.payment_sessions_expire_due(interval, int) from public, anon, authenticated;
grant execute on function public.payment_sessions_expire_due(interval, int) to service_role;
revoke all on function public.payment_reconcile_candidates(int) from public, anon, authenticated;
grant execute on function public.payment_reconcile_candidates(int) to service_role;
revoke all on function public.payment_reconcile_record(uuid, boolean, text, bigint, text, boolean)
  from public, anon, authenticated;
grant execute on function public.payment_reconcile_record(uuid, boolean, text, bigint, text, boolean) to service_role;

do $$
begin
  create extension if not exists pg_cron;
  if exists (select 1 from cron.job where jobname = 'payment-expire') then
    perform cron.unschedule('payment-expire');
  end if;
  perform cron.schedule(
    'payment-expire',
    '*/10 * * * *',
    $cmd$select public.jobs_enqueue('payment.expire', 'payment.expire:' || floor(extract(epoch from now()) / 600)::bigint::text)$cmd$
  );
  if exists (select 1 from cron.job where jobname = 'payment-reconcile') then
    perform cron.unschedule('payment-reconcile');
  end if;
  perform cron.schedule(
    'payment-reconcile',
    '*/30 * * * *',
    $cmd$select public.jobs_enqueue('payment.reconcile', 'payment.reconcile:' || floor(extract(epoch from now()) / 1800)::bigint::text)$cmd$
  );
exception when others then
  raise notice 'pg_cron unavailable (%): enqueue payment.expire (10 min) and payment.reconcile (30 min) another way.', sqlerrm;
end $$;
