-- The customer no longer types a name to write in the conversation: the link is private and the order
-- already knows who the customer is. A message takes the name sent with it, if any, and otherwise the
-- first name of the customer of the order ("Cliente" when there is none).
--
-- Same function as before (20261012000500_order_chat.sql); the only change is that a missing name no
-- longer answers 'name_required'.

create or replace function public.chat_customer_send(p_token text, p_name text, p_body text) returns jsonb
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
    select split_part(btrim(c.name), ' ', 1) into clean_name
      from public.customers c where c.id = o.customer_id;
    clean_name := coalesce(nullif(clean_name, ''), 'Cliente');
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
