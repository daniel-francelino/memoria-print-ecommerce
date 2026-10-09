-- Sales screen: the catalog is paged, filtered and sorted by the database (infinite scroll), instead
-- of returning every variation. One base function serves both the shop stock (no fair) and the
-- stand of a fair edition; the search pages over it and a second function gives the filter options.

drop function if exists public.search_sale_variants(text);
drop function if exists public.search_fair_variants(uuid, text);

-- The attribute choices of a variation: [{attributeId, attributeName, optionId, optionName}].
create function public.variant_option_list(p_variant uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'attributeId', a.id, 'attributeName', a.name, 'optionId', o.id, 'optionName', o.name
         ) order by a.sort_order, a.name), '[]'::jsonb)
    from public.product_variant_options vo
    join public.product_attributes a on a.id = vo.attribute_id
    join public.product_attribute_options o on o.id = vo.option_id
   where vo.variant_id = p_variant
$$;
revoke all on function public.variant_option_list(uuid) from public, anon, authenticated;

-- Sellable variations: active, stock-supplied. With a fair, only what is on its stand (and how many).
create function public.sale_catalog(p_fair uuid)
returns table (
  id uuid, sku text, product_id uuid, product_name text, label text, price_cents int, available numeric,
  category_id uuid, category_name text, collection_id uuid, collection_name text, options jsonb
)
language sql stable security definer set search_path = public as $$
  select v.id, v.sku, p.id, p.name, public.variant_label(v.id), v.price_cents, b.available,
         p.category_id, c.name, p.collection_id, col.name, public.variant_option_list(v.id)
    from public.product_variants v
    join public.products p on p.id = v.product_id
    join public.product_categories c on c.id = p.category_id
    left join public.collections col on col.id = p.collection_id
    join public.stock_items si on si.variant_id = v.id and si.status = 'active'
    join public.stock_balances b on b.item_id = si.id
   where p_fair is null and public.has_action('sales.create')
     and v.status = 'active' and p.status <> 'archived' and v.supply = 'stock'
  union all
  select v.id, v.sku, p.id, p.name, public.variant_label(v.id), v.price_cents, s.at_fair,
         p.category_id, c.name, p.collection_id, col.name, public.variant_option_list(v.id)
    from public.fair_packing_status s
    join public.product_variants v on v.id = s.variant_id
    join public.products p on p.id = v.product_id
    join public.product_categories c on c.id = p.category_id
    left join public.collections col on col.id = p.collection_id
   where p_fair is not null and public.has_action('sales.create') and s.fair_id = p_fair and s.is_carried
     and v.status = 'active' and p.status <> 'archived' and v.supply = 'stock'
$$;
revoke all on function public.sale_catalog(uuid) from public, anon;

-- One page of the catalog. `p_options` is {"Tamanho": "A4", ...}: every pair must match.
-- `p_sort`: name (default), price_asc, price_desc, available. `total` is the size of the whole result.
create function public.search_sale_variants(
  p_fair uuid, p_search text, p_category uuid, p_collection uuid, p_in_stock boolean,
  p_options jsonb, p_sort text, p_offset int, p_limit int
)
returns table (
  id uuid, sku text, product_id uuid, product_name text, label text, price_cents int, available numeric,
  category_id uuid, category_name text, collection_id uuid, collection_name text, options jsonb,
  total bigint
)
language sql stable security definer set search_path = public as $$
  select c.id, c.sku, c.product_id, c.product_name, c.label, c.price_cents, c.available,
         c.category_id, c.category_name, c.collection_id, c.collection_name, c.options,
         count(*) over ()
    from public.sale_catalog(p_fair) c
   where (nullif(btrim(p_search), '') is null
          or c.sku ilike '%' || btrim(p_search) || '%' or c.product_name ilike '%' || btrim(p_search) || '%')
     and (p_category is null or c.category_id = p_category)
     and (p_collection is null or c.collection_id = p_collection)
     and (not coalesce(p_in_stock, false) or c.available > 0)
     and not exists (
       select 1 from jsonb_each_text(coalesce(p_options, '{}'::jsonb)) e
        where not exists (
          select 1 from jsonb_array_elements(c.options) o
           where o ->> 'attributeName' = e.key and o ->> 'optionName' = e.value
        )
     )
   order by case when p_sort = 'price_asc' then c.price_cents end asc,
            case when p_sort = 'price_desc' then c.price_cents end desc,
            case when p_sort = 'available' then c.available end desc,
            c.product_name, c.sku, c.id
  offset greatest(coalesce(p_offset, 0), 0)
   limit least(greatest(coalesce(p_limit, 24), 1), 50)
$$;
revoke all on function public.search_sale_variants(uuid, text, uuid, uuid, boolean, jsonb, text, int, int)
  from public, anon;

-- What the filters can offer for this search: categories and collections of the matches, and the
-- options (by attribute name) of what is left after category, collection and availability.
create function public.sale_catalog_facets(
  p_fair uuid, p_search text, p_category uuid, p_collection uuid, p_in_stock boolean
) returns jsonb
language sql stable security definer set search_path = public as $$
  with base as (
    select * from public.sale_catalog(p_fair) c
     where nullif(btrim(p_search), '') is null
        or c.sku ilike '%' || btrim(p_search) || '%' or c.product_name ilike '%' || btrim(p_search) || '%'
  ),
  scoped as (
    select * from base b
     where (p_category is null or b.category_id = p_category)
       and (p_collection is null or b.collection_id = p_collection)
       and (not coalesce(p_in_stock, false) or b.available > 0)
  )
  select jsonb_build_object(
    'categories', coalesce((
      select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name) order by t.name)
        from (select distinct category_id as id, category_name as name from base) t
    ), '[]'::jsonb),
    'collections', coalesce((
      select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name) order by t.name)
        from (select distinct collection_id as id, collection_name as name from base
               where collection_id is not null) t
    ), '[]'::jsonb),
    'options', coalesce((
      select jsonb_agg(jsonb_build_object('attribute', t.attribute, 'names', t.names) order by t.attribute)
        from (
          select o ->> 'attributeName' as attribute, jsonb_agg(distinct o ->> 'optionName') as names
            from scoped s, jsonb_array_elements(s.options) o
           group by 1
        ) t
    ), '[]'::jsonb)
  )
$$;
revoke all on function public.sale_catalog_facets(uuid, text, uuid, uuid, boolean) from public, anon;
