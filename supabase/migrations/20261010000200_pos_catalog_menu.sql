-- Point of sale, sell screen: a menu first (categories, then the collections inside the chosen one) and a grid
-- that loads one page at a time as it scrolls, instead of the first 60 matches. The search looks at every word
-- typed (name, SKU, variation, collection, category), ignoring case and accents. "Sob encomenda" uses the same
-- functions over the order catalog. See docs/espacos/pdv.md. Nothing here writes.

-- Lower case without accents, for searches typed in a hurry ("coracao" finds "Coração").
create function public.pos_fold(p_text text) returns text
language sql immutable parallel safe set search_path = public as $$
  select translate(lower(coalesce(p_text, '')),
                   'áàâãäéèêëíìîïóòôõöúùûüçñ',
                   'aaaaaeeeeiiiiooooouuuucn')
$$;

-- What the session can offer. Direct sale: at a fair only what is on the stand, otherwise the free stock, with
-- what was already sold in this session (best sellers first) and, at a fair, the packing item a reinforcement
-- needs. Orders (`p_orders`): every active variation, made to order included. Callers check the permissions.
create function public.pos_catalog(p_session uuid, p_orders boolean)
returns table (
  id uuid, sku text, product_id uuid, product_name text, label text, price_cents int, available numeric,
  category_id uuid, category_name text, category_order int, collection_id uuid, collection_name text,
  sold numeric, pack_id uuid, supply text, offer text, haystack text
)
language sql stable security definer set search_path = public as $$
  with s as (select * from public.pos_sessions where pos_sessions.id = p_session),
  sold_qty as (
    select i.variant_id, sum(i.quantity)::numeric as qty
      from public.sale_items i
      join public.sales x on x.id = i.sale_id
     where x.pos_session_id = p_session and x.status = 'confirmed'
     group by i.variant_id
  )
  select v.id, v.sku, p.id, p.name, public.variant_label(v.id), v.price_cents,
         case when s.fair_id is null then b.available else fs.at_fair end,
         p.category_id, c.name, c.sort_order, p.collection_id, col.name,
         coalesce(sq.qty, 0), fs.id, v.supply, p.offer,
         public.pos_fold(concat_ws(' ', v.sku, p.name, public.variant_label(v.id), col.name, c.name))
    from s
    cross join public.product_variants v
    join public.products p on p.id = v.product_id
    join public.product_categories c on c.id = p.category_id
    left join public.collections col on col.id = p.collection_id
    left join public.stock_items si on si.variant_id = v.id and si.status = 'active'
    left join public.stock_balances b on b.item_id = si.id
    left join public.fair_packing_status fs on fs.variant_id = v.id and fs.fair_id = s.fair_id and fs.is_carried
    left join sold_qty sq on sq.variant_id = v.id
   where not p_orders
     and v.status = 'active' and p.status <> 'archived' and v.supply = 'stock'
     and (case when s.fair_id is null then b.item_id is not null else fs.id is not null end)
  union all
  select o.id, o.sku, o.product_id, o.product_name, o.label, o.price_cents, o.available,
         o.category_id, o.category_name, c.sort_order, o.collection_id, o.collection_name,
         coalesce(sq.qty, 0), null::uuid, o.supply, o.offer,
         public.pos_fold(concat_ws(' ', o.sku, o.product_name, o.label, o.collection_name, o.category_name))
    from public.order_catalog() o
    join public.product_categories c on c.id = o.category_id
    left join sold_qty sq on sq.variant_id = o.id
   where p_orders
$$;
revoke all on function public.pos_catalog(uuid, boolean) from public, anon, authenticated;

-- Same checks as the rest of the selling screen: the session exists and is the caller's (or a manager's).
create function public.pos_catalog_guard(p_session uuid, p_orders boolean) returns void
language plpgsql stable security definer set search_path = public as $$
declare
  s public.pos_sessions;
begin
  if not public.has_action('pos.use') then
    raise exception 'forbidden';
  end if;
  if p_orders and not (public.has_action('orders.create') or public.has_action('orders.update')) then
    raise exception 'forbidden';
  end if;
  if not p_orders and not public.has_action('sales.create') then
    raise exception 'forbidden';
  end if;
  select * into s from public.pos_sessions where pos_sessions.id = p_session;
  if not found then
    raise exception 'session_not_found';
  end if;
  if s.opened_by is distinct from auth.uid() and not public.has_action('pos.manage_sessions') then
    raise exception 'session_not_yours';
  end if;
end $$;
revoke all on function public.pos_catalog_guard(uuid, boolean) from public, anon, authenticated;

-- One page of the grid. Every word of `p_search` must appear somewhere; an exact SKU (a scanner) comes first,
-- then what can still be sold (sold out at the end), the best sellers of this session, then by name. `total` is
-- the size of the whole result.
create function public.pos_catalog_page(
  p_session uuid, p_orders boolean, p_search text, p_category uuid, p_collection uuid, p_offset int, p_limit int
)
returns table (
  id uuid, sku text, product_id uuid, product_name text, label text, price_cents int, available numeric,
  category_id uuid, collection_id uuid, sold numeric, pack_id uuid, supply text, offer text, total bigint
)
language plpgsql stable security definer set search_path = public as $$
declare
  term text := public.pos_fold(btrim(coalesce(p_search, '')));
  words text[] := array_remove(regexp_split_to_array(term, '\s+'), '');
begin
  perform public.pos_catalog_guard(p_session, coalesce(p_orders, false));
  return query
  select c.id, c.sku, c.product_id, c.product_name, c.label, c.price_cents, c.available,
         c.category_id, c.collection_id, c.sold, c.pack_id, c.supply, c.offer, count(*) over ()
    from public.pos_catalog(p_session, coalesce(p_orders, false)) c
   where (p_category is null or c.category_id = p_category)
     and (p_collection is null or c.collection_id = p_collection)
     and not exists (select 1 from unnest(words) w where position(w in c.haystack) = 0)
   order by (term <> '' and public.pos_fold(c.sku) = term) desc, coalesce(c.available, 1) > 0 desc,
            c.sold desc, c.product_name, c.sku, c.id
  offset greatest(coalesce(p_offset, 0), 0)
   limit least(greatest(coalesce(p_limit, 24), 1), 60);
end $$;

-- The menu: each category with something to offer and, inside it, its collections ("Sem coleção" is the null
-- collection), with how many variations each has and one product to illustrate it (the best seller of the session,
-- else the first by name). Categories follow their order in the catalog settings.
create function public.pos_catalog_menu(p_session uuid, p_orders boolean)
returns table (
  category_id uuid, category_name text, collection_id uuid, collection_name text, items bigint, sample_product uuid
)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.pos_catalog_guard(p_session, coalesce(p_orders, false));
  return query
  select c.category_id, c.category_name, c.collection_id, c.collection_name, count(*),
         (array_agg(c.product_id order by c.sold desc, c.product_name, c.sku))[1]
    from public.pos_catalog(p_session, coalesce(p_orders, false)) c
   group by c.category_id, c.category_name, c.category_order, c.collection_id, c.collection_name
   order by c.category_order, c.category_name, c.collection_name nulls last;
end $$;

revoke all on function public.pos_catalog_page(uuid, boolean, text, uuid, uuid, int, int) from public, anon;
revoke all on function public.pos_catalog_menu(uuid, boolean) from public, anon;
grant execute on function public.pos_catalog_page(uuid, boolean, text, uuid, uuid, int, int) to authenticated;
grant execute on function public.pos_catalog_menu(uuid, boolean) to authenticated;

-- Replaced by the two above.
drop function if exists public.pos_search_variants(uuid, text, uuid, uuid);
drop function if exists public.pos_catalog_filters();
