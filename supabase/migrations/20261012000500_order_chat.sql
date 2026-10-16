-- Conversation of an order (docs/modulos/encomendas-acompanhamento-cliente.md, stage 3): text only.
-- The customer writes from the tracking page (`/o/<code>`), the team answers from the order. One
-- conversation per order, kept with it.
--
-- Error codes raised by the staff functions (mapped to Portuguese in the app):
--   forbidden, order_not_found, order_cancelled, message_invalid, message_not_found,
--   message_too_old_to_delete.
-- The public functions never raise: they answer with a `state` (ok, unavailable, closed, blocked,
-- rate_limited, wait_reply, invalid, name_required).
--
-- Rules kept by the database:
--   * Messages are text, at most 2000 characters, and are never removed: deleting marks them.
--   * Internal notes and the names of who answered never leave the server through the public
--     functions; the customer sees every team answer as "Memoria Print".
--   * At most 20 messages an hour and 200 a day per conversation, and 5 before the first answer of
--     the team. The team can mute (no notifications) or block (the customer cannot write).
--   * Cancelled orders, and ones concluded more than 30 days ago, are read only.
--   * Milestones of the order (confirmed, ready, on the way, delivered, cancelled) enter the
--     conversation as system lines.

-- Actions and notifications ---------------------------------------------------

insert into public.actions (key, module, description, admin_only, requires) values
  ('orders.chat', 'orders', 'Ver e responder a conversa das encomendas', false, '{orders.view}')
on conflict (key) do nothing;

insert into public.notification_kinds
  (kind, title, required_action, severity, default_lead_days, schedulable, available)
values
  ('order.customer_message', 'Mensagem de cliente', 'orders.chat', 'info', null, false, true)
on conflict (kind) do nothing;

-- Tables ----------------------------------------------------------------------

create table public.order_chat_settings (
  order_id      uuid primary key references public.orders (id) on delete cascade,
  muted         boolean not null default false,
  blocked       boolean not null default false,
  closed_at     timestamptz,
  -- Last message number handed out: numbers grow by one per order, so "after N" is a cheap query.
  last_number   int not null default 0,
  customer_name text check (customer_name is null or char_length(customer_name) <= 60)
);

create table public.order_messages (
  id             uuid primary key default gen_random_uuid(),
  order_id       uuid not null references public.orders (id) on delete cascade,
  number         int not null,
  author         text not null check (author in ('customer', 'team', 'system')),
  kind           text not null default 'message' check (kind in ('message', 'internal_note', 'event')),
  body           text not null check (btrim(body) <> '' and char_length(body) <= 2000),
  customer_name  text check (customer_name is null or char_length(customer_name) <= 60),
  author_user_id uuid,
  event_type     text,
  created_at     timestamptz not null default now(),
  deleted_at     timestamptz,
  deleted_by     uuid,
  unique (order_id, number),
  -- The customer only writes plain messages, always with a name.
  check (author <> 'customer' or (kind = 'message' and customer_name is not null and author_user_id is null)),
  check (kind <> 'internal_note' or author = 'team')
);
create index order_messages_order_idx on public.order_messages (order_id, number);
create index order_messages_recent_idx on public.order_messages (order_id, created_at) where author = 'customer';

-- What each side has seen, one row per side: the base of "seen" and of the unread counter.
create table public.order_message_reads (
  order_id         uuid not null references public.orders (id) on delete cascade,
  side             text not null check (side in ('customer', 'team')),
  last_read_number int not null default 0,
  updated_at       timestamptz not null default now(),
  primary key (order_id, side)
);

-- Helpers ---------------------------------------------------------------------

-- The order behind a tracking link, or null when the code is unknown, revoked or expired (same
-- rules as the page: a finished or cancelled order is reachable for 30 more days).
create function public.order_portal_open(p_token text) returns public.orders
language plpgsql stable security definer set search_path = public as $$
declare
  l public.order_portal_links;
  o public.orders;
begin
  select * into l from public.order_portal_links where token = p_token;
  if not found or l.status <> 'active' or (l.expires_at is not null and l.expires_at <= now()) then
    return null;
  end if;
  select * into o from public.orders where id = l.order_id;
  if not found
     or (o.status = 'completed' and o.completed_at is not null
         and o.completed_at + interval '30 days' <= now())
     or (o.status = 'cancelled' and o.cancelled_at is not null
         and o.cancelled_at + interval '30 days' <= now()) then
    return null;
  end if;
  return o;
end $$;

-- Next number of the conversation of an order (atomic: concurrent messages never share one).
create function public.chat_next_number(p_order uuid) returns int
language plpgsql security definer set search_path = public as $$
declare
  n int;
begin
  insert into public.order_chat_settings (order_id, last_number) values (p_order, 1)
  on conflict (order_id) do update set last_number = public.order_chat_settings.last_number + 1
  returning last_number into n;
  return n;
end $$;

-- Why the customer cannot write right now: null when they can.
create function public.chat_closed_reason(o public.orders, s public.order_chat_settings) returns text
language sql stable as $$
  select case
    when o.status = 'cancelled' then 'cancelled'
    when o.status = 'completed' and o.completed_at is not null
         and o.completed_at + interval '30 days' <= now() then 'ended'
    when s.closed_at is not null then 'closed'
    when s.blocked then 'blocked'
    else null end
$$;

-- System lines -------------------------------------------------------------------

-- Milestones of the order enter the conversation as events.
create function public.order_chat_events() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  text_for text;
begin
  text_for := case
    when new.action = 'received' then 'Recebimento confirmado.'
    when new.to_status is not distinct from new.from_status then null
    when new.to_status = 'confirmed' then 'Pedido confirmado.'
    when new.to_status = 'ready' then 'Seu pedido está pronto.'
    when new.to_status = 'delivering' then 'Seu pedido saiu para entrega.'
    when new.to_status = 'completed' then 'Pedido entregue. Obrigada por levar um pedaço de memória com você.'
    when new.to_status = 'cancelled' then 'Este pedido foi cancelado.'
    else null end;
  if text_for is null then
    return new;
  end if;

  insert into public.order_messages (order_id, number, author, kind, body, event_type)
  values (new.order_id, public.chat_next_number(new.order_id), 'system', 'event', text_for,
          coalesce(new.to_status, new.action));
  return new;
end $$;

create trigger order_chat_events_trg
  after insert on public.order_status_log
  for each row execute function public.order_chat_events();

-- Public functions (the tracking page) -----------------------------------------

-- Messages of the conversation, never the internal notes or the deleted ones. With `p_after` only
-- the newer ones come; with `p_before` the older page; otherwise the latest `p_limit`.
create function public.chat_customer_list(
  p_token text, p_after int default 0, p_before int default null, p_limit int default 30
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
  s public.order_chat_settings;
  first_name text;
  lim int := least(greatest(coalesce(p_limit, 30), 1), 100);
  rows jsonb;
  team_read int;
begin
  o := public.order_portal_open(p_token);
  if o.id is null then
    return jsonb_build_object('state', 'unavailable');
  end if;

  -- The house greets first: one system message, created when the conversation is opened.
  perform 1 from public.orders where id = o.id for update;
  if not exists (select 1 from public.order_messages where order_id = o.id and kind = 'message') then
    select split_part(btrim(c.name), ' ', 1) into first_name
      from public.customers c where c.id = o.customer_id;
    insert into public.order_messages (order_id, number, author, kind, body)
    values (o.id, public.chat_next_number(o.id), 'system', 'message',
            case when coalesce(first_name, '') = '' then 'Oi! ' else 'Oi, ' || first_name || '! ' end
            || 'Aqui você acompanha o seu pedido e fala com a gente.');
  end if;

  select * into s from public.order_chat_settings where order_id = o.id;

  if coalesce(p_after, 0) > 0 then
    select coalesce(jsonb_agg(m.j order by m.number), '[]'::jsonb) into rows
      from (select number,
                   jsonb_build_object('number', number, 'author', author, 'kind', kind, 'body', body,
                                      'name', case when author = 'customer' then customer_name end,
                                      'at', created_at) as j
              from public.order_messages
             where order_id = o.id and kind <> 'internal_note' and deleted_at is null
               and number > p_after
             order by number limit 200) m;
  else
    select coalesce(jsonb_agg(m.j order by m.number), '[]'::jsonb) into rows
      from (select number,
                   jsonb_build_object('number', number, 'author', author, 'kind', kind, 'body', body,
                                      'name', case when author = 'customer' then customer_name end,
                                      'at', created_at) as j
              from public.order_messages
             where order_id = o.id and kind <> 'internal_note' and deleted_at is null
               and (p_before is null or number < p_before)
             order by number desc limit lim) m;
  end if;

  select last_read_number into team_read
    from public.order_message_reads where order_id = o.id and side = 'team';

  return jsonb_build_object(
    'state', 'ok',
    'messages', rows,
    'closedReason', public.chat_closed_reason(o, s),
    'teamRead', coalesce(team_read, 0),
    'lastNumber', s.last_number
  );
end $$;

create function public.chat_customer_send(p_token text, p_name text, p_body text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
  s public.order_chat_settings;
  clean_body text := btrim(replace(coalesce(p_body, ''), chr(0), ''));
  clean_name text := left(btrim(replace(coalesce(p_name, ''), chr(0), '')), 60);
  m public.order_messages;
  team_read int;
  reason text;
begin
  o := public.order_portal_open(p_token);
  if o.id is null then
    return jsonb_build_object('state', 'unavailable');
  end if;
  perform 1 from public.orders where id = o.id for update;

  insert into public.order_chat_settings (order_id) values (o.id) on conflict do nothing;
  select * into s from public.order_chat_settings where order_id = o.id;

  reason := public.chat_closed_reason(o, s);
  if reason = 'blocked' then
    return jsonb_build_object('state', 'blocked');
  elsif reason is not null then
    return jsonb_build_object('state', 'closed');
  end if;

  if clean_name = '' then
    return jsonb_build_object('state', 'name_required');
  end if;
  if clean_body = '' or char_length(clean_body) > 2000 then
    return jsonb_build_object('state', 'invalid');
  end if;

  if (select count(*) from public.order_messages
       where order_id = o.id and author = 'customer' and created_at > now() - interval '1 hour') >= 20
     or (select count(*) from public.order_messages
          where order_id = o.id and author = 'customer' and created_at > now() - interval '1 day') >= 200 then
    return jsonb_build_object('state', 'rate_limited');
  end if;
  -- Before the team has answered once, a few messages are enough: it stops spam while nobody looks.
  if not exists (select 1 from public.order_messages where order_id = o.id and author = 'team')
     and (select count(*) from public.order_messages where order_id = o.id and author = 'customer') >= 5 then
    return jsonb_build_object('state', 'wait_reply');
  end if;

  insert into public.order_messages (order_id, number, author, kind, body, customer_name)
  values (o.id, public.chat_next_number(o.id), 'customer', 'message', clean_body, clean_name)
  returning * into m;
  update public.order_chat_settings set customer_name = clean_name where order_id = o.id;

  -- The customer has seen everything up to their own message.
  insert into public.order_message_reads (order_id, side, last_read_number)
  values (o.id, 'customer', m.number)
  on conflict (order_id, side) do update
    set last_read_number = greatest(public.order_message_reads.last_read_number, m.number),
        updated_at = now();

  if not s.muted then
    select coalesce(last_read_number, 0) into team_read
      from public.order_message_reads where order_id = o.id and side = 'team';
    -- One notification per conversation while the team has not read it: the key moves with the
    -- last number the team read.
    perform public.notify_users(
      'order.customer_message',
      'Mensagem de ' || clean_name,
      'Encomenda ' || o.number || ': ' || left(clean_body, 120),
      '/admin/orders/' || o.id,
      'order', o.id,
      'order.customer_message:' || o.id || ':' || coalesce(team_read, 0));
  end if;

  return jsonb_build_object('state', 'ok', 'message', jsonb_build_object(
    'number', m.number, 'author', m.author, 'kind', m.kind, 'body', m.body,
    'name', m.customer_name, 'at', m.created_at));
end $$;

create function public.chat_customer_mark_read(p_token text, p_number int) returns void
language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
begin
  o := public.order_portal_open(p_token);
  if o.id is null or p_number is null then
    return;
  end if;
  insert into public.order_message_reads (order_id, side, last_read_number)
  values (o.id, 'customer', greatest(p_number, 0))
  on conflict (order_id, side) do update
    set last_read_number = greatest(public.order_message_reads.last_read_number, excluded.last_read_number),
        updated_at = now();
end $$;

-- Staff functions ---------------------------------------------------------------

create function public.chat_team_send(p_order uuid, p_kind text, p_body text) returns int
language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
  clean_body text := btrim(replace(coalesce(p_body, ''), chr(0), ''));
  n int;
begin
  if not (public.has_action('orders.chat') and public.has_action('orders.view')) then
    raise exception 'forbidden';
  end if;
  if p_kind not in ('message', 'internal_note') or clean_body = '' or char_length(clean_body) > 2000 then
    raise exception 'message_invalid';
  end if;
  select * into o from public.orders where id = p_order for update;
  if not found then
    raise exception 'order_not_found';
  end if;
  if o.status = 'cancelled' then
    raise exception 'order_cancelled';
  end if;

  n := public.chat_next_number(p_order);
  insert into public.order_messages (order_id, number, author, kind, body, author_user_id)
  values (p_order, n, 'team', p_kind, clean_body, auth.uid());

  -- Answering means having read everything so far.
  insert into public.order_message_reads (order_id, side, last_read_number)
  values (p_order, 'team', n)
  on conflict (order_id, side) do update
    set last_read_number = greatest(public.order_message_reads.last_read_number, n), updated_at = now();
  perform public.resolve_notifications('order', p_order, 'order.customer_message');
  return n;
end $$;

-- The author can delete their own message for 5 minutes; it stays for the team, marked as deleted.
create function public.chat_team_delete(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  m public.order_messages;
begin
  if not public.has_action('orders.chat') then
    raise exception 'forbidden';
  end if;
  select * into m from public.order_messages where id = p_id and deleted_at is null for update;
  if not found then
    raise exception 'message_not_found';
  end if;
  if m.author <> 'team' or m.author_user_id is distinct from auth.uid() then
    raise exception 'forbidden';
  end if;
  if m.created_at < now() - interval '5 minutes' then
    raise exception 'message_too_old_to_delete';
  end if;
  update public.order_messages set deleted_at = now(), deleted_by = auth.uid() where id = p_id;
end $$;

create function public.chat_team_mark_read(p_order uuid, p_number int default null) returns void
language plpgsql security definer set search_path = public as $$
declare
  upto int;
begin
  if not public.has_action('orders.chat') then
    raise exception 'forbidden';
  end if;
  select coalesce(p_number, (select max(number) from public.order_messages where order_id = p_order), 0)
    into upto;
  insert into public.order_message_reads (order_id, side, last_read_number)
  values (p_order, 'team', upto)
  on conflict (order_id, side) do update
    set last_read_number = greatest(public.order_message_reads.last_read_number, upto), updated_at = now();
  perform public.resolve_notifications('order', p_order, 'order.customer_message');
end $$;

-- Mute (no notifications), block (the customer cannot write) or close the conversation.
create function public.chat_set_state(p_order uuid, p_muted boolean, p_blocked boolean, p_closed boolean)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.has_action('orders.chat') then
    raise exception 'forbidden';
  end if;
  if not exists (select 1 from public.orders where id = p_order) then
    raise exception 'order_not_found';
  end if;
  insert into public.order_chat_settings (order_id, muted, blocked, closed_at)
  values (p_order, coalesce(p_muted, false), coalesce(p_blocked, false),
          case when p_closed then now() else null end)
  on conflict (order_id) do update
    set muted = coalesce(p_muted, public.order_chat_settings.muted),
        blocked = coalesce(p_blocked, public.order_chat_settings.blocked),
        closed_at = case when p_closed is null then public.order_chat_settings.closed_at
                         when p_closed then coalesce(public.order_chat_settings.closed_at, now())
                         else null end;
end $$;

-- Customer messages the team has not read yet, per order.
create function public.chat_unread_counts() returns table (order_id uuid, unread int)
language sql stable security definer set search_path = public as $$
  select m.order_id, count(*)::int
    from public.order_messages m
    left join public.order_message_reads r on r.order_id = m.order_id and r.side = 'team'
   where public.has_action('orders.chat') and public.has_action('orders.view')
     and m.author = 'customer' and m.deleted_at is null
     and m.number > coalesce(r.last_read_number, 0)
   group by m.order_id
$$;

-- RLS and privileges ---------------------------------------------------------------

alter table public.order_messages enable row level security;
create policy "read order messages" on public.order_messages for select
  using (public.has_action('orders.chat') and public.has_action('orders.view'));
revoke all on public.order_messages from anon, authenticated;
grant select on public.order_messages to authenticated;

alter table public.order_chat_settings enable row level security;
create policy "read order chat settings" on public.order_chat_settings for select
  using (public.has_action('orders.chat') and public.has_action('orders.view'));
revoke all on public.order_chat_settings from anon, authenticated;
grant select on public.order_chat_settings to authenticated;

alter table public.order_message_reads enable row level security;
create policy "read order message reads" on public.order_message_reads for select
  using (public.has_action('orders.chat') and public.has_action('orders.view'));
revoke all on public.order_message_reads from anon, authenticated;
grant select on public.order_message_reads to authenticated;

-- Internal helpers: only other functions call them.
revoke all on function public.order_portal_open(text) from public, anon, authenticated;
revoke all on function public.chat_next_number(uuid) from public, anon, authenticated;
revoke all on function public.chat_closed_reason(public.orders, public.order_chat_settings)
  from public, anon, authenticated;
revoke all on function public.order_chat_events() from public, anon, authenticated;

-- Staff functions: signed-in only.
revoke all on function public.chat_team_send(uuid, text, text) from public, anon;
revoke all on function public.chat_team_delete(uuid) from public, anon;
revoke all on function public.chat_team_mark_read(uuid, int) from public, anon;
revoke all on function public.chat_set_state(uuid, boolean, boolean, boolean) from public, anon;
revoke all on function public.chat_unread_counts() from public, anon;

-- The public entry points.
revoke all on function public.chat_customer_list(text, int, int, int) from public;
revoke all on function public.chat_customer_send(text, text, text) from public;
revoke all on function public.chat_customer_mark_read(text, int) from public;
grant execute on function public.chat_customer_list(text, int, int, int) to anon, authenticated;
grant execute on function public.chat_customer_send(text, text, text) to anon, authenticated;
grant execute on function public.chat_customer_mark_read(text, int) to anon, authenticated;
