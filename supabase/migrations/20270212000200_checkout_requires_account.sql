-- Account required to buy, WP2 (docs/espacos/shop-account-required-checkout.md sections 5 and 8). Never edits an older migration.
--   * shop_checkouts.account_id (nullable: history and legacy guest orders stay NULL; on delete set null, so account erasure detaches the checkouts).
--     BEFORE INSERT trigger shop_checkouts_a_account_trg takes the account only from the transaction-local setting app.checkout_account, raises
--     account_required when it is absent or not an active account, requires the checkout cart to belong to that account and the checkout e-mail to
--     equal the account e-mail. A direct call to shop_checkout_begin (or a plain insert) therefore fails even from service_role.
--   * shop_checkouts_guard: account_id is frozen after insert except the null-out done by the foreign key action.
--   * shop_checkout_begin_account(p_session_hash, ...the arguments of shop_checkout_begin): the only way to open a checkout. Resolves the account
--     from the session, requires cart.account_id = account (cart_not_claimed otherwise, the server must claim first), forces the customer e-mail to
--     the account e-mail, sets the setting for this transaction only (cleared before returning), calls shop_checkout_begin and checks that the
--     returned checkout row is not owned by another account. A replay by idempotency key owned by another account or by a legacy NULL account
--     raises checkout_idempotency_conflict. A reusable legacy NULL-account checkout of the same cart is still reused (same cart, same e-mail).
--   * Account reads (orders list and detail, reorder, invoices, cancel, support order link; the export and the erasure go through them) match
--     c.account_id = account OR (c.account_id IS NULL AND lower(c.customer_email) = account e-mail). Erasure: customer_account_erase deletes the
--     account, the foreign key sets shop_checkouts.account_id to NULL and the legacy e-mail rule applies from then on, as before this change.
--   * shop_cart_claim (replaces the WP1 body) refuses to delete or merge a cart that has a live checkout: processing, or created/awaiting_payment and
--     not expired. It raises checkout_in_progress (existing pt message) and changes nothing. Reason: shop_checkout_settle empties only the checkout
--     cart_id; a deleted loser would null it, and a merged survivor would have its merged lines cleared by a settle of the other cart. The guest cart
--     stays as is and the shopper retries once the payment finishes or the checkout expires. Adopting a lone guest cart (no merge) is always allowed.
--   * Stripe settle and webhooks are untouched.

alter table public.shop_checkouts
  add column account_id uuid references public.customer_accounts (id) on delete set null;
create index shop_checkouts_account_idx on public.shop_checkouts (account_id, created_at desc) where account_id is not null;

create function public.shop_checkouts_account_bind() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_raw text := nullif(current_setting('app.checkout_account', true), '');
  v_account uuid;
  v_email text;
begin
  if v_raw is null or v_raw !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    raise exception 'account_required';
  end if;
  v_account := v_raw::uuid;
  select a.email_norm into v_email from public.customer_accounts a where a.id = v_account and a.status = 'active';
  if v_email is null then
    raise exception 'account_required';
  end if;
  if new.cart_id is null
     or not exists (select 1 from public.shop_carts k where k.id = new.cart_id and k.account_id = v_account) then
    raise exception 'account_required';
  end if;
  if lower(btrim(new.customer_email)) is distinct from v_email then
    raise exception 'checkout_customer_invalid';
  end if;
  new.account_id := v_account;
  return new;
end $$;

create trigger shop_checkouts_a_account_trg
  before insert on public.shop_checkouts
  for each row execute function public.shop_checkouts_account_bind();

revoke all on function public.shop_checkouts_account_bind() from public, anon, authenticated, service_role;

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
    select o.id, o.number, o.status, o.created_at, t.currency::text as currency, t.current_cents,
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

create or replace function public.customer_order_get(p_token_hash bytea, p_number text) returns jsonb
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
                  where c.order_id = o.id and (c.account_id = v_account or (c.account_id is null and lower(c.customer_email) = v_email)))
   limit 1;
  if v_order is null then
    return c_not_found;
  end if;
  return jsonb_build_object('status', 'ok', 'order', public.shop_tracking_view(v_order));
end $$;

create or replace function public.customer_order_reorder_lines(p_token_hash bytea, p_number text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  c_not_found constant jsonb := jsonb_build_object('status', 'not_found');
  v_account uuid := public.customer_session_account(p_token_hash);
  v_ref text := upper(btrim(coalesce(p_number, '')));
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
   where o.number = v_ref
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
     where o.number = v_ref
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

create or replace function public.customer_cancel_order_of(p_token_hash bytea, p_number text) returns uuid
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_account uuid := public.customer_session_account(p_token_hash);
  v_ref text := upper(btrim(coalesce(p_number, '')));
  v_email text;
  v_order uuid;
begin
  if v_account is null or char_length(v_ref) not between 1 and 40 then
    return null;
  end if;
  select email_norm into v_email from public.customer_accounts where id = v_account;
  select o.id into v_order from public.orders o
   where o.number = v_ref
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
   where o.number = v_ref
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
   where o.number = v_ref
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

create or replace function public.shop_cart_claim(p_token_hash bytea, p_session_hash bytea, p_new_token_hash bytea) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_max_handles constant int := 20;
  v_account uuid := public.customer_session_account(p_session_hash);
  s public.shop_settings;
  g public.shop_carts;
  a public.shop_carts;
  v_g uuid;
  v_a uuid;
  v_g2 uuid;
  v_survivor uuid;
  v_loser uuid;
  v_loser_token bytea;
  v_g_lines int := 0;
  v_merged int := 0;
  v_dropped int := 0;
  v_changed boolean := false;
  v_attempt int := 0;
  r record;
  v_have_g boolean;
  v_have_a boolean;
  v_new_valid boolean := p_new_token_hash is not null and octet_length(p_new_token_hash) = 32;
  v_old_valid boolean := p_token_hash is not null and octet_length(p_token_hash) = 32;
  v_sum int;
  v_price int;
  v_version int;
  sv public.shop_carts;
begin
  if v_account is null then
    raise exception 'account_required';
  end if;
  select * into s from public.shop_settings;
  perform pg_advisory_xact_lock(hashtextextended('shop_cart_claim:' || v_account::text, 0));

  loop
    v_attempt := v_attempt + 1;
    v_g := null;
    v_a := null;
    if v_old_valid then
      select k.id into v_g from public.shop_carts k where k.token_hash = p_token_hash;
      if v_g is null then
        select h.cart_id into v_g from public.shop_cart_handles h where h.token_hash = p_token_hash;
      end if;
    end if;
    select k.id into v_a from public.shop_carts k where k.account_id = v_account;
    perform 1 from public.shop_carts k where k.id in (v_g, v_a) order by k.id for update;
    v_g2 := null;
    if v_old_valid then
      select k.id into v_g2 from public.shop_carts k where k.token_hash = p_token_hash;
      if v_g2 is null then
        select h.cart_id into v_g2 from public.shop_cart_handles h where h.token_hash = p_token_hash;
      end if;
    end if;
    exit when v_g2 is not distinct from v_g;
    if v_attempt >= 3 then
      raise exception 'cart_not_found';
    end if;
  end loop;

  v_have_g := false;
  if v_g is not null then
    select * into g from public.shop_carts where id = v_g;
    v_have_g := found and g.expires_at > now() and (g.account_id is null or g.account_id = v_account);
  end if;
  v_have_a := false;
  if v_a is not null then
    select * into a from public.shop_carts where id = v_a;
    if found and a.expires_at <= now() then
      delete from public.shop_carts where id = a.id;
      v_a := null;
    else
      v_have_a := found;
    end if;
  end if;

  if v_have_g and g.account_id = v_account then
    return public.shop_cart_view(g.id) || jsonb_build_object('merged', 0, 'dropped', 0);
  end if;

  if v_have_g then
    select count(*) into v_g_lines from public.shop_cart_items where cart_id = g.id;
  end if;

  if not v_have_g and not v_have_a then
    raise exception 'cart_not_found';
  end if;

  if not v_have_g then
    if not v_new_valid then
      raise exception 'cart_token_invalid';
    end if;
    if exists (select 1 from public.shop_carts where token_hash = p_new_token_hash)
       or exists (select 1 from public.shop_cart_handles where token_hash = p_new_token_hash and cart_id <> a.id) then
      raise exception 'cart_token_conflict';
    end if;
    delete from public.shop_cart_handles h
     where h.cart_id = a.id
       and h.token_hash in (
         select x.token_hash from public.shop_cart_handles x where x.cart_id = a.id
          order by x.created_at desc, x.token_hash offset c_max_handles - 1
       );
    insert into public.shop_cart_handles (token_hash, cart_id) values (p_new_token_hash, a.id)
    on conflict (token_hash) do nothing;
    return public.shop_cart_view(a.id) || jsonb_build_object('merged', 0, 'dropped', 0);
  end if;

  if v_g_lines > 0 or not v_have_a then
    v_survivor := g.id;
    v_loser := case when v_have_a then a.id else null end;
  else
    v_survivor := a.id;
    v_loser := g.id;
  end if;

  if v_loser is not null and exists (
       select 1 from public.shop_checkouts k
        where k.cart_id in (g.id, v_loser)
          and (k.state = 'processing'
               or (k.state in ('created', 'awaiting_payment') and k.expires_at > now()))) then
    raise exception 'checkout_in_progress';
  end if;

  if v_loser is not null then
    select token_hash into v_loser_token from public.shop_carts where id = v_loser;

    if v_survivor = g.id then
      if a.market_id = g.market_id then
        for r in
          select i.variant_id, i.quantity from public.shop_cart_items i where i.cart_id = a.id
           order by i.created_at, i.variant_id
        loop
          select quantity into v_sum from public.shop_cart_items where cart_id = g.id and variant_id = r.variant_id;
          if found then
            if v_sum + r.quantity > s.max_quantity_per_item then
              v_dropped := v_dropped + 1;
            end if;
            update public.shop_cart_items
               set quantity = least(v_sum + r.quantity, s.max_quantity_per_item)
             where cart_id = g.id and variant_id = r.variant_id;
            v_merged := v_merged + 1;
          elsif (select count(*) from public.shop_cart_items where cart_id = g.id) >= s.max_cart_lines then
            v_dropped := v_dropped + 1;
          else
            select p.price_cents, p.version into v_price, v_version
              from public.market_variant_prices p
             where p.market_id = g.market_id and p.variant_id = r.variant_id and p.currency = g.currency and p.state = 'active';
            if v_price is null then
              v_dropped := v_dropped + 1;
            else
              insert into public.shop_cart_items (cart_id, variant_id, quantity, added_price_cents, added_price_revision)
              values (g.id, r.variant_id, least(r.quantity, s.max_quantity_per_item), v_price, v_version);
              if r.quantity > s.max_quantity_per_item then
                v_dropped := v_dropped + 1;
              end if;
              v_merged := v_merged + 1;
            end if;
          end if;
        end loop;
      else
        select count(*) into v_dropped from public.shop_cart_items where cart_id = a.id;
      end if;
    end if;

    update public.shop_cart_handles set cart_id = v_survivor where cart_id = v_loser;
    update public.shop_cart_handles set created_at = now() where token_hash = p_token_hash and cart_id = v_survivor;
    delete from public.shop_carts where id = v_loser;
    v_changed := true;

    delete from public.shop_cart_handles h
     where h.cart_id = v_survivor
       and h.token_hash in (
         select x.token_hash from public.shop_cart_handles x where x.cart_id = v_survivor
          order by x.created_at desc, x.token_hash offset c_max_handles - 1
       );
    insert into public.shop_cart_handles (token_hash, cart_id) values (v_loser_token, v_survivor);
  end if;

  if v_survivor = g.id then
    update public.shop_carts set account_id = v_account where id = g.id;
    v_changed := true;
  end if;

  if v_changed then
    for r in
      select i.variant_id from public.shop_cart_items i where i.cart_id = v_survivor
    loop
      select * into sv from public.shop_carts where id = v_survivor;
      v_price := public.shop_variant_public_price(r.variant_id, sv.market_id, sv.currency::text);
      v_version := null;
      if v_price is not null then
        select p.version into v_version from public.market_variant_prices p
         where p.market_id = sv.market_id and p.variant_id = r.variant_id and p.currency = sv.currency and p.state = 'active';
      end if;
      if v_price is null or v_version is null or not exists (
        select 1
          from public.product_variants pv
          join public.products pr on pr.id = pv.product_id and pr.offer = 'authorial'
          join public.markets m on m.id = sv.market_id and 'authorial' = any (m.offers)
         where pv.id = r.variant_id
      ) then
        delete from public.shop_cart_items where cart_id = v_survivor and variant_id = r.variant_id;
        v_dropped := v_dropped + 1;
      else
        update public.shop_cart_items
           set added_price_cents = v_price, added_price_revision = v_version
         where cart_id = v_survivor and variant_id = r.variant_id;
      end if;
    end loop;
    perform public.shop_cart_touch(v_survivor);
  end if;

  return public.shop_cart_view(v_survivor) || jsonb_build_object('merged', v_merged, 'dropped', v_dropped);
end $$;

create or replace function public.shop_checkouts_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  s public.shop_settings;
  m public.markets;
  cart_market uuid;
  cart_currency char(3);
  lv public.legal_document_versions;
  frozen text[] := array['state', 'paid_at', 'order_id', 'cart_id', 'account_id', 'updated_at'];
begin
  if tg_op = 'INSERT' then
    if new.state <> 'created' or new.paid_at is not null or new.order_id is not null then
      raise exception 'checkout_record_invalid';
    end if;
    select * into s from public.shop_settings;
    if s.store_paused then
      raise exception 'store_paused';
    end if;
    select * into m from public.markets where id = new.market_id;
    if not found or m.state not in ('pilot', 'open') then
      raise exception 'market_not_open';
    end if;
    if not exists (select 1 from public.currencies where code = new.currency and active) then
      raise exception 'currency_not_released';
    end if;
    if upper(coalesce(new.ship_to->>'country', '')) <> m.country_code then
      raise exception 'checkout_record_invalid';
    end if;
    if new.shipping_rate_id is not null and not exists (
         select 1 from public.market_shipping_rates r where r.id = new.shipping_rate_id and r.market_id = new.market_id) then
      raise exception 'checkout_record_invalid';
    end if;
    if new.cart_id is not null then
      select market_id, currency into cart_market, cart_currency from public.shop_carts where id = new.cart_id;
      if cart_market is distinct from new.market_id or cart_currency is distinct from new.currency then
        raise exception 'checkout_record_invalid';
      end if;
    end if;
    select * into lv from public.legal_document_versions where id = new.terms_version_id;
    if not found or lv.kind <> 'terms' or lv.locale <> new.locale then
      raise exception 'legal_version_invalid';
    end if;
    if new.terms_accepted_at > now() or new.terms_accepted_at < lv.published_at then
      raise exception 'checkout_record_invalid';
    end if;
    if not public.shop_checkouts_lines_valid(new.lines, new.subtotal_cents, s.max_quantity_per_item, s.max_cart_lines) then
      raise exception 'checkout_lines_invalid';
    end if;
    if new.shipment_method is not null and not exists (
         select 1 from jsonb_array_elements(new.shipping_options) o
          where o->>'method' = new.shipment_method and (o->>'shippingCents')::bigint = new.shipping_cents) then
      raise exception 'checkout_record_invalid';
    end if;
    if new.shipment_method is null and coalesce(m.shipping_method_choice, false)
       and coalesce(m.shipping_mode, 'quoted') = 'quoted' then
      raise exception 'checkout_record_invalid';
    end if;
    if new.expires_at <= now() or new.expires_at > now() + make_interval(mins => s.checkout_ttl_minutes) then
      raise exception 'checkout_record_invalid';
    end if;
    new.created_at := now();
    new.updated_at := new.created_at;
    return new;
  end if;

  if (to_jsonb(new) - frozen) is distinct from (to_jsonb(old) - frozen)
     or (new.cart_id is distinct from old.cart_id and not (new.cart_id is null and old.cart_id is not null))
     or (new.account_id is distinct from old.account_id and not (new.account_id is null and old.account_id is not null))
     or (old.paid_at is not null and new.paid_at is distinct from old.paid_at)
     or (old.order_id is not null and new.order_id is distinct from old.order_id) then
    raise exception 'checkout_immutable';
  end if;
  if new.state <> old.state then
    if not ((old.state || '>' || new.state) = any (array[
         'created>awaiting_payment', 'created>expired', 'created>failed', 'awaiting_payment>processing',
         'awaiting_payment>paid', 'awaiting_payment>review', 'awaiting_payment>expired', 'awaiting_payment>failed',
         'processing>paid', 'processing>review', 'processing>expired', 'processing>failed', 'expired>paid',
         'expired>review', 'paid>review', 'review>paid'])) then
      raise exception 'checkout_state_transition_invalid';
    end if;
    if new.state = 'awaiting_payment' and not exists (
         select 1 from public.payment_sessions ps
          where ps.checkout_id = new.id and ps.kind = 'checkout' and ps.state in ('created', 'open', 'processing')
            and ps.amount_cents = new.total_cents and ps.currency = new.currency) then
      raise exception 'checkout_session_missing';
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;

create function public.shop_checkout_begin_account(
  p_session_hash bytea,
  p_token_hash bytea,
  p_revision int,
  p_idem text,
  p_ship_to jsonb,
  p_customer jsonb,
  p_terms_version uuid,
  p_terms_accepted boolean,
  p_ip_hash bytea default null,
  p_shipment_method text default null,
  p_expected_shipping_cents bigint default null
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_account uuid := public.customer_session_account(p_session_hash);
  v_email text;
  v_customer jsonb;
  cart public.shop_carts;
  prior public.shop_checkouts;
  v_res jsonb;
  v_owner uuid;
begin
  if v_account is null then
    raise exception 'account_required';
  end if;
  select a.email_norm into v_email from public.customer_accounts a where a.id = v_account;
  if v_email is null then
    raise exception 'account_required';
  end if;

  cart := public.shop_cart_load(p_token_hash);
  if cart.account_id is distinct from v_account then
    raise exception 'cart_not_claimed';
  end if;

  if p_idem is not null then
    select * into prior from public.shop_checkouts where idempotency_key = p_idem;
    if found and prior.account_id is distinct from v_account then
      raise exception 'checkout_idempotency_conflict';
    end if;
  end if;

  v_customer := case when jsonb_typeof(p_customer) = 'object' then p_customer else '{}'::jsonb end
                || jsonb_build_object('email', v_email);

  perform set_config('app.checkout_account', v_account::text, true);
  v_res := public.shop_checkout_begin(
    p_token_hash, p_revision, p_idem, p_ship_to, v_customer, p_terms_version, p_terms_accepted,
    p_ip_hash, p_shipment_method, p_expected_shipping_cents);
  perform set_config('app.checkout_account', '', true);

  if v_res ? 'checkoutId' then
    select c.account_id into v_owner from public.shop_checkouts c where c.id = (v_res->>'checkoutId')::uuid;
    if v_owner is not null and v_owner <> v_account then
      raise exception 'checkout_idempotency_conflict';
    end if;
  end if;
  return v_res;
end $$;

revoke all on function public.shop_checkout_begin_account(bytea, bytea, int, text, jsonb, jsonb, uuid, boolean, bytea, text, bigint)
  from public, anon, authenticated, service_role;
grant execute on function public.shop_checkout_begin_account(bytea, bytea, int, text, jsonb, jsonb, uuid, boolean, bytea, text, bigint) to service_role;
