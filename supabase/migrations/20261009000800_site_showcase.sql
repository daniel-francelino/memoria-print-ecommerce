-- Site (CMS), phase 2: catalog showcase. See docs/espacos/cms-site.md, sections 5, 6.3, 7 and 16.
--
-- The ERP owns the facts (what exists, its status, its images, its prices); the showcase only says how and
-- whether each collection/product appears on the site. Nothing here goes to the site until "Publicar": the
-- showcase becomes part of the snapshot frozen by site_publish().
--
-- Error codes raised by the functions (mapped to Portuguese in the app):
--   forbidden, collection_not_found, product_not_found, listing_not_eligible, listing_image_invalid,
--   showcase_price_denied, version_conflict, listing_kind_invalid.
--
-- Rules kept by the database:
--   * Only ERP-active collections/products can be put on the site. Archiving in the ERP never edits the
--     showcase: the item is left out of the next snapshot (shown as «Sai na próxima publicação» until then).
--   * The site image of a product is one of its own gallery images; a collection cover is the ERP cover or an
--     image of one of its products. If that image leaves the gallery, the item is incomplete until replaced.
--   * Showing a price needs variants.view; the snapshot keeps the «from» price of the moment of publishing.
--   * Costs never enter the snapshot.

insert into public.actions (key, module, description, admin_only, requires) values
  ('site.catalog', 'site', 'Gerenciar a vitrine do catálogo no site: o que aparece, textos públicos, destaques e ordem',
   false, '{site.view,collections.view,products.view}');

-- Tables --------------------------------------------------------------------------------------------------

-- A text per language ({pt, en, es}), each at most p_max characters.
create function public.site_is_translatable(p jsonb, p_max int) returns boolean
language sql immutable set search_path = public as $$
  select jsonb_typeof(p) = 'object'
     and (select count(*) from jsonb_object_keys(p)) = 3
     and coalesce((select bool_and(jsonb_typeof(p -> l) = 'string' and char_length(p ->> l) <= p_max)
                     from unnest(array['pt', 'en', 'es']) l), false)
$$;

create table public.site_collection_listings (
  collection_id    uuid primary key references public.collections (id) on delete cascade,
  published        boolean not null default false,
  featured         boolean not null default false,
  sort_order       int not null default 0,
  accent           text check (accent is null or accent in ('terracota', 'azul', 'cacto', 'amarelo', 'argila')),
  -- Empty pt = the ERP description.
  description      jsonb not null default '{"pt": "", "en": "", "es": ""}'
                   check (public.site_is_translatable(description, 600)),
  -- Null = the ERP cover.
  cover_version_id uuid references public.media_versions (id) on delete set null,
  version          int not null default 1,
  updated_at       timestamptz not null default now(),
  updated_by       uuid default auth.uid()
);

create table public.site_product_listings (
  product_id       uuid primary key references public.products (id) on delete cascade,
  published        boolean not null default false,
  featured         boolean not null default false,
  sort_order       int not null default 0,
  -- Empty pt = the ERP name.
  title            jsonb not null default '{"pt": "", "en": "", "es": ""}'
                   check (public.site_is_translatable(title, 80)),
  text             jsonb not null default '{"pt": "", "en": "", "es": ""}'
                   check (public.site_is_translatable(text, 300)),
  -- Empty pt = the alternative text of the image in the ERP gallery.
  alt              jsonb not null default '{"pt": "", "en": "", "es": ""}'
                   check (public.site_is_translatable(alt, 200)),
  -- Null = the main image of the product.
  image_version_id uuid references public.media_versions (id) on delete set null,
  show_price       boolean not null default false,
  version          int not null default 1,
  updated_at       timestamptz not null default now(),
  updated_by       uuid default auth.uid()
);

alter table public.site_collection_listings enable row level security;
alter table public.site_product_listings enable row level security;

create policy "read collection listings" on public.site_collection_listings for select
  using (public.has_action('site.view'));
create policy "read product listings" on public.site_product_listings for select
  using (public.has_action('site.view'));

-- Resolution (internal: no permission checks; the callers check) -------------------------------------------

create function public.site_active_languages() returns text[]
language sql stable security definer set search_path = public as $$
  select array['pt'] || coalesce(array(
    select l from public.site_settings s, jsonb_array_elements_text(s.value -> 'active') l
     where s.key = 'languages' and l <> 'pt'), '{}')
$$;

-- Fields missing in the active languages, as «field.lang».
create function public.site_missing(p_field text, p jsonb, p_langs text[]) returns text[]
language sql immutable set search_path = public as $$
  select coalesce(array_agg(p_field || '.' || l order by array_position(p_langs, l)), '{}')
    from unnest(p_langs) l
   where coalesce(btrim(p ->> l), '') = ''
$$;

-- Each collection that is active in the ERP or has a showcase entry, with what the site would show.
create function public.site_collections_resolved() returns table (
  collection_id      uuid,
  name               text,
  slug               text,
  status             text,
  launch_date        date,
  erp_description    text,
  listed             boolean,
  published          boolean,
  featured           boolean,
  sort_order         int,
  accent             text,
  version            int,
  description_raw    jsonb,
  description        jsonb,
  cover_custom       boolean,
  cover_version_id   uuid,
  cover_width        int,
  cover_height       int,
  products_active    int,
  products_on_site   int,
  missing            text[]
)
language sql stable security definer set search_path = public as $$
  with langs as (select public.site_active_languages() as l),
  base as (
    select c.*, sl.collection_id is not null as listed, sl.published as l_published, sl.featured as l_featured,
           sl.sort_order as l_sort, sl.accent as l_accent, sl.version as l_version,
           coalesce(sl.description, '{"pt": "", "en": "", "es": ""}'::jsonb) as d_raw,
           sl.cover_version_id as custom_cover, cc.version_id as erp_cover
      from public.collections c
      left join public.site_collection_listings sl on sl.collection_id = c.id
      left join public.collection_covers cc on cc.collection_id = c.id
     where c.status = 'active' or sl.collection_id is not null
  ),
  resolved as (
    select b.*,
           jsonb_set(b.d_raw, '{pt}', to_jsonb(coalesce(nullif(btrim(b.d_raw ->> 'pt'), ''), btrim(coalesce(b.description, ''))))) as d,
           -- A custom cover only counts while it is the ERP cover or an image of a product of the collection.
           case
             when b.custom_cover is null then b.erp_cover
             when b.custom_cover = b.erp_cover
               or exists (select 1 from public.product_images pi join public.products p on p.id = pi.product_id
                           where p.collection_id = b.id and pi.version_id = b.custom_cover)
             then b.custom_cover
           end as cover
      from base b
  )
  select r.id, r.name, r.slug, r.status, r.launch_date, r.description, r.listed,
         coalesce(r.l_published, false), coalesce(r.l_featured, false), coalesce(r.l_sort, 0), r.l_accent,
         coalesce(r.l_version, 0), r.d_raw, r.d, r.custom_cover is not null, r.cover, mv.width, mv.height,
         (select count(*)::int from public.products p where p.collection_id = r.id and p.status = 'active'),
         (select count(*)::int from public.products p join public.site_product_listings pl on pl.product_id = p.id
           where p.collection_id = r.id and p.status = 'active' and pl.published),
         public.site_missing('description', r.d, (select l from langs))
           || case when r.cover is null then array['cover'] else '{}'::text[] end
    from resolved r
    left join public.media_versions mv on mv.id = r.cover
$$;

-- Each product that is active in the ERP or has a showcase entry, with what the site would show.
create function public.site_products_resolved() returns table (
  product_id          uuid,
  name                text,
  art_code            text,
  status              text,
  offer               text,
  category_id         uuid,
  category_name       text,
  collection_id       uuid,
  collection_name     text,
  collection_on_site  boolean,
  collection_sort     int,
  listed              boolean,
  published           boolean,
  featured            boolean,
  sort_order          int,
  show_price          boolean,
  version             int,
  title_raw           jsonb,
  text_raw            jsonb,
  alt_raw             jsonb,
  title               jsonb,
  text                jsonb,
  alt                 jsonb,
  erp_alt             text,
  image_custom        boolean,
  image_version_id    uuid,
  image_width         int,
  image_height        int,
  price_cents         int,
  missing             text[]
)
language sql stable security definer set search_path = public as $$
  with langs as (select public.site_active_languages() as l),
  base as (
    select p.*, cat.name as cat_name, c.name as col_name,
           (c.status = 'active' and coalesce(cl.published, false)) as col_on_site, cl.sort_order as col_sort,
           pl.product_id is not null as listed, pl.published as l_published, pl.featured as l_featured,
           pl.sort_order as l_sort, pl.show_price as l_price, pl.version as l_version,
           coalesce(pl.title, '{"pt": "", "en": "", "es": ""}'::jsonb) as t_raw,
           coalesce(pl.text, '{"pt": "", "en": "", "es": ""}'::jsonb) as x_raw,
           coalesce(pl.alt, '{"pt": "", "en": "", "es": ""}'::jsonb) as a_raw,
           pl.image_version_id as custom_image
      from public.products p
      join public.product_categories cat on cat.id = p.category_id
      left join public.collections c on c.id = p.collection_id
      left join public.site_collection_listings cl on cl.collection_id = c.id
      left join public.site_product_listings pl on pl.product_id = p.id
     where p.status = 'active' or pl.product_id is not null
  ),
  imaged as (
    select b.*, img.version_id as image, img.alt_text as image_alt
      from base b
      left join lateral (
        select pi.version_id, pi.alt_text from public.product_images pi
         where pi.product_id = b.id
           and (case when b.custom_image is null then pi.role = 'primary' else pi.version_id = b.custom_image end)
         limit 1
      ) img on true
  ),
  resolved as (
    select i.*,
           jsonb_set(i.t_raw, '{pt}', to_jsonb(coalesce(nullif(btrim(i.t_raw ->> 'pt'), ''), i.name))) as t,
           jsonb_set(i.a_raw, '{pt}', to_jsonb(coalesce(nullif(btrim(i.a_raw ->> 'pt'), ''), btrim(coalesce(i.image_alt, ''))))) as a,
           (select min(v.price_cents) from public.product_variants v
             where v.product_id = i.id and v.status = 'active' and v.price_cents > 0) as price
      from imaged i
  )
  select r.id, r.name, r.art_code, r.status, r.offer, r.category_id, r.cat_name, r.collection_id, r.col_name,
         coalesce(r.col_on_site, false), r.col_sort, r.listed, coalesce(r.l_published, false),
         coalesce(r.l_featured, false), coalesce(r.l_sort, 0), coalesce(r.l_price, false), coalesce(r.l_version, 0),
         r.t_raw, r.x_raw, r.a_raw, r.t, r.x_raw, r.a, r.image_alt, r.custom_image is not null, r.image,
         mv.width, mv.height, r.price,
         public.site_missing('title', r.t, (select l from langs))
           -- The short text is optional, but once written it is needed in every active language.
           || case when exists (select 1 from jsonb_each_text(r.x_raw) e where btrim(e.value) <> '')
                   then public.site_missing('text', r.x_raw, (select l from langs)) else '{}'::text[] end
           || public.site_missing('alt', r.a, (select l from langs))
           || case when r.image is null then array['image'] else '{}'::text[] end
    from resolved r
    left join public.media_versions mv on mv.id = r.image
$$;

-- Snapshot and changes ------------------------------------------------------------------------------------

create or replace function public.site_draft_snapshot() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'format', 2,
    'settings', coalesce((select jsonb_object_agg(key, value) from public.site_settings), '{}'::jsonb),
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
    ) x
   where x.o is distinct from x.n
$$;

-- Same as before, but «nothing to publish» compares the content (not the format of the snapshot).
create or replace function public.site_publish(p_draft_hash text, p_note text) returns int
language plpgsql security definer set search_path = public as $$
declare
  latest public.site_releases;
  draft  jsonb;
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

  insert into public.site_releases (snapshot, changed, note)
  values (draft, public.site_snapshot_changes(latest.snapshot, draft), nullif(btrim(p_note), ''))
  returning number into created;
  return created;
end $$;

-- Reverting now also brings the showcase back: what the release showed is put on the site again (with its
-- texts, order, image and price option); what it did not show is taken off. ERP facts are never touched, and
-- the ERP still wins: collections/products no longer active there are left out of the restored release.
create or replace function public.site_revert(p_release uuid, p_note text) returns int
language plpgsql security definer set search_path = public as $$
declare
  source public.site_releases;
  latest public.site_releases;
  created int;
  restored jsonb;
  cols jsonb;
  prods jsonb;
begin
  if not public.has_action('site.publish') then
    raise exception 'forbidden';
  end if;
  perform pg_advisory_xact_lock(hashtext('site_publish'));

  select * into source from public.site_releases where id = p_release;
  if not found then
    raise exception 'release_not_found';
  end if;
  cols := coalesce((
    select jsonb_agg(c order by t.ord)
      from jsonb_array_elements(coalesce(source.snapshot -> 'showcase' -> 'collections', '[]'::jsonb))
           with ordinality t(c, ord)
     where exists (select 1 from public.collections x where x.id = (c ->> 'id')::uuid and x.status = 'active')),
    '[]'::jsonb);
  prods := coalesce((
    select jsonb_agg(
             case when p ->> 'collectionId' is not null
                   and not exists (select 1 from jsonb_array_elements(cols) c where c ->> 'id' = p ->> 'collectionId')
                  then jsonb_set(p, '{collectionId}', 'null'::jsonb) else p end
             order by t.ord)
      from jsonb_array_elements(coalesce(source.snapshot -> 'showcase' -> 'products', '[]'::jsonb))
           with ordinality t(p, ord)
     where exists (select 1 from public.products x where x.id = (p ->> 'id')::uuid and x.status = 'active')),
    '[]'::jsonb);
  restored := jsonb_set(source.snapshot, '{showcase}', jsonb_build_object('collections', cols, 'products', prods));

  latest := public.site_latest_release();
  if public.site_snapshot_changes(latest.snapshot, restored) = '{}' then
    raise exception 'release_is_current';
  end if;

  insert into public.site_releases (snapshot, changed, note, source_release_id)
  values (restored, public.site_snapshot_changes(latest.snapshot, restored),
          nullif(btrim(p_note), ''), source.id)
  returning number into created;

  update public.site_settings s
     set value = restored -> 'settings' -> s.key, version = s.version + 1,
         updated_at = now(), updated_by = auth.uid()
   where restored -> 'settings' ? s.key
     and s.value is distinct from restored -> 'settings' -> s.key;

  update public.site_collection_listings l
     set published = false, version = l.version + 1, updated_at = now(), updated_by = auth.uid()
   where l.published
     and not exists (select 1 from jsonb_array_elements(cols) c where (c ->> 'id')::uuid = l.collection_id);

  insert into public.site_collection_listings
    (collection_id, published, featured, sort_order, accent, description, cover_version_id, updated_by)
  select (c ->> 'id')::uuid, true, coalesce((c ->> 'featured')::boolean, false), coalesce((c ->> 'sortOrder')::int, 0),
         c ->> 'accent', c -> 'description',
         (select mv.id from public.media_versions mv where mv.id = (c -> 'cover' ->> 'versionId')::uuid),
         auth.uid()
    from jsonb_array_elements(cols) c
   where exists (select 1 from public.collections x where x.id = (c ->> 'id')::uuid)
  on conflict (collection_id) do update
     set published = true, featured = excluded.featured, sort_order = excluded.sort_order,
         accent = excluded.accent, description = excluded.description,
         cover_version_id = excluded.cover_version_id,
         version = site_collection_listings.version + 1, updated_at = now(), updated_by = auth.uid();

  update public.site_product_listings l
     set published = false, version = l.version + 1, updated_at = now(), updated_by = auth.uid()
   where l.published
     and not exists (select 1 from jsonb_array_elements(prods) p where (p ->> 'id')::uuid = l.product_id);

  insert into public.site_product_listings
    (product_id, published, featured, sort_order, title, text, alt, image_version_id, show_price, updated_by)
  select (p ->> 'id')::uuid, true, coalesce((p ->> 'featured')::boolean, false), coalesce((p ->> 'sortOrder')::int, 0),
         p -> 'title', p -> 'text', p -> 'alt',
         (select mv.id from public.media_versions mv where mv.id = (p -> 'image' ->> 'versionId')::uuid),
         jsonb_typeof(p -> 'price') = 'object', auth.uid()
    from jsonb_array_elements(prods) p
   where exists (select 1 from public.products x where x.id = (p ->> 'id')::uuid)
  on conflict (product_id) do update
     set published = true, featured = excluded.featured, sort_order = excluded.sort_order,
         title = excluded.title, text = excluded.text, alt = excluded.alt,
         image_version_id = excluded.image_version_id, show_price = excluded.show_price,
         version = site_product_listings.version + 1, updated_at = now(), updated_by = auth.uid();

  return created;
end $$;

-- Queries -------------------------------------------------------------------------------------------------

create function public.site_showcase_collections() returns table (item jsonb)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.has_action('site.view') then
    raise exception 'forbidden';
  end if;
  return query
    select jsonb_build_object(
             'id', c.collection_id, 'name', c.name, 'slug', c.slug, 'status', c.status,
             'launchDate', c.launch_date, 'erpDescription', c.erp_description, 'listed', c.listed,
             'published', c.published, 'featured', c.featured, 'sortOrder', c.sort_order, 'accent', c.accent,
             'version', c.version, 'descriptionRaw', c.description_raw, 'description', c.description,
             'coverCustom', c.cover_custom, 'coverVersionId', c.cover_version_id,
             'coverWidth', c.cover_width, 'coverHeight', c.cover_height,
             'productsActive', c.products_active, 'productsOnSite', c.products_on_site, 'missing', c.missing)
      from public.site_collections_resolved() c
     order by not c.published, c.sort_order, c.name;
end $$;

-- Products of the showcase, filtered and paginated on the server. p_state: all | on_site | off_site |
-- incomplete | leaving. Prices only for people who may see them.
create function public.site_showcase_products(
  p_search text, p_collection uuid, p_no_collection boolean, p_category uuid, p_offer text, p_state text,
  p_limit int, p_offset int
) returns table (item jsonb, total int)
language plpgsql stable security definer set search_path = public as $$
declare
  prices boolean := public.has_action('variants.view');
begin
  if not public.has_action('site.view') then
    raise exception 'forbidden';
  end if;
  return query
    with filtered as (
      select p.* from public.site_products_resolved() p
       where (coalesce(btrim(p_search), '') = ''
              or p.name ilike '%' || btrim(p_search) || '%' or p.art_code ilike '%' || btrim(p_search) || '%'
              or p.title ->> 'pt' ilike '%' || btrim(p_search) || '%')
         and (p_collection is null or p.collection_id = p_collection)
         and (not coalesce(p_no_collection, false) or p.collection_id is null)
         and (p_category is null or p.category_id = p_category)
         and (p_offer is null or p.offer = p_offer)
         and case coalesce(p_state, 'all')
               when 'on_site' then p.published and p.status = 'active'
               when 'off_site' then not p.published
               when 'incomplete' then p.published and cardinality(p.missing) > 0
               when 'leaving' then p.published and p.status <> 'active'
               else true
             end
    )
    select jsonb_build_object(
             'id', f.product_id, 'name', f.name, 'artCode', f.art_code, 'status', f.status, 'offer', f.offer,
             'categoryName', f.category_name, 'collectionId', f.collection_id, 'collectionName', f.collection_name,
             'collectionOnSite', f.collection_on_site, 'listed', f.listed, 'published', f.published,
             'featured', f.featured, 'sortOrder', f.sort_order, 'showPrice', f.show_price, 'version', f.version,
             'title', f.title, 'imageVersionId', f.image_version_id, 'missing', f.missing,
             'priceCents', case when prices then f.price_cents end),
           (count(*) over ())::int
      from filtered f
     order by f.name, f.product_id
     limit least(greatest(coalesce(p_limit, 20), 1), 100)
    offset greatest(coalesce(p_offset, 0), 0);
end $$;

create function public.site_showcase_product(p_product uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  prices boolean := public.has_action('variants.view');
  result jsonb;
  latest public.site_releases;
begin
  if not public.has_action('site.view') then
    raise exception 'forbidden';
  end if;
  latest := public.site_latest_release();
  select jsonb_build_object(
           'id', p.product_id, 'name', p.name, 'artCode', p.art_code, 'status', p.status, 'offer', p.offer,
           'categoryName', p.category_name, 'collectionId', p.collection_id, 'collectionName', p.collection_name,
           'collectionOnSite', p.collection_on_site, 'listed', p.listed, 'published', p.published,
           'featured', p.featured, 'showPrice', p.show_price, 'version', p.version,
           'titleRaw', p.title_raw, 'textRaw', p.text_raw, 'altRaw', p.alt_raw, 'erpAlt', p.erp_alt,
           'imageCustom', p.image_custom, 'imageVersionId', p.image_version_id, 'missing', p.missing,
           'priceCents', case when prices then p.price_cents end,
           'publishedPriceCents', case when prices then (
              select (x -> 'price' ->> 'fromCents')::int
                from jsonb_array_elements(coalesce(latest.snapshot -> 'showcase' -> 'products', '[]'::jsonb)) x
               where (x ->> 'id')::uuid = p.product_id) end)
    into result
    from public.site_products_resolved() p
   where p.product_id = p_product;
  if result is null then
    raise exception 'product_not_found';
  end if;
  return result;
end $$;

-- What to fix (or know) about the items that are on the site.
create function public.site_showcase_issues() returns table (kind text, id uuid, name text, code text, detail text[])
language plpgsql stable security definer set search_path = public as $$
declare
  latest public.site_releases;
begin
  if not public.has_action('site.view') then
    raise exception 'forbidden';
  end if;
  latest := public.site_latest_release();
  return query
    select 'collection', c.collection_id, c.name, 'leaving', '{}'::text[]
      from public.site_collections_resolved() c where c.published and c.status <> 'active'
    union all
    select 'collection', c.collection_id, c.name, 'missing', c.missing
      from public.site_collections_resolved() c
     where c.published and c.status = 'active' and cardinality(c.missing) > 0
    union all
    select 'product', p.product_id, p.name, 'leaving', '{}'::text[]
      from public.site_products_resolved() p where p.published and p.status <> 'active'
    union all
    select 'product', p.product_id, p.name, 'missing', p.missing
      from public.site_products_resolved() p
     where p.published and p.status = 'active' and cardinality(p.missing) > 0
    union all
    select 'product', p.product_id, p.name, 'collection_off_site', '{}'::text[]
      from public.site_products_resolved() p
     where p.published and p.status = 'active' and p.collection_id is not null and not p.collection_on_site
    union all
    select 'product', p.product_id, p.name, 'price_stale', '{}'::text[]
      from public.site_products_resolved() p
      join lateral (
        select (x -> 'price' ->> 'fromCents')::int as cents
          from jsonb_array_elements(coalesce(latest.snapshot -> 'showcase' -> 'products', '[]'::jsonb)) x
         where (x ->> 'id')::uuid = p.product_id and jsonb_typeof(x -> 'price') = 'object'
      ) pub on true
     where p.published and p.status = 'active' and p.show_price
       and pub.cents is distinct from p.price_cents;
end $$;

-- Commands ------------------------------------------------------------------------------------------------

create function public.site_save_collection_listing(
  p_collection uuid, p_published boolean, p_featured boolean, p_accent text, p_description jsonb,
  p_cover uuid, p_version int
) returns int
language plpgsql security definer set search_path = public as $$
declare
  c public.collections;
  current_row public.site_collection_listings;
  next_version int;
begin
  if not public.has_action('site.catalog') then
    raise exception 'forbidden';
  end if;
  select * into c from public.collections where id = p_collection;
  if not found then
    raise exception 'collection_not_found';
  end if;
  select * into current_row from public.site_collection_listings where collection_id = p_collection for update;
  if p_published and c.status <> 'active' and not coalesce(current_row.published, false) then
    raise exception 'listing_not_eligible';
  end if;
  if p_cover is not null
     and not exists (select 1 from public.collection_covers cc where cc.collection_id = p_collection and cc.version_id = p_cover)
     and not exists (select 1 from public.product_images pi join public.products p on p.id = pi.product_id
                      where p.collection_id = p_collection and pi.version_id = p_cover) then
    raise exception 'listing_image_invalid';
  end if;

  if current_row.collection_id is null then
    if p_version <> 0 then
      raise exception 'version_conflict';
    end if;
    insert into public.site_collection_listings
      (collection_id, published, featured, sort_order, accent, description, cover_version_id)
    values (p_collection, p_published, p_featured,
            (select coalesce(max(sort_order), 0) + 1 from public.site_collection_listings),
            p_accent, p_description, p_cover)
    returning version into next_version;
  else
    if current_row.version <> p_version then
      raise exception 'version_conflict';
    end if;
    update public.site_collection_listings
       set published = p_published, featured = p_featured, accent = p_accent, description = p_description,
           cover_version_id = p_cover, version = version + 1, updated_at = now(), updated_by = auth.uid(),
           sort_order = case when p_published and not published
                             then (select coalesce(max(sort_order), 0) + 1 from public.site_collection_listings)
                             else sort_order end
     where collection_id = p_collection
    returning version into next_version;
  end if;
  return next_version;
end $$;

create function public.site_save_product_listing(
  p_product uuid, p_published boolean, p_featured boolean, p_title jsonb, p_text jsonb, p_alt jsonb,
  p_image uuid, p_show_price boolean, p_version int
) returns int
language plpgsql security definer set search_path = public as $$
declare
  p public.products;
  current_row public.site_product_listings;
  next_version int;
begin
  if not public.has_action('site.catalog') then
    raise exception 'forbidden';
  end if;
  select * into p from public.products where id = p_product;
  if not found then
    raise exception 'product_not_found';
  end if;
  select * into current_row from public.site_product_listings where product_id = p_product for update;
  if p_published and p.status <> 'active' and not coalesce(current_row.published, false) then
    raise exception 'listing_not_eligible';
  end if;
  if p_image is not null
     and not exists (select 1 from public.product_images pi where pi.product_id = p_product and pi.version_id = p_image) then
    raise exception 'listing_image_invalid';
  end if;
  if p_show_price is distinct from coalesce(current_row.show_price, false) and not public.has_action('variants.view') then
    raise exception 'showcase_price_denied';
  end if;

  if current_row.product_id is null then
    if p_version <> 0 then
      raise exception 'version_conflict';
    end if;
    insert into public.site_product_listings
      (product_id, published, featured, sort_order, title, text, alt, image_version_id, show_price)
    values (p_product, p_published, p_featured,
            (select coalesce(max(l.sort_order), 0) + 1 from public.site_product_listings l
               join public.products x on x.id = l.product_id
              where x.collection_id is not distinct from p.collection_id),
            p_title, p_text, p_alt, p_image, p_show_price)
    returning version into next_version;
  else
    if current_row.version <> p_version then
      raise exception 'version_conflict';
    end if;
    update public.site_product_listings
       set published = p_published, featured = p_featured, title = p_title, text = p_text, alt = p_alt,
           image_version_id = p_image, show_price = p_show_price, version = version + 1,
           updated_at = now(), updated_by = auth.uid()
     where product_id = p_product
    returning version into next_version;
  end if;
  return next_version;
end $$;

-- Quick «No site» switch from the lists (creates the entry with the defaults when there is none).
create function public.site_set_listing_published(p_kind text, p_id uuid, p_published boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  item_status text;
  was boolean;
begin
  if not public.has_action('site.catalog') then
    raise exception 'forbidden';
  end if;
  if p_kind = 'collection' then
    select status into item_status from public.collections where id = p_id;
    if not found then
      raise exception 'collection_not_found';
    end if;
    select published into was from public.site_collection_listings where collection_id = p_id for update;
    if p_published and item_status <> 'active' and not coalesce(was, false) then
      raise exception 'listing_not_eligible';
    end if;
    insert into public.site_collection_listings (collection_id, published, sort_order)
    values (p_id, p_published, (select coalesce(max(sort_order), 0) + 1 from public.site_collection_listings))
    on conflict (collection_id) do update
       set published = excluded.published,
           sort_order = case when excluded.published and not site_collection_listings.published
                             then excluded.sort_order else site_collection_listings.sort_order end,
           version = site_collection_listings.version + 1, updated_at = now(), updated_by = auth.uid()
     where site_collection_listings.published is distinct from excluded.published;
  elsif p_kind = 'product' then
    select status into item_status from public.products where id = p_id;
    if not found then
      raise exception 'product_not_found';
    end if;
    select published into was from public.site_product_listings where product_id = p_id for update;
    if p_published and item_status <> 'active' and not coalesce(was, false) then
      raise exception 'listing_not_eligible';
    end if;
    insert into public.site_product_listings (product_id, published, sort_order)
    values (p_id, p_published,
            (select coalesce(max(l.sort_order), 0) + 1 from public.site_product_listings l
               join public.products x on x.id = l.product_id
              where x.collection_id is not distinct from (select collection_id from public.products where id = p_id)))
    on conflict (product_id) do update
       set published = excluded.published,
           version = site_product_listings.version + 1, updated_at = now(), updated_by = auth.uid()
     where site_product_listings.published is distinct from excluded.published;
  else
    raise exception 'listing_kind_invalid';
  end if;
end $$;

-- New order of the given entries (the first gets 1). Entries that do not exist are ignored.
create function public.site_reorder_listings(p_kind text, p_ids uuid[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.has_action('site.catalog') then
    raise exception 'forbidden';
  end if;
  if p_kind = 'collection' then
    update public.site_collection_listings l set sort_order = o.ord
      from unnest(p_ids) with ordinality o(id, ord) where l.collection_id = o.id;
  elsif p_kind = 'product' then
    update public.site_product_listings l set sort_order = o.ord
      from unnest(p_ids) with ordinality o(id, ord) where l.product_id = o.id;
  else
    raise exception 'listing_kind_invalid';
  end if;
end $$;

-- Grants --------------------------------------------------------------------------------------------------

revoke all on function public.site_active_languages() from public, anon, authenticated;
revoke all on function public.site_collections_resolved() from public, anon, authenticated;
revoke all on function public.site_products_resolved() from public, anon, authenticated;

revoke all on function public.site_showcase_collections() from public, anon;
revoke all on function public.site_showcase_products(text, uuid, boolean, uuid, text, text, int, int) from public, anon;
revoke all on function public.site_showcase_product(uuid) from public, anon;
revoke all on function public.site_showcase_issues() from public, anon;
revoke all on function public.site_save_collection_listing(uuid, boolean, boolean, text, jsonb, uuid, int) from public, anon;
revoke all on function public.site_save_product_listing(uuid, boolean, boolean, jsonb, jsonb, jsonb, uuid, boolean, int) from public, anon;
revoke all on function public.site_set_listing_published(text, uuid, boolean) from public, anon;
revoke all on function public.site_reorder_listings(text, uuid[]) from public, anon;
grant execute on function public.site_showcase_collections() to authenticated;
grant execute on function public.site_showcase_products(text, uuid, boolean, uuid, text, text, int, int) to authenticated;
grant execute on function public.site_showcase_product(uuid) to authenticated;
grant execute on function public.site_showcase_issues() to authenticated;
grant execute on function public.site_save_collection_listing(uuid, boolean, boolean, text, jsonb, uuid, int) to authenticated;
grant execute on function public.site_save_product_listing(uuid, boolean, boolean, jsonb, jsonb, jsonb, uuid, boolean, int) to authenticated;
grant execute on function public.site_set_listing_published(text, uuid, boolean) to authenticated;
grant execute on function public.site_reorder_listings(text, uuid[]) to authenticated;
