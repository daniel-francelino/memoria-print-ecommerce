-- Product reviews, T4 follow-up: a refund voids only the refunded line(s), never the whole order. Replaces functions of 20270223002200 (create or replace).
--   * A payment_refunds row is order-level (no line allocation). Rule: a refund that brings the sum of succeeded refunds on the order's receivable to at least
--     the sum of its receipts (full refund) voids every line request of the order; a partial refund voids none by itself. Lines refunded through a return
--     (return_requests.state = 'refunded', trigger review_void_return_refund_trg) and lines cancelled (quantity_cancelled, order cancel) are voided per line.
--   * review_request_block_reason uses the same full-refund rule, so a partial order-level refund does not block the other lines.

create function public.review_order_fully_refunded(p_order uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select sum(pr.amount_cents) from public.payment_refunds pr join public.receivables r on r.id = pr.receivable_id
                    where r.order_id = p_order and pr.state = 'succeeded'), 0) > 0
     and coalesce((select sum(pr.amount_cents) from public.payment_refunds pr join public.receivables r on r.id = pr.receivable_id
                    where r.order_id = p_order and pr.state = 'succeeded'), 0)
      >= coalesce((select sum(p.amount_cents) from public.payments p join public.receivables r on r.id = p.receivable_id
                    where r.order_id = p_order and p.kind = 'receipt'), 0)
$$;
revoke all on function public.review_order_fully_refunded(uuid) from public, anon, authenticated, service_role;

create or replace function public.review_request_block_reason(p_item uuid) returns text
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  i public.order_items;
  o public.orders;
  v_email text;
begin
  select * into i from public.order_items where id = p_item;
  if i.id is null then
    return 'line_missing';
  end if;
  select * into o from public.orders where id = i.order_id;
  if o.status = 'cancelled' or i.quantity_cancelled >= i.quantity then
    return 'cancelled';
  end if;
  if public.order_status_unpaid(o.status) then
    return 'unpaid';
  end if;
  if public.review_order_fully_refunded(o.id)
     or exists (select 1 from public.return_requests rr join public.return_request_items ri on ri.return_id = rr.id
                 where rr.state = 'refunded' and ri.order_item_id = p_item) then
    return 'refunded';
  end if;
  if exists (select 1 from public.product_reviews where order_item_id = p_item)
     or exists (select 1 from public.review_requests where order_item_id = p_item and token_used_at is not null) then
    return 'reviewed';
  end if;
  v_email := public.review_request_email(o.id);
  if v_email is null or char_length(v_email) > 254 or v_email !~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    return 'email_invalid';
  end if;
  if not exists (select 1 from public.newsletter_subscribers where email_norm = v_email and status = 'active') then
    return 'no_consent';
  end if;
  return null;
end $$;

create or replace function public.review_void_on_refund() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_order uuid;
begin
  select r.order_id into v_order from public.receivables r where r.id = new.receivable_id;
  if v_order is not null and public.review_order_fully_refunded(v_order) then
    perform public.review_requests_void(v_order);
  end if;
  return null;
end $$;
