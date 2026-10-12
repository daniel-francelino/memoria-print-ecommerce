-- Art approval is a choice of the product: not every product needs the customer to approve an art.
-- The product says it (`requires_art_approval`), the order line keeps a copy (`art_approval`, like
-- the price and the offer: later changes to the product never touch an order), and only those lines
-- follow briefing -> creation -> approval -> production. The others go straight to production.
--
-- Before this, the flow was decided by the offer ("custom"); existing products and lines keep their
-- behaviour: custom ones are marked as needing approval.

alter table public.products
  add column requires_art_approval boolean not null default false;
update public.products set requires_art_approval = true where offer = 'custom';

alter table public.order_items
  add column art_approval boolean not null default false;
update public.order_items set art_approval = true where offer = 'custom';

-- Each new line takes the choice of its product at the moment it is added to the order.
create function public.order_items_art_approval() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  select p.requires_art_approval into new.art_approval
    from public.product_variants v
    join public.products p on p.id = v.product_id
   where v.id = new.variant_id;
  new.art_approval := coalesce(new.art_approval, false);
  return new;
end $$;

create trigger order_items_art_approval_trg
  before insert on public.order_items
  for each row execute function public.order_items_art_approval();

revoke all on function public.order_items_art_approval() from public, anon, authenticated;

-- Confirming: lines made to order start in briefing only when their product needs the approval.
create or replace function public.confirm_order(p_order uuid, p_version int) returns void
language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
  c public.customers;
  line public.order_items;
  sid uuid;
  addr jsonb;
begin
  if not public.has_action('orders.change_status') then
    raise exception 'forbidden';
  end if;
  o := public.order_lock(p_order, null);
  if o.status <> 'draft' then
    return;
  end if;
  if p_version is not null and o.version <> p_version then
    raise exception 'version_conflict';
  end if;

  if o.customer_id is null then raise exception 'customer_required'; end if;
  if not exists (select 1 from public.order_items where order_id = p_order) then raise exception 'items_required'; end if;
  if o.due_date is null then raise exception 'due_date_required'; end if;
  if o.responsible_id is null then raise exception 'responsible_required'; end if;
  if o.payment_terms is null then raise exception 'terms_required'; end if;
  if exists (select 1 from public.order_items where order_id = p_order
              and quantity * unit_price_cents - discount_cents <= 0) then
    raise exception 'order_price_required';
  end if;

  select * into c from public.customers where id = o.customer_id;
  if exists (select 1 from public.order_items where order_id = p_order and offer = 'custom')
     and c.email is null and c.phone is null and c.instagram is null then
    raise exception 'contact_required';
  end if;

  if o.delivery_method = 'shipping' then
    if c.address_line1 is null or c.postal_code is null or c.city is null or c.country is null then
      raise exception 'address_required';
    end if;
    -- The order keeps its own copy of the address: editing the customer later does not move it.
    addr := jsonb_build_object(
      'recipient', coalesce(c.address_recipient, c.name), 'line1', c.address_line1, 'line2', c.address_line2,
      'postalCode', c.postal_code, 'city', c.city, 'country', c.country
    );
  end if;

  for line in select * from public.order_items where order_id = p_order order by line_no loop
    if line.supply = 'stock' then
      sid := public.ensure_variant_stock_item(line.variant_id);
      if sid is null then
        raise exception 'variant_unavailable';
      end if;
      perform public.stock_reserve(sid, 'order', p_order, line.id, line.quantity);
      update public.order_items
         set stock_item_id = sid, stage = 'preparation', stage_changed_at = now()
       where id = line.id;
    else
      update public.order_items
         set stage = case when art_approval then 'briefing' else 'production' end,
             stage_changed_at = now()
       where id = line.id;
    end if;
  end loop;

  update public.orders
     set status = 'confirmed', confirmed_at = now(), delivery_address = addr,
         version = version + 1, updated_at = now(), updated_by = auth.uid()
   where id = p_order;
  perform public.order_log(p_order, 'confirmed', 'draft', 'confirmed', null);
end $$;

-- Whether work has started: a line with approval starts in briefing, one without starts in production.
create or replace function public.order_refresh_status(p_order uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
  active_qty int;
  prepared int;
  shipped int;
  delivered int;
  moved boolean;
  next text;
begin
  select * into o from public.orders where id = p_order;
  if o.status in ('draft', 'cancelled', 'completed') then
    return;
  end if;

  select coalesce(sum(quantity - quantity_cancelled), 0), coalesce(sum(quantity_prepared), 0),
         coalesce(sum(quantity_shipped), 0), coalesce(sum(quantity_delivered), 0),
         bool_or(case
                   when art_approval and supply = 'made_to_order' then stage <> 'briefing'
                   when supply = 'made_to_order' then stage <> 'production'
                   else quantity_prepared > 0
                 end)
    into active_qty, prepared, shipped, delivered, moved
    from public.order_items where order_id = p_order;

  next := case
    when active_qty > 0 and delivered = active_qty then 'completed'
    when shipped > 0 or delivered > 0 then 'delivering'
    when active_qty > 0 and prepared = active_qty then 'ready'
    when coalesce(moved, false) then 'in_progress'
    else o.status
  end;

  if next <> o.status then
    update public.orders
       set status = next, completed_at = case when next = 'completed' then now() else completed_at end,
           updated_at = now()
     where id = p_order;
    perform public.order_log(p_order, 'status_changed', o.status, next, null);
  end if;
end $$;
