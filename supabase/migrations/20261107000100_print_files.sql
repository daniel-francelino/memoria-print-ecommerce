create table public.print_files (
  id                  uuid primary key default gen_random_uuid(),
  link_id             uuid not null references public.pod_variant_links (id) on delete restrict,
  variant_id          uuid not null references public.product_variants (id) on delete restrict,
  media_version_id    uuid references public.media_versions (id) on delete restrict,
  order_attachment_id uuid references public.order_attachments (id) on delete restrict,
  storage_key         text not null check (char_length(storage_key) between 1 and 1024),
  source_checksum     text not null check (source_checksum ~ '^[0-9a-f]{64}$'),
  spec                jsonb not null check (jsonb_typeof(spec) = 'object' and octet_length(spec::text) <= 4000),
  spec_hash           text not null check (spec_hash ~ '^[0-9a-f]{64}$'),
  mime                text not null check (mime in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')),
  size_bytes          bigint not null check (size_bytes > 0),
  width_px            int check (width_px is null or width_px > 0),
  height_px           int check (height_px is null or height_px > 0),
  status              text not null default 'pending' check (status in ('pending', 'ready', 'rejected')),
  reject_reason       text check (
                        reject_reason is null or reject_reason in (
                          'spec_incomplete', 'format_not_allowed', 'width_below_min',
                          'height_below_min', 'orientation_mismatch', 'unreadable', 'too_large'
                        )
                      ),
  reject_detail       jsonb check (reject_detail is null or jsonb_typeof(reject_detail) = 'object'),
  measured_by         uuid,
  measured_at         timestamptz,
  version             int not null default 1,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  created_by          uuid,
  updated_by          uuid,
  constraint print_files_one_source check (num_nonnulls(media_version_id, order_attachment_id) = 1),
  constraint print_files_state_shape check (
    (status = 'pending' and reject_reason is null)
    or (status = 'ready' and reject_reason is null and width_px is not null and height_px is not null)
    or (status = 'rejected' and reject_reason is not null)
  )
);
create unique index print_files_media_uniq
  on public.print_files (link_id, media_version_id, spec_hash) where media_version_id is not null;
create unique index print_files_attachment_uniq
  on public.print_files (link_id, order_attachment_id, spec_hash) where order_attachment_id is not null;
create index print_files_link_idx on public.print_files (link_id, created_at desc);
create index print_files_variant_idx on public.print_files (variant_id);
create index print_files_media_version_idx on public.print_files (media_version_id)
  where media_version_id is not null;
create index print_files_order_attachment_idx on public.print_files (order_attachment_id)
  where order_attachment_id is not null;

create function public.pod_print_files_guard() returns trigger
language plpgsql as $$
begin
  if tg_op = 'DELETE' or tg_op = 'TRUNCATE' then
    raise exception 'forbidden';
  end if;
  if new.id is distinct from old.id
     or new.link_id is distinct from old.link_id
     or new.variant_id is distinct from old.variant_id
     or new.media_version_id is distinct from old.media_version_id
     or new.order_attachment_id is distinct from old.order_attachment_id
     or new.storage_key is distinct from old.storage_key
     or new.source_checksum is distinct from old.source_checksum
     or new.spec is distinct from old.spec
     or new.spec_hash is distinct from old.spec_hash
     or new.mime is distinct from old.mime
     or new.size_bytes is distinct from old.size_bytes
     or new.created_at is distinct from old.created_at
     or new.created_by is distinct from old.created_by then
    raise exception 'forbidden';
  end if;
  if old.status <> 'pending'
     and (new.status is distinct from old.status
          or new.width_px is distinct from old.width_px
          or new.height_px is distinct from old.height_px
          or new.reject_reason is distinct from old.reject_reason
          or new.reject_detail is distinct from old.reject_detail
          or new.measured_by is distinct from old.measured_by
          or new.measured_at is distinct from old.measured_at
          or new.version is distinct from old.version
          or new.updated_at is distinct from old.updated_at
          or new.updated_by is distinct from old.updated_by) then
    raise exception 'forbidden';
  end if;
  return new;
end $$;

create trigger print_files_no_delete_trg
  before delete on public.print_files
  for each row execute function public.pod_print_files_guard();

create trigger print_files_guard_trg
  before update on public.print_files
  for each row execute function public.pod_print_files_guard();

create trigger print_files_no_truncate_trg
  before truncate on public.print_files
  for each statement execute function public.pod_print_files_guard();

create function public.pod_print_spec_normalize(p_spec jsonb) returns jsonb
language sql immutable set search_path = public as $$
  select jsonb_build_object(
    'width_px',
      case when jsonb_typeof(p_spec -> 'width_px') = 'number' and (p_spec ->> 'width_px') ~ '^[1-9][0-9]{0,5}$'
        then (p_spec ->> 'width_px')::int end,
    'height_px',
      case when jsonb_typeof(p_spec -> 'height_px') = 'number' and (p_spec ->> 'height_px') ~ '^[1-9][0-9]{0,5}$'
        then (p_spec ->> 'height_px')::int end,
    'bleed_px',
      case when not (p_spec ? 'bleed_px') then 0
        when jsonb_typeof(p_spec -> 'bleed_px') = 'number' and (p_spec ->> 'bleed_px') ~ '^[0-9]{1,4}$'
        then (p_spec ->> 'bleed_px')::int end,
    'orientation',
      case when not (p_spec ? 'orientation') then 'any'
        when jsonb_typeof(p_spec -> 'orientation') = 'string'
          and (p_spec ->> 'orientation') in ('any', 'portrait', 'landscape', 'square')
        then p_spec ->> 'orientation' end,
    'formats',
      case when not (p_spec ? 'formats') then '["image/jpeg", "image/png"]'::jsonb
        when jsonb_typeof(p_spec -> 'formats') = 'array'
          and jsonb_array_length(p_spec -> 'formats') between 1 and 4
          and not exists (
            select 1 from jsonb_array_elements(p_spec -> 'formats') f
             where jsonb_typeof(f) <> 'string'
                or (f #>> '{}') not in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')
          )
        then (select jsonb_agg(distinct f order by f) from jsonb_array_elements(p_spec -> 'formats') f)
      end
  )
$$;

create function public.pod_print_spec_hash(p_spec jsonb) returns text
language sql immutable set search_path = public as $$
  select encode(sha256(convert_to(public.pod_print_spec_normalize(p_spec)::text, 'UTF8')), 'hex')
$$;

create function public.pod_print_file_check(p_norm jsonb, p_mime text, p_width int, p_height int)
returns text
language sql immutable set search_path = public as $$
  select case
    when jsonb_typeof(p_norm -> 'width_px') is distinct from 'number'
      or jsonb_typeof(p_norm -> 'height_px') is distinct from 'number'
      or jsonb_typeof(p_norm -> 'bleed_px') is distinct from 'number'
      or jsonb_typeof(p_norm -> 'orientation') is distinct from 'string'
      or jsonb_typeof(p_norm -> 'formats') is distinct from 'array'
      then 'spec_incomplete'
    when not coalesce(p_norm -> 'formats' @> to_jsonb(p_mime), false) then 'format_not_allowed'
    when p_width is null or p_height is null then null
    when p_width < (p_norm ->> 'width_px')::int + 2 * (p_norm ->> 'bleed_px')::int then 'width_below_min'
    when p_height < (p_norm ->> 'height_px')::int + 2 * (p_norm ->> 'bleed_px')::int then 'height_below_min'
    when (p_norm ->> 'orientation') = 'portrait' and p_height <= p_width then 'orientation_mismatch'
    when (p_norm ->> 'orientation') = 'landscape' and p_width <= p_height then 'orientation_mismatch'
    when (p_norm ->> 'orientation') = 'square' and p_width <> p_height then 'orientation_mismatch'
    else null
  end
$$;

create function public.pod_print_file_detail(p_norm jsonb, p_width int, p_height int) returns jsonb
language sql immutable set search_path = public as $$
  select case
    when jsonb_typeof(p_norm -> 'width_px') = 'number'
      and jsonb_typeof(p_norm -> 'height_px') = 'number'
      and jsonb_typeof(p_norm -> 'bleed_px') = 'number'
    then jsonb_build_object(
      'required_width', (p_norm ->> 'width_px')::int + 2 * (p_norm ->> 'bleed_px')::int,
      'required_height', (p_norm ->> 'height_px')::int + 2 * (p_norm ->> 'bleed_px')::int,
      'actual_width', p_width,
      'actual_height', p_height,
      'orientation', p_norm -> 'orientation'
    )
  end
$$;

create function public.pod_register_print_file(p_link uuid, p_media_version uuid, p_attachment uuid)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  l public.pod_variant_links;
  v_key text;
  v_checksum text;
  v_mime text;
  v_size bigint;
  v_width int;
  v_height int;
  v_norm jsonb;
  v_spec_hash text;
  v_reason text;
  v_status text;
  v_id uuid;
begin
  if not public.has_action('pod.link') then
    raise exception 'forbidden';
  end if;
  if num_nonnulls(p_media_version, p_attachment) <> 1 then
    raise exception 'setting_invalid';
  end if;
  if p_media_version is not null
     and not (public.has_action('media.view') or public.has_action('products.view')) then
    raise exception 'forbidden';
  end if;
  if p_attachment is not null and not public.has_action('orders.view') then
    raise exception 'forbidden';
  end if;
  select * into l from public.pod_variant_links where id = p_link for share;
  if not found then
    raise exception 'pod_link_not_found';
  end if;
  if l.status = 'retired' then
    raise exception 'setting_invalid';
  end if;

  if p_media_version is not null then
    select v.storage_key, v.checksum, v.mime, v.size_bytes, v.width, v.height
      into v_key, v_checksum, v_mime, v_size, v_width, v_height
      from public.media_versions v
      join public.media_assets a on a.id = v.asset_id and a.status = 'active'
     where v.id = p_media_version;
  else
    select t.storage_key, t.checksum, t.mime, t.size_bytes, t.width, t.height
      into v_key, v_checksum, v_mime, v_size, v_width, v_height
      from public.order_attachments t
     where t.id = p_attachment and t.status = 'active';
  end if;
  if not found then
    raise exception 'print_source_not_found';
  end if;
  if v_checksum is null or v_checksum !~ '^[0-9a-f]{64}$' then
    raise exception 'setting_invalid';
  end if;

  v_norm := public.pod_print_spec_normalize(l.spec);
  v_spec_hash := public.pod_print_spec_hash(l.spec);

  select id into v_id from public.print_files
   where link_id = l.id and spec_hash = v_spec_hash
     and media_version_id is not distinct from p_media_version
     and order_attachment_id is not distinct from p_attachment;
  if found then
    return v_id;
  end if;

  v_reason := public.pod_print_file_check(v_norm, v_mime, v_width, v_height);
  v_status := case
    when v_reason is not null then 'rejected'
    when v_width is null or v_height is null then 'pending'
    else 'ready'
  end;

  begin
    insert into public.print_files
      (link_id, variant_id, media_version_id, order_attachment_id, storage_key, source_checksum,
       spec, spec_hash, mime, size_bytes, width_px, height_px, status, reject_reason,
       reject_detail, created_by, updated_by)
    values
      (l.id, l.variant_id, p_media_version, p_attachment, v_key, v_checksum,
       v_norm, v_spec_hash, v_mime, v_size, v_width, v_height, v_status, v_reason,
       case when v_reason is not null then public.pod_print_file_detail(v_norm, v_width, v_height) end,
       auth.uid(), auth.uid())
    returning id into v_id;
  exception
    when unique_violation then
      select id into v_id from public.print_files
       where link_id = l.id and spec_hash = v_spec_hash
         and media_version_id is not distinct from p_media_version
         and order_attachment_id is not distinct from p_attachment;
      if v_id is null then
        raise exception 'version_conflict';
      end if;
    when check_violation or not_null_violation or foreign_key_violation
      or invalid_text_representation or numeric_value_out_of_range or invalid_parameter_value
      or datatype_mismatch or string_data_right_truncation then
      raise exception 'setting_invalid';
  end;

  return v_id;
end $$;

create function public.pod_complete_print_file(p_id uuid, p_width int, p_height int, p_version int)
returns void
language plpgsql security definer set search_path = public as $$
declare
  f public.print_files;
  v_reason text;
begin
  if not public.has_action('pod.link') then
    raise exception 'forbidden';
  end if;
  if p_width is null or p_height is null or p_width < 1 or p_height < 1
     or p_width > 100000 or p_height > 100000 then
    raise exception 'setting_invalid';
  end if;
  select * into f from public.print_files where id = p_id for update;
  if not found then
    raise exception 'print_file_not_found';
  end if;
  if p_version is null or f.version <> p_version then
    raise exception 'version_conflict';
  end if;
  if f.status <> 'pending' then
    raise exception 'setting_invalid';
  end if;
  v_reason := public.pod_print_file_check(f.spec, f.mime, p_width, p_height);

  begin
    update public.print_files
       set width_px = p_width,
           height_px = p_height,
           status = case when v_reason is null then 'ready' else 'rejected' end,
           reject_reason = v_reason,
           reject_detail = case when v_reason is not null
             then public.pod_print_file_detail(f.spec, p_width, p_height) end,
           measured_by = auth.uid(),
           measured_at = now(),
           version = version + 1,
           updated_at = now(),
           updated_by = auth.uid()
     where id = f.id;
  exception
    when check_violation or not_null_violation then
      raise exception 'setting_invalid';
  end;
end $$;

create function public.pod_reject_print_file(p_id uuid, p_reason text, p_version int) returns void
language plpgsql security definer set search_path = public as $$
declare
  f public.print_files;
begin
  if not public.has_action('pod.link') then
    raise exception 'forbidden';
  end if;
  if p_reason is null or p_reason not in ('unreadable', 'too_large') then
    raise exception 'setting_invalid';
  end if;
  select * into f from public.print_files where id = p_id for update;
  if not found then
    raise exception 'print_file_not_found';
  end if;
  if p_version is null or f.version <> p_version then
    raise exception 'version_conflict';
  end if;
  if f.status <> 'pending' then
    raise exception 'setting_invalid';
  end if;
  update public.print_files
     set status = 'rejected',
         reject_reason = p_reason,
         measured_by = auth.uid(),
         measured_at = now(),
         version = version + 1,
         updated_at = now(),
         updated_by = auth.uid()
   where id = f.id;
end $$;

create function public.pod_print_file_is_current(p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select f.status = 'ready'
       and l.status <> 'retired'
       and f.spec_hash = public.pod_print_spec_hash(l.spec)
       and (
         (f.media_version_id is not null and exists (
           select 1 from public.media_versions v
             join public.media_assets a on a.id = v.asset_id and a.status = 'active'
            where v.id = f.media_version_id))
         or (f.order_attachment_id is not null and exists (
           select 1 from public.order_attachments t
            where t.id = f.order_attachment_id and t.status = 'active'))
       )
      from public.print_files f
      join public.pod_variant_links l on l.id = f.link_id
     where f.id = p_id
  ), false)
$$;

create table public.print_file_access_log (
  id            bigint generated always as identity primary key,
  print_file_id uuid not null references public.print_files (id) on delete restrict,
  accessed_by   uuid,
  accessed_at   timestamptz not null default now(),
  purpose       text not null check (purpose in ('sign'))
);
create index print_file_access_log_file_idx on public.print_file_access_log (print_file_id, id desc);

create trigger print_file_access_log_append_only_trg
  before update or delete on public.print_file_access_log
  for each row execute function public.pod_block_change();

create trigger print_file_access_log_no_truncate_trg
  before truncate on public.print_file_access_log
  for each statement execute function public.pod_block_change();

create function public.pod_print_file_key(p_id uuid, p_purpose text) returns text
language plpgsql security definer set search_path = public as $$
declare
  f public.print_files;
begin
  if not public.has_action('pod.link') then
    raise exception 'forbidden';
  end if;
  if p_purpose is null or p_purpose not in ('sign', 'inspect') then
    raise exception 'setting_invalid';
  end if;
  select * into f from public.print_files where id = p_id;
  if not found then
    raise exception 'print_file_not_found';
  end if;
  if f.status <> (case p_purpose when 'sign' then 'ready' else 'pending' end) then
    raise exception 'print_file_not_ready';
  end if;
  if p_purpose = 'sign' then
    if not public.pod_print_file_is_current(f.id) then
      raise exception 'print_source_not_found';
    end if;
    insert into public.print_file_access_log (print_file_id, accessed_by, purpose)
    values (f.id, auth.uid(), 'sign');
  end if;
  return f.storage_key;
end $$;

alter table public.print_files enable row level security;
alter table public.print_file_access_log enable row level security;

create policy "read print files" on public.print_files for select using (public.has_action('pod.view'));
create policy "read print file access log" on public.print_file_access_log
  for select using (public.has_action('pod.view'));

revoke all on function public.pod_print_files_guard() from public, anon, authenticated;
revoke all on function public.pod_print_spec_normalize(jsonb) from public, anon, authenticated;
revoke all on function public.pod_print_spec_hash(jsonb) from public, anon, authenticated;
revoke all on function public.pod_print_file_check(jsonb, text, int, int) from public, anon, authenticated;
revoke all on function public.pod_print_file_detail(jsonb, int, int) from public, anon, authenticated;
revoke all on function public.pod_register_print_file(uuid, uuid, uuid) from public, anon;
revoke all on function public.pod_complete_print_file(uuid, int, int, int) from public, anon;
revoke all on function public.pod_reject_print_file(uuid, text, int) from public, anon;
revoke all on function public.pod_print_file_is_current(uuid) from public, anon;
revoke all on function public.pod_print_file_key(uuid, text) from public, anon;
grant execute on function public.pod_register_print_file(uuid, uuid, uuid) to authenticated;
grant execute on function public.pod_complete_print_file(uuid, int, int, int) to authenticated;
grant execute on function public.pod_reject_print_file(uuid, text, int) to authenticated;
grant execute on function public.pod_print_file_is_current(uuid) to authenticated;
grant execute on function public.pod_print_file_key(uuid, text) to authenticated;

revoke all on public.print_files from public, anon, authenticated;
revoke all on public.print_file_access_log from public, anon, authenticated;
revoke truncate on public.print_files, public.print_file_access_log from public, anon, authenticated;
grant select (
  id, link_id, variant_id, media_version_id, order_attachment_id, source_checksum, spec, spec_hash,
  mime, size_bytes, width_px, height_px, status, reject_reason, reject_detail, measured_by,
  measured_at, version, created_at, updated_at, created_by, updated_by
) on public.print_files to authenticated;
grant select on public.print_file_access_log to authenticated;
