-- Explicit currency and origin on the money rows that already exist (receivables, payments, orders).
-- Nothing changes for the current flows: every existing row and every insert that does not name the
-- column is EUR (constant default, so no table rewrite and no row trigger fires on the backfill).
--
-- Error codes raised here (mapped to Portuguese in the app):
--   currency_not_released, currency_mismatch, currency_immutable, payments_immutable.
--
-- Rules kept by the database:
--   * While market_settings.multi_currency_ready is false, these three tables accept only the base
--     currency. Nothing in this migration (or any function of it) turns that flag on: only the owner can,
--     after the audit of the aggregates that sum cents without a currency (L15) is done and corrected.
--   * A payment has the currency of its receivable; a receivable with an order has the currency of that
--     order. Checked by an insert trigger (one primary key lookup) instead of a composite constraint,
--     which would need a redundant unique key on receivables and orders and a new column on every
--     child insert path.
--   * The currency of a money row never changes after it is written (payments are already immutable).

alter table public.orders
  add column currency char(3) not null default 'EUR' references public.currencies (code) on delete restrict;
alter table public.receivables
  add column currency char(3) not null default 'EUR' references public.currencies (code) on delete restrict;
alter table public.payments
  add column currency char(3) not null default 'EUR' references public.currencies (code) on delete restrict,
  add column source text not null default 'manual' constraint payments_source_check check (source in ('manual', 'gateway')),
  add column provider text constraint payments_provider_check
    check (provider is null or char_length(provider) between 1 and 40),
  add column external_ref text constraint payments_external_ref_check
    check (external_ref is null or char_length(external_ref) between 1 and 200),
  add column method_detail jsonb constraint payments_method_detail_check
    check (method_detail is null
           or (jsonb_typeof(method_detail) = 'object' and char_length(method_detail::text) <= 2000));

alter table public.payments
  add constraint payments_origin_check check (
    (source = 'manual' and provider is null and external_ref is null)
    or (source = 'gateway' and provider is not null and external_ref is not null));

create unique index payments_provider_ref_uniq on public.payments (provider, external_ref)
  where external_ref is not null;

create function public.money_base_currency() returns char(3)
language sql immutable as $$
  select 'EUR'::char(3)
$$;

-- Reusable guard: a row in a currency other than the base needs the owner's release
-- (market_settings.multi_currency_ready) and an active currency.
create function public.money_currency_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.currency is distinct from public.money_base_currency()
     and (not coalesce((select multi_currency_ready from public.market_settings), false)
          or not coalesce((select active from public.currencies where code = new.currency), false)) then
    raise exception 'currency_not_released';
  end if;
  return new;
end $$;

create function public.receivables_currency_match() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  c char(3);
begin
  if new.order_id is not null then
    select currency into c from public.orders where id = new.order_id;
    if c is not null and c <> new.currency then
      raise exception 'currency_mismatch';
    end if;
  end if;
  return new;
end $$;

create function public.payments_currency_match() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  c char(3);
begin
  select currency into c from public.receivables where id = new.receivable_id;
  if c is not null and c <> new.currency then
    raise exception 'currency_mismatch';
  end if;
  return new;
end $$;

create function public.money_currency_immutable() returns trigger
language plpgsql as $$
begin
  raise exception 'currency_immutable';
end $$;

create trigger orders_currency_guard_trg
  before insert on public.orders
  for each row execute function public.money_currency_guard();
create trigger receivables_a_currency_guard_trg
  before insert on public.receivables
  for each row execute function public.money_currency_guard();
create trigger receivables_b_currency_match_trg
  before insert on public.receivables
  for each row execute function public.receivables_currency_match();
create trigger payments_a_currency_guard_trg
  before insert on public.payments
  for each row execute function public.money_currency_guard();
create trigger payments_b_currency_match_trg
  before insert on public.payments
  for each row execute function public.payments_currency_match();

create trigger orders_currency_immutable_trg
  before update on public.orders
  for each row when (old.currency is distinct from new.currency)
  execute function public.money_currency_immutable();
create trigger receivables_currency_immutable_trg
  before update on public.receivables
  for each row when (old.currency is distinct from new.currency)
  execute function public.money_currency_immutable();

create trigger payments_no_truncate_trg
  before truncate on public.payments
  for each statement execute function public.payments_immutable();

revoke truncate on public.orders, public.receivables, public.payments from public, anon, authenticated;

revoke all on function public.money_base_currency() from public, anon;
grant execute on function public.money_base_currency() to authenticated;
revoke all on function public.money_currency_guard() from public, anon, authenticated;
revoke all on function public.receivables_currency_match() from public, anon, authenticated;
revoke all on function public.payments_currency_match() from public, anon, authenticated;
revoke all on function public.money_currency_immutable() from public, anon, authenticated;
