-- Reads and writes of the product content blocks. Error codes: forbidden, content_block_invalid,
-- content_block_not_found, content_block_in_use, content_block_kind_mismatch, content_block_image_invalid,
-- category_not_found, version_conflict.

create function public.site_content_blocks_list() returns table (
  id               uuid,
  kind             text,
  name             text,
  title            jsonb,
  body             jsonb,
  image_version_id uuid,
  image_alt        jsonb,
  version          int,
  updated_at       timestamptz,
  category_count   int
)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.has_action('site.view') then
    raise exception 'forbidden';
  end if;
  return query
    select b.id, b.kind, b.name, b.title, b.body, b.image_version_id, b.image_alt, b.version, b.updated_at,
           (select count(*)::int from public.site_category_content_blocks l where l.block_id = b.id)
      from public.site_content_blocks b
     order by b.kind, lower(b.name), b.id;
end $$;

create function public.site_category_content_blocks_list() returns table (
  category_id uuid,
  kind        text,
  block_id    uuid
)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.has_action('site.view') then
    raise exception 'forbidden';
  end if;
  return query
    select l.category_id, l.kind, l.block_id from public.site_category_content_blocks l order by l.category_id, l.kind;
end $$;

create function public.site_content_block_save(
  p_id uuid, p_kind text, p_name text, p_title jsonb, p_body jsonb, p_image uuid, p_alt jsonb, p_version int
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  current_row public.site_content_blocks;
  new_id uuid;
  next_version int;
begin
  if not public.has_action('site.catalog') then
    raise exception 'forbidden';
  end if;
  if p_kind is null or p_kind not in ('details', 'learn_more', 'comparison', 'size_guide')
     or p_name is null or p_body is null or p_alt is null then
    raise exception 'content_block_invalid';
  end if;
  if exists (
    select 1 from public.site_block_version_ids(p_image, p_body) x
     where not exists (select 1 from public.media_versions mv where mv.id = x)
  ) then
    raise exception 'content_block_image_invalid';
  end if;

  if p_id is null then
    if p_version <> 0 then
      raise exception 'version_conflict';
    end if;
    begin
      insert into public.site_content_blocks (kind, name, title, body, image_version_id, image_alt)
      values (p_kind, btrim(p_name), p_title, p_body, p_image, p_alt)
      returning id, version into new_id, next_version;
    exception when check_violation then
      raise exception 'content_block_invalid';
    end;
    return jsonb_build_object('id', new_id, 'version', next_version);
  end if;

  select * into current_row from public.site_content_blocks where id = p_id for update;
  if not found then
    raise exception 'content_block_not_found';
  end if;
  if current_row.kind <> p_kind then
    raise exception 'content_block_kind_mismatch';
  end if;
  if current_row.version <> p_version then
    raise exception 'version_conflict';
  end if;
  begin
    update public.site_content_blocks
       set name = btrim(p_name), title = p_title, body = p_body, image_version_id = p_image, image_alt = p_alt,
           version = version + 1, updated_at = now(), updated_by = auth.uid()
     where id = p_id
    returning version into next_version;
  exception when check_violation then
    raise exception 'content_block_invalid';
  end;
  return jsonb_build_object('id', p_id, 'version', next_version);
end $$;

create function public.site_content_block_delete(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.has_action('site.catalog') then
    raise exception 'forbidden';
  end if;
  perform 1 from public.site_content_blocks where id = p_id for update;
  if not found then
    raise exception 'content_block_not_found';
  end if;
  if exists (select 1 from public.site_category_content_blocks where block_id = p_id) then
    raise exception 'content_block_in_use';
  end if;
  delete from public.site_content_blocks where id = p_id;
end $$;

create function public.site_category_blocks_set(
  p_category uuid, p_details uuid, p_learn_more uuid, p_comparison uuid, p_size_guide uuid
) returns void
language plpgsql security definer set search_path = public as $$
declare
  pair record;
begin
  if not public.has_action('site.catalog') then
    raise exception 'forbidden';
  end if;
  perform 1 from public.product_categories where id = p_category for update;
  if not found then
    raise exception 'category_not_found';
  end if;
  for pair in
    select * from (values ('details', p_details), ('learn_more', p_learn_more),
                          ('comparison', p_comparison), ('size_guide', p_size_guide)) t(kind, block_id)
  loop
    if pair.block_id is null then
      delete from public.site_category_content_blocks where category_id = p_category and kind = pair.kind;
      continue;
    end if;
    if not exists (select 1 from public.site_content_blocks where id = pair.block_id) then
      raise exception 'content_block_not_found';
    end if;
    if not exists (select 1 from public.site_content_blocks where id = pair.block_id and kind = pair.kind) then
      raise exception 'content_block_kind_mismatch';
    end if;
    insert into public.site_category_content_blocks (category_id, kind, block_id)
    values (p_category, pair.kind, pair.block_id)
    on conflict (category_id, kind) do update
      set block_id = excluded.block_id, updated_at = now(), updated_by = auth.uid();
  end loop;
end $$;

revoke all on function public.site_content_blocks_list() from public, anon;
revoke all on function public.site_category_content_blocks_list() from public, anon;
revoke all on function public.site_content_block_save(uuid, text, text, jsonb, jsonb, uuid, jsonb, int) from public, anon;
revoke all on function public.site_content_block_delete(uuid) from public, anon;
revoke all on function public.site_category_blocks_set(uuid, uuid, uuid, uuid, uuid) from public, anon;
grant execute on function public.site_content_blocks_list() to authenticated;
grant execute on function public.site_category_content_blocks_list() to authenticated;
grant execute on function public.site_content_block_save(uuid, text, text, jsonb, jsonb, uuid, jsonb, int) to authenticated;
grant execute on function public.site_content_block_delete(uuid) to authenticated;
grant execute on function public.site_category_blocks_set(uuid, uuid, uuid, uuid, uuid) to authenticated;
