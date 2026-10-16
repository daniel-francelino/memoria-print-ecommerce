-- Sales: direct sales (counter / fair) and the sale generated when an order is closed, with
-- returns and voiding. See docs/modulos/vendas.md.
--
-- Error codes raised by the functions (mapped to Portuguese in the app):
--   forbidden, channel_invalid, fair_required, items_required, variant_unavailable, variant_made_to_order,
--   stock_item_missing, quantity_invalid, price_requires_permission, discount_requires_permission,
--   discount_invalid, discount_exceeds, zero_reason_required, customer_required, due_required, reason_required,
--   sale_not_found, sale_not_active, return_invalid, return_exceeds, plus the stock and payment codes
--   (insufficient_stock, payment_exceeds_balance, ...).
--
-- Rules kept by the database:
--   * A sale is created in one transaction: lines, stock exit, receivable and payments. A failure
--     (for example the last unit already taken) leaves nothing behind.
--   * One sale per order (unique order_id); the sale reuses the order's receivable: no new debt,
--     payment or stock exit.
--   * Prices and discounts are never trusted from the client: another price needs prices.update,
--     discounts need sales.apply_discount.
--   * Lines keep what was sold (sku, description, category, collection, offer); costs live apart
--     (sale_item_costs) and are only readable with costs.view.

-- Channels ---------------------------------------------------------------------------------------------

create table public.sales_channels (
  key        text primary key check (key ~ '^[a-z][a-z0-9_]{1,30}$'),
  name       text not null check (char_length(name) between 2 and 60),
  sort_order int not null default 0,
  active     boolean not null default true
);

insert into public.sales_channels (key, name, sort_order) values
  ('direct', 'Direto', 1), ('fair', 'Feira', 2), ('site', 'Site', 3), ('social', 'Redes sociais', 4), ('other', 'Outro', 5);

-- Sales -------------------------------------------------------------------------------------------------

create sequence public.sale_number_seq;

create table public.sales (
  id              uuid primary key default gen_random_uuid(),
  number          text not null unique
                    default ('VD-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.sale_number_seq')::text, 4, '0')),
  order_id        uuid unique references public.orders (id) on delete restrict,
  customer_id     uuid references public.customers (id) on delete restrict,
  channel         text not null references public.sales_channels (key),
  channel_ref     text check (channel_ref is null or char_length(channel_ref) <= 120),
  sale_date       date not null default current_date,
  status          text not null default 'confirmed' check (status in ('confirmed', 'voided')),
  subtotal_cents  bigint not null default 0 check (subtotal_cents >= 0),
  discount_cents  bigint not null default 0 check (discount_cents >= 0),
  shipping_cents  bigint not null default 0 check (shipping_cents >= 0),
  total_cents     bigint not null default 0 check (total_cents >= 0),
  zero_reason     text check (zero_reason is null or char_length(zero_reason) <= 300),
  void_reason     text check (void_reason is null or char_length(void_reason) <= 300),
  voided_at       timestamptz,
  voided_by       uuid,
  receivable_id   uuid references public.receivables (id) on delete restrict,
  idempotency_key text unique,
  created_at      timestamptz not null default now(),
  created_by      uuid
);
create index sales_customer_idx on public.sales (customer_id);
create index sales_date_idx on public.sales (sale_date desc);

alter table public.receivables
  add constraint receivables_sale_fk foreign key (sale_id) references public.sales (id) on delete restrict;

create table public.sale_items (
  id               uuid primary key default gen_random_uuid(),
  sale_id          uuid not null references public.sales (id) on delete cascade,
  line_no          int not null,
  variant_id       uuid references public.product_variants (id) on delete restrict,
  order_item_id    uuid references public.order_items (id) on delete restrict,
  stock_item_id    uuid references public.stock_items (id) on delete restrict,
  -- Copies: later catalog changes never touch a sale.
  sku              text not null,
  description      text not null,
  offer            text not null check (offer in ('authorial', 'custom')),
  category_id      uuid references public.product_categories (id) on delete set null,
  collection_id    uuid references public.collections (id) on delete set null,
  quantity         int not null check (quantity > 0),
  unit_price_cents int not null check (unit_price_cents >= 0),
  -- Discount attributed to this line (so a return can credit exactly).
  discount_cents   int not null default 0 check (discount_cents >= 0),
  unique (sale_id, line_no),
  constraint sale_line_discount check (discount_cents <= unit_price_cents * quantity)
);

create table public.sale_returns (
  id              uuid primary key default gen_random_uuid(),
  sale_id         uuid not null references public.sales (id) on delete restrict,
  reason          text not null check (char_length(reason) between 1 and 300),
  restocked       boolean not null default false,
  credit_cents    bigint not null check (credit_cents >= 0),
  idempotency_key text unique,
  created_at      timestamptz not null default now(),
  created_by      uuid
);

create table public.sale_return_items (
  return_id    uuid not null references public.sale_returns (id) on delete cascade,
  sale_item_id uuid not null references public.sale_items (id) on delete restrict,
  quantity     int not null check (quantity > 0),
  credit_cents bigint not null check (credit_cents >= 0),
  primary key (return_id, sale_item_id)
);

-- Cost known when the sale was made (null = unknown, never zero). Only readable with costs.view.
create table public.sale_item_costs (
  sale_item_id uuid primary key references public.sale_items (id) on delete cascade,
  cost_cents   bigint check (cost_cents is null or cost_cents >= 0),
  quality      text not null check (quality in ('missing', 'estimated', 'partial', 'actual')),
  updated_at   timestamptz not null default now()
);

create view public.sale_totals with (security_invoker = true) as
  select s.id as sale_id, s.total_cents,
         coalesce(sum(r.credit_cents), 0)::bigint as returned_cents,
         (s.total_cents - coalesce(sum(r.credit_cents), 0))::bigint as net_cents
    from public.sales s
    left join public.sale_returns r on r.sale_id = s.id
   group by s.id;

-- Receivables with who and what they belong to; visible only with payments.view.
create view public.receivable_overview as
  select b.*, o.number as order_number, s.number as sale_number, s.channel, c.name as customer_name,
         s.status as sale_status
    from public.receivable_balances b
    left join public.orders o on o.id = b.order_id
    left join public.sales s on s.id = b.sale_id
    left join public.customers c on c.id = b.customer_id;

-- Helpers ---------------------------------------------------------------------------------------------------

-- Cost of each line when the sale is made: the variation's estimated unit cost, or unknown.
-- (The costs migration replaces this to use the cost accrued on the order.)
create function public.sale_cost_snapshot(p_sale uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into public.sale_item_costs (sale_item_id, cost_cents, quality)
  select i.id, vc.cost_cents::bigint * i.quantity, case when vc.cost_cents is null then 'missing' else 'estimated' end
    from public.sale_items i
    left join public.product_variant_costs vc on vc.variant_id = i.variant_id
   where i.sale_id = p_sale
  on conflict (sale_item_id) do nothing;
end $$;

-- POS search: active, stock-supplied variations with the price and the stock available.
create function public.search_sale_variants(p_search text)
returns table (id uuid, sku text, product_name text, label text, price_cents int, available numeric)
language sql stable security definer set search_path = public as $$
  select v.id, v.sku, p.name, public.variant_label(v.id), v.price_cents, b.available
    from public.product_variants v
    join public.products p on p.id = v.product_id
    join public.stock_items si on si.variant_id = v.id and si.status = 'active'
    join public.stock_balances b on b.item_id = si.id
   where public.has_action('sales.create')
     and v.status = 'active' and p.status <> 'archived' and v.supply = 'stock'
     and (nullif(btrim(p_search), '') is null
          or v.sku ilike '%' || btrim(p_search) || '%' or p.name ilike '%' || btrim(p_search) || '%')
   order by p.name, v.sku
   limit 40
$$;

-- Direct sale ------------------------------------------------------------------------------------------------

create function public.create_sale(
  p_channel text,
  p_channel_ref text,
  p_customer uuid,
  p_items jsonb,
  p_discount_cents int,
  p_discount_percent numeric,
  p_shipping_cents int,
  p_zero_reason text,
  p_payments jsonb,
  p_due date,
  p_idem text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  sid uuid;
  rid uuid;
  existing uuid;
  item jsonb;
  v public.product_variants;
  prod public.products;
  si uuid;
  n int := 0;
  qty int;
  price int;
  subtotal bigint := 0;
  disc bigint := 0;
  assigned bigint := 0;
  residual bigint;
  total bigint;
  paid bigint := 0;
  line record;
  share bigint;
  number_text text;
begin
  if not public.has_action('sales.create') then
    raise exception 'forbidden';
  end if;
  if p_idem is not null then
    select id into existing from public.sales where idempotency_key = p_idem;
    if found then
      return existing;
    end if;
  end if;

  if not exists (select 1 from public.sales_channels where key = p_channel and active) then
    raise exception 'channel_invalid';
  end if;
  if p_channel = 'fair' and nullif(btrim(p_channel_ref), '') is null then
    raise exception 'fair_required';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'items_required';
  end if;

  insert into public.sales (customer_id, channel, channel_ref, idempotency_key, created_by)
  values (p_customer, p_channel, nullif(btrim(p_channel_ref), ''), p_idem, auth.uid())
  returning id, number into sid, number_text;

  for item in select * from jsonb_array_elements(p_items) loop
    select * into v from public.product_variants where id = (item ->> 'variantId')::uuid;
    if not found or v.status <> 'active' then
      raise exception 'variant_unavailable';
    end if;
    select * into prod from public.products where id = v.product_id;
    if prod.status = 'archived' then
      raise exception 'variant_unavailable';
    end if;
    if v.supply <> 'stock' then
      raise exception 'variant_made_to_order';
    end if;
    select id into si from public.stock_items where variant_id = v.id;
    if si is null then
      raise exception 'stock_item_missing';
    end if;

    qty := (item ->> 'quantity')::int;
    if qty is null or qty < 1 then
      raise exception 'quantity_invalid';
    end if;
    price := coalesce((item ->> 'unitPriceCents')::int, v.price_cents);
    if price <> v.price_cents and not public.has_action('prices.update') then
      raise exception 'price_requires_permission';
    end if;

    n := n + 1;
    insert into public.sale_items
      (sale_id, line_no, variant_id, stock_item_id, sku, description, offer, category_id, collection_id,
       quantity, unit_price_cents)
    values
      (sid, n, v.id, si, v.sku, prod.name || ' · ' || public.variant_label(v.id), prod.offer, prod.category_id,
       prod.collection_id, qty, price);
    subtotal := subtotal + qty::bigint * price;

    -- Takes from what is free: never from stock reserved for another order.
    perform public.stock_apply(si, 'exit', -qty, 'Venda ' || number_text, 'sale', sid, 'sale:' || sid || ':' || n);
  end loop;

  -- Discount: a percentage or a fixed amount over the articles, split across the lines.
  if coalesce(p_discount_cents, 0) > 0 or coalesce(p_discount_percent, 0) > 0 then
    if not public.has_action('sales.apply_discount') then
      raise exception 'discount_requires_permission';
    end if;
    if coalesce(p_discount_cents, 0) > 0 and coalesce(p_discount_percent, 0) > 0 then
      raise exception 'discount_invalid';
    end if;
    if coalesce(p_discount_percent, 0) > 100 or coalesce(p_discount_cents, 0) < 0 or coalesce(p_discount_percent, 0) < 0 then
      raise exception 'discount_invalid';
    end if;
    disc := case when coalesce(p_discount_percent, 0) > 0 then round(subtotal * p_discount_percent / 100) else p_discount_cents end;
    if disc > subtotal then
      raise exception 'discount_exceeds';
    end if;

    for line in select id, quantity * unit_price_cents as gross from public.sale_items where sale_id = sid order by line_no loop
      share := case when subtotal = 0 then 0 else floor(disc::numeric * line.gross / subtotal) end;
      update public.sale_items set discount_cents = share where id = line.id;
      assigned := assigned + share;
    end loop;
    residual := disc - assigned;
    -- Leftover cents go to the lines in their stable order.
    for line in select id, quantity * unit_price_cents as gross, discount_cents as d from public.sale_items
                 where sale_id = sid order by line_no loop
      exit when residual <= 0;
      if line.d < line.gross then
        update public.sale_items set discount_cents = discount_cents + 1 where id = line.id;
        residual := residual - 1;
      end if;
    end loop;
  end if;

  total := subtotal - disc + coalesce(p_shipping_cents, 0);
  if total = 0 and nullif(btrim(p_zero_reason), '') is null then
    raise exception 'zero_reason_required';
  end if;

  update public.sales
     set subtotal_cents = subtotal, discount_cents = disc, shipping_cents = coalesce(p_shipping_cents, 0),
         total_cents = total, zero_reason = case when total = 0 then left(btrim(p_zero_reason), 300) end
   where id = sid;

  rid := public.receivable_create(null, sid, p_customer, total, 0, p_due);
  update public.sales set receivable_id = rid where id = sid;

  if p_payments is not null and jsonb_typeof(p_payments) = 'array' and jsonb_array_length(p_payments) > 0 then
    if not public.has_action('payments.register') then
      raise exception 'forbidden';
    end if;
    perform public.payments_record(rid, p_payments, 'sale:' || sid);
  end if;

  select coalesce(sum(effect_cents), 0) into paid from public.payments where receivable_id = rid;
  if total - paid > 0 then
    if p_customer is null then
      raise exception 'customer_required';
    end if;
    if p_due is null then
      raise exception 'due_required';
    end if;
  end if;

  perform public.sale_cost_snapshot(sid);
  return sid;
end $$;

-- Voiding keeps the record; money already received stays registered and shows up as "to refund".
-- Stock is not put back automatically: the article may still be with the customer.
create function public.void_sale(p_sale uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare
  s public.sales;
begin
  if not public.has_action('sales.void') then
    raise exception 'forbidden';
  end if;
  if nullif(btrim(p_reason), '') is null then
    raise exception 'reason_required';
  end if;
  select * into s from public.sales where id = p_sale for update;
  if not found then
    raise exception 'sale_not_found';
  end if;
  if s.status <> 'confirmed' then
    raise exception 'sale_not_active';
  end if;

  update public.sales
     set status = 'voided', void_reason = left(btrim(p_reason), 300), voided_at = now(), voided_by = auth.uid()
   where id = p_sale;
  if s.receivable_id is not null then
    perform public.receivable_set_due(s.receivable_id, 0, 'Venda anulada: ' || left(btrim(p_reason), 200), 'sale', p_sale);
  end if;
end $$;

-- Commercial return: lowers what is owed. Only a physically received, reusable article goes back to stock.
create function public.register_sale_return(
  p_sale uuid, p_items jsonb, p_reason text, p_restock boolean, p_idem text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  s public.sales;
  rid uuid;
  existing uuid;
  item jsonb;
  line public.sale_items;
  qty int;
  returned int;
  credited bigint;
  net bigint;
  credit bigint;
  total_credit bigint := 0;
begin
  if not public.has_action('sales.void') then
    raise exception 'forbidden';
  end if;
  if nullif(btrim(p_reason), '') is null then
    raise exception 'reason_required';
  end if;
  if p_restock and not public.has_action('stock.adjust') then
    raise exception 'forbidden';
  end if;
  if p_idem is not null then
    select id into existing from public.sale_returns where idempotency_key = p_idem;
    if found then
      return existing;
    end if;
  end if;

  select * into s from public.sales where id = p_sale for update;
  if not found then
    raise exception 'sale_not_found';
  end if;
  if s.status <> 'confirmed' then
    raise exception 'sale_not_active';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'return_invalid';
  end if;

  insert into public.sale_returns (sale_id, reason, restocked, credit_cents, idempotency_key, created_by)
  values (p_sale, left(btrim(p_reason), 300), coalesce(p_restock, false), 0, p_idem, auth.uid())
  returning id into rid;

  for item in select * from jsonb_array_elements(p_items) loop
    select * into line from public.sale_items where id = (item ->> 'itemId')::uuid and sale_id = p_sale;
    qty := (item ->> 'quantity')::int;
    if not found or qty is null or qty < 1 then
      raise exception 'return_invalid';
    end if;
    select coalesce(sum(ri.quantity), 0), coalesce(sum(ri.credit_cents), 0) into returned, credited
      from public.sale_return_items ri where ri.sale_item_id = line.id;
    if qty > line.quantity - returned then
      raise exception 'return_exceeds';
    end if;

    net := line.quantity::bigint * line.unit_price_cents - line.discount_cents;
    -- The last return of a line takes the leftover cents, so credits never exceed the net value.
    credit := case when returned + qty = line.quantity then net - credited
                   else round(net::numeric * qty / line.quantity) end;
    insert into public.sale_return_items (return_id, sale_item_id, quantity, credit_cents)
    values (rid, line.id, qty, credit);
    total_credit := total_credit + credit;

    if p_restock and line.stock_item_id is not null then
      perform public.stock_apply(line.stock_item_id, 'entry', qty, 'Devolução ' || s.number,
        'sale_return', rid, 'return:' || rid || ':' || line.id);
    end if;
  end loop;

  update public.sale_returns set credit_cents = total_credit where id = rid;
  if s.receivable_id is not null then
    perform public.receivable_set_due(s.receivable_id, public.receivable_due(s.receivable_id) - total_credit,
      'Devolução em ' || s.number, 'sale_return', rid);
  end if;
  return rid;
end $$;

-- Sale generated when an order is closed -------------------------------------------------------------------

-- Closing an order (fully delivered, or the rest cancelled) creates its sale from what was really
-- delivered. It reuses the order's receivable and never touches stock or payments again.
create function public.orders_generate_sale() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  sid uuid;
  rid uuid;
  total bigint := 0;
  disc bigint := 0;
  line record;
  n int := 0;
  line_disc int;
begin
  if new.status <> 'completed' or old.status = 'completed' or exists (select 1 from public.sales where order_id = new.id) then
    return new;
  end if;

  select id into rid from public.receivables where order_id = new.id;
  insert into public.sales (order_id, customer_id, channel, sale_date, receivable_id, idempotency_key)
  values (new.id, new.customer_id, new.channel, current_date, rid, 'order:' || new.id)
  returning id into sid;

  for line in
    select i.*, p.category_id, p.collection_id
      from public.order_items i
      join public.product_variants v on v.id = i.variant_id
      join public.products p on p.id = v.product_id
     where i.order_id = new.id and i.quantity_delivered > 0
     order by i.line_no
  loop
    n := n + 1;
    line_disc := round(line.discount_cents::numeric * line.quantity_delivered / line.quantity);
    insert into public.sale_items
      (sale_id, line_no, variant_id, order_item_id, stock_item_id, sku, description, offer, category_id,
       collection_id, quantity, unit_price_cents, discount_cents)
    values (sid, n, line.variant_id, line.id, line.stock_item_id, line.sku,
            line.product_name || ' · ' || line.description, line.offer, line.category_id, line.collection_id,
            line.quantity_delivered, line.unit_price_cents, line_disc);
    total := total + line.quantity_delivered::bigint * line.unit_price_cents - line_disc;
    disc := disc + line_disc;
  end loop;

  update public.sales
     set subtotal_cents = total + disc, discount_cents = disc, total_cents = total
   where id = sid;

  if rid is null then
    rid := public.receivable_create(new.id, sid, new.customer_id, total, 0, new.due_date);
    update public.sales set receivable_id = rid where id = sid;
  else
    update public.receivables set sale_id = sid where id = rid;
    perform public.receivable_set_due(rid, total, 'Venda gerada pela encomenda', 'sale', sid);
  end if;

  perform public.sale_cost_snapshot(sid);
  return new;
end $$;

create trigger orders_b_sale_trg
  after update of status on public.orders
  for each row execute function public.orders_generate_sale();

-- RLS ----------------------------------------------------------------------------------------------------------

alter table public.sales_channels enable row level security;
alter table public.sales enable row level security;
alter table public.sale_items enable row level security;
alter table public.sale_returns enable row level security;
alter table public.sale_return_items enable row level security;
alter table public.sale_item_costs enable row level security;

create policy "read channels" on public.sales_channels for select
  using (public.has_action('sales.view') or public.has_action('sales.create') or public.has_action('orders.view'));
create policy "manage channels" on public.sales_channels for all
  using (public.has_action('settings.manage')) with check (public.has_action('settings.manage'));
create policy "read sales" on public.sales for select using (public.has_action('sales.view'));
create policy "read sale items" on public.sale_items for select using (public.has_action('sales.view'));
create policy "read sale returns" on public.sale_returns for select using (public.has_action('sales.view'));
create policy "read sale return items" on public.sale_return_items for select using (public.has_action('sales.view'));
create policy "read sale costs" on public.sale_item_costs for select using (public.has_action('costs.view'));
-- No write policies on sales: every change goes through the functions above.

revoke all on function public.sale_cost_snapshot(uuid) from public, anon, authenticated;
revoke all on function public.orders_generate_sale() from public, anon, authenticated;
revoke all on function public.search_sale_variants(text) from public, anon;
revoke all on function public.create_sale(text, text, uuid, jsonb, int, numeric, int, text, jsonb, date, text) from public, anon;
revoke all on function public.void_sale(uuid, text) from public, anon;
revoke all on function public.register_sale_return(uuid, jsonb, text, boolean, text) from public, anon;
