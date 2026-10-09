-- Orders: the "Adicionar artigo" picker gets the same paged, filtered and sorted catalog as the
-- sales screen (see 20261009000300_sale_catalog_paging.sql). The difference is what can be added:
-- every active variation, stock-supplied or made to order. `available` is the stock left, and is
-- null for what is made to order or for people who cannot see stock.
-- The older `search_order_variants(text)` stays: the point-of-sale screen still uses it.

create function public.order_catalog()
returns table (
  id uuid, sku text, product_id uuid, product_name text, label text, price_cents int, available numeric,
  category_id uuid, category_name text, collection_id uuid, collection_name text, options jsonb,
  supply text, offer text
)
language sql stable security definer set search_path = public as $$
  select v.id, v.sku, p.id, p.name, public.variant_label(v.id), v.price_cents,
         case when v.supply = 'stock' and public.has_action('stock.view') then b.available end,
         p.category_id, c.name, p.collection_id, col.name, public.variant_option_list(v.id),
         v.supply, p.offer
    from public.product_variants v
    join public.products p on p.id = v.product_id
    join public.product_categories c on c.id = p.category_id
    left join public.collections col on col.id = p.collection_id
    left join public.stock_items si on si.variant_id = v.id
    left join public.stock_balances b on b.item_id = si.id
   where (public.has_action('orders.create') or public.has_action('orders.update'))
     and v.status = 'active' and p.status <> 'archived'
$$;
revoke all on function public.order_catalog() from public, anon;

-- One page. `p_in_stock` keeps what can be ordered right now: made to order, or with stock left.
create function public.search_order_catalog(
  p_search text, p_category uuid, p_collection uuid, p_in_stock boolean,
  p_options jsonb, p_sort text, p_offset int, p_limit int
)
returns table (
  id uuid, sku text, product_id uuid, product_name text, label text, price_cents int, available numeric,
  category_id uuid, category_name text, collection_id uuid, collection_name text, options jsonb,
  supply text, offer text, total bigint
)
language sql stable security definer set search_path = public as $$
  select c.id, c.sku, c.product_id, c.product_name, c.label, c.price_cents, c.available,
         c.category_id, c.category_name, c.collection_id, c.collection_name, c.options,
         c.supply, c.offer, count(*) over ()
    from public.order_catalog() c
   where (nullif(btrim(p_search), '') is null
          or c.sku ilike '%' || btrim(p_search) || '%' or c.product_name ilike '%' || btrim(p_search) || '%')
     and (p_category is null or c.category_id = p_category)
     and (p_collection is null or c.collection_id = p_collection)
     and (not coalesce(p_in_stock, false) or c.supply = 'made_to_order' or c.available is null or c.available > 0)
     and not exists (
       select 1 from jsonb_each_text(coalesce(p_options, '{}'::jsonb)) e
        where not exists (
          select 1 from jsonb_array_elements(c.options) o
           where o ->> 'attributeName' = e.key and o ->> 'optionName' = e.value
        )
     )
   order by case when p_sort = 'price_asc' then c.price_cents end asc,
            case when p_sort = 'price_desc' then c.price_cents end desc,
            case when p_sort = 'available' then c.available end desc nulls last,
            c.product_name, c.sku, c.id
  offset greatest(coalesce(p_offset, 0), 0)
   limit least(greatest(coalesce(p_limit, 24), 1), 50)
$$;
revoke all on function public.search_order_catalog(text, uuid, uuid, boolean, jsonb, text, int, int)
  from public, anon;

-- What the filters can offer for this search (same shape as `sale_catalog_facets`).
create function public.order_catalog_facets(
  p_search text, p_category uuid, p_collection uuid, p_in_stock boolean
) returns jsonb
language sql stable security definer set search_path = public as $$
  with base as (
    select * from public.order_catalog() c
     where nullif(btrim(p_search), '') is null
        or c.sku ilike '%' || btrim(p_search) || '%' or c.product_name ilike '%' || btrim(p_search) || '%'
  ),
  scoped as (
    select * from base b
     where (p_category is null or b.category_id = p_category)
       and (p_collection is null or b.collection_id = p_collection)
       and (not coalesce(p_in_stock, false) or b.supply = 'made_to_order' or b.available is null or b.available > 0)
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
revoke all on function public.order_catalog_facets(text, uuid, uuid, boolean) from public, anon;
