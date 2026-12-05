-- Site (CMS), phase 6: extensions. See docs/espacos/cms-site.md, section 16. Still without touching the public site: everything
-- here is backoffice and published content, ready for the integration step.
--
--   * New pages made of generic blocks (text, image and text, gallery, invitation, questions, upcoming fairs), each with
--     its own address, title and SEO. They go to the release under `customPages` when marked «no site».
--   * Upcoming fairs from the ERP: an edition of the fair agenda is marked «visível no site» with a public place and
--     note; only confirmed editions that have not ended go to the release, and never costs or results.
--   * Scheduled publications: a release can start being public at a later time (`live_from`). The public read returns
--     the newest release already live, so no job has to run at that time. One scheduled release at a time; it can be
--     cancelled until it goes live.
--   * Custom print requests: what the future form of the site sends, kept for the team (`site.requests`), who can
--     answer it and turn it into a customer of the ERP. The public function exists; the form does not yet.
--   * Languages in the address: an option of the languages group (the sitemap lists /pt, /en… with hreflang).
--
-- Error codes raised by the functions (mapped to Portuguese in the app):
--   forbidden, page_not_found, page_invalid, page_slug_taken, page_limit, block_not_found, block_invalid, block_limit,
--   fair_not_found, fair_listing_invalid, schedule_pending, schedule_invalid, schedule_not_found, request_not_found, request_invalid,
--   too_many_requests, version_conflict.

insert into public.actions (key, module, description, admin_only, requires) values
  ('site.requests', 'site', 'Ver e tratar os pedidos de print personalizado enviados pelo site', false, '{site.view}');

-- Pages made of generic blocks ------------------------------------------------------------------------------

alter table public.site_pages drop constraint site_pages_key_check;
alter table public.site_pages
  add column kind       text not null default 'fixed' check (kind in ('fixed', 'custom')),
  -- Address of a new page (/slug). Fixed pages have theirs in the code.
  add column slug       text unique
             check (slug is null or (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) between 2 and 60
                                     and slug not in ('catalog', 'admin', 's', 'api', 'assets', 'robots', 'sitemap',
                                                      'pt', 'en', 'es'))),
  add column title      jsonb check (title is null or public.site_is_translatable(title, 80)),
  -- A new page only goes to the site when marked; fixed pages are always there.
  add column published  boolean not null default false,
  add column created_at timestamptz not null default now();

alter table public.site_pages add constraint site_pages_shape_check check (
  (kind = 'fixed' and key in ('home', 'catalog') and slug is null)
  or (kind = 'custom' and key not in ('home', 'catalog') and slug is not null and title is not null));

-- Fixed pages keep one block per section; new pages may repeat a generic block.
alter table public.site_blocks drop constraint site_blocks_page_key_type_key;
create unique index site_blocks_fixed_type_uniq on public.site_blocks (page_key, type)
  where page_key in ('home', 'catalog');
alter table public.site_blocks drop constraint site_blocks_type_check;
alter table public.site_blocks add constraint site_blocks_type_check check (
  (page_key = 'home' and type in ('hero', 'manifesto', 'paths', 'collections', 'custom', 'markets', 'values',
                                  'story', 'quote', 'finalCta'))
  or (page_key = 'catalog' and type in ('catalogHeader', 'catalogCustom'))
  or (page_key not in ('home', 'catalog')
      and type in ('textSection', 'imageText', 'gallery', 'invite', 'faq', 'fairs')));

-- Addresses that belong to the site cannot be redirected (now including the new pages).
create or replace function public.site_redirect_reserved(p_path text) returns boolean
language sql stable set search_path = public as $$
  select p_path in ('/', '/catalog', '/sitemap.xml', '/robots.txt')
      or p_path like '/admin%' or p_path like '/s/%' or p_path like '/\_%'
      or exists (select 1 from public.site_pages p where p.slug is not null and '/' || p.slug = p_path)
$$;

create function public.site_create_page(p_slug text, p_title jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare
  created text := gen_random_uuid()::text;
begin
  if not public.has_action('site.edit') then
    raise exception 'forbidden';
  end if;
  if (select count(*) from public.site_pages where kind = 'custom') >= 30 then
    raise exception 'page_limit';
  end if;
  if exists (select 1 from public.site_pages where slug = p_slug)
     or exists (select 1 from public.site_redirects where from_path = '/' || p_slug) then
    raise exception 'page_slug_taken';
  end if;
  insert into public.site_pages (key, kind, slug, title)
  values (created, 'custom', p_slug, p_title);
  return created;
exception
  when check_violation then
    raise exception 'page_invalid';
end $$;

-- Address, title, SEO and whether a new page is on the site (from the next publication).
create function public.site_save_page(
  p_page text, p_slug text, p_title jsonb, p_seo jsonb, p_published boolean, p_version int
) returns int
language plpgsql security definer set search_path = public as $$
declare
  next_version int;
begin
  if not public.has_action('site.edit') then
    raise exception 'forbidden';
  end if;
  if exists (select 1 from public.site_pages where slug = p_slug and key <> p_page)
     or exists (select 1 from public.site_redirects where from_path = '/' || p_slug) then
    raise exception 'page_slug_taken';
  end if;
  update public.site_pages
     set slug = p_slug, title = p_title, seo = p_seo, published = p_published,
         version = version + 1, updated_at = now(), updated_by = auth.uid()
   where key = p_page and kind = 'custom' and version = p_version
  returning version into next_version;
  if not found then
    if exists (select 1 from public.site_pages where key = p_page and kind = 'custom') then
      raise exception 'version_conflict';
    end if;
    raise exception 'page_not_found';
  end if;
  return next_version;
exception
  when check_violation then
    raise exception 'page_invalid';
end $$;

-- Deletes a new page from the working copy; if it is on the site it leaves at the next publication.
create function public.site_delete_page(p_page text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.has_action('site.edit') then
    raise exception 'forbidden';
  end if;
  if not exists (select 1 from public.site_pages where key = p_page and kind = 'custom') then
    raise exception 'page_not_found';
  end if;
  delete from public.site_blocks where page_key = p_page;
  delete from public.site_pages where key = p_page;
end $$;

-- Adds a generic block at the end of a new page. Its content is checked by the app before it is saved.
create function public.site_add_block(p_page text, p_type text, p_content jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  created uuid;
begin
  if not public.has_action('site.edit') then
    raise exception 'forbidden';
  end if;
  if not exists (select 1 from public.site_pages where key = p_page and kind = 'custom') then
    raise exception 'page_not_found';
  end if;
  if (select count(*) from public.site_blocks where page_key = p_page) >= 20 then
    raise exception 'block_limit';
  end if;
  if p_content is null or jsonb_typeof(p_content) <> 'object' then
    raise exception 'block_invalid';
  end if;
  insert into public.site_blocks (page_key, type, content, sort_order)
  values (p_page, p_type, p_content,
          coalesce((select max(sort_order) from public.site_blocks where page_key = p_page), 0) + 1)
  returning id into created;
  return created;
exception
  when check_violation then
    raise exception 'block_invalid';
end $$;

-- Only blocks of new pages can be deleted (the fixed pages keep every section; they can be hidden).
create function public.site_delete_block(p_block uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.has_action('site.edit') then
    raise exception 'forbidden';
  end if;
  delete from public.site_blocks b
   using public.site_pages p
   where b.id = p_block and p.key = b.page_key and p.kind = 'custom';
  if not found then
    raise exception 'block_not_found';
  end if;
end $$;

-- Upcoming fairs ------------------------------------------------------------------------------------------

create table public.site_fair_listings (
  fair_id    uuid primary key references public.fairs (id) on delete cascade,
  published  boolean not null default false,
  -- What the site shows as the place (e.g. «Porto · Mercado do Bolhão»); empty = the venue of the ERP.
  place      text check (place is null or char_length(place) <= 120),
  -- A short line per language («Banca 12, junto à entrada»), optional.
  note       jsonb not null default '{"pt": "", "en": "", "es": ""}' check (public.site_is_translatable(note, 160)),
  version    int not null default 1,
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid()
);

alter table public.site_fair_listings enable row level security;
create policy "read site fair listings" on public.site_fair_listings
  for select using (public.has_action('site.view') and public.has_action('fairs.view'));

-- Editions that can be on the site: confirmed and not ended. Only public fields; never costs, notes or results.
create function public.site_fairs_resolved() returns table (
  fair_id uuid, name text, edition text, starts_on date, ends_on date, status text, venue text,
  published boolean, place text, note jsonb, version int, eligible boolean
)
language sql stable security definer set search_path = public as $$
  select f.id, f.name, f.edition, f.starts_on, f.ends_on, f.status, f.venue_name,
         coalesce(l.published, false), l.place, coalesce(l.note, '{"pt": "", "en": "", "es": ""}'::jsonb),
         coalesce(l.version, 0),
         f.status = 'confirmed' and f.starts_on is not null and coalesce(f.ends_on, f.starts_on) >= current_date
    from public.fairs f
    left join public.site_fair_listings l on l.fair_id = f.id
$$;

-- The fair agenda as the Site space sees it: editions not ended yet, and those already marked.
create function public.site_fairs_list() returns table (
  fair_id uuid, name text, edition text, starts_on date, ends_on date, status text, venue text,
  published boolean, place text, note jsonb, version int, eligible boolean
)
language plpgsql stable security definer set search_path = public as $$
begin
  if not (public.has_action('site.view') and public.has_action('fairs.view')) then
    raise exception 'forbidden';
  end if;
  return query
    select * from public.site_fairs_resolved() r
     where r.published or (r.starts_on is not null and coalesce(r.ends_on, r.starts_on) >= current_date
                           and r.status in ('evaluating', 'applied', 'confirmed'))
     order by r.starts_on nulls last, r.name;
end $$;

create function public.site_save_fair_listing(
  p_fair uuid, p_published boolean, p_place text, p_note jsonb, p_version int
) returns int
language plpgsql security definer set search_path = public as $$
declare
  next_version int;
begin
  if not (public.has_action('site.edit') and public.has_action('fairs.view')) then
    raise exception 'forbidden';
  end if;
  if not exists (select 1 from public.fairs where id = p_fair) then
    raise exception 'fair_not_found';
  end if;
  if p_version = 0 then
    insert into public.site_fair_listings (fair_id, published, place, note)
    values (p_fair, p_published, nullif(btrim(p_place), ''), p_note)
    on conflict (fair_id) do nothing
    returning version into next_version;
  else
    update public.site_fair_listings
       set published = p_published, place = nullif(btrim(p_place), ''), note = p_note,
           version = version + 1, updated_at = now(), updated_by = auth.uid()
     where fair_id = p_fair and version = p_version
    returning version into next_version;
  end if;
  if next_version is null then
    raise exception 'version_conflict';
  end if;
  return next_version;
exception
  when check_violation then
    raise exception 'fair_listing_invalid';
end $$;

-- Snapshot, changes and media ---------------------------------------------------------------------------

create or replace function public.site_draft_snapshot() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'format', 5,
    'settings', coalesce((select jsonb_object_agg(key, value) from public.site_settings), '{}'::jsonb),
    'pages', jsonb_build_object('home', public.site_page_snapshot('home'),
                                'catalog', public.site_page_snapshot('catalog')),
    'customPages', coalesce((
      select jsonb_agg(jsonb_build_object('key', p.key, 'slug', p.slug, 'title', p.title)
                       || public.site_page_snapshot(p.key) order by p.slug)
        from public.site_pages p where p.kind = 'custom' and p.published), '[]'::jsonb),
    'fairs', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', f.fair_id, 'name', concat_ws(' · ', f.name, f.edition), 'startsOn', f.starts_on,
               'endsOn', coalesce(f.ends_on, f.starts_on), 'place', coalesce(f.place, f.venue, ''), 'note', f.note)
               order by f.starts_on, f.name)
        from public.site_fairs_resolved() f where f.published and f.eligible), '[]'::jsonb),
    'redirects', coalesce((select jsonb_agg(jsonb_build_object('from', r.from_path, 'to', r.to_target,
                                                               'status', r.status_code) order by r.from_path)
                             from public.site_redirects r), '[]'::jsonb),
    'showcase', jsonb_build_object(
      'collections', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'id', c.collection_id, 'slug', c.slug, 'name', c.name, 'launchDate', c.launch_date,
                 'featured', c.featured, 'sortOrder', c.sort_order, 'accent', c.accent,
                 'description', c.description,
                 'cover', case when c.cover_version_id is null then null else jsonb_build_object(
                   'versionId', c.cover_version_id, 'width', c.cover_width, 'height', c.cover_height) end)
                 order by c.sort_order, c.name, c.collection_id)
          from public.site_collections_resolved() c
         where c.published and c.status = 'active'), '[]'::jsonb),
      'products', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'id', p.product_id, 'artCode', p.art_code, 'offer', p.offer,
                 'collectionId', case when p.collection_on_site then p.collection_id end,
                 'featured', p.featured, 'sortOrder', p.sort_order,
                 'title', p.title, 'text', p.text, 'alt', p.alt,
                 'image', case when p.image_version_id is null then null else jsonb_build_object(
                   'versionId', p.image_version_id, 'width', p.image_width, 'height', p.image_height) end,
                 'price', case when p.show_price and p.price_cents is not null
                               then jsonb_build_object('fromCents', p.price_cents) end)
                 order by case when p.collection_on_site then p.collection_sort end nulls last,
                          p.sort_order, p.name, p.product_id)
          from public.site_products_resolved() p
         where p.published and p.status = 'active'), '[]'::jsonb)))
$$;

create or replace function public.site_snapshot_changes(p_old jsonb, p_new jsonb) returns text[]
language sql immutable set search_path = public as $$
  select coalesce(array_agg(k order by k), '{}')
    from (
      select 'settings.' || s.k as k, p_old -> 'settings' -> s.k as o, p_new -> 'settings' -> s.k as n
        from (select jsonb_object_keys(coalesce(p_old -> 'settings', '{}'::jsonb)) as k
              union
              select jsonb_object_keys(coalesce(p_new -> 'settings', '{}'::jsonb))) s
      union all
      select 'showcase.' || s.k, coalesce(p_old -> 'showcase' -> s.k, '[]'::jsonb),
             coalesce(p_new -> 'showcase' -> s.k, '[]'::jsonb)
        from unnest(array['collections', 'products']) s(k)
      union all
      select 'pages.' || s.k, p_old -> 'pages' -> s.k, p_new -> 'pages' -> s.k
        from unnest(array['home', 'catalog']) s(k)
      union all
      select 'pages.custom', coalesce(p_old -> 'customPages', '[]'::jsonb), coalesce(p_new -> 'customPages', '[]'::jsonb)
      union all
      select 'fairs', coalesce(p_old -> 'fairs', '[]'::jsonb), coalesce(p_new -> 'fairs', '[]'::jsonb)
      union all
      select 'redirects', coalesce(p_old -> 'redirects', '[]'::jsonb), coalesce(p_new -> 'redirects', '[]'::jsonb)
    ) x
   where x.o is distinct from x.n
$$;

-- Scheduled publications ----------------------------------------------------------------------------------

alter table public.site_releases
  add column live_from    timestamptz not null default now(),
  add column cancelled_at timestamptz,
  add column cancelled_by uuid;
create index site_releases_live_idx on public.site_releases (live_from desc) where cancelled_at is null;

-- The newest release that counts (scheduled included, cancelled ones never): what the working copy is compared to.
create or replace function public.site_latest_release() returns public.site_releases
language sql stable security definer set search_path = public as $$
  select * from public.site_releases where cancelled_at is null order by number desc limit 1
$$;

-- The release the site shows now: the newest one already live.
create function public.site_live_release() returns public.site_releases
language sql stable security definer set search_path = public as $$
  select * from public.site_releases where cancelled_at is null and live_from <= now() order by number desc limit 1
$$;

create function public.site_pending_schedule() returns public.site_releases
language sql stable security definer set search_path = public as $$
  select * from public.site_releases where cancelled_at is null and live_from > now() order by number desc limit 1
$$;

create or replace function public.site_published_content() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('number', r.number, 'publishedAt', r.live_from, 'content', r.snapshot)
    from public.site_releases r
   where r.cancelled_at is null and r.live_from <= now()
   order by r.number desc
   limit 1
$$;

-- Releases stay immutable; the exceptions are the image map set by site_revert while the release is created, and
-- cancelling a release that is not live yet.
create or replace function public.site_releases_immutable() returns trigger
language plpgsql as $$
begin
  if tg_op = 'UPDATE' and current_setting('site.release_media', true) = 'on'
     and (new.snapshot - 'media') = (old.snapshot - 'media')
     and (new.id, new.number, new.changed, new.note, new.source_release_id, new.published_at, new.published_by,
          new.live_from, new.cancelled_at)
         is not distinct from
         (old.id, old.number, old.changed, old.note, old.source_release_id, old.published_at, old.published_by,
          old.live_from, old.cancelled_at) then
    return new;
  end if;
  if tg_op = 'UPDATE' and current_setting('site.release_cancel', true) = 'on'
     and old.cancelled_at is null and old.live_from > now() and new.cancelled_at is not null
     and new.snapshot = old.snapshot
     and (new.id, new.number, new.changed, new.note, new.source_release_id, new.published_at, new.published_by,
          new.live_from)
         is not distinct from
         (old.id, old.number, old.changed, old.note, old.source_release_id, old.published_at, old.published_by,
          old.live_from) then
    return new;
  end if;
  raise exception 'forbidden';
end $$;

-- Publishing now takes an optional start (null = now). Nothing is published while another one is scheduled.
drop function public.site_publish(text, text);
create function public.site_publish(p_draft_hash text, p_note text, p_live_from timestamptz default null) returns int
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

  if (public.site_pending_schedule()).id is not null then
    raise exception 'schedule_pending';
  end if;
  if p_live_from is not null
     and (p_live_from < now() + interval '5 minutes' or p_live_from > now() + interval '90 days') then
    raise exception 'schedule_invalid';
  end if;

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

  insert into public.site_releases (snapshot, changed, note, live_from)
  values (draft || jsonb_build_object('media', public.site_media_map(refs)),
          public.site_snapshot_changes(latest.snapshot, draft), nullif(btrim(p_note), ''),
          coalesce(p_live_from, now()))
  returning number into created;
  return created;
end $$;

-- Cancels the scheduled release before it goes live. The working copy keeps the changes, to publish later.
create function public.site_cancel_schedule(p_release uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.has_action('site.publish') then
    raise exception 'forbidden';
  end if;
  perform pg_advisory_xact_lock(hashtext('site_publish'));
  perform set_config('site.release_cancel', 'on', true);
  update public.site_releases
     set cancelled_at = now(), cancelled_by = auth.uid()
   where id = p_release and cancelled_at is null and live_from > now();
  perform set_config('site.release_cancel', 'off', true);
  if not found then
    raise exception 'schedule_not_found';
  end if;
  perform public.resolve_notifications('site_release', p_release, 'site.published');
end $$;

drop function public.site_releases_list(int, int);
create function public.site_releases_list(p_limit int, p_offset int) returns table (
  id                uuid,
  number            int,
  changed           text[],
  note              text,
  published_at      timestamptz,
  published_by_name text,
  source_number     int,
  live_from         timestamptz,
  cancelled_at      timestamptz,
  is_live           boolean,
  total             int
)
language plpgsql stable security definer set search_path = public as $$
declare
  live uuid := (public.site_live_release()).id;
begin
  if not public.has_action('site.view') then
    raise exception 'forbidden';
  end if;
  return query
    select r.id, r.number, r.changed, r.note, r.published_at, nullif(p.name, ''), s.number,
           r.live_from, r.cancelled_at, r.id = live, (count(*) over ())::int
      from public.site_releases r
      left join public.profiles p on p.id = r.published_by
      left join public.site_releases s on s.id = r.source_release_id
     order by r.number desc
     limit least(greatest(coalesce(p_limit, 20), 1), 100)
    offset greatest(coalesce(p_offset, 0), 0);
end $$;

-- What is scheduled (at most one), for the overview and the publish dialog.
create function public.site_schedule() returns table (id uuid, number int, live_from timestamptz, note text)
language plpgsql stable security definer set search_path = public as $$
declare
  r public.site_releases := public.site_pending_schedule();
begin
  if not public.has_action('site.view') then
    raise exception 'forbidden';
  end if;
  if r.id is not null then
    id := r.id;
    number := r.number;
    live_from := r.live_from;
    note := r.note;
    return next;
  end if;
end $$;

-- An image cannot leave the public space while the live release, a scheduled one or the working copy uses it.
create or replace function public.site_revoke_media(p_version uuid) returns text[]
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
     or p_version = any (public.site_snapshot_media((public.site_latest_release()).snapshot))
     or p_version = any (public.site_snapshot_media((public.site_live_release()).snapshot)) then
    raise exception 'media_in_use_on_site';
  end if;
  update public.site_media_publications
     set status = 'revoked', revoked_at = now(), revoked_by = auth.uid()
   where version_id = p_version;
  return array[m.small_key, m.large_key];
end $$;

-- Reverting also brings back the new pages and the fairs of the release (and waits for no scheduled one).
create or replace function public.site_revert(p_release uuid, p_note text) returns int
language plpgsql security definer set search_path = public as $$
declare
  created int;
  restored public.site_releases;
  refs uuid[];
  item jsonb;
begin
  if not public.has_action('site.publish') then
    raise exception 'forbidden';
  end if;
  perform pg_advisory_xact_lock(hashtext('site_publish'));
  if (public.site_pending_schedule()).id is not null then
    raise exception 'schedule_pending';
  end if;
  created := public.site_revert_content(p_release, p_note);
  select * into restored from public.site_releases where number = created;

  -- New pages: those of the release come back as they were; the others stay in the working copy, off the site.
  if restored.snapshot ? 'customPages' then
    update public.site_pages p
       set published = false, version = p.version + 1, updated_at = now(), updated_by = auth.uid()
     where p.kind = 'custom' and p.published
       and not exists (select 1 from jsonb_array_elements(restored.snapshot -> 'customPages') x
                        where x ->> 'key' = p.key);
    for item in select value from jsonb_array_elements(restored.snapshot -> 'customPages') loop
      if exists (select 1 from public.site_pages where slug = item ->> 'slug' and key <> item ->> 'key') then
        raise exception 'page_slug_taken';
      end if;
      insert into public.site_pages (key, kind, slug, title, seo, published, updated_by)
      values (item ->> 'key', 'custom', item ->> 'slug', item -> 'title', item -> 'seo', true, auth.uid())
      on conflict (key) do update
         set slug = excluded.slug, title = excluded.title, seo = excluded.seo, published = true,
             version = site_pages.version + 1, updated_at = now(), updated_by = auth.uid();
      delete from public.site_blocks where page_key = item ->> 'key';
      insert into public.site_blocks (page_key, type, content, visible, sort_order, updated_by)
      select item ->> 'key', b.value ->> 'type', b.value -> 'content', true, b.ord, auth.uid()
        from jsonb_array_elements(item -> 'blocks') with ordinality b(value, ord);
    end loop;
  end if;

  -- Fairs: exactly those of the release are marked (editions deleted from the ERP since are left out).
  if restored.snapshot ? 'fairs' then
    update public.site_fair_listings l
       set published = false, version = l.version + 1, updated_at = now(), updated_by = auth.uid()
     where l.published
       and not exists (select 1 from jsonb_array_elements(restored.snapshot -> 'fairs') x
                        where (x ->> 'id')::uuid = l.fair_id);
    insert into public.site_fair_listings (fair_id, published, place, note, updated_by)
    select (x ->> 'id')::uuid, true, nullif(x ->> 'place', ''), x -> 'note', auth.uid()
      from jsonb_array_elements(restored.snapshot -> 'fairs') x
     where exists (select 1 from public.fairs f where f.id = (x ->> 'id')::uuid)
    on conflict (fair_id) do update
       set published = true, place = excluded.place, note = excluded.note,
           version = site_fair_listings.version + 1, updated_at = now(), updated_by = auth.uid();
  end if;

  refs := public.site_snapshot_media(restored.snapshot - 'media');
  if exists (select 1 from unnest(refs) r
              where not exists (select 1 from public.site_media_publications m
                                 where m.version_id = r and m.status = 'active')) then
    raise exception 'media_not_published';
  end if;

  perform set_config('site.release_media', 'on', true);
  update public.site_releases
     set snapshot = (snapshot - 'media') || jsonb_build_object('media', public.site_media_map(refs))
   where id = restored.id;
  perform set_config('site.release_media', 'off', true);
  return created;
end $$;

-- A scheduled release announces itself as scheduled.
create or replace function public.site_notify_published() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  author text;
  shown uuid[];
begin
  select nullif(name, '') into author from public.profiles where id = new.published_by;
  perform public.notify_users(
    'site.published',
    case when new.live_from > now() + interval '1 minute'
           then 'Publicação agendada: versão nº ' || new.number || ' entra no ar em '
                || to_char(new.live_from at time zone 'Europe/Lisbon', 'DD/MM "às" HH24:MI')
         when new.source_release_id is null then 'Site publicado: versão nº ' || new.number
         else 'Site restaurado: versão nº ' || new.number end,
    concat_ws(' · ', coalesce(author, 'Alguém da equipe'), nullif(new.note, '')),
    '/admin/site/publications',
    'site_release', new.id, 'site.published:' || new.id);

  shown := array(
    select (x ->> 'id')::uuid
      from jsonb_array_elements(coalesce(new.snapshot -> 'showcase' -> 'collections', '[]'::jsonb)
                                || coalesce(new.snapshot -> 'showcase' -> 'products', '[]'::jsonb)) x);
  update public.notifications
     set status = 'resolved'
   where kind = 'site.leaving' and status = 'active' and not (ref_id = any (shown));
  return new;
end $$;

-- Custom print requests -----------------------------------------------------------------------------------

create table public.site_custom_requests (
  id            uuid primary key default gen_random_uuid(),
  number        int generated always as identity unique,
  name          text not null check (name = btrim(name) and char_length(name) between 2 and 120),
  email         text check (email is null or (char_length(email) <= 254
                                              and email ~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$')),
  phone         text check (phone is null or phone ~ '^\+?[0-9 ()./-]{6,25}$'),
  language      text not null default 'pt' check (language in ('pt', 'en', 'es')),
  message       text not null check (char_length(btrim(message)) between 10 and 2000),
  -- A print of the catalog the person mentioned (art code or title), optional.
  print_ref     text check (print_ref is null or char_length(print_ref) <= 120),
  status        text not null default 'new' check (status in ('new', 'contacted', 'converted', 'discarded')),
  internal_note text check (internal_note is null or char_length(internal_note) <= 1000),
  customer_id   uuid references public.customers (id) on delete set null,
  created_at    timestamptz not null default now(),
  handled_at    timestamptz,
  handled_by    uuid,
  version       int not null default 1,
  constraint site_custom_requests_contact check (email is not null or phone is not null)
);
create index site_custom_requests_status_idx on public.site_custom_requests (status, created_at desc);

alter table public.site_custom_requests enable row level security;
create policy "read site custom requests" on public.site_custom_requests
  for select using (public.has_action('site.requests'));

insert into public.notification_kinds (kind, title, required_action, severity, default_lead_days, schedulable, available)
values ('site.custom_request', 'Novo pedido de personalizado pelo site', 'site.requests', 'info', null, false, true);

-- What the form of the site will call (granted to anon). The consent is required; `p_website` is a field people
-- never see: when filled, the request is a robot's and is dropped without saying so. A few requests per contact
-- per hour, and a ceiling for the whole site, keep the inbox usable.
create function public.site_submit_custom_request(
  p_name text, p_email text, p_phone text, p_language text, p_message text, p_print text,
  p_consent boolean, p_website text
) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_email text := nullif(lower(btrim(p_email)), '');
  v_phone text := nullif(btrim(p_phone), '');
  created int;
begin
  if coalesce(btrim(p_website), '') <> '' then
    return 0;
  end if;
  if not coalesce(p_consent, false) or (v_email is null and v_phone is null) then
    raise exception 'request_invalid';
  end if;
  if (select count(*) from public.site_custom_requests
       where created_at > now() - interval '1 hour'
         and ((v_email is not null and email = v_email) or (v_phone is not null and phone = v_phone))) >= 3
     or (select count(*) from public.site_custom_requests where created_at > now() - interval '1 hour') >= 60 then
    raise exception 'too_many_requests';
  end if;
  insert into public.site_custom_requests (name, email, phone, language, message, print_ref)
  values (btrim(p_name), v_email, v_phone, coalesce(p_language, 'pt'), btrim(p_message),
          nullif(btrim(p_print), ''))
  returning number into created;
  return created;
exception
  when check_violation or not_null_violation then
    raise exception 'request_invalid';
end $$;

create function public.site_notify_custom_request() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.notify_users(
    'site.custom_request',
    'Pedido de personalizado nº ' || new.number || ' de ' || new.name,
    left(new.message, 140),
    '/admin/site/requests?request=' || new.id,
    'site_custom_request', new.id, 'site.custom_request:' || new.id);
  return new;
end $$;

create trigger site_custom_requests_notify
  after insert on public.site_custom_requests
  for each row execute function public.site_notify_custom_request();

create function public.site_update_custom_request(p_id uuid, p_status text, p_note text, p_version int) returns int
language plpgsql security definer set search_path = public as $$
declare
  next_version int;
begin
  if not public.has_action('site.requests') then
    raise exception 'forbidden';
  end if;
  update public.site_custom_requests
     set status = p_status, internal_note = nullif(btrim(p_note), ''), version = version + 1,
         handled_at = case when p_status = 'new' then null else now() end,
         handled_by = case when p_status = 'new' then null else auth.uid() end
   where id = p_id and version = p_version
  returning version into next_version;
  if not found then
    if exists (select 1 from public.site_custom_requests where id = p_id) then
      raise exception 'version_conflict';
    end if;
    raise exception 'request_not_found';
  end if;
  if p_status <> 'new' then
    perform public.resolve_notifications('site_custom_request', p_id, 'site.custom_request');
  end if;
  return next_version;
exception
  when check_violation then
    raise exception 'request_invalid';
end $$;

-- Links the request to a customer: the one with the same e-mail or phone, or a new one (source «Site»).
create function public.site_convert_custom_request(p_id uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  r public.site_custom_requests;
  found_customer uuid;
begin
  if not (public.has_action('site.requests') and public.has_action('customers.create')) then
    raise exception 'forbidden';
  end if;
  select * into r from public.site_custom_requests where id = p_id for update;
  if not found then
    raise exception 'request_not_found';
  end if;
  if r.customer_id is not null then
    return r.customer_id;
  end if;
  select c.id into found_customer
    from public.customers c
   where c.status = 'active'
     and ((r.email is not null and c.email_norm = lower(r.email))
          or (r.phone is not null and c.phone_norm = nullif(regexp_replace(r.phone, '[^0-9]', '', 'g'), '')))
   order by c.created_at
   limit 1;
  if found_customer is null then
    insert into public.customers (name, email, phone, source_id, source_ref, notes, created_by, updated_by)
    values (r.name, r.email, r.phone,
            (select id from public.customer_sources where lower(name) = 'site' limit 1),
            'Pedido de personalizado nº ' || r.number,
            left('Pedido pelo site: ' || r.message, 2000), auth.uid(), auth.uid())
    returning id into found_customer;
  end if;
  update public.site_custom_requests
     set customer_id = found_customer, status = 'converted', handled_at = now(), handled_by = auth.uid(),
         version = version + 1
   where id = p_id;
  perform public.resolve_notifications('site_custom_request', p_id, 'site.custom_request');
  return found_customer;
end $$;

create function public.site_custom_requests_page(p_status text, p_limit int, p_offset int) returns table (
  id uuid, number int, name text, email text, phone text, language text, message text, print_ref text,
  status text, internal_note text, customer_id uuid, customer_name text, created_at timestamptz,
  handled_at timestamptz, handled_by_name text, version int, total int
)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.has_action('site.requests') then
    raise exception 'forbidden';
  end if;
  return query
    select r.id, r.number, r.name, r.email, r.phone, r.language, r.message, r.print_ref, r.status,
           r.internal_note, r.customer_id, c.name, r.created_at, r.handled_at, nullif(p.name, ''), r.version,
           (count(*) over ())::int
      from public.site_custom_requests r
      left join public.customers c on c.id = r.customer_id
      left join public.profiles p on p.id = r.handled_by
     where p_status is null or r.status = p_status
     order by (r.status = 'new') desc, r.created_at desc
     limit least(greatest(coalesce(p_limit, 20), 1), 100)
    offset greatest(coalesce(p_offset, 0), 0);
end $$;

-- Languages in the address ------------------------------------------------------------------------------------

update public.site_settings
   set value = value || '{"inUrl": false}'::jsonb
 where key = 'languages' and not (value ? 'inUrl');

-- Grants --------------------------------------------------------------------------------------------------

revoke all on function public.site_fairs_resolved() from public, anon, authenticated;
revoke all on function public.site_live_release() from public, anon, authenticated;
revoke all on function public.site_pending_schedule() from public, anon, authenticated;
revoke all on function public.site_redirect_reserved(text) from public, anon, authenticated;

revoke all on function public.site_create_page(text, jsonb) from public, anon;
revoke all on function public.site_save_page(text, text, jsonb, jsonb, boolean, int) from public, anon;
revoke all on function public.site_delete_page(text) from public, anon;
revoke all on function public.site_add_block(text, text, jsonb) from public, anon;
revoke all on function public.site_delete_block(uuid) from public, anon;
revoke all on function public.site_fairs_list() from public, anon;
revoke all on function public.site_save_fair_listing(uuid, boolean, text, jsonb, int) from public, anon;
revoke all on function public.site_publish(text, text, timestamptz) from public, anon;
revoke all on function public.site_cancel_schedule(uuid) from public, anon;
revoke all on function public.site_releases_list(int, int) from public, anon;
revoke all on function public.site_schedule() from public, anon;
revoke all on function public.site_update_custom_request(uuid, text, text, int) from public, anon;
revoke all on function public.site_convert_custom_request(uuid) from public, anon;
revoke all on function public.site_custom_requests_page(text, int, int) from public, anon;
grant execute on function public.site_create_page(text, jsonb) to authenticated;
grant execute on function public.site_save_page(text, text, jsonb, jsonb, boolean, int) to authenticated;
grant execute on function public.site_delete_page(text) to authenticated;
grant execute on function public.site_add_block(text, text, jsonb) to authenticated;
grant execute on function public.site_delete_block(uuid) to authenticated;
grant execute on function public.site_fairs_list() to authenticated;
grant execute on function public.site_save_fair_listing(uuid, boolean, text, jsonb, int) to authenticated;
grant execute on function public.site_publish(text, text, timestamptz) to authenticated;
grant execute on function public.site_cancel_schedule(uuid) to authenticated;
grant execute on function public.site_releases_list(int, int) to authenticated;
grant execute on function public.site_schedule() to authenticated;
grant execute on function public.site_update_custom_request(uuid, text, text, int) to authenticated;
grant execute on function public.site_convert_custom_request(uuid) to authenticated;
grant execute on function public.site_custom_requests_page(text, int, int) to authenticated;

-- The public form: anyone may send a request (validated and limited above).
revoke all on function public.site_submit_custom_request(text, text, text, text, text, text, boolean, text) from public;
grant execute on function public.site_submit_custom_request(text, text, text, text, text, text, boolean, text)
  to anon, authenticated;
