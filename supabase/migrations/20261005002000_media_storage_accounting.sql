-- Storage accounting that matches the bucket ----------------------------------------------------------------------
-- `media_storage_used` used to add the space reserved by uploads still waiting for confirmation (up to 24 hours,
-- including ones that never reached the bucket) and the files of assets being deleted. Both made the figure higher
-- than what the bucket holds. It now counts only files that are in the library; the reserve is a separate figure,
-- used (together with it) when deciding whether a new upload fits.

create or replace function public.media_storage_used() returns bigint
language sql stable security definer set search_path = public as $$
  select coalesce(sum(v.size_bytes + v.extra_bytes), 0)
    from public.media_versions v
    join public.media_assets a on a.id = v.asset_id
   where a.status <> 'deleting'
$$;

create function public.media_storage_reserved() returns bigint
language sql stable security definer set search_path = public as $$
  select coalesce(sum(size_bytes), 0)
    from public.media_upload_sessions
   where status = 'pending' and expires_at > now()
$$;

revoke all on function public.media_storage_reserved() from public, anon;
grant execute on function public.media_storage_reserved() to authenticated;
