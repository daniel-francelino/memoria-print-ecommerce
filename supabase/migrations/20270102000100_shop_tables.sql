-- L28 (Phase 3): shop tables. Existing migrations are untouched. Nothing here is executed against a database yet.
--   * shop_settings (singleton, owner-editable, version-locked): store pause, per-item and per-cart limits (DI-29), cart and
--     checkout lifetimes (DI-12, DI-33: checkout >= 31 min), retention seeds (DI-14), weekly order cap seed (DI-12, inactive),
--     pod_auto_send (DI-16, off). multi_currency_ready and quote_max_age_* stay in market_settings (L05/L10), not duplicated.
--   * legal_document_versions: immutable proof of what was accepted (hash only; text lives in the CMS). Published by function.
--   * shop_carts / shop_cart_items: token only as SHA-256 hash; limits enforced by trigger (the L30 functions add the rest).
--   * shop_checkouts: immutable intent (paid_at is set exactly in paid/review; late payment: expired -> paid/review). After insert only state, paid_at, order_id (and cart_id -> null when the cart is purged)
--     may change; state moves along the L18/architecture 4.1 machine; created -> awaiting_payment needs a matching live session.
--   * payment_sessions.checkout_id gets its foreign key (open since L18/L19) and a trigger: a checkout session must carry the
--     checkout total and currency (L19 F8).
--   * rate_limit_hits + rate_limit_hit / rate_limit_purge (service_role only; not in the ServiceRpc allowlist until a caller exists).
-- Checkout lines contract (jsonb array, 1..20): { variantId, sku, name, unitCents, quantity, lineCents, priceRowId, priceRevision };
--   lineCents = unitCents * quantity, subtotal_cents = sum(lineCents), quantity within shop_settings.max_quantity_per_item.
-- Error codes: shop_record_immutable, cart_not_found, cart_immutable, cart_market_mismatch, cart_too_many_lines, cart_quantity_too_large,
--   checkout_record_invalid, checkout_lines_invalid, checkout_immutable, checkout_state_transition_invalid,
--   checkout_session_missing, store_paused, market_not_open, currency_mismatch, legal_version_invalid, legal_version_duplicate,
--   payment_session_checkout_mismatch, rate_limit_invalid, plus existing forbidden, setting_invalid, version_conflict.

-- Settings -----------------------------------------------------------------------------------------------------------

create table public.shop_settings (
  singleton                  boolean primary key default true check (singleton),
  store_paused               boolean not null default false,
  max_quantity_per_item      int not null default 10 check (max_quantity_per_item between 1 and 999),
  max_cart_lines             int not null default 20 check (max_cart_lines between 1 and 20),
  cart_ttl_days              int not null default 30 check (cart_ttl_days between 1 and 365),
  checkout_ttl_minutes       int not null default 31 check (checkout_ttl_minutes between 31 and 1440),
  weekly_order_cap_default   int not null default 10 check (weekly_order_cap_default between 1 and 100000),
  weekly_order_cap_active    boolean not null default false,
  checkout_retention_days    int not null default 30 check (checkout_retention_days between 1 and 3650),
  checkout_retention_active  boolean not null default false,
  pii_retention_days         int check (pii_retention_days is null or pii_retention_days between 1 and 36500),
  pod_auto_send              boolean not null default false,
  version                    int not null default 1,
  updated_at                 timestamptz not null default now(),
  updated_by                 uuid
);
insert into public.shop_settings (singleton) values (true);

create function public.shop_block_change() returns trigger
language plpgsql as $$
begin
  raise exception 'shop_record_immutable';
end $$;

create trigger shop_settings_no_delete_trg
  before delete on public.shop_settings for each row execute function public.shop_block_change();
create trigger shop_settings_no_truncate_trg
  before truncate on public.shop_settings for each statement execute function public.shop_block_change();

create function public.shop_settings_set(p_patch jsonb, p_version int) returns void
language plpgsql security definer set search_path = public as $$
declare
  s public.shop_settings;
  allowed text[] := array[
    'store_paused', 'max_quantity_per_item', 'max_cart_lines', 'cart_ttl_days', 'checkout_ttl_minutes',
    'weekly_order_cap_default', 'weekly_order_cap_active', 'checkout_retention_days', 'checkout_retention_active',
    'pii_retention_days', 'pod_auto_send'
  ];
begin
  if not public.has_action('shop.manage') then
    raise exception 'forbidden';
  end if;
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' or p_patch = '{}'::jsonb then
    raise exception 'setting_invalid';
  end if;
  if exists (select 1 from jsonb_object_keys(p_patch) k where k <> all (allowed)) then
    raise exception 'setting_invalid';
  end if;

  select * into s from public.shop_settings for update;
  if p_version is not null and s.version <> p_version then
    raise exception 'version_conflict';
  end if;

  begin
    update public.shop_settings set
      store_paused = case when p_patch ? 'store_paused' then (p_patch->>'store_paused')::boolean else store_paused end,
      max_quantity_per_item = case when p_patch ? 'max_quantity_per_item'
                                   then (p_patch->>'max_quantity_per_item')::int else max_quantity_per_item end,
      max_cart_lines = case when p_patch ? 'max_cart_lines' then (p_patch->>'max_cart_lines')::int else max_cart_lines end,
      cart_ttl_days = case when p_patch ? 'cart_ttl_days' then (p_patch->>'cart_ttl_days')::int else cart_ttl_days end,
      checkout_ttl_minutes = case when p_patch ? 'checkout_ttl_minutes'
                                  then (p_patch->>'checkout_ttl_minutes')::int else checkout_ttl_minutes end,
      weekly_order_cap_default = case when p_patch ? 'weekly_order_cap_default'
                                      then (p_patch->>'weekly_order_cap_default')::int else weekly_order_cap_default end,
      weekly_order_cap_active = case when p_patch ? 'weekly_order_cap_active'
                                     then (p_patch->>'weekly_order_cap_active')::boolean else weekly_order_cap_active end,
      checkout_retention_days = case when p_patch ? 'checkout_retention_days'
                                     then (p_patch->>'checkout_retention_days')::int else checkout_retention_days end,
      checkout_retention_active = case when p_patch ? 'checkout_retention_active'
                                       then (p_patch->>'checkout_retention_active')::boolean else checkout_retention_active end,
      pii_retention_days = case when p_patch ? 'pii_retention_days'
                                then (p_patch->>'pii_retention_days')::int else pii_retention_days end,
      pod_auto_send = case when p_patch ? 'pod_auto_send' then (p_patch->>'pod_auto_send')::boolean else pod_auto_send end,
      version = version + 1,
      updated_at = now(),
      updated_by = auth.uid();
  exception
    when check_violation or not_null_violation or invalid_text_representation or numeric_value_out_of_range
      or invalid_parameter_value or datatype_mismatch then
      raise exception 'setting_invalid';
  end;
end $$;

-- Legal document versions --------------------------------------------------------------------------------------------

create table public.legal_document_versions (
  id            uuid primary key default gen_random_uuid(),
  kind          text not null check (kind in ('terms', 'privacy', 'returns')),
  locale        text not null check (locale ~ '^[a-z]{2}(-[A-Z]{2})?$'),
  version_label text not null check (char_length(version_label) between 1 and 40),
  content_hash  text not null check (content_hash ~ '^[0-9a-f]{64}$'),
  source_ref    text check (source_ref is null or char_length(source_ref) between 1 and 200),
  published_at  timestamptz not null default now(),
  published_by  uuid,
  constraint legal_document_versions_label_uniq unique (kind, locale, version_label)
);
create index legal_document_versions_current_idx on public.legal_document_versions (kind, locale, published_at desc);

create trigger legal_document_versions_immutable_trg
  before update or delete on public.legal_document_versions
  for each row execute function public.shop_block_change();
create trigger legal_document_versions_no_truncate_trg
  before truncate on public.legal_document_versions
  for each statement execute function public.shop_block_change();

create function public.legal_document_publish(
  p_kind text, p_locale text, p_label text, p_hash text, p_source_ref text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v uuid;
begin
  if not public.has_action('shop.manage') then
    raise exception 'forbidden';
  end if;
  begin
    insert into public.legal_document_versions (kind, locale, version_label, content_hash, source_ref, published_by)
    values (p_kind, p_locale, btrim(p_label), p_hash, nullif(btrim(p_source_ref), ''), auth.uid())
    returning id into v;
  exception
    when unique_violation then
      raise exception 'legal_version_duplicate';
    when check_violation or not_null_violation or string_data_right_truncation then
      raise exception 'legal_version_invalid';
  end;
  return v;
end $$;

-- Carts --------------------------------------------------------------------------------------------------------------

create table public.shop_carts (
  id           uuid primary key default gen_random_uuid(),
  token_hash   bytea not null constraint shop_carts_token_hash_uniq unique
                 check (octet_length(token_hash) = 32),
  market_id    uuid not null references public.markets (id) on delete restrict,
  country_code char(2) not null check (country_code ~ '^[A-Z]{2}$'),
  region       text check (region is null or char_length(region) between 1 and 80),
  revision     int not null default 1 check (revision >= 1),
  expires_at   timestamptz not null,
  last_seen_at timestamptz not null default now(),
  created_at   timestamptz not null default now(),
  constraint shop_carts_expiry_check check (expires_at > created_at)
);
create index shop_carts_expiry_idx on public.shop_carts (expires_at);
create index shop_carts_market_idx on public.shop_carts (market_id);

create table public.shop_cart_items (
  cart_id              uuid not null references public.shop_carts (id) on delete cascade,
  variant_id           uuid not null references public.product_variants (id) on delete restrict,
  quantity             int not null check (quantity between 1 and 999),
  added_price_cents    bigint not null check (added_price_cents between 1 and 2147483647),
  added_price_revision int not null check (added_price_revision >= 1),
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  primary key (cart_id, variant_id)
);
create index shop_cart_items_variant_idx on public.shop_cart_items (variant_id);

create function public.shop_carts_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  c char(2);
begin
  if tg_op = 'INSERT' then
    select country_code into c from public.markets where id = new.market_id;
    if c is null or c <> new.country_code then
      raise exception 'cart_market_mismatch';
    end if;
  elsif new.id is distinct from old.id or new.token_hash is distinct from old.token_hash
        or new.created_at is distinct from old.created_at then
    raise exception 'cart_immutable';
  end if;
  return new;
end $$;

create function public.shop_cart_items_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  s public.shop_settings;
  n int;
begin
  perform 1 from public.shop_carts where id = new.cart_id for update;
  if not found then
    raise exception 'cart_not_found';
  end if;
  select * into s from public.shop_settings;
  if tg_op = 'UPDATE' and (new.cart_id is distinct from old.cart_id or new.variant_id is distinct from old.variant_id) then
    raise exception 'cart_immutable';
  end if;
  if new.quantity > s.max_quantity_per_item then
    raise exception 'cart_quantity_too_large';
  end if;
  if tg_op = 'INSERT' then
    select count(*) into n from public.shop_cart_items where cart_id = new.cart_id;
    if n >= s.max_cart_lines then
      raise exception 'cart_too_many_lines';
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;

create trigger shop_carts_guard_trg
  before insert or update on public.shop_carts
  for each row execute function public.shop_carts_guard();
create trigger shop_cart_items_guard_trg
  before insert or update on public.shop_cart_items
  for each row execute function public.shop_cart_items_guard();

-- Checkouts ----------------------------------------------------------------------------------------------------------

create table public.shop_checkouts (
  id                 uuid primary key default gen_random_uuid(),
  cart_id            uuid references public.shop_carts (id) on delete set null,
  market_id          uuid not null references public.markets (id) on delete restrict,
  state              text not null default 'created'
                       constraint shop_checkouts_state_check
                       check (state in ('created', 'awaiting_payment', 'processing', 'paid', 'expired', 'failed', 'review')),
  currency           char(3) not null references public.currencies (code) on delete restrict,
  lines              jsonb not null constraint shop_checkouts_lines_check
                       check (jsonb_typeof(lines) = 'array' and jsonb_array_length(lines) between 1 and 20
                              and pg_column_size(lines) <= 20000),
  subtotal_cents     bigint not null constraint shop_checkouts_subtotal_check
                       check (subtotal_cents between 1 and 2147483647),
  shipping_cents     bigint not null constraint shop_checkouts_shipping_check
                       check (shipping_cents between 0 and 2147483647),
  tax_cents          bigint not null constraint shop_checkouts_tax_check check (tax_cents between 0 and 2147483647),
  tax_included       boolean not null,
  duty_estimate_cents bigint constraint shop_checkouts_duty_check
                       check (duty_estimate_cents is null or duty_estimate_cents between 0 and 2147483647),
  total_cents        bigint not null constraint shop_checkouts_total_check check (total_cents between 1 and 2147483647),
  shipping_rate_id   uuid references public.market_shipping_rates (id) on delete restrict,
  eta_min_days       int constraint shop_checkouts_eta_min_check check (eta_min_days is null or eta_min_days between 0 and 365),
  eta_max_days       int constraint shop_checkouts_eta_max_check check (eta_max_days is null or eta_max_days between 0 and 365),
  ship_to            jsonb not null constraint shop_checkouts_ship_to_check
                       check (jsonb_typeof(ship_to) = 'object' and pg_column_size(ship_to) <= 4000),
  customer_email     text not null constraint shop_checkouts_email_check
                       check (char_length(customer_email) <= 254 and customer_email ~ '^[^@[:space:]]+@[^@[:space:]]+$'),
  customer_name      text not null constraint shop_checkouts_name_check check (char_length(btrim(customer_name)) between 1 and 120),
  customer_phone     text constraint shop_checkouts_phone_check
                       check (customer_phone is null or char_length(customer_phone) between 3 and 40),
  locale             text not null constraint shop_checkouts_locale_check check (locale ~ '^[a-z]{2}(-[A-Z]{2})?$'),
  terms_version_id   uuid not null references public.legal_document_versions (id) on delete restrict,
  terms_accepted_at  timestamptz not null,
  idempotency_key    text not null constraint shop_checkouts_idempotency_key_check
                       check (char_length(idempotency_key) between 1 and 200),
  expires_at         timestamptz not null,
  paid_at            timestamptz,
  order_id           uuid references public.orders (id) on delete restrict,
  client_ip_hash     bytea constraint shop_checkouts_ip_hash_check
                       check (client_ip_hash is null or octet_length(client_ip_hash) = 32),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  constraint shop_checkouts_idempotency_uniq unique (idempotency_key),
  constraint shop_checkouts_order_uniq unique (order_id),
  constraint shop_checkouts_total_sum_check
    check (total_cents = subtotal_cents + shipping_cents + case when tax_included then 0 else tax_cents end),
  constraint shop_checkouts_eta_order_check check (eta_min_days is null or eta_max_days is null or eta_min_days <= eta_max_days),
  constraint shop_checkouts_expiry_check check (expires_at > created_at),
  constraint shop_checkouts_paid_check check ((paid_at is not null) = (state in ('paid', 'review'))),
  constraint shop_checkouts_order_state_check check (order_id is null or (state = 'paid' and paid_at is not null))
);
create index shop_checkouts_open_expiry_idx on public.shop_checkouts (expires_at)
  where state in ('created', 'awaiting_payment', 'processing');
create index shop_checkouts_market_week_idx on public.shop_checkouts (market_id, state, created_at);
create index shop_checkouts_cart_idx on public.shop_checkouts (cart_id) where cart_id is not null;
create index shop_checkouts_email_idx on public.shop_checkouts (lower(customer_email), created_at);
create index shop_checkouts_terms_idx on public.shop_checkouts (terms_version_id);

create function public.shop_checkouts_lines_valid(
  p_lines jsonb, p_subtotal bigint, p_max_quantity int, p_max_lines int
) returns boolean
language plpgsql immutable set search_path = public as $$
declare
  e jsonb;
  total bigint := 0;
  q int;
  unit bigint;
  line bigint;
  seen text[] := '{}'::text[];
  c_uuid constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
begin
  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) not between 1 and p_max_lines
     or pg_column_size(p_lines) > 20000 then
    return false;
  end if;
  for e in select value from jsonb_array_elements(p_lines) loop
    if jsonb_typeof(e) <> 'object' or (select count(*) from jsonb_object_keys(e)) <> 8
       or jsonb_typeof(e->'variantId') is distinct from 'string' or (e->>'variantId') !~ c_uuid
       or jsonb_typeof(e->'priceRowId') is distinct from 'string' or (e->>'priceRowId') !~ c_uuid
       or jsonb_typeof(e->'sku') is distinct from 'string' or jsonb_typeof(e->'name') is distinct from 'string'
       or char_length(e->>'sku') not between 1 and 80 or char_length(e->>'name') not between 1 and 200
       or jsonb_typeof(e->'quantity') is distinct from 'number' or jsonb_typeof(e->'unitCents') is distinct from 'number'
       or jsonb_typeof(e->'lineCents') is distinct from 'number'
       or jsonb_typeof(e->'priceRevision') is distinct from 'number'
       or (e->>'quantity') !~ '^[0-9]{1,4}$' or (e->>'unitCents') !~ '^[0-9]{1,10}$'
       or (e->>'lineCents') !~ '^[0-9]{1,10}$' or (e->>'priceRevision') !~ '^[0-9]{1,9}$' then
      return false;
    end if;
    if (e->>'variantId') = any (seen) then
      return false;
    end if;
    seen := array_append(seen, e->>'variantId');
    q := (e->>'quantity')::int;
    unit := (e->>'unitCents')::bigint;
    line := (e->>'lineCents')::bigint;
    if q < 1 or q > p_max_quantity or unit < 1 or line <> unit * q then
      return false;
    end if;
    total := total + line;
  end loop;
  return total = p_subtotal;
end $$;

create function public.shop_checkouts_guard() returns trigger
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
         'created>awaiting_payment', 'created>expired', 'awaiting_payment>processing', 'awaiting_payment>paid',
         'awaiting_payment>review', 'awaiting_payment>expired', 'awaiting_payment>failed', 'processing>paid',
         'processing>review', 'processing>expired', 'processing>failed', 'expired>paid', 'expired>review',
         'paid>review', 'review>paid'])) then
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

create trigger shop_checkouts_a_currency_guard_trg
  before insert on public.shop_checkouts
  for each row execute function public.money_currency_guard();
create trigger shop_checkouts_b_guard_trg
  before insert or update on public.shop_checkouts
  for each row execute function public.shop_checkouts_guard();
create trigger shop_checkouts_no_delete_trg
  before delete on public.shop_checkouts for each row execute function public.shop_block_change();
create trigger shop_checkouts_no_truncate_trg
  before truncate on public.shop_checkouts for each statement execute function public.shop_block_change();

-- Checkout sessions: foreign key and total/currency match (L19 F8) ---------------------------------------------------------

alter table public.payment_sessions
  add constraint payment_sessions_checkout_fkey
  foreign key (checkout_id) references public.shop_checkouts (id) on delete restrict;

create function public.payment_sessions_checkout_match() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  c public.shop_checkouts;
begin
  if new.kind <> 'checkout' or new.checkout_id is null then
    return new;
  end if;
  select * into c from public.shop_checkouts where id = new.checkout_id for share;
  if not found or c.state not in ('created', 'awaiting_payment')
     or c.total_cents <> new.amount_cents or c.currency <> new.currency or new.expires_at > c.expires_at then
    raise exception 'payment_session_checkout_mismatch';
  end if;
  return new;
end $$;

create trigger payment_sessions_c_checkout_match_trg
  before insert on public.payment_sessions
  for each row execute function public.payment_sessions_checkout_match();

-- Rate limit ---------------------------------------------------------------------------------------------------------

create table public.rate_limit_hits (
  key          text not null check (char_length(key) between 1 and 200),
  window_start timestamptz not null,
  count        int not null default 1 check (count >= 1),
  primary key (key, window_start)
);
create index rate_limit_hits_window_idx on public.rate_limit_hits (window_start);

create function public.rate_limit_hit(p_key text, p_limit int, p_window interval) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  secs int;
  w timestamptz;
  n int;
begin
  if p_key is null or char_length(p_key) not between 1 and 200 or p_limit is null or p_limit not between 1 and 100000
     or p_window is null or p_window < interval '1 second' or p_window > interval '1 day' then
    raise exception 'rate_limit_invalid';
  end if;
  secs := greatest(floor(extract(epoch from p_window))::int, 1);
  w := to_timestamp(floor(extract(epoch from now()) / secs) * secs);
  insert into public.rate_limit_hits as h (key, window_start) values (p_key, w)
  on conflict (key, window_start) do update set count = h.count + 1
  returning count into n;
  return jsonb_build_object(
    'allowed', n <= p_limit,
    'count', n,
    'retryAfterSeconds', greatest(ceil(extract(epoch from (w + make_interval(secs => secs) - now())))::int, 1)
  );
end $$;

create function public.rate_limit_purge(p_older_than interval) returns int
language plpgsql security definer set search_path = public as $$
declare
  n int;
begin
  if p_older_than is null or p_older_than < interval '1 hour' then
    raise exception 'rate_limit_invalid';
  end if;
  delete from public.rate_limit_hits where window_start < now() - p_older_than;
  get diagnostics n = row_count;
  return n;
end $$;

-- RLS and grants -----------------------------------------------------------------------------------------------------

alter table public.shop_settings enable row level security;
alter table public.legal_document_versions enable row level security;
alter table public.shop_carts enable row level security;
alter table public.shop_cart_items enable row level security;
alter table public.shop_checkouts enable row level security;
alter table public.rate_limit_hits enable row level security;

create policy "read shop settings" on public.shop_settings for select to authenticated using (public.has_action('shop.view'));
create policy "read legal versions" on public.legal_document_versions
  for select to authenticated using (public.has_action('shop.view'));
create policy "read shop carts" on public.shop_carts for select to authenticated using (public.has_action('shop.view'));
create policy "read shop cart items" on public.shop_cart_items
  for select to authenticated using (public.has_action('shop.view'));
create policy "read shop checkouts" on public.shop_checkouts
  for select to authenticated using (public.has_action('shop.view'));

revoke all on table public.shop_settings, public.legal_document_versions, public.shop_carts, public.shop_cart_items,
  public.shop_checkouts, public.rate_limit_hits from public, anon, authenticated, service_role;
grant select on table public.shop_settings, public.legal_document_versions, public.shop_carts, public.shop_cart_items,
  public.shop_checkouts to authenticated;

revoke all on function public.shop_block_change() from public, anon, authenticated;
revoke all on function public.shop_carts_guard() from public, anon, authenticated;
revoke all on function public.shop_cart_items_guard() from public, anon, authenticated;
revoke all on function public.shop_checkouts_lines_valid(jsonb, bigint, int, int) from public, anon, authenticated;
revoke all on function public.shop_checkouts_guard() from public, anon, authenticated;
revoke all on function public.payment_sessions_checkout_match() from public, anon, authenticated;

revoke all on function public.shop_settings_set(jsonb, int) from public, anon;
grant execute on function public.shop_settings_set(jsonb, int) to authenticated;
revoke all on function public.legal_document_publish(text, text, text, text, text) from public, anon;
grant execute on function public.legal_document_publish(text, text, text, text, text) to authenticated;

revoke all on function public.rate_limit_hit(text, int, interval) from public, anon, authenticated;
grant execute on function public.rate_limit_hit(text, int, interval) to service_role;
revoke all on function public.rate_limit_purge(interval) from public, anon, authenticated;
grant execute on function public.rate_limit_purge(interval) to service_role;
