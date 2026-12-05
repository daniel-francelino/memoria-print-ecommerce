-- Site (CMS) dinâmico: componentes, blocos partilhados, menus, cabeçalhos e rodapés, páginas com hierarquia e
-- endereço por idioma. Ver docs/espacos/cms-dynamic-architecture.md.
--
-- O que muda:
--   * `site_pages` e `site_blocks` são refeitas: a página deixa de ter chave fixa e o bloco passa a ser uma entidade
--     própria (`site_blocks`), colocada nas páginas por `site_page_blocks` (um bloco partilhado entra em várias).
--   * Novas: `site_menus` + `site_menu_items` (menus com links tipados), `site_layouts` (cabeçalhos e rodapés).
--   * Saem de `site_settings` os grupos `navigation`, `footer` e `labels` (viram menu, layouts e campos de bloco).
--   * O instantâneo da publicação passa ao formato 6. As versões antigas (formato < 6) continuam no histórico, mas
--     não podem ser restauradas (`release_format_old`).
--   * O conteúdo atual é migrado: páginas início/catálogo e as páginas novas ficam como páginas normais, cada bloco
--     mantém o seu conteúdo, e a navegação/rodapé atuais viram o «Menu principal» e os layouts padrão.
--
-- Como o site público ainda não lê o CMS, as tabelas antigas são removidas no fim, na mesma migração.
--
-- Códigos de erro (mapeados para português na aplicação):
--   forbidden, page_not_found, page_invalid, page_slug_taken, page_limit, page_system, page_has_children,
--   page_parent_invalid, block_not_found, block_invalid, block_limit, block_in_use, block_anchor_taken,
--   menu_not_found, menu_invalid, menu_in_use, layout_not_found, layout_invalid, layout_in_use, layout_default,
--   version_conflict, release_format_old.

-- Permissões -----------------------------------------------------------------------------------------------

insert into public.actions (key, module, description, admin_only, requires) values
  ('site.structure', 'site',
   'Mudar a estrutura do site: criar, mover e apagar páginas, blocos e blocos partilhados, e escolher o cabeçalho e o rodapé de cada página',
   false, '{site.edit}'),
  ('site.menus', 'site', 'Criar e editar os menus do site', false, '{site.view}'),
  ('site.layouts', 'site', 'Criar e editar cabeçalhos e rodapés do site e definir o padrão', false, '{site.view}');

-- Guarda o conteúdo atual (as tabelas antigas são refeitas) -----------------------------------------------

create table public._site_legacy_pages as select * from public.site_pages;
create table public._site_legacy_blocks as select * from public.site_blocks;
create table public._site_legacy_settings as
  select key, value from public.site_settings where key in ('navigation', 'footer', 'labels', 'message_templates');

-- As tabelas antigas saem primeiro (as suas restrições usam funções que também saem).
drop table public.site_blocks;
drop table public.site_pages;

-- Funções antigas que dependiam delas.
drop function if exists public.site_save_block(uuid, jsonb, int);
drop function if exists public.site_set_block_visible(uuid, boolean);
drop function if exists public.site_reorder_blocks(text, uuid[]);
drop function if exists public.site_save_page_seo(text, jsonb, int);
drop function if exists public.site_create_page(text, jsonb);
drop function if exists public.site_save_page(text, text, jsonb, jsonb, boolean, int);
drop function if exists public.site_delete_page(text);
drop function if exists public.site_add_block(text, text, jsonb);
drop function if exists public.site_delete_block(uuid);
drop function if exists public.site_page_snapshot(text);
drop function if exists public.site_is_page_seo(jsonb);

-- Os grupos de configuração que viram estrutura.
delete from public.site_settings where key in ('navigation', 'footer', 'labels');
alter table public.site_settings drop constraint site_settings_key_check;
alter table public.site_settings add constraint site_settings_key_check
  check (key in ('contacts', 'social', 'languages', 'seo_defaults', 'message_templates', 'announcement'));

-- Ajudantes ------------------------------------------------------------------------------------------------

-- Endereços por idioma: {pt, en, es}, cada um vazio (herda o português) ou um slug. Só a Início tem todos vazios.
create function public.site_is_slug_map(p jsonb) returns boolean
language sql immutable set search_path = public as $$
  select jsonb_typeof(p) = 'object'
     and (select count(*) from jsonb_object_keys(p)) = 3
     and coalesce((select bool_and(jsonb_typeof(p -> l) = 'string'
                                   and (p ->> l) ~ '^([a-z0-9]+(-[a-z0-9]+)*)?$'
                                   and char_length(p ->> l) <= 60)
                     from unnest(array['pt', 'en', 'es']) l), false)
$$;

-- O slug de um idioma; vazio herda o português.
create function public.site_lang_slug(p_slug jsonb, p_lang text) returns text
language sql immutable set search_path = public as $$
  select coalesce(nullif(p_slug ->> p_lang, ''), p_slug ->> 'pt', '')
$$;

-- Layouts e menus ------------------------------------------------------------------------------------------

create table public.site_menus (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(btrim(name)) between 1 and 80),
  version    int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid()
);

create table public.site_menu_items (
  id         uuid primary key default gen_random_uuid(),
  menu_id    uuid not null references public.site_menus (id) on delete cascade,
  parent_id  uuid references public.site_menu_items (id) on delete cascade,
  sort_order int not null,
  label      jsonb not null check (public.site_is_translatable(label, 60)),
  -- Um link tipado: {kind: page | anchor | collection | product | url | whatsapp | email | phone, …}.
  link       jsonb not null check (jsonb_typeof(link) = 'object' and link ? 'kind'),
  visible    boolean not null default true
);
create index site_menu_items_menu_idx on public.site_menu_items (menu_id, sort_order);

create table public.site_layouts (
  id             uuid primary key default gen_random_uuid(),
  region         text not null check (region in ('header', 'footer')),
  component      text not null check (char_length(component) between 3 and 60),
  schema_version int not null default 1,
  name           text not null check (char_length(btrim(name)) between 1 and 80),
  content        jsonb not null check (jsonb_typeof(content) = 'object'),
  is_default     boolean not null default false,
  version        int not null default 1,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  updated_by     uuid default auth.uid()
);
-- Um só layout padrão por região.
create unique index site_layouts_default_uniq on public.site_layouts (region) where is_default;

-- Páginas e blocos -----------------------------------------------------------------------------------------

create table public.site_pages (
  id         uuid primary key default gen_random_uuid(),
  -- As duas páginas que o site precisa (início e catálogo): não se apagam nem mudam de endereço.
  system_key text unique check (system_key in ('home', 'catalog')),
  parent_id  uuid references public.site_pages (id) on delete restrict,
  slug       jsonb not null check (public.site_is_slug_map(slug)),
  title      jsonb not null check (public.site_is_translatable(title, 80)),
  -- {title, description} por idioma, e opcionalmente {ogImage, noindex}; vazio herda os padrões do site.
  seo        jsonb not null default '{}'::jsonb check (jsonb_typeof(seo) = 'object'),
  header_id  uuid references public.site_layouts (id) on delete restrict,
  footer_id  uuid references public.site_layouts (id) on delete restrict,
  -- «Entra no site»: a página só vai para a publicação quando marcada.
  marked     boolean not null default false,
  sort_order int not null default 0,
  version    int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid(),
  constraint site_pages_not_own_parent check (parent_id is null or parent_id <> id),
  constraint site_pages_home_shape check (system_key is distinct from 'home' or parent_id is null)
);
create index site_pages_parent_idx on public.site_pages (parent_id, sort_order);

create table public.site_blocks (
  id             uuid primary key default gen_random_uuid(),
  component      text not null check (char_length(component) between 2 and 60),
  schema_version int not null default 1,
  -- Nome interno; obrigatório quando o bloco é partilhado.
  name           text check (name is null or char_length(btrim(name)) between 1 and 80),
  -- `page`: pertence a uma só página. `shared`: vive na biblioteca e várias páginas o colocam.
  scope          text not null default 'page' check (scope in ('page', 'shared')),
  content        jsonb not null check (jsonb_typeof(content) = 'object'),
  -- Só nomes da paleta e valores fixos: {background, spacing, accent}.
  appearance     jsonb not null default '{}'::jsonb check (jsonb_typeof(appearance) = 'object'),
  anchor         text check (anchor is null or (anchor ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(anchor) <= 40)),
  version        int not null default 1,
  updated_at     timestamptz not null default now(),
  updated_by     uuid default auth.uid(),
  constraint site_blocks_shared_named check (scope = 'page' or name is not null)
);

create table public.site_page_blocks (
  page_id    uuid not null references public.site_pages (id) on delete cascade,
  block_id   uuid not null references public.site_blocks (id) on delete restrict,
  sort_order int not null,
  visible    boolean not null default true,
  primary key (page_id, block_id)
);
create index site_page_blocks_block_idx on public.site_page_blocks (block_id);

alter table public.site_menus enable row level security;
alter table public.site_menu_items enable row level security;
alter table public.site_layouts enable row level security;
alter table public.site_pages enable row level security;
alter table public.site_blocks enable row level security;
alter table public.site_page_blocks enable row level security;

create policy "read site menus" on public.site_menus for select using (public.has_action('site.view'));
create policy "read site menu items" on public.site_menu_items for select using (public.has_action('site.view'));
create policy "read site layouts" on public.site_layouts for select using (public.has_action('site.view'));
create policy "read site pages" on public.site_pages for select using (public.has_action('site.view'));
create policy "read site blocks" on public.site_blocks for select using (public.has_action('site.view'));
create policy "read site page blocks" on public.site_page_blocks for select using (public.has_action('site.view'));

-- Endereços ------------------------------------------------------------------------------------------------

-- O caminho de uma página num idioma, subindo pelos pais: «/», «/catalog», «/sobre-nos/equipa».
create function public.site_page_path(p_page uuid, p_lang text) returns text
language sql stable security definer set search_path = public as $$
  with recursive up as (
    select p.id, p.parent_id, public.site_lang_slug(p.slug, p_lang) as seg, 1 as depth
      from public.site_pages p where p.id = p_page
    union all
    select p.id, p.parent_id, public.site_lang_slug(p.slug, p_lang), up.depth + 1
      from public.site_pages p join up on p.id = up.parent_id
  )
  select case when count(*) filter (where seg <> '') = 0 then '/'
              else '/' || string_agg(seg, '/' order by depth desc) filter (where seg <> '') end
    from up
$$;

-- O caminho que uma página teria com este pai e este slug.
create function public.site_candidate_path(p_parent uuid, p_slug jsonb, p_lang text) returns text
language sql stable security definer set search_path = public as $$
  select case when t.seg = '' and t.base = '' then '/'
              when t.seg = '' then t.base
              else t.base || '/' || t.seg end
    from (select case when p_parent is null then ''
                      else coalesce(nullif(public.site_page_path(p_parent, p_lang), '/'), '') end as base,
                 public.site_lang_slug(p_slug, p_lang) as seg) t
$$;

-- Endereços que pertencem ao próprio site e não podem ser de uma página nem de um redirecionamento.
create function public.site_path_reserved(p_path text) returns boolean
language sql immutable set search_path = public as $$
  select p_path in ('/sitemap.xml', '/robots.txt')
      or p_path like '/admin%' or p_path like '/s/%' or p_path like '/o/%' or p_path like '/\_%'
      or split_part(p_path, '/', 2) in ('admin', 's', 'o', 'api', 'assets', 'pt', 'en', 'es')
$$;

-- Tem alguma outra página (em qualquer idioma) este caminho, ou um redirecionamento, ou é reservado?
create function public.site_path_taken(p_page uuid, p_parent uuid, p_slug jsonb) returns boolean
language sql stable security definer set search_path = public as $$
  with cand as (
    select distinct public.site_candidate_path(p_parent, p_slug, l) as path
      from unnest(array['pt', 'en', 'es']) l)
  select exists (
           select 1 from public.site_pages o, unnest(array['pt', 'en', 'es']) l, cand c
            where o.id is distinct from p_page and public.site_page_path(o.id, l) = c.path)
      or exists (select 1 from cand c where c.path <> '/' and public.site_path_reserved(c.path))
      or exists (select 1 from cand c join public.site_redirects r on r.from_path = c.path)
$$;

-- Níveis de uma página (a raiz tem 1).
create function public.site_page_depth(p_page uuid) returns int
language sql stable security definer set search_path = public as $$
  with recursive up as (
    select p.id, p.parent_id, 1 as depth from public.site_pages p where p.id = p_page
    union all
    select p.id, p.parent_id, up.depth + 1 from public.site_pages p join up on p.id = up.parent_id)
  select coalesce(max(depth), 0) from up
$$;

-- Um endereço de redirecionamento não pode ser uma página nem um endereço do site.
create or replace function public.site_redirect_reserved(p_path text) returns boolean
language sql stable security definer set search_path = public as $$
  select p_path = '/' or public.site_path_reserved(p_path)
      or exists (select 1 from public.site_pages p, unnest(array['pt', 'en', 'es']) l
                  where public.site_page_path(p.id, l) = p_path)
$$;

-- Conteúdo atual → estrutura nova ---------------------------------------------------------------------------

do $$
declare
  nav jsonb := coalesce((select value from public._site_legacy_settings where key = 'navigation'), '{}'::jsonb);
  foot jsonb := coalesce((select value from public._site_legacy_settings where key = 'footer'), '{}'::jsonb);
  lab jsonb := coalesce((select value from public._site_legacy_settings where key = 'labels'), '{}'::jsonb);
  msg jsonb := coalesce((select value from public._site_legacy_settings where key = 'message_templates'), '{}'::jsonb);
  empty3 jsonb := '{"pt":"","en":"","es":""}'::jsonb;
  home_id uuid := gen_random_uuid();
  catalog_id uuid := gen_random_uuid();
  menu_id uuid := gen_random_uuid();
  header_id uuid := gen_random_uuid();
  footer_id uuid := gen_random_uuid();
  b_paths uuid; b_custom uuid; b_values uuid; b_story uuid;
  link_catalog jsonb; link_custom jsonb; link_story jsonb; link_paths jsonb; link_wa jsonb;
  item record;
  new_id uuid;
begin
  -- Páginas de sistema. Os SEO vêm dos antigos.
  insert into public.site_pages (id, system_key, slug, title, seo, marked, sort_order, updated_by)
  select home_id, 'home', empty3, '{"pt":"Início","en":"Home","es":"Inicio"}'::jsonb, coalesce(l.seo, '{}'::jsonb), true, 0, null
    from (select 1) x left join public._site_legacy_pages l on l.key = 'home';
  insert into public.site_pages (id, system_key, slug, title, seo, marked, sort_order, updated_by)
  select catalog_id, 'catalog', '{"pt":"catalog","en":"","es":""}'::jsonb,
         '{"pt":"Catálogo","en":"Catalogue","es":"Catálogo"}'::jsonb, coalesce(l.seo, '{}'::jsonb), true, 1, null
    from (select 1) x left join public._site_legacy_pages l on l.key = 'catalog';

  -- Páginas novas: o `key` antigo era um uuid em texto, reaproveitado como id.
  insert into public.site_pages (id, slug, title, seo, marked, sort_order, updated_by)
  select l.key::uuid, jsonb_build_object('pt', l.slug, 'en', '', 'es', ''), l.title, l.seo, l.published,
         2 + row_number() over (order by l.slug), null
    from public._site_legacy_pages l
   where l.kind = 'custom';

  -- Blocos: o id antigo é reaproveitado. Cada tipo da Início tem a sua âncora.
  insert into public.site_blocks (id, component, schema_version, scope, content, anchor, updated_by)
  select b.id, b.type, 1, 'page', b.content,
         case b.type when 'paths' then 'paths' when 'custom' then 'custom' when 'values' then 'values'
                     when 'story' then 'story' when 'markets' then 'markets' when 'collections' then 'collections'
                     else null end,
         null
    from public._site_legacy_blocks b;

  insert into public.site_page_blocks (page_id, block_id, sort_order, visible)
  select case b.page_key when 'home' then home_id when 'catalog' then catalog_id else b.page_key::uuid end,
         b.id, b.sort_order, b.visible
    from public._site_legacy_blocks b;

  select id into b_paths from public.site_blocks b
   where b.component = 'paths' and exists (select 1 from public.site_page_blocks pb where pb.block_id = b.id and pb.page_id = home_id);
  select id into b_custom from public.site_blocks b
   where b.component = 'custom' and exists (select 1 from public.site_page_blocks pb where pb.block_id = b.id and pb.page_id = home_id);
  select id into b_values from public.site_blocks b
   where b.component = 'values' and exists (select 1 from public.site_page_blocks pb where pb.block_id = b.id and pb.page_id = home_id);
  select id into b_story from public.site_blocks b
   where b.component = 'story' and exists (select 1 from public.site_page_blocks pb where pb.block_id = b.id and pb.page_id = home_id);

  link_catalog := jsonb_build_object('kind', 'page', 'pageId', catalog_id);
  link_paths := case when b_paths is null then jsonb_build_object('kind', 'page', 'pageId', home_id)
                     else jsonb_build_object('kind', 'anchor', 'pageId', home_id, 'blockId', b_paths) end;
  link_custom := case when b_custom is null then jsonb_build_object('kind', 'page', 'pageId', home_id)
                      else jsonb_build_object('kind', 'anchor', 'pageId', home_id, 'blockId', b_custom) end;
  link_story := case when b_story is null then jsonb_build_object('kind', 'page', 'pageId', home_id)
                     else jsonb_build_object('kind', 'anchor', 'pageId', home_id, 'blockId', b_story) end;
  link_wa := jsonb_build_object('kind', 'whatsapp',
                                'message', coalesce(msg -> 'custom', empty3));

  -- Os botões deixam de ter destino fixo no código: cada um ganha o seu link.
  update public.site_blocks b set content = content || jsonb_build_object(
           'ctaPrimaryLink', link_paths, 'ctaSecondaryLink', link_story)
   where b.component = 'hero';
  update public.site_blocks b set content = content || jsonb_build_object(
           'signatureLink', link_catalog, 'customLink', link_custom)
   where b.component = 'paths';
  update public.site_blocks b set content = content || jsonb_build_object(
           'viewAllLink', link_catalog,
           'printCta', coalesce(lab -> 'printCta', empty3), 'closeLabel', coalesce(lab -> 'close', empty3))
   where b.component = 'collections';
  update public.site_blocks b set content = content || jsonb_build_object('ctaLink', link_wa)
   where b.component = 'custom';
  update public.site_blocks b set content = content || jsonb_build_object(
           'ctaSignatureLink', link_catalog, 'ctaCustomLink', link_wa)
   where b.component = 'finalCta';
  update public.site_blocks b set content = content || jsonb_build_object(
           'printCta', coalesce(lab -> 'printCta', empty3), 'closeLabel', coalesce(lab -> 'close', empty3))
   where b.component = 'catalogHeader';
  update public.site_blocks b set content = content || jsonb_build_object('ctaLink', link_wa)
   where b.component = 'catalogCustom';
  -- O convite genérico escolhia uma ação fixa; passa a ter um link.
  update public.site_blocks b
     set content = (content - 'action') || jsonb_build_object('link',
           case content ->> 'action'
             when 'catalog' then link_catalog
             when 'generic' then jsonb_build_object('kind', 'whatsapp', 'message', coalesce(msg -> 'generic', empty3))
             else link_wa end)
   where b.component = 'invite';

  -- Menu principal: os quatro links do cabeçalho de antes.
  insert into public.site_menus (id, name, updated_by) values (menu_id, 'Menu principal', null);
  insert into public.site_menu_items (menu_id, sort_order, label, link)
  select menu_id, t.ord, coalesce(nav -> t.key, jsonb_build_object('pt', t.fallback, 'en', t.fallback, 'es', t.fallback)), t.link
    from (values
      (1, 'collections', 'Coleções', link_catalog),
      (2, 'custom', 'Personalizado', link_custom),
      (3, 'brand', 'A marca',
         case when b_values is null then jsonb_build_object('kind', 'page', 'pageId', home_id)
              else jsonb_build_object('kind', 'anchor', 'pageId', home_id, 'blockId', b_values) end),
      (4, 'story', 'A história', link_story)
    ) as t(ord, key, fallback, link);

  -- Cabeçalho e rodapé padrão.
  insert into public.site_layouts (id, region, component, name, content, is_default, updated_by)
  values (header_id, 'header', 'header.standard', 'Cabeçalho padrão',
          jsonb_build_object(
            'menuId', menu_id,
            'ctaLabel', coalesce(nav -> 'headerCta', jsonb_build_object('pt', 'Ver prints', 'en', 'See the prints', 'es', 'Ver los prints')),
            'ctaLink', link_paths,
            'languageSwitcher', true, 'sticky', true),
          true, null);
  insert into public.site_layouts (id, region, component, name, content, is_default, updated_by)
  values (footer_id, 'footer', 'footer.columns', 'Rodapé padrão',
          jsonb_build_object(
            'tagline', coalesce(foot -> 'tagline', empty3),
            'columns', jsonb_build_array(jsonb_build_object(
                         'title', jsonb_build_object('pt', 'Explorar', 'en', 'Explore', 'es', 'Explorar'),
                         'menuId', menu_id)),
            'showWhatsapp', true, 'showEmail', true, 'showInstagram', true,
            'copyright', empty3),
          true, null);
end $$;

drop table public._site_legacy_pages;
drop table public._site_legacy_blocks;
drop table public._site_legacy_settings;

-- Instantâneo (formato 6) ----------------------------------------------------------------------------------

-- Uma página como é publicada: endereços, SEO, layouts e os blocos visíveis, por ordem.
create function public.site_page_snapshot(p_page uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', p.id, 'systemKey', p.system_key, 'parentId', p.parent_id, 'slug', p.slug,
    'paths', jsonb_build_object('pt', public.site_page_path(p.id, 'pt'),
                                'en', public.site_page_path(p.id, 'en'),
                                'es', public.site_page_path(p.id, 'es')),
    'title', p.title, 'seo', p.seo, 'headerId', p.header_id, 'footerId', p.footer_id,
    'blocks', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', b.id, 'component', b.component, 'schemaVersion', b.schema_version,
               'shared', b.scope = 'shared', 'name', b.name, 'content', b.content,
               'appearance', b.appearance, 'anchor', b.anchor)
             order by pb.sort_order, b.id)
        from public.site_page_blocks pb join public.site_blocks b on b.id = pb.block_id
       where pb.page_id = p.id and pb.visible), '[]'::jsonb))
    from public.site_pages p where p.id = p_page
$$;

create or replace function public.site_draft_snapshot() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'format', 6,
    'settings', coalesce((select jsonb_object_agg(key, value) from public.site_settings), '{}'::jsonb),
    'menus', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', m.id, 'name', m.name,
               'items', coalesce((
                 select jsonb_agg(jsonb_build_object(
                          'id', i.id, 'parentId', i.parent_id, 'label', i.label, 'link', i.link)
                        order by i.sort_order, i.id)
                   from public.site_menu_items i where i.menu_id = m.id and i.visible), '[]'::jsonb))
             order by m.id)
        from public.site_menus m), '[]'::jsonb),
    'layouts', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', l.id, 'region', l.region, 'component', l.component, 'schemaVersion', l.schema_version,
               'name', l.name, 'content', l.content, 'isDefault', l.is_default)
             order by l.id)
        from public.site_layouts l), '[]'::jsonb),
    'pages', coalesce((
      select jsonb_agg(public.site_page_snapshot(p.id) order by public.site_page_path(p.id, 'pt'), p.id)
        from public.site_pages p where p.marked), '[]'::jsonb),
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

-- Que grupos mudaram entre duas versões (settings.*, showcase.*, menus, layouts, pages, fairs, redirects).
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
      select s.k, coalesce(p_old -> s.k, '[]'::jsonb), coalesce(p_new -> s.k, '[]'::jsonb)
        from unnest(array['menus', 'layouts', 'pages', 'fairs', 'redirects']) s(k)
    ) x
   where x.o is distinct from x.n
$$;

-- O que está no ar agora, por item (para os selos «No ar» do CMS).
create or replace function public.site_live_ids() returns table (kind text, id text)
language plpgsql stable security definer set search_path = public as $$
declare
  r public.site_releases := public.site_live_release();
  pages jsonb;
begin
  if not public.has_action('site.view') then
    raise exception 'forbidden';
  end if;
  if r.id is null then
    return;
  end if;
  pages := case when jsonb_typeof(r.snapshot -> 'pages') = 'array' then r.snapshot -> 'pages' else '[]'::jsonb end;
  return query
    select 'collection'::text, e ->> 'id'
      from jsonb_array_elements(coalesce(r.snapshot -> 'showcase' -> 'collections', '[]'::jsonb)) e
    union all
    select 'product'::text, e ->> 'id'
      from jsonb_array_elements(coalesce(r.snapshot -> 'showcase' -> 'products', '[]'::jsonb)) e
    union all
    select 'fair'::text, e ->> 'id'
      from jsonb_array_elements(coalesce(r.snapshot -> 'fairs', '[]'::jsonb)) e
    union all
    select 'page'::text, e ->> 'id' from jsonb_array_elements(pages) e;
end $$;

-- Restaurar uma versão ---------------------------------------------------------------------------------------

-- Traz de volta, na cópia de trabalho, o que a versão tinha: configurações, vitrine, redirecionamentos, menus,
-- layouts e páginas. Os blocos de uma página que a versão não mostrava ficam ocultos (o conteúdo mantém-se).
create or replace function public.site_revert_content(p_release uuid, p_note text) returns int
language plpgsql security definer set search_path = public as $$
declare
  source public.site_releases;
  latest public.site_releases;
  created int;
  restored jsonb;
  cols jsonb;
  prods jsonb;
  item jsonb;
  blk jsonb;
  pg uuid;
begin
  if not public.has_action('site.publish') then
    raise exception 'forbidden';
  end if;
  perform pg_advisory_xact_lock(hashtext('site_publish'));

  select * into source from public.site_releases where id = p_release;
  if not found then
    raise exception 'release_not_found';
  end if;
  if coalesce((source.snapshot ->> 'format')::int, 0) < 6 then
    raise exception 'release_format_old';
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

  -- Menus: os da versão, com os itens que estavam visíveis.
  for item in select value from jsonb_array_elements(coalesce(restored -> 'menus', '[]'::jsonb)) loop
    insert into public.site_menus (id, name, updated_by)
    values ((item ->> 'id')::uuid, item ->> 'name', auth.uid())
    on conflict (id) do update
       set name = excluded.name, version = site_menus.version + 1, updated_at = now(), updated_by = auth.uid();
    delete from public.site_menu_items where menu_id = (item ->> 'id')::uuid;
    insert into public.site_menu_items (id, menu_id, parent_id, sort_order, label, link, visible)
    select (i ->> 'id')::uuid, (item ->> 'id')::uuid, nullif(i ->> 'parentId', '')::uuid, t.ord::int,
           i -> 'label', i -> 'link', true
      from jsonb_array_elements(item -> 'items') with ordinality t(i, ord);
  end loop;

  -- Layouts, com o padrão da versão.
  update public.site_layouts set is_default = false where is_default;
  for item in select value from jsonb_array_elements(coalesce(restored -> 'layouts', '[]'::jsonb)) loop
    insert into public.site_layouts (id, region, component, schema_version, name, content, is_default, updated_by)
    values ((item ->> 'id')::uuid, item ->> 'region', item ->> 'component',
            coalesce((item ->> 'schemaVersion')::int, 1), item ->> 'name', item -> 'content',
            coalesce((item ->> 'isDefault')::boolean, false), auth.uid())
    on conflict (id) do update
       set region = excluded.region, component = excluded.component, schema_version = excluded.schema_version,
           name = excluded.name, content = excluded.content, is_default = excluded.is_default,
           version = site_layouts.version + 1, updated_at = now(), updated_by = auth.uid();
  end loop;

  -- Páginas: as que a versão não tinha saem do site (continuam na cópia de trabalho).
  update public.site_pages p
     set marked = false, version = p.version + 1, updated_at = now(), updated_by = auth.uid()
   where p.marked
     and not exists (select 1 from jsonb_array_elements(restored -> 'pages') x where (x ->> 'id')::uuid = p.id);

  -- 1.ª passagem: a página, sem o pai (que pode ainda não existir).
  for item in select value from jsonb_array_elements(restored -> 'pages') loop
    insert into public.site_pages (id, system_key, slug, title, seo, header_id, footer_id, marked, updated_by)
    values ((item ->> 'id')::uuid, item ->> 'systemKey', item -> 'slug', item -> 'title', item -> 'seo',
            (select l.id from public.site_layouts l where l.id = nullif(item ->> 'headerId', '')::uuid),
            (select l.id from public.site_layouts l where l.id = nullif(item ->> 'footerId', '')::uuid),
            true, auth.uid())
    on conflict (id) do update
       set slug = excluded.slug, title = excluded.title, seo = excluded.seo,
           header_id = excluded.header_id, footer_id = excluded.footer_id, marked = true,
           version = site_pages.version + 1, updated_at = now(), updated_by = auth.uid();
  end loop;
  -- 2.ª passagem: os pais.
  for item in select value from jsonb_array_elements(restored -> 'pages') loop
    update public.site_pages p
       set parent_id = (select x.id from public.site_pages x where x.id = nullif(item ->> 'parentId', '')::uuid)
     where p.id = (item ->> 'id')::uuid and p.system_key is null;
  end loop;

  -- Blocos de cada página.
  for item in select value from jsonb_array_elements(restored -> 'pages') loop
    pg := (item ->> 'id')::uuid;
    -- O que a página tinha e a versão não mostrava fica oculto.
    update public.site_page_blocks pb set visible = false
     where pb.page_id = pg and pb.visible
       and not exists (select 1 from jsonb_array_elements(item -> 'blocks') x where (x ->> 'id')::uuid = pb.block_id);
    for blk in select value from jsonb_array_elements(item -> 'blocks') loop
      insert into public.site_blocks (id, component, schema_version, name, scope, content, appearance, anchor, updated_by)
      values ((blk ->> 'id')::uuid, blk ->> 'component', coalesce((blk ->> 'schemaVersion')::int, 1),
              blk ->> 'name', case when (blk ->> 'shared')::boolean then 'shared' else 'page' end,
              blk -> 'content', coalesce(blk -> 'appearance', '{}'::jsonb), blk ->> 'anchor', auth.uid())
      on conflict (id) do update
         set component = excluded.component, schema_version = excluded.schema_version, name = excluded.name,
             scope = excluded.scope, content = excluded.content, appearance = excluded.appearance,
             anchor = excluded.anchor, version = site_blocks.version + 1, updated_at = now(), updated_by = auth.uid();
    end loop;
    insert into public.site_page_blocks (page_id, block_id, sort_order, visible)
    select pg, (b.value ->> 'id')::uuid, b.ord::int, true
      from jsonb_array_elements(item -> 'blocks') with ordinality b(value, ord)
    on conflict (page_id, block_id) do update set sort_order = excluded.sort_order, visible = true;
  end loop;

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

  if restored ? 'redirects' then
    delete from public.site_redirects r
     where not exists (select 1 from jsonb_array_elements(restored -> 'redirects') x where x ->> 'from' = r.from_path);
    insert into public.site_redirects (from_path, to_target, status_code, updated_by)
    select x ->> 'from', x ->> 'to', (x ->> 'status')::int, auth.uid()
      from jsonb_array_elements(restored -> 'redirects') x
    on conflict (from_path) do update
       set to_target = excluded.to_target, status_code = excluded.status_code,
           version = site_redirects.version + 1, updated_at = now(), updated_by = auth.uid()
     where (site_redirects.to_target, site_redirects.status_code)
           is distinct from (excluded.to_target, excluded.status_code);
  end if;

  return created;
end $$;

-- Restaurar também as feiras da versão e esperar que não haja publicação agendada.
create or replace function public.site_revert(p_release uuid, p_note text) returns int
language plpgsql security definer set search_path = public as $$
declare
  created int;
  restored public.site_releases;
  refs uuid[];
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

  -- Feiras: exatamente as da versão (edições apagadas do ERP desde então ficam de fora).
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

-- Comandos: páginas -----------------------------------------------------------------------------------------

-- Valida o que uma página pode ter como pai e como endereço; lança o erro certo.
create function public.site_check_page_place(p_page uuid, p_parent uuid, p_slug jsonb, p_system text) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.site_is_slug_map(p_slug) then
    raise exception 'page_invalid';
  end if;
  if p_system is distinct from 'home' and (p_slug ->> 'pt') = '' then
    raise exception 'page_invalid';
  end if;
  if p_parent is not null then
    if not exists (select 1 from public.site_pages where id = p_parent) or p_parent = p_page then
      raise exception 'page_parent_invalid';
    end if;
    -- No máximo três níveis, e nunca debaixo de si mesma.
    if public.site_page_depth(p_parent) >= 3 then
      raise exception 'page_parent_invalid';
    end if;
    if p_page is not null and exists (
         with recursive up as (
           select id, parent_id from public.site_pages where id = p_parent
           union all
           select p.id, p.parent_id from public.site_pages p join up on p.id = up.parent_id)
         select 1 from up where id = p_page) then
      raise exception 'page_parent_invalid';
    end if;
  end if;
  if public.site_path_taken(p_page, p_parent, p_slug) then
    raise exception 'page_slug_taken';
  end if;
end $$;

create function public.site_create_page(p_parent uuid, p_slug jsonb, p_title jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  created uuid;
begin
  if not public.has_action('site.structure') then
    raise exception 'forbidden';
  end if;
  if not public.site_is_translatable(p_title, 80) or btrim(p_title ->> 'pt') = '' then
    raise exception 'page_invalid';
  end if;
  if (select count(*) from public.site_pages where system_key is null) >= 100 then
    raise exception 'page_limit';
  end if;
  perform public.site_check_page_place(null, p_parent, p_slug, null);
  insert into public.site_pages (parent_id, slug, title, sort_order)
  values (p_parent, p_slug, p_title,
          coalesce((select max(sort_order) from public.site_pages where parent_id is not distinct from p_parent), 0) + 1)
  returning id into created;
  return created;
end $$;

-- Título e SEO pedem `site.edit`; endereço, pai, layouts e «entra no site» pedem `site.structure`.
create function public.site_save_page(
  p_page uuid, p_slug jsonb, p_title jsonb, p_seo jsonb, p_parent uuid,
  p_header uuid, p_footer uuid, p_marked boolean, p_version int
) returns int
language plpgsql security definer set search_path = public as $$
declare
  old public.site_pages;
  next_version int;
  structural boolean;
begin
  select * into old from public.site_pages where id = p_page;
  if not found then
    raise exception 'page_not_found';
  end if;
  structural := (old.slug, old.parent_id, old.header_id, old.footer_id, old.marked)
                is distinct from (p_slug, p_parent, p_header, p_footer, p_marked);
  if not public.has_action(case when structural then 'site.structure' else 'site.edit' end) then
    raise exception 'forbidden';
  end if;
  if not public.site_is_translatable(p_title, 80) or btrim(p_title ->> 'pt') = '' or jsonb_typeof(p_seo) <> 'object' then
    raise exception 'page_invalid';
  end if;
  if old.system_key is not null and (old.slug, old.parent_id) is distinct from (p_slug, p_parent) then
    raise exception 'page_system';
  end if;
  if old.system_key is null and (old.slug, old.parent_id) is distinct from (p_slug, p_parent) then
    perform public.site_check_page_place(p_page, p_parent, p_slug, old.system_key);
  end if;
  if p_header is not null and not exists (select 1 from public.site_layouts where id = p_header and region = 'header') then
    raise exception 'layout_not_found';
  end if;
  if p_footer is not null and not exists (select 1 from public.site_layouts where id = p_footer and region = 'footer') then
    raise exception 'layout_not_found';
  end if;
  update public.site_pages
     set slug = p_slug, title = p_title, seo = p_seo, parent_id = p_parent, header_id = p_header,
         footer_id = p_footer, marked = p_marked, version = version + 1, updated_at = now(), updated_by = auth.uid()
   where id = p_page and version = p_version
  returning version into next_version;
  if not found then
    raise exception 'version_conflict';
  end if;
  return next_version;
end $$;

create function public.site_delete_page(p_page uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  old public.site_pages;
  blocks uuid[];
begin
  if not public.has_action('site.structure') then
    raise exception 'forbidden';
  end if;
  select * into old from public.site_pages where id = p_page;
  if not found then
    raise exception 'page_not_found';
  end if;
  if old.system_key is not null then
    raise exception 'page_system';
  end if;
  if exists (select 1 from public.site_pages where parent_id = p_page) then
    raise exception 'page_has_children';
  end if;
  -- Primeiro as colocações, depois os blocos próprios que ficaram sem página (os partilhados ficam na biblioteca).
  blocks := array(select block_id from public.site_page_blocks where page_id = p_page);
  delete from public.site_page_blocks where page_id = p_page;
  delete from public.site_blocks b
   where b.id = any (blocks) and b.scope = 'page'
     and not exists (select 1 from public.site_page_blocks other where other.block_id = b.id);
  delete from public.site_pages where id = p_page;
end $$;

-- Copia uma página: os blocos próprios são copiados, os partilhados são colocados também.
create function public.site_duplicate_page(p_page uuid, p_slug jsonb, p_title jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  old public.site_pages;
  created uuid;
  item record;
  copy uuid;
begin
  if not public.has_action('site.structure') then
    raise exception 'forbidden';
  end if;
  select * into old from public.site_pages where id = p_page;
  if not found then
    raise exception 'page_not_found';
  end if;
  if not public.site_is_translatable(p_title, 80) or btrim(p_title ->> 'pt') = '' then
    raise exception 'page_invalid';
  end if;
  if (select count(*) from public.site_pages where system_key is null) >= 100 then
    raise exception 'page_limit';
  end if;
  perform public.site_check_page_place(null, old.parent_id, p_slug, null);
  insert into public.site_pages (parent_id, slug, title, seo, header_id, footer_id, sort_order)
  values (old.parent_id, p_slug, p_title, old.seo, old.header_id, old.footer_id,
          coalesce((select max(sort_order) from public.site_pages where parent_id is not distinct from old.parent_id), 0) + 1)
  returning id into created;

  for item in
    select b.*, pb.sort_order as place_order, pb.visible as place_visible
      from public.site_page_blocks pb join public.site_blocks b on b.id = pb.block_id
     where pb.page_id = p_page order by pb.sort_order
  loop
    if item.scope = 'shared' then
      insert into public.site_page_blocks (page_id, block_id, sort_order, visible)
      values (created, item.id, item.place_order, item.place_visible);
    else
      insert into public.site_blocks (component, schema_version, scope, content, appearance, anchor, updated_by)
      values (item.component, item.schema_version, 'page', item.content, item.appearance, item.anchor, auth.uid())
      returning id into copy;
      insert into public.site_page_blocks (page_id, block_id, sort_order, visible)
      values (created, copy, item.place_order, item.place_visible);
    end if;
  end loop;
  return created;
end $$;

-- Comandos: blocos ------------------------------------------------------------------------------------------

-- Coloca um bloco novo (ou um partilhado) numa página, na posição dada (no fim se nula).
create function public.site_add_block(
  p_page uuid, p_component text, p_content jsonb, p_appearance jsonb, p_shared uuid, p_position int
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  created uuid;
  place int;
begin
  if not public.has_action('site.structure') then
    raise exception 'forbidden';
  end if;
  if not exists (select 1 from public.site_pages where id = p_page) then
    raise exception 'page_not_found';
  end if;
  if (select count(*) from public.site_page_blocks where page_id = p_page) >= 60 then
    raise exception 'block_limit';
  end if;
  place := coalesce(p_position,
                    coalesce((select max(sort_order) from public.site_page_blocks where page_id = p_page), 0) + 1);
  update public.site_page_blocks set sort_order = sort_order + 1 where page_id = p_page and sort_order >= place;

  if p_shared is not null then
    if not exists (select 1 from public.site_blocks where id = p_shared and scope = 'shared')
       or exists (select 1 from public.site_page_blocks where page_id = p_page and block_id = p_shared) then
      raise exception 'block_invalid';
    end if;
    insert into public.site_page_blocks (page_id, block_id, sort_order) values (p_page, p_shared, place);
    return p_shared;
  end if;

  if p_content is null or jsonb_typeof(p_content) <> 'object' or coalesce(char_length(p_component), 0) < 2 then
    raise exception 'block_invalid';
  end if;
  insert into public.site_blocks (component, content, appearance, updated_by)
  values (p_component, p_content, coalesce(p_appearance, '{}'::jsonb), auth.uid())
  returning id into created;
  insert into public.site_page_blocks (page_id, block_id, sort_order) values (p_page, created, place);
  return created;
end $$;

-- Guarda o conteúdo, a aparência, a âncora e o nome de um bloco (de um bloco partilhado, em todas as páginas).
create function public.site_save_block(
  p_block uuid, p_content jsonb, p_appearance jsonb, p_anchor text, p_name text, p_schema int, p_version int
) returns int
language plpgsql security definer set search_path = public as $$
declare
  next_version int;
  scope_of text;
begin
  if not public.has_action('site.edit') then
    raise exception 'forbidden';
  end if;
  if p_content is null or jsonb_typeof(p_content) <> 'object'
     or p_appearance is null or jsonb_typeof(p_appearance) <> 'object' then
    raise exception 'block_invalid';
  end if;
  select scope into scope_of from public.site_blocks where id = p_block;
  if not found then
    raise exception 'block_not_found';
  end if;
  if scope_of = 'shared' and (p_name is null or btrim(p_name) = '') then
    raise exception 'block_invalid';
  end if;
  -- A âncora é única em cada página onde o bloco está.
  if p_anchor is not null and exists (
       select 1
         from public.site_page_blocks mine
         join public.site_page_blocks other on other.page_id = mine.page_id and other.block_id <> mine.block_id
         join public.site_blocks b on b.id = other.block_id
        where mine.block_id = p_block and b.anchor = p_anchor) then
    raise exception 'block_anchor_taken';
  end if;
  update public.site_blocks
     set content = p_content, appearance = p_appearance, anchor = nullif(p_anchor, ''),
         name = nullif(btrim(p_name), ''), schema_version = p_schema,
         version = version + 1, updated_at = now(), updated_by = auth.uid()
   where id = p_block and version = p_version
  returning version into next_version;
  if not found then
    raise exception 'version_conflict';
  end if;
  return next_version;
end $$;

-- Mostrar ou ocultar um bloco numa página (não toca no conteúdo nem na versão do bloco).
create function public.site_set_block_visible(p_page uuid, p_block uuid, p_visible boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.has_action('site.edit') then
    raise exception 'forbidden';
  end if;
  update public.site_page_blocks set visible = p_visible where page_id = p_page and block_id = p_block;
  if not found then
    raise exception 'block_not_found';
  end if;
end $$;

-- Nova ordem dos blocos de uma página (o primeiro fica com 1). Ids que não são da página são ignorados.
create function public.site_reorder_blocks(p_page uuid, p_ids uuid[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.has_action('site.structure') then
    raise exception 'forbidden';
  end if;
  if not exists (select 1 from public.site_pages where id = p_page) then
    raise exception 'page_not_found';
  end if;
  update public.site_page_blocks pb set sort_order = o.ord
    from unnest(p_ids) with ordinality o(id, ord)
   where pb.page_id = p_page and pb.block_id = o.id;
end $$;

-- Tira um bloco da página; se era próprio, apaga-o. Um partilhado só sai desta página.
create function public.site_remove_block(p_page uuid, p_block uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  scope_of text;
begin
  if not public.has_action('site.structure') then
    raise exception 'forbidden';
  end if;
  delete from public.site_page_blocks where page_id = p_page and block_id = p_block;
  if not found then
    raise exception 'block_not_found';
  end if;
  select scope into scope_of from public.site_blocks where id = p_block;
  if scope_of = 'page' then
    delete from public.site_blocks where id = p_block;
  end if;
end $$;

-- Copia um bloco para a mesma página, logo a seguir.
create function public.site_duplicate_block(p_page uuid, p_block uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  src public.site_blocks;
  place int;
  created uuid;
begin
  if not public.has_action('site.structure') then
    raise exception 'forbidden';
  end if;
  select b.* into src from public.site_blocks b
   join public.site_page_blocks pb on pb.block_id = b.id and pb.page_id = p_page
   where b.id = p_block;
  if not found then
    raise exception 'block_not_found';
  end if;
  if (select count(*) from public.site_page_blocks where page_id = p_page) >= 60 then
    raise exception 'block_limit';
  end if;
  select sort_order + 1 into place from public.site_page_blocks where page_id = p_page and block_id = p_block;
  update public.site_page_blocks set sort_order = sort_order + 1 where page_id = p_page and sort_order >= place;
  insert into public.site_blocks (component, schema_version, scope, content, appearance, updated_by)
  values (src.component, src.schema_version, 'page', src.content, src.appearance, auth.uid())
  returning id into created;
  insert into public.site_page_blocks (page_id, block_id, sort_order) values (p_page, created, place);
  return created;
end $$;

-- Passa um bloco da página para a biblioteca, com nome.
create function public.site_share_block(p_block uuid, p_name text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.has_action('site.structure') then
    raise exception 'forbidden';
  end if;
  if p_name is null or btrim(p_name) = '' or char_length(btrim(p_name)) > 80 then
    raise exception 'block_invalid';
  end if;
  update public.site_blocks
     set scope = 'shared', name = btrim(p_name), version = version + 1, updated_at = now(), updated_by = auth.uid()
   where id = p_block and scope = 'page';
  if not found then
    raise exception 'block_not_found';
  end if;
end $$;

-- Desvincula: esta página fica com uma cópia própria do bloco partilhado; as outras não mudam.
create function public.site_unshare_block(p_page uuid, p_block uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  src public.site_blocks;
  place public.site_page_blocks;
  created uuid;
begin
  if not public.has_action('site.structure') then
    raise exception 'forbidden';
  end if;
  select b.* into src from public.site_blocks b where b.id = p_block and b.scope = 'shared';
  select * into place from public.site_page_blocks where page_id = p_page and block_id = p_block;
  if src.id is null or place.page_id is null then
    raise exception 'block_not_found';
  end if;
  insert into public.site_blocks (component, schema_version, scope, content, appearance, anchor, updated_by)
  values (src.component, src.schema_version, 'page', src.content, src.appearance, src.anchor, auth.uid())
  returning id into created;
  delete from public.site_page_blocks where page_id = p_page and block_id = p_block;
  insert into public.site_page_blocks (page_id, block_id, sort_order, visible)
  values (p_page, created, place.sort_order, place.visible);
  return created;
end $$;

-- Só se apaga da biblioteca um bloco partilhado que nenhuma página usa.
create function public.site_delete_shared_block(p_block uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.has_action('site.structure') then
    raise exception 'forbidden';
  end if;
  if not exists (select 1 from public.site_blocks where id = p_block and scope = 'shared') then
    raise exception 'block_not_found';
  end if;
  if exists (select 1 from public.site_page_blocks where block_id = p_block) then
    raise exception 'block_in_use';
  end if;
  delete from public.site_blocks where id = p_block;
end $$;

-- Comandos: menus -------------------------------------------------------------------------------------------

create function public.site_create_menu(p_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  created uuid;
begin
  if not public.has_action('site.menus') then
    raise exception 'forbidden';
  end if;
  if p_name is null or char_length(btrim(p_name)) not between 1 and 80 then
    raise exception 'menu_invalid';
  end if;
  if (select count(*) from public.site_menus) >= 30 then
    raise exception 'menu_invalid';
  end if;
  insert into public.site_menus (name) values (btrim(p_name)) returning id into created;
  return created;
end $$;

-- Guarda o nome e substitui todos os itens. `p_items`: [{id, parentId, label, link, visible}] por ordem.
create function public.site_save_menu(p_menu uuid, p_name text, p_items jsonb, p_version int) returns int
language plpgsql security definer set search_path = public as $$
declare
  next_version int;
  item jsonb;
begin
  if not public.has_action('site.menus') then
    raise exception 'forbidden';
  end if;
  if p_name is null or char_length(btrim(p_name)) not between 1 and 80
     or p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 60 then
    raise exception 'menu_invalid';
  end if;
  update public.site_menus
     set name = btrim(p_name), version = version + 1, updated_at = now(), updated_by = auth.uid()
   where id = p_menu and version = p_version
  returning version into next_version;
  if not found then
    if exists (select 1 from public.site_menus where id = p_menu) then
      raise exception 'version_conflict';
    end if;
    raise exception 'menu_not_found';
  end if;

  delete from public.site_menu_items where menu_id = p_menu;
  for item in select value from jsonb_array_elements(p_items) loop
    if jsonb_typeof(item) <> 'object' or jsonb_typeof(item -> 'link') <> 'object' then
      raise exception 'menu_invalid';
    end if;
  end loop;
  insert into public.site_menu_items (id, menu_id, parent_id, sort_order, label, link, visible)
  select (i ->> 'id')::uuid, p_menu, nullif(i ->> 'parentId', '')::uuid, t.ord::int, i -> 'label', i -> 'link',
         coalesce((i ->> 'visible')::boolean, true)
    from jsonb_array_elements(p_items) with ordinality t(i, ord);
  -- Dois níveis, no máximo.
  if exists (select 1 from public.site_menu_items c join public.site_menu_items p on p.id = c.parent_id
              where c.menu_id = p_menu and p.parent_id is not null) then
    raise exception 'menu_invalid';
  end if;
  return next_version;
end $$;

create function public.site_delete_menu(p_menu uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.has_action('site.menus') then
    raise exception 'forbidden';
  end if;
  if not exists (select 1 from public.site_menus where id = p_menu) then
    raise exception 'menu_not_found';
  end if;
  -- Em uso: um layout ou um bloco refere o menu pelo id.
  if exists (select 1 from public.site_layouts where content::text like '%' || p_menu::text || '%')
     or exists (select 1 from public.site_blocks where content::text like '%' || p_menu::text || '%') then
    raise exception 'menu_in_use';
  end if;
  delete from public.site_menus where id = p_menu;
end $$;

-- Comandos: layouts (cabeçalhos e rodapés) ------------------------------------------------------------------

create function public.site_create_layout(p_region text, p_component text, p_name text, p_content jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  created uuid;
begin
  if not public.has_action('site.layouts') then
    raise exception 'forbidden';
  end if;
  if p_region not in ('header', 'footer') or p_content is null or jsonb_typeof(p_content) <> 'object'
     or p_name is null or char_length(btrim(p_name)) not between 1 and 80
     or coalesce(char_length(p_component), 0) < 3 then
    raise exception 'layout_invalid';
  end if;
  if (select count(*) from public.site_layouts) >= 30 then
    raise exception 'layout_invalid';
  end if;
  insert into public.site_layouts (region, component, name, content, is_default, updated_by)
  values (p_region, p_component, btrim(p_name), p_content,
          not exists (select 1 from public.site_layouts where region = p_region), auth.uid())
  returning id into created;
  return created;
end $$;

create function public.site_save_layout(p_layout uuid, p_name text, p_content jsonb, p_schema int, p_version int) returns int
language plpgsql security definer set search_path = public as $$
declare
  next_version int;
begin
  if not public.has_action('site.layouts') then
    raise exception 'forbidden';
  end if;
  if p_content is null or jsonb_typeof(p_content) <> 'object'
     or p_name is null or char_length(btrim(p_name)) not between 1 and 80 then
    raise exception 'layout_invalid';
  end if;
  update public.site_layouts
     set name = btrim(p_name), content = p_content, schema_version = p_schema,
         version = version + 1, updated_at = now(), updated_by = auth.uid()
   where id = p_layout and version = p_version
  returning version into next_version;
  if not found then
    if exists (select 1 from public.site_layouts where id = p_layout) then
      raise exception 'version_conflict';
    end if;
    raise exception 'layout_not_found';
  end if;
  return next_version;
end $$;

create function public.site_set_default_layout(p_layout uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  r text;
begin
  if not public.has_action('site.layouts') then
    raise exception 'forbidden';
  end if;
  select region into r from public.site_layouts where id = p_layout;
  if not found then
    raise exception 'layout_not_found';
  end if;
  update public.site_layouts set is_default = false, updated_at = now() where region = r and is_default;
  update public.site_layouts
     set is_default = true, version = version + 1, updated_at = now(), updated_by = auth.uid()
   where id = p_layout;
end $$;

create function public.site_delete_layout(p_layout uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  old public.site_layouts;
begin
  if not public.has_action('site.layouts') then
    raise exception 'forbidden';
  end if;
  select * into old from public.site_layouts where id = p_layout;
  if not found then
    raise exception 'layout_not_found';
  end if;
  if old.is_default then
    raise exception 'layout_default';
  end if;
  if exists (select 1 from public.site_pages where header_id = p_layout or footer_id = p_layout) then
    raise exception 'layout_in_use';
  end if;
  delete from public.site_layouts where id = p_layout;
end $$;

-- Grants ---------------------------------------------------------------------------------------------------

revoke all on function public.site_page_path(uuid, text) from public, anon, authenticated;
revoke all on function public.site_candidate_path(uuid, jsonb, text) from public, anon, authenticated;
revoke all on function public.site_path_taken(uuid, uuid, jsonb) from public, anon, authenticated;
revoke all on function public.site_page_depth(uuid) from public, anon, authenticated;
revoke all on function public.site_page_snapshot(uuid) from public, anon, authenticated;
revoke all on function public.site_check_page_place(uuid, uuid, jsonb, text) from public, anon, authenticated;

revoke all on function public.site_create_page(uuid, jsonb, jsonb) from public, anon;
revoke all on function public.site_save_page(uuid, jsonb, jsonb, jsonb, uuid, uuid, uuid, boolean, int) from public, anon;
revoke all on function public.site_delete_page(uuid) from public, anon;
revoke all on function public.site_duplicate_page(uuid, jsonb, jsonb) from public, anon;
revoke all on function public.site_add_block(uuid, text, jsonb, jsonb, uuid, int) from public, anon;
revoke all on function public.site_save_block(uuid, jsonb, jsonb, text, text, int, int) from public, anon;
revoke all on function public.site_set_block_visible(uuid, uuid, boolean) from public, anon;
revoke all on function public.site_reorder_blocks(uuid, uuid[]) from public, anon;
revoke all on function public.site_remove_block(uuid, uuid) from public, anon;
revoke all on function public.site_duplicate_block(uuid, uuid) from public, anon;
revoke all on function public.site_share_block(uuid, text) from public, anon;
revoke all on function public.site_unshare_block(uuid, uuid) from public, anon;
revoke all on function public.site_delete_shared_block(uuid) from public, anon;
revoke all on function public.site_create_menu(text) from public, anon;
revoke all on function public.site_save_menu(uuid, text, jsonb, int) from public, anon;
revoke all on function public.site_delete_menu(uuid) from public, anon;
revoke all on function public.site_create_layout(text, text, text, jsonb) from public, anon;
revoke all on function public.site_save_layout(uuid, text, jsonb, int, int) from public, anon;
revoke all on function public.site_set_default_layout(uuid) from public, anon;
revoke all on function public.site_delete_layout(uuid) from public, anon;

grant execute on function public.site_create_page(uuid, jsonb, jsonb) to authenticated;
grant execute on function public.site_save_page(uuid, jsonb, jsonb, jsonb, uuid, uuid, uuid, boolean, int) to authenticated;
grant execute on function public.site_delete_page(uuid) to authenticated;
grant execute on function public.site_duplicate_page(uuid, jsonb, jsonb) to authenticated;
grant execute on function public.site_add_block(uuid, text, jsonb, jsonb, uuid, int) to authenticated;
grant execute on function public.site_save_block(uuid, jsonb, jsonb, text, text, int, int) to authenticated;
grant execute on function public.site_set_block_visible(uuid, uuid, boolean) to authenticated;
grant execute on function public.site_reorder_blocks(uuid, uuid[]) to authenticated;
grant execute on function public.site_remove_block(uuid, uuid) to authenticated;
grant execute on function public.site_duplicate_block(uuid, uuid) to authenticated;
grant execute on function public.site_share_block(uuid, text) to authenticated;
grant execute on function public.site_unshare_block(uuid, uuid) to authenticated;
grant execute on function public.site_delete_shared_block(uuid) to authenticated;
grant execute on function public.site_create_menu(text) to authenticated;
grant execute on function public.site_save_menu(uuid, text, jsonb, int) to authenticated;
grant execute on function public.site_delete_menu(uuid) to authenticated;
grant execute on function public.site_create_layout(text, text, text, jsonb) to authenticated;
grant execute on function public.site_save_layout(uuid, text, jsonb, int, int) to authenticated;
grant execute on function public.site_set_default_layout(uuid) to authenticated;
grant execute on function public.site_delete_layout(uuid) to authenticated;

-- As funções recriadas mantêm os grants que já tinham (create or replace); a de ids no ar também.
