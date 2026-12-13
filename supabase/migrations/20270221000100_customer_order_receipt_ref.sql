-- Account-only lookup of the gateway payment reference of the signed-in customer's own order, so the server can ask the gateway for its hosted receipt.
--   * customer_order_receipt_ref(token, number): service_role. { status:'ok', paymentRef } for the single live gateway receipt of the owner's order;
--     { status:'none' } without a session; { status:'not_found' } for an unknown order, someone else's order or an order with no live gateway receipt.
-- Read only; payments rows are never touched.

create function public.customer_order_receipt_ref(p_token_hash bytea, p_number text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  c_not_found constant jsonb := jsonb_build_object('status', 'not_found');
  v_account uuid;
  v_ref text := upper(btrim(coalesce(p_number, '')));
  v_code text := public.order_public_code_norm(p_number);
  v_email text;
  v_order uuid;
  v_payment text;
begin
  v_account := public.customer_session_account(p_token_hash);
  if v_account is null then
    return jsonb_build_object('status', 'none');
  end if;
  if char_length(v_ref) not between 1 and 40 then
    return c_not_found;
  end if;
  select email_norm into v_email from public.customer_accounts where id = v_account;
  select o.id into v_order
    from public.orders o
   where (o.public_code = v_code or o.number = v_ref)
     and exists (select 1 from public.shop_checkouts c
                  where c.order_id = o.id and (c.account_id = v_account or (c.account_id is null and lower(c.customer_email) = v_email)))
   limit 1;
  if v_order is null then
    return c_not_found;
  end if;
  select g.external_ref into v_payment
    from public.payments g
    join public.receivables r on r.id = g.receivable_id
   where r.order_id = v_order
     and g.kind = 'receipt' and g.source = 'gateway' and g.provider = 'stripe'
     and not exists (select 1 from public.payments z where z.kind = 'reversal' and z.original_id = g.id)
   order by g.recorded_at, g.id
   limit 1;
  if v_payment is null then
    return c_not_found;
  end if;
  return jsonb_build_object('status', 'ok', 'paymentRef', v_payment);
end $$;

revoke all on function public.customer_order_receipt_ref(bytea, text) from public, anon, authenticated;
grant execute on function public.customer_order_receipt_ref(bytea, text) to service_role;
