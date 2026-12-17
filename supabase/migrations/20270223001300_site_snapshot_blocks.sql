-- Working copy -> release snapshot, format 7: adds categoryId to products plus the content blocks linked to categories
-- (showcase.blocks, showcase.categoryBlocks). Every media version a block uses is listed under `images` as {versionId} so
-- the release media map (site_snapshot_media) resolves it; comparison column images live in the body as image_version_id.
create or replace function public.site_draft_snapshot() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'format', 7,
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
                 'categoryId', p.category_id,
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
         where p.published and p.status = 'active'), '[]'::jsonb),
      'blocks', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'id', b.id, 'kind', b.kind, 'title', b.title, 'body', b.body, 'imageAlt', b.image_alt,
                 'image', case when b.image_version_id is null then null else jsonb_build_object(
                   'versionId', b.image_version_id,
                   'width', (select mv.width from public.media_versions mv where mv.id = b.image_version_id),
                   'height', (select mv.height from public.media_versions mv where mv.id = b.image_version_id)) end,
                 'images', coalesce((select jsonb_agg(jsonb_build_object('versionId', x) order by x)
                                       from public.site_block_version_ids(b.image_version_id, b.body) x), '[]'::jsonb))
                 order by b.kind, b.id)
          from public.site_content_blocks b
         where exists (select 1 from public.site_category_content_blocks l where l.block_id = b.id)), '[]'::jsonb),
      'categoryBlocks', coalesce((
        select jsonb_object_agg(l.category_id, l.links)
          from (select k.category_id,
                       jsonb_build_object(
                         'details', max(k.block_id::text) filter (where k.kind = 'details'),
                         'learnMore', max(k.block_id::text) filter (where k.kind = 'learn_more'),
                         'comparison', max(k.block_id::text) filter (where k.kind = 'comparison'),
                         'sizeGuide', max(k.block_id::text) filter (where k.kind = 'size_guide')) as links
                  from public.site_category_content_blocks k group by k.category_id) l), '{}'::jsonb)))
$$;
