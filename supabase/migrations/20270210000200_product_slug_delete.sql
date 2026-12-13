alter table public.product_slugs
  drop constraint product_slugs_product_id_fkey,
  add constraint product_slugs_product_id_fkey
    foreign key (product_id) references public.products (id) on delete cascade;

alter table public.product_slug_history
  drop constraint product_slug_history_product_id_fkey,
  add constraint product_slug_history_product_id_fkey
    foreign key (product_id) references public.products (id) on delete cascade;

create or replace function public.product_slugs_immutable() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'DELETE'
     and not exists (select 1 from public.products p where p.id = old.product_id) then
    return old;
  end if;
  raise exception 'product_slug_immutable';
end $$;
