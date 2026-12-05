-- Quote of an order (docs/modulos/encomendas-acompanhamento-cliente.md, stage 4): the draft, sent to the
-- customer, who accepts it or asks for changes from the tracking page. There is no new business
-- entity: a quote is a frozen copy (version) of the draft.
--
-- Error codes raised by the staff function (mapped to Portuguese in the app):
--   forbidden, order_not_found, order_not_draft, order_empty, order_price_required,
--   customer_required, quote_invalid.
-- The public function never raises: it answers with a `state` (ok, unavailable, quote_expired,
-- superseded, already_answered, invalid, name_required).
--
-- Rules kept by the database:
--   * Sending freezes the draft as version N and replaces the previous one: the customer only sees
--     the current version; the older ones stay for the team.
--   * Accepting records the exact version, the name typed and the time. It does not confirm the
--     order, reserve stock or register money: those stay with the team.
--   * Asking for changes keeps the draft; the text enters the conversation as a customer message.
--   * A quote past its validity cannot be accepted.

-- Notifications ---------------------------------------------------------------

insert into public.notification_kinds
  (kind, title, required_action, severity, default_lead_days, schedulable, available)
values
  ('order.customer_response', 'Resposta do cliente ao orçamento', 'orders.view', 'info', null, false, true)
on conflict (kind) do nothing;

-- Tables ----------------------------------------------------------------------

create table public.order_quotes (
  id            uuid primary key default gen_random_uuid(),
  order_id      uuid not null references public.orders (id) on delete cascade,
  version       int not null,
  -- Lines, values, deposit, due date and conditions as they were when it was sent.
  snapshot      jsonb not null,
  valid_until   timestamptz not null,
  -- "How to pay": the instructions the team wrote (Pix, transfer, ...).
  payment_notes text check (payment_notes is null or char_length(payment_notes) <= 500),
  status        text not null default 'sent'
                  check (status in ('sent', 'accepted', 'adjustments_requested', 'superseded', 'expired')),
  sent_by       uuid default auth.uid(),
  sent_at       timestamptz not null default now(),
  unique (order_id, version)
);
create index order_quotes_order_idx on public.order_quotes (order_id, version);

create table public.order_quote_responses (
  id            uuid primary key default gen_random_uuid(),
  quote_id      uuid not null references public.order_quotes (id) on delete cascade,
  kind          text not null check (kind in ('accepted', 'adjustments')),
  customer_name text not null check (btrim(customer_name) <> '' and char_length(customer_name) <= 60),
  message       text check (message is null or char_length(message) <= 2000),
  source        text not null default 'portal' check (source in ('portal', 'team')),
  created_at    timestamptz not null default now()
);
create index order_quote_responses_quote_idx on public.order_quote_responses (quote_id, created_at);

-- Staff function --------------------------------------------------------------

-- Freezes the draft as the next version and makes it the one the customer sees. Creates the
-- tracking link when the order has none. Returns the version.
create function public.send_order_quote(p_order uuid, p_valid_days int, p_payment_notes text)
returns int
language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
  v int;
  days int := coalesce(p_valid_days, 7);
  snap jsonb;
  total bigint;
  notes text := nullif(left(btrim(coalesce(p_payment_notes, '')), 500), '');
begin
  if not (public.has_action('orders.share') and public.has_action('orders.view')
          and public.has_action('orders.update')) then
    raise exception 'forbidden';
  end if;
  if days < 1 or days > 60 then
    raise exception 'quote_invalid';
  end if;

  select * into o from public.orders where id = p_order for update;
  if not found then
    raise exception 'order_not_found';
  end if;
  if o.status <> 'draft' then
    raise exception 'order_not_draft';
  end if;
  if o.customer_id is null then
    raise exception 'customer_required';
  end if;
  if not exists (select 1 from public.order_items where order_id = p_order) then
    raise exception 'order_empty';
  end if;
  if exists (select 1 from public.order_items where order_id = p_order
              and quantity * unit_price_cents - discount_cents <= 0) then
    raise exception 'order_price_required';
  end if;

  select coalesce(sum(quantity * unit_price_cents - discount_cents), 0) into total
    from public.order_items where order_id = p_order;

  select jsonb_build_object(
           'lines', (select coalesce(jsonb_agg(jsonb_build_object(
                       'lineNo', i.line_no, 'name', i.product_name, 'description', i.description,
                       'quantity', i.quantity, 'unitPriceCents', i.unit_price_cents,
                       'discountCents', i.discount_cents,
                       'totalCents', i.quantity * i.unit_price_cents - i.discount_cents
                     ) order by i.line_no), '[]'::jsonb)
                     from public.order_items i where i.order_id = p_order),
           'totalCents', total,
           'depositCents', o.deposit_cents,
           'dueDate', o.due_date,
           'paymentTerms', o.payment_terms,
           'deliveryMethod', o.delivery_method)
    into snap;

  update public.order_quotes
     set status = 'superseded'
   where order_id = p_order and status in ('sent', 'adjustments_requested', 'accepted', 'expired');

  select coalesce(max(version), 0) + 1 into v from public.order_quotes where order_id = p_order;
  insert into public.order_quotes (order_id, version, snapshot, valid_until, payment_notes)
  values (p_order, v, snap, now() + make_interval(days => days), notes);

  if not exists (select 1 from public.order_portal_links where order_id = p_order and status = 'active') then
    insert into public.order_portal_links (order_id) values (p_order);
  end if;

  insert into public.order_messages (order_id, number, author, kind, body, event_type)
  values (p_order, public.chat_next_number(p_order), 'system', 'event',
          'Orçamento enviado (versão ' || v || ').', 'quote_sent');
  perform public.order_log(p_order, 'quote_sent', o.status, o.status, 'Versão ' || v);
  return v;
end $$;

-- Public functions (the tracking page) -----------------------------------------

-- The quote the customer sees: the current version, never an older one. `expired` is computed: a
-- quote not answered by its validity date stops accepting an answer.
create function public.resolve_order_quote(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
  q public.order_quotes;
  r public.order_quote_responses;
begin
  o := public.order_portal_open(p_token);
  if o.id is null then
    return jsonb_build_object('state', 'unavailable');
  end if;

  select * into q from public.order_quotes
   where order_id = o.id and status <> 'superseded'
   order by version desc limit 1;
  if not found then
    return jsonb_build_object('state', 'ok', 'quote', null);
  end if;

  select * into r from public.order_quote_responses where quote_id = q.id order by created_at desc limit 1;

  return jsonb_build_object(
    'state', 'ok',
    'quote', jsonb_build_object(
      'id', q.id,
      'version', q.version,
      'status', case when q.status = 'sent' and q.valid_until <= now() then 'expired' else q.status end,
      'validUntil', q.valid_until,
      'paymentNotes', q.payment_notes,
      'sentAt', q.sent_at,
      'snapshot', q.snapshot,
      -- Whether the order can still take a decision (the team may have confirmed it meanwhile).
      'open', o.status = 'draft',
      'response', case when r.id is null then null else jsonb_build_object(
        'kind', r.kind, 'name', r.customer_name, 'message', r.message, 'at', r.created_at) end
    )
  );
end $$;

-- The customer accepts the current version or asks for changes (the text goes to the conversation).
create function public.respond_order_quote(
  p_token text, p_quote uuid, p_kind text, p_name text, p_message text
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
  q public.order_quotes;
  clean_name text := left(btrim(replace(coalesce(p_name, ''), chr(0), '')), 60);
  clean_message text := btrim(replace(coalesce(p_message, ''), chr(0), ''));
begin
  o := public.order_portal_open(p_token);
  if o.id is null then
    return jsonb_build_object('state', 'unavailable');
  end if;
  if p_kind not in ('accepted', 'adjustments') then
    return jsonb_build_object('state', 'invalid');
  end if;

  perform 1 from public.orders where id = o.id for update;
  select * into q from public.order_quotes where id = p_quote and order_id = o.id for update;
  if not found then
    return jsonb_build_object('state', 'unavailable');
  end if;
  if q.status = 'superseded' then
    return jsonb_build_object('state', 'superseded');
  end if;
  if q.status <> 'sent' then
    return jsonb_build_object('state', 'already_answered');
  end if;
  if o.status <> 'draft' then
    return jsonb_build_object('state', 'unavailable');
  end if;
  if q.valid_until <= now() then
    update public.order_quotes set status = 'expired' where id = q.id;
    return jsonb_build_object('state', 'quote_expired');
  end if;
  if clean_name = '' then
    return jsonb_build_object('state', 'name_required');
  end if;
  if p_kind = 'adjustments' and (clean_message = '' or char_length(clean_message) > 2000) then
    return jsonb_build_object('state', 'invalid');
  end if;

  if p_kind = 'accepted' then
    update public.order_quotes set status = 'accepted' where id = q.id;
    insert into public.order_quote_responses (quote_id, kind, customer_name)
    values (q.id, 'accepted', clean_name);
    insert into public.order_messages (order_id, number, author, kind, body, event_type)
    values (o.id, public.chat_next_number(o.id), 'system', 'event',
            'Orçamento aceito por ' || clean_name || ' (versão ' || q.version || ').', 'quote_accepted');
  else
    update public.order_quotes set status = 'adjustments_requested' where id = q.id;
    insert into public.order_quote_responses (quote_id, kind, customer_name, message)
    values (q.id, 'adjustments', clean_name, clean_message);
    -- The request is a message of the customer, so the team answers in the same place.
    insert into public.order_messages (order_id, number, author, kind, body, customer_name)
    values (o.id, public.chat_next_number(o.id), 'customer', 'message', clean_message, clean_name);
    insert into public.order_messages (order_id, number, author, kind, body, event_type)
    values (o.id, public.chat_next_number(o.id), 'system', 'event',
            'Pedido de ajustes no orçamento (versão ' || q.version || ').', 'quote_adjustments');
  end if;

  perform public.notify_users(
    'order.customer_response',
    case when p_kind = 'accepted' then 'Orçamento aceito' else 'Cliente pediu ajustes' end,
    'Encomenda ' || o.number || ': ' || clean_name
      || case when p_kind = 'accepted' then ' aceitou a versão ' else ' pediu ajustes na versão ' end
      || q.version || '.',
    '/admin/orders/' || o.id,
    'order', o.id,
    'order.customer_response:' || q.id || ':' || p_kind);

  return jsonb_build_object('state', 'ok');
end $$;

-- RLS and privileges ---------------------------------------------------------------

alter table public.order_quotes enable row level security;
create policy "read order quotes" on public.order_quotes for select
  using (public.has_action('orders.share') and public.has_action('orders.view'));
revoke all on public.order_quotes from anon, authenticated;
grant select on public.order_quotes to authenticated;

alter table public.order_quote_responses enable row level security;
create policy "read order quote responses" on public.order_quote_responses for select
  using (public.has_action('orders.share') and public.has_action('orders.view'));
revoke all on public.order_quote_responses from anon, authenticated;
grant select on public.order_quote_responses to authenticated;

revoke all on function public.send_order_quote(uuid, int, text) from public, anon;

-- The public entry points.
revoke all on function public.resolve_order_quote(text) from public;
revoke all on function public.respond_order_quote(text, uuid, text, text, text) from public;
grant execute on function public.resolve_order_quote(text) to anon, authenticated;
grant execute on function public.respond_order_quote(text, uuid, text, text, text) to anon, authenticated;
