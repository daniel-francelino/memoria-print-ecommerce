-- Media sharing: virtual folders, share links and their audit trail.
-- See docs/espacos/partilha-multimedia.md.
--
-- Error codes raised by the functions (mapped to Portuguese in the app):
--   forbidden, folder_invalid, virtual_folder_not_found, virtual_folder_duplicate,
--   virtual_folder_invalid, virtual_folder_full, too_many_assets, share_target_invalid,
--   share_invalid, share_invalid_expiry, password_weak, share_not_found, share_not_active.
--
-- Rules kept by the database:
--   * A virtual folder only references files: it never moves or copies them, and deleting it never
--     deletes a file. Expired ones are invisible from the moment they expire.
--   * A share link is private: it is reached with a secret code, never listed to the public. Every
--     public function validates the code, the status, the expiry, the lock, the download limit and
--     (if any) the password session inside the function, and returns only what the link allows.
--   * Passwords are stored hashed (bcrypt); 5 wrong ones lock the link for 15 minutes.
--   * Only active editorial files appear in a share. Archived or deleted files drop out of it.
--   * Deleting what a link points to marks the link 'target_deleted'.

create extension if not exists pgcrypto with schema extensions;

-- Actions ---------------------------------------------------------------------

insert into public.actions (key, module, description, admin_only, requires) values
  ('media.share', 'media', 'Partilhar ficheiros e pastas por ligação', false, '{media.view}')
on conflict (key) do nothing;

-- Virtual folders -------------------------------------------------------------

create table public.media_virtual_folders (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (name = btrim(name) and char_length(name) between 1 and 60),
  note       text check (note is null or char_length(note) <= 300),
  -- Null = permanent. Temporary folders disappear (the list only, never the files) after this.
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);
create unique index media_virtual_folders_name_uniq on public.media_virtual_folders (lower(name));

create table public.media_virtual_folder_items (
  virtual_folder_id uuid not null references public.media_virtual_folders (id) on delete cascade,
  asset_id          uuid not null references public.media_assets (id) on delete cascade,
  added_by          uuid default auth.uid(),
  added_at          timestamptz not null default now(),
  primary key (virtual_folder_id, asset_id)
);
create index media_virtual_folder_items_asset_idx on public.media_virtual_folder_items (asset_id);

-- Active files inside each virtual folder.
create view public.media_virtual_folder_counts with (security_invoker = true) as
  select f.id as virtual_folder_id,
         (select count(*)
            from public.media_virtual_folder_items i
            join public.media_assets a on a.id = i.asset_id
           where i.virtual_folder_id = f.id and a.status = 'active')::int as asset_count
    from public.media_virtual_folders f;

-- Share links -----------------------------------------------------------------

create table public.media_shares (
  id                 uuid primary key default gen_random_uuid(),
  -- 244 random bits: impossible to guess. Readable only by people with media.share.
  token              text not null unique
                       default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  label              text not null check (char_length(label) between 1 and 80),
  message            text check (message is null or char_length(message) <= 500),
  -- The target: exactly one of these (none once the target was deleted).
  asset_id           uuid references public.media_assets (id) on delete set null,
  pinned_version_id  uuid references public.media_versions (id) on delete set null,
  folder_id          uuid references public.media_folders (id) on delete set null,
  include_subfolders boolean not null default true,
  virtual_folder_id  uuid references public.media_virtual_folders (id) on delete set null,
  allow_download     boolean not null default true,
  expires_at         timestamptz,
  password_hash      text,
  has_password       boolean generated always as (password_hash is not null) stored,
  max_downloads      int check (max_downloads is null or max_downloads between 1 and 10000),
  download_count     int not null default 0,
  failed_attempts    int not null default 0,
  locked_until       timestamptz,
  status             text not null default 'active'
                       check (status in ('active', 'revoked', 'target_deleted')),
  created_by         uuid default auth.uid(),
  created_at         timestamptz not null default now(),
  revoked_at         timestamptz,
  last_accessed_at   timestamptz,
  -- An active link has exactly one target; a revoked or orphaned one may have lost it.
  check (
    status <> 'active'
    or ((asset_id is not null)::int + (folder_id is not null)::int
        + (virtual_folder_id is not null)::int) = 1
  )
);
create index media_shares_asset_idx on public.media_shares (asset_id) where asset_id is not null;
create index media_shares_folder_idx on public.media_shares (folder_id) where folder_id is not null;
create index media_shares_virtual_idx
  on public.media_shares (virtual_folder_id) where virtual_folder_id is not null;

-- Sessions opened by a correct password (only a hash of the session code is kept).
create table public.media_share_grants (
  id         uuid primary key default gen_random_uuid(),
  share_id   uuid not null references public.media_shares (id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index media_share_grants_share_idx on public.media_share_grants (share_id);

create table public.media_share_events (
  id         bigint generated always as identity primary key,
  share_id   uuid not null references public.media_shares (id) on delete cascade,
  type       text not null check (type in (
               'created', 'viewed', 'password_failed', 'downloaded', 'zip_downloaded',
               'revoked', 'updated')),
  asset_id   uuid references public.media_assets (id) on delete set null,
  created_at timestamptz not null default now()
);
create index media_share_events_share_idx on public.media_share_events (share_id, created_at desc);

create view public.media_share_stats with (security_invoker = true) as
  select share_id,
         count(*) filter (where type = 'viewed')::int as views
    from public.media_share_events
   group by share_id;

-- Keeps links honest when their target goes away.
create function public.media_share_target_deleted() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'media_assets' then
    update public.media_shares set status = 'target_deleted', revoked_at = now()
     where asset_id = old.id and status = 'active';
  elsif tg_table_name = 'media_folders' then
    update public.media_shares set status = 'target_deleted', revoked_at = now()
     where folder_id = old.id and status = 'active';
  else
    update public.media_shares set status = 'target_deleted', revoked_at = now()
     where virtual_folder_id = old.id and status = 'active';
  end if;
  return old;
end $$;

create trigger media_assets_share_target_trg before delete on public.media_assets
  for each row execute function public.media_share_target_deleted();
create trigger media_folders_share_target_trg before delete on public.media_folders
  for each row execute function public.media_share_target_deleted();
create trigger media_virtual_folders_share_target_trg before delete on public.media_virtual_folders
  for each row execute function public.media_share_target_deleted();

-- Virtual folder functions ----------------------------------------------------------

-- Drops expired virtual folders for good (tidying only: they are already invisible).
create function public.purge_expired_virtual_folders() returns void
language sql security definer set search_path = public as $$
  delete from public.media_virtual_folders where expires_at is not null and expires_at <= now();
$$;

-- p_mode: 'never' keeps it forever, 'days' expires it in p_days days (1 to 365).
create function public.create_virtual_folder(p_name text, p_note text, p_mode text, p_days int)
returns uuid
language plpgsql security definer set search_path = public as $$
declare fid uuid;
begin
  if not public.has_action('media.update') then
    raise exception 'forbidden';
  end if;
  if char_length(btrim(coalesce(p_name, ''))) not between 1 and 60 then
    raise exception 'folder_invalid';
  end if;
  if p_mode not in ('never', 'days')
     or (p_mode = 'days' and coalesce(p_days, 0) not between 1 and 365)
     or char_length(coalesce(p_note, '')) > 300 then
    raise exception 'virtual_folder_invalid';
  end if;

  perform public.purge_expired_virtual_folders();
  begin
    insert into public.media_virtual_folders (name, note, expires_at)
    values (btrim(p_name), nullif(btrim(coalesce(p_note, '')), ''),
            case when p_mode = 'days' then now() + make_interval(days => p_days) end)
    returning id into fid;
  exception when unique_violation then
    raise exception 'virtual_folder_duplicate';
  end;
  return fid;
end $$;

-- p_mode: 'keep' leaves the expiry as it is, 'never' makes it permanent, 'days' restarts it.
create function public.update_virtual_folder(
  p_id uuid, p_name text, p_note text, p_mode text, p_days int
) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.has_action('media.update') then
    raise exception 'forbidden';
  end if;
  if char_length(btrim(coalesce(p_name, ''))) not between 1 and 60 then
    raise exception 'folder_invalid';
  end if;
  if p_mode not in ('keep', 'never', 'days')
     or (p_mode = 'days' and coalesce(p_days, 0) not between 1 and 365)
     or char_length(coalesce(p_note, '')) > 300 then
    raise exception 'virtual_folder_invalid';
  end if;

  begin
    update public.media_virtual_folders
       set name = btrim(p_name),
           note = nullif(btrim(coalesce(p_note, '')), ''),
           expires_at = case p_mode
                          when 'never' then null
                          when 'days' then now() + make_interval(days => p_days)
                          else expires_at
                        end
     where id = p_id and (expires_at is null or expires_at > now());
  exception when unique_violation then
    raise exception 'virtual_folder_duplicate';
  end;
  if not found then
    raise exception 'virtual_folder_not_found';
  end if;
end $$;

create function public.delete_virtual_folder(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.has_action('media.update') then
    raise exception 'forbidden';
  end if;
  delete from public.media_virtual_folders where id = p_id;
  if not found then
    raise exception 'virtual_folder_not_found';
  end if;
end $$;

-- Adds active files to a virtual folder (the ones already there are ignored). Returns how many
-- were added.
create function public.add_to_virtual_folder(p_id uuid, p_assets uuid[]) returns int
language plpgsql security definer set search_path = public as $$
declare added int;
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
  if not exists (
    select 1 from public.media_virtual_folders
     where id = p_id and (expires_at is null or expires_at > now())
  ) then
    raise exception 'virtual_folder_not_found';
  end if;
  if (select count(*) from public.media_virtual_folder_items where virtual_folder_id = p_id)
       + cardinality(p_assets) > 1000 then
    raise exception 'virtual_folder_full';
  end if;

  insert into public.media_virtual_folder_items (virtual_folder_id, asset_id)
  select p_id, a.id from public.media_assets a
   where a.id = any (p_assets) and a.status = 'active'
  on conflict do nothing;
  get diagnostics added = row_count;
  return added;
end $$;

create function public.remove_from_virtual_folder(p_id uuid, p_assets uuid[]) returns int
language plpgsql security definer set search_path = public as $$
declare removed int;
begin
  if not public.has_action('media.update') then
    raise exception 'forbidden';
  end if;
  if coalesce(cardinality(p_assets), 0) > 200 then
    raise exception 'too_many_assets';
  end if;
  delete from public.media_virtual_folder_items
   where virtual_folder_id = p_id and asset_id = any (p_assets);
  get diagnostics removed = row_count;
  return removed;
end $$;

-- Share link functions (people with media.share) -----------------------------------

-- p_kind: 'asset', 'folder' or 'virtual_folder'. Returns { id, token }. An asset link pins the
-- version it has now unless p_follow_latest is set.
create function public.create_media_share(
  p_kind text, p_target uuid, p_label text, p_message text, p_expires_at timestamptz,
  p_password text, p_max_downloads int, p_allow_download boolean, p_include_subfolders boolean,
  p_follow_latest boolean
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  sid uuid;
  tok text;
  vid uuid;
begin
  if not public.has_action('media.share') then
    raise exception 'forbidden';
  end if;
  if char_length(btrim(coalesce(p_label, ''))) not between 1 and 80
     or char_length(coalesce(p_message, '')) > 500
     or (p_max_downloads is not null and p_max_downloads not between 1 and 10000) then
    raise exception 'share_invalid';
  end if;
  if p_expires_at is not null
     and (p_expires_at <= now() or p_expires_at > now() + interval '10 years') then
    raise exception 'share_invalid_expiry';
  end if;
  if p_password is not null and char_length(p_password) not between 8 and 128 then
    raise exception 'password_weak';
  end if;

  if p_kind = 'asset' then
    if not exists (
      select 1 from public.media_assets
       where id = p_target and status = 'active' and scope = 'editorial'
    ) then
      raise exception 'share_target_invalid';
    end if;
    if not coalesce(p_follow_latest, false) then
      select id into vid from public.media_versions
       where asset_id = p_target order by version_number desc limit 1;
    end if;
    insert into public.media_shares (label, message, asset_id, pinned_version_id, allow_download,
                                      expires_at, password_hash, max_downloads)
    values (btrim(p_label), nullif(btrim(coalesce(p_message, '')), ''), p_target, vid,
            coalesce(p_allow_download, true), p_expires_at,
            case when p_password is not null
                 then extensions.crypt(p_password, extensions.gen_salt('bf', 10)) end,
            p_max_downloads)
    returning id, token into sid, tok;
  elsif p_kind = 'folder' then
    if not exists (select 1 from public.media_folders where id = p_target) then
      raise exception 'share_target_invalid';
    end if;
    insert into public.media_shares (label, message, folder_id, include_subfolders, allow_download,
                                      expires_at, password_hash, max_downloads)
    values (btrim(p_label), nullif(btrim(coalesce(p_message, '')), ''), p_target,
            coalesce(p_include_subfolders, true), coalesce(p_allow_download, true), p_expires_at,
            case when p_password is not null
                 then extensions.crypt(p_password, extensions.gen_salt('bf', 10)) end,
            p_max_downloads)
    returning id, token into sid, tok;
  elsif p_kind = 'virtual_folder' then
    if not exists (
      select 1 from public.media_virtual_folders
       where id = p_target and (expires_at is null or expires_at > now())
    ) then
      raise exception 'share_target_invalid';
    end if;
    insert into public.media_shares (label, message, virtual_folder_id, allow_download,
                                      expires_at, password_hash, max_downloads)
    values (btrim(p_label), nullif(btrim(coalesce(p_message, '')), ''), p_target,
            coalesce(p_allow_download, true), p_expires_at,
            case when p_password is not null
                 then extensions.crypt(p_password, extensions.gen_salt('bf', 10)) end,
            p_max_downloads)
    returning id, token into sid, tok;
  else
    raise exception 'share_target_invalid';
  end if;

  insert into public.media_share_events (share_id, type) values (sid, 'created');
  return jsonb_build_object('id', sid, 'token', tok);
end $$;

-- Changes an active link. p_password_action: 'keep', 'set' (with p_password) or 'clear'; changing
-- the password closes the sessions it had opened and clears the lock.
create function public.update_media_share(
  p_id uuid, p_label text, p_message text, p_expires_at timestamptz, p_max_downloads int,
  p_allow_download boolean, p_password_action text, p_password text
) returns void
language plpgsql security definer set search_path = public as $$
declare cur public.media_shares%rowtype;
begin
  if not public.has_action('media.share') then
    raise exception 'forbidden';
  end if;
  select * into cur from public.media_shares where id = p_id for update;
  if not found then
    raise exception 'share_not_found';
  end if;
  if cur.status <> 'active' then
    raise exception 'share_not_active';
  end if;
  if char_length(btrim(coalesce(p_label, ''))) not between 1 and 80
     or char_length(coalesce(p_message, '')) > 500
     or (p_max_downloads is not null and p_max_downloads not between 1 and 10000)
     or p_password_action not in ('keep', 'set', 'clear') then
    raise exception 'share_invalid';
  end if;
  if p_expires_at is not null
     and (p_expires_at <= now() or p_expires_at > now() + interval '10 years') then
    raise exception 'share_invalid_expiry';
  end if;
  if p_password_action = 'set' and char_length(coalesce(p_password, '')) not between 8 and 128 then
    raise exception 'password_weak';
  end if;

  update public.media_shares
     set label = btrim(p_label),
         message = nullif(btrim(coalesce(p_message, '')), ''),
         expires_at = p_expires_at,
         max_downloads = p_max_downloads,
         allow_download = coalesce(p_allow_download, true),
         password_hash = case p_password_action
                           when 'set' then extensions.crypt(p_password, extensions.gen_salt('bf', 10))
                           when 'clear' then null
                           else password_hash
                         end,
         failed_attempts = case when p_password_action = 'keep' then failed_attempts else 0 end,
         locked_until = case when p_password_action = 'keep' then locked_until else null end
   where id = p_id;

  if p_password_action <> 'keep' then
    delete from public.media_share_grants where share_id = p_id;
  end if;
  insert into public.media_share_events (share_id, type) values (p_id, 'updated');
end $$;

create function public.revoke_media_share(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.has_action('media.share') then
    raise exception 'forbidden';
  end if;
  update public.media_shares set status = 'revoked', revoked_at = now()
   where id = p_id and status = 'active';
  if not found then
    raise exception 'share_not_found';
  end if;
  delete from public.media_share_grants where share_id = p_id;
  insert into public.media_share_events (share_id, type) values (p_id, 'revoked');
end $$;

-- What is being shared right now, for the "Partilhada" badges and the warning before moving a file
-- into a shared folder. Reveals only that a link exists and when it ends.
create function public.active_share_targets()
returns table (target_kind text, target_id uuid, include_subfolders boolean, expires_at timestamptz)
language sql stable security definer set search_path = public as $$
  select 'asset'::text, s.asset_id, false, s.expires_at
    from public.media_shares s
   where public.has_action('media.view') and s.status = 'active' and s.asset_id is not null
     and (s.expires_at is null or s.expires_at > now())
  union all
  select 'folder'::text, s.folder_id, s.include_subfolders, s.expires_at
    from public.media_shares s
   where public.has_action('media.view') and s.status = 'active' and s.folder_id is not null
     and (s.expires_at is null or s.expires_at > now())
  union all
  select 'virtual_folder'::text, s.virtual_folder_id, false, s.expires_at
    from public.media_shares s
   where public.has_action('media.view') and s.status = 'active' and s.virtual_folder_id is not null
     and (s.expires_at is null or s.expires_at > now())
$$;

-- Public side (no session) -----------------------------------------------------------
-- These are the only functions granted to `anon`. The table behind them is never readable by it.

-- Why a link cannot be used right now, or 'ok'. Internal.
create function public.media_share_gate(p_token text, p_grant text) returns text
language plpgsql stable security definer set search_path = public as $$
declare s public.media_shares%rowtype;
begin
  select * into s from public.media_shares where token = p_token;
  if not found then return 'not_found'; end if;
  if s.status = 'revoked' then return 'revoked'; end if;
  if s.status = 'target_deleted' then return 'unavailable'; end if;
  if s.expires_at is not null and s.expires_at <= now() then return 'expired'; end if;
  if s.locked_until is not null and s.locked_until > now() then return 'locked'; end if;
  if s.max_downloads is not null and s.download_count >= s.max_downloads then
    return 'exhausted';
  end if;
  if s.password_hash is not null and not exists (
    select 1 from public.media_share_grants g
     where g.share_id = s.id
       and g.token_hash = encode(sha256(convert_to(coalesce(p_grant, ''), 'utf8')), 'hex')
       and g.expires_at > now()
  ) then
    return 'password_required';
  end if;
  return 'ok';
end $$;

-- True when p_folder is p_root or sits below it. Internal.
create function public.media_share_in_tree(p_root uuid, p_folder uuid) returns boolean
language sql stable security definer set search_path = public as $$
  with recursive up(id, parent_id, depth) as (
    select f.id, f.parent_id, 1 from public.media_folders f where f.id = p_folder
    union all
    select f.id, f.parent_id, up.depth + 1
      from up join public.media_folders f on f.id = up.parent_id
     where up.depth < 6
  )
  select exists (select 1 from up where id = p_root)
$$;

-- The files a link gives access to. p_all = false lists only the files directly in p_folder (or in
-- the shared folder); p_all = true goes through every subfolder, each file with its path relative
-- to p_folder. Active editorial files only. Internal.
create function public.media_share_files(p_share uuid, p_folder uuid, p_all boolean)
returns table (
  asset_id uuid, version_id uuid, title text, original_name text, mime text, size_bytes bigint,
  width int, height int, created_at timestamptz, storage_key text, thumb_key text,
  display_key text, rel_path text
)
language plpgsql stable security definer set search_path = public as $$
declare s public.media_shares%rowtype;
begin
  select * into s from public.media_shares where id = p_share;
  if not found then return; end if;

  if s.asset_id is not null then
    return query
      select a.id, v.id, a.title, v.original_name, v.mime, v.size_bytes, v.width, v.height,
             a.created_at, v.storage_key, v.thumb_key, v.display_key, ''::text
        from public.media_assets a
        join lateral (
          select x.* from public.media_versions x
           where x.asset_id = a.id and (s.pinned_version_id is null or x.id = s.pinned_version_id)
           order by x.version_number desc limit 1
        ) v on true
       where a.id = s.asset_id and a.status = 'active' and a.scope = 'editorial';
  elsif s.virtual_folder_id is not null then
    return query
      select a.id, v.id, a.title, v.original_name, v.mime, v.size_bytes, v.width, v.height,
             a.created_at, v.storage_key, v.thumb_key, v.display_key, ''::text
        from public.media_virtual_folders vf
        join public.media_virtual_folder_items i on i.virtual_folder_id = vf.id
        join public.media_assets a on a.id = i.asset_id
        join lateral (
          select x.* from public.media_versions x
           where x.asset_id = a.id order by x.version_number desc limit 1
        ) v on true
       where vf.id = s.virtual_folder_id and (vf.expires_at is null or vf.expires_at > now())
         and a.status = 'active' and a.scope = 'editorial'
       order by a.title;
  elsif s.folder_id is not null then
    return query
      with recursive tree(id, rel, depth) as (
        select f.id, ''::text, 1 from public.media_folders f where f.id = coalesce(p_folder, s.folder_id)
        union all
        select c.id, t.rel || c.name || '/', t.depth + 1
          from tree t join public.media_folders c on c.parent_id = t.id
         where p_all and s.include_subfolders and t.depth < 6
      )
      select a.id, v.id, a.title, v.original_name, v.mime, v.size_bytes, v.width, v.height,
             a.created_at, v.storage_key, v.thumb_key, v.display_key, t.rel
        from tree t
        join public.media_assets a on a.folder_id = t.id
        join lateral (
          select x.* from public.media_versions x
           where x.asset_id = a.id order by x.version_number desc limit 1
        ) v on true
       where a.status = 'active' and a.scope = 'editorial'
       order by t.rel, a.title;
  end if;
end $$;

-- Opens a link: what it contains at the level of p_folder (a subfolder of a shared folder).
-- p_record counts it as a visit. Returns { state } alone when the link cannot be used.
create function public.resolve_media_share(
  p_token text, p_grant text default null, p_folder uuid default null, p_record boolean default false
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  st text := public.media_share_gate(p_token, p_grant);
  s public.media_shares%rowtype;
  current_folder uuid;
  root_name text;
  kind text;
  trail jsonb := '[]'::jsonb;
  subfolders jsonb := '[]'::jsonb;
  files jsonb;
  total int;
begin
  if st <> 'ok' then
    return jsonb_build_object('state', st);
  end if;
  select * into s from public.media_shares where token = p_token;

  if p_folder is not null and (
       s.folder_id is null
       or not (p_folder = s.folder_id
               or (s.include_subfolders and public.media_share_in_tree(s.folder_id, p_folder)))
     ) then
    return jsonb_build_object('state', 'not_found');
  end if;

  if s.asset_id is not null then
    kind := 'asset';
    select a.title into root_name from public.media_assets a where a.id = s.asset_id;
  elsif s.virtual_folder_id is not null then
    kind := 'virtual_folder';
    select vf.name into root_name from public.media_virtual_folders vf where vf.id = s.virtual_folder_id;
  else
    kind := 'folder';
    current_folder := coalesce(p_folder, s.folder_id);
    select f.name into root_name from public.media_folders f where f.id = s.folder_id;

    -- Breadcrumb: from the shared folder down to the open one.
    select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name) order by x.depth desc), '[]')
      into trail
      from (
        with recursive up(id, parent_id, name, depth) as (
          select f.id, f.parent_id, f.name, 1 from public.media_folders f where f.id = current_folder
          union all
          select f.id, f.parent_id, f.name, up.depth + 1
            from up join public.media_folders f on f.id = up.parent_id
           where up.id <> s.folder_id and up.depth < 6
        )
        select * from up
      ) x;

    if s.include_subfolders then
      select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name) order by f.name), '[]')
        into subfolders
        from public.media_folders f where f.parent_id = current_folder;
    end if;
  end if;

  select count(*)::int into total from public.media_share_files(s.id, p_folder, false);
  select coalesce(jsonb_agg(jsonb_build_object(
           'assetId', f.asset_id, 'versionId', f.version_id, 'title', f.title,
           'originalName', f.original_name, 'mime', f.mime, 'sizeBytes', f.size_bytes,
           'width', f.width, 'height', f.height, 'createdAt', f.created_at,
           'thumbKey', f.thumb_key, 'displayKey', f.display_key, 'storageKey', f.storage_key)), '[]')
    into files
    from (select * from public.media_share_files(s.id, p_folder, false) limit 200) f;

  if p_record then
    insert into public.media_share_events (share_id, type) values (s.id, 'viewed');
    update public.media_shares set last_accessed_at = now() where id = s.id;
  end if;

  return jsonb_build_object(
    'state', 'ok',
    'share', jsonb_build_object(
      'kind', kind, 'name', root_name, 'message', s.message, 'allowDownload', s.allow_download,
      'expiresAt', s.expires_at, 'hasPassword', s.password_hash is not null,
      'maxDownloads', s.max_downloads, 'downloadCount', s.download_count),
    'trail', trail,
    'folders', subfolders,
    'files', files,
    'truncated', total > 200
  );
end $$;

-- Checks a password. Never raises on a wrong one (the attempt has to be recorded). Returns
-- { state: 'ok', grant } with a session code for 30 minutes, or 'password_wrong' / 'locked' / ...
create function public.verify_share_password(p_token text, p_password text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  s public.media_shares%rowtype;
  code text;
  attempts int;
begin
  select * into s from public.media_shares where token = p_token;
  -- An unknown link answers like a wrong password: it does not confirm that it exists.
  if not found then return jsonb_build_object('state', 'password_wrong'); end if;
  if s.status = 'revoked' then return jsonb_build_object('state', 'revoked'); end if;
  if s.status = 'target_deleted' then return jsonb_build_object('state', 'unavailable'); end if;
  if s.expires_at is not null and s.expires_at <= now() then
    return jsonb_build_object('state', 'expired');
  end if;
  if s.locked_until is not null and s.locked_until > now() then
    return jsonb_build_object('state', 'locked');
  end if;
  if s.password_hash is null then return jsonb_build_object('state', 'ok'); end if;

  if extensions.crypt(coalesce(p_password, ''), s.password_hash) = s.password_hash then
    delete from public.media_share_grants where expires_at <= now();
    code := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
    insert into public.media_share_grants (share_id, token_hash, expires_at)
    values (s.id, encode(sha256(convert_to(code, 'utf8')), 'hex'), now() + interval '30 minutes');
    update public.media_shares set failed_attempts = 0, locked_until = null where id = s.id;
    return jsonb_build_object('state', 'ok', 'grant', code, 'seconds', 1800);
  end if;

  update public.media_shares
     set failed_attempts = case when failed_attempts + 1 >= 5 then 0 else failed_attempts + 1 end,
         locked_until = case when failed_attempts + 1 >= 5 then now() + interval '15 minutes'
                             else locked_until end
   where id = s.id
   returning failed_attempts into attempts;
  insert into public.media_share_events (share_id, type) values (s.id, 'password_failed');
  return jsonb_build_object(
    'state', case when attempts = 0 then 'locked' else 'password_wrong' end);
end $$;

-- Authorises one file of a link. p_download counts the download (and needs downloads allowed);
-- without it, it is a preview. Returns the storage keys for the server to sign.
create function public.access_share_file(
  p_token text, p_grant text, p_asset uuid, p_download boolean
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  st text := public.media_share_gate(p_token, p_grant);
  s public.media_shares%rowtype;
  f record;
  counted int;
begin
  if st <> 'ok' then return jsonb_build_object('state', st); end if;
  select * into s from public.media_shares where token = p_token;

  select * into f from public.media_share_files(s.id, null, true) x where x.asset_id = p_asset limit 1;
  if not found then return jsonb_build_object('state', 'not_found'); end if;

  if p_download then
    if not s.allow_download then return jsonb_build_object('state', 'download_disabled'); end if;
    update public.media_shares
       set download_count = download_count + 1, last_accessed_at = now()
     where id = s.id and (max_downloads is null or download_count < max_downloads)
    returning 1 into counted;
    if counted is null then return jsonb_build_object('state', 'exhausted'); end if;
    insert into public.media_share_events (share_id, type, asset_id) values (s.id, 'downloaded', p_asset);
  end if;

  return jsonb_build_object(
    'state', 'ok',
    'file', jsonb_build_object(
      'title', f.title, 'originalName', f.original_name, 'mime', f.mime,
      'storageKey', f.storage_key, 'displayKey', f.display_key));
end $$;

-- Authorises a .zip of everything the link gives (below p_folder for a shared folder). Counts as
-- one download. At most 100 files and 500 MB (keep in sync with MAX_ZIP_* in src/lib/media/limits.ts).
create function public.access_share_zip(p_token text, p_grant text, p_folder uuid default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  st text := public.media_share_gate(p_token, p_grant);
  s public.media_shares%rowtype;
  n int;
  bytes bigint;
  list jsonb;
  counted int;
begin
  if st <> 'ok' then return jsonb_build_object('state', st); end if;
  select * into s from public.media_shares where token = p_token;
  if not s.allow_download then return jsonb_build_object('state', 'download_disabled'); end if;

  if p_folder is not null and (
       s.folder_id is null
       or not (p_folder = s.folder_id
               or (s.include_subfolders and public.media_share_in_tree(s.folder_id, p_folder)))
     ) then
    return jsonb_build_object('state', 'not_found');
  end if;

  select count(*)::int, coalesce(sum(x.size_bytes), 0)
    into n, bytes from public.media_share_files(s.id, p_folder, true) x;
  if n = 0 then return jsonb_build_object('state', 'empty'); end if;
  if n > 100 or bytes > 524288000 then return jsonb_build_object('state', 'too_large'); end if;

  update public.media_shares
     set download_count = download_count + 1, last_accessed_at = now()
   where id = s.id and (max_downloads is null or download_count < max_downloads)
  returning 1 into counted;
  if counted is null then return jsonb_build_object('state', 'exhausted'); end if;
  insert into public.media_share_events (share_id, type) values (s.id, 'zip_downloaded');

  select jsonb_agg(jsonb_build_object(
           'path', x.rel_path, 'title', x.title, 'originalName', x.original_name,
           'mime', x.mime, 'sizeBytes', x.size_bytes, 'storageKey', x.storage_key))
    into list from public.media_share_files(s.id, p_folder, true) x;

  return jsonb_build_object(
    'state', 'ok',
    'files', list,
    'totalBytes', bytes,
    'name', coalesce(
      (select f.name from public.media_folders f where f.id = coalesce(p_folder, s.folder_id)),
      (select vf.name from public.media_virtual_folders vf where vf.id = s.virtual_folder_id),
      s.label));
end $$;

-- RLS and privileges -----------------------------------------------------------------

alter table public.media_virtual_folders enable row level security;
create policy "read virtual folders" on public.media_virtual_folders for select
  using (public.has_action('media.view') and (expires_at is null or expires_at > now()));

alter table public.media_virtual_folder_items enable row level security;
create policy "read virtual folder items" on public.media_virtual_folder_items for select
  using (exists (select 1 from public.media_virtual_folders f where f.id = virtual_folder_id));

alter table public.media_shares enable row level security;
create policy "read media shares" on public.media_shares for select
  using (public.has_action('media.share'));
-- The password hash and the lock counters never leave the database.
revoke all on public.media_shares from anon, authenticated;
grant select (id, token, label, message, asset_id, pinned_version_id, folder_id,
              include_subfolders, virtual_folder_id, allow_download, expires_at, has_password,
              max_downloads, download_count, status, created_by, created_at, revoked_at,
              last_accessed_at)
  on public.media_shares to authenticated;

alter table public.media_share_grants enable row level security;
revoke all on public.media_share_grants from anon, authenticated;

alter table public.media_share_events enable row level security;
create policy "read media share events" on public.media_share_events for select
  using (public.has_action('media.share'));
revoke all on public.media_share_events from anon, authenticated;
grant select on public.media_share_events to authenticated;

revoke all on public.media_share_stats from anon;
revoke all on public.media_virtual_folder_counts from anon;

-- Staff functions: signed-in only.
revoke all on function public.purge_expired_virtual_folders() from public, anon, authenticated;
revoke all on function public.create_virtual_folder(text, text, text, int) from public, anon;
revoke all on function public.update_virtual_folder(uuid, text, text, text, int) from public, anon;
revoke all on function public.delete_virtual_folder(uuid) from public, anon;
revoke all on function public.add_to_virtual_folder(uuid, uuid[]) from public, anon;
revoke all on function public.remove_from_virtual_folder(uuid, uuid[]) from public, anon;
revoke all on function public.create_media_share(
  text, uuid, text, text, timestamptz, text, int, boolean, boolean, boolean) from public, anon;
revoke all on function public.update_media_share(
  uuid, text, text, timestamptz, int, boolean, text, text) from public, anon;
revoke all on function public.revoke_media_share(uuid) from public, anon;
revoke all on function public.active_share_targets() from public, anon;
revoke all on function public.media_share_target_deleted() from public, anon, authenticated;

-- Internal helpers: only other functions call them.
revoke all on function public.media_share_gate(text, text) from public, anon, authenticated;
revoke all on function public.media_share_in_tree(uuid, uuid) from public, anon, authenticated;
revoke all on function public.media_share_files(uuid, uuid, boolean) from public, anon, authenticated;

-- The public entry points.
revoke all on function public.resolve_media_share(text, text, uuid, boolean) from public;
revoke all on function public.verify_share_password(text, text) from public;
revoke all on function public.access_share_file(text, text, uuid, boolean) from public;
revoke all on function public.access_share_zip(text, text, uuid) from public;
grant execute on function public.resolve_media_share(text, text, uuid, boolean) to anon, authenticated;
grant execute on function public.verify_share_password(text, text) to anon, authenticated;
grant execute on function public.access_share_file(text, text, uuid, boolean) to anon, authenticated;
grant execute on function public.access_share_zip(text, text, uuid) to anon, authenticated;
