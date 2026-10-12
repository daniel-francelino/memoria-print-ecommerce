-- New offer "resale": pieces bought ready-made (e.g. frames) that are neither authorial nor customised.
-- Orders treat anything that is not 'custom' as ready for production, so no other logic changes.

alter table public.products drop constraint products_offer_check;
alter table public.products add constraint products_offer_check
  check (offer in ('authorial', 'custom', 'resale'));

alter table public.order_items drop constraint order_items_offer_check;
alter table public.order_items add constraint order_items_offer_check
  check (offer in ('authorial', 'custom', 'resale'));

alter table public.sale_items drop constraint sale_items_offer_check;
alter table public.sale_items add constraint sale_items_offer_check
  check (offer in ('authorial', 'custom', 'resale'));
