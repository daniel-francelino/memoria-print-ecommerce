-- Reference files of an order, round two:
--   * At most 5 files per order. More than that goes in a link (a drive folder, a transfer) that holds
--     all the images or files: `order_reference_links`.
--   * Cancelling an order removes its files from the bucket (the server deletes the objects, then
--     calls `purge_order_files` to drop the rows), so nothing is left behind.
--
-- Error codes: too_many_attachments, link_invalid, too_many_links, link_not_found,
--   order_not_cancelled.

-- 5 files per order -----------------------------------------------------------

create or replace function public.finalize_order_attachment(
  p_session uuid,
  p_title text,
  p_note text,
  p_checksum text,
  p_size bigint,
  p_width int,
  p_height int,
  p_extra_bytes bigint default 0
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  s public.order_attachment_uploads;
  o public.orders;
  aid uuid;
  title text;
  is_pdf boolean;
begin
  if not (public.has_action('orders.update') and public.has_action('orders.view')) then
    raise exception 'forbidden';
  end if;

  select * into s from public.order_attachment_uploads where id = p_session for update;
  if not found or s.created_by is distinct from auth.uid() then
    raise exception 'forbidden';
  end if;

  if s.status = 'confirmed' then
    return jsonb_build_object('attachmentId', s.attachment_id);
  end if;
  if s.status <> 'pending' or s.expires_at < now() then
    raise exception 'session_invalid';
  end if;

  select * into o from public.orders where id = s.order_id for update;
  if not found then
    raise exception 'order_not_found';
  end if;
  if o.status in ('completed', 'cancelled') then
    raise exception 'order_closed';
  end if;
  if (select count(*) from public.order_attachments
       where order_id = s.order_id and status = 'active') >= 5 then
    raise exception 'too_many_attachments';
  end if;

  is_pdf := s.mime = 'application/pdf';
  title := left(btrim(coalesce(nullif(btrim(p_title), ''),
                  regexp_replace(coalesce(s.original_name, 'Referência'), '\.[A-Za-z0-9]{2,5}$', ''))), 120);
  if title = '' then
    title := 'Referência';
  end if;

  insert into public.order_attachments
    (order_id, item_id, title, note, storage_key, thumb_key, display_key, checksum, mime,
     size_bytes, extra_bytes, width, height, original_name)
  values
    (s.order_id, s.item_id, title, nullif(left(btrim(coalesce(p_note, '')), 300), ''), s.storage_key,
     case when is_pdf then null else s.thumb_key end,
     case when is_pdf then null else s.display_key end,
     p_checksum, s.mime, p_size, greatest(coalesce(p_extra_bytes, 0), 0),
     case when is_pdf then null else p_width end,
     case when is_pdf then null else p_height end,
     s.original_name)
  returning id into aid;

  update public.order_attachment_uploads set status = 'confirmed', attachment_id = aid where id = s.id;
  perform public.order_log(s.order_id, 'reference_added', o.status, o.status, title);
  return jsonb_build_object('attachmentId', aid);
end $$;

-- Links to references ---------------------------------------------------------

create table public.order_reference_links (
  id         uuid primary key default gen_random_uuid(),
  order_id   uuid not null references public.orders (id) on delete cascade,
  title      text not null check (title = btrim(title) and char_length(title) between 1 and 120),
  url        text not null check (url ~* '^https?://[^\s]+$' and char_length(url) <= 500),
  note       text check (note is null or char_length(note) <= 300),
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);
create index order_reference_links_order_idx on public.order_reference_links (order_id, created_at);

create function public.add_order_reference_link(
  p_order uuid, p_title text, p_url text, p_note text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
  lid uuid;
  clean_title text := btrim(coalesce(p_title, ''));
  clean_url text := btrim(coalesce(p_url, ''));
begin
  if not (public.has_action('orders.update') and public.has_action('orders.view')) then
    raise exception 'forbidden';
  end if;
  select * into o from public.orders where id = p_order for update;
  if not found then
    raise exception 'order_not_found';
  end if;
  if o.status in ('completed', 'cancelled') then
    raise exception 'order_closed';
  end if;
  if clean_title = '' or char_length(clean_title) > 120
     or clean_url !~* '^https?://[^\s]+$' or char_length(clean_url) > 500 then
    raise exception 'link_invalid';
  end if;
  if (select count(*) from public.order_reference_links where order_id = p_order) >= 10 then
    raise exception 'too_many_links';
  end if;

  insert into public.order_reference_links (order_id, title, url, note)
  values (p_order, clean_title, clean_url, nullif(left(btrim(coalesce(p_note, '')), 300), ''))
  returning id into lid;
  perform public.order_log(p_order, 'reference_link_added', o.status, o.status, clean_title);
  return lid;
end $$;

create function public.remove_order_reference_link(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  l public.order_reference_links;
  o public.orders;
begin
  if not (public.has_action('orders.update') and public.has_action('orders.view')) then
    raise exception 'forbidden';
  end if;
  select * into l from public.order_reference_links where id = p_id for update;
  if not found then
    raise exception 'link_not_found';
  end if;
  select * into o from public.orders where id = l.order_id;
  if o.status in ('completed', 'cancelled') then
    raise exception 'order_closed';
  end if;
  delete from public.order_reference_links where id = p_id;
  perform public.order_log(l.order_id, 'reference_link_removed', o.status, o.status, l.title);
end $$;

-- Cleanup when an order is cancelled ------------------------------------------

-- Drops the rows of the files of a cancelled order. The server calls it only after the objects were
-- removed from the bucket, so a failure there leaves the rows (and their keys) to try again.
create function public.purge_order_files(p_order uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (public.has_action('orders.cancel') or public.has_action('orders.update')) then
    raise exception 'forbidden';
  end if;
  if not exists (select 1 from public.orders where id = p_order and status = 'cancelled') then
    raise exception 'order_not_cancelled';
  end if;
  delete from public.order_attachment_uploads where order_id = p_order;
  delete from public.order_attachments where order_id = p_order;
end $$;

-- RLS and privileges ----------------------------------------------------------

alter table public.order_reference_links enable row level security;
create policy "read order reference links" on public.order_reference_links for select
  using (public.has_action('orders.view'));
revoke all on public.order_reference_links from anon, authenticated;
grant select on public.order_reference_links to authenticated;

revoke all on function public.add_order_reference_link(uuid, text, text, text) from public, anon;
revoke all on function public.remove_order_reference_link(uuid) from public, anon;
revoke all on function public.purge_order_files(uuid) from public, anon;
