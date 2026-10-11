-- Customers: an optional Instagram handle (orders also come in through Instagram). It counts as a
-- contact, next to the email and the phone, when a custom order is confirmed.

alter table public.customers
  add column instagram text
    check (instagram is null or (instagram = btrim(instagram) and instagram ~ '^[A-Za-z0-9._]{1,30}$'));

-- Changing the Instagram is changing the contact: same permission as the other fields.
create or replace function public.customers_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null then
    if new.status is distinct from old.status then
      if new.status = 'archived' and not public.has_action('customers.delete') then
        raise exception 'forbidden';
      end if;
      if new.status = 'active' and not public.has_action('customers.update') then
        raise exception 'forbidden';
      end if;
    end if;
    if (new.name, new.email, new.phone, new.phone_country, new.instagram, new.birth_date,
        new.address_recipient, new.address_line1, new.address_line2, new.postal_code, new.city,
        new.country, new.source_id, new.source_ref, new.notes)
       is distinct from
       (old.name, old.email, old.phone, old.phone_country, old.instagram, old.birth_date,
        old.address_recipient, old.address_line1, old.address_line2, old.postal_code, old.city,
        old.country, old.source_id, old.source_ref, old.notes)
       and not public.has_action('customers.update') then
      raise exception 'forbidden';
    end if;
  end if;
  return new;
end $$;

-- A custom order needs a way to reach the customer: email, phone or Instagram.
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
         set stage = case when offer = 'custom' then 'briefing' else 'production' end,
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
