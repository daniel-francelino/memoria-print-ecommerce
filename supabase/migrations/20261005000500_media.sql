-- Media library (docs/espacos/biblioteca-multimedia.md), stages 1-2: private storage, permissions,
-- image uploads (JPEG/PNG/WebP), editorial library and the product gallery, collection cover
-- and variation image. Videos, PDFs, private contexts and publication come later.
--
-- Files live in the private Supabase Storage bucket `media`; the database holds the logical
-- record (asset), the immutable binary (version) and the usages (product_images,
-- collection_covers, variant_images). Signed URLs are never stored.
--
-- Error codes: session_invalid, media_in_use, media_not_found, media_unavailable,
--   too_many_images, image_primary_required, quota_exceeded, upload_limit_reached

-- Actions ---------------------------------------------------------------------

insert into public.actions (key, module, description, admin_only, requires) values
  ('media.view',   'media', 'Ver a biblioteca multimédia e escolher ficheiros', false, '{}'),
  ('media.upload', 'media', 'Carregar ficheiros',                                false, '{media.view}'),
  ('media.update', 'media', 'Editar títulos e etiquetas dos ficheiros',          false, '{media.view}'),
  ('media.delete', 'media', 'Arquivar e eliminar ficheiros',                     false, '{media.view}')
on conflict (key) do nothing;

-- Tables ----------------------------------------------------------------------

create table public.media_assets (
  id         uuid primary key default gen_random_uuid(),
  title      text not null check (title = btrim(title) and char_length(title) between 1 and 120),
  kind       text not null default 'image' check (kind in ('image')),
  scope      text not null default 'editorial' check (scope = 'editorial'),
  status     text not null default 'active' check (status in ('active', 'archived', 'deleting')),
  tags       text[] not null default '{}' check (cardinality(tags) <= 10),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid
);

create table public.media_versions (
  id             uuid primary key default gen_random_uuid(),
  asset_id       uuid not null references public.media_assets (id) on delete restrict,
  version_number int not null default 1,
  storage_key    text not null unique,
  thumb_key      text unique,
  display_key    text unique,
  checksum       text not null,
  mime           text not null check (mime in ('image/jpeg', 'image/png', 'image/webp')),
  size_bytes     bigint not null check (size_bytes > 0),
  width          int not null check (width > 0),
  height         int not null check (height > 0),
  original_name  text check (original_name is null or char_length(original_name) <= 200),
  created_at     timestamptz not null default now(),
  created_by     uuid,
  unique (asset_id, version_number)
);
-- All files are editorial for now, so a checksum identifies a file (reuse instead of re-upload).
create unique index media_versions_checksum_uniq on public.media_versions (checksum);

create table public.media_upload_sessions (
  id            uuid primary key default gen_random_uuid(),
  created_by    uuid not null default auth.uid(),
  storage_key   text not null unique,
  thumb_key     text not null unique,
  display_key   text not null unique,
  mime          text not null check (mime in ('image/jpeg', 'image/png', 'image/webp')),
  size_bytes    bigint not null check (size_bytes > 0),
  original_name text check (original_name is null or char_length(original_name) <= 200),
  status        text not null default 'pending'
                  check (status in ('pending', 'confirmed', 'rejected', 'expired')),
  asset_id      uuid references public.media_assets (id) on delete set null,
  expires_at    timestamptz not null default now() + interval '24 hours',
  created_at    timestamptz not null default now()
);
create index media_upload_sessions_user_idx on public.media_upload_sessions (created_by, created_at);

-- Usages: real foreign keys per origin, always to a specific version.
create table public.product_images (
  product_id uuid not null references public.products (id) on delete cascade,
  version_id uuid not null references public.media_versions (id) on delete restrict,
  role       text not null check (role in ('primary', 'gallery')),
  sort_order int not null default 0,
  alt_text   text check (alt_text is null or char_length(alt_text) <= 200),
  caption    text check (caption is null or char_length(caption) <= 200),
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  primary key (product_id, version_id)
);
create unique index product_images_primary_uniq on public.product_images (product_id)
  where role = 'primary';

create table public.collection_covers (
  collection_id uuid primary key references public.collections (id) on delete cascade,
  version_id    uuid not null references public.media_versions (id) on delete restrict,
  alt_text      text check (alt_text is null or char_length(alt_text) <= 200),
  created_at    timestamptz not null default now(),
  created_by    uuid default auth.uid()
);

create table public.variant_images (
  variant_id uuid primary key references public.product_variants (id) on delete cascade,
  version_id uuid not null references public.media_versions (id) on delete restrict,
  alt_text   text check (alt_text is null or char_length(alt_text) <= 200),
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);

create index product_images_version_idx on public.product_images (version_id);
create index collection_covers_version_idx on public.collection_covers (version_id);
create index variant_images_version_idx on public.variant_images (version_id);

-- "Used in": each usage visible to the caller (RLS of the origin tables applies).
create view public.media_usages with (security_invoker = true) as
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
    join public.product_variants pv on pv.id = vi.variant_id;

-- Guards -----------------------------------------------------------------------

-- Title and tags need media.update; archiving/restoring needs media.delete; only the
-- security definer functions can start a deletion. (Security invoker on purpose: inside the
-- definer functions current_user is the owner, which is how they are told apart.)
create function public.media_assets_guard() returns trigger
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
    new.created_at := old.created_at;
    new.created_by := old.created_by;
  end if;
  return new;
end $$;

create trigger media_assets_guard_trg
  before update on public.media_assets
  for each row execute function public.media_assets_guard();

-- At most 10 images per product.
create function public.product_images_limit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.product_images where product_id = new.product_id) >= 10 then
    raise exception 'too_many_images';
  end if;
  return new;
end $$;

create trigger product_images_limit_trg
  before insert on public.product_images
  for each row execute function public.product_images_limit();

-- Upload sessions -------------------------------------------------------------------

-- Confirms an upload that the server has already verified (real content, size, limits).
-- Idempotent: confirming the same session again returns the same result. A file that is
-- already in the library (same checksum) is reused instead of stored twice.
create function public.finalize_media_upload(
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
                  regexp_replace(coalesce(s.original_name, 'Imagem'), '\.[A-Za-z0-9]{2,5}$', ''))), 120);
  if title = '' then
    title := 'Imagem';
  end if;

  insert into public.media_assets (title, created_by, updated_by)
  values (title, auth.uid(), auth.uid())
  returning id into aid;

  insert into public.media_versions
    (asset_id, storage_key, thumb_key, display_key, checksum, mime, size_bytes, width, height,
     original_name, created_by)
  values
    (aid, s.storage_key, s.thumb_key, s.display_key, p_checksum, s.mime, p_size, p_width, p_height,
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

create function public.reject_upload_session(p_session uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.media_upload_sessions
     set status = 'rejected'
   where id = p_session and created_by = auth.uid() and status = 'pending';
end $$;

-- Marks abandoned sessions as expired and returns their storage keys, so the server can
-- remove the temporary objects. Never touches confirmed uploads.
create function public.claim_expired_upload_sessions(p_limit int default 100) returns text[]
language plpgsql security definer set search_path = public as $$
declare
  keys text[];
begin
  if not public.has_action('media.delete') then
    raise exception 'forbidden';
  end if;

  with expired as (
    update public.media_upload_sessions
       set status = 'expired'
     where id in (
       select id from public.media_upload_sessions
        where status = 'pending' and expires_at < now()
        order by expires_at limit greatest(p_limit, 1)
        for update skip locked
     )
     returning storage_key, thumb_key, display_key
  )
  select coalesce(array_agg(k), '{}') into keys
    from expired, lateral unnest(array[storage_key, thumb_key, display_key]) as k;
  return keys;
end $$;

-- Storage in use: stored versions plus uploads still waiting for confirmation (for the quota).
create function public.media_storage_used() returns bigint
language sql stable security definer set search_path = public as $$
  select coalesce((select sum(size_bytes) from public.media_versions), 0)
       + coalesce((select sum(size_bytes) from public.media_upload_sessions
                    where status = 'pending' and expires_at > now()), 0)
$$;

-- Usages ----------------------------------------------------------------------------

-- Version a user may pick: an available version of an active editorial asset.
create function public.pickable_version(p_version uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.media_versions v
      join public.media_assets a on a.id = v.asset_id
     where v.id = p_version and a.status = 'active'
  )
$$;

-- Replaces the gallery of a product. `p_items` is an ordered array of
-- {versionId, role: 'primary'|'gallery', alt, caption}; the order is the gallery order.
-- A non-empty gallery needs exactly one primary image.
create function public.set_product_images(p_product uuid, p_items jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  item jsonb;
  position int := 0;
  count_items int := coalesce(jsonb_array_length(p_items), 0);
  primaries int;
  vid uuid;
begin
  if not public.has_action('products.update') then
    raise exception 'forbidden';
  end if;
  if not exists (select 1 from public.products where id = p_product) then
    raise exception 'product_not_found';
  end if;
  if count_items > 10 then
    raise exception 'too_many_images';
  end if;

  select count(*) into primaries from jsonb_array_elements(coalesce(p_items, '[]')) as e
   where e ->> 'role' = 'primary';
  if count_items > 0 and primaries <> 1 then
    raise exception 'image_primary_required';
  end if;

  -- Lock the assets involved so a deletion cannot start while we associate.
  perform 1 from public.media_assets a
    join public.media_versions v on v.asset_id = a.id
   where v.id in (select (e ->> 'versionId')::uuid from jsonb_array_elements(coalesce(p_items, '[]')) as e)
   for share of a;

  for item in select * from jsonb_array_elements(coalesce(p_items, '[]')) loop
    vid := (item ->> 'versionId')::uuid;
    if not exists (select 1 from public.product_images where product_id = p_product and version_id = vid) then
      -- A new selection needs media.view and an active asset.
      if not public.has_action('media.view') or not public.pickable_version(vid) then
        raise exception 'media_unavailable';
      end if;
    end if;
  end loop;

  delete from public.product_images where product_id = p_product;

  for item in select * from jsonb_array_elements(coalesce(p_items, '[]')) loop
    position := position + 1;
    insert into public.product_images (product_id, version_id, role, sort_order, alt_text, caption)
    values (
      p_product, (item ->> 'versionId')::uuid, item ->> 'role', position,
      nullif(btrim(item ->> 'alt'), ''), nullif(btrim(item ->> 'caption'), '')
    );
  end loop;
end $$;

create function public.set_collection_cover(p_collection uuid, p_version uuid, p_alt text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.has_action('collections.update') then
    raise exception 'forbidden';
  end if;
  if not exists (select 1 from public.collections where id = p_collection) then
    raise exception 'media_not_found';
  end if;

  if p_version is null then
    delete from public.collection_covers where collection_id = p_collection;
    return;
  end if;

  perform 1 from public.media_assets a join public.media_versions v on v.asset_id = a.id
   where v.id = p_version for share of a;

  if not exists (select 1 from public.collection_covers where collection_id = p_collection and version_id = p_version)
     and (not public.has_action('media.view') or not public.pickable_version(p_version)) then
    raise exception 'media_unavailable';
  end if;

  insert into public.collection_covers (collection_id, version_id, alt_text)
  values (p_collection, p_version, nullif(btrim(p_alt), ''))
  on conflict (collection_id) do update set version_id = excluded.version_id, alt_text = excluded.alt_text;
end $$;

create function public.set_variant_image(p_variant uuid, p_version uuid, p_alt text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.has_action('variants.update') then
    raise exception 'forbidden';
  end if;
  if not exists (select 1 from public.product_variants where id = p_variant) then
    raise exception 'variant_not_found';
  end if;

  if p_version is null then
    delete from public.variant_images where variant_id = p_variant;
    return;
  end if;

  perform 1 from public.media_assets a join public.media_versions v on v.asset_id = a.id
   where v.id = p_version for share of a;

  if not exists (select 1 from public.variant_images where variant_id = p_variant and version_id = p_version)
     and (not public.has_action('media.view') or not public.pickable_version(p_version)) then
    raise exception 'media_unavailable';
  end if;

  insert into public.variant_images (variant_id, version_id, alt_text)
  values (p_variant, p_version, nullif(btrim(p_alt), ''))
  on conflict (variant_id) do update set version_id = excluded.version_id, alt_text = excluded.alt_text;
end $$;

-- Deletion in two steps, because the storage and the database are not one transaction:
-- begin (block new usages, return the keys) -> remove the objects -> finish (remove rows).
create function public.begin_delete_media_asset(p_asset uuid) returns text[]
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

create function public.finish_delete_media_asset(p_asset uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.has_action('media.delete') then
    raise exception 'forbidden';
  end if;
  if not exists (select 1 from public.media_assets where id = p_asset and status = 'deleting') then
    raise exception 'media_not_found';
  end if;

  delete from public.media_versions where asset_id = p_asset;
  delete from public.media_assets where id = p_asset;
end $$;

-- RLS ---------------------------------------------------------------------------------

alter table public.media_assets enable row level security;
alter table public.media_versions enable row level security;
alter table public.media_upload_sessions enable row level security;
alter table public.product_images enable row level security;
alter table public.collection_covers enable row level security;
alter table public.variant_images enable row level security;

-- Editorial files are visible to whoever works with the places they appear in.
create policy "read media assets" on public.media_assets
  for select using (
    public.has_action('media.view') or public.has_action('products.view')
    or public.has_action('collections.view') or public.has_action('variants.view')
  );
create policy "update media assets" on public.media_assets
  for update using (public.has_action('media.update') or public.has_action('media.delete'))
  with check (public.has_action('media.update') or public.has_action('media.delete'));

create policy "read media versions" on public.media_versions
  for select using (
    public.has_action('media.view') or public.has_action('products.view')
    or public.has_action('collections.view') or public.has_action('variants.view')
  );

create policy "read own upload sessions" on public.media_upload_sessions
  for select using (created_by = auth.uid());
create policy "create own upload sessions" on public.media_upload_sessions
  for insert with check (
    created_by = auth.uid() and status = 'pending' and public.has_action('media.upload')
  );

-- Usages are read where the origin is readable; they are written only by the functions above.
create policy "read product images" on public.product_images
  for select using (public.has_action('products.view'));
create policy "read collection covers" on public.collection_covers
  for select using (public.has_action('collections.view') or public.has_action('products.view'));
create policy "read variant images" on public.variant_images
  for select using (public.has_action('variants.view'));

revoke all on function public.media_assets_guard() from public, anon, authenticated;
revoke all on function public.product_images_limit() from public, anon, authenticated;
revoke all on function public.pickable_version(uuid) from public, anon, authenticated;
revoke all on function public.media_storage_used() from public, anon;
revoke all on function public.finalize_media_upload(uuid, text, text, bigint, int, int) from public, anon;
revoke all on function public.reject_upload_session(uuid) from public, anon;
revoke all on function public.claim_expired_upload_sessions(int) from public, anon;
revoke all on function public.set_product_images(uuid, jsonb) from public, anon;
revoke all on function public.set_collection_cover(uuid, uuid, text) from public, anon;
revoke all on function public.set_variant_image(uuid, uuid, text) from public, anon;
revoke all on function public.begin_delete_media_asset(uuid) from public, anon;
revoke all on function public.finish_delete_media_asset(uuid) from public, anon;

-- Storage (only where Supabase Storage exists) --------------------------------------------

do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('media', 'media', false, 20971520, array['image/jpeg', 'image/png', 'image/webp'])
    on conflict (id) do update
      set public = false, file_size_limit = excluded.file_size_limit,
          allowed_mime_types = excluded.allowed_mime_types;

    execute $p$create policy "media upload" on storage.objects for insert to authenticated
      with check (bucket_id = 'media' and public.has_action('media.upload'))$p$;
    execute $p$create policy "media read" on storage.objects for select to authenticated
      using (
        bucket_id = 'media' and (
          public.has_action('media.view') or public.has_action('products.view')
          or public.has_action('collections.view') or public.has_action('variants.view')
        )
      )$p$;
    -- Objects are immutable (no update policy). Removal: the uploader (rejected uploads) or
    -- someone allowed to delete media.
    execute $p$create policy "media delete" on storage.objects for delete to authenticated
      using (
        bucket_id = 'media'
        and (public.has_action('media.delete') or owner_id = auth.uid()::text)
      )$p$;
  end if;
end $$;
