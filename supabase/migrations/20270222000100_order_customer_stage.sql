-- Customer-facing order stages (payment -> awaiting production -> in production -> printed -> shipped -> delivered), derived from the print-on-demand attempts
-- and the order status, plus a "production started" e-mail.
--   * order_customer_stage(order): internal. cancelled/completed win. Otherwise the slowest live pod_orders attempt decides (pending = awaiting_production;
--     submitting/submitted/accepted = in_production; printed; shipped; delivered); with no live attempt the order status decides (confirmed = awaiting_production,
--     in_progress = in_production, ready = printed, delivering = shipped). Only failed attempts and nothing live = issue. A partial shipment (order delivering) never
--     shows a stage earlier than shipped. Read only; orders.status and pod_orders are not touched.
--   * customer_orders_list and shop_tracking_view (hence customer_order_get): recreated unchanged except for the new "stage" key next to "status".
--   * pod_milestone_email: also handles 'in_production' (template production_notice, dedupe 'production_notice:<order id>', once per order even with several
--     attempts or a resend). Trigger pod_orders_production_email_trg fires after state really changes to submitted or accepted.
-- create or replace keeps the existing ACLs.

create function public.order_customer_stage(p_order uuid) returns text
language sql stable security definer set search_path = public, pg_temp as $$
  with o as (select status from public.orders where id = p_order),
  live as (
    select min(case p.state
                 when 'pending' then 0
                 when 'submitting' then 1
                 when 'submitted' then 1
                 when 'accepted' then 1
                 when 'printed' then 2
                 when 'shipped' then 3
                 when 'delivered' then 4
               end) as rank
      from public.pod_orders p
     where p.order_id = p_order and p.state in ('pending', 'submitting', 'submitted', 'accepted', 'printed', 'shipped', 'delivered')
  ), failed as (
    select exists (select 1 from public.pod_orders p where p.order_id = p_order and p.state = 'failed') as any_failed
  ), base as (
    select case o.status
             when 'delivering' then 3
             when 'ready' then 2
             when 'in_progress' then 1
             else 0
           end as rank
      from o
  )
  select case
           when (select status from o) = 'cancelled' then 'cancelled'
           when (select status from o) = 'completed' then 'delivered'
           when (select rank from live) is null and (select any_failed from failed) and (select rank from base) = 0 then 'issue'
           else (array['awaiting_production', 'in_production', 'printed', 'shipped', 'delivered'])[
                  1 + greatest(coalesce((select rank from live), 0), (select rank from base))]
         end
$$;
revoke all on function public.order_customer_stage(uuid) from public, anon, authenticated, service_role;

create or replace function public.customer_orders_list(p_token_hash bytea, p_cursor text, p_limit int) returns jsonb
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
    select o.id, o.public_code, o.status, public.order_customer_stage(o.id) as stage, o.created_at, t.currency::text as currency, t.current_cents,
           nullif(btrim(coalesce(o.delivery_address ->> 'recipient', o.delivery_address ->> 'name', '')), '') as ship_to_name,
           (select coalesce(sum(i.quantity - i.quantity_cancelled), 0)::int
              from public.order_items i where i.order_id = o.id) as item_count
      from public.orders o
      join public.order_totals t on t.order_id = o.id
     where exists (select 1 from public.shop_checkouts c
                    where c.order_id = o.id and (c.account_id = v_account or (c.account_id is null and lower(c.customer_email) = v_email)))
       and (p_cursor is null or (o.created_at, o.id) < (v_ts, v_id))
     order by o.created_at desc, o.id desc
     limit p_limit + 1
  ), ranked as (
    select p.*, row_number() over (order by p.created_at desc, p.id desc) as rn, count(*) over () as total
      from page p
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'code', r.public_code,
           'status', r.status,
           'stage', r.stage,
           'createdAt', r.created_at,
           'currency', r.currency,
           'totalCents', r.current_cents,
           'itemCount', r.item_count,
           'shipToName', r.ship_to_name,
           'items', public.customer_order_lines(r.id, 6, false)) order by r.rn) filter (where r.rn <= p_limit), '[]'::jsonb),
         max(case when r.rn = p_limit and r.total > p_limit
                  then to_char(r.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US') || '|' || r.id::text end)
    into v_items, v_next
    from ranked r;

  return jsonb_build_object('status', 'ok', 'items', v_items, 'next', v_next);
end $$;

create or replace function public.shop_tracking_view(p_order uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'code', o.public_code,
    'status', o.status,
    'stage', public.order_customer_stage(o.id),
    'createdAt', o.created_at,
    'confirmedAt', o.confirmed_at,
    'completedAt', o.completed_at,
    'cancelledAt', o.cancelled_at,
    'deliveryMethod', o.delivery_method,
    'currency', t.currency::text,
    'etaMinDays', (select c.eta_min_days from public.shop_checkouts c where c.order_id = o.id order by c.created_at limit 1),
    'etaMaxDays', (select c.eta_max_days from public.shop_checkouts c where c.order_id = o.id order by c.created_at limit 1),
    'chargesCents', t.charges_cents,
    'totalCents', t.current_cents,
    'lines', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'name', i.product_name,
               'quantity', i.quantity - i.quantity_cancelled,
               'lineCents', round((i.quantity - i.quantity_cancelled)::numeric * (i.quantity * i.unit_price_cents - i.discount_cents) / i.quantity)::bigint
             ) order by i.line_no), '[]'::jsonb)
        from public.order_items i
       where i.order_id = o.id and i.quantity > i.quantity_cancelled
    )
  )
  from public.orders o
  join public.order_totals t on t.order_id = o.id
  where o.id = p_order
$$;

create or replace function public.shop_tracking_request(p_order_ref text, p_email text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$


create or replace function public.pod_milestone_email(p_pod uuid, p_state text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_order uuid;
  v_number text;
  v_email text;
  v_locale text;
begin
  if p_pod is null or p_state is null or p_state <> all (array['delivered', 'in_production']) then
    return;
  end if;
  select o.id, o.public_code,
         coalesce(
           (select c.customer_email from public.shop_checkouts c where c.order_id = o.id order by c.created_at desc limit 1),
           (select cu.email from public.customers cu where cu.id = o.customer_id)),
         coalesce(
           (select c.locale from public.shop_checkouts c where c.order_id = o.id order by c.created_at desc limit 1),
           'pt')
    into v_order, v_number, v_email, v_locale
    from public.pod_orders p
    join public.orders o on o.id = p.order_id
   where p.id = p_pod and o.status <> 'cancelled';
  v_email := lower(btrim(coalesce(v_email, '')));
  if v_number is null or char_length(v_email) > 254 or v_email !~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    return;
  end if;
  if p_state = 'in_production' then
    perform public.shop_email_enqueue('production_notice:' || v_order::text, jsonb_build_object(
      'template', 'production_notice',
      'to', v_email,
      'locale', v_locale,
      'orderCode', v_number));
  else
    perform public.shop_email_enqueue('pod_milestone:' || p_pod::text || ':' || p_state, jsonb_build_object(
      'template', 'delivery_notice',
      'to', v_email,
      'locale', v_locale,
      'orderCode', v_number));
  end if;
exception when others then
  raise warning 'pod_milestone_email_failed %', sqlstate;
end $$;

create function public.pod_orders_production_email() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.pod_milestone_email(new.id, 'in_production');
  return null;
end $$;
revoke all on function public.pod_orders_production_email() from public, anon, authenticated, service_role;

create trigger pod_orders_production_email_trg
  after update of state on public.pod_orders
  for each row
  when (new.state in ('submitted', 'accepted') and old.state is distinct from new.state)
  execute function public.pod_orders_production_email();
