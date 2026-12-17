create function public.shop_order_unpaid_close() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_order uuid;
  v_status text := case new.state when 'failed' then 'failed' else 'expired' end;
  v_reason text := case new.state when 'failed' then 'payment_failed' else 'payment_expired' end;
begin
  update public.orders
     set status = v_status, cancelled_at = now(), cancel_reason = v_reason
   where checkout_id = new.id and status = 'awaiting_payment'
  returning id into v_order;
  if v_order is not null then
    perform public.order_log(v_order, v_status, 'awaiting_payment', v_status, v_reason);
  end if;
  return new;
end $$;
revoke all on function public.shop_order_unpaid_close() from public, anon, authenticated, service_role;

create trigger shop_checkouts_unpaid_close_trg
  after update of state on public.shop_checkouts
  for each row
  when (new.state in ('expired', 'failed') and old.state is distinct from new.state)
  execute function public.shop_order_unpaid_close();

create function public.shop_checkouts_expire_candidates(p_limit int default 100, p_grace_minutes int default 15)
returns table (checkout_id uuid, session_id uuid, external_id text, session_state text, expires_at timestamptz)
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_limit is null or p_limit not between 1 and 500 or p_grace_minutes is null or p_grace_minutes < 0 then
    raise exception 'checkout_sweep_invalid';
  end if;
  return query
    select k.id, ps.id, ps.external_id, ps.state, k.expires_at
      from public.shop_checkouts k
      left join lateral (
        select x.* from public.payment_sessions x
         where x.checkout_id = k.id and x.kind = 'checkout' and x.state in ('created', 'open', 'processing')
         order by x.created_at desc, x.id desc limit 1) ps on true
     where k.state in ('created', 'awaiting_payment')
       and k.expires_at <= now() - make_interval(mins => p_grace_minutes)
       and ps.state is distinct from 'processing'
     order by k.expires_at
     limit p_limit
       for update of k skip locked;
end $$;
revoke all on function public.shop_checkouts_expire_candidates(int, int) from public, anon, authenticated;
grant execute on function public.shop_checkouts_expire_candidates(int, int) to service_role;

create function public.shop_checkout_expire_checked(p_checkout uuid) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  k public.shop_checkouts;
begin
  select * into k from public.shop_checkouts where id = p_checkout for update;
  if not found or k.state not in ('created', 'awaiting_payment') or k.expires_at > now() then
    return null;
  end if;
  return public.shop_checkout_expire_one(p_checkout);
end $$;
revoke all on function public.shop_checkout_expire_checked(uuid) from public, anon, authenticated;
grant execute on function public.shop_checkout_expire_checked(uuid) to service_role;

create function public.shop_checkout_review_resolve(p_checkout uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c public.shop_checkouts;
  o public.orders;
  v_reason text := left(btrim(coalesce(p_reason, '')), 300);
  v_receivable uuid;
  v_closed boolean := false;
begin
  if not public.has_action('orders.resolve_awaiting') then
    raise exception 'forbidden';
  end if;
  if char_length(v_reason) < 3 then
    raise exception 'reason_required';
  end if;
  select * into c from public.shop_checkouts where id = p_checkout for update;
  if not found then
    raise exception 'checkout_not_found';
  end if;
  perform 1 from public.payment_sessions where checkout_id = c.id and kind = 'checkout' order by id for update;
  if not exists (
       select 1 from public.payment_exceptions e join public.payment_sessions ps on ps.id = e.session_id
        where ps.checkout_id = c.id and e.state = 'open'
          and e.kind in ('late_payment', 'amount_mismatch', 'currency_mismatch', 'settle_failed')) then
    raise exception 'checkout_not_in_review';
  end if;
  if c.state in ('created', 'awaiting_payment', 'processing') then
    raise exception 'checkout_live';
  end if;
  select * into o from public.orders where checkout_id = c.id for update;
  if o.id is null then
    raise exception 'checkout_not_in_review';
  end if;
  if o.status = 'awaiting_payment' then
    update public.orders
       set status = 'failed', cancelled_at = now(), cancel_reason = 'payment_review'
     where id = o.id and status = 'awaiting_payment';
    perform public.order_log(o.id, 'failed', 'awaiting_payment', 'failed', v_reason);
    v_closed := true;
  else
    if not exists (select 1 from public.order_status_log l where l.order_id = o.id and l.action = 'review_resolved') then
      perform public.order_log(o.id, 'review_resolved', o.status, o.status, v_reason);
    end if;
  end if;
  select id into v_receivable from public.receivables where order_id = o.id;
  return jsonb_build_object(
    'checkoutId', c.id, 'orderId', o.id, 'orderCode', o.public_code, 'orderNumber', o.number,
    'orderStatus', case when v_closed then 'failed' else o.status end,
    'buyerName', c.customer_name, 'buyerEmail', c.customer_email,
    'receivableId', v_receivable,
    'receivedCents', case when v_receivable is not null then public.receivable_received(v_receivable) end,
    'closed', v_closed);
end $$;
revoke all on function public.shop_checkout_review_resolve(uuid, text) from public, anon;
grant execute on function public.shop_checkout_review_resolve(uuid, text) to authenticated;

create function public.shop_checkout_review_list(p_limit int default 50) returns table (
  exception_id uuid, kind text, checkout_id uuid, order_id uuid, order_code text, order_number text, order_status text,
  buyer_name text, buyer_email text, total_cents bigint, currency text, receivable_id uuid, received_cents bigint,
  checkout_state text, opened_at timestamptz)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not (public.has_action('orders.view_awaiting') or public.has_action('orders.resolve_awaiting')) then
    raise exception 'forbidden';
  end if;
  if p_limit is null or p_limit not between 1 and 200 then
    raise exception 'payment_invalid';
  end if;
  return query
    select e.id, e.kind, k.id, o.id, o.public_code, o.number, o.status, k.customer_name, k.customer_email,
           k.total_cents, k.currency::text, r.id, case when r.id is not null then public.receivable_received(r.id) end,
           k.state, e.created_at
      from public.payment_exceptions e
      join public.payment_sessions ps on ps.id = e.session_id
      join public.shop_checkouts k on k.id = ps.checkout_id
      join public.orders o on o.checkout_id = k.id
      left join public.receivables r on r.order_id = o.id
     where e.state = 'open' and e.kind in ('late_payment', 'amount_mismatch', 'currency_mismatch', 'settle_failed')
     order by e.created_at desc
     limit p_limit;
end $$;
revoke all on function public.shop_checkout_review_list(int) from public, anon;
grant execute on function public.shop_checkout_review_list(int) to authenticated;

create function public.shop_orders_unpaid_scrub(p_limit int default 200, p_older_than interval default '90 days')
returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  r record;
  n int := 0;
begin
  if p_limit is null or p_limit not between 1 and 5000 or p_older_than is null or p_older_than < interval '1 day' then
    raise exception 'checkout_sweep_invalid';
  end if;
  for r in
    select o.id from public.orders o
     where o.status in ('expired', 'failed') and o.checkout_id is not null and o.confirmed_at is null
       and o.cancelled_at < now() - p_older_than
       and (o.delivery_address is not null or o.notes is not null)
       and not exists (
         select 1 from public.payment_exceptions e join public.payment_sessions ps on ps.id = e.session_id
          where ps.checkout_id = o.checkout_id and e.state = 'open')
       and not exists (
         select 1 from public.receivables rc where rc.order_id = o.id and public.receivable_received(rc.id) <> 0)
     order by o.cancelled_at limit p_limit
     for update of o skip locked
  loop
    update public.orders set delivery_address = null, notes = null where id = r.id;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.shop_orders_unpaid_scrub(int, interval) from public, anon, authenticated;
grant execute on function public.shop_orders_unpaid_scrub(int, interval) to service_role;

create function public.orders_unpaid_terminal_guard() returns trigger
language plpgsql as $$
begin
  raise exception 'order_status_terminal';
end $$;
revoke all on function public.orders_unpaid_terminal_guard() from public, anon, authenticated, service_role;

create trigger orders_unpaid_terminal_guard_trg
  before update of status on public.orders
  for each row
  when (old.status in ('expired', 'failed') and new.status is distinct from old.status)
  execute function public.orders_unpaid_terminal_guard();
