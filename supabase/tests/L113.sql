-- Usage: docker exec -i supabase_db_memoria-print psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 < supabase/tests/L113.sql   (rolls back; ISOLATED/LOCAL DATABASE ONLY, superuser)
-- Needs migrations up to 20270223001400.
-- Covers: content blocks list/save/delete/category set (permissions, version conflict, kind mismatch, in-use delete, per-kind validation,
-- comparison structure), media_usages content_block branch and the media delete guard, ACL.
begin;

create function pg_temp.ok(p_ok boolean, p_what text) returns void
language plpgsql as $$
begin
  if p_ok is not true then
    raise exception 'assertion failed: %', p_what;
  end if;
end $$;

create function pg_temp.expect(p_sql text, p_error text) returns void
language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlerrm like p_error || '%' then
      return;
    end if;
    raise;
  end;
  raise exception 'expected error %, got none: %', p_error, p_sql;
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

create function pg_temp.col(p_image uuid default null) returns jsonb
language sql as $$
  select jsonb_build_object('heading', 'Tela', 'image_version_id', p_image, 'bullets', pg_temp.rich('Resistente'), 'note', 'Nota')
$$;

create function pg_temp.cmp(p_cols int, p_image uuid default null) returns jsonb
language sql as $$
  select jsonb_build_object('pt', l, 'en', l, 'es', l)
    from (select jsonb_build_object('subtitle', 'As suas diferencas',
                                    'columns', (select jsonb_agg(pg_temp.col(p_image)) from generate_series(1, p_cols))) l) x
$$;

do $$
declare
  editor uuid := gen_random_uuid(); viewer uuid := gen_random_uuid(); nobody uuid := gen_random_uuid();
  editor_role uuid; viewer_role uuid; nobody_role uuid;
  cat uuid; cat2 uuid;
  asset uuid; ver uuid; ver_body uuid; ver_col uuid; asset_body uuid;
  b_details uuid; b_learn uuid; b_cmp uuid; b_guide uuid; b_guide2 uuid;
  got jsonb;
  v int;
begin
  insert into auth.users (id, email) values (editor, 'l113-e@example.test'), (viewer, 'l113-v@example.test'), (nobody, 'l113-n@example.test');
  insert into public.roles (key, name) values ('l113_editor', 'l113_editor') returning id into editor_role;
  insert into public.role_actions (role_id, action_key) values (editor_role, 'site.view'), (editor_role, 'site.catalog'), (editor_role, 'media.delete'), (editor_role, 'media.view');
  update public.profiles set status = 'approved', role_id = editor_role where id = editor;
  insert into public.roles (key, name) values ('l113_viewer', 'l113_viewer') returning id into viewer_role;
  insert into public.role_actions (role_id, action_key) values (viewer_role, 'site.view');
  update public.profiles set status = 'approved', role_id = viewer_role where id = viewer;
  insert into public.roles (key, name) values ('l113_none', 'l113_none') returning id into nobody_role;
  update public.profiles set status = 'approved', role_id = nobody_role where id = nobody;

  insert into public.product_categories (name, slug) values ('L113 A', 'l113-a') returning id into cat;
  insert into public.product_categories (name, slug) values ('L113 B', 'l113-b') returning id into cat2;
  insert into public.media_assets (title) values ('l113 one') returning id into asset;
  insert into public.media_versions (asset_id, storage_key, checksum, mime, size_bytes, width, height) values (asset, 'l113/1', 'c1', 'image/png', 10, 100, 100) returning id into ver;
  insert into public.media_assets (title) values ('l113 two') returning id into asset_body;
  insert into public.media_versions (asset_id, storage_key, checksum, mime, size_bytes, width, height) values (asset_body, 'l113/2', 'c2', 'image/png', 10, 100, 100) returning id into ver_body;
  insert into public.media_versions (asset_id, version_number, storage_key, checksum, mime, size_bytes, width, height) values (asset_body, 2, 'l113/3', 'c3', 'image/png', 10, 100, 100) returning id into ver_col;

  perform set_config('request.jwt.claims', json_build_object('sub', nobody, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform pg_temp.expect('select * from public.site_content_blocks_list()', 'forbidden');
  perform pg_temp.expect('select * from public.site_category_content_blocks_list()', 'forbidden');
  perform pg_temp.ok((select count(*) from public.site_content_blocks) = 0, 'RLS: no rows without site.view');
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', viewer, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform pg_temp.ok((select count(*) from public.site_content_blocks_list()) = 0, 'viewer lists (empty)');
  perform pg_temp.expect(format($q$select public.site_content_block_save(null, 'details', 'x', null, %L::jsonb, null, %L::jsonb, 0)$q$,
                                pg_temp.tr('a'), pg_temp.str('')), 'forbidden');
  perform pg_temp.expect(format($q$select public.site_content_block_delete(%L)$q$, gen_random_uuid()), 'forbidden');
  perform pg_temp.expect(format($q$select public.site_category_blocks_set(%L, null, null, null, null)$q$, cat), 'forbidden');
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', editor, 'role', 'authenticated')::text, true);
  set local role authenticated;

  got := public.site_content_block_save(null, 'details', 'Detalhes', null, pg_temp.tr('Papel'), null, pg_temp.str(''), 0);
  b_details := (got ->> 'id')::uuid;
  perform pg_temp.ok((got ->> 'version')::int = 1, 'create returns version 1');
  got := public.site_content_block_save(null, 'learn_more', 'Saiba mais', pg_temp.str('Saiba mais'),
    jsonb_build_object('pt', jsonb_build_object('type', 'doc', 'content', jsonb_build_array(
      jsonb_build_object('type', 'imageText', 'attrs', jsonb_build_object('versionId', ver_body, 'side', 'left'), 'content', jsonb_build_array(jsonb_build_object('type', 'paragraph'))))),
      'en', pg_temp.rich('a'), 'es', pg_temp.rich('a')), null, pg_temp.str(''), 0);
  b_learn := (got ->> 'id')::uuid;
  got := public.site_content_block_save(null, 'comparison', 'Tela vs Poster', pg_temp.str('Tela vs Poster'), pg_temp.cmp(2, ver_col), null, pg_temp.str(''), 0);
  b_cmp := (got ->> 'id')::uuid;
  got := public.site_content_block_save(null, 'size_guide', 'Guia', null, pg_temp.tr(), ver, pg_temp.str('Guia'), 0);
  b_guide := (got ->> 'id')::uuid;
  got := public.site_content_block_save(null, 'size_guide', 'Guia texto', null, pg_temp.tr('30x40 cm'), null, pg_temp.str(''), 0);
  b_guide2 := (got ->> 'id')::uuid;
  perform pg_temp.ok((select count(*) from public.site_content_blocks_list()) = 5, 'editor lists five blocks');

  v := (public.site_content_block_save(b_details, 'details', 'Detalhes 2', null, pg_temp.tr('Papel 2'), null, pg_temp.str(''), 1) ->> 'version')::int;
  perform pg_temp.ok(v = 2, 'update bumps version');
  perform pg_temp.expect(format($q$select public.site_content_block_save(%L, 'details', 'Detalhes 3', null, %L::jsonb, null, %L::jsonb, 1)$q$,
                                b_details, pg_temp.tr('x'), pg_temp.str('')), 'version_conflict');
  perform pg_temp.expect(format($q$select public.site_content_block_save(null, 'details', 'Outro', null, %L::jsonb, null, %L::jsonb, 3)$q$,
                                pg_temp.tr('x'), pg_temp.str('')), 'version_conflict');
  perform pg_temp.expect(format($q$select public.site_content_block_save(%L, 'learn_more', 'Detalhes 3', pg_temp.str('t'), %L::jsonb, null, %L::jsonb, 2)$q$,
                                b_details, pg_temp.tr('x'), pg_temp.str('')), 'content_block_kind_mismatch');
  perform pg_temp.expect(format($q$select public.site_content_block_save(%L, 'details', 'x', null, %L::jsonb, null, %L::jsonb, 1)$q$,
                                gen_random_uuid(), pg_temp.tr('x'), pg_temp.str('')), 'content_block_not_found');

  perform pg_temp.expect(format($q$select public.site_content_block_save(null, 'details', 'Dup', null, %L::jsonb, %L, %L::jsonb, 0)$q$,
                                pg_temp.tr('x'), ver, pg_temp.str('')), 'content_block_invalid');
  perform pg_temp.expect(format($q$select public.site_content_block_save(null, 'details', 'Titled', %L::jsonb, %L::jsonb, null, %L::jsonb, 0)$q$,
                                pg_temp.str('t'), pg_temp.tr('x'), pg_temp.str('')), 'content_block_invalid');
  perform pg_temp.expect(format($q$select public.site_content_block_save(null, 'learn_more', 'No title', null, %L::jsonb, null, %L::jsonb, 0)$q$,
                                pg_temp.tr('x'), pg_temp.str('')), 'content_block_invalid');
  perform pg_temp.expect(format($q$select public.site_content_block_save(null, 'details', 'Missing lang', null, %L::jsonb, null, %L::jsonb, 0)$q$,
                                jsonb_build_object('pt', pg_temp.rich('x')), pg_temp.str('')), 'content_block_invalid');
  perform pg_temp.expect(format($q$select public.site_content_block_save(null, 'size_guide', 'Empty guide', null, %L::jsonb, null, %L::jsonb, 0)$q$,
                                pg_temp.tr(), pg_temp.str('')), 'content_block_invalid');
  perform pg_temp.expect(format($q$select public.site_content_block_save(null, 'details', 'detalhes 2 ', null, %L::jsonb, null, %L::jsonb, 0)$q$,
                                pg_temp.tr('x'), pg_temp.str('')), 'duplicate key');
  perform pg_temp.expect(format($q$select public.site_content_block_save(null, 'size_guide', 'Bad image', null, %L::jsonb, %L, %L::jsonb, 0)$q$,
                                pg_temp.tr(), gen_random_uuid(), pg_temp.str('')), 'content_block_image_invalid');

  perform pg_temp.expect(format($q$select public.site_content_block_save(null, 'comparison', 'C1', %L::jsonb, %L::jsonb, null, %L::jsonb, 0)$q$,
                                pg_temp.str('t'), pg_temp.cmp(1), pg_temp.str('')), 'content_block_invalid');
  perform pg_temp.expect(format($q$select public.site_content_block_save(null, 'comparison', 'C4', %L::jsonb, %L::jsonb, null, %L::jsonb, 0)$q$,
                                pg_temp.str('t'), pg_temp.cmp(4), pg_temp.str('')), 'content_block_invalid');
  perform pg_temp.expect(format($q$select public.site_content_block_save(null, 'comparison', 'C5', %L::jsonb, %L::jsonb, null, %L::jsonb, 0)$q$,
                                pg_temp.str('t'), jsonb_set(pg_temp.cmp(2), '{en,columns,0,heading}', '5'::jsonb), pg_temp.str('')), 'content_block_invalid');
  perform pg_temp.expect(format($q$select public.site_content_block_save(null, 'comparison', 'C6', %L::jsonb, %L::jsonb, null, %L::jsonb, 0)$q$,
                                pg_temp.str('t'), jsonb_set(pg_temp.cmp(2), '{es,columns}', (pg_temp.cmp(3)) -> 'es' -> 'columns'), pg_temp.str('')), 'content_block_invalid');
  perform pg_temp.expect(format($q$select public.site_content_block_save(null, 'comparison', 'C7', %L::jsonb, %L::jsonb, null, %L::jsonb, 0)$q$,
                                pg_temp.str('t'), pg_temp.tr('x'), pg_temp.str('')), 'content_block_invalid');
  got := public.site_content_block_save(null, 'comparison', 'C3', pg_temp.str('t'), pg_temp.cmp(3), null, pg_temp.str(''), 0);
  perform pg_temp.ok(got ? 'id', 'three columns accepted');

  perform public.site_category_blocks_set(cat, b_details, b_learn, b_cmp, b_guide);
  perform pg_temp.ok((select count(*) from public.site_category_content_blocks_list() where category_id = cat) = 4, 'four links set');
  perform pg_temp.expect(format($q$select public.site_category_blocks_set(%L, %L, null, null, null)$q$, cat2, b_learn), 'content_block_kind_mismatch');
  perform pg_temp.expect(format($q$select public.site_category_blocks_set(%L, null, null, null, null)$q$, gen_random_uuid()), 'category_not_found');
  perform pg_temp.expect(format($q$select public.site_category_blocks_set(%L, %L, null, null, null)$q$, cat2, gen_random_uuid()), 'content_block_not_found');
  perform public.site_category_blocks_set(cat2, b_details, null, null, b_guide2);
  perform pg_temp.ok((select category_count from public.site_content_blocks_list() where id = b_details) = 2, 'category_count');
  perform public.site_category_blocks_set(cat, null, b_learn, b_cmp, b_guide);
  perform pg_temp.ok((select count(*) from public.site_category_content_blocks_list() where category_id = cat) = 3, 'null clears a link');

  perform pg_temp.expect(format($q$select public.site_content_block_delete(%L)$q$, b_learn), 'content_block_in_use');
  perform pg_temp.expect(format($q$select public.site_content_block_delete(%L)$q$, gen_random_uuid()), 'content_block_not_found');
  perform public.site_category_blocks_set(cat, null, null, null, null);
  perform public.site_content_block_delete(b_learn);
  perform pg_temp.ok(not exists (select 1 from public.site_content_blocks where id = b_learn), 'unlinked block deleted');

  perform pg_temp.ok((select count(*) from public.media_usages where kind = 'content_block' and ref_id = b_cmp and asset_id = asset_body) = 1,
                     'media_usages: comparison column image');
  perform pg_temp.ok((select count(*) from public.media_usages where kind = 'content_block' and ref_id = b_guide and asset_id = asset) = 1,
                     'media_usages: size guide image column');
  perform pg_temp.ok(not exists (select 1 from public.media_usages where kind = 'content_block' and ref_id = b_learn), 'media_usages: deleted block gone');
  perform public.site_content_block_save(b_details, 'details', 'Detalhes 2', null,
    jsonb_build_object('pt', jsonb_build_object('type', 'doc', 'content', jsonb_build_array(jsonb_build_object('type', 'image', 'attrs', jsonb_build_object('versionId', ver_body)))),
                       'en', pg_temp.rich('a'), 'es', pg_temp.rich('a')), null, pg_temp.str(''), 2);
  perform pg_temp.ok((select count(*) from public.media_usages where kind = 'content_block' and ref_id = b_details and version_id = ver_body) = 1,
                     'media_usages: body image node');
  perform pg_temp.expect(format($q$select public.begin_delete_media_asset(%L)$q$, asset), 'media_in_use');
  perform pg_temp.expect(format($q$select public.begin_delete_media_asset(%L)$q$, asset_body), 'media_in_use');
  reset role;

  perform pg_temp.ok(not has_function_privilege('anon', 'public.site_content_blocks_list()', 'execute')
                     and has_function_privilege('authenticated', 'public.site_content_blocks_list()', 'execute')
                     and not has_function_privilege('anon', 'public.site_content_block_save(uuid, text, text, jsonb, jsonb, uuid, jsonb, int)', 'execute')
                     and not has_table_privilege('anon', 'public.site_content_blocks', 'select')
                     and not has_table_privilege('authenticated', 'public.site_content_blocks', 'insert')
                     and not has_table_privilege('authenticated', 'public.site_category_content_blocks', 'update'), 'ACL');
end $$;

rollback;
