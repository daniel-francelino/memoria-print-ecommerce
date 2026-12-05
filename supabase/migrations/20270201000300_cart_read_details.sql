-- Phase 2 S2 (read side only): the cart read also returns the lead time and the option labels of each line.
-- Existing migrations are untouched. Not applied to any remote database.
--   * Same data the public product read already exposes (shop_product); no price, cost or internal reason is added.
--   * Shipping mode and amount are NOT part of this change: they depend on a destination quote and on an open owner decision.

create or replace function public.shop_cart_view(p_cart uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c public.shop_carts;
  m public.markets;
  v_items jsonb;
begin
  select * into c from public.shop_carts where id = p_cart;
  select * into m from public.markets where id = c.market_id;
  select coalesce(jsonb_agg(jsonb_build_object(
           'variantId', i.variant_id,
           'productId', p.id,
           'productName', p.name,
           'sku', pv.sku,
           'quantity', i.quantity,
           'available', pr.price is not null,
           'unitPriceCents', pr.price,
           'lineCents', case when pr.price is null then null else pr.price::bigint * i.quantity end,
           'leadTimeDays', pv.lead_time_days,
           'options', coalesce((
             select jsonb_agg(jsonb_build_object('attribute', a.name, 'option', o.name)
                              order by a.sort_order, a.name, o.sort_order, o.name)
               from public.product_variant_options vo
               join public.product_attributes a on a.id = vo.attribute_id
               join public.product_attribute_options o on o.id = vo.option_id
              where vo.variant_id = pv.id and a.status = 'active' and o.status = 'active'
           ), '[]'::jsonb)
         ) order by i.created_at, i.variant_id), '[]'::jsonb)
    into v_items
    from public.shop_cart_items i
    join public.product_variants pv on pv.id = i.variant_id
    join public.products p on p.id = pv.product_id
    cross join lateral (select public.shop_variant_public_price(i.variant_id, c.market_id) as price) pr
   where i.cart_id = c.id;
  return jsonb_build_object(
    'marketId', c.market_id,
    'countryCode', c.country_code,
    'currency', m.currency::text,
    'revision', c.revision,
    'expiresAt', c.expires_at,
    'items', v_items
  );
end $$;
