-- L41 review: a PDF referenced by a registered invoice cannot be removed or purged. Create or replace of the L12 / L52 bodies
-- (remove_order_attachment from 20261012000300, purge_order_files from 20261107000200); all prior behavior kept. Not executed yet.
-- Error codes: attachment_in_use (new), order_files_in_use (existing).

create or replace function public.remove_order_attachment(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare
  a public.order_attachments;
  o public.orders;
  reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if not (public.has_action('orders.update') and public.has_action('orders.view')) then
    raise exception 'forbidden';
  end if;
  select * into a from public.order_attachments where id = p_id and status = 'active' for update;
  if not found then
    raise exception 'attachment_not_found';
  end if;
  if exists (select 1 from public.shop_invoices where document_attachment_id = p_id) then
    raise exception 'attachment_in_use';
  end if;
  select * into o from public.orders where id = a.order_id;
  if o.status = 'cancelled' or o.status = 'completed' then
    raise exception 'order_closed';
  end if;
  if o.status <> 'draft' and reason is null then
    raise exception 'reason_required';
  end if;

  update public.order_attachments
     set status = 'removed', removed_at = now(), removed_by = auth.uid(), remove_reason = left(reason, 300)
   where id = p_id;
  perform public.order_log(a.order_id, 'reference_removed', o.status, o.status,
                           a.title || coalesce(': ' || reason, ''));
end $$;

create or replace function public.purge_order_files(p_order uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (public.has_action('orders.cancel') or public.has_action('orders.update')) then
    raise exception 'forbidden';
  end if;
  if not exists (select 1 from public.orders where id = p_order and status = 'cancelled') then
    raise exception 'order_not_cancelled';
  end if;
  if exists (
    select 1 from public.print_files pf
      join public.order_attachments t on t.id = pf.order_attachment_id
     where t.order_id = p_order
  ) or exists (select 1 from public.shop_invoices where order_id = p_order) then
    raise exception 'order_files_in_use';
  end if;
  delete from public.order_attachment_uploads where order_id = p_order;
  delete from public.order_attachments where order_id = p_order;
end $$;
