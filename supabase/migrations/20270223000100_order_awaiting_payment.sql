alter table public.orders drop constraint orders_status_check;
alter table public.orders add constraint orders_status_check
  check (status in ('draft', 'confirmed', 'in_progress', 'ready', 'delivering', 'completed', 'cancelled', 'awaiting_payment', 'expired', 'failed'));

create function public.order_status_unpaid(p_status text) returns boolean
language sql immutable parallel safe as $$
  select p_status in ('awaiting_payment', 'expired', 'failed')
$$;
revoke all on function public.order_status_unpaid(text) from public, anon;
grant execute on function public.order_status_unpaid(text) to authenticated, service_role;

alter table public.orders alter column number drop not null;
alter table public.orders add constraint orders_number_required
  check (number is not null or confirmed_at is null);

create or replace view public.order_cost_summary as
  select o.id as order_id, o.number, o.status, cu.name as customer_name,
         sum(c.estimated_cents)::bigint as estimated_cents,
         bool_or(c.estimated_cents is null) as estimate_incomplete,
         sum(c.actual_cents)::bigint as actual_cents,
         sum(case when c.closed then c.actual_cents
                  when c.estimated_cents is not null then greatest(c.estimated_cents, c.actual_cents)
                  when c.quality = 'partial' then c.actual_cents end)::bigint as effective_cents,
         count(*)::int as lines,
         count(*) filter (where c.closed)::int as closed_lines,
         case when bool_and(c.closed) then 'actual'
              when bool_or(c.quality = 'missing') then 'missing'
              when bool_or(c.quality = 'partial' or c.closed) then 'partial'
              else 'estimated' end as quality
    from public.orders o
    join public.order_item_costs_calc c on c.order_id = o.id
    left join public.customers cu on cu.id = o.customer_id
   where o.status <> 'draft' and not public.order_status_unpaid(o.status) and public.has_action('costs.view')
   group by o.id, o.number, o.status, cu.name;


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
       and not public.order_status_unpaid(o.status)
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

create or replace function public.customer_order_get(p_token_hash bytea, p_number text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  c_not_found constant jsonb := jsonb_build_object('status', 'not_found');
  v_account uuid := public.customer_session_account(p_token_hash);
  v_ref text := upper(btrim(coalesce(p_number, '')));
  v_code text := public.order_public_code_norm(p_number);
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
   where (o.public_code = v_code or o.number = v_ref)
     and not public.order_status_unpaid(o.status)
     and exists (select 1 from public.shop_checkouts c
                  where c.order_id = o.id and (c.account_id = v_account or (c.account_id is null and lower(c.customer_email) = v_email)))
   limit 1;
  if v_order is null then
    return c_not_found;
  end if;
  return jsonb_build_object('status', 'ok', 'order', public.customer_order_view(v_order));
end $$;

create or replace function public.customer_order_reorder_lines(p_token_hash bytea, p_number text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  c_not_found constant jsonb := jsonb_build_object('status', 'not_found');
  v_account uuid := public.customer_session_account(p_token_hash);
  v_ref text := upper(btrim(coalesce(p_number, '')));
  v_code text := public.order_public_code_norm(p_number);
  v_email text;
  v_order uuid;
  v_market uuid;
  v_lines jsonb;
begin
  if v_account is null then
    return jsonb_build_object('status', 'none');
  end if;
  if char_length(v_ref) not between 1 and 40 then
    return c_not_found;
  end if;
  select email_norm into v_email from public.customer_accounts where id = v_account;
  select o.id, c.market_id into v_order, v_market
    from public.orders o
    join public.shop_checkouts c on c.order_id = o.id
   where (o.public_code = v_code or o.number = v_ref)
     and not public.order_status_unpaid(o.status)
     and (c.account_id = v_account or (c.account_id is null and lower(c.customer_email) = v_email))
   limit 1;
  if v_order is null then
    return c_not_found;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
           'variantId', l.variant_id,
           'name', l.name,
           'quantity', l.quantity) order by l.first_line), '[]'::jsonb)
    into v_lines
    from (
      select i.variant_id, min(i.product_name) as name,
             sum(i.quantity - i.quantity_cancelled)::int as quantity, min(i.line_no) as first_line
        from public.order_items i
       where i.order_id = v_order and i.offer = 'authorial' and i.quantity > i.quantity_cancelled
       group by i.variant_id
    ) l;
  return jsonb_build_object(
    'status', 'ok',
    'marketId', v_market,
    'marketOpen', public.shop_catalog_gate(v_market) is null,
    'lines', v_lines);
end $$;

create or replace function public.customer_cancel_order_of(p_token_hash bytea, p_number text) returns uuid
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_account uuid := public.customer_session_account(p_token_hash);
  v_ref text := upper(btrim(coalesce(p_number, '')));
  v_code text := public.order_public_code_norm(p_number);
  v_email text;
  v_order uuid;
begin
  if v_account is null or char_length(v_ref) not between 1 and 40 then
    return null;
  end if;
  select email_norm into v_email from public.customer_accounts where id = v_account;
  select o.id into v_order from public.orders o
   where (o.public_code = v_code or o.number = v_ref)
     and not public.order_status_unpaid(o.status)
     and exists (select 1 from public.shop_checkouts c where c.order_id = o.id and (c.account_id = v_account or (c.account_id is null and lower(c.customer_email) = v_email)))
   limit 1;
  return v_order;
end $$;

create or replace function public.customer_invoices_list(p_token_hash bytea, p_number text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  c_empty constant jsonb := jsonb_build_object('status', 'ok', 'items', '[]'::jsonb);
  v_enabled boolean := coalesce((select s.customer_invoices_enabled from public.shop_settings s limit 1), false);
  v_account uuid;
  v_ref text := upper(btrim(coalesce(p_number, '')));
  v_code text := public.order_public_code_norm(p_number);
  v_email text;
  v_order uuid;
  v_items jsonb;
begin
  if not v_enabled then
    return c_empty;
  end if;
  v_account := public.customer_session_account(p_token_hash);
  if v_account is null then
    return jsonb_build_object('status', 'none');
  end if;
  if char_length(v_ref) not between 1 and 40 then
    return c_empty;
  end if;
  select email_norm into v_email from public.customer_accounts where id = v_account;
  select o.id into v_order
    from public.orders o
   where (o.public_code = v_code or o.number = v_ref)
     and not public.order_status_unpaid(o.status)
     and exists (select 1 from public.shop_checkouts c
                  where c.order_id = o.id and (c.account_id = v_account or (c.account_id is null and lower(c.customer_email) = v_email)))
   limit 1;
  if v_order is null then
    return c_empty;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', i.id,
           'kind', i.kind,
           'series', i.series,
           'number', i.number,
           'issuedAt', i.issued_at) order by i.issued_at, i.created_at, i.id), '[]'::jsonb)
    into v_items
    from public.shop_invoices i
    join public.order_attachments a on a.id = i.document_attachment_id and a.order_id = i.order_id
   where i.order_id = v_order
     and i.voided_at is null
     and a.status = 'active'
     and a.source = 'team'
     and a.mime = 'application/pdf';

  return jsonb_build_object('status', 'ok', 'items', v_items);
end $$;

create or replace function public.customer_invoice_document(p_token_hash bytea, p_number text, p_document uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  c_not_found constant jsonb := jsonb_build_object('status', 'not_found');
  v_enabled boolean := coalesce((select s.customer_invoices_enabled from public.shop_settings s limit 1), false);
  v_account uuid;
  v_ref text := upper(btrim(coalesce(p_number, '')));
  v_code text := public.order_public_code_norm(p_number);
  v_email text;
  v_order uuid;
  v_key text;
begin
  if not v_enabled then
    return c_not_found;
  end if;
  v_account := public.customer_session_account(p_token_hash);
  if v_account is null then
    return jsonb_build_object('status', 'none');
  end if;
  if p_document is null or char_length(v_ref) not between 1 and 40 then
    return c_not_found;
  end if;
  select email_norm into v_email from public.customer_accounts where id = v_account;
  select o.id into v_order
    from public.orders o
   where (o.public_code = v_code or o.number = v_ref)
     and not public.order_status_unpaid(o.status)
     and exists (select 1 from public.shop_checkouts c
                  where c.order_id = o.id and (c.account_id = v_account or (c.account_id is null and lower(c.customer_email) = v_email)))
   limit 1;
  if v_order is null then
    return c_not_found;
  end if;

  select a.storage_key into v_key
    from public.shop_invoices i
    join public.order_attachments a on a.id = i.document_attachment_id and a.order_id = i.order_id
   where i.id = p_document
     and i.order_id = v_order
     and i.voided_at is null
     and a.status = 'active'
     and a.source = 'team'
     and a.mime = 'application/pdf';
  if v_key is null then
    return c_not_found;
  end if;
  return jsonb_build_object('status', 'ok', 'path', v_key);
end $$;

create or replace function public.shop_tracking_order(p_order_ref text, p_email text) returns uuid
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_ref text := public.order_public_code_norm(p_order_ref);
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_order uuid;
begin
  if v_ref is null or char_length(v_email) not between 3 and 254 or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+$' then
    return null;
  end if;
  select o.id into v_order
    from public.orders o
    join public.shop_checkouts c on c.order_id = o.id
   where o.public_code = v_ref and lower(c.customer_email) = v_email
     and not public.order_status_unpaid(o.status)
   limit 1;
  return v_order;
end $$;

create or replace function public.customer_custom_orders_list(p_token_hash bytea) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  c_limit constant int := 50;
  v_account uuid := public.customer_session_account(p_token_hash);
  v_email text;
  v_items jsonb;
begin
  if v_account is null then
    return jsonb_build_object('status', 'none');
  end if;
  select email_norm into v_email from public.customer_accounts where id = v_account;
  if v_email is null then
    return jsonb_build_object('status', 'none');
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'code', p.public_code,
           'status', p.status,
           'createdAt', p.created_at,
           'dueDate', p.due_date,
           'awaitingApproval', p.awaiting_approval,
           'hasPortalLink', p.has_link) order by p.created_at desc, p.id desc), '[]'::jsonb)
    into v_items
    from (
      select o.id, o.public_code, o.status, o.created_at, o.due_date,
             (o.status in ('confirmed', 'in_progress', 'ready')
              and exists (select 1 from public.order_items i
                           where i.order_id = o.id and i.quantity > i.quantity_cancelled
                             and i.stage = 'approval'
                             and exists (select 1 from public.order_art_versions x
                                          where x.item_id = i.id and x.state = 'awaiting'))) as awaiting_approval,
             (exists (select 1 from public.order_portal_links l
                       where l.order_id = o.id and l.status = 'active'
                         and (l.expires_at is null or l.expires_at > now()))
              and not (o.status = 'completed' and o.completed_at is not null
                       and o.completed_at + interval '30 days' <= now())
              and not (o.status = 'cancelled' and o.cancelled_at is not null
                       and o.cancelled_at + interval '30 days' <= now())) as has_link
        from public.orders o
        join public.customers c on c.id = o.customer_id
       where c.status = 'active' and c.email_norm = v_email
         and o.status <> 'draft'
         and not public.order_status_unpaid(o.status)
         and (exists (select 1 from public.order_items i
                       where i.order_id = o.id and i.offer = 'custom' and i.quantity > i.quantity_cancelled)
              or exists (select 1 from public.site_custom_requests x where x.order_id = o.id))
         and not exists (select 1 from public.shop_checkouts k where k.order_id = o.id)
       order by o.created_at desc, o.id desc
       limit c_limit
    ) p;

  return jsonb_build_object('status', 'ok', 'items', v_items);
end $$;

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
   where p.id = p_pod and o.status <> 'cancelled' and not public.order_status_unpaid(o.status);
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

create or replace function public.customer_support_create(
  p_token_hash bytea, p_category text, p_request_kind text, p_order_number text, p_subject text, p_body text, p_attachments jsonb
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_invalid constant jsonb := jsonb_build_object('status', 'invalid');
  v_account uuid := public.customer_session_account(p_token_hash);
  v_category text := btrim(coalesce(p_category, ''));
  v_kind text := nullif(btrim(coalesce(p_request_kind, '')), '');
  v_ref text := nullif(upper(btrim(coalesce(p_order_number, ''))), '');
  v_code text := public.order_public_code_norm(p_order_number);
  v_subject text := btrim(coalesce(p_subject, ''));
  v_body text := btrim(replace(replace(coalesce(p_body, ''), E'\r\n', E'\n'), E'\r', E'\n'));
  v_email text;
  v_locale text;
  v_order text;
  v_ticket uuid;
  v_number bigint;
  v_message uuid;
begin
  if v_account is null then
    return jsonb_build_object('status', 'none');
  end if;
  if v_category not in ('order', 'data_request', 'other')
     or (v_category = 'data_request') <> (v_kind is not null)
     or (v_kind is not null and v_kind not in ('access', 'erasure', 'rectification', 'other'))
     or char_length(v_subject) not between 3 and 120 or v_subject ~ '[[:cntrl:]]' or v_subject ~ '[\u200B-\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]'
     or char_length(v_body) not between 1 and 4000 or translate(v_body, E'\n\t', '') ~ '[[:cntrl:]]'
     or not public.support_attachments_valid(p_attachments) then
    return c_invalid;
  end if;
  select email_norm, locale into v_email, v_locale from public.customer_accounts where id = v_account for update;
  if v_email is null then
    return jsonb_build_object('status', 'none');
  end if;
  if (select count(*) from public.support_tickets where account_id = v_account and status <> 'closed') >= 5 then
    return jsonb_build_object('status', 'limit');
  end if;
  if jsonb_typeof(p_attachments) = 'array' and jsonb_array_length(p_attachments) > 0
     and (select count(*) from public.support_ticket_attachments a join public.support_tickets x on x.id = a.ticket_id
           where x.account_id = v_account) + jsonb_array_length(p_attachments) > 100 then
    return jsonb_build_object('status', 'attachment_limit');
  end if;
  if v_ref is not null then
    if char_length(v_ref) > 40 then
      return jsonb_build_object('status', 'not_found');
    end if;
    select o.number into v_order
      from public.orders o
     where (o.public_code = v_code or o.number = v_ref)
       and not public.order_status_unpaid(o.status)
       and exists (select 1 from public.shop_checkouts c
                    where c.order_id = o.id and (c.account_id = v_account or (c.account_id is null and lower(c.customer_email) = v_email)))
     limit 1;
    if v_order is null then
      return jsonb_build_object('status', 'not_found');
    end if;
  end if;
  begin
    insert into public.support_tickets (account_id, category, request_kind, order_number, subject, locale)
    values (v_account, v_category, v_kind, v_order, v_subject, coalesce(v_locale, 'pt'))
    returning id, number into v_ticket, v_number;
    insert into public.support_messages (ticket_id, author_kind, body)
    values (v_ticket, 'customer', v_body) returning id into v_message;
    perform public.support_attachments_add(v_ticket, v_message, p_attachments);
    insert into public.support_ticket_events (ticket_id, kind) values (v_ticket, 'created');
  exception
    when unique_violation or check_violation then
      return c_invalid;
  end;
  perform public.support_notify_received(v_ticket);
  return jsonb_build_object('status', 'ok', 'number', v_number);
end $$;

create or replace function public.customer_order_receipt_ref(p_token_hash bytea, p_number text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  c_not_found constant jsonb := jsonb_build_object('status', 'not_found');
  v_account uuid;
  v_ref text := upper(btrim(coalesce(p_number, '')));
  v_code text := public.order_public_code_norm(p_number);
  v_email text;
  v_order uuid;
  v_payment text;
begin
  v_account := public.customer_session_account(p_token_hash);
  if v_account is null then
    return jsonb_build_object('status', 'none');
  end if;
  if char_length(v_ref) not between 1 and 40 then
    return c_not_found;
  end if;
  select email_norm into v_email from public.customer_accounts where id = v_account;
  select o.id into v_order
    from public.orders o
   where (o.public_code = v_code or o.number = v_ref)
     and not public.order_status_unpaid(o.status)
     and exists (select 1 from public.shop_checkouts c
                  where c.order_id = o.id and (c.account_id = v_account or (c.account_id is null and lower(c.customer_email) = v_email)))
   limit 1;
  if v_order is null then
    return c_not_found;
  end if;
  select g.external_ref into v_payment
    from public.payments g
    join public.receivables r on r.id = g.receivable_id
   where r.order_id = v_order
     and g.kind = 'receipt' and g.source = 'gateway' and g.provider = 'stripe'
     and not exists (select 1 from public.payments z where z.kind = 'reversal' and z.original_id = g.id)
   order by g.recorded_at, g.id
   limit 1;
  if v_payment is null then
    return c_not_found;
  end if;
  return jsonb_build_object('status', 'ok', 'paymentRef', v_payment);
end $$;

create or replace function public.order_customer_stage(p_order uuid) returns text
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
           when public.order_status_unpaid((select status from o)) then null
           when (select status from o) = 'cancelled' then 'cancelled'
           when (select status from o) = 'completed' then 'delivered'
           when (select rank from live) is null and (select any_failed from failed) and (select rank from base) = 0 then 'issue'
           else (array['awaiting_production', 'in_production', 'printed', 'shipped', 'delivered'])[
                  1 + greatest(coalesce((select rank from live), 0), (select rank from base))]
         end
$$;
