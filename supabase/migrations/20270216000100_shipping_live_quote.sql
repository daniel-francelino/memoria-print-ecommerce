-- Live shipping quote bridge (docs/espacos/shop-live-shipping-quote.md). NEW migration, NOT applied: review, then apply on a local database first.
-- Applied migrations are untouched; this single file replaces nothing that was already applied except through create or replace (same signatures, ACLs kept).
--   1. Switch: markets.shipping_live_quote (default false) ON TOP of markets.shipping_method_choice, check constraint (live requires choice), market_shipping_live_set
--      (markets.configure, version, reason, market not in pilot/open, audited) and market_shipping_choice_set recreated so turning the choice off also clears the live switch.
--   2. shop_shipping_quotes: immutable snapshot of one live provider quote per (cart contents, destination, method): quote ref, shipping cents, items cost (total and per
--      cart line, cost side, never sent to the browser), currency, ETA, rank, expires_at (15 minutes). The postal code is NOT stored: only sha256(cart id : normalised postcode).
--      shop_shipping_quotes_purge deletes unreferenced rows 24 h after expiry; shop_carts_purge_expired (hourly shop.purge job) calls it.
--   3. shop_checkouts.shipping_live_quote_id, orders.shipment_live_quote_id; option caps on shop_checkouts.shipping_options and orders.shipment_options go from 2 to 3.
--      order_shipping_costs (cost side, costs.view only): quoted shipping, expected items cost, nullable billed values and generated drift columns (measure only).
--   4. Helpers: postal norm/hash, cart hash, provider lines, shop_live_lines_calc, shop_live_option_valid (shape of one provider option, line costs = line TOTAL cents) and
--      shop_live_option_ok (margin floor PER LINE: floor x quantity, payment fee and shipping buffer split in proportion to line price, FX buffer on live costs outside the base currency).
--   5. shop_live_quote_context / shop_live_quote_record: the only entries for the server function. Record validates every offered option, drops those that break the per-line
--      floor, then keeps up to three AFTER that filter: the cheapest, the fastest when different, then the next cheapest (TS sends every offered method, up to 20).
--   6. shop_checkout_begin (same signature and ACL). With both switches on: method and expected cents are mandatory, the snapshot must belong to this cart, hash, country, currency,
--      method and postcode (a country-level snapshot only matches an address whose postcode normalises to nothing), the floor is re-checked per line, request_hash includes the
--      expected cents, shipping_quote_ids stays null, the snapshot id is stored. Both off: the cached path of 20270209000300 (alias fix only, see 7).
--   7. Fixes in the begin function that are NOT behind the switches: the ambiguous alias o in the cached method-choice path (now opt), shop_carts.region is never filled so a
--      typed region no longer raises destination_not_served (compared only when the cart region is not null), recipient first/last name, Gelato-aligned limits, region required for AU/CA/US.
--   8. shop_checkouts_guard (INSERT) validates the snapshot; orders copy the snapshot id (orders_shipping_snapshot / orders_shipping_guard) and the cost row (after insert);
--      pod_order_method_shipping checks the live method against the stored options AND the snapshot provider, country and currency; pod_send_claim adds firstName/lastName.
--   9. Recipient names: customer_addresses.first_name / last_name (nullable, 1..25), customer_address_normalise / json / create / update. Legacy rows (no first/last) must be edited before checkout.
-- Error codes raised here already exist in src/lib/shared/auth/errors.ts.

alter table public.markets
  add column shipping_live_quote boolean not null default false,
  add constraint markets_shipping_live_choice_chk check (not shipping_live_quote or shipping_method_choice);

create function public.market_shipping_live_set(p_market uuid, p_enabled boolean, p_reason text, p_version int) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  m public.markets;
  v_reason text := btrim(coalesce(p_reason, ''));
begin
  if not public.has_action('markets.configure') then
    raise exception 'forbidden';
  end if;
  if p_enabled is null or p_version is null then
    raise exception 'setting_invalid';
  end if;
  if char_length(v_reason) not between 3 and 300 then
    raise exception 'reason_required';
  end if;
  select * into m from public.markets where id = p_market for update;
  if not found then
    raise exception 'market_not_found';
  end if;
  if m.version <> p_version then
    raise exception 'version_conflict';
  end if;
  if m.shipping_live_quote is not distinct from p_enabled then
    return;
  end if;
  if m.state in ('pilot', 'open')
     or (p_enabled and (coalesce(m.shipping_mode, 'quoted') <> 'quoted' or not coalesce(m.shipping_method_choice, false))) then
    raise exception 'market_transition_invalid';
  end if;
  update public.markets
     set shipping_live_quote = p_enabled, version = version + 1, updated_at = now(), updated_by = auth.uid()
   where id = m.id;
  insert into public.market_state_log (market_id, from_state, to_state, reason, actor_id, actor_kind)
  values (m.id, m.state, m.state, left('shipping_live_quote=' || p_enabled::text || ': ' || v_reason, 300), auth.uid(), 'user');
end $$;

create or replace function public.market_shipping_choice_set(p_market uuid, p_enabled boolean, p_reason text, p_version int) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  m public.markets;
  v_reason text := btrim(coalesce(p_reason, ''));
  v_live_cleared boolean;
begin
  if not public.has_action('markets.configure') then
    raise exception 'forbidden';
  end if;
  if p_enabled is null or p_version is null then
    raise exception 'setting_invalid';
  end if;
  if char_length(v_reason) not between 3 and 300 then
    raise exception 'reason_required';
  end if;
  select * into m from public.markets where id = p_market for update;
  if not found then
    raise exception 'market_not_found';
  end if;
  if m.version <> p_version then
    raise exception 'version_conflict';
  end if;
  if m.shipping_method_choice is not distinct from p_enabled then
    return;
  end if;
  if m.state in ('pilot', 'open') or (p_enabled and coalesce(m.shipping_mode, 'quoted') <> 'quoted') then
    raise exception 'market_transition_invalid';
  end if;
  v_live_cleared := (not p_enabled) and coalesce(m.shipping_live_quote, false);
  update public.markets
     set shipping_method_choice = p_enabled,
         shipping_live_quote = case when p_enabled then shipping_live_quote else false end,
         version = version + 1, updated_at = now(), updated_by = auth.uid()
   where id = m.id;
  insert into public.market_state_log (market_id, from_state, to_state, reason, actor_id, actor_kind)
  values (m.id, m.state, m.state,
          left('shipping_method_choice=' || p_enabled::text || case when v_live_cleared then ' (shipping_live_quote cleared)' else '' end || ': ' || v_reason, 300),
          auth.uid(), 'user');
end $$;

create table public.shop_shipping_quotes (
  id          bigint generated always as identity primary key,
  batch_id    uuid not null,
  cart_id     uuid not null,
  cart_hash   text not null check (char_length(cart_hash) = 64),
  market_id   uuid not null references public.markets (id) on delete restrict,
  country_code char(2) not null check (country_code ~ '^[A-Z]{2}$'),
  postal_hash text check (postal_hash is null or char_length(postal_hash) = 64),
  provider    text not null check (char_length(provider) between 1 and 50),
  currency    char(3) not null references public.currencies (code) on delete restrict,
  method      text not null check (char_length(method) between 1 and 200),
  quote_ref   text check (quote_ref is null or char_length(quote_ref) between 1 and 200),
  method_name text check (method_name is null or char_length(method_name) between 1 and 120),
  shipping_cents bigint not null check (shipping_cents between 0 and 2147483647),
  items_cents bigint not null check (items_cents between 0 and 2147483647),
  line_items  jsonb not null check (jsonb_typeof(line_items) = 'array' and jsonb_array_length(line_items) between 1 and 20),
  eta_min     int check (eta_min is null or eta_min between 0 and 365),
  eta_max     int check (eta_max is null or eta_max between 0 and 365),
  rank        int not null check (rank between 1 and 3),
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null,
  constraint shop_shipping_quotes_eta_order_check check (eta_min is null or eta_max is null or eta_min <= eta_max),
  constraint shop_shipping_quotes_expiry_check check (expires_at > created_at),
  constraint shop_shipping_quotes_batch_method_uniq unique (batch_id, method),
  constraint shop_shipping_quotes_batch_rank_uniq unique (batch_id, rank)
);
create index shop_shipping_quotes_lookup_idx on public.shop_shipping_quotes (cart_id, cart_hash, created_at desc);
create index shop_shipping_quotes_expiry_idx on public.shop_shipping_quotes (expires_at);
alter table public.shop_shipping_quotes enable row level security;
revoke all on public.shop_shipping_quotes from public, anon, authenticated, service_role;

create function public.shop_shipping_quotes_immutable() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  raise exception 'shipping_quote_immutable';
end $$;
create trigger shop_shipping_quotes_immutable_trg
  before update on public.shop_shipping_quotes
  for each row execute function public.shop_shipping_quotes_immutable();
create trigger shop_shipping_quotes_no_truncate_trg
  before truncate on public.shop_shipping_quotes
  for each statement execute function public.shop_shipping_quotes_immutable();

alter table public.shop_checkouts
  add column shipping_live_quote_id bigint references public.shop_shipping_quotes (id) on delete restrict,
  drop constraint shop_checkouts_shipping_options_check,
  add constraint shop_checkouts_shipping_options_check
    check (shipping_options is null or (jsonb_typeof(shipping_options) = 'array' and jsonb_array_length(shipping_options) between 1 and 3));
create index shop_checkouts_live_quote_idx on public.shop_checkouts (shipping_live_quote_id) where shipping_live_quote_id is not null;

alter table public.orders
  add column shipment_live_quote_id bigint references public.shop_shipping_quotes (id) on delete restrict,
  drop constraint orders_shipment_options_check,
  add constraint orders_shipment_options_check
    check (shipment_options is null or (jsonb_typeof(shipment_options) = 'array' and jsonb_array_length(shipment_options) between 1 and 3));
create index orders_live_quote_idx on public.orders (shipment_live_quote_id) where shipment_live_quote_id is not null;

create table public.order_shipping_costs (
  order_id              uuid primary key references public.orders (id) on delete cascade,
  quote_id              bigint not null references public.shop_shipping_quotes (id) on delete restrict,
  currency              char(3) not null references public.currencies (code) on delete restrict,
  quoted_shipping_cents bigint not null check (quoted_shipping_cents between 0 and 2147483647),
  expected_items_cents  bigint not null check (expected_items_cents between 0 and 2147483647),
  billed_shipping_cents bigint check (billed_shipping_cents is null or billed_shipping_cents between 0 and 2147483647),
  billed_items_cents    bigint check (billed_items_cents is null or billed_items_cents between 0 and 2147483647),
  shipping_drift_cents  bigint generated always as (billed_shipping_cents - quoted_shipping_cents) stored,
  items_drift_cents     bigint generated always as (billed_items_cents - expected_items_cents) stored,
  billed_at             timestamptz,
  created_at            timestamptz not null default now(),
  constraint order_shipping_costs_billed_pair_check
    check ((billed_shipping_cents is null) = (billed_items_cents is null) and (billed_shipping_cents is null) = (billed_at is null))
);
create index order_shipping_costs_quote_idx on public.order_shipping_costs (quote_id);
alter table public.order_shipping_costs enable row level security;
create policy "read order shipping costs" on public.order_shipping_costs for select using (public.has_action('costs.view'));
revoke all on public.order_shipping_costs from public, anon, authenticated, service_role;
grant select on public.order_shipping_costs to authenticated;

create function public.order_shipping_costs_guard() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if tg_op = 'TRUNCATE' then
    raise exception 'order_shipping_immutable';
  end if;
  if new.order_id is distinct from old.order_id
     or new.quote_id is distinct from old.quote_id
     or new.currency is distinct from old.currency
     or new.quoted_shipping_cents is distinct from old.quoted_shipping_cents
     or new.expected_items_cents is distinct from old.expected_items_cents
     or new.created_at is distinct from old.created_at
     or (old.billed_shipping_cents is not null
         and (new.billed_shipping_cents is distinct from old.billed_shipping_cents
              or new.billed_items_cents is distinct from old.billed_items_cents
              or new.billed_at is distinct from old.billed_at)) then
    raise exception 'order_shipping_immutable';
  end if;
  return new;
end $$;
create trigger order_shipping_costs_guard_trg
  before update on public.order_shipping_costs
  for each row execute function public.order_shipping_costs_guard();
create trigger order_shipping_costs_no_truncate_trg
  before truncate on public.order_shipping_costs
  for each statement execute function public.order_shipping_costs_guard();

create function public.shop_live_postal_norm(p_postal text) returns text
language sql immutable set search_path = public, pg_temp as $$
  select nullif(upper(regexp_replace(coalesce(p_postal, ''), '[[:space:]-]', '', 'g')), '')
$$;

create function public.shop_live_postal_hash(p_cart uuid, p_postal text) returns text
language sql immutable set search_path = public, pg_temp as $$
  select case when public.shop_live_postal_norm(p_postal) is null then null
              else encode(sha256(convert_to(p_cart::text || ':' || public.shop_live_postal_norm(p_postal), 'UTF8')), 'hex') end
$$;

create function public.shop_live_cart_hash(p_cart uuid) returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select encode(sha256(convert_to(
           c.market_id::text || '|' || coalesce(c.currency::text, '') || '|' ||
           coalesce((select string_agg(i.variant_id::text || ':' || i.quantity::text, ',' order by i.variant_id)
                       from public.shop_cart_items i where i.cart_id = c.id), ''),
           'UTF8')), 'hex')
    from public.shop_carts c
   where c.id = p_cart
$$;

create function public.shop_live_provider_lines(p_cart uuid, p_country text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_n int;
  v_provider text;
  v_lines jsonb;
begin
  select count(*) into v_n from public.shop_cart_items where cart_id = p_cart;
  if v_n = 0 then
    return null;
  end if;
  select l.provider::text into v_provider
    from public.shop_cart_items i
    join public.pod_variant_links l on l.variant_id = i.variant_id and l.status = 'verified'
    join public.pod_variant_destinations d on d.link_id = l.id and d.country_code = p_country and d.status = 'verified'
    join public.pod_providers pr on pr.code = l.provider and pr.active and pr.environment = 'production'
   where i.cart_id = p_cart
   group by l.provider
  having count(distinct i.variant_id) = v_n
   order by l.provider
   limit 1;
  if v_provider is null then
    return null;
  end if;
  select jsonb_agg(jsonb_build_object('variantId', i.variant_id, 'quantity', i.quantity, 'productUid', l.product_uid)
                   order by i.created_at, i.variant_id)
    into v_lines
    from public.shop_cart_items i
    join public.pod_variant_links l on l.variant_id = i.variant_id and l.status = 'verified' and l.provider::text = v_provider
   where i.cart_id = p_cart;
  return jsonb_build_object('provider', v_provider, 'lines', v_lines);
end $$;

create function public.shop_live_lines_calc(p_market uuid, p_country text, p_region text, p_lines jsonb, p_currency text)
returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp set statement_timeout = '3s' as $$
declare
  c_max_quantity constant int := 10;
  c_max_total constant bigint := 2147483647;
  c_uuid constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  m public.markets;
  r record;
  v_cur text;
  v_country text := upper(btrim(coalesce(p_country, '')));
  v_ok boolean := true;
  v_lines jsonb := '[]'::jsonb;
  v_subtotal bigint := 0;
  v_price int;
  v_qty int;
  v_status text;
  v_methods text[] := '{}'::text[];
begin
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) not between 1 and 20
     or exists (
       select 1 from jsonb_array_elements(p_lines) e
        where not coalesce(jsonb_typeof(e) = 'object' and jsonb_typeof(e->'variantId') = 'string' and (e->>'variantId') ~* c_uuid, false)) then
    raise exception 'quote_input_invalid';
  end if;
  select * into m from public.markets where id = p_market;
  if not found or m.state not in ('pilot', 'open') or v_country <> m.country_code then
    return jsonb_build_object('status', 'blocked');
  end if;
  v_cur := coalesce(nullif(upper(btrim(coalesce(p_currency, ''))), ''), m.currency::text);
  if not exists (select 1 from public.currencies c where c.code = v_cur and c.active) then
    return jsonb_build_object('status', 'blocked');
  end if;
  if exists (select 1 from public.market_tax_rules where market_id = m.id and active) then
    return jsonb_build_object('status', 'blocked');
  end if;

  for r in
    select lower(t.e->>'variantId')::uuid as vid,
           sum((t.e->>'quantity')::numeric) as qty,
           bool_and(coalesce(jsonb_typeof(t.e->'quantity'), 'missing') = 'number'
                    and (t.e->>'quantity')::numeric = trunc((t.e->>'quantity')::numeric)
                    and (t.e->>'quantity')::numeric >= 1) as well_formed,
           min(t.ord) as first_ord
      from jsonb_array_elements(p_lines) with ordinality as t(e, ord)
     group by 1
     order by first_ord
  loop
    v_status := 'ok';
    v_qty := null;
    v_price := null;
    if not r.well_formed or r.qty > c_max_quantity then
      v_status := 'cart_quantity_invalid';
      v_ok := false;
    else
      v_qty := r.qty::int;
      select p.price_cents into v_price
        from public.market_variant_prices p
       where p.market_id = m.id and p.variant_id = r.vid and p.state = 'active' and p.currency = v_cur;
      if not found then
        v_status := 'price_unavailable';
        v_ok := false;
      elsif not exists (
        select 1
          from public.product_variants pv
          join public.pod_variant_links l on l.variant_id = pv.id and l.status = 'verified'
          join public.pod_variant_destinations d on d.link_id = l.id and d.country_code = m.country_code and d.status = 'verified'
          join public.pod_providers pr on pr.code = l.provider and pr.active and pr.environment = 'production'
          join public.products prod on prod.id = pv.product_id and prod.status = 'active'
         where pv.id = r.vid and pv.supply = 'external' and pv.status = 'active'
      ) then
        v_status := 'variant_not_sellable';
        v_ok := false;
      else
        v_subtotal := v_subtotal + v_price::bigint * v_qty::bigint;
      end if;
    end if;
    v_lines := v_lines || jsonb_build_array(jsonb_build_object(
      'variantId', r.vid::text,
      'quantity', v_qty,
      'unitPriceCents', v_price,
      'lineTotalCents', case when v_status = 'ok' then v_price::bigint * v_qty::bigint end,
      'status', v_status
    ));
  end loop;

  select coalesce(array_agg(c.code order by mp.position, c.code collate "C"), '{}'::text[])
    into v_methods
    from public.market_payment_methods mp
    join public.payment_method_catalog c on c.code = mp.method
   where mp.market_id = m.id and mp.enabled and c.active
     and (c.allowed_countries is null or m.country_code = any (c.allowed_countries))
     and (c.allowed_currencies is null or v_cur = any (c.allowed_currencies));

  if not v_ok or cardinality(v_methods) = 0 or v_subtotal < 1 or v_subtotal > c_max_total then
    return jsonb_build_object('status', 'blocked');
  end if;
  return jsonb_build_object(
    'status', 'ok',
    'currency', v_cur,
    'lines', v_lines,
    'subtotalCents', v_subtotal,
    'paymentMethods', to_jsonb(v_methods)
  );
end $$;

create function public.shop_live_option_valid(p_option jsonb, p_lines jsonb) returns boolean
language plpgsql immutable set search_path = public, pg_temp as $$
declare
  c_max constant bigint := 2147483647;
  c_uuid constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  k text;
  li jsonb;
  v_ids text[] := '{}'::text[];
  v_sum bigint := 0;
  v_vid text;
begin
  if p_option is null or jsonb_typeof(p_option) <> 'object' or p_lines is null or jsonb_typeof(p_lines) <> 'array' then
    return false;
  end if;
  if coalesce(jsonb_typeof(p_option->'method'), '') <> 'string' then
    return false;
  end if;
  if char_length(p_option->>'method') not between 1 and 200 or (p_option->>'method') ~ '[[:cntrl:]]' then
    return false;
  end if;
  foreach k in array array['shippingCents', 'itemsCents'] loop
    if coalesce(jsonb_typeof(p_option->k), '') <> 'number' then
      return false;
    end if;
    if (p_option->>k) !~ '^[0-9]{1,10}$' then
      return false;
    end if;
    if (p_option->>k)::bigint > c_max then
      return false;
    end if;
  end loop;
  foreach k in array array['etaMin', 'etaMax'] loop
    if coalesce(jsonb_typeof(p_option->k), 'null') not in ('number', 'null') then
      return false;
    end if;
    if jsonb_typeof(p_option->k) = 'number' then
      if (p_option->>k) !~ '^[0-9]{1,3}$' then
        return false;
      end if;
      if (p_option->>k)::int > 365 then
        return false;
      end if;
    end if;
  end loop;
  if coalesce(jsonb_typeof(p_option->'quoteRef'), 'null') not in ('string', 'null')
     or char_length(coalesce(p_option->>'quoteRef', '')) > 200 then
    return false;
  end if;
  if coalesce(jsonb_typeof(p_option->'name'), 'null') not in ('string', 'null')
     or char_length(coalesce(p_option->>'name', '')) > 120
     or coalesce(p_option->>'name', '') ~ '[[:cntrl:]]' then
    return false;
  end if;
  if coalesce(jsonb_typeof(p_option->'lineItems'), '') <> 'array' then
    return false;
  end if;
  if jsonb_array_length(p_option->'lineItems') <> jsonb_array_length(p_lines) then
    return false;
  end if;
  for li in select x from jsonb_array_elements(p_option->'lineItems') x loop
    if jsonb_typeof(li) <> 'object'
       or coalesce(jsonb_typeof(li->'variantId'), '') <> 'string'
       or coalesce(jsonb_typeof(li->'itemsCents'), '') <> 'number' then
      return false;
    end if;
    v_vid := lower(li->>'variantId');
    if v_vid !~ c_uuid or v_vid = any (v_ids) then
      return false;
    end if;
    if (li->>'itemsCents') !~ '^[0-9]{1,10}$' then
      return false;
    end if;
    if (li->>'itemsCents')::bigint > c_max then
      return false;
    end if;
    v_ids := v_ids || v_vid;
    v_sum := v_sum + (li->>'itemsCents')::bigint;
  end loop;
  if v_sum <> (p_option->>'itemsCents')::bigint then
    return false;
  end if;
  if exists (select 1 from jsonb_array_elements(p_lines) l where not (lower(l->>'variantId') = any (v_ids))) then
    return false;
  end if;
  return true;
end $$;

create function public.shop_live_option_ok(
  p_market uuid, p_currency text, p_lines jsonb, p_costs jsonb, p_shipping bigint
) returns boolean
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  c_unit constant bigint := 1000000;
  m public.markets;
  st public.market_settings;
  meth record;
  v_base text := public.money_base_currency()::text;
  v_conv boolean;
  v_floor bigint;
  v_eur_floor int;
  v_fx bigint;
  v_buf int;
  v_ship_buf bigint;
  v_ship_extra bigint := 0;
  v_subtotal bigint;
  v_n int;
  v_bad int;
  v_matched int;
  v_fee bigint;
  v_count int := 0;
begin
  if p_shipping is null or p_shipping < 0 or p_lines is null or p_costs is null then
    return false;
  end if;
  if jsonb_typeof(p_lines) <> 'array' or jsonb_typeof(p_costs) <> 'array' then
    return false;
  end if;
  select * into m from public.markets where id = p_market;
  if not found then
    return false;
  end if;
  select * into st from public.market_settings;
  v_conv := p_currency is distinct from v_base;
  if v_conv then
    if not coalesce(st.multi_currency_ready, false) or st.fx_buffer_bps is null then
      return false;
    end if;
    v_buf := st.fx_buffer_bps;
    v_fx := public.fx_latest_rate_micro(v_base, p_currency);
    select f.min_cents into v_eur_floor from public.shop_margin_floors f where f.currency = v_base;
    if v_fx is null or v_eur_floor is null then
      return false;
    end if;
    v_floor := public.market_fx_convert_cents(v_eur_floor, v_fx, 0, true);
    v_ship_buf := public.market_fx_convert_cents(p_shipping, c_unit, v_buf, true);
    if v_ship_buf is null then
      return false;
    end if;
    v_ship_extra := greatest(v_ship_buf - p_shipping, 0);
  else
    select f.min_cents into v_floor from public.shop_margin_floors f where f.currency = p_currency;
  end if;
  if v_floor is null then
    return false;
  end if;

  select count(*),
         count(*) filter (where coalesce(jsonb_typeof(l->'lineTotalCents'), '') <> 'number'
                             or coalesce(jsonb_typeof(l->'quantity'), '') <> 'number'
                             or coalesce(jsonb_typeof(l->'variantId'), '') <> 'string'),
         coalesce(sum((l->>'lineTotalCents')::bigint), 0)
    into v_n, v_bad, v_subtotal
    from jsonb_array_elements(p_lines) l;
  if v_n < 1 or v_bad > 0 or v_subtotal < 1 or v_n <> jsonb_array_length(p_costs) then
    return false;
  end if;
  select count(*) into v_matched
    from jsonb_array_elements(p_lines) l
    join jsonb_array_elements(p_costs) k
      on lower(k->>'variantId') = lower(l->>'variantId') and coalesce(jsonb_typeof(k->'itemsCents'), '') = 'number';
  if v_matched <> v_n then
    return false;
  end if;

  for meth in
    select fee.fee_bps, fee.fee_fixed_cents
      from public.market_payment_methods mp
      join public.payment_method_catalog c on c.code = mp.method
      left join lateral public.payment_method_fee_resolve(c.code, p_currency) fee on true
     where mp.market_id = m.id and mp.enabled and c.active
       and (c.allowed_countries is null or m.country_code = any (c.allowed_countries))
       and (c.allowed_currencies is null or p_currency = any (c.allowed_currencies))
  loop
    v_count := v_count + 1;
    if meth.fee_bps is null or meth.fee_fixed_cents is null then
      return false;
    end if;
    v_fee := public.market_fee_cents(v_subtotal + p_shipping, meth.fee_bps, meth.fee_fixed_cents);
    if v_fee is null then
      return false;
    end if;
    if exists (
      select 1
        from jsonb_array_elements(p_lines) l
        join jsonb_array_elements(p_costs) k on lower(k->>'variantId') = lower(l->>'variantId')
       where (l->>'lineTotalCents')::bigint
             - case when v_conv
                    then coalesce(public.market_fx_convert_cents((k->>'itemsCents')::bigint, c_unit, v_buf, true), 2147483647)
                    else (k->>'itemsCents')::bigint end
             - ceil(((v_fee + v_ship_extra)::numeric * (l->>'lineTotalCents')::numeric) / v_subtotal::numeric)::bigint
             < v_floor * (l->>'quantity')::bigint
    ) then
      return false;
    end if;
  end loop;
  return v_count > 0;
end $$;

create function public.shop_live_quote_context(p_token_hash bytea, p_country text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  cart public.shop_carts;
  m public.markets;
  q jsonb;
  v_pl jsonb;
  v_lines jsonb;
begin
  cart := public.shop_cart_load(p_token_hash);
  select * into m from public.markets where id = cart.market_id;
  if not found
     or not (coalesce(m.shipping_method_choice, false) and coalesce(m.shipping_live_quote, false)
             and coalesce(m.shipping_mode, 'quoted') = 'quoted') then
    return jsonb_build_object('status', 'disabled');
  end if;
  if public.shop_catalog_gate(cart.market_id) is not null
     or upper(btrim(coalesce(p_country, ''))) <> cart.country_code then
    return jsonb_build_object('status', 'blocked');
  end if;
  select jsonb_agg(jsonb_build_object('variantId', i.variant_id, 'quantity', i.quantity) order by i.created_at, i.variant_id)
    into v_lines from public.shop_cart_items i where i.cart_id = cart.id;
  if v_lines is null then
    return jsonb_build_object('status', 'blocked');
  end if;
  q := public.shop_live_lines_calc(cart.market_id, cart.country_code, cart.region, v_lines, cart.currency::text);
  v_pl := public.shop_live_provider_lines(cart.id, cart.country_code);
  if q->>'status' <> 'ok' or v_pl is null then
    return jsonb_build_object('status', 'blocked');
  end if;
  return jsonb_build_object(
    'status', 'ok',
    'cartHash', public.shop_live_cart_hash(cart.id),
    'currency', cart.currency::text,
    'country', cart.country_code,
    'provider', v_pl->>'provider',
    'lines', v_pl->'lines'
  );
end $$;

create function public.shop_live_quote_record(
  p_token_hash bytea, p_cart_hash text, p_country text, p_postal text, p_provider text, p_currency text, p_options jsonb
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_max_options constant int := 3;
  c_max_input constant int := 20;
  c_ttl constant interval := interval '15 minutes';
  cart public.shop_carts;
  m public.markets;
  q jsonb;
  e jsonb;
  v_pl jsonb;
  v_lines jsonb;
  v_subtotal bigint;
  v_batch uuid := gen_random_uuid();
  v_expires timestamptz := now() + c_ttl;
  v_postal_hash text;
  v_rank int := 0;
  v_out jsonb := '[]'::jsonb;
  r record;
begin
  cart := public.shop_cart_load(p_token_hash);
  select * into m from public.markets where id = cart.market_id;
  if not found
     or not (coalesce(m.shipping_method_choice, false) and coalesce(m.shipping_live_quote, false)
             and coalesce(m.shipping_mode, 'quoted') = 'quoted')
     or public.shop_catalog_gate(cart.market_id) is not null then
    raise exception 'checkout_blocked';
  end if;
  if p_cart_hash is distinct from public.shop_live_cart_hash(cart.id) then
    raise exception 'cart_changed';
  end if;
  if upper(btrim(coalesce(p_country, ''))) <> cart.country_code
     or p_currency is distinct from cart.currency::text
     or char_length(coalesce(p_postal, '')) > 15 then
    raise exception 'quote_input_invalid';
  end if;
  if p_options is null or jsonb_typeof(p_options) <> 'array' then
    raise exception 'quote_input_invalid';
  end if;
  if jsonb_array_length(p_options) not between 1 and c_max_input then
    raise exception 'quote_input_invalid';
  end if;

  select jsonb_agg(jsonb_build_object('variantId', i.variant_id, 'quantity', i.quantity) order by i.created_at, i.variant_id)
    into v_lines from public.shop_cart_items i where i.cart_id = cart.id;
  if v_lines is null then
    raise exception 'checkout_blocked';
  end if;
  q := public.shop_live_lines_calc(cart.market_id, cart.country_code, cart.region, v_lines, cart.currency::text);
  v_pl := public.shop_live_provider_lines(cart.id, cart.country_code);
  if q->>'status' <> 'ok' or v_pl is null or v_pl->>'provider' is distinct from p_provider then
    raise exception 'checkout_blocked';
  end if;
  for e in select x from jsonb_array_elements(p_options) x loop
    if not public.shop_live_option_valid(e, q->'lines') then
      raise exception 'quote_input_invalid';
    end if;
  end loop;
  v_subtotal := (q->>'subtotalCents')::bigint;
  v_postal_hash := public.shop_live_postal_hash(cart.id, p_postal);

  for r in
    select z.method, z.quote_ref, z.method_name, z.shipping_cents, z.items_cents, z.line_items, z.eta_min, z.eta_max
      from (
        select t.*
          from (
            select d.*,
                   row_number() over (order by d.shipping_cents, coalesce(d.eta_max, 2147483647), d.method collate "C") as rc,
                   row_number() over (order by coalesce(d.eta_max, 2147483647), d.shipping_cents, d.method collate "C") as rf
              from (
                select distinct on (x->>'method')
                       x->>'method' as method, x->>'quoteRef' as quote_ref, nullif(btrim(coalesce(x->>'name', '')), '') as method_name,
                       (x->>'shippingCents')::bigint as shipping_cents, (x->>'itemsCents')::bigint as items_cents,
                       (select jsonb_agg(jsonb_build_object('variantId', lower(li->>'variantId'), 'itemsCents', (li->>'itemsCents')::bigint)
                                         order by lower(li->>'variantId'))
                          from jsonb_array_elements(x->'lineItems') li) as line_items,
                       case when (x->>'etaMin') is not null and (x->>'etaMax') is not null
                            then least((x->>'etaMin')::int, (x->>'etaMax')::int) else (x->>'etaMin')::int end as eta_min,
                       case when (x->>'etaMin') is not null and (x->>'etaMax') is not null
                            then greatest((x->>'etaMin')::int, (x->>'etaMax')::int) else (x->>'etaMax')::int end as eta_max
                  from jsonb_array_elements(p_options) x
                 where public.shop_live_option_ok(cart.market_id, cart.currency::text, q->'lines', x->'lineItems', (x->>'shippingCents')::bigint)
                 order by x->>'method', (x->>'shippingCents')::bigint, coalesce((x->>'etaMax')::int, 2147483647)
              ) d
          ) t
         order by (t.rc = 1 or t.rf = 1) desc, t.rc
         limit c_max_options
      ) z
     order by z.shipping_cents, coalesce(z.eta_max, 2147483647), z.method collate "C"
  loop
    v_rank := v_rank + 1;
    insert into public.shop_shipping_quotes
      (batch_id, cart_id, cart_hash, market_id, country_code, postal_hash, provider, currency, method, quote_ref, method_name,
       shipping_cents, items_cents, line_items, eta_min, eta_max, rank, created_at, expires_at)
    values (v_batch, cart.id, p_cart_hash, cart.market_id, cart.country_code, v_postal_hash, p_provider, cart.currency, r.method,
            r.quote_ref, r.method_name, r.shipping_cents, r.items_cents, r.line_items,
            r.eta_min, r.eta_max, v_rank, now(), v_expires);
    v_out := v_out || jsonb_build_array(jsonb_build_object(
      'method', r.method, 'name', r.method_name, 'shippingCents', r.shipping_cents, 'etaMin', r.eta_min, 'etaMax', r.eta_max));
  end loop;
  if v_rank = 0 then
    return jsonb_build_object('status', 'unavailable');
  end if;
  return jsonb_build_object(
    'status', 'ok',
    'currency', cart.currency::text,
    'subtotalCents', v_subtotal,
    'expiresAt', to_char(v_expires at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
    'options', v_out
  );
end $$;

create function public.shop_shipping_quotes_purge(p_limit int) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  n int;
begin
  if p_limit is null or p_limit not between 1 and 5000 then
    raise exception 'cart_purge_invalid';
  end if;
  with doomed as (
    select sq.id from public.shop_shipping_quotes sq
     where sq.expires_at <= now() - interval '24 hours'
       and not exists (select 1 from public.shop_checkouts c where c.shipping_live_quote_id = sq.id)
       and not exists (select 1 from public.orders od where od.shipment_live_quote_id = sq.id)
       and not exists (select 1 from public.order_shipping_costs oc where oc.quote_id = sq.id)
     order by sq.expires_at
     limit p_limit
  )
  delete from public.shop_shipping_quotes d using doomed x where d.id = x.id;
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function public.shop_carts_purge_expired(p_limit int) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  n int;
begin
  if p_limit is null or p_limit not between 1 and 5000 then
    raise exception 'cart_purge_invalid';
  end if;
  with doomed as (
    select id from public.shop_carts where expires_at <= now() - interval '1 day' order by expires_at limit p_limit
  )
  delete from public.shop_carts c using doomed d where c.id = d.id;
  get diagnostics n = row_count;
  perform public.shop_shipping_quotes_purge(p_limit);
  return n;
end $$;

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

create or replace function public.shop_checkout_begin(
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
  cart public.shop_carts;
  m public.markets;
  s public.shop_settings;
  lv public.legal_document_versions;
  prior public.shop_checkouts;
  o public.shop_checkouts;
  os public.payment_sessions;
  q jsonb;
  v_gate text;
  v_cur text;
  v_cart_lines jsonb;
  v_lines jsonb;
  v_methods text[];
  v_locales text[];
  v_ship jsonb;
  v_region text;
  v_first text;
  v_last text;
  v_email text;
  v_name text;
  v_phone text;
  v_req bytea;
  v_subtotal bigint;
  v_shipping bigint;
  v_id uuid;
  v_reuse uuid;
  v_ext text;
  v_stale jsonb := '[]'::jsonb;
  v_expires timestamptz;
  v_choice boolean := false;
  v_method text := nullif(btrim(coalesce(p_shipment_method, '')), '');
  v_sel text;
  v_selopt jsonb;
  v_qids bigint[];
  v_live boolean := false;
  v_hash text;
  v_postal_hash text;
  v_snap public.shop_shipping_quotes;
  v_options jsonb;
begin
  if p_idem is null or char_length(p_idem) not between 1 and 200 or p_revision is null then
    raise exception 'checkout_record_invalid';
  end if;
  if p_terms_accepted is distinct from true or p_terms_version is null then
    raise exception 'terms_not_accepted';
  end if;
  if p_ip_hash is not null and octet_length(p_ip_hash) <> 32 then
    raise exception 'checkout_record_invalid';
  end if;
  if v_method is not null and (char_length(v_method) > 200 or v_method ~ '[[:cntrl:]]') then
    raise exception 'shipping_method_invalid';
  end if;

  cart := public.shop_cart_load(p_token_hash);
  if cart.revision <> p_revision then
    raise exception 'cart_changed';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('shop_idem:' || p_idem, 0));
  v_gate := public.shop_catalog_gate(cart.market_id);
  if v_gate = 'unavailable' then
    raise exception 'store_paused';
  elsif v_gate is not null then
    raise exception 'market_not_open';
  end if;
  select * into m from public.markets where id = cart.market_id;
  select * into s from public.shop_settings;
  v_cur := cart.currency::text;
  if not exists (select 1 from public.currencies where code = v_cur and active) then
    raise exception 'currency_not_released';
  end if;

  v_choice := coalesce(m.shipping_method_choice, false) and coalesce(m.shipping_mode, 'quoted') = 'quoted';
  v_live := v_choice and coalesce(m.shipping_live_quote, false);
  if v_live then
    if v_method is null then
      raise exception 'shipping_method_invalid';
    end if;
    if p_expected_shipping_cents is null then
      raise exception 'shipping_price_changed';
    end if;
  end if;

  if p_ship_to is null or jsonb_typeof(p_ship_to) <> 'object'
     or coalesce(jsonb_typeof(p_ship_to->'firstName'), '') <> 'string'
     or coalesce(jsonb_typeof(p_ship_to->'lastName'), '') <> 'string'
     or coalesce(jsonb_typeof(p_ship_to->'line1'), '') <> 'string'
     or coalesce(jsonb_typeof(p_ship_to->'city'), '') <> 'string'
     or coalesce(jsonb_typeof(p_ship_to->'postalCode'), '') <> 'string'
     or coalesce(jsonb_typeof(p_ship_to->'country'), '') <> 'string'
     or coalesce(jsonb_typeof(p_ship_to->'line2'), 'string') not in ('string', 'null')
     or coalesce(jsonb_typeof(p_ship_to->'region'), 'string') not in ('string', 'null')
     or char_length(btrim(p_ship_to->>'firstName')) not between 1 and 25
     or char_length(btrim(p_ship_to->>'lastName')) not between 1 and 25
     or char_length(btrim(p_ship_to->>'line1')) not between 1 and 35
     or char_length(btrim(p_ship_to->>'city')) not between 1 and 30
     or char_length(btrim(p_ship_to->>'postalCode')) not between 1 and 15
     or char_length(coalesce(btrim(p_ship_to->>'line2'), '')) > 35
     or char_length(coalesce(btrim(p_ship_to->>'region'), '')) > 35
     or concat(p_ship_to->>'firstName', p_ship_to->>'lastName', p_ship_to->>'line1', p_ship_to->>'line2', p_ship_to->>'city',
               p_ship_to->>'region', p_ship_to->>'postalCode', p_ship_to->>'country') ~ '[[:cntrl:]]' then
    raise exception 'checkout_ship_to_invalid';
  end if;
  v_region := nullif(btrim(coalesce(p_ship_to->>'region', '')), '');
  if upper(btrim(p_ship_to->>'country')) in ('AU', 'CA', 'US') and v_region is null then
    raise exception 'checkout_ship_to_invalid';
  end if;
  if upper(btrim(p_ship_to->>'country')) <> cart.country_code
     or (cart.region is not null and lower(coalesce(v_region, '')) <> lower(cart.region)) then
    raise exception 'destination_not_served';
  end if;
  v_first := btrim(p_ship_to->>'firstName');
  v_last := btrim(p_ship_to->>'lastName');
  v_ship := jsonb_strip_nulls(jsonb_build_object(
    'name', v_first || ' ' || v_last,
    'firstName', v_first,
    'lastName', v_last,
    'line1', btrim(p_ship_to->>'line1'),
    'line2', nullif(btrim(coalesce(p_ship_to->>'line2', '')), ''),
    'city', btrim(p_ship_to->>'city'),
    'region', v_region,
    'postalCode', btrim(p_ship_to->>'postalCode'),
    'country', cart.country_code
  ));

  if p_customer is null or jsonb_typeof(p_customer) <> 'object'
     or coalesce(jsonb_typeof(p_customer->'email'), '') <> 'string'
     or coalesce(jsonb_typeof(p_customer->'phone'), 'string') not in ('string', 'null')
     or concat(p_customer->>'email', p_customer->>'phone') ~ '[[:cntrl:]]' then
    raise exception 'checkout_customer_invalid';
  end if;
  v_email := lower(btrim(p_customer->>'email'));
  v_name := v_first || ' ' || v_last;
  v_phone := nullif(btrim(coalesce(p_customer->>'phone', '')), '');
  if char_length(v_email) > 254 or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+$'
     or (v_phone is not null and char_length(v_phone) not between 3 and 25) then
    raise exception 'checkout_customer_invalid';
  end if;
  v_req := sha256(convert_to((jsonb_build_object(
    'ship', v_ship,
    'customer', jsonb_build_object('email', v_email, 'name', v_name, 'phone', v_phone),
    'terms', p_terms_version
  ) || case when v_choice then jsonb_build_object('shipment', v_method) else '{}'::jsonb end
    || case when v_live then jsonb_build_object('expected', p_expected_shipping_cents) else '{}'::jsonb end)::text, 'UTF8'));

  select * into prior from public.shop_checkouts where idempotency_key = p_idem;
  if found then
    if prior.cart_id is distinct from cart.id or prior.request_hash is distinct from v_req then
      raise exception 'checkout_idempotency_conflict';
    end if;
    if prior.state in ('created', 'awaiting_payment') and prior.expires_at <= now() then
      raise exception 'checkout_expired';
    end if;
    return public.shop_checkout_view(prior.id) || jsonb_build_object('replayed', true);
  end if;

  select * into lv from public.legal_document_versions where id = p_terms_version and kind = 'terms';
  v_locales := case when cardinality(m.locales) > 0 then m.locales
                    when m.default_locale is not null then array[m.default_locale]
                    else '{}'::text[] end;
  if not found
     or (cardinality(v_locales) > 0 and not (lv.locale = any (v_locales)))
     or exists (select 1 from public.legal_document_versions n
                 where n.kind = 'terms' and n.locale = lv.locale and n.published_at > lv.published_at) then
    raise exception 'legal_version_invalid';
  end if;

  select jsonb_agg(jsonb_build_object('variantId', i.variant_id, 'quantity', i.quantity) order by i.created_at, i.variant_id)
    into v_cart_lines
    from public.shop_cart_items i where i.cart_id = cart.id;
  if v_cart_lines is null then
    raise exception 'cart_empty';
  end if;

  perform 1 from public.market_variant_prices mp
   where mp.market_id = cart.market_id and mp.state = 'active' and mp.currency = v_cur
     and mp.variant_id in (select i.variant_id from public.shop_cart_items i where i.cart_id = cart.id)
     for share;
  if v_live then
    q := public.shop_live_lines_calc(cart.market_id, cart.country_code, cart.region, v_cart_lines, v_cur);
  else
    q := public.shop_quote_calc(cart.market_id, cart.country_code, cart.region, v_cart_lines, v_cur, v_method);
  end if;
  if q->>'status' <> 'ok' or q->>'currency' is distinct from v_cur then
    raise exception 'checkout_blocked';
  end if;
  if v_live then
    v_hash := public.shop_live_cart_hash(cart.id);
    v_postal_hash := public.shop_live_postal_hash(cart.id, v_ship->>'postalCode');
    select * into v_snap
      from public.shop_shipping_quotes sq
     where sq.cart_id = cart.id and sq.cart_hash = v_hash and sq.country_code = cart.country_code and sq.currency = v_cur
       and sq.postal_hash is not distinct from v_postal_hash and sq.expires_at > now()
       and sq.method = v_method
     order by sq.created_at desc, sq.id desc
     limit 1;
    if not found then
      if exists (
        select 1 from public.shop_shipping_quotes sq
         where sq.cart_id = cart.id and sq.cart_hash = v_hash and sq.country_code = cart.country_code and sq.currency = v_cur
           and sq.postal_hash is not distinct from v_postal_hash and sq.expires_at > now()) then
        raise exception 'shipping_method_unavailable';
      end if;
      raise exception 'shipping_quote_stale';
    end if;
    select jsonb_agg(jsonb_build_object('method', sq.method, 'name', sq.method_name, 'shippingCents', sq.shipping_cents,
                                        'etaMin', sq.eta_min, 'etaMax', sq.eta_max)
                     order by sq.rank)
      into v_options
      from public.shop_shipping_quotes sq where sq.batch_id = v_snap.batch_id;
    v_sel := v_snap.method;
    v_selopt := jsonb_build_object('method', v_snap.method, 'shippingCents', v_snap.shipping_cents, 'etaMin', v_snap.eta_min,
                                   'etaMax', v_snap.eta_max,
                                   'validUntil', to_char(v_snap.expires_at at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'));
  elsif v_choice then
    if v_method is not null and coalesce((q->>'shippingMethodChanged')::boolean, false) then
      raise exception 'shipping_method_unavailable';
    end if;
    v_sel := q->>'shippingSelected';
    select opt into v_selopt from jsonb_array_elements(q->'shippingOptions') opt where opt->>'method' = v_sel limit 1;
    if v_sel is null or v_selopt is null
       or (v_selopt->>'shippingCents')::bigint is distinct from (q->>'shippingCents')::bigint then
      raise exception 'checkout_blocked';
    end if;
    select coalesce(array_agg(x::bigint order by x::bigint), '{}'::bigint[]) into v_qids
      from jsonb_array_elements_text(v_selopt->'quoteIds') x;
  end if;
  select coalesce(array_agg(x.v order by x.ord), '{}'::text[]) into v_methods
    from jsonb_array_elements_text(q->'paymentMethods') with ordinality as x(v, ord);
  if cardinality(v_methods) = 0 then
    raise exception 'checkout_blocked';
  end if;

  select jsonb_agg(jsonb_build_object(
           'variantId', pv.id,
           'sku', pv.sku,
           'name', p.name,
           'unitCents', t.l->'unitPriceCents',
           'quantity', t.l->'quantity',
           'lineCents', t.l->'lineTotalCents',
           'priceRowId', mp.id,
           'priceRevision', mp.version
         ) order by t.ord)
    into v_lines
    from jsonb_array_elements(q->'lines') with ordinality as t(l, ord)
    join public.product_variants pv on pv.id = (t.l->>'variantId')::uuid
    join public.products p on p.id = pv.product_id
    join public.market_variant_prices mp
      on mp.market_id = cart.market_id and mp.variant_id = pv.id and mp.state = 'active' and mp.currency = v_cur
     and mp.price_cents = (t.l->>'unitPriceCents')::bigint;
  if v_lines is null or jsonb_array_length(v_lines) <> jsonb_array_length(q->'lines') then
    raise exception 'checkout_blocked';
  end if;
  v_subtotal := (q->>'subtotalCents')::bigint;
  if v_live then
    v_shipping := v_snap.shipping_cents;
    if v_subtotal + v_shipping > 2147483647
       or not public.shop_live_option_ok(cart.market_id, v_cur, q->'lines', v_snap.line_items, v_shipping) then
      raise exception 'checkout_blocked';
    end if;
  else
    v_shipping := case when q->>'shippingStatus' = 'charged' then (q->>'shippingCents')::bigint else 0 end;
  end if;

  if p_expected_shipping_cents is not null and p_expected_shipping_cents is distinct from v_shipping then
    raise exception 'shipping_price_changed';
  end if;

  for o in
    select * from public.shop_checkouts
     where cart_id = cart.id and state in ('created', 'awaiting_payment')
     order by created_at, id for update
  loop
    select * into os from public.payment_sessions
     where checkout_id = o.id and kind = 'checkout' and state in ('created', 'open', 'processing')
     order by created_at desc, id desc limit 1;
    if found and os.state = 'processing' then
      raise exception 'checkout_in_progress';
    end if;
    if v_reuse is null and found and o.expires_at > now() and o.request_hash = v_req and o.lines = v_lines
       and o.total_cents = v_subtotal + v_shipping and o.currency::text = v_cur
       and o.shipment_method is not distinct from v_sel then
      v_reuse := o.id;
    else
      v_ext := public.shop_checkout_expire_one(o.id);
      if v_ext is not null then
        v_stale := v_stale || to_jsonb(v_ext);
      end if;
    end if;
  end loop;
  if v_reuse is not null then
    return public.shop_checkout_view(v_reuse) || jsonb_build_object('replayed', true, 'staleExternalIds', v_stale);
  end if;

  if s.weekly_order_cap_active then
    perform pg_advisory_xact_lock(hashtextextended('shop_cap:global', 0));
    if public.shop_cap_reached() then
      return jsonb_build_object('status', 'cap_reached');
    end if;
  end if;

  v_expires := now() + make_interval(mins => s.checkout_ttl_minutes);
  insert into public.shop_checkouts
    (cart_id, market_id, currency, lines, subtotal_cents, shipping_cents, tax_cents, tax_included, total_cents,
     ship_to, customer_email, customer_name, customer_phone, locale, terms_version_id, terms_accepted_at,
     request_hash, idempotency_key, expires_at, client_ip_hash, shipment_method, shipping_eta_min, shipping_eta_max,
     shipping_options, shipping_quote_ids, shipping_quotes_valid_until, shipping_live_quote_id)
  values (cart.id, m.id, v_cur, v_lines, v_subtotal, v_shipping, 0, false, v_subtotal + v_shipping,
          v_ship, v_email, v_name, v_phone, lv.locale, lv.id, now(), v_req, p_idem, v_expires, p_ip_hash,
          v_sel, (v_selopt->>'etaMin')::int, (v_selopt->>'etaMax')::int,
          case when v_live then v_options when v_choice then q->'shippingOptions' end,
          case when v_choice and not v_live then v_qids end,
          (v_selopt->>'validUntil')::timestamptz, v_snap.id)
  returning id into v_id;

  insert into public.payment_sessions
    (provider, kind, checkout_id, amount_cents, currency, allowed_methods, expires_at, idempotency_key)
  values ('stripe', 'checkout', v_id, v_subtotal + v_shipping, v_cur, v_methods, v_expires, 'checkout:' || v_id::text);

  return public.shop_checkout_view(v_id) || jsonb_build_object('replayed', false, 'staleExternalIds', v_stale);
end $$;

create or replace function public.orders_shipping_snapshot() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c public.shop_checkouts;
begin
  new.shipment_method := null;
  new.shipment_price_cents := null;
  new.shipment_eta_min_days := null;
  new.shipment_eta_max_days := null;
  new.shipment_options := null;
  new.shipment_quotes_valid_until := null;
  new.shipment_blocked_reason := null;
  new.shipment_blocked_at := null;
  new.shipment_override_method := null;
  new.shipment_override_reason := null;
  new.shipment_override_by := null;
  new.shipment_override_at := null;
  new.shipment_live_quote_id := null;
  if new.channel = 'site' and new.idempotency_key ~ '^checkout:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    select * into c from public.shop_checkouts where id = substr(new.idempotency_key, 10)::uuid;
    if found and c.shipment_method is not null and c.currency = new.currency
       and c.state in ('awaiting_payment', 'processing', 'paid', 'review', 'expired')
       and (c.order_id is null or c.order_id = new.id) then
      new.shipment_method := c.shipment_method;
      new.shipment_price_cents := c.shipping_cents;
      new.shipment_eta_min_days := c.shipping_eta_min;
      new.shipment_eta_max_days := c.shipping_eta_max;
      new.shipment_options := c.shipping_options;
      new.shipment_quotes_valid_until := c.shipping_quotes_valid_until;
      new.shipment_live_quote_id := c.shipping_live_quote_id;
    end if;
  end if;
  return new;
end $$;

create function public.orders_live_shipping_cost() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.shipment_live_quote_id is not null then
    insert into public.order_shipping_costs (order_id, quote_id, currency, quoted_shipping_cents, expected_items_cents)
    select new.id, sq.id, sq.currency, sq.shipping_cents, sq.items_cents
      from public.shop_shipping_quotes sq
     where sq.id = new.shipment_live_quote_id
    on conflict (order_id) do nothing;
  end if;
  return new;
end $$;
create trigger orders_live_shipping_cost_trg
  after insert on public.orders
  for each row execute function public.orders_live_shipping_cost();

create or replace function public.orders_shipping_guard() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if new.shipment_method is distinct from old.shipment_method
     or new.shipment_price_cents is distinct from old.shipment_price_cents
     or new.shipment_eta_min_days is distinct from old.shipment_eta_min_days
     or new.shipment_eta_max_days is distinct from old.shipment_eta_max_days
     or new.shipment_options is distinct from old.shipment_options
     or new.shipment_quotes_valid_until is distinct from old.shipment_quotes_valid_until
     or new.shipment_live_quote_id is distinct from old.shipment_live_quote_id then
    raise exception 'order_shipping_immutable';
  end if;
  if (new.shipment_override_method is distinct from old.shipment_override_method
      or new.shipment_override_reason is distinct from old.shipment_override_reason
      or new.shipment_override_by is distinct from old.shipment_override_by
      or new.shipment_override_at is distinct from old.shipment_override_at)
     and coalesce(current_setting('app.order_shipping_override', true), '') <> '1' then
    raise exception 'order_shipping_immutable';
  end if;
  return new;
end $$;

create function public.order_shipping_billing_record(p_order uuid, p_billed_shipping bigint, p_billed_items bigint) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c public.order_shipping_costs;
begin
  if p_order is null or p_billed_shipping is null or p_billed_items is null
     or p_billed_shipping not between 0 and 2147483647 or p_billed_items not between 0 and 2147483647 then
    raise exception 'setting_invalid';
  end if;
  select * into c from public.order_shipping_costs where order_id = p_order for update;
  if not found then
    raise exception 'pod_order_invalid';
  end if;
  if c.billed_shipping_cents is not null then
    if c.billed_shipping_cents <> p_billed_shipping or c.billed_items_cents <> p_billed_items then
      raise exception 'order_shipping_immutable';
    end if;
  else
    update public.order_shipping_costs
       set billed_shipping_cents = p_billed_shipping, billed_items_cents = p_billed_items, billed_at = now()
     where order_id = p_order;
  end if;
  select * into c from public.order_shipping_costs where order_id = p_order;
  return jsonb_build_object('status', 'ok', 'shippingDriftCents', c.shipping_drift_cents, 'itemsDriftCents', c.items_drift_cents);
end $$;

create or replace function public.pod_order_method_shipping(
  p_order uuid, p_method text, p_provider text, p_env text, p_country text, p_currency text, p_current boolean
) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_cur text;
  v_base text := public.money_base_currency()::text;
  v_variants int;
  v_found int;
  v_sum bigint;
  v_live_id bigint;
  v_live_opts jsonb;
begin
  select count(distinct i.variant_id) into v_variants
    from public.order_items i where i.order_id = p_order and i.quantity - i.quantity_cancelled > 0;
  if v_variants = 0 or p_method is null then
    return null;
  end if;
  select od.shipment_live_quote_id, od.shipment_options into v_live_id, v_live_opts
    from public.orders od where od.id = p_order;
  if v_live_id is not null then
    if jsonb_typeof(v_live_opts) is distinct from 'array' then
      return null;
    end if;
    select (e->>'shippingCents')::bigint into v_sum
      from public.shop_shipping_quotes sq
      cross join jsonb_array_elements(v_live_opts) e
     where sq.id = v_live_id
       and sq.provider = p_provider and sq.country_code = p_country and sq.currency::text = p_currency
       and e->>'method' = p_method
     limit 1;
    if v_sum is null then
      return null;
    end if;
    return jsonb_build_object('cents', v_sum, 'currency', p_currency);
  end if;
  v_cur := case when exists (
      select 1
        from (select distinct i.variant_id from public.order_items i
               where i.order_id = p_order and i.quantity - i.quantity_cancelled > 0) it
        cross join lateral public.pod_priced_quotes(it.variant_id, p_country, p_env, p_provider, p_current) q
       where q.shipment_method = p_method and q.currency = p_currency)
    then p_currency else v_base end;
  select count(*), sum(t.ship * t.qty)::bigint into v_found, v_sum
    from (
      select it.qty, q.shipping_cents::bigint as ship
        from (
          select i.variant_id, sum(i.quantity)::bigint as qty
            from public.order_items i
           where i.order_id = p_order and i.quantity - i.quantity_cancelled > 0
           group by i.variant_id
        ) it
        cross join lateral public.pod_priced_quotes(it.variant_id, p_country, p_env, p_provider, p_current) q
       where q.shipment_method = p_method and q.currency = v_cur and q.shipping_cents is not null
    ) t;
  if v_found <> v_variants then
    return null;
  end if;
  return jsonb_build_object('cents', v_sum, 'currency', v_cur);
end $$;

create or replace function public.pod_send_claim(
  p_order uuid, p_actor uuid, p_manual boolean default false, p_reason text default null
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_lease constant interval := interval '10 minutes';
  v_manual boolean := coalesce(p_manual, false);
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  o public.orders;
  v_live public.pod_orders;
  v_prev public.pod_orders;
  v_resend boolean := coalesce(current_setting('app.pod_resend', true), '') = '1';
  v_attempt int;
  v_pod public.pod_orders;
  v_blockers text[];
  v_provider text;
  v_env text;
  v_country text;
  v_addr jsonb;
  v_email text;
  v_phone text;
  v_phone_c text;
  v_name text;
  v_first text;
  v_last text;
  v_method text;
  v_ship jsonb;
  v_item public.order_items;
  v_link public.pod_variant_links;
  v_file public.print_files;
  v_stored text;
  v_quote jsonb;
  v_q_cents bigint;
begin
  if p_order is null or p_actor is null
     or not exists (select 1 from public.profiles pr where pr.id = p_actor and pr.status = 'approved') then
    raise exception 'pod_send_actor_invalid';
  end if;
  if v_manual then
    if v_reason is null or char_length(v_reason) < 3 or char_length(v_reason) > 300 then
      raise exception 'pod_send_reason_required';
    end if;
    if not exists (
         select 1 from public.profiles pr
           join public.roles r on r.id = pr.role_id
          where pr.id = p_actor and pr.status = 'approved'
            and ((r.key = 'admin' and r.is_system)
                 or exists (select 1 from public.role_actions ra where ra.role_id = r.id and ra.action_key = 'pod.send'))) then
      raise exception 'pod_send_actor_invalid';
    end if;
  else
    v_reason := null;
  end if;

  select * into o from public.orders where id = p_order for no key update;
  if not found then
    raise exception 'pod_order_invalid';
  end if;

  select * into v_live from public.pod_orders
   where order_id = p_order and state not in ('superseded', 'canceled') for update;
  if found and v_live.state = 'submitting' then
    if v_live.lease_expires_at > now() then
      return jsonb_build_object('status', 'in_progress', 'pod_order_id', v_live.id, 'reference_id', v_live.reference_id);
    end if;
    update public.pod_orders set lease_expires_at = now() + c_lease where id = v_live.id;
    return jsonb_build_object('status', 'resume') || public.pod_send_payload(v_live.id);
  end if;
  if not found then
    select * into v_prev from public.pod_orders where order_id = p_order order by attempt_no desc limit 1;
    if found and not (v_resend and v_prev.state = 'superseded') then
      return jsonb_build_object('status', 'blocked', 'blockers', jsonb_build_array('already_sent'));
    end if;
  end if;

  v_blockers := public.pod_send_gate(p_order, v_manual, v_reason);
  if cardinality(v_blockers) > 0 then
    return jsonb_build_object('status', 'blocked', 'blockers', to_jsonb(v_blockers));
  end if;

  select l.provider into v_provider
    from public.order_items i
    join public.pod_variant_links l on l.variant_id = i.variant_id and l.status = 'verified'
   where i.order_id = p_order and i.quantity - i.quantity_cancelled > 0
   order by i.line_no limit 1;
  if v_provider is null then
    raise exception 'pod_order_invalid';
  end if;
  select pp.environment into v_env from public.pod_providers pp where pp.code = v_provider and pp.active;
  if not found then
    raise exception 'pod_provider_inactive';
  end if;

  v_addr := case when jsonb_typeof(o.delivery_address) = 'object' then o.delivery_address else '{}'::jsonb end;
  v_country := upper(btrim(coalesce(v_addr ->> 'country', '')));
  select c.customer_email, c.customer_phone into v_email, v_phone
    from public.shop_checkouts c where c.order_id = p_order order by c.created_at desc limit 1;
  if v_email is null and o.customer_id is not null then
    select cu.email, cu.phone into v_email, v_phone_c from public.customers cu where cu.id = o.customer_id;
    v_phone := coalesce(nullif(btrim(coalesce(v_phone, '')), ''), v_phone_c);
  end if;
  v_email := nullif(btrim(coalesce(v_email, '')), '');
  v_name := nullif(btrim(coalesce(v_addr ->> 'recipient', v_addr ->> 'name', '')), '');
  v_first := nullif(btrim(coalesce(v_addr ->> 'firstName', '')), '');
  v_last := nullif(btrim(coalesce(v_addr ->> 'lastName', '')), '');
  if v_email is null or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+$' or char_length(v_email) > 254
     or v_name is null
     or nullif(btrim(coalesce(v_addr ->> 'line1', '')), '') is null
     or nullif(btrim(coalesce(v_addr ->> 'city', '')), '') is null
     or nullif(btrim(coalesce(v_addr ->> 'postalCode', '')), '') is null
     or v_country !~ '^[A-Z]{2}$' then
    raise exception 'pod_recipient_invalid';
  end if;
  v_ship := jsonb_strip_nulls(jsonb_build_object(
    'name', v_name,
    'firstName', case when v_first is not null and v_last is not null then v_first end,
    'lastName', case when v_first is not null and v_last is not null then v_last end,
    'email', v_email,
    'phone', nullif(btrim(coalesce(v_phone, '')), ''),
    'line1', btrim(v_addr ->> 'line1'),
    'line2', nullif(btrim(coalesce(v_addr ->> 'line2', '')), ''),
    'city', btrim(v_addr ->> 'city'),
    'region', nullif(btrim(coalesce(v_addr ->> 'region', '')), ''),
    'postalCode', btrim(v_addr ->> 'postalCode'),
    'country', v_country));

  v_stored := coalesce(o.shipment_override_method, o.shipment_method);
  if v_stored is not null then
    v_quote := public.pod_order_method_shipping(p_order, v_stored, v_provider, v_env, v_country, o.currency::text, false);
    if v_quote is null then
      update public.orders
         set shipment_blocked_reason = 'pod_shipment_method_missing', shipment_blocked_at = now()
       where id = p_order and shipment_blocked_reason is distinct from 'pod_shipment_method_missing';
      return jsonb_build_object('status', 'blocked', 'blockers', jsonb_build_array('pod_shipment_method_missing'));
    end if;
    v_method := v_stored;
    if v_quote->>'currency' = o.currency::text then
      v_q_cents := (v_quote->>'cents')::bigint;
    end if;
    if o.shipment_blocked_reason is not null then
      update public.orders set shipment_blocked_reason = null, shipment_blocked_at = null where id = p_order;
    end if;
  else
    with lines as (
      select distinct i.variant_id from public.order_items i
       where i.order_id = p_order and i.quantity - i.quantity_cancelled > 0
    ), latest as (
      select distinct on (q.variant_id, q.shipment_method) q.variant_id, q.shipment_method, q.shipping_cents
        from public.pod_cost_quotes q
        join lines l on l.variant_id = q.variant_id
        join public.pod_variant_links lk on lk.id = q.link_id and lk.status = 'verified' and lk.product_uid = q.product_uid
       where q.provider = v_provider and q.environment = v_env and q.country_code = v_country
         and q.currency = o.currency and q.quoted_at > now() - interval '7 days'
         and q.shipment_method is not null
       order by q.variant_id, q.shipment_method, q.quoted_at desc, q.id desc
    )
    select t.shipment_method into v_method
      from latest t
     group by t.shipment_method
    having count(*) = (select count(*) from lines)
     order by sum(coalesce(t.shipping_cents, 2147483647)::bigint), t.shipment_method
     limit 1;
  end if;
  if v_method is null then
    raise exception 'pod_shipment_method_missing';
  end if;

  v_attempt := coalesce(v_prev.attempt_no, 0) + 1;
  insert into public.pod_orders
    (order_id, provider, attempt_no, reference_id, ship_to, shipment_method, currency, sent_by, manual_send, manual_reason,
     confirmed_previous_failed_by, confirmed_previous_failed_at, resend_searched_reference, resend_searched_at,
     shipment_quoted_cents, shipment_charged_cents, shipment_drift_cents)
  values (p_order, v_provider, v_attempt, o.number || case when v_attempt = 1 then '' else '-R' || v_attempt end, v_ship,
          v_method, o.currency, p_actor, v_manual, v_reason,
          case when v_attempt > 1 then p_actor end, case when v_attempt > 1 then now() end,
          case when v_attempt > 1 then v_prev.reference_id end,
          case when v_attempt > 1 then coalesce(nullif(current_setting('app.pod_resend_searched_at', true), '')::timestamptz, now()) end,
          v_q_cents, case when v_q_cents is not null then o.shipment_price_cents end,
          case when v_q_cents is not null and o.shipment_price_cents is not null then v_q_cents - o.shipment_price_cents end)
  returning * into v_pod;

  for v_item in
    select * from public.order_items where order_id = p_order and quantity - quantity_cancelled > 0 order by line_no
  loop
    select * into v_link from public.pod_variant_links
     where variant_id = v_item.variant_id and provider = v_provider and status = 'verified';
    select f.* into v_file from public.print_files f
     where f.link_id = v_link.id and f.variant_id = v_item.variant_id and f.status = 'ready'
       and case when v_item.art_approval or v_item.offer = 'custom'
             then exists (select 1 from public.order_attachments oa where oa.id = f.order_attachment_id and oa.order_id = p_order)
             else f.order_attachment_id is null
                  or exists (select 1 from public.order_attachments oa where oa.id = f.order_attachment_id and oa.order_id = p_order)
           end
     order by (f.order_attachment_id is not null) desc, f.created_at desc, f.id
     limit 1;
    if not found then
      raise exception 'pod_item_invalid';
    end if;
    insert into public.pod_order_items
      (pod_order_id, order_id, order_item_id, item_reference, product_uid, quantity, print_file_id)
    values (v_pod.id, p_order, v_item.id, v_pod.reference_id || '-' || v_item.line_no, v_link.product_uid,
            v_item.quantity - v_item.quantity_cancelled, v_file.id);
  end loop;

  update public.pod_orders set state = 'submitting', lease_expires_at = now() + c_lease where id = v_pod.id;
  return jsonb_build_object('status', 'claimed') || public.pod_send_payload(v_pod.id);
end $$;

alter table public.customer_addresses
  add column first_name text,
  add column last_name text,
  add constraint customer_addresses_first_name_chk check (first_name is null or char_length(first_name) between 1 and 25),
  add constraint customer_addresses_last_name_chk check (last_name is null or char_length(last_name) between 1 and 25);

create or replace function public.customer_address_normalise(p_address jsonb) returns jsonb
language plpgsql immutable set search_path = public, pg_temp as $$
declare
  v_label text;
  v_line2 text;
  v_region text;
  v_first text;
  v_last text;
  v_country text;
begin
  if p_address is null or jsonb_typeof(p_address) <> 'object'
     or coalesce(jsonb_typeof(p_address->'firstName'), '') <> 'string'
     or coalesce(jsonb_typeof(p_address->'lastName'), '') <> 'string'
     or coalesce(jsonb_typeof(p_address->'line1'), '') <> 'string'
     or coalesce(jsonb_typeof(p_address->'city'), '') <> 'string'
     or coalesce(jsonb_typeof(p_address->'postalCode'), '') <> 'string'
     or coalesce(jsonb_typeof(p_address->'country'), '') <> 'string'
     or coalesce(jsonb_typeof(p_address->'line2'), 'string') not in ('string', 'null')
     or coalesce(jsonb_typeof(p_address->'region'), 'string') not in ('string', 'null')
     or coalesce(jsonb_typeof(p_address->'label'), 'string') not in ('string', 'null')
     or char_length(btrim(p_address->>'firstName')) not between 1 and 25
     or char_length(btrim(p_address->>'lastName')) not between 1 and 25
     or char_length(btrim(p_address->>'line1')) not between 1 and 35
     or char_length(btrim(p_address->>'city')) not between 1 and 30
     or char_length(btrim(p_address->>'postalCode')) not between 1 and 15
     or char_length(coalesce(btrim(p_address->>'line2'), '')) > 35
     or char_length(coalesce(btrim(p_address->>'region'), '')) > 35
     or char_length(coalesce(btrim(p_address->>'label'), '')) > 40
     or btrim(p_address->>'country') !~ '^[A-Za-z]{2}$'
     or concat(p_address->>'firstName', p_address->>'lastName', p_address->>'line1', p_address->>'line2', p_address->>'city',
               p_address->>'region', p_address->>'postalCode', p_address->>'country', p_address->>'label') ~ '[[:cntrl:]]' then
    return null;
  end if;
  v_first := btrim(p_address->>'firstName');
  v_last := btrim(p_address->>'lastName');
  v_label := nullif(btrim(coalesce(p_address->>'label', '')), '');
  v_line2 := nullif(btrim(coalesce(p_address->>'line2', '')), '');
  v_region := nullif(btrim(coalesce(p_address->>'region', '')), '');
  v_country := upper(btrim(p_address->>'country'));
  if v_country in ('AU', 'CA', 'US') and v_region is null then
    return null;
  end if;
  return jsonb_build_object(
    'label', v_label,
    'name', v_first || ' ' || v_last,
    'firstName', v_first,
    'lastName', v_last,
    'line1', btrim(p_address->>'line1'),
    'line2', v_line2,
    'city', btrim(p_address->>'city'),
    'region', v_region,
    'postalCode', btrim(p_address->>'postalCode'),
    'country', v_country);
end $$;

create or replace function public.customer_address_json(p_row public.customer_addresses) returns jsonb
language sql immutable set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'id', p_row.id,
    'label', p_row.label,
    'name', p_row.name,
    'firstName', p_row.first_name,
    'lastName', p_row.last_name,
    'line1', p_row.line1,
    'line2', p_row.line2,
    'city', p_row.city,
    'region', p_row.region,
    'postalCode', p_row.postal_code,
    'country', p_row.country,
    'version', p_row.version,
    'isDefault', p_row.is_default)
$$;

create or replace function public.customer_addresses_create(p_token_hash bytea, p_address jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_limit constant int := 5;
  v_account uuid := public.customer_session_account(p_token_hash);
  v_clean jsonb;
  v_count int;
  v_row public.customer_addresses;
begin
  if v_account is null then
    return jsonb_build_object('status', 'none');
  end if;
  v_clean := public.customer_address_normalise(p_address);
  if v_clean is null then
    return jsonb_build_object('status', 'invalid');
  end if;
  perform 1 from public.customer_accounts where id = v_account for update;
  select count(*) into v_count from public.customer_addresses where account_id = v_account;
  if v_count >= c_limit then
    return jsonb_build_object('status', 'limit');
  end if;
  insert into public.customer_addresses
    (account_id, label, name, first_name, last_name, line1, line2, city, region, postal_code, country, is_default)
  values (v_account, v_clean->>'label', v_clean->>'name', v_clean->>'firstName', v_clean->>'lastName', v_clean->>'line1',
          v_clean->>'line2', v_clean->>'city', v_clean->>'region', v_clean->>'postalCode', v_clean->>'country',
          not exists (select 1 from public.customer_addresses where account_id = v_account and is_default))
  returning * into v_row;
  return jsonb_build_object('status', 'ok', 'item', public.customer_address_json(v_row));
end $$;

create or replace function public.customer_addresses_update(p_token_hash bytea, p_id uuid, p_version int, p_address jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_account uuid := public.customer_session_account(p_token_hash);
  v_clean jsonb;
  v_row public.customer_addresses;
begin
  if v_account is null then
    return jsonb_build_object('status', 'none');
  end if;
  if p_id is null or p_version is null or p_version < 1 then
    return jsonb_build_object('status', 'invalid');
  end if;
  v_clean := public.customer_address_normalise(p_address);
  if v_clean is null then
    return jsonb_build_object('status', 'invalid');
  end if;
  perform 1 from public.customer_accounts where id = v_account for update;
  update public.customer_addresses
     set label = v_clean->>'label', name = v_clean->>'name', first_name = v_clean->>'firstName', last_name = v_clean->>'lastName',
         line1 = v_clean->>'line1', line2 = v_clean->>'line2',
         city = v_clean->>'city', region = v_clean->>'region', postal_code = v_clean->>'postalCode',
         country = v_clean->>'country', version = version + 1, updated_at = now()
   where id = p_id and account_id = v_account and version = p_version
  returning * into v_row;
  if found then
    return jsonb_build_object('status', 'ok', 'item', public.customer_address_json(v_row));
  end if;
  if exists (select 1 from public.customer_addresses where id = p_id and account_id = v_account) then
    return jsonb_build_object('status', 'conflict');
  end if;
  return jsonb_build_object('status', 'not_found');
end $$;

revoke all on function public.market_shipping_live_set(uuid, boolean, text, int) from public, anon;
grant execute on function public.market_shipping_live_set(uuid, boolean, text, int) to authenticated;
revoke all on function public.shop_shipping_quotes_immutable() from public, anon, authenticated, service_role;
revoke all on function public.order_shipping_costs_guard() from public, anon, authenticated, service_role;
revoke all on function public.orders_live_shipping_cost() from public, anon, authenticated, service_role;
revoke all on function public.shop_live_postal_norm(text) from public, anon, authenticated, service_role;
revoke all on function public.shop_live_postal_hash(uuid, text) from public, anon, authenticated, service_role;
revoke all on function public.shop_live_cart_hash(uuid) from public, anon, authenticated, service_role;
revoke all on function public.shop_live_provider_lines(uuid, text) from public, anon, authenticated, service_role;
revoke all on function public.shop_live_lines_calc(uuid, text, text, jsonb, text) from public, anon, authenticated, service_role;
revoke all on function public.shop_live_option_valid(jsonb, jsonb) from public, anon, authenticated, service_role;
revoke all on function public.shop_live_option_ok(uuid, text, jsonb, jsonb, bigint) from public, anon, authenticated, service_role;
revoke all on function public.shop_live_quote_context(bytea, text) from public, anon, authenticated, service_role;
revoke all on function public.shop_live_quote_record(bytea, text, text, text, text, text, jsonb) from public, anon, authenticated, service_role;
revoke all on function public.shop_shipping_quotes_purge(int) from public, anon, authenticated;
revoke all on function public.order_shipping_billing_record(uuid, bigint, bigint) from public, anon, authenticated;
grant execute on function public.shop_live_quote_context(bytea, text) to service_role;
grant execute on function public.shop_live_quote_record(bytea, text, text, text, text, text, jsonb) to service_role;
grant execute on function public.shop_shipping_quotes_purge(int) to service_role;
grant execute on function public.order_shipping_billing_record(uuid, bigint, bigint) to service_role;
