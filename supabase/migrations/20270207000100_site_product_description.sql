-- Rich, multilingual product description on the showcase listing: the single source for the storefront print page
-- (available and unavailable alike). Not applied by the agent: review, then apply with the usual migration flow.
-- Existing data is untouched: every listing starts with an empty description. The optional ERP backfill lives in
-- supabase/backfills/20270207000200_product_description_from_erp.sql and must be reviewed and run separately.

-- {pt, en, es}, each a rich-text document ({"type": "doc", "content": [...]}); no images (checked in the app).
create function public.site_is_rich_translatable(p jsonb) returns boolean
language sql immutable set search_path = public as $$
  select jsonb_typeof(p) = 'object'
     and (select count(*) from jsonb_object_keys(p)) = 3
     and coalesce((select bool_and(jsonb_typeof(p -> l) = 'object'
                                   and p -> l ->> 'type' = 'doc'
                                   and jsonb_typeof(p -> l -> 'content') = 'array')
                     from unnest(array['pt', 'en', 'es']) l), false)
     and pg_column_size(p) <= 100000
$$;

alter table public.site_product_listings
  add column description jsonb not null
    default '{"pt": {"type": "doc", "content": [{"type": "paragraph"}]}, "en": {"type": "doc", "content": [{"type": "paragraph"}]}, "es": {"type": "doc", "content": [{"type": "paragraph"}]}}'
    check (public.site_is_rich_translatable(description));

-- Working copy -> release snapshot: adds `description` to every showcase product.
create or replace function public.site_draft_snapshot() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'format', 6,
    'settings', coalesce((select jsonb_object_agg(key, value) from public.site_settings), '{}'::jsonb),
    'menus', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', m.id, 'name', m.name,
               'items', coalesce((
                 select jsonb_agg(jsonb_build_object(
                          'id', i.id, 'parentId', i.parent_id, 'label', i.label, 'link', i.link)
                        order by i.sort_order, i.id)
                   from public.site_menu_items i where i.menu_id = m.id and i.visible), '[]'::jsonb))
             order by m.id)
        from public.site_menus m), '[]'::jsonb),
    'layouts', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', l.id, 'region', l.region, 'component', l.component, 'schemaVersion', l.schema_version,
               'name', l.name, 'content', l.content, 'isDefault', l.is_default)
             order by l.id)
        from public.site_layouts l), '[]'::jsonb),
    'pages', coalesce((
      select jsonb_agg(public.site_page_snapshot(p.id) order by public.site_page_path(p.id, 'pt'), p.id)
        from public.site_pages p where p.marked), '[]'::jsonb),
    'fairs', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', f.fair_id, 'name', concat_ws(' · ', f.name, f.edition), 'startsOn', f.starts_on,
               'endsOn', coalesce(f.ends_on, f.starts_on), 'place', coalesce(f.place, f.venue, ''), 'note', f.note)
               order by f.starts_on, f.name)
        from public.site_fairs_resolved() f where f.published and f.eligible), '[]'::jsonb),
    'redirects', coalesce((select jsonb_agg(jsonb_build_object('from', r.from_path, 'to', r.to_target,
                                                               'status', r.status_code) order by r.from_path)
                             from public.site_redirects r), '[]'::jsonb),
    'showcase', jsonb_build_object(
      'collections', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'id', c.collection_id, 'slug', c.slug, 'name', c.name, 'launchDate', c.launch_date,
                 'featured', c.featured, 'sortOrder', c.sort_order, 'accent', c.accent,
                 'description', c.description,
                 'cover', case when c.cover_version_id is null then null else jsonb_build_object(
                   'versionId', c.cover_version_id, 'width', c.cover_width, 'height', c.cover_height) end)
                 order by c.sort_order, c.name, c.collection_id)
          from public.site_collections_resolved() c
         where c.published and c.status = 'active'), '[]'::jsonb),
      'products', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'id', p.product_id, 'artCode', p.art_code, 'offer', p.offer,
                 'collectionId', case when p.collection_on_site then p.collection_id end,
                 'featured', p.featured, 'sortOrder', p.sort_order,
                 'title', p.title, 'text', p.text, 'alt', p.alt,
                 'description', (select l.description from public.site_product_listings l where l.product_id = p.product_id),
                 'image', case when p.image_version_id is null then null else jsonb_build_object(
                   'versionId', p.image_version_id, 'width', p.image_width, 'height', p.image_height) end,
                 'price', case when p.show_price and p.price_cents is not null
                               then jsonb_build_object('fromCents', p.price_cents) end)
                 order by case when p.collection_on_site then p.collection_sort end nulls last,
                          p.sort_order, p.name, p.product_id)
          from public.site_products_resolved() p
         where p.published and p.status = 'active'), '[]'::jsonb)))
$$;


-- Product detail for the admin: adds descriptionRaw.
create or replace function public.site_showcase_product(p_product uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  prices boolean := public.has_action('variants.view');
  result jsonb;
  latest public.site_releases;
begin
  if not public.has_action('site.view') then
    raise exception 'forbidden';
  end if;
  latest := public.site_latest_release();
  select jsonb_build_object(
           'id', p.product_id, 'name', p.name, 'artCode', p.art_code, 'status', p.status, 'offer', p.offer,
           'categoryName', p.category_name, 'collectionId', p.collection_id, 'collectionName', p.collection_name,
           'collectionOnSite', p.collection_on_site, 'listed', p.listed, 'published', p.published,
           'featured', p.featured, 'showPrice', p.show_price, 'version', p.version,
           'descriptionRaw', (select l.description from public.site_product_listings l where l.product_id = p.product_id),
           'titleRaw', p.title_raw, 'textRaw', p.text_raw, 'altRaw', p.alt_raw, 'erpAlt', p.erp_alt,
           'imageCustom', p.image_custom, 'imageVersionId', p.image_version_id, 'missing', p.missing,
           'priceCents', case when prices then p.price_cents end,
           'publishedPriceCents', case when prices then (
              select (x -> 'price' ->> 'fromCents')::int
                from jsonb_array_elements(coalesce(latest.snapshot -> 'showcase' -> 'products', '[]'::jsonb)) x
               where (x ->> 'id')::uuid = p.product_id) end)
    into result
    from public.site_products_resolved() p
   where p.product_id = p_product;
  if result is null then
    raise exception 'product_not_found';
  end if;
  return result;
end $$;

-- Saving the listing now also saves the description (same optimistic version). The old 9-argument form goes away.
drop function public.site_save_product_listing(uuid, boolean, boolean, jsonb, jsonb, jsonb, uuid, boolean, int);

create function public.site_save_product_listing(
  p_product uuid, p_published boolean, p_featured boolean, p_title jsonb, p_text jsonb, p_alt jsonb, p_description jsonb,
  p_image uuid, p_show_price boolean, p_version int
) returns int
language plpgsql security definer set search_path = public as $$
declare
  p public.products;
  current_row public.site_product_listings;
  next_version int;
begin
  if not public.has_action('site.catalog') then
    raise exception 'forbidden';
  end if;
  select * into p from public.products where id = p_product;
  if not found then
    raise exception 'product_not_found';
  end if;
  select * into current_row from public.site_product_listings where product_id = p_product for update;
  if p_published and p.status <> 'active' and not coalesce(current_row.published, false) then
    raise exception 'listing_not_eligible';
  end if;
  if p_image is not null
     and not exists (select 1 from public.product_images pi where pi.product_id = p_product and pi.version_id = p_image) then
    raise exception 'listing_image_invalid';
  end if;
  if p_show_price is distinct from coalesce(current_row.show_price, false) and not public.has_action('variants.view') then
    raise exception 'showcase_price_denied';
  end if;

  if current_row.product_id is null then
    if p_version <> 0 then
      raise exception 'version_conflict';
    end if;
    insert into public.site_product_listings
      (product_id, published, featured, sort_order, title, text, alt, description, image_version_id, show_price)
    values (p_product, p_published, p_featured,
            (select coalesce(max(l.sort_order), 0) + 1 from public.site_product_listings l
               join public.products x on x.id = l.product_id
              where x.collection_id is not distinct from p.collection_id),
            p_title, p_text, p_alt, p_description, p_image, p_show_price)
    returning version into next_version;
  else
    if current_row.version <> p_version then
      raise exception 'version_conflict';
    end if;
    update public.site_product_listings
       set published = p_published, featured = p_featured, title = p_title, text = p_text, alt = p_alt, description = p_description,
           image_version_id = p_image, show_price = p_show_price, version = version + 1,
           updated_at = now(), updated_by = auth.uid()
     where product_id = p_product
    returning version into next_version;
  end if;
  return next_version;
end $$;

revoke all on function public.site_save_product_listing(uuid, boolean, boolean, jsonb, jsonb, jsonb, jsonb, uuid, boolean, int) from public, anon;
grant execute on function public.site_save_product_listing(uuid, boolean, boolean, jsonb, jsonb, jsonb, jsonb, uuid, boolean, int) to authenticated;
