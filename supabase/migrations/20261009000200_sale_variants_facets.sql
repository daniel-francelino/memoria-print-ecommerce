-- Sales screen: the variation search also returns what the filters need (product, category,
-- collection and the chosen options), so the screen can filter and sort like a shop. The cap goes
-- from 40 to 300 results, because filtering and sorting happen over what the search returned.

drop function public.search_sale_variants(text);
create function public.search_sale_variants(p_search text)
returns table (
  id uuid, sku text, product_id uuid, product_name text, label text, price_cents int, available numeric,
  category_id uuid, category_name text, collection_id uuid, collection_name text, options jsonb
)
language sql stable security definer set search_path = public as $$
  select v.id, v.sku, p.id, p.name, public.variant_label(v.id), v.price_cents, b.available,
         p.category_id, c.name, p.collection_id, col.name,
         coalesce((
           select jsonb_agg(jsonb_build_object(
                    'attributeId', a.id, 'attributeName', a.name, 'optionId', o.id, 'optionName', o.name
                  ) order by a.sort_order, a.name)
             from public.product_variant_options vo
             join public.product_attributes a on a.id = vo.attribute_id
             join public.product_attribute_options o on o.id = vo.option_id
            where vo.variant_id = v.id
         ), '[]'::jsonb)
    from public.product_variants v
    join public.products p on p.id = v.product_id
    join public.product_categories c on c.id = p.category_id
    left join public.collections col on col.id = p.collection_id
    join public.stock_items si on si.variant_id = v.id and si.status = 'active'
    join public.stock_balances b on b.item_id = si.id
   where public.has_action('sales.create')
     and v.status = 'active' and p.status <> 'archived' and v.supply = 'stock'
     and (nullif(btrim(p_search), '') is null
          or v.sku ilike '%' || btrim(p_search) || '%' or p.name ilike '%' || btrim(p_search) || '%')
   order by p.name, v.sku
   limit 300
$$;
revoke all on function public.search_sale_variants(text) from public, anon;

drop function public.search_fair_variants(uuid, text);
create function public.search_fair_variants(p_fair uuid, p_search text)
returns table (
  id uuid, sku text, product_id uuid, product_name text, label text, price_cents int, available numeric,
  category_id uuid, category_name text, collection_id uuid, collection_name text, options jsonb
)
language sql stable security definer set search_path = public as $$
  select v.id, v.sku, p.id, p.name, public.variant_label(v.id), v.price_cents, s.at_fair,
         p.category_id, c.name, p.collection_id, col.name,
         coalesce((
           select jsonb_agg(jsonb_build_object(
                    'attributeId', a.id, 'attributeName', a.name, 'optionId', o.id, 'optionName', o.name
                  ) order by a.sort_order, a.name)
             from public.product_variant_options vo
             join public.product_attributes a on a.id = vo.attribute_id
             join public.product_attribute_options o on o.id = vo.option_id
            where vo.variant_id = v.id
         ), '[]'::jsonb)
    from public.fair_packing_status s
    join public.product_variants v on v.id = s.variant_id
    join public.products p on p.id = v.product_id
    join public.product_categories c on c.id = p.category_id
    left join public.collections col on col.id = p.collection_id
   where public.has_action('sales.create') and s.fair_id = p_fair and s.is_carried
     and v.status = 'active' and p.status <> 'archived' and v.supply = 'stock'
     and (nullif(btrim(p_search), '') is null
          or v.sku ilike '%' || btrim(p_search) || '%' or p.name ilike '%' || btrim(p_search) || '%')
   order by p.name, v.sku
   limit 300
$$;
revoke all on function public.search_fair_variants(uuid, text) from public, anon;
