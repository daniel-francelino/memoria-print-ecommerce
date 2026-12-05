-- Site (CMS), phase 4: public media. See docs/espacos/cms-site.md, section 9.
--
-- Uploading to the library never makes a file public. When the site is published (or a release restored),
-- the server copies the web copies of every image the content uses (the 400 px and 1600 px WebP made in the
-- browser at upload, without location metadata) to a separate public space, named by the hash of their
-- content, and records them here. The original never leaves the private bucket. The release keeps a map of
-- the public addresses of its images.
--
-- Images enter the content as {"versionId": "..."} (showcase images and covers, block images, the default
-- sharing image), so the images a snapshot uses are every `versionId` in it.
--
-- Error codes raised by the functions (mapped to Portuguese in the app):
--   forbidden, media_not_published, media_in_use_on_site, media_not_found.

insert into public.actions (key, module, description, admin_only, requires) values
  ('media.publish', 'media', 'Publicar no site cópias para a web das imagens da biblioteca e retirá-las', false,
   '{media.view}')
on conflict (key) do nothing;

-- Tables --------------------------------------------------------------------------------------------------

create table public.site_media_publications (
  -- Restrict: a library version cannot be deleted while its copies are public (retire them first).
  version_id   uuid primary key references public.media_versions (id) on delete restrict,
  status       text not null default 'active' check (status in ('active', 'revoked')),
  small_key    text not null,
  small_url    text not null check (small_url ~ '^https://'),
  large_key    text not null,
  large_url    text not null check (large_url ~ '^https://'),
  -- Size of the large copy, so the site reserves the right space.
  width        int not null check (width > 0),
  height       int not null check (height > 0),
  published_at timestamptz not null default now(),
  published_by uuid default auth.uid(),
  revoked_at   timestamptz,
  revoked_by   uuid
);

alter table public.site_media_publications enable row level security;
create policy "read site media" on public.site_media_publications for select
  using (public.has_action('site.view'));

-- Block images ------------------------------------------------------------------------------------------
-- The galleries become slots: each keeps its alternative text and may get a library image (null = the image
-- that is in the code today, at that position).

update public.site_blocks
   set content = (content - 'photosAlt') || jsonb_build_object('photos', (
         select coalesce(jsonb_agg(jsonb_build_object('image', null, 'alt', a) order by o), '[]'::jsonb)
           from jsonb_array_elements(content -> 'photosAlt') with ordinality t(a, o))),
       version = version + 1
 where type = 'markets' and content ? 'photosAlt';

update public.site_blocks
   set content = (content - 'imagesAlt') || jsonb_build_object('images', (
         select coalesce(jsonb_agg(jsonb_build_object('image', null, 'alt', a) order by o), '[]'::jsonb)
           from jsonb_array_elements(content -> 'imagesAlt') with ordinality t(a, o))),
       version = version + 1
 where type = 'custom' and content ? 'imagesAlt';

update public.site_blocks
   set content = content || '{"imageThen": null, "imageNow": null}'::jsonb, version = version + 1
 where type = 'story' and not content ? 'imageThen';

-- Helpers -------------------------------------------------------------------------------------------------

-- Library versions a snapshot uses (every `versionId` in it, at any depth).
create function public.site_snapshot_media(p jsonb) returns uuid[]
language sql immutable set search_path = public as $$
  select coalesce(array_agg(distinct (v #>> '{}')::uuid), '{}')
    from jsonb_path_query(coalesce(p, '{}'::jsonb), 'lax $.**.versionId') v
   where jsonb_typeof(v) = 'string' and (v #>> '{}') ~ '^[0-9a-f-]{36}$'
$$;

-- Public addresses of the given versions, as kept in a release: {versionId: {small, large, width, height}}.
create function public.site_media_map(p_versions uuid[]) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_object_agg(m.version_id, jsonb_build_object(
           'small', m.small_url, 'large', m.large_url, 'width', m.width, 'height', m.height)), '{}'::jsonb)
    from public.site_media_publications m
   where m.version_id = any (p_versions) and m.status = 'active'
$$;

-- Queries -------------------------------------------------------------------------------------------------

-- The images a snapshot needs (the working copy, or a release) and where they stand: the keys of their web
-- copies (to copy them) and whether they are already public.
create function public.site_media_status(p_release uuid) returns table (
  version_id  uuid,
  title       text,
  asset_status text,
  thumb_key   text,
  display_key text,
  width       int,
  height      int,
  published   boolean
)
language plpgsql stable security definer set search_path = public as $$
declare
  refs uuid[];
begin
  if not public.has_action('site.view') then
    raise exception 'forbidden';
  end if;
  if p_release is null then
    refs := public.site_snapshot_media(public.site_draft_snapshot());
  else
    refs := public.site_snapshot_media((select snapshot from public.site_releases where id = p_release));
  end if;
  return query
    select v.id, a.title, a.status, v.thumb_key, v.display_key, v.width, v.height,
           exists (select 1 from public.site_media_publications m
                    where m.version_id = v.id and m.status = 'active')
      from public.media_versions v
      join public.media_assets a on a.id = v.asset_id
     where v.id = any (refs);
end $$;

-- Every image of the site: published ones and those the working copy will publish.
create function public.site_media_library() returns table (
  version_id     uuid,
  title          text,
  status         text,
  small_url      text,
  width          int,
  height         int,
  in_draft       boolean,
  in_latest      boolean,
  published_at   timestamptz,
  published_by_name text
)
language plpgsql stable security definer set search_path = public as $$
declare
  draft_refs uuid[];
  latest_refs uuid[];
begin
  if not public.has_action('site.view') then
    raise exception 'forbidden';
  end if;
  draft_refs := public.site_snapshot_media(public.site_draft_snapshot());
  latest_refs := public.site_snapshot_media((public.site_latest_release()).snapshot);
  return query
    select v.id, a.title,
           coalesce(m.status, 'pending'), m.small_url, coalesce(m.width, v.width), coalesce(m.height, v.height),
           v.id = any (draft_refs), v.id = any (latest_refs), m.published_at, nullif(p.name, '')
      from public.media_versions v
      join public.media_assets a on a.id = v.asset_id
      left join public.site_media_publications m on m.version_id = v.id
      left join public.profiles p on p.id = m.published_by
     where m.version_id is not null or v.id = any (draft_refs)
     order by (m.status = 'active') desc nulls first, m.published_at desc nulls first, a.title;
end $$;

-- Commands ------------------------------------------------------------------------------------------------

-- Records the public copies of a version (after the server put them in the public space).
create function public.site_record_media(
  p_version uuid, p_small_key text, p_small_url text, p_large_key text, p_large_url text,
  p_width int, p_height int
) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.has_action('media.publish') then
    raise exception 'forbidden';
  end if;
  if not exists (select 1 from public.media_versions where id = p_version) then
    raise exception 'media_not_found';
  end if;
  insert into public.site_media_publications
    (version_id, status, small_key, small_url, large_key, large_url, width, height)
  values (p_version, 'active', p_small_key, p_small_url, p_large_key, p_large_url, p_width, p_height)
  on conflict (version_id) do update
     set status = 'active', small_key = excluded.small_key, small_url = excluded.small_url,
         large_key = excluded.large_key, large_url = excluded.large_url, width = excluded.width,
         height = excluded.height, published_at = now(), published_by = auth.uid(),
         revoked_at = null, revoked_by = null;
end $$;

-- Retires the public copies of a version that neither the working copy nor the published release uses.
-- Returns the keys to delete from the public space. Restoring an older release that used it copies it again.
create function public.site_revoke_media(p_version uuid) returns text[]
language plpgsql security definer set search_path = public as $$
declare
  m public.site_media_publications;
begin
  if not public.has_action('media.publish') then
    raise exception 'forbidden';
  end if;
  perform pg_advisory_xact_lock(hashtext('site_publish'));
  select * into m from public.site_media_publications where version_id = p_version for update;
  if not found or m.status <> 'active' then
    raise exception 'media_not_found';
  end if;
  if p_version = any (public.site_snapshot_media(public.site_draft_snapshot()))
     or p_version = any (public.site_snapshot_media((public.site_latest_release()).snapshot)) then
    raise exception 'media_in_use_on_site';
  end if;
  update public.site_media_publications
     set status = 'revoked', revoked_at = now(), revoked_by = auth.uid()
   where version_id = p_version;
  return array[m.small_key, m.large_key];
end $$;

-- Publishing and reverting now need every image to be public, and keep the map of their addresses ---------

create or replace function public.site_publish(p_draft_hash text, p_note text) returns int
language plpgsql security definer set search_path = public as $$
declare
  latest public.site_releases;
  draft  jsonb;
  refs   uuid[];
  created int;
begin
  if not public.has_action('site.publish') then
    raise exception 'forbidden';
  end if;
  perform pg_advisory_xact_lock(hashtext('site_publish'));

  draft := public.site_draft_snapshot();
  if md5(draft::text) is distinct from p_draft_hash then
    raise exception 'draft_changed';
  end if;
  latest := public.site_latest_release();
  if latest.id is not null and public.site_snapshot_changes(latest.snapshot, draft) = '{}' then
    raise exception 'nothing_to_publish';
  end if;

  refs := public.site_snapshot_media(draft);
  if exists (select 1 from unnest(refs) r
              where not exists (select 1 from public.site_media_publications m
                                 where m.version_id = r and m.status = 'active')) then
    raise exception 'media_not_published';
  end if;

  insert into public.site_releases (snapshot, changed, note)
  values (draft || jsonb_build_object('media', public.site_media_map(refs)),
          public.site_snapshot_changes(latest.snapshot, draft), nullif(btrim(p_note), ''))
  returning number into created;
  return created;
end $$;

-- Releases stay immutable; the only exception is setting the image map of a release while it is being
-- created by site_revert (nobody has a grant to update the table directly).
create or replace function public.site_releases_immutable() returns trigger
language plpgsql as $$
begin
  if tg_op = 'UPDATE' and current_setting('site.release_media', true) = 'on'
     and (new.snapshot - 'media') = (old.snapshot - 'media')
     and (new.id, new.number, new.changed, new.note, new.source_release_id, new.published_at, new.published_by)
         is not distinct from
         (old.id, old.number, old.changed, old.note, old.source_release_id, old.published_at, old.published_by) then
    return new;
  end if;
  raise exception 'forbidden';
end $$;

-- The previous site_revert, renamed: it builds the restored release and brings the working copy back.
alter function public.site_revert(uuid, text) rename to site_revert_content;
revoke all on function public.site_revert_content(uuid, text) from public, anon, authenticated;

create function public.site_revert(p_release uuid, p_note text) returns int
language plpgsql security definer set search_path = public as $$
declare
  created int;
  restored public.site_releases;
  refs uuid[];
begin
  if not public.has_action('site.publish') then
    raise exception 'forbidden';
  end if;
  created := public.site_revert_content(p_release, p_note);
  select * into restored from public.site_releases where number = created;

  refs := public.site_snapshot_media(restored.snapshot - 'media');
  if exists (select 1 from unnest(refs) r
              where not exists (select 1 from public.site_media_publications m
                                 where m.version_id = r and m.status = 'active')) then
    raise exception 'media_not_published';
  end if;

  -- The release was created just above, in this transaction; it only gets the addresses of its images.
  perform set_config('site.release_media', 'on', true);
  update public.site_releases
     set snapshot = (snapshot - 'media') || jsonb_build_object('media', public.site_media_map(refs))
   where id = restored.id;
  perform set_config('site.release_media', 'off', true);
  return created;
end $$;

-- Storage: the public space when files live in Supabase Storage ---------------------------------------------
-- (With Cloudflare R2 the public space is a bucket of its own with a custom domain: see docs/espacos/armazenamento-r2.md.)

do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('site-media', 'site-media', true, 5242880, array['image/webp', 'image/png', 'image/jpeg'])
    on conflict (id) do update
      set public = true, file_size_limit = excluded.file_size_limit,
          allowed_mime_types = excluded.allowed_mime_types;

    execute $p$create policy "site media publish" on storage.objects for insert to authenticated
      with check (bucket_id = 'site-media' and public.has_action('media.publish'))$p$;
    execute $p$create policy "site media replace" on storage.objects for update to authenticated
      using (bucket_id = 'site-media' and public.has_action('media.publish'))$p$;
    execute $p$create policy "site media retire" on storage.objects for delete to authenticated
      using (bucket_id = 'site-media' and public.has_action('media.publish'))$p$;
    execute $p$create policy "site media list" on storage.objects for select to authenticated
      using (bucket_id = 'site-media' and public.has_action('media.publish'))$p$;
  end if;
end $$;

-- Grants --------------------------------------------------------------------------------------------------

revoke all on function public.site_media_map(uuid[]) from public, anon, authenticated;
revoke all on function public.site_media_status(uuid) from public, anon;
revoke all on function public.site_media_library() from public, anon;
revoke all on function public.site_record_media(uuid, text, text, text, text, int, int) from public, anon;
revoke all on function public.site_revoke_media(uuid) from public, anon;
revoke all on function public.site_revert(uuid, text) from public, anon;
grant execute on function public.site_media_status(uuid) to authenticated;
grant execute on function public.site_media_library() to authenticated;
grant execute on function public.site_record_media(uuid, text, text, text, text, int, int) to authenticated;
grant execute on function public.site_revoke_media(uuid) to authenticated;
grant execute on function public.site_revert(uuid, text) to authenticated;
