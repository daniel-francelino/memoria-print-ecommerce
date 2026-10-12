-- The description of an order line uses the codes of the attributes (A4, CF, 250…) instead of the full
-- names, in the order, on the customer's page and in the PDF: shorter and the same as in the SKU.
-- An option without a code keeps its name.
--
-- The line keeps a copy of its description (like the price), so the trigger sets it when a line is
-- added, and the lines that already exist are brought up to date once.

create function public.variant_code_label(p_variant uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(
           string_agg(coalesce(nullif(btrim(o.short_code), ''), o.name), ' / ' order by a.sort_order),
           'Padrão')
    from public.product_variant_options vo
    join public.product_attribute_options o on o.id = vo.option_id
    join public.product_attributes a on a.id = vo.attribute_id
   where vo.variant_id = p_variant
$$;

create function public.order_items_code_description() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.product_variants where id = new.variant_id) then
    new.description := public.variant_code_label(new.variant_id);
  end if;
  return new;
end $$;

create trigger order_items_code_description_trg
  before insert on public.order_items
  for each row execute function public.order_items_code_description();

update public.order_items i
   set description = public.variant_code_label(i.variant_id)
 where exists (select 1 from public.product_variants v where v.id = i.variant_id);

revoke all on function public.variant_code_label(uuid) from public, anon;
revoke all on function public.order_items_code_description() from public, anon, authenticated;
