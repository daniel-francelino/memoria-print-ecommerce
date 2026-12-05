-- External production supply: a variation produced and shipped by a partner. It never has a stock
-- item, a reservation or a stock movement. sale_items has no supply column, so it is not touched.

alter table public.product_variants drop constraint if exists product_variants_supply_check;
alter table public.product_variants
  add constraint product_variants_supply_check
  check (supply in ('stock', 'made_to_order', 'external'));

alter table public.order_items drop constraint if exists order_items_supply_check;
alter table public.order_items
  add constraint order_items_supply_check
  check (supply in ('stock', 'made_to_order', 'external'));

-- Same guard as before, now also for a variation leaving stock for external production.
create or replace function public.variant_supply_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  iid uuid;
begin
  if new.supply in ('made_to_order', 'external') and old.supply = 'stock' then
    select id into iid from public.stock_items where variant_id = old.id;
    if found and (
      exists (select 1 from public.stock_balances where item_id = iid and (physical <> 0 or reserved <> 0))
    ) then
      raise exception 'stock_in_use';
    end if;
  end if;
  return new;
end $$;
