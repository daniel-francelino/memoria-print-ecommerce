-- Order tracking page for the customer, phase 2: a private link per order, read-only.
-- See docs/modulos/encomendas-acompanhamento-cliente.md.
--
-- Error codes raised by the functions (mapped to Portuguese in the app):
--   forbidden, order_not_found, portal_link_not_found.
--
-- Rules kept by the database:
--   * The link is reached with a secret code, never listed to the public. The public function
--     validates the code, the status and the expiry itself and returns only what the customer may
--     see: first name, steps, items, values (if the link shows prices) and deliveries. Never costs,
--     internal notes, tasks, assignee, contacts or the address.
--   * One active link per order: creating a new one revokes the previous code.
--   * An unknown code, a revoked link and an expired one answer the same ('unavailable'), so the
--     page never confirms that a code exists.
--   * Nothing here stores IPs or device data: only the type and date of each visit.

-- Actions ---------------------------------------------------------------------

insert into public.actions (key, module, description, admin_only, requires) values
  ('orders.share', 'orders', 'Compartilhar a encomenda com o cliente por link', false, '{orders.view,orders.update}')
on conflict (key) do nothing;

-- Links -----------------------------------------------------------------------

create table public.order_portal_links (
  id               uuid primary key default gen_random_uuid(),
  order_id         uuid not null references public.orders (id) on delete cascade,
  -- 244 random bits: impossible to guess. Readable only by people with orders.share.
  token            text not null unique
                     default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  status           text not null default 'active' check (status in ('active', 'revoked')),
  -- Null = until the order ends, plus 30 days for the customer to look again.
  expires_at       timestamptz,
  show_prices      boolean not null default true,
  created_by       uuid default auth.uid(),
  created_at       timestamptz not null default now(),
  revoked_at       timestamptz,
  last_accessed_at timestamptz
);
create unique index order_portal_links_active_uniq on public.order_portal_links (order_id)
  where status = 'active';

create table public.order_portal_events (
  id         bigint generated always as identity primary key,
  link_id    uuid not null references public.order_portal_links (id) on delete cascade,
  type       text not null check (type in ('viewed')),
  created_at timestamptz not null default now()
);
create index order_portal_events_link_idx on public.order_portal_events (link_id, created_at);

-- Staff functions -------------------------------------------------------------

-- Creates the link of an order, replacing the active one (its code stops working).
create function public.create_order_portal_link(p_order uuid, p_show_prices boolean)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  lid uuid;
begin
  if not (public.has_action('orders.share') and public.has_action('orders.view')
          and public.has_action('orders.update')) then
    raise exception 'forbidden';
  end if;
  if not exists (select 1 from public.orders where id = p_order) then
    raise exception 'order_not_found';
  end if;

  update public.order_portal_links set status = 'revoked', revoked_at = now()
   where order_id = p_order and status = 'active';

  insert into public.order_portal_links (order_id, show_prices)
  values (p_order, coalesce(p_show_prices, true))
  returning id into lid;
  return lid;
end $$;

create function public.revoke_order_portal_link(p_order uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.has_action('orders.share') then
    raise exception 'forbidden';
  end if;
  update public.order_portal_links set status = 'revoked', revoked_at = now()
   where order_id = p_order and status = 'active';
  if not found then
    raise exception 'portal_link_not_found';
  end if;
end $$;

-- Whether prices are shown can change without a new code.
create function public.set_order_portal_prices(p_order uuid, p_show_prices boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.has_action('orders.share') then
    raise exception 'forbidden';
  end if;
  update public.order_portal_links set show_prices = coalesce(p_show_prices, true)
   where order_id = p_order and status = 'active';
  if not found then
    raise exception 'portal_link_not_found';
  end if;
end $$;

-- Public function -------------------------------------------------------------

-- What the customer sees. `state` is 'ok' or 'unavailable'; with 'ok' the order comes along.
-- Items carry their step as the customer reads it: received, briefing, creation, approval,
-- production, preparation, delivering, delivered.
create function public.resolve_order_portal(p_token text, p_record boolean default false)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  l public.order_portal_links;
  o public.orders;
  first_name text;
  lines jsonb;
  fulfil jsonb;
  money jsonb := null;
  agreed bigint;
  received bigint;
begin
  select * into l from public.order_portal_links where token = p_token;
  if not found or l.status <> 'active' or (l.expires_at is not null and l.expires_at <= now()) then
    return jsonb_build_object('state', 'unavailable');
  end if;

  select * into o from public.orders where id = l.order_id;
  if not found
     or (o.status = 'completed' and o.completed_at is not null
         and o.completed_at + interval '30 days' <= now())
     or (o.status = 'cancelled' and o.cancelled_at is not null
         and o.cancelled_at + interval '30 days' <= now()) then
    return jsonb_build_object('state', 'unavailable');
  end if;

  if p_record then
    update public.order_portal_links set last_accessed_at = now() where id = l.id;
    insert into public.order_portal_events (link_id, type) values (l.id, 'viewed');
  end if;

  select split_part(btrim(c.name), ' ', 1) into first_name
    from public.customers c where c.id = o.customer_id;

  select coalesce(jsonb_agg(jsonb_build_object(
           'lineNo', i.line_no,
           'name', i.product_name,
           'description', i.description,
           'quantity', i.quantity - i.quantity_cancelled,
           'step', case
             when i.quantity_delivered > 0 and i.quantity_delivered >= i.quantity - i.quantity_cancelled
               then 'delivered'
             when i.quantity_shipped > 0 then 'delivering'
             when i.stage = 'pending' then 'received'
             else i.stage end,
           'totalCents', case when l.show_prices then
             round((i.quantity - i.quantity_cancelled)::numeric
                   * (i.quantity * i.unit_price_cents - i.discount_cents) / i.quantity)::bigint
             else null end
         ) order by i.line_no), '[]'::jsonb)
    into lines
    from public.order_items i
   where i.order_id = o.id and i.quantity > i.quantity_cancelled;

  select coalesce(jsonb_agg(jsonb_build_object(
           'method', f.method, 'shippedAt', f.shipped_at, 'tracking', f.tracking,
           'receivedAt', f.received_at) order by f.shipped_at desc), '[]'::jsonb)
    into fulfil
    from public.order_fulfillments f where f.order_id = o.id;

  if l.show_prices then
    select t.current_cents into agreed from public.order_totals t where t.order_id = o.id;
    select coalesce(b.received_cents, 0) into received
      from public.receivable_balances b where b.order_id = o.id;
    money := jsonb_build_object(
      'totalCents', coalesce(agreed, 0),
      'depositCents', o.deposit_cents,
      'receivedCents', coalesce(received, 0),
      'toCollectCents', greatest(coalesce(agreed, 0) - coalesce(received, 0), 0)
    );
  end if;

  return jsonb_build_object(
    'state', 'ok',
    'order', jsonb_build_object(
      'number', o.number,
      'status', o.status,
      'firstName', nullif(first_name, ''),
      'createdAt', o.created_at,
      'dueDate', o.due_date,
      'deliveryMethod', o.delivery_method,
      'lines', lines,
      'fulfillments', fulfil,
      'money', money
    )
  );
end $$;

-- RLS and privileges -----------------------------------------------------------

alter table public.order_portal_links enable row level security;
create policy "read order portal links" on public.order_portal_links for select
  using (public.has_action('orders.share'));
revoke all on public.order_portal_links from anon, authenticated;
grant select (id, order_id, token, status, expires_at, show_prices, created_by, created_at,
              revoked_at, last_accessed_at)
  on public.order_portal_links to authenticated;

alter table public.order_portal_events enable row level security;
create policy "read order portal events" on public.order_portal_events for select
  using (public.has_action('orders.share'));
revoke all on public.order_portal_events from anon, authenticated;
grant select on public.order_portal_events to authenticated;

revoke all on function public.create_order_portal_link(uuid, boolean) from public, anon;
revoke all on function public.revoke_order_portal_link(uuid) from public, anon;
revoke all on function public.set_order_portal_prices(uuid, boolean) from public, anon;

-- The only public entry point.
revoke all on function public.resolve_order_portal(text, boolean) from public;
grant execute on function public.resolve_order_portal(text, boolean) to anon, authenticated;
