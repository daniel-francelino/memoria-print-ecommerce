-- Clone a product: a new draft with the same ficha, the same attributes and, if asked, the same gallery and the
-- same variations (with a suffix on every SKU, because a SKU is unique). Costs are never copied: an unknown cost
-- stays unknown instead of inheriting a figure that belonged to another product.
--
-- Error codes: those of create_product and save_variant, plus forbidden, product_not_found and sku_invalid.
-- Everything happens in one transaction: if one variation cannot be copied (for example a SKU that already
-- exists), nothing is created.

create function public.clone_product(
  p_source uuid,
  p_name text,
  p_copy_gallery boolean,
  p_copy_variants boolean,
  p_sku_suffix text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  src public.products;
  nid uuid;
  v record;
  new_sku text;
  price int;
  suffix text := btrim(coalesce(p_sku_suffix, ''));
begin
  if not public.has_action('products.create') then
    raise exception 'forbidden';
  end if;
  if p_copy_variants and not public.has_action('variants.create') then
    raise exception 'forbidden';
  end if;
  if p_copy_gallery and not public.has_action('products.update') then
    raise exception 'forbidden';
  end if;

  select * into src from public.products where id = p_source and public.has_action('products.view');
  if not found then
    raise exception 'product_not_found';
  end if;

  -- The new product is always a draft (products_guard) and checks that category and collection are active.
  nid := public.create_product(
    btrim(p_name), src.category_id, src.collection_id, src.offer, src.description, src.customization_notes,
    array(select attribute_id from public.product_attribute_usage where product_id = p_source));

  if p_copy_gallery then
    insert into public.product_images (product_id, version_id, role, sort_order, alt_text, caption)
    select nid, version_id, role, sort_order, alt_text, caption
      from public.product_images where product_id = p_source;
  end if;

  if p_copy_variants then
    if suffix = '' then
      raise exception 'sku_invalid';
    end if;
    for v in select * from public.product_variants where product_id = p_source order by created_at, sku loop
      new_sku := v.sku || suffix;
      if new_sku !~ '^[A-Za-z0-9][A-Za-z0-9._-]{2,39}$' then
        raise exception 'sku_invalid';
      end if;
      -- Changing a price needs prices.update; without it the copy starts at zero, like a new variation.
      price := case when public.has_action('prices.update') then v.price_cents else 0 end;
      perform public.save_variant(
        null, nid, new_sku,
        array(select option_id from public.product_variant_options where variant_id = v.id),
        price, v.supply, v.lead_time_days, v.status, false, null, null);
    end loop;
  end if;

  return nid;
end $$;

revoke all on function public.clone_product(uuid, text, boolean, boolean, text) from public, anon;
grant execute on function public.clone_product(uuid, text, boolean, boolean, text) to authenticated;
