create function public.shop_late_payment_email(p_order uuid, p_decision text, p_amount_cents bigint default null, p_currency text default null)
returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_email_pattern constant text := '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$';
  v_email text;
  v_locale text;
  v_code text;
  v_total bigint;
  v_currency text;
begin
  if p_decision not in ('refund_requested', 'order_accepted') then
    return;
  end if;
  select lower(btrim(c.customer_email)), coalesce(nullif(c.locale, ''), 'en'), o.public_code, c.total_cents, c.currency::text
    into v_email, v_locale, v_code, v_total, v_currency
    from public.orders o
    join public.shop_checkouts c on c.id = o.checkout_id
   where o.id = p_order
     and exists (
       select 1 from public.payment_exceptions e
         join public.payment_sessions ps on ps.id = e.session_id
        where ps.checkout_id = c.id and e.kind = 'late_payment');
  if v_email is null or v_code is null
     or v_email !~* c_email_pattern or char_length(v_email) > 254 then
    return;
  end if;
  perform public.shop_email_enqueue('late_payment:' || p_order::text || ':' || p_decision, jsonb_build_object(
    'template', 'late_payment_decision',
    'to', v_email,
    'locale', v_locale,
    'orderCode', v_code,
    'amountCents', coalesce(p_amount_cents, v_total),
    'currency', coalesce(upper(nullif(btrim(p_currency), '')), v_currency),
    'decision', p_decision));
exception when others then
  raise warning 'shop_late_payment_email_failed %', sqlstate;
end $$;
revoke all on function public.shop_late_payment_email(uuid, text, bigint, text) from public, anon, authenticated, service_role;

create function public.shop_late_payment_refund_email() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_order uuid;
begin
  select r.order_id into v_order from public.receivables r where r.id = new.receivable_id;
  if v_order is not null then
    perform public.shop_late_payment_email(v_order, 'refund_requested', new.amount_cents, new.currency::text);
  end if;
  return new;
exception when others then
  raise warning 'shop_late_payment_refund_email_failed %', sqlstate;
  return new;
end $$;
revoke all on function public.shop_late_payment_refund_email() from public, anon, authenticated, service_role;

create trigger payment_refunds_late_payment_email_trg
  after insert on public.payment_refunds
  for each row execute function public.shop_late_payment_refund_email();

create function public.shop_late_payment_resolved_email() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_status text;
begin
  select o.status into v_status from public.orders o where o.id = new.order_id;
  if v_status is not null and not public.order_status_unpaid(v_status) and v_status <> 'cancelled' then
    perform public.shop_late_payment_email(new.order_id, 'order_accepted');
  end if;
  return new;
exception when others then
  raise warning 'shop_late_payment_resolved_email_failed %', sqlstate;
  return new;
end $$;
revoke all on function public.shop_late_payment_resolved_email() from public, anon, authenticated, service_role;

create trigger order_status_log_late_payment_email_trg
  after insert on public.order_status_log
  for each row when (new.action = 'review_resolved')
  execute function public.shop_late_payment_resolved_email();
