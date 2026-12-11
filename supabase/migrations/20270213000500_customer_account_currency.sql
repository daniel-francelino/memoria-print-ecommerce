-- Preferred currency of the customer account. Existing migrations are untouched. Nothing here is executed against a database yet.
--   * customer_accounts.currency: nullable ISO 4217 style code, checked by shape.
--   * customer_account_currency_set(token_hash, currency): service role only. Resolves the session account, accepts only an active
--     currency from public.currencies, last write wins (no version bump: the preference is advisory and written automatically).
--     Answers {"status":"none"} without a valid session and {"status":"invalid"} for an unknown or inactive currency.

alter table public.customer_accounts
  add column currency text constraint customer_accounts_currency_check check (currency is null or currency ~ '^[A-Z]{3}$');

create function public.customer_account_currency_set(p_token_hash bytea, p_currency text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_account uuid := public.customer_session_account(p_token_hash);
begin
  if v_account is null then
    return jsonb_build_object('status', 'none');
  end if;
  if p_currency is null or p_currency !~ '^[A-Z]{3}$'
     or not exists (select 1 from public.currencies c where c.code::text = p_currency and c.active) then
    return jsonb_build_object('status', 'invalid');
  end if;
  update public.customer_accounts set currency = p_currency where id = v_account and currency is distinct from p_currency;
  return jsonb_build_object('status', 'ok');
end $$;

revoke all on function public.customer_account_currency_set(bytea, text) from public, anon, authenticated;
grant execute on function public.customer_account_currency_set(bytea, text) to service_role;
