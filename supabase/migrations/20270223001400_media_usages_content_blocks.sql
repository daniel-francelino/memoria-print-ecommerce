-- Media usages gain a content_block branch; the delete guard of media assets counts blocks too (the body images
-- are inside jsonb, so no foreign key protects them).

create or replace view public.media_usages with (security_invoker = true) as
  select v.asset_id, pi.version_id, 'product'::text as kind, p.id as ref_id, p.name as label
    from public.product_images pi
    join public.media_versions v on v.id = pi.version_id
    join public.products p on p.id = pi.product_id
  union all
  select v.asset_id, cc.version_id, 'collection'::text, c.id, c.name
    from public.collection_covers cc
    join public.media_versions v on v.id = cc.version_id
    join public.collections c on c.id = cc.collection_id
  union all
  select v.asset_id, vi.version_id, 'variant'::text, pv.id, pv.sku
    from public.variant_images vi
    join public.media_versions v on v.id = vi.version_id
    join public.product_variants pv on pv.id = vi.variant_id
  union all
  select v.asset_id, x.version_id, 'content_block'::text, b.id, b.name
    from public.site_content_blocks b
    cross join lateral public.site_block_version_ids(b.image_version_id, b.body) x(version_id)
    join public.media_versions v on v.id = x.version_id;

create or replace function public.begin_delete_media_asset(p_asset uuid) returns text[]
language plpgsql security definer set search_path = public as $$
declare
  a public.media_assets;
  keys text[];
begin
  if not public.has_action('media.delete') then
    raise exception 'forbidden';
  end if;

  select * into a from public.media_assets where id = p_asset for update;
  if not found then
    raise exception 'media_not_found';
  end if;

  if exists (
    select 1 from public.media_versions v
     where v.asset_id = p_asset and (
       exists (select 1 from public.product_images x where x.version_id = v.id)
       or exists (select 1 from public.collection_covers x where x.version_id = v.id)
       or exists (select 1 from public.variant_images x where x.version_id = v.id)
       or exists (select 1 from public.print_files x where x.media_version_id = v.id)
       or exists (select 1 from public.site_content_blocks b where v.id in (select public.site_block_version_ids(b.image_version_id, b.body)))
     )
  ) then
    raise exception 'media_in_use';
  end if;

  update public.media_assets set status = 'deleting' where id = p_asset;

  select coalesce(array_agg(k), '{}') into keys
    from public.media_versions v, lateral unnest(array[v.storage_key, v.thumb_key, v.display_key]) as k
   where v.asset_id = p_asset and k is not null;
  return keys;
end $$;
