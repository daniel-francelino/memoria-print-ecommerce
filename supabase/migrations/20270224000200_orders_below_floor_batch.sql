-- Batch form of order_below_floor for the ERP Gelato send queue (docs/espacos/shop-destination-vs-market.md, decision 6).
create function public.orders_below_floor(p_orders uuid[]) returns uuid[]
language sql stable security definer set search_path = public, pg_temp as $$
  select case when public.has_action('costs.view')
              then coalesce((select array_agg(o.id)
                               from public.orders o
                               join public.shop_shipping_quotes q on q.id = o.shipment_live_quote_id
                              where o.id = any (p_orders) and q.below_floor), '{}'::uuid[]) end
$$;
revoke all on function public.orders_below_floor(uuid[]) from public, anon, service_role;
grant execute on function public.orders_below_floor(uuid[]) to authenticated;
