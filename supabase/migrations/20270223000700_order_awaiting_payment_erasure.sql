create function public.shop_checkout_pii_scrub(p_checkout uuid) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_done boolean := false;
begin
  perform set_config('app.checkout_scrub', '1', true);
  update public.shop_checkouts k
     set customer_email = 'redacted+' || k.id::text || '@invalid', customer_name = '-', customer_phone = null,
         client_ip_hash = null, ship_to = jsonb_build_object('country', k.ship_to ->> 'country'), scrubbed_at = now()
   where k.id = p_checkout and k.scrubbed_at is null and k.state in ('expired', 'failed') and k.paid_at is null;
  v_done := found;
  perform set_config('app.checkout_scrub', '0', true);
  return v_done;
end $$;
revoke all on function public.shop_checkout_pii_scrub(uuid) from public, anon, authenticated, service_role;

create or replace function public.shop_orders_unpaid_scrub(p_limit int default 200, p_older_than interval default '90 days')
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
    select o.id, o.checkout_id from public.orders o
     where o.status in ('expired', 'failed') and o.checkout_id is not null and o.confirmed_at is null
       and o.cancelled_at < now() - p_older_than
       and (o.delivery_address is not null or o.notes is not null
            or exists (select 1 from public.shop_checkouts k where k.id = o.checkout_id and k.scrubbed_at is null
                        and k.state in ('expired', 'failed') and k.paid_at is null))
       and not exists (
         select 1 from public.payment_exceptions e join public.payment_sessions ps on ps.id = e.session_id
          where ps.checkout_id = o.checkout_id and e.state = 'open')
       and not exists (
         select 1 from public.receivables rc where rc.order_id = o.id and public.receivable_received(rc.id) <> 0)
     order by o.cancelled_at limit p_limit
     for update of o skip locked
  loop
    update public.orders set delivery_address = null, notes = null where id = r.id;
    perform public.shop_checkout_pii_scrub(r.checkout_id);
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function public.customer_account_erase(p_token_hash bytea, p_email text, p_email_hmac bytea) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_invalid constant jsonb := jsonb_build_object('status', 'invalid');
  g jsonb;
  v_account uuid;
  v_email text;
  v_locale text;
  v_tomb uuid;
  r record;
  v_sqlstate text;
begin
  if p_token_hash is null or octet_length(p_token_hash) <> 32
     or p_email is null or p_email_hmac is null or octet_length(p_email_hmac) <> 32 then
    return c_invalid;
  end if;
  g := public.customer_session_guard(p_token_hash, true);
  if g ->> 'status' <> 'ok' then
    return case when g ->> 'status' = 'step_up_required' then g else c_invalid end;
  end if;
  v_account := (g ->> 'accountId')::uuid;
  v_email := g ->> 'email';
  if lower(btrim(p_email)) is distinct from v_email then
    return c_invalid;
  end if;
  select locale into v_locale from public.customer_accounts where id = v_account;

  delete from public.customer_login_codes where email_norm = v_email or new_email_norm = v_email;
  delete from public.customer_oauth_flows where account_id = v_account or google_email_norm = v_email;
  delete from public.customer_login_fail_log where email_norm = v_email;
  delete from public.shop_tracking_codes where email_norm = v_email;
  delete from public.shop_waitlist where email_norm = v_email;
  if to_regclass('public.newsletter_subscribers') is not null then
    if not exists (select 1 from information_schema.columns
                    where table_schema = 'public' and table_name = 'newsletter_subscribers' and column_name = 'email_norm') then
      raise exception 'newsletter_email_column_missing';
    end if;
    execute 'delete from public.newsletter_subscribers where email_norm = $1' using v_email;
  end if;
  for r in
    select o.id, o.checkout_id, o.status from public.orders o
      join public.shop_checkouts k on k.id = o.checkout_id
     where k.account_id = v_account and o.status in ('awaiting_payment', 'expired', 'failed') and o.confirmed_at is null
       and k.paid_at is null
       and not exists (
         select 1 from public.payment_exceptions e join public.payment_sessions ps on ps.id = e.session_id
          where ps.checkout_id = k.id and e.state = 'open')
       and not exists (
         select 1 from public.receivables rc where rc.order_id = o.id and public.receivable_received(rc.id) <> 0)
     order by o.created_at
       for update of o skip locked
  loop
    begin
      if r.status = 'awaiting_payment' then
        perform public.shop_checkout_expire_one(r.checkout_id);
      end if;
      update public.orders set delivery_address = null, notes = null
       where id = r.id and status in ('expired', 'failed');
      perform public.shop_checkout_pii_scrub(r.checkout_id);
    exception when others then
      get stacked diagnostics v_sqlstate = returned_sqlstate;
      if v_sqlstate like '40%' or v_sqlstate = '55P03' then
        raise;
      end if;
    end;
  end loop;
  delete from public.customer_accounts where id = v_account;

  update public.jobs
     set payload = '{}'::jsonb, payload_redacted_at = now(), updated_at = now()
   where kind = 'email.send' and payload_redacted_at is null
     and payload ->> 'template' in ('account_code', 'account_security_notice', 'tracking_code')
     and lower(payload ->> 'to') = v_email;

  insert into public.customer_account_erasures (email_hmac) values (p_email_hmac) returning id into v_tomb;
  perform public.shop_email_enqueue('account_erased:' || gen_random_uuid()::text, jsonb_build_object(
    'template', 'account_security_notice',
    'to', v_email,
    'locale', coalesce(v_locale, 'pt'),
    'event', 'account_erased',
    'expiresAt', to_char((now() + interval '24 hours') at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')));
  return jsonb_build_object('status', 'ok');
end $$;

create or replace function public.shop_checkout_review_list(p_limit int default 50) returns table (
  exception_id uuid, kind text, checkout_id uuid, order_id uuid, order_code text, order_number text, order_status text,
  buyer_name text, buyer_email text, total_cents bigint, currency text, receivable_id uuid, received_cents bigint,
  checkout_state text, opened_at timestamptz)
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_pii boolean := public.has_action('orders.resolve_awaiting');
begin
  if not (v_pii or public.has_action('orders.view_awaiting')) then
    raise exception 'forbidden';
  end if;
  if p_limit is null or p_limit not between 1 and 200 then
    raise exception 'payment_invalid';
  end if;
  return query
    select e.id, e.kind, k.id, o.id, o.public_code, o.number, o.status,
           case when v_pii then k.customer_name end, case when v_pii then k.customer_email end,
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
