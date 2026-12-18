create function public.shop_unpaid_phase(
  p_checkout_state text, p_order_status text, p_expires_at timestamptz, p_review boolean
) returns text
language sql stable set search_path = public, pg_temp as $$
  select case
    when p_checkout_state = 'paid' then 'paid'
    when p_checkout_state = 'review' or p_review then 'review'
    when p_checkout_state = 'processing' then 'processing'
    when p_order_status = 'failed' or p_checkout_state = 'failed' then 'failed'
    when p_order_status = 'expired' or p_checkout_state = 'expired' or p_expires_at <= now() then 'expired'
    else 'awaiting'
  end
$$;

create function public.shop_checkout_review_open(p_checkout uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.payment_exceptions e
      join public.payment_sessions s on s.id = e.session_id
     where s.checkout_id = p_checkout and e.state = 'open'
       and e.kind in ('late_payment', 'amount_mismatch', 'currency_mismatch', 'settle_failed'))
$$;

create function public.shop_owned_summary(c public.shop_checkouts, o public.orders) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  c_restart_minutes constant int := 31;
  v_phase text := public.shop_unpaid_phase(c.state, o.status, c.expires_at, public.shop_checkout_review_open(c.id));
  v_can_pay boolean;
begin
  v_can_pay := v_phase = 'awaiting' and c.state in ('created', 'awaiting_payment') and o.status = 'awaiting_payment'
               and c.expires_at > now() + make_interval(mins => c_restart_minutes);
  return jsonb_build_object(
    'checkoutId', c.id,
    'publicCode', o.public_code,
    'phase', v_phase,
    'currency', c.currency::text,
    'subtotalCents', c.subtotal_cents,
    'shippingCents', c.shipping_cents,
    'totalCents', c.total_cents,
    'createdAt', c.created_at,
    'expiresAt', c.expires_at,
    'closedAt', o.cancelled_at,
    'canPay', v_can_pay,
    'restartRequired', v_phase = 'awaiting' and not v_can_pay);
end $$;

create function public.shop_checkout_owned_get(p_session_hash bytea, p_checkout uuid default null, p_code text default null)
returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  c_not_found constant jsonb := jsonb_build_object('status', 'not_found');
  v_account uuid := public.customer_session_account(p_session_hash);
  v_code text := public.order_public_code_norm(p_code);
  c public.shop_checkouts;
  o public.orders;
begin
  if v_account is null then
    return jsonb_build_object('status', 'none');
  end if;
  if (p_checkout is null) = (p_code is null) then
    return c_not_found;
  end if;
  select k.* into c
    from public.shop_checkouts k
    join public.orders x on x.checkout_id = k.id
   where k.account_id = v_account
     and ((p_checkout is not null and k.id = p_checkout) or (p_code is not null and x.public_code = v_code));
  if not found then
    return c_not_found;
  end if;
  select * into o from public.orders where checkout_id = c.id;
  return jsonb_build_object('status', 'ok', 'checkout', public.shop_owned_summary(c, o));
end $$;

create function public.shop_checkout_resume_load(p_session_hash bytea, p_checkout uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_account uuid := public.customer_session_account(p_session_hash);
begin
  if v_account is null then
    return jsonb_build_object('status', 'none');
  end if;
  if p_checkout is null or not exists (
       select 1 from public.shop_checkouts k
         join public.orders x on x.checkout_id = k.id
        where k.id = p_checkout and k.account_id = v_account) then
    return jsonb_build_object('status', 'not_found');
  end if;
  return public.shop_checkout_view(p_checkout);
end $$;

create function public.shop_checkout_session_renew(p_session_hash bytea, p_checkout uuid, p_expected_session uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_restart_minutes constant int := 31;
  v_account uuid := public.customer_session_account(p_session_hash);
  c public.shop_checkouts;
  o public.orders;
  s public.payment_sessions;
  v_new uuid;
  v_latest uuid;
  v_count int;
  v_methods text[];
begin
  if v_account is null then
    return jsonb_build_object('status', 'none');
  end if;
  if p_checkout is null or p_expected_session is null then
    return jsonb_build_object('status', 'not_found');
  end if;
  select * into c from public.shop_checkouts where id = p_checkout and account_id = v_account for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  select * into s from public.payment_sessions
   where checkout_id = c.id and kind = 'checkout' and state in ('created', 'open', 'processing')
   order by created_at desc, id desc limit 1 for update;
  select * into o from public.orders where checkout_id = c.id for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  if o.status <> 'awaiting_payment' or c.state not in ('created', 'awaiting_payment') then
    return jsonb_build_object('status', 'unavailable', 'reason', 'closed');
  end if;
  if c.expires_at <= now() then
    return jsonb_build_object('status', 'unavailable', 'reason', 'expired');
  end if;
  if public.shop_checkout_review_open(c.id) then
    return jsonb_build_object('status', 'unavailable', 'reason', 'closed');
  end if;
  if public.shop_catalog_gate(c.market_id) is not null then
    return jsonb_build_object('status', 'unavailable', 'reason', 'store_unavailable');
  end if;
  if c.expires_at < now() + make_interval(mins => c_restart_minutes) then
    return jsonb_build_object('status', 'unavailable', 'reason', 'restart_required');
  end if;
  select p.id into v_latest from public.payment_sessions p
   where p.checkout_id = c.id and p.kind = 'checkout' order by p.created_at desc, p.id desc limit 1;
  if v_latest is distinct from p_expected_session then
    return public.shop_checkout_view(c.id);
  end if;
  if s.id is not null and s.state = 'processing' then
    return jsonb_build_object('status', 'unavailable', 'reason', 'in_progress');
  end if;
  if s.id is not null and s.state = 'created' and s.external_id is null then
    return public.shop_checkout_view(c.id);
  end if;

  if s.id is not null then
    update public.payment_sessions set state = 'expired' where id = s.id;
    v_methods := s.allowed_methods;
  else
    select p.allowed_methods into v_methods from public.payment_sessions p
     where p.checkout_id = c.id and p.kind = 'checkout' order by p.created_at desc, p.id desc limit 1;
  end if;
  select count(*) into v_count from public.payment_sessions where checkout_id = c.id and kind = 'checkout';
  insert into public.payment_sessions
    (provider, kind, checkout_id, amount_cents, currency, allowed_methods, expires_at, idempotency_key)
  values ('stripe', 'checkout', c.id, c.total_cents, c.currency, coalesce(v_methods, '{}'::text[]), c.expires_at,
          'checkout:' || c.id::text || ':' || v_count::text)
  returning id into v_new;
  if s.id is not null then
    update public.payment_sessions set superseded_by = v_new where id = s.id;
  end if;
  return public.shop_checkout_view(c.id);
end $$;

create function public.customer_unpaid_orders_list(p_session_hash bytea, p_limit int) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  c_window constant interval := interval '30 days';
  v_account uuid := public.customer_session_account(p_session_hash);
  v_items jsonb;
begin
  if v_account is null then
    return jsonb_build_object('status', 'none');
  end if;
  if p_limit is null or p_limit not between 1 and 50 then
    return jsonb_build_object('status', 'invalid');
  end if;
  select coalesce(jsonb_agg(public.shop_owned_summary(r.c, r.o) || jsonb_build_object(
           'itemCount', (select coalesce(sum(i.quantity - i.quantity_cancelled), 0)::int from public.order_items i where i.order_id = (r.o).id),
           'items', public.customer_order_lines((r.o).id, 6, false)) order by (r.c).created_at desc, (r.c).id desc), '[]'::jsonb)
    into v_items
    from (
      select k as c, x as o
        from public.shop_checkouts k
        join public.orders x on x.checkout_id = k.id
       where k.account_id = v_account
         and public.order_status_unpaid(x.status)
         and ((x.status = 'awaiting_payment' and k.expires_at > now()) or coalesce(x.cancelled_at, k.expires_at) > now() - c_window)
       order by k.created_at desc, k.id desc
       limit p_limit
    ) r;
  return jsonb_build_object('status', 'ok', 'items', v_items);
end $$;

create function public.customer_unpaid_order_get(p_session_hash bytea, p_code text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  c_window constant interval := interval '30 days';
  c_not_found constant jsonb := jsonb_build_object('status', 'not_found');
  v_account uuid := public.customer_session_account(p_session_hash);
  v_code text := public.order_public_code_norm(p_code);
  c public.shop_checkouts;
  o public.orders;
  v_summary jsonb;
begin
  if v_account is null then
    return jsonb_build_object('status', 'none');
  end if;
  if v_code is null then
    return c_not_found;
  end if;
  select k.* into c
    from public.shop_checkouts k
    join public.orders x on x.checkout_id = k.id
   where k.account_id = v_account and x.public_code = v_code;
  if not found then
    return c_not_found;
  end if;
  select * into o from public.orders where checkout_id = c.id;
  v_summary := public.shop_owned_summary(c, o);
  if v_summary ->> 'phase' = 'paid' then
    return jsonb_build_object('status', 'paid', 'publicCode', o.public_code);
  end if;
  if not public.order_status_unpaid(o.status)
     or not ((o.status = 'awaiting_payment' and c.expires_at > now()) or coalesce(o.cancelled_at, c.expires_at) > now() - c_window) then
    return c_not_found;
  end if;
  return jsonb_build_object('status', 'ok', 'order', v_summary || jsonb_build_object(
    'shipToName', nullif(btrim(coalesce(o.delivery_address ->> 'recipient', o.delivery_address ->> 'name', '')), ''),
    'itemCount', (select coalesce(sum(i.quantity - i.quantity_cancelled), 0)::int from public.order_items i where i.order_id = o.id),
    'lines', public.customer_order_lines(o.id, 100, true)));
end $$;

create function public.shop_checkout_status(p_session_hash bytea, p_checkout uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  c_window constant interval := interval '30 days';
  v_account uuid := public.customer_session_account(p_session_hash);
  c public.shop_checkouts;
  v_status text;
begin
  if v_account is null then
    return jsonb_build_object('status', 'none');
  end if;
  if p_checkout is null then
    return jsonb_build_object('status', 'not_found');
  end if;
  select * into c from public.shop_checkouts k
   where k.account_id = v_account and k.created_at > now() - c_window
     and k.id = p_checkout;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  select x.status into v_status from public.orders x where x.checkout_id = c.id;
  return jsonb_build_object(
    'status', 'ok',
    'checkoutId', c.id,
    'phase', public.shop_unpaid_phase(c.state, v_status, c.expires_at, public.shop_checkout_review_open(c.id)));
end $$;

revoke all on function public.shop_unpaid_phase(text, text, timestamptz, boolean) from public, anon, authenticated, service_role;
revoke all on function public.shop_checkout_review_open(uuid) from public, anon, authenticated, service_role;
revoke all on function public.shop_owned_summary(public.shop_checkouts, public.orders) from public, anon, authenticated, service_role;
revoke all on function public.shop_checkout_owned_get(bytea, uuid, text) from public, anon, authenticated;
revoke all on function public.shop_checkout_resume_load(bytea, uuid) from public, anon, authenticated;
revoke all on function public.shop_checkout_session_renew(bytea, uuid, uuid) from public, anon, authenticated;
revoke all on function public.customer_unpaid_orders_list(bytea, int) from public, anon, authenticated;
revoke all on function public.customer_unpaid_order_get(bytea, text) from public, anon, authenticated;
revoke all on function public.shop_checkout_status(bytea, uuid) from public, anon, authenticated;
grant execute on function public.shop_checkout_resume_load(bytea, uuid) to service_role;
grant execute on function public.shop_checkout_session_renew(bytea, uuid, uuid) to service_role;
grant execute on function public.customer_unpaid_orders_list(bytea, int) to service_role;
grant execute on function public.customer_unpaid_order_get(bytea, text) to service_role;
grant execute on function public.shop_checkout_status(bytea, uuid) to service_role;
