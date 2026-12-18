create or replace function public.shop_late_payment_refund_email() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_order uuid;
begin
  select r.order_id into v_order from public.receivables r where r.id = new.receivable_id;
  if v_order is not null and exists (
    select 1
      from public.payments p
      join public.payment_exceptions e
        on e.kind = 'late_payment'
       and e.dedupe_key = 'late_payment:' || p.provider || ':' || p.external_ref
     where p.id = new.original_payment_id
       and p.external_ref is not null) then
    perform public.shop_late_payment_email(v_order, 'refund_requested', new.amount_cents, new.currency::text);
  end if;
  return new;
exception when others then
  raise warning 'shop_late_payment_refund_email_failed %', sqlstate;
  return new;
end $$;
revoke all on function public.shop_late_payment_refund_email() from public, anon, authenticated, service_role;
