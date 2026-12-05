-- Site (CMS): global settings, published releases and the public read. See docs/espacos/cms-site.md (phases 0 and 1).
--
-- The CMS edits a working copy (site_settings); "Publicar" freezes the whole working copy into an immutable
-- snapshot (site_releases). The public site will only ever read the latest snapshot, through
-- site_published_content(), granted to anon: no site_* table has a policy for anon.
--
-- Error codes raised by the functions (mapped to Portuguese in the app):
--   forbidden, setting_not_found, setting_invalid, version_conflict, draft_changed, nothing_to_publish,
--   release_not_found, release_is_current.
--
-- Rules kept by the database:
--   * Only the known setting groups exist; each value is a JSON object (its shape is validated by the server).
--   * Saving a group checks its version (optimistic locking): two people never overwrite each other silently.
--   * Releases are immutable and numbered; reverting publishes an old snapshot again as a new release and
--     brings the working copy back to it, never deleting history.
--   * Publishing only goes through if the working copy is still the one the person reviewed (draft hash).

insert into public.actions (key, module, description, admin_only, requires) values
  ('site.view', 'site', 'Ver o espaço Site, o conteúdo de trabalho e o histórico de publicações', false, '{}'),
  ('site.settings', 'site', 'Editar contatos, redes, idiomas, mensagens, aviso e SEO do site', false, '{site.view}'),
  ('site.publish', 'site', 'Publicar e reverter versões do site', false, '{site.view}');

-- Tables --------------------------------------------------------------------------------------------------

create table public.site_settings (
  key        text primary key
             check (key in ('contacts', 'social', 'languages', 'seo_defaults', 'message_templates', 'announcement')),
  value      jsonb not null check (jsonb_typeof(value) = 'object'),
  version    int not null default 1,
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid()
);

create table public.site_releases (
  id                uuid primary key default gen_random_uuid(),
  number            int generated always as identity unique,
  snapshot          jsonb not null check (jsonb_typeof(snapshot) = 'object'),
  -- Groups that differ from the previous release (for the history), e.g. {settings.contacts}.
  changed           text[] not null default '{}',
  note              text check (note is null or char_length(note) <= 300),
  source_release_id uuid references public.site_releases (id) on delete restrict,
  published_at      timestamptz not null default now(),
  published_by      uuid default auth.uid()
);
create index site_releases_published_idx on public.site_releases (published_at desc);

create function public.site_releases_immutable() returns trigger
language plpgsql as $$
begin
  raise exception 'forbidden';
end $$;

create trigger site_releases_immutable
  before update or delete on public.site_releases
  for each row execute function public.site_releases_immutable();

-- Row level security: reads only; every write goes through the functions below -------------------------------

alter table public.site_settings enable row level security;
alter table public.site_releases enable row level security;

create policy "read site settings" on public.site_settings for select using (public.has_action('site.view'));
create policy "read site releases" on public.site_releases for select using (public.has_action('site.view'));

-- Starting content: what the site shows today (src/lib/contact.ts, src/lib/i18n/common.ts, src/routes/index.tsx).
-- Translations that do not exist yet in the code stay empty, for the brand to write.

insert into public.site_settings (key, value, updated_by) values
  ('contacts', jsonb_build_object(
     'whatsapp', '351926855686',
     'email', 'hello@memoriaprint.pt',
     'siteUrl', 'https://memoriaprint.pt'), null),
  ('social', jsonb_build_object(
     'instagram', 'https://www.instagram.com/memoriaprint_/',
     'pinterest', '',
     'tiktok', ''), null),
  ('languages', jsonb_build_object(
     'active', jsonb_build_array('pt', 'en', 'es'),
     'fallback', 'en'), null),
  ('seo_defaults', jsonb_build_object(
     'title', jsonb_build_object('pt', 'Memoria Print: Há memórias à espera de uma parede', 'en', '', 'es', ''),
     'description', jsonb_build_object(
       'pt', 'Prints autorais e personalizados nascidos de memórias: a luz do litoral nordestino, o deserto, o artesanal. Não é sobre preencher espaço. É sobre guardar tempo.',
       'en', '', 'es', '')), null),
  ('message_templates', jsonb_build_object(
     'generic', jsonb_build_object(
       'pt', 'Olá! Gostava de saber mais sobre os prints da Memoria Print.',
       'en', 'Hi! I''d like to know more about Memoria Print''s prints.',
       'es', '¡Hola! Me gustaría saber más sobre los prints de Memoria Print.'),
     'custom', jsonb_build_object(
       'pt', 'Olá! Quero encomendar um print personalizado com a minha memória.',
       'en', 'Hi! I''d like to order a custom print with my own memory.',
       'es', '¡Hola! Quiero encargar un print personalizado con mi recuerdo.'),
     'perPrint', jsonb_build_object(
       'pt', 'Olá! Quero saber mais sobre o print "{{print}}".',
       'en', 'Hi! I''d like to know more about the "{{print}}" print.',
       'es', '¡Hola! Quiero saber más sobre el print "{{print}}".')), null),
  ('announcement', jsonb_build_object(
     'enabled', false,
     'text', jsonb_build_object('pt', '', 'en', '', 'es', ''),
     'startsOn', null,
     'endsOn', null), null);

-- Helpers -------------------------------------------------------------------------------------------------

-- The working copy as it would be published. Later phases add pages, blocks and the catalog showcase here.
create function public.site_draft_snapshot() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'format', 1,
    'settings', coalesce((select jsonb_object_agg(key, value) from public.site_settings), '{}'::jsonb))
$$;

-- Groups (as "settings.<key>") that differ between two snapshots.
create function public.site_snapshot_changes(p_old jsonb, p_new jsonb) returns text[]
language sql immutable set search_path = public as $$
  select coalesce(array_agg('settings.' || k order by k), '{}')
    from (select jsonb_object_keys(coalesce(p_old -> 'settings', '{}'::jsonb)) as k
          union
          select jsonb_object_keys(coalesce(p_new -> 'settings', '{}'::jsonb))) keys
   where (p_old -> 'settings' -> k) is distinct from (p_new -> 'settings' -> k)
$$;

create function public.site_latest_release() returns public.site_releases
language sql stable security definer set search_path = public as $$
  select * from public.site_releases order by number desc limit 1
$$;

-- Queries -------------------------------------------------------------------------------------------------

-- State of the space: last release, whether the working copy differs from it, and the hash of the working
-- copy (sent back when publishing, so nobody publishes something they did not review).
create function public.site_overview() returns table (
  release_id        uuid,
  release_number    int,
  published_at      timestamptz,
  published_by_name text,
  note              text,
  releases_count    int,
  draft_hash        text,
  pending_changes   text[]
)
language plpgsql stable security definer set search_path = public as $$
declare
  latest public.site_releases;
  draft  jsonb;
begin
  if not public.has_action('site.view') then
    raise exception 'forbidden';
  end if;
  latest := public.site_latest_release();
  draft := public.site_draft_snapshot();

  release_id := latest.id;
  release_number := latest.number;
  published_at := latest.published_at;
  note := latest.note;
  select nullif(p.name, '') into published_by_name from public.profiles p where p.id = latest.published_by;
  select count(*)::int into releases_count from public.site_releases;
  draft_hash := md5(draft::text);
  pending_changes := public.site_snapshot_changes(latest.snapshot, draft);
  return next;
end $$;

create function public.site_releases_list(p_limit int, p_offset int) returns table (
  id                uuid,
  number            int,
  changed           text[],
  note              text,
  published_at      timestamptz,
  published_by_name text,
  source_number     int,
  total             int
)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.has_action('site.view') then
    raise exception 'forbidden';
  end if;
  return query
    select r.id, r.number, r.changed, r.note, r.published_at, nullif(p.name, ''), s.number,
           (count(*) over ())::int
      from public.site_releases r
      left join public.profiles p on p.id = r.published_by
      left join public.site_releases s on s.id = r.source_release_id
     order by r.number desc
     limit least(greatest(coalesce(p_limit, 20), 1), 100)
    offset greatest(coalesce(p_offset, 0), 0);
end $$;

-- Commands ------------------------------------------------------------------------------------------------

create function public.site_save_setting(p_key text, p_value jsonb, p_version int) returns int
language plpgsql security definer set search_path = public as $$
declare
  next_version int;
begin
  if not public.has_action('site.settings') then
    raise exception 'forbidden';
  end if;
  if p_value is null or jsonb_typeof(p_value) <> 'object' then
    raise exception 'setting_invalid';
  end if;

  update public.site_settings
     set value = p_value, version = version + 1, updated_at = now(), updated_by = auth.uid()
   where key = p_key and version = p_version
  returning version into next_version;

  if not found then
    if exists (select 1 from public.site_settings where key = p_key) then
      raise exception 'version_conflict';
    end if;
    raise exception 'setting_not_found';
  end if;
  return next_version;
end $$;

-- Freezes the working copy as a new release. p_draft_hash is the hash the person reviewed (site_overview).
create function public.site_publish(p_draft_hash text, p_note text) returns int
language plpgsql security definer set search_path = public as $$
declare
  latest public.site_releases;
  draft  jsonb;
  created int;
begin
  if not public.has_action('site.publish') then
    raise exception 'forbidden';
  end if;
  -- One publication at a time.
  perform pg_advisory_xact_lock(hashtext('site_publish'));

  draft := public.site_draft_snapshot();
  if md5(draft::text) is distinct from p_draft_hash then
    raise exception 'draft_changed';
  end if;
  latest := public.site_latest_release();
  if latest.id is not null and latest.snapshot = draft then
    raise exception 'nothing_to_publish';
  end if;

  insert into public.site_releases (snapshot, changed, note)
  values (draft, public.site_snapshot_changes(latest.snapshot, draft), nullif(btrim(p_note), ''))
  returning number into created;
  return created;
end $$;

-- Publishes an earlier snapshot again as a new release, and brings the working copy back to it.
create function public.site_revert(p_release uuid, p_note text) returns int
language plpgsql security definer set search_path = public as $$
declare
  source public.site_releases;
  latest public.site_releases;
  created int;
begin
  if not public.has_action('site.publish') then
    raise exception 'forbidden';
  end if;
  perform pg_advisory_xact_lock(hashtext('site_publish'));

  select * into source from public.site_releases where id = p_release;
  if not found then
    raise exception 'release_not_found';
  end if;
  latest := public.site_latest_release();
  if latest.snapshot = source.snapshot then
    raise exception 'release_is_current';
  end if;

  insert into public.site_releases (snapshot, changed, note, source_release_id)
  values (source.snapshot, public.site_snapshot_changes(latest.snapshot, source.snapshot),
          nullif(btrim(p_note), ''), source.id)
  returning number into created;

  -- The working copy follows, so the next "Publicar" does not bring back what was just reverted.
  update public.site_settings s
     set value = source.snapshot -> 'settings' -> s.key, version = s.version + 1,
         updated_at = now(), updated_by = auth.uid()
   where source.snapshot -> 'settings' ? s.key
     and s.value is distinct from source.snapshot -> 'settings' -> s.key;

  return created;
end $$;

-- Public read ---------------------------------------------------------------------------------------------

-- The only thing the public site may read: the latest release (or null before the first publication).
create function public.site_published_content() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('number', r.number, 'publishedAt', r.published_at, 'content', r.snapshot)
    from public.site_releases r
   order by r.number desc
   limit 1
$$;

-- Internal helpers: only other functions call them.
revoke all on function public.site_draft_snapshot() from public, anon, authenticated;
revoke all on function public.site_latest_release() from public, anon, authenticated;

revoke all on function public.site_overview() from public, anon;
revoke all on function public.site_releases_list(int, int) from public, anon;
revoke all on function public.site_save_setting(text, jsonb, int) from public, anon;
revoke all on function public.site_publish(text, text) from public, anon;
revoke all on function public.site_revert(uuid, text) from public, anon;
grant execute on function public.site_overview() to authenticated;
grant execute on function public.site_releases_list(int, int) to authenticated;
grant execute on function public.site_save_setting(text, jsonb, int) to authenticated;
grant execute on function public.site_publish(text, text) to authenticated;
grant execute on function public.site_revert(uuid, text) to authenticated;

revoke all on function public.site_published_content() from public;
grant execute on function public.site_published_content() to anon, authenticated;
