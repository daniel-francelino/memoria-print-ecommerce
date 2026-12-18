alter table public.shop_checkouts add column scrubbed_at timestamptz;

create or replace function public.shop_checkouts_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  s public.shop_settings;
  m public.markets;
  sq public.shop_shipping_quotes;
  cart_market uuid;
  cart_currency char(3);
  lv public.legal_document_versions;
  v_live boolean;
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
    v_live := coalesce(m.shipping_method_choice, false) and coalesce(m.shipping_live_quote, false)
              and coalesce(m.shipping_mode, 'quoted') = 'quoted';
    if v_live and new.shipping_live_quote_id is null then
      raise exception 'checkout_record_invalid';
    end if;
    if new.shipping_live_quote_id is not null then
      select * into sq from public.shop_shipping_quotes where id = new.shipping_live_quote_id;
      if not v_live or not found
         or sq.cart_id is distinct from new.cart_id
         or sq.market_id <> new.market_id
         or sq.currency <> new.currency
         or sq.country_code <> m.country_code
         or sq.method is distinct from new.shipment_method
         or sq.shipping_cents <> new.shipping_cents
         or sq.expires_at <= now()
         or new.shipping_quote_ids is not null then
        raise exception 'checkout_record_invalid';
      end if;
    end if;
    if new.expires_at <= now() or new.expires_at > now() + make_interval(mins => s.checkout_ttl_minutes) then
      raise exception 'checkout_record_invalid';
    end if;
    new.created_at := now();
    new.updated_at := new.created_at;
    return new;
  end if;

  if current_setting('app.checkout_scrub', true) = '1' and new.scrubbed_at is not null then
    if old.scrubbed_at is not null or old.state not in ('expired', 'failed') or old.paid_at is not null
       or new.state is distinct from old.state or new.paid_at is distinct from old.paid_at
       or new.order_id is distinct from old.order_id or new.cart_id is distinct from old.cart_id
       or new.account_id is distinct from old.account_id
       or (to_jsonb(new) - frozen - array['customer_email', 'customer_name', 'customer_phone', 'ship_to', 'client_ip_hash', 'scrubbed_at']) is distinct from (to_jsonb(old) - frozen - array['customer_email', 'customer_name', 'customer_phone', 'ship_to', 'client_ip_hash', 'scrubbed_at'])
       or new.customer_email is distinct from 'redacted+' || old.id::text || '@invalid'
       or new.customer_name is distinct from '-'
       or new.customer_phone is not null
       or new.client_ip_hash is not null
       or new.ship_to is distinct from jsonb_build_object('country', old.ship_to ->> 'country') then
      raise exception 'checkout_immutable';
    end if;
    new.updated_at := now();
    return new;
  end if;
  if new.scrubbed_at is distinct from old.scrubbed_at then
    raise exception 'checkout_immutable';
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
    perform set_config('app.checkout_scrub', '1', true);
    update public.shop_checkouts k
       set customer_email = 'redacted+' || k.id::text || '@invalid', customer_name = '-', customer_phone = null,
           client_ip_hash = null, ship_to = jsonb_build_object('country', k.ship_to ->> 'country'), scrubbed_at = now()
     where k.id = r.checkout_id and k.scrubbed_at is null and k.state in ('expired', 'failed') and k.paid_at is null;
    perform set_config('app.checkout_scrub', '0', true);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.shop_orders_unpaid_scrub(int, interval) from public, anon, authenticated;
grant execute on function public.shop_orders_unpaid_scrub(int, interval) to service_role;
