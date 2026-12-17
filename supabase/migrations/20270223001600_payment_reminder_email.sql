-- Pay-again e-mail for orders created before payment (docs/espacos/shop-order-before-payment.md, D-pay).
--   * shop_email_enqueue_at(dedupe, payload, run_at): internal twin of shop_email_enqueue with a delayed run_at; swallows errors.
--   * orders_payment_reminder_enqueue (AFTER INSERT on orders): when an awaiting_payment order of a checkout owned by an ACCOUNT is created,
--     enqueues ONE email.send job (template payment_reminder) 1 hour later, dedupe 'payment_reminder:<order id>'. Guest checkouts (account_id null),
--     invalid addresses and orders without a checkout get nothing. No later reminders. The payload carries the checkout id, never the public code
--     alone as a way to pay; the e-mail only links to the signed-in account.
--   * shop_payment_reminder_live(checkout): service_role check run by the handler at send time: order still awaiting_payment, checkout open
--     and not expired, account still present.

create function public.shop_email_enqueue_at(p_dedupe text, p_payload jsonb, p_run_at timestamptz) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.jobs_enqueue('email.send', 'email.send:' || p_dedupe, p_payload, p_run_at, 5);
exception when others then
  raise warning 'shop_email_enqueue_at_failed %', sqlstate;
end $$;
revoke all on function public.shop_email_enqueue_at(text, jsonb, timestamptz) from public, anon, authenticated, service_role;

create function public.orders_payment_reminder_enqueue() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_delay constant interval := make_interval(mins => 60);
  k public.shop_checkouts;
  v_email text;
begin
  select * into k from public.shop_checkouts where id = new.checkout_id;
  if not found or k.account_id is null then
    return new;
  end if;
  v_email := lower(btrim(k.customer_email));
  if v_email !~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' or char_length(v_email) > 254 then
    return new;
  end if;
  perform public.shop_email_enqueue_at('payment_reminder:' || new.id::text, jsonb_build_object(
    'template', 'payment_reminder',
    'to', v_email,
    'locale', coalesce(nullif(k.locale, ''), 'en'),
    'orderCode', new.public_code,
    'checkoutId', k.id,
    'totalCents', k.total_cents,
    'currency', k.currency::text), now() + c_delay);
  return new;
exception when others then
  raise warning 'orders_payment_reminder_enqueue_failed %', sqlstate;
  return new;
end $$;
revoke all on function public.orders_payment_reminder_enqueue() from public, anon, authenticated, service_role;

create trigger orders_payment_reminder_enqueue_trg
  after insert on public.orders
  for each row when (new.status = 'awaiting_payment' and new.checkout_id is not null)
  execute function public.orders_payment_reminder_enqueue();

create function public.shop_payment_reminder_live(p_checkout uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1
      from public.shop_checkouts k
      join public.orders o on o.checkout_id = k.id
      join public.customer_accounts a on a.id = k.account_id
     where k.id = p_checkout
       and o.status = 'awaiting_payment'
       and k.state in ('created', 'awaiting_payment')
       and k.expires_at > now())
$$;
revoke all on function public.shop_payment_reminder_live(uuid) from public, anon, authenticated;
grant execute on function public.shop_payment_reminder_live(uuid) to service_role;
