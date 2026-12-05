-- L31 hardening of the L28 checkout tables (new migration; 20270102000100 is untouched). Nothing here is executed against a database yet.
--   * checkout_ttl_minutes floor 45 (the gateway needs >= 30 min left when the session is created; the app refuses a late attempt) and default 45.
--   * shop_checkouts.request_hash: SHA-256 of the normalized destination, customer and terms, so a replay with different input is a conflict.
--   * shop_checkouts_guard: new transition created -> failed (definitive gateway rejection); the rest is the body of 20270102000100.

alter table public.shop_settings drop constraint shop_settings_checkout_ttl_minutes_check;
update public.shop_settings set checkout_ttl_minutes = greatest(checkout_ttl_minutes, 45);
alter table public.shop_settings
  add constraint shop_settings_checkout_ttl_minutes_check check (checkout_ttl_minutes between 45 and 1440);
alter table public.shop_settings alter column checkout_ttl_minutes set default 45;

alter table public.shop_checkouts
  add column request_hash bytea constraint shop_checkouts_request_hash_check
    check (request_hash is null or octet_length(request_hash) = 32);

create or replace function public.shop_checkouts_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  s public.shop_settings;
  m public.markets;
  cart_market uuid;
  lv public.legal_document_versions;
  frozen text[] := array['state', 'paid_at', 'order_id', 'cart_id', 'updated_at'];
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
    if m.currency <> new.currency then
      raise exception 'currency_mismatch';
    end if;
    if upper(coalesce(new.ship_to->>'country', '')) <> m.country_code then
      raise exception 'checkout_record_invalid';
    end if;
    if new.shipping_rate_id is not null and not exists (
         select 1 from public.market_shipping_rates r where r.id = new.shipping_rate_id and r.market_id = new.market_id) then
      raise exception 'checkout_record_invalid';
    end if;
    if new.cart_id is not null then
      select market_id into cart_market from public.shop_carts where id = new.cart_id;
      if cart_market is distinct from new.market_id then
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
    if new.expires_at <= now() or new.expires_at > now() + make_interval(mins => s.checkout_ttl_minutes) then
      raise exception 'checkout_record_invalid';
    end if;
    new.created_at := now();
    new.updated_at := new.created_at;
    return new;
  end if;

  if (to_jsonb(new) - frozen) is distinct from (to_jsonb(old) - frozen)
     or (new.cart_id is distinct from old.cart_id and not (new.cart_id is null and old.cart_id is not null))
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
