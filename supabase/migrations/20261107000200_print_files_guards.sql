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

create function public.order_has_print_files(p_order uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
begin
  if not (public.has_action('orders.cancel') or public.has_action('orders.update')) then
    raise exception 'forbidden';
  end if;
  return exists (
    select 1 from public.print_files pf
      join public.order_attachments t on t.id = pf.order_attachment_id
     where t.order_id = p_order
  );
end $$;

create or replace function public.purge_order_files(p_order uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (public.has_action('orders.cancel') or public.has_action('orders.update')) then
    raise exception 'forbidden';
  end if;
  if not exists (select 1 from public.orders where id = p_order and status = 'cancelled') then
    raise exception 'order_not_cancelled';
  end if;
  if exists (
    select 1 from public.print_files pf
      join public.order_attachments t on t.id = pf.order_attachment_id
     where t.order_id = p_order
  ) then
    raise exception 'order_files_in_use';
  end if;
  delete from public.order_attachment_uploads where order_id = p_order;
  delete from public.order_attachments where order_id = p_order;
end $$;

revoke all on function public.order_has_print_files(uuid) from public, anon;
grant execute on function public.order_has_print_files(uuid) to authenticated;
