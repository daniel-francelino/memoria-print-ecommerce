-- Product reviews, T4: schedule, dispatch and void of review requests. Existing migrations and functions are untouched.
--   * Schedule: AFTER UPDATE trigger on pod_orders when state becomes 'delivered' (the provider signal, confirmed against the provider by the webhook path).
--     Orders completed by hand never reach it. One review_requests row per delivered order line (unique per line, on conflict do nothing), due 24 h later
--     (mirrors REVIEW_EMAIL_DELAY_HOURS). The token is minted at dispatch, never at schedule time.
--   * Eligibility (review_request_block_reason) runs at schedule time and again at dispatch: line and order not cancelled/unpaid, no succeeded gateway refund
--     on the order, no refunded return on the line, no review or tombstone or used token for the line, valid e-mail, active newsletter subscriber.
--     Suppression (hash secret lives in the app) is enforced by the e-mail send handler for the marketing kind.
--   * Dispatch (service_role): picks due scheduled rows, mints a 32-byte token (64 hex chars), stores only sha256(utf8(token)), expiry 60 days
--     (mirrors REVIEW_TOKEN_TTL_DAYS), enqueues email.send 'review_request:<line>' with the raw token only in the job payload.
--   * Void hooks (triggers, so refund and cancel functions keep behaviour and signatures): order cancelled, line fully cancelled, gateway refund succeeded
--     (whole order, conservative), return refunded (its lines). Void clears the token hash so the link stops working. Used tokens are left as they are.

create function public.review_request_email(p_order uuid) returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select lower(btrim(coalesce(
    (select c.customer_email from public.shop_checkouts c where c.order_id = o.id order by c.created_at desc limit 1),
    (select cu.email from public.customers cu where cu.id = o.customer_id), '')))
    from public.orders o where o.id = p_order
$$;

create function public.review_request_block_reason(p_item uuid) returns text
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
  if exists (select 1 from public.payment_refunds pr join public.receivables r on r.id = pr.receivable_id
              where r.order_id = o.id and pr.state = 'succeeded')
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

create function public.review_request_schedule(p_item uuid) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_delay constant interval := interval '24 hours';
  v_rows int;
begin
  if p_item is null or public.review_request_block_reason(p_item) is not null then
    return false;
  end if;
  insert into public.review_requests (order_item_id, due_at) values (p_item, now() + c_delay)
    on conflict (order_item_id) do nothing;
  get diagnostics v_rows = row_count;
  return v_rows > 0;
end $$;

create function public.pod_orders_review_schedule() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_item uuid;
begin
  for v_item in select poi.order_item_id from public.pod_order_items poi where poi.pod_order_id = new.id loop
    perform public.review_request_schedule(v_item);
  end loop;
  return null;
exception when others then
  raise warning 'review_schedule_failed %', sqlstate;
  return null;
end $$;

create trigger pod_orders_review_schedule_trg
  after update of state on public.pod_orders
  for each row
  when (new.state = 'delivered' and old.state is distinct from 'delivered')
  execute function public.pod_orders_review_schedule();

create function public.review_request_dispatch(p_limit int default 50) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_ttl constant interval := interval '60 days';
  r record;
  v_reason text;
  v_token text;
  v_sent int := 0;
  v_email text;
begin
  if p_limit is null or p_limit not between 1 and 500 then
    raise exception 'review_dispatch_invalid';
  end if;
  for r in
    select q.id, q.order_item_id from public.review_requests q
     where q.status = 'scheduled' and q.due_at <= now()
     order by q.due_at limit p_limit for update skip locked
  loop
    begin
      v_reason := public.review_request_block_reason(r.order_item_id);
      if v_reason is not null then
        update public.review_requests
           set status = case when v_reason in ('cancelled', 'refunded') then 'void' else 'skipped' end,
               skip_reason = case when v_reason in ('cancelled', 'refunded') then null else v_reason end
         where id = r.id;
        continue;
      end if;
      v_token := encode(extensions.gen_random_bytes(32), 'hex');
      update public.review_requests
         set status = 'sent', sent_at = now(),
             token_hash = sha256(convert_to(v_token, 'utf8')), token_expires_at = now() + c_ttl
       where id = r.id;
      select public.review_request_email(o.id) into v_email
        from public.order_items i join public.orders o on o.id = i.order_id where i.id = r.order_item_id;
      perform public.jobs_enqueue('email.send', 'email.send:review_request:' || r.order_item_id::text, jsonb_build_object(
        'template', 'review_request',
        'to', v_email,
        'locale', coalesce((select c.locale from public.shop_checkouts c join public.order_items i on i.order_id = c.order_id
                             where i.id = r.order_item_id order by c.created_at desc limit 1), 'pt'),
        'orderCode', (select o.public_code from public.order_items i join public.orders o on o.id = i.order_id where i.id = r.order_item_id),
        'productName', (select i.product_name from public.order_items i where i.id = r.order_item_id),
        'token', v_token), null, 5);
      v_sent := v_sent + 1;
    exception when others then
      raise warning 'review_dispatch_failed %', sqlstate;
    end;
  end loop;
  return v_sent;
end $$;

create function public.review_requests_void(p_order uuid, p_item uuid default null) returns void
language sql security definer set search_path = public, pg_temp as $$
  update public.review_requests q
     set status = 'void', token_hash = null, token_expires_at = null
    from public.order_items i
   where i.id = q.order_item_id and i.order_id = p_order and (p_item is null or i.id = p_item)
     and q.status in ('scheduled', 'sent') and q.token_used_at is null
$$;

create function public.review_void_on_order_cancel() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.review_requests_void(new.id);
  return null;
end $$;
create trigger review_void_order_cancel_trg
  after update of status on public.orders
  for each row when (new.status = 'cancelled' and old.status is distinct from 'cancelled')
  execute function public.review_void_on_order_cancel();

create function public.review_void_on_line_cancel() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.review_requests_void(new.order_id, new.id);
  return null;
end $$;
create trigger review_void_line_cancel_trg
  after update of quantity_cancelled on public.order_items
  for each row when (new.quantity_cancelled >= new.quantity and old.quantity_cancelled < old.quantity)
  execute function public.review_void_on_line_cancel();

create function public.review_void_on_refund() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_order uuid;
begin
  select r.order_id into v_order from public.receivables r where r.id = new.receivable_id;
  if v_order is not null then
    perform public.review_requests_void(v_order);
  end if;
  return null;
end $$;
create trigger review_void_refund_trg
  after insert or update of state on public.payment_refunds
  for each row when (new.state = 'succeeded')
  execute function public.review_void_on_refund();

create function public.review_void_on_return_refund() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_item uuid;
begin
  for v_item in select ri.order_item_id from public.return_request_items ri where ri.return_id = new.id loop
    perform public.review_requests_void(new.order_id, v_item);
  end loop;
  return null;
end $$;
create trigger review_void_return_refund_trg
  after update of state on public.return_requests
  for each row when (new.state = 'refunded' and old.state is distinct from 'refunded')
  execute function public.review_void_on_return_refund();

revoke all on function public.review_request_email(uuid) from public, anon, authenticated, service_role;
revoke all on function public.review_request_block_reason(uuid) from public, anon, authenticated, service_role;
revoke all on function public.review_request_schedule(uuid) from public, anon, authenticated, service_role;
revoke all on function public.pod_orders_review_schedule() from public, anon, authenticated, service_role;
revoke all on function public.review_request_dispatch(int) from public, anon, authenticated;
revoke all on function public.review_requests_void(uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function public.review_void_on_order_cancel() from public, anon, authenticated, service_role;
revoke all on function public.review_void_on_line_cancel() from public, anon, authenticated, service_role;
revoke all on function public.review_void_on_refund() from public, anon, authenticated, service_role;
revoke all on function public.review_void_on_return_refund() from public, anon, authenticated, service_role;
grant execute on function public.review_request_dispatch(int) to service_role;
