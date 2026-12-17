-- Reusable product content blocks (details, learn more, comparison, size guide), linked to categories only.
-- See docs/design/product-content-blocks.md. Not applied by the agent to remote databases.

create function public.site_is_rich_doc(p jsonb) returns boolean
language sql immutable set search_path = public as $$
  select jsonb_typeof(p) = 'object'
     and p ->> 'type' = 'doc'
     and jsonb_typeof(p -> 'content') = 'array'
$$;

create function public.site_rich_has_content(p jsonb) returns boolean
language sql immutable set search_path = public as $$
  select jsonb_path_exists(p, '$.*.content[*] ? (@.type != "paragraph" || exists(@.content))')
$$;

create function public.site_is_comparison_lang(p jsonb) returns boolean
language plpgsql immutable set search_path = public as $$
declare
  c jsonb;
begin
  if jsonb_typeof(p) <> 'object'
     or jsonb_typeof(p -> 'subtitle') <> 'string' or char_length(p ->> 'subtitle') > 160
     or jsonb_typeof(p -> 'columns') <> 'array'
     or jsonb_array_length(p -> 'columns') not between 2 and 3 then
    return false;
  end if;
  for c in select * from jsonb_array_elements(p -> 'columns') loop
    if jsonb_typeof(c) <> 'object'
       or jsonb_typeof(c -> 'heading') <> 'string' or char_length(c ->> 'heading') > 80
       or jsonb_typeof(c -> 'note') <> 'string' or char_length(c ->> 'note') > 200
       or not public.site_is_rich_doc(c -> 'bullets')
       or pg_column_size(c -> 'bullets') > 20000
       or not (c -> 'image_version_id' is null
               or jsonb_typeof(c -> 'image_version_id') = 'null'
               or (jsonb_typeof(c -> 'image_version_id') = 'string'
                   and c ->> 'image_version_id' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')) then
      return false;
    end if;
  end loop;
  return true;
end $$;

create function public.site_is_comparison_body(p jsonb) returns boolean
language sql immutable set search_path = public as $$
  select jsonb_typeof(p) = 'object'
     and (select count(*) from jsonb_object_keys(p)) = 3
     and coalesce((select bool_and(public.site_is_comparison_lang(p -> l))
                     from unnest(array['pt', 'en', 'es']) l), false)
     and (select count(distinct jsonb_array_length(p -> l -> 'columns')) from unnest(array['pt', 'en', 'es']) l) = 1
     and pg_column_size(p) <= 100000
$$;

-- Media versions referenced by a block: the image column plus every versionId / image_version_id inside the body.
create function public.site_block_version_ids(p_image uuid, p_body jsonb) returns setof uuid
language sql immutable set search_path = public as $$
  select distinct t.v from (
    select p_image as v
    union all
    select (j #>> '{}')::uuid
      from jsonb_path_query(p_body, '$.**.versionId') j
     where jsonb_typeof(j) = 'string'
       and (j #>> '{}') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    union all
    select (j #>> '{}')::uuid
      from jsonb_path_query(p_body, '$.**.image_version_id') j
     where jsonb_typeof(j) = 'string'
       and (j #>> '{}') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  ) t where t.v is not null
$$;

create table public.site_content_blocks (
  id               uuid primary key default gen_random_uuid(),
  kind             text not null check (kind in ('details', 'learn_more', 'comparison', 'size_guide')),
  name             text not null check (char_length(btrim(name)) between 1 and 80),
  title            jsonb check (title is null or public.site_is_translatable(title, 120)),
  body             jsonb not null,
  image_version_id uuid references public.media_versions (id) on delete restrict,
  image_alt        jsonb not null default '{"pt": "", "en": "", "es": ""}'
                   check (public.site_is_translatable(image_alt, 200)),
  version          int not null default 1,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  updated_by       uuid default auth.uid(),
  unique (id, kind),
  constraint site_content_blocks_body_check check (
    case kind
      when 'details' then public.site_is_rich_translatable(body)
      when 'learn_more' then public.site_is_rich_translatable(body)
      when 'size_guide' then public.site_is_rich_translatable(body)
      else public.site_is_comparison_body(body)
    end),
  constraint site_content_blocks_kind_title_check check (
    case kind
      when 'details' then title is null
      when 'size_guide' then true
      else title is not null
    end),
  constraint site_content_blocks_image_check check (
    case kind
      when 'size_guide' then true
      else image_version_id is null
    end),
  constraint site_content_blocks_size_guide_check check (
    kind <> 'size_guide' or image_version_id is not null or public.site_rich_has_content(body))
);

create unique index site_content_blocks_name_uniq on public.site_content_blocks (kind, lower(btrim(name)));
create index site_content_blocks_image_idx on public.site_content_blocks (image_version_id);

create table public.site_category_content_blocks (
  category_id uuid not null references public.product_categories (id) on delete cascade,
  kind        text not null,
  block_id    uuid not null,
  updated_at  timestamptz not null default now(),
  updated_by  uuid default auth.uid(),
  primary key (category_id, kind),
  foreign key (block_id, kind) references public.site_content_blocks (id, kind) on delete restrict
);

create index site_category_content_blocks_block_idx on public.site_category_content_blocks (block_id);

alter table public.site_content_blocks enable row level security;
alter table public.site_category_content_blocks enable row level security;

create policy "read content blocks" on public.site_content_blocks for select
  using (public.has_action('site.view'));
create policy "read category content blocks" on public.site_category_content_blocks for select
  using (public.has_action('site.view'));

revoke all on public.site_content_blocks from public, anon, authenticated;
revoke all on public.site_category_content_blocks from public, anon, authenticated;
grant select on public.site_content_blocks to authenticated;
grant select on public.site_category_content_blocks to authenticated;

revoke all on function public.site_is_rich_doc(jsonb) from public, anon;
revoke all on function public.site_rich_has_content(jsonb) from public, anon;
revoke all on function public.site_is_comparison_lang(jsonb) from public, anon;
revoke all on function public.site_is_comparison_body(jsonb) from public, anon;
revoke all on function public.site_block_version_ids(uuid, jsonb) from public, anon;
