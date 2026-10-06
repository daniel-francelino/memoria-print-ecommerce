-- Media library: ordering by size, real storage accounting, and uploads that never silently disappear ---------------

-- 1. Size of each file on the asset, so the library can be ordered by it (the latest version's size) ------------------
alter table public.media_assets add column size_bytes bigint not null default 0 check (size_bytes >= 0);

update public.media_assets a
   set size_bytes = coalesce((
     select v.size_bytes from public.media_versions v
      where v.asset_id = a.id order by v.version_number desc limit 1), 0);

create index media_assets_size_idx on public.media_assets (size_bytes desc, id);

create function public.media_versions_sync_asset_size() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.media_assets set size_bytes = new.size_bytes
   where id = new.asset_id
     and new.version_number >= coalesce((select max(version_number) from public.media_versions
                                          where asset_id = new.asset_id and id <> new.id), 0);
  return null;
end $$;

create trigger media_versions_sync_asset_size_trg
  after insert on public.media_versions
  for each row execute function public.media_versions_sync_asset_size();

-- Only the system sets the size: whoever edits an asset keeps the stored value.
create or replace function public.media_assets_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();

  if current_user in ('authenticated', 'anon') then
    if new.status = 'deleting' and old.status <> 'deleting' then
      raise exception 'forbidden';
    end if;
    if new.status is distinct from old.status and not public.has_action('media.delete') then
      raise exception 'forbidden';
    end if;
    if (new.title, new.tags) is distinct from (old.title, old.tags)
       and not public.has_action('media.update') then
      raise exception 'forbidden';
    end if;
    new.kind := old.kind;
    new.scope := old.scope;
    new.size_bytes := old.size_bytes;
    new.created_at := old.created_at;
    new.created_by := old.created_by;
  end if;
  return new;
end $$;

-- 2. Space taken by the smaller copies (thumbnail + display) of each version --------------------------------------
-- Files uploaded before this migration keep 0 (their copies were never measured).
alter table public.media_versions add column extra_bytes bigint not null default 0 check (extra_bytes >= 0);

-- The bucket usage the limit is checked against: originals, their copies and uploads still waiting for confirmation.
create or replace function public.media_storage_used() returns bigint
language sql stable security definer set search_path = public as $$
  select coalesce((select sum(size_bytes + extra_bytes) from public.media_versions), 0)
       + coalesce((select sum(size_bytes) from public.media_upload_sessions
                    where status = 'pending' and expires_at > now()), 0)
$$;

-- 3. The same file can be uploaded again -------------------------------------------------------------------------------
-- It used to be refused through a unique checksum (the upload "succeeded" without adding anything). Now every upload
-- is a new file; a name that is already taken gets a Windows-style number: "photo", "photo (1)", "photo (2)".
drop index if exists public.media_versions_checksum_uniq;
create index media_versions_checksum_idx on public.media_versions (checksum);

drop function public.finalize_media_upload(uuid, text, text, bigint, int, int);

create function public.finalize_media_upload(
  p_session uuid,
  p_title text,
  p_checksum text,
  p_size bigint,
  p_width int,
  p_height int,
  p_extra_bytes bigint default 0
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  s public.media_upload_sessions;
  aid uuid;
  vid uuid;
  base text;
  candidate text;
  suffix text;
  n int := 0;
  is_document boolean;
begin
  if not public.has_action('media.upload') then
    raise exception 'forbidden';
  end if;

  select * into s from public.media_upload_sessions where id = p_session for update;
  if not found or s.created_by is distinct from auth.uid() then
    raise exception 'forbidden';
  end if;

  if s.status = 'confirmed' then
    select v.id into vid from public.media_versions v where v.asset_id = s.asset_id order by version_number desc limit 1;
    return jsonb_build_object('assetId', s.asset_id, 'versionId', vid, 'reused', false,
                              'title', (select title from public.media_assets where id = s.asset_id));
  end if;
  if s.status <> 'pending' or s.expires_at < now() then
    raise exception 'session_invalid';
  end if;

  is_document := s.mime = 'application/pdf';

  base := left(btrim(coalesce(nullif(btrim(p_title), ''),
            regexp_replace(coalesce(s.original_name, case when is_document then 'Documento' else 'Imagem' end),
                           '\.[A-Za-z0-9]{2,5}$', ''))), 120);
  if base = '' then
    base := case when is_document then 'Documento' else 'Imagem' end;
  end if;

  -- One upload at a time picks its name, so two files with the same name never get the same number.
  perform pg_advisory_xact_lock(hashtextextended('media_asset_title', 0));
  candidate := base;
  while exists (select 1 from public.media_assets
                 where lower(title) = lower(candidate) and status <> 'deleting') loop
    n := n + 1;
    suffix := ' (' || n || ')';
    candidate := left(base, 120 - length(suffix)) || suffix;
  end loop;

  insert into public.media_assets (title, created_by, updated_by)
  values (candidate, auth.uid(), auth.uid())
  returning id into aid;

  insert into public.media_versions
    (asset_id, storage_key, thumb_key, display_key, checksum, mime, size_bytes, extra_bytes, width, height,
     original_name, created_by)
  values
    (aid, s.storage_key,
     case when is_document then null else s.thumb_key end,
     case when is_document then null else s.display_key end,
     p_checksum, s.mime, p_size, greatest(coalesce(p_extra_bytes, 0), 0),
     case when is_document then null else p_width end,
     case when is_document then null else p_height end,
     s.original_name, auth.uid())
  returning id into vid;

  update public.media_upload_sessions set status = 'confirmed', asset_id = aid where id = s.id;
  return jsonb_build_object('assetId', aid, 'versionId', vid, 'reused', false, 'title', candidate);
end $$;

revoke all on function public.finalize_media_upload(uuid, text, text, bigint, int, int, bigint) from public, anon;
grant execute on function public.finalize_media_upload(uuid, text, text, bigint, int, int, bigint) to authenticated;
grant execute on function public.media_storage_used() to authenticated;
