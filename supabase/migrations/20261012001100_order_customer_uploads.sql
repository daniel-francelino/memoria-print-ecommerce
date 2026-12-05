-- The customer sends references from the tracking page (docs/modulos/encomendas-acompanhamento-cliente.md,
-- stage 6): images and PDFs, and links to a folder when there are more files than fit.
--
-- The public functions never raise: they answer with a `state` (ok, unavailable, closed,
-- rate_limited, too_many, invalid, not_found).
--
-- Rules kept by the database:
--   * The same limit as for the team: at most 5 files per order, whoever sends them. More than that goes
--     in a link (at most 10 per order).
--   * The customer can send while the order is a draft or confirmed, i.e. before the work starts. They
--     see every reference of the order and can remove only what they sent.
--   * A file is never shown before the server checked its real content (type, size and image limits):
--     the row of the file is only created after that check, so there is nothing to show "in analysis".
--   * At most 10 uploads an hour and 20 a day per order, and the keys of the files must be inside the
--     folder of the order, so a code cannot point to files of another one.
--   * Each file or link sent enters the conversation as a system line and notifies the team once an
--     hour per order.

-- Notifications ---------------------------------------------------------------

insert into public.notification_kinds
  (kind, title, required_action, severity, default_lead_days, schedulable, available)
values
  ('order.customer_upload', 'Cliente enviou referências', 'orders.view', 'info', null, false, true)
on conflict (kind) do nothing;

-- Sessions and links also come from the customer ---------------------------------------

alter table public.order_attachment_uploads alter column created_by drop not null;
alter table public.order_attachment_uploads
  add column link_id uuid references public.order_portal_links (id) on delete set null;

alter table public.order_reference_links
  add column source text not null default 'team' check (source in ('team', 'customer'));

-- Helpers -----------------------------------------------------------------------------

-- References can be sent until the work starts.
create function public.portal_references_open(o public.orders) returns boolean
language sql immutable as $$
  select o.status in ('draft', 'confirmed')
$$;

-- Tells the team (a line in the conversation and one notification an hour) that something arrived.
create function public.portal_references_event(p_order uuid, p_number text, p_text text) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into public.order_messages (order_id, number, author, kind, body, event_type)
  values (p_order, public.chat_next_number(p_order), 'system', 'event', left(p_text, 2000), 'reference_sent');
  perform public.notify_users(
    'order.customer_upload',
    'Cliente enviou referências',
    'Encomenda ' || p_number || ': ' || left(p_text, 120),
    '/admin/orders/' || p_order,
    'order', p_order,
    'order.customer_upload:' || p_order || ':' || to_char(date_trunc('hour', now()), 'YYYYMMDDHH24'));
end $$;

-- Public functions ---------------------------------------------------------------------

-- What the customer can send now: whether the order takes references and how many files still fit.
create function public.portal_upload_context(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
  active_files int;
  active_links int;
begin
  o := public.order_portal_open(p_token);
  if o.id is null then
    return jsonb_build_object('state', 'unavailable');
  end if;
  select count(*) into active_files from public.order_attachments
   where order_id = o.id and status = 'active' and purpose = 'reference';
  select count(*) into active_links from public.order_reference_links where order_id = o.id;
  return jsonb_build_object(
    'state', case when public.portal_references_open(o) then 'ok' else 'closed' end,
    'orderId', o.id,
    'remaining', greatest(5 - active_files, 0),
    'linksRemaining', greatest(10 - active_links, 0));
end $$;

create function public.portal_open_upload(
  p_token text, p_storage_key text, p_thumb_key text, p_display_key text,
  p_mime text, p_size bigint, p_name text
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
  l public.order_portal_links;
  sid uuid;
begin
  o := public.order_portal_open(p_token);
  if o.id is null then
    return jsonb_build_object('state', 'unavailable');
  end if;
  if not public.portal_references_open(o) then
    return jsonb_build_object('state', 'closed');
  end if;
  select * into l from public.order_portal_links where token = p_token;

  if p_mime not in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')
     or p_size is null or p_size < 1 or p_size > 52428800
     -- The files stay in the folder of this order, and the copies are named after the original.
     or p_storage_key is null or p_storage_key not like 'orders/' || o.id || '/%'
     or p_thumb_key is distinct from p_storage_key || '-thumb'
     or p_display_key is distinct from p_storage_key || '-display' then
    return jsonb_build_object('state', 'invalid');
  end if;

  if (select count(*) from public.order_attachment_uploads
       where link_id = l.id and created_at > now() - interval '1 hour') >= 10
     or (select count(*) from public.order_attachment_uploads
          where link_id = l.id and created_at > now() - interval '1 day') >= 20 then
    return jsonb_build_object('state', 'rate_limited');
  end if;

  insert into public.order_attachment_uploads
    (order_id, item_id, created_by, link_id, storage_key, thumb_key, display_key, mime, size_bytes,
     original_name, purpose)
  values
    (o.id, null, null, l.id, p_storage_key, p_thumb_key, p_display_key, p_mime, p_size,
     left(nullif(btrim(p_name), ''), 200), 'reference')
  returning id into sid;
  return jsonb_build_object('state', 'ok', 'sessionId', sid);
end $$;

-- The session of this link, so the server can check the file that arrived.
create function public.portal_upload_session(p_token text, p_session uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
  s public.order_attachment_uploads;
begin
  o := public.order_portal_open(p_token);
  if o.id is null then
    return jsonb_build_object('state', 'unavailable');
  end if;
  select * into s from public.order_attachment_uploads
   where id = p_session and order_id = o.id
     and link_id = (select id from public.order_portal_links where token = p_token);
  if not found then
    return jsonb_build_object('state', 'not_found');
  end if;
  return jsonb_build_object(
    'state', 'ok', 'status', s.status,
    'storageKey', s.storage_key, 'thumbKey', s.thumb_key, 'displayKey', s.display_key,
    'mime', s.mime, 'size', s.size_bytes);
end $$;

create function public.portal_reject_upload(p_token text, p_session uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.order_attachment_uploads
     set status = 'rejected'
   where id = p_session and status = 'pending'
     and link_id = (select id from public.order_portal_links where token = p_token);
end $$;

-- Attaches a file the server already checked. Repeating it returns the same file.
create function public.finalize_portal_attachment(
  p_token text, p_session uuid, p_checksum text, p_size bigint, p_width int, p_height int,
  p_extra_bytes bigint default 0
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
  s public.order_attachment_uploads;
  aid uuid;
  title text;
  is_pdf boolean;
begin
  o := public.order_portal_open(p_token);
  if o.id is null then
    return jsonb_build_object('state', 'unavailable');
  end if;
  perform 1 from public.orders where id = o.id for update;

  select * into s from public.order_attachment_uploads
   where id = p_session and order_id = o.id
     and link_id = (select id from public.order_portal_links where token = p_token)
   for update;
  if not found then
    return jsonb_build_object('state', 'not_found');
  end if;
  if s.status = 'confirmed' then
    return jsonb_build_object('state', 'ok', 'attachmentId', s.attachment_id);
  end if;
  if s.status <> 'pending' or s.expires_at < now() then
    return jsonb_build_object('state', 'invalid');
  end if;
  if not public.portal_references_open(o) then
    return jsonb_build_object('state', 'closed');
  end if;
  if (select count(*) from public.order_attachments
       where order_id = o.id and status = 'active' and purpose = 'reference') >= 5 then
    return jsonb_build_object('state', 'too_many');
  end if;

  is_pdf := s.mime = 'application/pdf';
  title := left(btrim(coalesce(
             regexp_replace(coalesce(s.original_name, ''), '\.[A-Za-z0-9]{2,5}$', ''), '')), 120);
  if title = '' then
    title := 'Referência do cliente';
  end if;

  insert into public.order_attachments
    (order_id, item_id, title, source, storage_key, thumb_key, display_key, checksum, mime,
     size_bytes, extra_bytes, width, height, original_name, created_by)
  values
    (o.id, null, title, 'customer', s.storage_key,
     case when is_pdf then null else s.thumb_key end,
     case when is_pdf then null else s.display_key end,
     p_checksum, s.mime, p_size, greatest(coalesce(p_extra_bytes, 0), 0),
     case when is_pdf then null else p_width end,
     case when is_pdf then null else p_height end,
     s.original_name, null)
  returning id into aid;

  update public.order_attachment_uploads set status = 'confirmed', attachment_id = aid where id = s.id;
  perform public.portal_references_event(o.id, o.number, 'Referência enviada pelo cliente: ' || title);
  return jsonb_build_object('state', 'ok', 'attachmentId', aid);
end $$;

-- What the customer sees of the references of the order: files and links, newest last. The keys of the
-- files go to the server only, to sign the links.
create function public.resolve_order_references(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
  files jsonb;
  links jsonb;
  active_files int;
  active_links int;
begin
  o := public.order_portal_open(p_token);
  if o.id is null then
    return jsonb_build_object('state', 'unavailable');
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', a.id, 'title', a.title, 'note', a.note, 'source', a.source, 'mime', a.mime,
           'sizeBytes', a.size_bytes, 'createdAt', a.created_at,
           'thumbKey', a.thumb_key, 'displayKey', a.display_key, 'storageKey', a.storage_key)
           order by a.created_at), '[]'::jsonb), count(*)
    into files, active_files
    from public.order_attachments a
   where a.order_id = o.id and a.status = 'active' and a.purpose = 'reference';

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', l.id, 'title', l.title, 'url', l.url, 'note', l.note, 'source', l.source)
           order by l.created_at), '[]'::jsonb), count(*)
    into links, active_links
    from public.order_reference_links l where l.order_id = o.id;

  return jsonb_build_object(
    'state', 'ok',
    'open', public.portal_references_open(o),
    'remaining', greatest(5 - active_files, 0),
    'linksRemaining', greatest(10 - active_links, 0),
    'files', files,
    'links', links);
end $$;

-- The customer takes back what they sent, while the order accepts references.
create function public.portal_remove_attachment(p_token text, p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
begin
  o := public.order_portal_open(p_token);
  if o.id is null then
    return jsonb_build_object('state', 'unavailable');
  end if;
  if not public.portal_references_open(o) then
    return jsonb_build_object('state', 'closed');
  end if;
  update public.order_attachments
     set status = 'removed', removed_at = now(), remove_reason = 'Removida pelo cliente'
   where id = p_id and order_id = o.id and source = 'customer' and status = 'active' and purpose = 'reference';
  if not found then
    return jsonb_build_object('state', 'not_found');
  end if;
  return jsonb_build_object('state', 'ok');
end $$;

create function public.portal_add_link(p_token text, p_title text, p_url text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
  clean_title text := left(btrim(replace(coalesce(p_title, ''), chr(0), '')), 120);
  clean_url text := btrim(replace(coalesce(p_url, ''), chr(0), ''));
begin
  o := public.order_portal_open(p_token);
  if o.id is null then
    return jsonb_build_object('state', 'unavailable');
  end if;
  if not public.portal_references_open(o) then
    return jsonb_build_object('state', 'closed');
  end if;
  if clean_title = '' or clean_url !~* '^https?://[^\s]+$' or char_length(clean_url) > 500 then
    return jsonb_build_object('state', 'invalid');
  end if;
  perform 1 from public.orders where id = o.id for update;
  if (select count(*) from public.order_reference_links where order_id = o.id) >= 10 then
    return jsonb_build_object('state', 'too_many');
  end if;
  -- Same brake as for files: a stranger with the code cannot fill the order with links.
  if (select count(*) from public.order_reference_links
       where order_id = o.id and source = 'customer' and created_at > now() - interval '1 hour') >= 5 then
    return jsonb_build_object('state', 'rate_limited');
  end if;

  insert into public.order_reference_links (order_id, title, url, source)
  values (o.id, clean_title, clean_url, 'customer');
  perform public.portal_references_event(o.id, o.number, 'Link de referência enviado pelo cliente: ' || clean_title);
  return jsonb_build_object('state', 'ok');
end $$;

create function public.portal_remove_link(p_token text, p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
begin
  o := public.order_portal_open(p_token);
  if o.id is null then
    return jsonb_build_object('state', 'unavailable');
  end if;
  if not public.portal_references_open(o) then
    return jsonb_build_object('state', 'closed');
  end if;
  delete from public.order_reference_links
   where id = p_id and order_id = o.id and source = 'customer';
  if not found then
    return jsonb_build_object('state', 'not_found');
  end if;
  return jsonb_build_object('state', 'ok');
end $$;

-- Privileges ----------------------------------------------------------------------------

revoke all on function public.portal_references_open(public.orders) from public, anon, authenticated;
revoke all on function public.portal_references_event(uuid, text, text) from public, anon, authenticated;

-- The public entry points.
revoke all on function public.portal_upload_context(text) from public;
revoke all on function public.portal_open_upload(text, text, text, text, text, bigint, text) from public;
revoke all on function public.portal_upload_session(text, uuid) from public;
revoke all on function public.portal_reject_upload(text, uuid) from public;
revoke all on function public.finalize_portal_attachment(text, uuid, text, bigint, int, int, bigint) from public;
revoke all on function public.resolve_order_references(text) from public;
revoke all on function public.portal_remove_attachment(text, uuid) from public;
revoke all on function public.portal_add_link(text, text, text) from public;
revoke all on function public.portal_remove_link(text, uuid) from public;

grant execute on function public.portal_upload_context(text) to anon, authenticated;
grant execute on function public.portal_open_upload(text, text, text, text, text, bigint, text) to anon, authenticated;
grant execute on function public.portal_upload_session(text, uuid) to anon, authenticated;
grant execute on function public.portal_reject_upload(text, uuid) to anon, authenticated;
grant execute on function public.finalize_portal_attachment(text, uuid, text, bigint, int, int, bigint) to anon, authenticated;
grant execute on function public.resolve_order_references(text) to anon, authenticated;
grant execute on function public.portal_remove_attachment(text, uuid) to anon, authenticated;
grant execute on function public.portal_add_link(text, text, text) to anon, authenticated;
grant execute on function public.portal_remove_link(text, uuid) to anon, authenticated;
