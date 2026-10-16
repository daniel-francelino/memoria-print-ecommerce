-- Changes to the lines of an order that is already confirmed (docs/modulos/encomendas.md, "Alterações").
--
--   * add_order_item: the customer wants one more article (a frame for the print): the line is added
--     with the same rules as at confirmation (stock reserved all or nothing, stage set, cost estimate
--     copied), and the receivable follows the new total.
--   * refresh_order_item: the line was agreed with a wrong price or cost: it takes again the current
--     price, description and cost estimate of its variant; the receivable follows the new total.
--
-- Both keep the audit trail (order_status_log), check the version the caller saw, and need
-- orders.update (a price different from the catalog, or a refresh, also needs prices.update; a
-- discount needs sales.apply_discount).
--
-- Error codes: order_not_confirmed, order_closed, order_item_not_found, variant_unavailable,
--   quantity_invalid, price_requires_permission, discount_requires_permission, order_price_required,
--   supply_changed, insufficient_stock (from Stock)

-- The order a line change applies to: locked, version checked, confirmed and not closed.
create function public.order_lock_for_lines(p_order uuid, p_version int) returns public.orders
language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
begin
  o := public.order_lock(p_order, p_version);
  if o.status = 'draft' then
    raise exception 'order_not_confirmed';
  end if;
  if o.status in ('completed', 'cancelled') then
    raise exception 'order_closed';
  end if;
  return o;
end $$;

-- The amount due of the receivable follows the current total of the order.
create function public.order_sync_receivable(p_order uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare
  rid uuid;
  total bigint;
begin
  select id into rid from public.receivables where order_id = p_order;
  if rid is null then
    return;
  end if;
  select current_cents into total from public.order_totals where order_id = p_order;
  perform public.receivable_set_due(rid, coalesce(total, 0), p_reason, 'order', p_order);
end $$;

create function public.add_order_item(p_order uuid, p_version int, p_item jsonb, p_reason text)
returns int
language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
  v public.product_variants;
  prod public.products;
  line public.order_items;
  qty int;
  price int;
  discount int;
  n int;
  sid uuid;
begin
  if not public.has_action('orders.update') then
    raise exception 'forbidden';
  end if;
  o := public.order_lock_for_lines(p_order, p_version);

  select * into v from public.product_variants where id = (p_item ->> 'variantId')::uuid;
  if not found or v.status <> 'active' then
    raise exception 'variant_unavailable';
  end if;
  select * into prod from public.products where id = v.product_id;
  if prod.status = 'archived' then
    raise exception 'variant_unavailable';
  end if;

  qty := (p_item ->> 'quantity')::int;
  if qty is null or qty < 1 then
    raise exception 'quantity_invalid';
  end if;

  price := coalesce((p_item ->> 'unitPriceCents')::int, v.price_cents);
  if price <> v.price_cents and not public.has_action('prices.update') then
    raise exception 'price_requires_permission';
  end if;

  discount := coalesce((p_item ->> 'discountCents')::int, 0);
  if discount > 0 and not public.has_action('sales.apply_discount') then
    raise exception 'discount_requires_permission';
  end if;
  if qty * price - discount <= 0 then
    raise exception 'order_price_required';
  end if;

  select coalesce(max(line_no), 0) + 1 into n from public.order_items where order_id = p_order;
  insert into public.order_items
    (order_id, line_no, variant_id, sku, product_name, description, offer, supply, lead_time_days,
     unit_price_cents, discount_cents, quantity, briefing, personalization)
  values
    (p_order, n, v.id, v.sku, prod.name, public.variant_label(v.id), prod.offer, v.supply, v.lead_time_days,
     price, discount, qty, nullif(btrim(p_item ->> 'briefing'), ''), nullif(btrim(p_item ->> 'personalization'), ''))
  returning * into line;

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

  insert into public.order_item_cost_estimates (order_item_id, unit_cost_cents)
  select line.id, (select vc.cost_cents from public.product_variant_costs vc where vc.variant_id = line.variant_id);

  update public.orders
     set version = version + 1, updated_at = now(), updated_by = auth.uid()
   where id = p_order;
  perform public.order_log(p_order, 'item_added', o.status, o.status,
    'Linha ' || n || ': ' || v.sku || ' × ' || qty || coalesce(': ' || nullif(btrim(p_reason), ''), ''));
  perform public.order_sync_receivable(p_order, 'Linha adicionada');
  perform public.order_refresh_status(p_order);
  return o.version + 1;
end $$;

create function public.refresh_order_item(p_item uuid, p_version int, p_reason text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  line public.order_items;
  o public.orders;
  v public.product_variants;
  prod public.products;
  discount int;
begin
  if not public.has_action('orders.update') or not public.has_action('prices.update') then
    raise exception 'forbidden';
  end if;
  select * into line from public.order_items where id = p_item;
  if not found then
    raise exception 'order_item_not_found';
  end if;
  o := public.order_lock_for_lines(line.order_id, p_version);
  select * into line from public.order_items where id = p_item for update;

  select * into v from public.product_variants where id = line.variant_id;
  if not found or v.status <> 'active' then
    raise exception 'variant_unavailable';
  end if;
  select * into prod from public.products where id = v.product_id;
  if prod.status = 'archived' then
    raise exception 'variant_unavailable';
  end if;
  if v.supply <> line.supply then
    raise exception 'supply_changed';
  end if;

  discount := least(line.discount_cents, line.quantity * v.price_cents);
  if line.quantity * v.price_cents - discount <= 0 then
    raise exception 'order_price_required';
  end if;

  update public.order_items
     set sku = v.sku, product_name = prod.name, description = public.variant_code_label(v.id),
         lead_time_days = v.lead_time_days, unit_price_cents = v.price_cents, discount_cents = discount
   where id = p_item;

  if not exists (select 1 from public.cost_closures where order_item_id = p_item) then
    insert into public.order_item_cost_estimates (order_item_id, unit_cost_cents)
    select p_item, (select vc.cost_cents from public.product_variant_costs vc where vc.variant_id = line.variant_id)
    on conflict (order_item_id) do update set unit_cost_cents = excluded.unit_cost_cents;
  end if;

  update public.orders
     set version = version + 1, updated_at = now(), updated_by = auth.uid()
   where id = line.order_id;
  perform public.order_log(line.order_id, 'item_refreshed', o.status, o.status,
    'Linha ' || line.line_no || ': ' || line.unit_price_cents || ' → ' || v.price_cents || ' (centavos)'
    || coalesce(': ' || nullif(btrim(p_reason), ''), ''));
  perform public.order_sync_receivable(line.order_id, 'Linha atualizada com os valores atuais');

  return jsonb_build_object(
    'version', o.version + 1, 'priceBefore', line.unit_price_cents, 'priceAfter', v.price_cents);
end $$;

revoke all on function public.order_lock_for_lines(uuid, int) from public, anon, authenticated;
revoke all on function public.order_sync_receivable(uuid, text) from public, anon, authenticated;
revoke all on function public.add_order_item(uuid, int, jsonb, text) from public, anon;
revoke all on function public.refresh_order_item(uuid, int, text) from public, anon;
