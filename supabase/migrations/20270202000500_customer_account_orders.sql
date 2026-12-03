-- Customer account PR5 (CA-2, CA-3): own orders list, order detail, preferences. Existing migrations are untouched.
--   * Orders belong to an account only through the verified e-mail: an order is listed when a site checkout of that order has
--     lower(customer_email) = customer_accounts.email_norm (shop_checkouts_email_idx). No foreign key to orders or customers.
--   * Every function takes the session token hash and resolves the account in SQL; the app never passes an account id or e-mail.
--   * customer_order_get reuses shop_tracking_view(order), so the detail equals the /track view (no id, e-mail, address, cost, notes).
--     A foreign or unknown order number answers the same { status: 'not_found' }.
--   * customer_orders_list is keyset-paginated by (created_at desc, id desc); the cursor is 'UTC timestamp|order id'.
--   * customer_account_preferences_set updates the locale with optimistic locking on customer_accounts.version.
--   * Read functions do not extend the session; customer_session_get does that. Service role only, no new error codes.

create function public.customer_session_account(p_token_hash bytea) returns uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select a.id
    from public.customer_sessions v
    join public.customer_accounts a on a.id = v.account_id
   where p_token_hash is not null and octet_length(p_token_hash) = 32
     and v.token_hash = p_token_hash and v.revoked_at is null
     and v.idle_expires_at > now() and v.expires_at > now() and a.status = 'active'
$$;

create function public.customer_orders_list(p_token_hash bytea, p_cursor text, p_limit int) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  c_invalid constant jsonb := jsonb_build_object('status', 'invalid');
  v_account uuid := public.customer_session_account(p_token_hash);
  v_email text;
  v_ts timestamptz;
  v_id uuid;
  v_items jsonb;
  v_next text;
begin
  if v_account is null then
    return jsonb_build_object('status', 'none');
  end if;
  if p_limit is null or p_limit not between 1 and 20 then
    return c_invalid;
  end if;
  if p_cursor is not null then
    if p_cursor !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{6}\|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      return c_invalid;
    end if;
    v_ts := split_part(p_cursor, '|', 1)::timestamp at time zone 'UTC';
    v_id := split_part(p_cursor, '|', 2)::uuid;
  end if;
  select email_norm into v_email from public.customer_accounts where id = v_account;

  with page as (
    select o.id, o.number, o.status, o.created_at, t.currency::text as currency, t.current_cents,
           (select coalesce(sum(i.quantity - i.quantity_cancelled), 0)::int
              from public.order_items i where i.order_id = o.id) as item_count
      from public.orders o
      join public.order_totals t on t.order_id = o.id
     where exists (select 1 from public.shop_checkouts c
                    where c.order_id = o.id and lower(c.customer_email) = v_email)
       and (p_cursor is null or (o.created_at, o.id) < (v_ts, v_id))
     order by o.created_at desc, o.id desc
     limit p_limit + 1
  ), ranked as (
    select p.*, row_number() over (order by p.created_at desc, p.id desc) as rn, count(*) over () as total
      from page p
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'number', r.number,
           'status', r.status,
           'createdAt', r.created_at,
           'currency', r.currency,
           'totalCents', r.current_cents,
           'itemCount', r.item_count) order by r.rn) filter (where r.rn <= p_limit), '[]'::jsonb),
         max(case when r.rn = p_limit and r.total > p_limit
                  then to_char(r.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US') || '|' || r.id::text end)
    into v_items, v_next
    from ranked r;

  return jsonb_build_object('status', 'ok', 'items', v_items, 'next', v_next);
end $$;

create function public.customer_order_get(p_token_hash bytea, p_number text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  c_not_found constant jsonb := jsonb_build_object('status', 'not_found');
  v_account uuid := public.customer_session_account(p_token_hash);
  v_ref text := upper(btrim(coalesce(p_number, '')));
  v_email text;
  v_order uuid;
begin
  if v_account is null then
    return jsonb_build_object('status', 'none');
  end if;
  if char_length(v_ref) not between 1 and 40 then
    return c_not_found;
  end if;
  select email_norm into v_email from public.customer_accounts where id = v_account;
  select o.id into v_order
    from public.orders o
   where o.number = v_ref
     and exists (select 1 from public.shop_checkouts c
                  where c.order_id = o.id and lower(c.customer_email) = v_email)
   limit 1;
  if v_order is null then
    return c_not_found;
  end if;
  return jsonb_build_object('status', 'ok', 'order', public.shop_tracking_view(v_order));
end $$;

create function public.customer_account_preferences_set(p_token_hash bytea, p_locale text, p_version int) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_account uuid := public.customer_session_account(p_token_hash);
  a public.customer_accounts;
begin
  if v_account is null then
    return jsonb_build_object('status', 'none');
  end if;
  if p_locale is null or p_locale !~ '^[a-z]{2}(-[A-Z]{2})?$' or p_version is null or p_version < 1 then
    return jsonb_build_object('status', 'invalid');
  end if;
  select * into a from public.customer_accounts where id = v_account for update;
  if not found then
    return jsonb_build_object('status', 'none');
  end if;
  if a.version <> p_version then
    return jsonb_build_object('status', 'conflict', 'version', a.version);
  end if;
  update public.customer_accounts set locale = p_locale, version = version + 1 where id = a.id;
  return jsonb_build_object('status', 'ok', 'version', a.version + 1);
end $$;

revoke all on function public.customer_session_account(bytea) from public, anon, authenticated, service_role;
revoke all on function public.customer_orders_list(bytea, text, int) from public, anon, authenticated;
revoke all on function public.customer_order_get(bytea, text) from public, anon, authenticated;
revoke all on function public.customer_account_preferences_set(bytea, text, int) from public, anon, authenticated;
grant execute on function public.customer_orders_list(bytea, text, int) to service_role;
grant execute on function public.customer_order_get(bytea, text) to service_role;
grant execute on function public.customer_account_preferences_set(bytea, text, int) to service_role;
