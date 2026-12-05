-- Point of sale, phase 2 (selling at a fair): one search that serves the grid of the PDV, the filters and the lookup
-- of a sale by its idempotency key. See docs/espacos/pdv.md. It only reads; nothing here writes sales or stock.

-- Sellable variants for a session: at a fair only what is on the stand, otherwise the free stock. Adds the category,
-- the collection, how much was already sold in this session (to put the best sellers first) and, at a fair, the
-- packing item that a reinforcement needs.
create function public.pos_search_variants(p_session uuid, p_search text, p_category uuid, p_collection uuid)
returns table (
  id uuid, sku text, product_name text, label text, price_cents int, available numeric,
  category_id uuid, collection_id uuid, sold numeric, pack_id uuid
)
language plpgsql stable security definer set search_path = public as $$
declare
  s public.pos_sessions;
  term text := nullif(btrim(p_search), '');
begin
  if not (public.has_action('pos.use') and public.has_action('sales.create')) then
    raise exception 'forbidden';
  end if;
  select * into s from public.pos_sessions where pos_sessions.id = p_session;
  if not found then
    raise exception 'session_not_found';
  end if;
  if s.opened_by is distinct from auth.uid() and not public.has_action('pos.manage_sessions') then
    raise exception 'session_not_yours';
  end if;

  return query
  with sold_qty as (
    select i.variant_id, sum(i.quantity)::numeric as qty
      from public.sale_items i
      join public.sales x on x.id = i.sale_id
     where x.pos_session_id = p_session and x.status = 'confirmed'
     group by i.variant_id
  )
  select v.id, v.sku, p.name, public.variant_label(v.id), v.price_cents,
         case when s.fair_id is null then b.available else fs.at_fair end,
         p.category_id, p.collection_id, coalesce(sq.qty, 0), fs.id
    from public.product_variants v
    join public.products p on p.id = v.product_id
    left join public.stock_items si on si.variant_id = v.id and si.status = 'active'
    left join public.stock_balances b on b.item_id = si.id
    left join public.fair_packing_status fs on fs.variant_id = v.id and fs.fair_id = s.fair_id and fs.is_carried
    left join sold_qty sq on sq.variant_id = v.id
   where v.status = 'active' and p.status <> 'archived' and v.supply = 'stock'
     and (case when s.fair_id is null then b.item_id is not null else fs.id is not null end)
     and (term is null or v.sku ilike '%' || term || '%' or p.name ilike '%' || term || '%')
     and (p_category is null or p.category_id = p_category)
     and (p_collection is null or p.collection_id = p_collection)
   order by coalesce(sq.qty, 0) desc, p.name, v.sku
   limit 60;
end $$;

-- Categories and collections that have something to sell, for the filter tabs.
create function public.pos_catalog_filters()
returns table (kind text, id uuid, name text)
language sql stable security definer set search_path = public as $$
  select 'category', c.id, c.name
    from public.product_categories c
   where public.has_action('pos.use') and c.status = 'active'
     and exists (select 1 from public.products p join public.product_variants v on v.product_id = p.id
                  where p.category_id = c.id and p.status <> 'archived' and v.status = 'active' and v.supply = 'stock')
  union all
  select 'collection', c.id, c.name
    from public.collections c
   where public.has_action('pos.use') and c.status = 'active'
     and exists (select 1 from public.products p join public.product_variants v on v.product_id = p.id
                  where p.collection_id = c.id and p.status <> 'archived' and v.status = 'active' and v.supply = 'stock')
  order by 1, 3
$$;

-- Did an attempt go through? After a lost answer or a closed tab, the key tells whether the sale exists. Only the
-- caller's own sales are visible this way.
create function public.pos_sale_by_key(p_key text)
returns table (id uuid, number text, total_cents bigint)
language sql stable security definer set search_path = public as $$
  select s.id, s.number, s.total_cents
    from public.sales s
   where public.has_action('pos.use') and s.idempotency_key = p_key and s.created_by = auth.uid()
$$;

revoke all on function public.pos_search_variants(uuid, text, uuid, uuid) from public, anon;
revoke all on function public.pos_catalog_filters() from public, anon;
revoke all on function public.pos_sale_by_key(text) from public, anon;
grant execute on function public.pos_search_variants(uuid, text, uuid, uuid) to authenticated;
grant execute on function public.pos_catalog_filters() to authenticated;
grant execute on function public.pos_sale_by_key(text) to authenticated;
