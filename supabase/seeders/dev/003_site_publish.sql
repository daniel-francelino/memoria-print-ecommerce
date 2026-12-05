select set_config(
  'request.jwt.claims',
  json_build_object('sub', (select id from auth.users where email = 'hello@memoriaprint.pt'), 'role', 'authenticated')::text,
  true
);

select public.site_set_listing_published('collection', c.id, true)
  from public.collections c
 where c.status = 'active'
   and not exists (select 1 from public.site_collection_listings l where l.collection_id = c.id);

select public.site_set_listing_published('product', p.id, true)
  from public.products p
 where p.status = 'active'
   and not exists (select 1 from public.site_product_listings l where l.product_id = p.id);

insert into public.site_media_publications (version_id, small_key, small_url, large_key, large_url, width, height)
select v, 'dev/' || v || '-small',
       'https://placehold.co/600x800/' || c || '/F5EFE7?text=Memoria+Print+' || substr(v::text, 1, 4),
       'dev/' || v || '-large',
       'https://placehold.co/1200x1600/' || c || '/F5EFE7?text=Memoria+Print+' || substr(v::text, 1, 4), 1200, 1600
  from unnest(public.site_snapshot_media(public.site_draft_snapshot())) as v,
       lateral (select (array['D9412E', '3E6FB6', '587A3C', 'E8A323', 'B56D2A'])[1 + get_byte(decode(substr(md5(v::text), 1, 2), 'hex'), 0) % 5] as c) as color
on conflict (version_id) do nothing;

do $$
begin
  if not exists (select 1 from public.site_releases where cancelled_at is null) then
    perform public.site_publish(md5(public.site_draft_snapshot()::text), 'Dev seed');
  end if;
end $$;
