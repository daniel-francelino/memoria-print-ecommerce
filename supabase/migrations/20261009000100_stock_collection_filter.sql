-- Stock list: filter finished products by the collection of their product (new column goes at the end).
create or replace view public.stock_overview with (security_invoker = true) as
  select i.id, i.kind, i.variant_id, i.name, i.unit, i.min_quantity, i.status,
         b.physical, b.reserved, b.available,
         (i.status = 'active' and i.track_quantity and b.available <= i.min_quantity) as is_low,
         (i.track_quantity and b.available <= 0) as is_empty,
         i.track_quantity, i.buy_flagged_at,
         p.collection_id
    from public.stock_items i
    join public.stock_balances b on b.item_id = i.id
    left join public.product_variants v on v.id = i.variant_id
    left join public.products p on p.id = v.product_id;
