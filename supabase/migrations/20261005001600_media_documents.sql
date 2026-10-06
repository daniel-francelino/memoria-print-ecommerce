-- Documents (PDF) in the media library ------------------------------------------------------
-- Print-ready PDFs live next to the images. They have no pixel size and no smaller copies, and
-- they can never be used where an image is expected (product gallery, cover, variation).

alter table public.media_versions drop constraint if exists media_versions_mime_check;
alter table public.media_versions
  add constraint media_versions_mime_check
  check (mime in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf'));

alter table public.media_upload_sessions drop constraint if exists media_upload_sessions_mime_check;
alter table public.media_upload_sessions
  add constraint media_upload_sessions_mime_check
  check (mime in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf'));

-- Images keep their dimensions; only documents may go without.
alter table public.media_versions alter column width drop not null;
alter table public.media_versions alter column height drop not null;
alter table public.media_versions
  add constraint media_versions_dimensions_check
  check (mime = 'application/pdf' or (width is not null and height is not null));

-- Same function as before, with two differences for documents: no thumbnail / display keys
-- (there are no copies) and a "Documento" default title.
create or replace function public.finalize_media_upload(
  p_session uuid,
  p_title text,
  p_checksum text,
  p_size bigint,
  p_width int,
  p_height int
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  s public.media_upload_sessions;
  existing record;
  aid uuid;
  vid uuid;
  title text;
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
    return jsonb_build_object('assetId', s.asset_id, 'versionId', vid, 'reused', false);
  end if;
  if s.status <> 'pending' or s.expires_at < now() then
    raise exception 'session_invalid';
  end if;

  is_document := s.mime = 'application/pdf';

  select a.id as asset_id, v.id as version_id into existing
    from public.media_versions v
    join public.media_assets a on a.id = v.asset_id
   where v.checksum = p_checksum
   limit 1;

  if found then
    update public.media_upload_sessions set status = 'confirmed', asset_id = existing.asset_id where id = s.id;
    return jsonb_build_object('assetId', existing.asset_id, 'versionId', existing.version_id, 'reused', true);
  end if;

  title := left(btrim(coalesce(nullif(btrim(p_title), ''),
                  regexp_replace(coalesce(s.original_name, case when is_document then 'Documento' else 'Imagem' end), '\.[A-Za-z0-9]{2,5}$', ''))), 120);
  if title = '' then
    title := case when is_document then 'Documento' else 'Imagem' end;
  end if;

  insert into public.media_assets (title, created_by, updated_by)
  values (title, auth.uid(), auth.uid())
  returning id into aid;

  insert into public.media_versions
    (asset_id, storage_key, thumb_key, display_key, checksum, mime, size_bytes, width, height,
     original_name, created_by)
  values
    (aid, s.storage_key,
     case when is_document then null else s.thumb_key end,
     case when is_document then null else s.display_key end,
     p_checksum, s.mime, p_size,
     case when is_document then null else p_width end,
     case when is_document then null else p_height end,
     s.original_name, auth.uid())
  returning id into vid;

  update public.media_upload_sessions set status = 'confirmed', asset_id = aid where id = s.id;
  return jsonb_build_object('assetId', aid, 'versionId', vid, 'reused', false);
exception when unique_violation then
  -- A concurrent upload of the same file won the race: reuse it.
  select a.id as asset_id, v.id as version_id into existing
    from public.media_versions v join public.media_assets a on a.id = v.asset_id
   where v.checksum = p_checksum limit 1;
  update public.media_upload_sessions set status = 'confirmed', asset_id = existing.asset_id where id = p_session;
  return jsonb_build_object('assetId', existing.asset_id, 'versionId', existing.version_id, 'reused', true);
end $$;

-- A document can never be an image of a product, a collection cover or a variation.
create or replace function public.require_image_version() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not exists (
    select 1 from public.media_versions where id = new.version_id and mime like 'image/%'
  ) then
    raise exception 'not_an_image';
  end if;
  return new;
end $$;

create trigger product_images_require_image
  before insert or update of version_id on public.product_images
  for each row execute function public.require_image_version();
create trigger collection_covers_require_image
  before insert or update of version_id on public.collection_covers
  for each row execute function public.require_image_version();
create trigger variant_images_require_image
  before insert or update of version_id on public.variant_images
  for each row execute function public.require_image_version();

-- Storage bucket: accept PDFs and allow them to be bigger (images stay limited to 20 MB by the app).
do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    update storage.buckets
       set file_size_limit = 52428800,
           allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
     where id = 'media';
  end if;
end $$;
