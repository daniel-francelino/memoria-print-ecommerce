-- Reference images and files of an order (docs/modulos/encomendas-acompanhamento-cliente.md, stage 1).
--
-- Files are private to the order: they live under `orders/` in the same bucket as the library (R2),
-- but never enter `media_assets`, so they cannot show up in the editorial library, in shares, in
-- another order or as a product picture. Upload follows the library's path: the server opens a
-- session and signs the keys, the browser uploads, and the server checks the real content before
-- the file is attached.
--
-- Error codes: forbidden, order_not_found, order_closed, session_invalid, too_many_attachments,
--   attachment_not_found, reason_required, quota_exceeded (checked by the server).
--
-- Rules kept by the database:
--   * At most 30 active files per order.
--   * Reading needs orders.view; adding, editing and removing need orders.update.
--   * Removing never deletes the object: the file is marked removed and kept. Once the order is no
--     longer a draft, removing needs a reason.

-- Sessions --------------------------------------------------------------------

create table public.order_attachment_uploads (
  id            uuid primary key default gen_random_uuid(),
  order_id      uuid not null references public.orders (id) on delete cascade,
  item_id       uuid references public.order_items (id) on delete set null,
  created_by    uuid not null default auth.uid(),
  storage_key   text not null unique,
  thumb_key     text not null unique,
  display_key   text not null unique,
  mime          text not null check (mime in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')),
  size_bytes    bigint not null check (size_bytes > 0),
  original_name text check (original_name is null or char_length(original_name) <= 200),
  status        text not null default 'pending'
                  check (status in ('pending', 'confirmed', 'rejected', 'expired')),
  attachment_id uuid,
  expires_at    timestamptz not null default now() + interval '24 hours',
  created_at    timestamptz not null default now()
);
create index order_attachment_uploads_user_idx on public.order_attachment_uploads (created_by, created_at);

-- Attachments -----------------------------------------------------------------

create table public.order_attachments (
  id            uuid primary key default gen_random_uuid(),
  order_id      uuid not null references public.orders (id) on delete cascade,
  -- The line the file belongs to; null = the order as a whole. A draft is saved by replacing its lines,
  -- so only a confirmed order ties files to lines; a file whose line goes away falls back to the order.
  item_id       uuid references public.order_items (id) on delete set null,
  purpose       text not null default 'reference' check (purpose in ('reference')),
  title         text not null check (title = btrim(title) and char_length(title) between 1 and 120),
  note          text check (note is null or char_length(note) <= 300),
  source        text not null default 'team' check (source in ('team', 'customer')),
  status        text not null default 'active' check (status in ('active', 'removed')),
  storage_key   text not null unique,
  thumb_key     text unique,
  display_key   text unique,
  checksum      text not null,
  mime          text not null check (mime in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')),
  size_bytes    bigint not null check (size_bytes > 0),
  extra_bytes   bigint not null default 0 check (extra_bytes >= 0),
  width         int check (width is null or width > 0),
  height        int check (height is null or height > 0),
  original_name text check (original_name is null or char_length(original_name) <= 200),
  created_at    timestamptz not null default now(),
  created_by    uuid default auth.uid(),
  removed_at    timestamptz,
  removed_by    uuid,
  remove_reason text check (remove_reason is null or char_length(remove_reason) <= 300)
);
create index order_attachments_order_idx on public.order_attachments (order_id, created_at);
create index order_attachments_item_idx on public.order_attachments (item_id) where item_id is not null;

-- Functions -------------------------------------------------------------------

-- Confirms an upload the server already verified. Idempotent: confirming the same session again
-- returns the same attachment.
create function public.finalize_order_attachment(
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
       where order_id = s.order_id and status = 'active') >= 30 then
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

create function public.reject_order_upload(p_session uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.order_attachment_uploads
     set status = 'rejected'
   where id = p_session and created_by = auth.uid() and status = 'pending';
end $$;

create function public.update_order_attachment(p_id uuid, p_title text, p_note text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (public.has_action('orders.update') and public.has_action('orders.view')) then
    raise exception 'forbidden';
  end if;
  if nullif(btrim(p_title), '') is null or char_length(btrim(p_title)) > 120 then
    raise exception 'attachment_invalid';
  end if;
  update public.order_attachments
     set title = btrim(p_title), note = nullif(left(btrim(coalesce(p_note, '')), 300), '')
   where id = p_id and status = 'active';
  if not found then
    raise exception 'attachment_not_found';
  end if;
end $$;

-- Marks the file as removed. The object stays in storage: the previous version is preserved.
create function public.remove_order_attachment(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare
  a public.order_attachments;
  o public.orders;
  reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if not (public.has_action('orders.update') and public.has_action('orders.view')) then
    raise exception 'forbidden';
  end if;
  select * into a from public.order_attachments where id = p_id and status = 'active' for update;
  if not found then
    raise exception 'attachment_not_found';
  end if;
  select * into o from public.orders where id = a.order_id;
  if o.status = 'cancelled' or o.status = 'completed' then
    raise exception 'order_closed';
  end if;
  if o.status <> 'draft' and reason is null then
    raise exception 'reason_required';
  end if;

  update public.order_attachments
     set status = 'removed', removed_at = now(), removed_by = auth.uid(), remove_reason = left(reason, 300)
   where id = p_id;
  perform public.order_log(a.order_id, 'reference_removed', o.status, o.status,
                           a.title || coalesce(': ' || reason, ''));
end $$;

-- Marks abandoned sessions as expired and returns their storage keys, so the server can remove the
-- temporary objects. Never touches confirmed uploads.
create function public.claim_expired_order_uploads(p_limit int default 100) returns text[]
language plpgsql security definer set search_path = public as $$
declare
  keys text[];
begin
  if not public.has_action('orders.update') then
    raise exception 'forbidden';
  end if;

  with expired as (
    update public.order_attachment_uploads
       set status = 'expired'
     where id in (
       select id from public.order_attachment_uploads
        where status = 'pending' and expires_at < now()
        order by expires_at limit greatest(p_limit, 1)
        for update skip locked
     )
     returning storage_key, thumb_key, display_key
  )
  select coalesce(array_agg(k), '{}') into keys
    from expired, lateral unnest(array[storage_key, thumb_key, display_key]) as k;
  return keys;
end $$;

-- Storage accounting: order files count toward the same quota as the library --------------------

create or replace function public.media_storage_used() returns bigint
language sql stable security definer set search_path = public as $$
  select coalesce((select sum(v.size_bytes + v.extra_bytes)
                     from public.media_versions v
                     join public.media_assets a on a.id = v.asset_id
                    where a.status <> 'deleting'), 0)
       + coalesce((select sum(size_bytes + extra_bytes) from public.order_attachments), 0)
$$;

create or replace function public.media_storage_reserved() returns bigint
language sql stable security definer set search_path = public as $$
  select coalesce((select sum(size_bytes) from public.media_upload_sessions
                    where status = 'pending' and expires_at > now()), 0)
       + coalesce((select sum(size_bytes) from public.order_attachment_uploads
                    where status = 'pending' and expires_at > now()), 0)
$$;

-- RLS and privileges ----------------------------------------------------------

alter table public.order_attachments enable row level security;
create policy "read order attachments" on public.order_attachments for select
  using (public.has_action('orders.view'));
revoke all on public.order_attachments from anon, authenticated;
grant select on public.order_attachments to authenticated;

-- Sessions are read and written by the server on behalf of the person who opened them.
alter table public.order_attachment_uploads enable row level security;
create policy "read own order uploads" on public.order_attachment_uploads for select
  using (created_by = auth.uid() and public.has_action('orders.update'));
create policy "open order uploads" on public.order_attachment_uploads for insert
  with check (created_by = auth.uid() and public.has_action('orders.update')
              and public.has_action('orders.view'));
revoke all on public.order_attachment_uploads from anon, authenticated;
grant select, insert on public.order_attachment_uploads to authenticated;

revoke all on function public.finalize_order_attachment(uuid, text, text, text, bigint, int, int, bigint)
  from public, anon;
revoke all on function public.reject_order_upload(uuid) from public, anon;
revoke all on function public.update_order_attachment(uuid, text, text) from public, anon;
revoke all on function public.remove_order_attachment(uuid, text) from public, anon;
revoke all on function public.claim_expired_order_uploads(int) from public, anon;
