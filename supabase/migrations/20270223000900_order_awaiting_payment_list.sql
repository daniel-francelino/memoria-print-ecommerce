create function public.shop_awaiting_orders_list(
  p_status text default null, p_search text default null, p_limit int default 10, p_offset int default 0
) returns table (
  order_id uuid, public_code text, number text, status text, total_cents bigint, currency text, market_name text,
  expires_at timestamptz, created_at timestamptz, checkout_state text, buyer_name text, buyer_email text, total_count bigint)
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_pii boolean := public.has_action('orders.resolve_awaiting');
  v_search text := nullif(btrim(coalesce(p_search, '')), '');
begin
  if not public.has_action('orders.view_awaiting') then
    raise exception 'forbidden';
  end if;
  if p_limit is null or p_limit not between 1 and 200 or p_offset is null or p_offset < 0
     or (p_status is not null and not public.order_status_unpaid(p_status))
     or (v_search is not null and char_length(v_search) > 80) then
    raise exception 'payment_invalid';
  end if;
  return query
    select o.id, o.public_code, o.number, o.status, k.total_cents, k.currency::text, m.name, k.expires_at, o.created_at, k.state,
           case when v_pii then k.customer_name end, case when v_pii then k.customer_email end,
           count(*) over ()
      from public.orders o
      join public.shop_checkouts k on k.id = o.checkout_id
      left join public.markets m on m.id = k.market_id
     where public.order_status_unpaid(o.status)
       and (p_status is null or o.status = p_status)
       and (v_search is null or o.public_code ilike '%' || replace(replace(replace(v_search, '\', '\\'), '%', '\%'), '_', '\_') || '%')
     order by o.created_at desc, o.id
     limit p_limit offset p_offset;
end $$;
revoke all on function public.shop_awaiting_orders_list(text, text, int, int) from public, anon;
grant execute on function public.shop_awaiting_orders_list(text, text, int, int) to authenticated;
