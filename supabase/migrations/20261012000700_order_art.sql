-- Art of an order line (docs/modulos/encomendas-acompanhamento-cliente.md, stage 5): the versions of the
-- art, and the customer's decision on the tracking page.
--
-- Error codes raised by the staff function (mapped to Portuguese in the app):
--   forbidden, order_not_found, order_not_active, stage_invalid, session_invalid.
-- The public function never raises: it answers with a `state` (ok, unavailable, superseded,
-- already_answered, invalid, name_required).
--
-- Rules kept by the database:
--   * Every upload of art is a new version of the same line; the customer sees the latest and,
--     if they want, the earlier ones with their dates.
--   * Approving records the exact version, the name typed and the time, and lets the line go to
--     production. Asking for changes sends the line back to creation and the text becomes a message
--     of the customer in the conversation.
--   * A new version of the art after the approval (or while it is being awaited) invalidates it: the
--     line goes back to "approval" and production is blocked until the customer approves again.
--   * The team can still approve or reject on the customer's behalf ("approved on Instagram"): that
--     decision is marked as made by the team.
--   * Art files are order files like the references: they are removed from the bucket when the
--     order is cancelled (their rows go with them).

-- Art files are attachments with their own purpose ------------------------------

alter table public.order_attachments drop constraint order_attachments_purpose_check;
alter table public.order_attachments add constraint order_attachments_purpose_check
  check (purpose in ('reference', 'art'));

alter table public.order_attachment_uploads
  add column purpose text not null default 'reference' check (purpose in ('reference', 'art'));

-- The limit of 5 counts references only; art has no limit of its own (one file per version), and a
-- session opened for art cannot be finalized as a reference.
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
  if s.status <> 'pending' or s.expires_at < now() or s.purpose <> 'reference' then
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
       where order_id = s.order_id and status = 'active' and purpose = 'reference') >= 5 then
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

-- Versions ----------------------------------------------------------------------

create table public.order_art_versions (
  id               uuid primary key default gen_random_uuid(),
  order_id         uuid not null references public.orders (id) on delete cascade,
  item_id          uuid not null references public.order_items (id) on delete cascade,
  number           int not null,
  attachment_id    uuid not null references public.order_attachments (id) on delete cascade,
  -- draft: uploaded, not asked for approval yet; awaiting: the customer has to decide.
  state            text not null default 'draft'
                     check (state in ('draft', 'awaiting', 'approved', 'adjustments_requested', 'superseded')),
  decided_at       timestamptz,
  -- Name the customer typed; null when the team decided for them.
  decided_by_name  text check (decided_by_name is null or char_length(decided_by_name) <= 60),
  decision_message text check (decision_message is null or char_length(decision_message) <= 2000),
  source           text check (source is null or source in ('portal', 'team')),
  created_at       timestamptz not null default now(),
  created_by       uuid default auth.uid(),
  unique (item_id, number)
);
create index order_art_versions_item_idx on public.order_art_versions (item_id, number);
create index order_art_versions_order_idx on public.order_art_versions (order_id);

-- Staff function ----------------------------------------------------------------

-- Attaches an uploaded file as the next version of the art of a line. Sent for approval at once when
-- the line is already in approval or production (it invalidates what was approved); otherwise it
-- waits as a draft until the team asks for the approval.
create function public.finalize_order_art(
  p_session uuid,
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
  line public.order_items;
  aid uuid;
  n int;
  new_state text;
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
  if s.status <> 'pending' or s.expires_at < now() or s.purpose <> 'art' or s.item_id is null then
    raise exception 'session_invalid';
  end if;

  select * into o from public.orders where id = s.order_id for update;
  if not found then
    raise exception 'order_not_found';
  end if;
  if o.status not in ('confirmed', 'in_progress', 'ready') then
    raise exception 'order_not_active';
  end if;
  select * into line from public.order_items where id = s.item_id and order_id = s.order_id for update;
  if not found then
    raise exception 'order_not_found';
  end if;
  if line.stage not in ('creation', 'approval', 'production') then
    raise exception 'stage_invalid';
  end if;

  select coalesce(max(number), 0) + 1 into n from public.order_art_versions where item_id = line.id;
  is_pdf := s.mime = 'application/pdf';

  insert into public.order_attachments
    (order_id, item_id, purpose, title, storage_key, thumb_key, display_key, checksum, mime,
     size_bytes, extra_bytes, width, height, original_name)
  values
    (s.order_id, line.id, 'art', left('Arte da linha ' || line.line_no || ' · versão ' || n, 120),
     s.storage_key,
     case when is_pdf then null else s.thumb_key end,
     case when is_pdf then null else s.display_key end,
     p_checksum, s.mime, p_size, greatest(coalesce(p_extra_bytes, 0), 0),
     case when is_pdf then null else p_width end,
     case when is_pdf then null else p_height end,
     s.original_name)
  returning id into aid;

  update public.order_art_versions
     set state = 'superseded'
   where item_id = line.id and state in ('draft', 'awaiting', 'approved', 'adjustments_requested');

  new_state := case when line.stage in ('approval', 'production') then 'awaiting' else 'draft' end;
  insert into public.order_art_versions (order_id, item_id, number, attachment_id, state)
  values (s.order_id, line.id, n, aid, new_state);

  update public.order_attachment_uploads set status = 'confirmed', attachment_id = aid where id = s.id;

  if new_state = 'awaiting' then
    -- The art changed after it was sent or approved: the customer has to approve this one.
    if line.stage = 'production' then
      update public.order_items
         set stage = 'approval', stage_changed_at = now(), approved_at = null
       where id = line.id;
      perform public.order_refresh_status(s.order_id);
    end if;
    if not exists (select 1 from public.order_portal_links where order_id = s.order_id and status = 'active') then
      insert into public.order_portal_links (order_id) values (s.order_id);
    end if;
    insert into public.order_messages (order_id, number, author, kind, body, event_type)
    values (s.order_id, public.chat_next_number(s.order_id), 'system', 'event',
            'A arte da linha ' || line.line_no || ' foi atualizada e precisa da sua aprovação (versão ' || n || ').',
            'art_updated');
  end if;

  perform public.order_log(s.order_id, 'art_uploaded', line.stage, case when new_state = 'awaiting' then 'approval' else line.stage end,
                           'Linha ' || line.line_no || ': versão ' || n);
  return jsonb_build_object('attachmentId', aid, 'versionNumber', n);
end $$;

-- Team decisions (the existing buttons of the line) keep the versions in step ----------

create function public.order_art_sync() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v public.order_art_versions;
begin
  if new.stage is not distinct from old.stage then
    return new;
  end if;

  if old.stage = 'creation' and new.stage = 'approval' then
    -- Asking for the approval: the art waiting as a draft is what the customer will see.
    select * into v from public.order_art_versions
     where item_id = new.id and state = 'draft' order by number desc limit 1;
    if found then
      update public.order_art_versions set state = 'awaiting' where id = v.id;
      if not exists (select 1 from public.order_portal_links where order_id = new.order_id and status = 'active') then
        insert into public.order_portal_links (order_id) values (new.order_id);
      end if;
      insert into public.order_messages (order_id, number, author, kind, body, event_type)
      values (new.order_id, public.chat_next_number(new.order_id), 'system', 'event',
              'A arte da linha ' || new.line_no || ' está pronta para você conferir (versão ' || v.number || ').',
              'art_ready');
    end if;
  elsif old.stage = 'approval' and new.stage = 'production' then
    update public.order_art_versions
       set state = 'approved', decided_at = now(), decided_by_name = null, source = 'team'
     where item_id = new.id and state = 'awaiting';
  elsif old.stage = 'approval' and new.stage = 'creation' then
    update public.order_art_versions
       set state = 'adjustments_requested', decided_at = now(), decided_by_name = null, source = 'team'
     where item_id = new.id and state = 'awaiting';
  end if;
  return new;
end $$;

create trigger order_art_sync_trg
  after update of stage on public.order_items
  for each row execute function public.order_art_sync();

-- Public functions (the tracking page) --------------------------------------------

-- The art the customer can see: for each line with art that was sent, its versions (never the ones
-- still in draft), newest first. Storage keys go to the server only, to sign the links.
create function public.resolve_order_art(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
  result jsonb;
begin
  o := public.order_portal_open(p_token);
  if o.id is null then
    return jsonb_build_object('state', 'unavailable');
  end if;
  if o.status in ('draft', 'cancelled') then
    return jsonb_build_object('state', 'ok', 'lines', '[]'::jsonb);
  end if;

  select coalesce(jsonb_agg(l.j order by l.line_no), '[]'::jsonb) into result
    from (
      select i.line_no,
             jsonb_build_object(
               'itemId', i.id,
               'lineNo', i.line_no,
               'name', i.product_name,
               'description', i.description,
               'pending', i.stage = 'approval' and exists (
                 select 1 from public.order_art_versions x
                  where x.item_id = i.id and x.state = 'awaiting'),
               'open', o.status in ('confirmed', 'in_progress', 'ready'),
               'versions', (
                 select jsonb_agg(jsonb_build_object(
                          'id', v.id, 'number', v.number, 'state', v.state,
                          'decidedAt', v.decided_at, 'decidedBy', v.decided_by_name,
                          'source', v.source, 'message', v.decision_message,
                          'createdAt', v.created_at,
                          'mime', a.mime, 'width', a.width, 'height', a.height,
                          'thumbKey', a.thumb_key, 'displayKey', a.display_key,
                          'storageKey', a.storage_key, 'fileName', a.original_name)
                          order by v.number desc)
                   from public.order_art_versions v
                   join public.order_attachments a on a.id = v.attachment_id
                  where v.item_id = i.id and v.state <> 'draft')) as j
        from public.order_items i
       where i.order_id = o.id
         and exists (select 1 from public.order_art_versions x where x.item_id = i.id and x.state <> 'draft')
    ) l;

  return jsonb_build_object('state', 'ok', 'lines', result);
end $$;

create function public.decide_order_art(
  p_token text, p_item uuid, p_version uuid, p_kind text, p_name text, p_message text
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
  line public.order_items;
  v public.order_art_versions;
  clean_name text := left(btrim(replace(coalesce(p_name, ''), chr(0), '')), 60);
  clean_message text := btrim(replace(coalesce(p_message, ''), chr(0), ''));
begin
  o := public.order_portal_open(p_token);
  if o.id is null then
    return jsonb_build_object('state', 'unavailable');
  end if;
  if p_kind not in ('approved', 'adjustments') then
    return jsonb_build_object('state', 'invalid');
  end if;

  perform 1 from public.orders where id = o.id for update;
  select * into line from public.order_items where id = p_item and order_id = o.id for update;
  if not found then
    return jsonb_build_object('state', 'unavailable');
  end if;
  select * into v from public.order_art_versions where id = p_version and item_id = line.id for update;
  if not found then
    return jsonb_build_object('state', 'unavailable');
  end if;
  if v.state = 'superseded' then
    return jsonb_build_object('state', 'superseded');
  end if;
  if v.state <> 'awaiting' then
    return jsonb_build_object('state', 'already_answered');
  end if;
  if line.stage <> 'approval' or o.status not in ('confirmed', 'in_progress', 'ready') then
    return jsonb_build_object('state', 'unavailable');
  end if;
  if clean_name = '' then
    return jsonb_build_object('state', 'name_required');
  end if;
  if p_kind = 'adjustments' and (clean_message = '' or char_length(clean_message) > 2000) then
    return jsonb_build_object('state', 'invalid');
  end if;

  -- The version first, then the line: the trigger only touches versions still awaiting.
  if p_kind = 'approved' then
    update public.order_art_versions
       set state = 'approved', decided_at = now(), decided_by_name = clean_name, source = 'portal'
     where id = v.id;
    update public.order_items
       set stage = 'production', stage_changed_at = now(), approved_at = now()
     where id = line.id;
    perform public.order_log(o.id, 'line_approve', 'approval', 'production',
      'Linha ' || line.line_no || ': arte aprovada por ' || clean_name || ' (versão ' || v.number || ')');
    insert into public.order_messages (order_id, number, author, kind, body, event_type)
    values (o.id, public.chat_next_number(o.id), 'system', 'event',
            'Arte da linha ' || line.line_no || ' aprovada por ' || clean_name || ' (versão ' || v.number || ').',
            'art_approved');
  else
    update public.order_art_versions
       set state = 'adjustments_requested', decided_at = now(), decided_by_name = clean_name,
           decision_message = clean_message, source = 'portal'
     where id = v.id;
    update public.order_items
       set stage = 'creation', stage_changed_at = now(), approved_at = null
     where id = line.id;
    perform public.order_log(o.id, 'line_reject', 'approval', 'creation',
      'Linha ' || line.line_no || ': ajustes pedidos por ' || clean_name || ' (versão ' || v.number || ')');
    -- The request is a message of the customer, so the team answers in the same place.
    insert into public.order_messages (order_id, number, author, kind, body, customer_name)
    values (o.id, public.chat_next_number(o.id), 'customer', 'message', clean_message, clean_name);
    insert into public.order_messages (order_id, number, author, kind, body, event_type)
    values (o.id, public.chat_next_number(o.id), 'system', 'event',
            'Pedido de ajustes na arte da linha ' || line.line_no || ' (versão ' || v.number || ').',
            'art_adjustments');
  end if;
  perform public.order_refresh_status(o.id);

  perform public.notify_users(
    'order.customer_response',
    case when p_kind = 'approved' then 'Arte aprovada' else 'Cliente pediu ajustes na arte' end,
    'Encomenda ' || o.number || ', linha ' || line.line_no || ': ' || clean_name
      || case when p_kind = 'approved' then ' aprovou a versão ' else ' pediu ajustes na versão ' end
      || v.number || '.',
    '/admin/orders/' || o.id,
    'order', o.id,
    'order.customer_response:' || v.id || ':' || p_kind);

  return jsonb_build_object('state', 'ok');
end $$;

-- RLS and privileges ---------------------------------------------------------------

alter table public.order_art_versions enable row level security;
create policy "read order art versions" on public.order_art_versions for select
  using (public.has_action('orders.view'));
revoke all on public.order_art_versions from anon, authenticated;
grant select on public.order_art_versions to authenticated;

revoke all on function public.finalize_order_art(uuid, text, bigint, int, int, bigint) from public, anon;
revoke all on function public.order_art_sync() from public, anon, authenticated;

-- The public entry points.
revoke all on function public.resolve_order_art(text) from public;
revoke all on function public.decide_order_art(text, uuid, uuid, text, text, text) from public;
grant execute on function public.resolve_order_art(text) to anon, authenticated;
grant execute on function public.decide_order_art(text, uuid, uuid, text, text, text) to anon, authenticated;
