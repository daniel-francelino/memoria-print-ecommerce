-- Hardening of 20261201000100_money_currency.sql after the L14 reviews.
--
-- Error codes raised here (mapped to Portuguese in the app): receivable_not_found, order_not_found,
-- currency_mismatch, payments_provider_lower_check.
--
--   * A missing parent is an explicit error instead of a silent pass (the foreign key would only fail later).
--   * provider is stored in lower case so the (provider, external_ref) unique index cannot be dodged by case.
--   * truncate is also revoked from service_role.
--   * Moving a receivable to another order cannot change the compared currency.

create or replace function public.receivables_currency_match() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  c char(3);
begin
  if new.order_id is not null then
    select currency into c from public.orders where id = new.order_id;
    if not found then
      raise exception 'order_not_found';
    end if;
    if c <> new.currency then
      raise exception 'currency_mismatch';
    end if;
  end if;
  return new;
end $$;

create or replace function public.payments_currency_match() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  c char(3);
begin
  select currency into c from public.receivables where id = new.receivable_id;
  if not found then
    raise exception 'receivable_not_found';
  end if;
  if c <> new.currency then
    raise exception 'currency_mismatch';
  end if;
  return new;
end $$;

alter table public.payments
  add constraint payments_provider_lower_check check (provider is null or provider = lower(provider));

create trigger receivables_c_currency_match_upd_trg
  before update of order_id on public.receivables
  for each row when (old.order_id is distinct from new.order_id and new.order_id is not null)
  execute function public.receivables_currency_match();

revoke truncate on public.orders, public.receivables, public.payments from service_role;
