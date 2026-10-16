-- Media library: folders to organise the files. See docs/espacos/biblioteca-multimedia.md.
--
-- Error codes raised by the functions (mapped to Portuguese in the app):
--   forbidden, folder_invalid, folder_not_found, folder_duplicate, folder_depth, folder_not_empty,
--   too_many_assets.
--
-- Rules kept by the database:
--   * A folder is only a label for browsing: files keep their identity, usages and URLs when moved.
--   * Folders nest up to 3 levels; a name is unique among the folders of the same parent (any case).
--   * Folders are never moved, so there are no cycles; deleting needs the folder to be empty.
--   * A file is in at most one folder (or at the root).

create table public.media_folders (
  id         uuid primary key default gen_random_uuid(),
  parent_id  uuid references public.media_folders (id) on delete restrict,
  name       text not null check (name = btrim(name) and char_length(name) between 1 and 60),
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);

create unique index media_folders_name_uniq
  on public.media_folders (coalesce(parent_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(name));
create index media_folders_parent_idx on public.media_folders (parent_id);

alter table public.media_assets
  add column folder_id uuid references public.media_folders (id) on delete restrict;
create index media_assets_folder_idx on public.media_assets (folder_id, created_at desc);

-- Files directly inside each folder (counted by the database, so the app never downloads rows to count).
create view public.media_folder_counts with (security_invoker = true) as
  select f.id as folder_id,
         (select count(*) from public.media_assets a where a.folder_id = f.id and a.status <> 'deleting')::int as asset_count
    from public.media_folders f;

-- Functions ---------------------------------------------------------------------------------------------------

create function public.create_media_folder(p_parent uuid, p_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  fid uuid;
  depth int := 1;
  cur uuid := p_parent;
begin
  if not public.has_action('media.update') then
    raise exception 'forbidden';
  end if;
  if char_length(btrim(coalesce(p_name, ''))) not between 1 and 60 then
    raise exception 'folder_invalid';
  end if;

  -- Depth of the new folder: its ancestors + 1 (at most 3).
  while cur is not null loop
    depth := depth + 1;
    select parent_id into cur from public.media_folders where id = cur;
    if not found then
      raise exception 'folder_not_found';
    end if;
  end loop;
  if depth > 3 then
    raise exception 'folder_depth';
  end if;

  begin
    insert into public.media_folders (parent_id, name) values (p_parent, btrim(p_name)) returning id into fid;
  exception when unique_violation then
    raise exception 'folder_duplicate';
  end;
  return fid;
end $$;

create function public.rename_media_folder(p_id uuid, p_name text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.has_action('media.update') then
    raise exception 'forbidden';
  end if;
  if char_length(btrim(coalesce(p_name, ''))) not between 1 and 60 then
    raise exception 'folder_invalid';
  end if;
  begin
    update public.media_folders set name = btrim(p_name) where id = p_id;
  exception when unique_violation then
    raise exception 'folder_duplicate';
  end;
  if not found then
    raise exception 'folder_not_found';
  end if;
end $$;

create function public.delete_media_folder(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.has_action('media.delete') then
    raise exception 'forbidden';
  end if;
  if exists (select 1 from public.media_folders where parent_id = p_id)
     or exists (select 1 from public.media_assets where folder_id = p_id and status <> 'deleting') then
    raise exception 'folder_not_empty';
  end if;
  delete from public.media_folders where id = p_id;
  if not found then
    raise exception 'folder_not_found';
  end if;
end $$;

-- Moves files to a folder (null = the root of the library). Returns how many were moved.
create function public.move_media_assets(p_assets uuid[], p_folder uuid) returns int
language plpgsql security definer set search_path = public as $$
declare
  moved int;
begin
  if not public.has_action('media.update') then
    raise exception 'forbidden';
  end if;
  if coalesce(cardinality(p_assets), 0) = 0 then
    return 0;
  end if;
  if cardinality(p_assets) > 200 then
    raise exception 'too_many_assets';
  end if;
  if p_folder is not null and not exists (select 1 from public.media_folders where id = p_folder) then
    raise exception 'folder_not_found';
  end if;

  update public.media_assets set folder_id = p_folder
   where id = any (p_assets) and status <> 'deleting' and folder_id is distinct from p_folder;
  get diagnostics moved = row_count;
  return moved;
end $$;

-- RLS -----------------------------------------------------------------------------------------------------------

alter table public.media_folders enable row level security;
create policy "read media folders" on public.media_folders for select using (public.has_action('media.view'));
-- No write policies: folders change only through the functions above.

revoke all on function public.create_media_folder(uuid, text) from public, anon;
revoke all on function public.rename_media_folder(uuid, text) from public, anon;
revoke all on function public.delete_media_folder(uuid) from public, anon;
revoke all on function public.move_media_assets(uuid[], uuid) from public, anon;
