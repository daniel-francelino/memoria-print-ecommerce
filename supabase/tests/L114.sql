-- Usage: docker exec -i supabase_db_memoria-print psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 < supabase/tests/L114.sql   (rolls back; ISOLATED/LOCAL DATABASE ONLY, superuser)
-- Needs migrations up to 20270223001400.
-- Covers: site_draft_snapshot format 7 (blocks, categoryBlocks, product categoryId, block images in the media map), and the
-- unchanged shape when no block is linked.
begin;

create function pg_temp.ok(p_ok boolean, p_what text) returns void
language plpgsql as $$
begin
  if p_ok is not true then
    raise exception 'assertion failed: %', p_what;
  end if;
end $$;

create function pg_temp.rich(p_text text default null) returns jsonb
language sql as $$
  select jsonb_build_object('type', 'doc', 'content',
    case when p_text is null then jsonb_build_array(jsonb_build_object('type', 'paragraph'))
         else jsonb_build_array(jsonb_build_object('type', 'paragraph', 'content',
              jsonb_build_array(jsonb_build_object('type', 'text', 'text', p_text)))) end)
$$;

create function pg_temp.tr(p_text text default null) returns jsonb
language sql as $$
  select jsonb_build_object('pt', pg_temp.rich(p_text), 'en', pg_temp.rich(p_text), 'es', pg_temp.rich(p_text))
$$;

create function pg_temp.str(p_text text) returns jsonb
language sql as $$
  select jsonb_build_object('pt', p_text, 'en', p_text, 'es', p_text)
$$;

do $$
declare
  cat uuid; cat2 uuid; prod uuid;
  asset uuid; v_guide uuid; v_body uuid; v_col uuid;
  b_details uuid; b_learn uuid; b_cmp uuid; b_guide uuid;
  snap jsonb; base jsonb; blk jsonb; refs uuid[]; media jsonb;
  col jsonb;
begin
  insert into public.product_categories (name, slug) values ('L114 A', 'l114-a') returning id into cat;
  insert into public.product_categories (name, slug) values ('L114 B', 'l114-b') returning id into cat2;
  insert into public.media_assets (title) values ('l114') returning id into asset;
  insert into public.media_versions (asset_id, version_number, storage_key, checksum, mime, size_bytes, width, height)
    values (asset, 1, 'l114/1', 'c1', 'image/png', 10, 100, 200) returning id into v_guide;
  insert into public.media_versions (asset_id, version_number, storage_key, checksum, mime, size_bytes, width, height)
    values (asset, 2, 'l114/2', 'c2', 'image/png', 10, 100, 100) returning id into v_body;
  insert into public.media_versions (asset_id, version_number, storage_key, checksum, mime, size_bytes, width, height)
    values (asset, 3, 'l114/3', 'c3', 'image/png', 10, 100, 100) returning id into v_col;

  insert into public.products (name, offer, category_id, status)
    values ('L114 print', 'authorial', cat, 'active') returning id into prod;
  alter table public.products disable trigger user;
  update public.products set status = 'active' where id = prod;
  alter table public.products enable trigger user;
  insert into public.site_product_listings (product_id, published) values (prod, true);

  snap := public.site_draft_snapshot();
  perform pg_temp.ok((snap ->> 'format')::int = 7, 'format is 7');
  perform pg_temp.ok(snap -> 'showcase' ? 'blocks' and snap -> 'showcase' ? 'categoryBlocks', 'showcase has blocks and categoryBlocks');
  perform pg_temp.ok(jsonb_typeof(snap -> 'showcase' -> 'blocks') = 'array'
                     and jsonb_typeof(snap -> 'showcase' -> 'categoryBlocks') = 'object', 'blocks array, categoryBlocks object');
  perform pg_temp.ok(not exists (select 1 from jsonb_array_elements(snap -> 'showcase' -> 'blocks') b where b ->> 'id' is not null
                                  and (b ->> 'id')::uuid in (select id from public.site_content_blocks)
                                  and not exists (select 1 from public.site_category_content_blocks l where l.block_id = (b ->> 'id')::uuid)),
                     'unlinked blocks are not in the snapshot');
  base := snap;
  select p into blk from jsonb_array_elements(snap -> 'showcase' -> 'products') p where (p ->> 'id')::uuid = prod;
  perform pg_temp.ok(blk ->> 'categoryId' = cat::text, 'product carries categoryId');
  perform pg_temp.ok(not (base -> 'showcase' -> 'categoryBlocks' ? cat::text), 'no links: category absent from categoryBlocks');
  perform pg_temp.ok((select count(*) from jsonb_array_elements(base -> 'showcase' -> 'blocks') b where (b ->> 'id')::uuid in (
                        select id from public.site_content_blocks where name like 'L114%')) = 0, 'no L114 block before linking');

  insert into public.site_content_blocks (kind, name, title, body)
    values ('details', 'L114 details', null, pg_temp.tr('Papel')) returning id into b_details;
  insert into public.site_content_blocks (kind, name, title, body)
    values ('learn_more', 'L114 learn', pg_temp.str('Saiba mais'),
            jsonb_build_object('pt', jsonb_build_object('type', 'doc', 'content', jsonb_build_array(
              jsonb_build_object('type', 'imageText', 'attrs', jsonb_build_object('versionId', v_body, 'side', 'left'),
                                 'content', jsonb_build_array(jsonb_build_object('type', 'paragraph'))))),
                               'en', pg_temp.rich('a'), 'es', pg_temp.rich('a'))) returning id into b_learn;
  col := jsonb_build_object('heading', 'Tela', 'image_version_id', v_col, 'bullets', pg_temp.rich('Resistente'), 'note', 'Nota');
  insert into public.site_content_blocks (kind, name, title, body)
    values ('comparison', 'L114 cmp', pg_temp.str('Tela vs Poster'),
            jsonb_build_object('pt', jsonb_build_object('subtitle', 's', 'columns', jsonb_build_array(col, col)),
                               'en', jsonb_build_object('subtitle', 's', 'columns', jsonb_build_array(col, col)),
                               'es', jsonb_build_object('subtitle', 's', 'columns', jsonb_build_array(col, col)))) returning id into b_cmp;
  insert into public.site_content_blocks (kind, name, title, body, image_version_id, image_alt)
    values ('size_guide', 'L114 guide', null, pg_temp.tr(), v_guide, pg_temp.str('Guia')) returning id into b_guide;
  insert into public.site_content_blocks (kind, name, title, body)
    values ('details', 'L114 unlinked', null, pg_temp.tr('x'));

  snap := public.site_draft_snapshot();
  perform pg_temp.ok((select count(*) from jsonb_array_elements(snap -> 'showcase' -> 'blocks') b
                       where b ->> 'id' in (b_details::text, b_learn::text, b_cmp::text, b_guide::text)) = 0,
                     'blocks without links stay out of the snapshot');
  perform pg_temp.ok(snap - 'format' - 'showcase' = base - 'format' - 'showcase', 'rest of the snapshot unchanged');
  perform pg_temp.ok(snap -> 'showcase' -> 'products' = base -> 'showcase' -> 'products', 'products unchanged without links');

  insert into public.site_category_content_blocks (category_id, kind, block_id) values
    (cat, 'details', b_details), (cat, 'learn_more', b_learn), (cat, 'comparison', b_cmp), (cat, 'size_guide', b_guide),
    (cat2, 'details', b_details);

  snap := public.site_draft_snapshot();
  perform pg_temp.ok((select count(*) from jsonb_array_elements(snap -> 'showcase' -> 'blocks') b
                       where b ->> 'id' in (b_details::text, b_learn::text, b_cmp::text, b_guide::text)) = 4,
                     'four linked blocks in the snapshot, shared block once');
  perform pg_temp.ok((snap -> 'showcase' -> 'categoryBlocks' -> cat::text) =
                     jsonb_build_object('details', b_details, 'learnMore', b_learn, 'comparison', b_cmp, 'sizeGuide', b_guide),
                     'category mapping for all four kinds');
  perform pg_temp.ok((snap -> 'showcase' -> 'categoryBlocks' -> cat2::text) =
                     jsonb_build_object('details', b_details, 'learnMore', null, 'comparison', null, 'sizeGuide', null),
                     'partial category mapping uses nulls');
  select b into blk from jsonb_array_elements(snap -> 'showcase' -> 'blocks') b where b ->> 'id' = b_guide::text;
  perform pg_temp.ok(blk ->> 'kind' = 'size_guide' and blk -> 'image' ->> 'versionId' = v_guide::text
                     and (blk -> 'image' ->> 'width')::int = 100 and (blk -> 'image' ->> 'height')::int = 200
                     and blk -> 'imageAlt' ->> 'pt' = 'Guia', 'size guide image and alt in the snapshot');
  select b into blk from jsonb_array_elements(snap -> 'showcase' -> 'blocks') b where b ->> 'id' = b_details::text;
  perform pg_temp.ok(blk -> 'image' = 'null'::jsonb and blk -> 'title' = 'null'::jsonb and blk -> 'images' = '[]'::jsonb,
                     'details block has no image or title');

  refs := public.site_snapshot_media(snap);
  perform pg_temp.ok(v_guide = any (refs), 'media refs: block image column');
  perform pg_temp.ok(v_body = any (refs), 'media refs: image inside a body doc');
  perform pg_temp.ok(v_col = any (refs), 'media refs: comparison column image');

  insert into public.site_media_publications (version_id, small_key, small_url, large_key, large_url, width, height)
    select x, 's' || x, 'https://example.test/s/' || x, 'l' || x, 'https://example.test/l/' || x, 100, 100
      from unnest(array[v_guide, v_body, v_col]) x;
  media := public.site_media_map(public.site_snapshot_media(snap));
  perform pg_temp.ok(media ? v_guide::text and media ? v_body::text and media ? v_col::text, 'media map resolves every block image');
end $$;

rollback;
