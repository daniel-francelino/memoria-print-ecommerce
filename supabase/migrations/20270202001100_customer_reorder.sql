-- Customer area P2 (CAP-7 reorder). Existing migrations are untouched. Nothing here is executed against a database yet.
--   * customer_order_reorder_lines(token, number) returns what the bag needs to repeat an order: variant id, the order's own product
--     name and the quantity still standing (quantity minus cancelled) per variant, plus the market the order was paid in and whether
--     that market is open now. shop_tracking_view is not touched or widened: it stays the public /track and detail view.
--   * Ownership is decided exactly like customer_order_get: the session token hash resolves the account in SQL and the order must have
--     a site checkout whose lower(customer_email) equals the account e-mail. Foreign or unknown order = not_found, same answer.
--     ERP-created (custom) orders have no site checkout, so they never match; lines of offer other than 'authorial' are dropped too.
--   * No price, no stock and no market rule is decided here. The server still adds each line through shop_cart_add, which recomputes
--     the current price, availability and cart limits. No table, no write.
--   * Read function: does not extend the session. Service role only.
-- Answers: ok | none (no valid session) | not_found.

create function public.customer_order_reorder_lines(p_token_hash bytea, p_number text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  c_not_found constant jsonb := jsonb_build_object('status', 'not_found');
  v_account uuid := public.customer_session_account(p_token_hash);
  v_ref text := upper(btrim(coalesce(p_number, '')));
  v_email text;
  v_order uuid;
  v_market uuid;
  v_lines jsonb;
begin
  if v_account is null then
    return jsonb_build_object('status', 'none');
  end if;
  if char_length(v_ref) not between 1 and 40 then
    return c_not_found;
  end if;
  select email_norm into v_email from public.customer_accounts where id = v_account;
  select o.id, c.market_id into v_order, v_market
    from public.orders o
    join public.shop_checkouts c on c.order_id = o.id
   where o.number = v_ref
     and lower(c.customer_email) = v_email
   limit 1;
  if v_order is null then
    return c_not_found;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
           'variantId', l.variant_id,
           'name', l.name,
           'quantity', l.quantity) order by l.first_line), '[]'::jsonb)
    into v_lines
    from (
      select i.variant_id, min(i.product_name) as name,
             sum(i.quantity - i.quantity_cancelled)::int as quantity, min(i.line_no) as first_line
        from public.order_items i
       where i.order_id = v_order and i.offer = 'authorial' and i.quantity > i.quantity_cancelled
       group by i.variant_id
    ) l;
  return jsonb_build_object(
    'status', 'ok',
    'marketId', v_market,
    'marketOpen', public.shop_catalog_gate(v_market) is null,
    'lines', v_lines);
end $$;

revoke all on function public.customer_order_reorder_lines(bytea, text) from public, anon, authenticated;
grant execute on function public.customer_order_reorder_lines(bytea, text) to service_role;
