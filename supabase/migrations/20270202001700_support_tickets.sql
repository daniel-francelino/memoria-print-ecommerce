-- Support tickets S1 (docs/espacos/support-tickets.md, customer area P10). Existing migrations are untouched. Nothing here is executed against a database yet.
--   * Tables: support_tickets, support_messages, support_ticket_notes (internal notes, a SEPARATE table so no filter bug can leak a note),
--     support_ticket_events, support_ticket_attachments, support_attachment_purge (storage paths waiting to be deleted by a server job).
--     RLS on, no policy, every grant revoked: closed to anon, authenticated and service_role. Only the security definer functions touch them.
--   * Owner decisions (2026-12-03): up to 3 images per message or ticket (jpeg, png, webp, 5 MB each) are in v1; closed tickets are kept without a
--     time limit (no retention job); no staff e-mail alert (the admin badge is enough); only a signed-in account opens tickets.
--   * Customer functions (service_role only): customer_support_create, _list, _get, _reply, _close, _attachment_get. Each takes the session token hash
--     and resolves the account in SQL (customer_session_account); the app never passes an account id. A foreign, unknown or erased ticket answers
--     not_found. No customer function reads support_ticket_notes, the assignee or the staff user id. Reopening is a reply to a closed ticket within
--     30 days of its closing. At most 5 non-closed tickets per account, 50 customer messages per ticket, 30 attachments per ticket, 100 live attachments per account (answer attachment_limit), 3 per message.
--     Answers: ok | none (no valid session) | invalid | not_found | limit (5 open tickets) | message_limit | attachment_limit | expired (reopen window).
--     The optional order number is validated exactly as customer_order_get does (order of this account e-mail, through shop_checkouts); a foreign or
--     unknown number answers not_found. The stored value is the canonical order number, as text, with no foreign key.
--   * Attachments: the row stores only the storage path, mime, size and an optional original name. Path convention (private bucket, same as order
--     files, next to the orders/ prefix): support/<uuid>.<jpg|png|webp>, a random uuid made by the server. The database never sees bytes. The
--     upload and signed-URL server code is a later slice; the paths it passes here must already be uploaded and verified. A path is unique, so it
--     can be attached once. customer_support_attachment_get returns the path of an attachment of the caller's own ticket, for signing.
--   * Mail (shop_email_enqueue, errors swallowed, same transaction): support_received:<ticket id> from customer_support_create and
--     support_reply:<message id> from support_notify_reply(message id), an internal function (no role can execute it) that the staff reply function
--     of the admin slice calls. Payload: template, to, locale, ticketNumber. Never a subject or a body.
--   * Erasure: customer_account_erase (20270202000900) is NOT replaced. It deletes the customer_accounts row, and a BEFORE DELETE trigger on that
--     table (support_account_erasure) runs first: redacts message bodies and note bodies, replaces the ticket subject with a neutral constant, closes
--     the ticket, sets account_id to null, queues the attachment paths in support_attachment_purge, deletes the attachment rows and scrubs pending
--     support e-mail jobs of that address. The ticket skeleton (number, category, kind, dates) stays. No e-mail is stored on tickets.
--   * Permissions support.view, support.reply, support.close are inserted like newsletter.view and are NOT given to any role. The admin functions
--     that use them (list, get, reply, note, status, assign, counts) belong to the next migration (20270202001800).
--   * No new error codes are raised: customer answers are statuses, as in the account functions.

insert into public.actions (key, module, description, admin_only, requires) values
  ('support.view', 'support', 'Ver a caixa de pedidos de suporte, as conversas, as notas internas e o e-mail do cliente', false, '{}'),
  ('support.reply', 'support', 'Responder a pedidos de suporte, escrever notas internas e atribuir pedidos', false, '{support.view}'),
  ('support.close', 'support', 'Fechar e reabrir pedidos de suporte', false, '{support.view}')
on conflict (key) do nothing;

create table public.support_tickets (
  id               uuid primary key default gen_random_uuid(),
  number           bigint generated always as identity,
  account_id       uuid references public.customer_accounts (id) on delete set null,
  category         text not null check (category in ('order', 'data_request', 'other')),
  request_kind     text check (request_kind is null or request_kind in ('access', 'erasure', 'rectification', 'other')),
  order_number     text check (order_number is null or char_length(order_number) between 1 and 40),
  subject          text not null check (char_length(subject) between 3 and 120 and subject !~ '[\u200B-\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]'),
  status           text not null default 'open' check (status in ('open', 'answered', 'waiting_customer', 'closed')),
  locale           text not null default 'pt' check (locale ~ '^[a-z]{2}(-[A-Z]{2})?$'),
  assignee_id      uuid references public.profiles (id) on delete set null,
  version          int not null default 1 check (version >= 1),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  last_customer_at timestamptz not null default now(),
  last_staff_at    timestamptz,
  closed_at        timestamptz,
  redacted_at      timestamptz,
  constraint support_tickets_number_uniq unique (number),
  constraint support_tickets_kind_check check ((category = 'data_request') = (request_kind is not null)),
  constraint support_tickets_closed_check check ((status = 'closed') = (closed_at is not null))
);
create index support_tickets_status_idx on public.support_tickets (status, updated_at desc);
create index support_tickets_account_idx on public.support_tickets (account_id, created_at desc);
alter table public.support_tickets enable row level security;
revoke all on table public.support_tickets from public, anon, authenticated, service_role;

create table public.support_messages (
  id             uuid primary key default gen_random_uuid(),
  ticket_id      uuid not null references public.support_tickets (id) on delete cascade,
  author_kind    text not null check (author_kind in ('customer', 'staff')),
  author_user_id uuid references public.profiles (id) on delete set null,
  body           text not null check (char_length(body) between 1 and 4000 and translate(body, E'\n\t', '') !~ '[[:cntrl:]]'),
  created_at     timestamptz not null default now(),
  redacted_at    timestamptz,
  constraint support_messages_author_check check (author_kind = 'staff' or author_user_id is null)
);
create index support_messages_ticket_idx on public.support_messages (ticket_id, created_at);
alter table public.support_messages enable row level security;
revoke all on table public.support_messages from public, anon, authenticated, service_role;

create table public.support_ticket_notes (
  id             uuid primary key default gen_random_uuid(),
  ticket_id      uuid not null references public.support_tickets (id) on delete cascade,
  author_user_id uuid references public.profiles (id) on delete set null,
  body           text not null check (char_length(body) between 1 and 2000 and translate(body, E'\n\t', '') !~ '[[:cntrl:]]'),
  created_at     timestamptz not null default now(),
  redacted_at    timestamptz
);
create index support_ticket_notes_ticket_idx on public.support_ticket_notes (ticket_id, created_at);
alter table public.support_ticket_notes enable row level security;
revoke all on table public.support_ticket_notes from public, anon, authenticated, service_role;

create table public.support_ticket_events (
  id            uuid primary key default gen_random_uuid(),
  ticket_id     uuid not null references public.support_tickets (id) on delete cascade,
  kind          text not null check (kind in (
                  'created', 'customer_reply', 'closed', 'reopened', 'staff_reply', 'status_changed', 'assigned', 'unassigned', 'note_added')),
  actor_user_id uuid references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now()
);
create index support_ticket_events_ticket_idx on public.support_ticket_events (ticket_id, created_at);
alter table public.support_ticket_events enable row level security;
revoke all on table public.support_ticket_events from public, anon, authenticated, service_role;

create table public.support_ticket_attachments (
  id            uuid primary key default gen_random_uuid(),
  ticket_id     uuid not null references public.support_tickets (id) on delete cascade,
  message_id    uuid not null references public.support_messages (id) on delete cascade,
  position      smallint not null check (position between 1 and 3),
  storage_path  text not null check (storage_path ~ '^support/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$'),
  mime          text not null check (mime in ('image/jpeg', 'image/png', 'image/webp')),
  size_bytes    int not null check (size_bytes between 1 and 5242880),
  original_name text check (original_name is null or (char_length(original_name) between 1 and 200 and original_name !~ '[[:cntrl:]]' and original_name !~ '[\u200B-\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]')),
  created_at    timestamptz not null default now(),
  constraint support_ticket_attachments_path_uniq unique (storage_path),
  constraint support_ticket_attachments_position_uniq unique (message_id, position),
  constraint support_ticket_attachments_ext_check check (
    (mime = 'image/jpeg' and storage_path like '%.jpg') or (mime = 'image/png' and storage_path like '%.png')
    or (mime = 'image/webp' and storage_path like '%.webp'))
);
create index support_ticket_attachments_ticket_idx on public.support_ticket_attachments (ticket_id);
alter table public.support_ticket_attachments enable row level security;
revoke all on table public.support_ticket_attachments from public, anon, authenticated, service_role;

create table public.support_attachment_purge (
  id           bigint generated always as identity primary key,
  storage_path text not null unique check (char_length(storage_path) <= 200),
  queued_at    timestamptz not null default now(),
  attempts     int not null default 0 check (attempts >= 0)
);
alter table public.support_attachment_purge enable row level security;
revoke all on table public.support_attachment_purge from public, anon, authenticated, service_role;

create function public.support_attachments_valid(p_items jsonb) returns boolean
language plpgsql immutable set search_path = public, pg_temp as $$
declare
  v_item jsonb;
  v_path text;
  v_mime text;
begin
  if p_items is null or p_items = 'null'::jsonb then
    return true;
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 3 then
    return false;
  end if;
  for v_item in select value from jsonb_array_elements(p_items) loop
    if jsonb_typeof(v_item) <> 'object'
       or jsonb_typeof(v_item -> 'path') is distinct from 'string'
       or jsonb_typeof(v_item -> 'mime') is distinct from 'string'
       or jsonb_typeof(v_item -> 'size') is distinct from 'number'
       or (v_item ? 'name' and jsonb_typeof(v_item -> 'name') not in ('string', 'null')) then
      return false;
    end if;
    v_path := v_item ->> 'path';
    v_mime := v_item ->> 'mime';
    if v_path !~ '^support/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$'
       or v_mime not in ('image/jpeg', 'image/png', 'image/webp')
       or not ((v_mime = 'image/jpeg' and v_path like '%.jpg') or (v_mime = 'image/png' and v_path like '%.png')
               or (v_mime = 'image/webp' and v_path like '%.webp'))
       or (v_item ->> 'size') !~ '^[0-9]+$'
       or (v_item ->> 'size')::numeric not between 1 and 5242880
       or (v_item ->> 'name' is not null and (char_length(v_item ->> 'name') not between 1 and 200 or (v_item ->> 'name') ~ '[[:cntrl:]]' or (v_item ->> 'name') ~ '[\u200B-\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]')) then
      return false;
    end if;
  end loop;
  return (select count(distinct value ->> 'path') = jsonb_array_length(p_items) from jsonb_array_elements(p_items));
end $$;

create function public.support_attachments_add(p_ticket uuid, p_message uuid, p_items jsonb) returns void
language sql security definer set search_path = public, pg_temp as $$
  insert into public.support_ticket_attachments (ticket_id, message_id, position, storage_path, mime, size_bytes, original_name)
  select p_ticket, p_message, (e.ord)::smallint, e.value ->> 'path', e.value ->> 'mime', (e.value ->> 'size')::int,
         nullif(e.value ->> 'name', '')
    from jsonb_array_elements(coalesce(nullif(p_items, 'null'::jsonb), '[]'::jsonb)) with ordinality as e(value, ord)
$$;

create function public.support_notify_received(p_ticket uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.shop_email_enqueue('support_received:' || t.id::text, jsonb_build_object(
    'template', 'support_received', 'to', a.email_norm, 'locale', t.locale, 'ticketNumber', t.number))
    from public.support_tickets t
    join public.customer_accounts a on a.id = t.account_id
   where t.id = p_ticket;
exception when others then
  raise warning 'support_notify_received_failed %', sqlstate;
end $$;

create function public.support_notify_reply(p_message uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.shop_email_enqueue('support_reply:' || m.id::text, jsonb_build_object(
    'template', 'support_reply', 'to', a.email_norm, 'locale', t.locale, 'ticketNumber', t.number))
    from public.support_messages m
    join public.support_tickets t on t.id = m.ticket_id
    join public.customer_accounts a on a.id = t.account_id
   where m.id = p_message and m.author_kind = 'staff';
exception when others then
  raise warning 'support_notify_reply_failed %', sqlstate;
end $$;

create function public.customer_support_create(
  p_token_hash bytea, p_category text, p_request_kind text, p_order_number text, p_subject text, p_body text, p_attachments jsonb
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_invalid constant jsonb := jsonb_build_object('status', 'invalid');
  v_account uuid := public.customer_session_account(p_token_hash);
  v_category text := btrim(coalesce(p_category, ''));
  v_kind text := nullif(btrim(coalesce(p_request_kind, '')), '');
  v_ref text := nullif(upper(btrim(coalesce(p_order_number, ''))), '');
  v_subject text := btrim(coalesce(p_subject, ''));
  v_body text := btrim(replace(replace(coalesce(p_body, ''), E'\r\n', E'\n'), E'\r', E'\n'));
  v_email text;
  v_locale text;
  v_order text;
  v_ticket uuid;
  v_number bigint;
  v_message uuid;
begin
  if v_account is null then
    return jsonb_build_object('status', 'none');
  end if;
  if v_category not in ('order', 'data_request', 'other')
     or (v_category = 'data_request') <> (v_kind is not null)
     or (v_kind is not null and v_kind not in ('access', 'erasure', 'rectification', 'other'))
     or char_length(v_subject) not between 3 and 120 or v_subject ~ '[[:cntrl:]]' or v_subject ~ '[\u200B-\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]'
     or char_length(v_body) not between 1 and 4000 or translate(v_body, E'\n\t', '') ~ '[[:cntrl:]]'
     or not public.support_attachments_valid(p_attachments) then
    return c_invalid;
  end if;
  select email_norm, locale into v_email, v_locale from public.customer_accounts where id = v_account for update;
  if v_email is null then
    return jsonb_build_object('status', 'none');
  end if;
  if (select count(*) from public.support_tickets where account_id = v_account and status <> 'closed') >= 5 then
    return jsonb_build_object('status', 'limit');
  end if;
  if jsonb_typeof(p_attachments) = 'array' and jsonb_array_length(p_attachments) > 0
     and (select count(*) from public.support_ticket_attachments a join public.support_tickets x on x.id = a.ticket_id
           where x.account_id = v_account) + jsonb_array_length(p_attachments) > 100 then
    return jsonb_build_object('status', 'attachment_limit');
  end if;
  if v_ref is not null then
    if char_length(v_ref) > 40 then
      return jsonb_build_object('status', 'not_found');
    end if;
    select o.number into v_order
      from public.orders o
     where o.number = v_ref
       and exists (select 1 from public.shop_checkouts c
                    where c.order_id = o.id and lower(c.customer_email) = v_email)
     limit 1;
    if v_order is null then
      return jsonb_build_object('status', 'not_found');
    end if;
  end if;
  begin
    insert into public.support_tickets (account_id, category, request_kind, order_number, subject, locale)
    values (v_account, v_category, v_kind, v_order, v_subject, coalesce(v_locale, 'pt'))
    returning id, number into v_ticket, v_number;
    insert into public.support_messages (ticket_id, author_kind, body)
    values (v_ticket, 'customer', v_body) returning id into v_message;
    perform public.support_attachments_add(v_ticket, v_message, p_attachments);
    insert into public.support_ticket_events (ticket_id, kind) values (v_ticket, 'created');
  exception
    when unique_violation or check_violation then
      return c_invalid;
  end;
  perform public.support_notify_received(v_ticket);
  return jsonb_build_object('status', 'ok', 'number', v_number);
end $$;

create function public.customer_support_list(p_token_hash bytea, p_cursor text, p_limit int) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_account uuid := public.customer_session_account(p_token_hash);
  v_closed int;
  v_ts timestamptz;
  v_id uuid;
  v_items jsonb;
  v_next text;
begin
  if v_account is null then
    return jsonb_build_object('status', 'none');
  end if;
  if p_limit is null or p_limit not between 1 and 20 then
    return jsonb_build_object('status', 'invalid');
  end if;
  if p_cursor is not null then
    if p_cursor !~ '^[01]\|[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{6}\|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      return jsonb_build_object('status', 'invalid');
    end if;
    v_closed := split_part(p_cursor, '|', 1)::int;
    begin
      v_ts := split_part(p_cursor, '|', 2)::timestamp at time zone 'UTC';
    exception
      when datetime_field_overflow or invalid_datetime_format then
        return jsonb_build_object('status', 'invalid');
    end;
    v_id := split_part(p_cursor, '|', 3)::uuid;
  end if;

  with page as (
    select t.id, t.number, t.category, t.request_kind, t.order_number, t.subject, t.status, t.created_at, t.updated_at,
           (t.status = 'closed')::int as closed_flag
      from public.support_tickets t
     where t.account_id = v_account and t.redacted_at is null
       and (p_cursor is null
            or (t.status = 'closed')::int > v_closed
            or ((t.status = 'closed')::int = v_closed and (t.updated_at, t.id) < (v_ts, v_id)))
     order by (t.status = 'closed')::int, t.updated_at desc, t.id desc
     limit p_limit + 1
  ), ranked as (
    select p.*, row_number() over (order by p.closed_flag, p.updated_at desc, p.id desc) as rn, count(*) over () as total
      from page p
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'number', r.number,
           'category', r.category,
           'requestKind', r.request_kind,
           'orderNumber', r.order_number,
           'subject', r.subject,
           'status', r.status,
           'createdAt', r.created_at,
           'updatedAt', r.updated_at) order by r.rn) filter (where r.rn <= p_limit), '[]'::jsonb),
         max(case when r.rn = p_limit and r.total > p_limit
                  then r.closed_flag::text || '|' || to_char(r.updated_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US') || '|' || r.id::text end)
    into v_items, v_next
    from ranked r;

  return jsonb_build_object('status', 'ok', 'items', v_items, 'next', v_next);
end $$;

create function public.customer_support_get(p_token_hash bytea, p_number bigint) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  c_not_found constant jsonb := jsonb_build_object('status', 'not_found');
  v_account uuid := public.customer_session_account(p_token_hash);
  t public.support_tickets;
  v_messages jsonb;
begin
  if v_account is null then
    return jsonb_build_object('status', 'none');
  end if;
  if p_number is null then
    return c_not_found;
  end if;
  select * into t from public.support_tickets where number = p_number and account_id = v_account and redacted_at is null;
  if not found then
    return c_not_found;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', m.id,
           'author', m.author_kind,
           'body', m.body,
           'createdAt', m.created_at,
           'attachments', coalesce((
             select jsonb_agg(jsonb_build_object(
                      'id', a.id, 'mime', a.mime, 'sizeBytes', a.size_bytes, 'name', a.original_name) order by a.position)
               from public.support_ticket_attachments a where a.message_id = m.id), '[]'::jsonb)
         ) order by m.created_at, m.id), '[]'::jsonb)
    into v_messages
    from public.support_messages m where m.ticket_id = t.id;
  return jsonb_build_object('status', 'ok', 'ticket', jsonb_build_object(
    'number', t.number,
    'category', t.category,
    'requestKind', t.request_kind,
    'orderNumber', t.order_number,
    'subject', t.subject,
    'status', t.status,
    'createdAt', t.created_at,
    'updatedAt', t.updated_at,
    'closedAt', t.closed_at,
    'canReply', t.status <> 'closed' or t.closed_at > now() - interval '30 days',
    'messages', v_messages));
end $$;

create function public.customer_support_reply(p_token_hash bytea, p_number bigint, p_body text, p_attachments jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_invalid constant jsonb := jsonb_build_object('status', 'invalid');
  v_account uuid := public.customer_session_account(p_token_hash);
  v_body text := btrim(replace(replace(coalesce(p_body, ''), E'\r\n', E'\n'), E'\r', E'\n'));
  v_count int := case when p_attachments is null or p_attachments = 'null'::jsonb or jsonb_typeof(p_attachments) <> 'array'
                      then 0 else jsonb_array_length(p_attachments) end;
  t public.support_tickets;
  v_message uuid;
  v_reopen boolean;
begin
  if v_account is null then
    return jsonb_build_object('status', 'none');
  end if;
  if p_number is null then
    return jsonb_build_object('status', 'not_found');
  end if;
  if char_length(v_body) not between 1 and 4000 or translate(v_body, E'\n\t', '') ~ '[[:cntrl:]]'
     or not public.support_attachments_valid(p_attachments) then
    return c_invalid;
  end if;
  perform 1 from public.customer_accounts where id = v_account for update;
  select * into t from public.support_tickets
   where number = p_number and account_id = v_account and redacted_at is null for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  v_reopen := t.status = 'closed';
  if v_reopen then
    if t.closed_at is null or t.closed_at <= now() - interval '30 days' then
      return jsonb_build_object('status', 'expired');
    end if;
    if (select count(*) from public.support_tickets where account_id = v_account and status <> 'closed') >= 5 then
      return jsonb_build_object('status', 'limit');
    end if;
  end if;
  if (select count(*) from public.support_messages where ticket_id = t.id and author_kind = 'customer') >= 50 then
    return jsonb_build_object('status', 'message_limit');
  end if;
  if v_count > 0 and (select count(*) from public.support_ticket_attachments where ticket_id = t.id) + v_count > 30 then
    return jsonb_build_object('status', 'attachment_limit');
  end if;
  if v_count > 0 and (select count(*) from public.support_ticket_attachments a join public.support_tickets x on x.id = a.ticket_id
                       where x.account_id = v_account) + v_count > 100 then
    return jsonb_build_object('status', 'attachment_limit');
  end if;
  begin
    insert into public.support_messages (ticket_id, author_kind, body)
    values (t.id, 'customer', v_body) returning id into v_message;
    perform public.support_attachments_add(t.id, v_message, p_attachments);
  exception
    when unique_violation or check_violation then
      return c_invalid;
  end;
  update public.support_tickets
     set status = 'open', closed_at = null, last_customer_at = now(), updated_at = now(), version = version + 1
   where id = t.id;
  insert into public.support_ticket_events (ticket_id, kind) values (t.id, 'customer_reply');
  if v_reopen then
    insert into public.support_ticket_events (ticket_id, kind) values (t.id, 'reopened');
  end if;
  return jsonb_build_object('status', 'ok');
end $$;

create function public.customer_support_close(p_token_hash bytea, p_number bigint) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_account uuid := public.customer_session_account(p_token_hash);
  t public.support_tickets;
begin
  if v_account is null then
    return jsonb_build_object('status', 'none');
  end if;
  if p_number is null then
    return jsonb_build_object('status', 'not_found');
  end if;
  select * into t from public.support_tickets
   where number = p_number and account_id = v_account and redacted_at is null for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  if t.status <> 'closed' then
    update public.support_tickets
       set status = 'closed', closed_at = now(), updated_at = now(), version = version + 1
     where id = t.id;
    insert into public.support_ticket_events (ticket_id, kind) values (t.id, 'closed');
  end if;
  return jsonb_build_object('status', 'ok');
end $$;

create function public.customer_support_attachment_get(p_token_hash bytea, p_number bigint, p_attachment uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_account uuid := public.customer_session_account(p_token_hash);
  a public.support_ticket_attachments;
begin
  if v_account is null then
    return jsonb_build_object('status', 'none');
  end if;
  if p_number is null or p_attachment is null then
    return jsonb_build_object('status', 'not_found');
  end if;
  select x.* into a
    from public.support_ticket_attachments x
    join public.support_tickets t on t.id = x.ticket_id
   where x.id = p_attachment and t.number = p_number and t.account_id = v_account and t.redacted_at is null;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  return jsonb_build_object('status', 'ok', 'path', a.storage_path, 'mime', a.mime, 'sizeBytes', a.size_bytes, 'name', a.original_name);
end $$;

create function public.support_attachments_purge_list(p_limit int) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if p_limit is null or p_limit not between 1 and 500 then
    return jsonb_build_object('status', 'invalid');
  end if;
  return jsonb_build_object('status', 'ok', 'paths', coalesce((
    select jsonb_agg(q.storage_path order by q.attempts, q.id) from (
      select id, attempts, storage_path from public.support_attachment_purge order by attempts, id limit p_limit) q), '[]'::jsonb));
end $$;

create function public.support_attachments_purge_done(p_paths text[]) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  n int;
begin
  if p_paths is null or cardinality(p_paths) not between 1 and 500 then
    return 0;
  end if;
  delete from public.support_attachment_purge where storage_path = any (p_paths);
  get diagnostics n = row_count;
  return n;
end $$;

create function public.support_attachments_purge_failed(p_paths text[]) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  n int;
begin
  if p_paths is null or cardinality(p_paths) not between 1 and 500 then
    return 0;
  end if;
  update public.support_attachment_purge set attempts = attempts + 1 where storage_path = any (p_paths);
  get diagnostics n = row_count;
  return n;
end $$;

create function public.support_account_erasure() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform 1 from public.support_tickets where account_id = old.id for update;
  update public.support_messages m
     set body = 'redacted', redacted_at = now()
    from public.support_tickets t
   where m.ticket_id = t.id and t.account_id = old.id and m.redacted_at is null;
  update public.support_ticket_notes n
     set body = 'redacted', redacted_at = now()
    from public.support_tickets t
   where n.ticket_id = t.id and t.account_id = old.id and n.redacted_at is null;
  insert into public.support_attachment_purge (storage_path)
  select a.storage_path
    from public.support_ticket_attachments a
    join public.support_tickets t on t.id = a.ticket_id
   where t.account_id = old.id
  on conflict (storage_path) do nothing;
  delete from public.support_ticket_attachments a
   using public.support_tickets t
   where a.ticket_id = t.id and t.account_id = old.id;
  update public.support_tickets
     set subject = 'redacted', status = 'closed', closed_at = coalesce(closed_at, now()), account_id = null,
         redacted_at = now(), updated_at = now(), version = version + 1
   where account_id = old.id;
  update public.jobs
     set payload = '{}'::jsonb, payload_redacted_at = now(), updated_at = now()
   where kind = 'email.send' and payload_redacted_at is null
     and payload ->> 'template' in ('support_received', 'support_reply')
     and lower(payload ->> 'to') = old.email_norm;
  return old;
end $$;

create trigger customer_accounts_support_erasure
  before delete on public.customer_accounts
  for each row execute function public.support_account_erasure();

revoke all on function public.support_attachments_valid(jsonb) from public, anon, authenticated, service_role;
revoke all on function public.support_attachments_add(uuid, uuid, jsonb) from public, anon, authenticated, service_role;
revoke all on function public.support_notify_received(uuid) from public, anon, authenticated, service_role;
revoke all on function public.support_notify_reply(uuid) from public, anon, authenticated, service_role;
revoke all on function public.support_account_erasure() from public, anon, authenticated, service_role;
revoke all on function public.customer_support_create(bytea, text, text, text, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.customer_support_list(bytea, text, int) from public, anon, authenticated;
revoke all on function public.customer_support_get(bytea, bigint) from public, anon, authenticated;
revoke all on function public.customer_support_reply(bytea, bigint, text, jsonb) from public, anon, authenticated;
revoke all on function public.customer_support_close(bytea, bigint) from public, anon, authenticated;
revoke all on function public.customer_support_attachment_get(bytea, bigint, uuid) from public, anon, authenticated;
revoke all on function public.support_attachments_purge_list(int) from public, anon, authenticated;
revoke all on function public.support_attachments_purge_done(text[]) from public, anon, authenticated;
revoke all on function public.support_attachments_purge_failed(text[]) from public, anon, authenticated;
grant execute on function public.customer_support_create(bytea, text, text, text, text, text, jsonb) to service_role;
grant execute on function public.customer_support_list(bytea, text, int) to service_role;
grant execute on function public.customer_support_get(bytea, bigint) to service_role;
grant execute on function public.customer_support_reply(bytea, bigint, text, jsonb) to service_role;
grant execute on function public.customer_support_close(bytea, bigint) to service_role;
grant execute on function public.customer_support_attachment_get(bytea, bigint, uuid) to service_role;
grant execute on function public.support_attachments_purge_list(int) to service_role;
grant execute on function public.support_attachments_purge_done(text[]) to service_role;
grant execute on function public.support_attachments_purge_failed(text[]) to service_role;
