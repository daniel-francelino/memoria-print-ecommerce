create or replace function public.shop_payment_reminder_live(p_checkout uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1
      from public.shop_checkouts k
      join public.orders o on o.checkout_id = k.id
      join public.customer_accounts a on a.id = k.account_id
     where k.id = p_checkout
       and o.status = 'awaiting_payment'
       and k.state in ('created', 'awaiting_payment')
       and k.expires_at > now()
       and not exists (
         select 1 from public.payment_sessions s
          where s.checkout_id = k.id
            and s.state in ('created', 'open', 'processing')
            and s.expires_at > now()))
$$;
revoke all on function public.shop_payment_reminder_live(uuid) from public, anon, authenticated;
grant execute on function public.shop_payment_reminder_live(uuid) to service_role;
