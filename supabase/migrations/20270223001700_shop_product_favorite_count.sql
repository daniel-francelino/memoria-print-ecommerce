-- Product favorite count (D-favcount). Existing migrations are untouched.
--   * shop_product_favorite_count(product) returns the number of accounts that saved an active authorial product, only when it
--     reaches c_min (10). Below the threshold, and for an unknown, deleted, inactive or non-authorial product, the answer is null.
--     The threshold lives only here. One integer or null, never account ids, dates or per-user data. service_role only.
--   * Index on product_id so the per-product count does not scan the table.

create index customer_favorites_product_idx on public.customer_favorites (product_id);

create function public.shop_product_favorite_count(p_product uuid) returns int
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  c_min constant int := 10;
  v_count int;
begin
  if p_product is null then
    return null;
  end if;
  select count(*)::int into v_count
    from public.customer_favorites f
    join public.products p on p.id = f.product_id
   where f.product_id = p_product and p.status = 'active' and p.offer = 'authorial';
  if v_count >= c_min then
    return v_count;
  end if;
  return null;
end $$;

revoke all on function public.shop_product_favorite_count(uuid) from public, anon, authenticated;
grant execute on function public.shop_product_favorite_count(uuid) to service_role;
