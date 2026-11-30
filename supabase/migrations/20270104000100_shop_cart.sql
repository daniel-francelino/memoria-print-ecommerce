-- L30 (Phase 3, T3.4): anonymous cart. Existing migrations are untouched. Nothing here is executed against a database yet.
--   * Only service_role may call shop_cart_*: the server function computes the SHA-256 of the cookie token and passes the hash. The browser never sees a hash or cart id.
--   * Carts keep variant + market + quantity; added_price_* is a display snapshot only. Prices shown are recomputed per read; internal reasons never leave (an item is only available or not).
--   * Same variant added twice sums quantities (DI-28); limits come from the L28 triggers (DI-29). Every successful write slides expires_at by shop_settings.cart_ttl_days.
--   * The token hash is immutable (L28 trigger), so rotation = new cart; expired carts are removed by shop_carts_purge_expired.
--   * rate_limit_purge and shop_carts_purge_expired run from the shop.purge job (hourly via pg_cron when available).
-- New error codes: cart_item_not_found, cart_purge_invalid. Reused: cart_not_found, cart_market_mismatch, cart_quantity_invalid, item_unavailable, market_not_open, store_paused.

create function public.shop_cart_load(p_token_hash bytea) returns public.shop_carts
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c public.shop_carts;
begin
  if p_token_hash is null or octet_length(p_token_hash) <> 32 then
    raise exception 'cart_not_found';
  end if;
  select * into c from public.shop_carts where token_hash = p_token_hash for update;
  if not found or c.expires_at <= now() then
    raise exception 'cart_not_found';
  end if;
  return c;
end $$;

create function public.shop_cart_view(p_cart uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c public.shop_carts;
  m public.markets;
  v_items jsonb;
begin
  select * into c from public.shop_carts where id = p_cart;
  select * into m from public.markets where id = c.market_id;
  select coalesce(jsonb_agg(jsonb_build_object(
           'variantId', i.variant_id,
           'productId', p.id,
           'productName', p.name,
           'sku', pv.sku,
           'quantity', i.quantity,
           'available', pr.price is not null,
           'unitPriceCents', pr.price,
           'lineCents', case when pr.price is null then null else pr.price::bigint * i.quantity end
         ) order by i.created_at, i.variant_id), '[]'::jsonb)
    into v_items
    from public.shop_cart_items i
    join public.product_variants pv on pv.id = i.variant_id
    join public.products p on p.id = pv.product_id
    cross join lateral (select public.shop_variant_public_price(i.variant_id, c.market_id) as price) pr
   where i.cart_id = c.id;
  return jsonb_build_object(
    'marketId', c.market_id,
    'countryCode', c.country_code,
    'currency', m.currency::text,
    'revision', c.revision,
    'expiresAt', c.expires_at,
    'items', v_items
  );
end $$;

create function public.shop_cart_touch(p_cart uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  s public.shop_settings;
begin
  select * into s from public.shop_settings;
  update public.shop_carts
     set revision = revision + 1,
         last_seen_at = now(),
         expires_at = now() + make_interval(days => s.cart_ttl_days)
   where id = p_cart;
end $$;

create function public.shop_cart_gate(p_market uuid) returns void
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  g text := public.shop_catalog_gate(p_market);
begin
  if g = 'unavailable' then
    raise exception 'store_paused';
  elsif g is not null then
    raise exception 'market_not_open';
  end if;
end $$;

create function public.shop_cart_create(p_token_hash bytea, p_market uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  s public.shop_settings;
  m public.markets;
  v_id uuid;
begin
  if p_token_hash is null or octet_length(p_token_hash) <> 32 or p_market is null then
    raise exception 'cart_not_found';
  end if;
  perform public.shop_cart_gate(p_market);
  select * into m from public.markets where id = p_market;
  select * into s from public.shop_settings;
  insert into public.shop_carts (token_hash, market_id, country_code, expires_at)
  values (p_token_hash, m.id, m.country_code, now() + make_interval(days => s.cart_ttl_days))
  returning id into v_id;
  return public.shop_cart_view(v_id);
end $$;

create function public.shop_cart_get(p_token_hash bytea) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c public.shop_carts;
begin
  c := public.shop_cart_load(p_token_hash);
  update public.shop_carts set last_seen_at = now() where id = c.id;
  return public.shop_cart_view(c.id);
end $$;

create function public.shop_cart_add(p_token_hash bytea, p_market uuid, p_variant uuid, p_quantity int) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c public.shop_carts;
  v_price int;
  v_version int;
begin
  if p_quantity is null or p_quantity < 1 or p_quantity > 999 then
    raise exception 'cart_quantity_invalid';
  end if;
  c := public.shop_cart_load(p_token_hash);
  if p_market is distinct from c.market_id then
    raise exception 'cart_market_mismatch';
  end if;
  perform public.shop_cart_gate(c.market_id);
  v_price := public.shop_variant_public_price(p_variant, c.market_id);
  if v_price is null or not exists (
    select 1
      from public.product_variants pv
      join public.products p on p.id = pv.product_id and p.offer = 'authorial'
      join public.markets m on m.id = c.market_id and 'authorial' = any (m.offers)
     where pv.id = p_variant
  ) then
    raise exception 'item_unavailable';
  end if;
  select version into v_version from public.market_variant_prices
   where market_id = c.market_id and variant_id = p_variant and state = 'active';
  if exists (select 1 from public.shop_cart_items where cart_id = c.id and variant_id = p_variant) then
    update public.shop_cart_items set quantity = quantity + p_quantity where cart_id = c.id and variant_id = p_variant;
  else
    insert into public.shop_cart_items (cart_id, variant_id, quantity, added_price_cents, added_price_revision)
    values (c.id, p_variant, p_quantity, v_price, v_version);
  end if;
  perform public.shop_cart_touch(c.id);
  return public.shop_cart_view(c.id);
end $$;

create function public.shop_cart_set_quantity(p_token_hash bytea, p_variant uuid, p_quantity int) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c public.shop_carts;
  v_old int;
begin
  if p_quantity is null or p_quantity < 1 or p_quantity > 999 then
    raise exception 'cart_quantity_invalid';
  end if;
  c := public.shop_cart_load(p_token_hash);
  select quantity into v_old from public.shop_cart_items where cart_id = c.id and variant_id = p_variant;
  if not found then
    raise exception 'cart_item_not_found';
  end if;
  if p_quantity > v_old then
    perform public.shop_cart_gate(c.market_id);
  end if;
  update public.shop_cart_items set quantity = p_quantity where cart_id = c.id and variant_id = p_variant;
  perform public.shop_cart_touch(c.id);
  return public.shop_cart_view(c.id);
end $$;

create function public.shop_cart_remove(p_token_hash bytea, p_variant uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c public.shop_carts;
begin
  c := public.shop_cart_load(p_token_hash);
  delete from public.shop_cart_items where cart_id = c.id and variant_id = p_variant;
  if not found then
    raise exception 'cart_item_not_found';
  end if;
  perform public.shop_cart_touch(c.id);
  return public.shop_cart_view(c.id);
end $$;

create function public.shop_cart_clear(p_token_hash bytea) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c public.shop_carts;
begin
  c := public.shop_cart_load(p_token_hash);
  delete from public.shop_cart_items where cart_id = c.id;
  perform public.shop_cart_touch(c.id);
  return public.shop_cart_view(c.id);
end $$;

create function public.shop_carts_purge_expired(p_limit int) returns int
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
  return n;
end $$;

revoke all on function public.shop_cart_load(bytea) from public, anon, authenticated, service_role;
revoke all on function public.shop_cart_view(uuid) from public, anon, authenticated, service_role;
revoke all on function public.shop_cart_touch(uuid) from public, anon, authenticated, service_role;
revoke all on function public.shop_cart_gate(uuid) from public, anon, authenticated, service_role;
revoke all on function public.shop_cart_create(bytea, uuid) from public, anon, authenticated;
revoke all on function public.shop_cart_get(bytea) from public, anon, authenticated;
revoke all on function public.shop_cart_add(bytea, uuid, uuid, int) from public, anon, authenticated;
revoke all on function public.shop_cart_set_quantity(bytea, uuid, int) from public, anon, authenticated;
revoke all on function public.shop_cart_remove(bytea, uuid) from public, anon, authenticated;
revoke all on function public.shop_cart_clear(bytea) from public, anon, authenticated;
revoke all on function public.shop_carts_purge_expired(int) from public, anon, authenticated;
grant execute on function public.shop_cart_create(bytea, uuid) to service_role;
grant execute on function public.shop_cart_get(bytea) to service_role;
grant execute on function public.shop_cart_add(bytea, uuid, uuid, int) to service_role;
grant execute on function public.shop_cart_set_quantity(bytea, uuid, int) to service_role;
grant execute on function public.shop_cart_remove(bytea, uuid) to service_role;
grant execute on function public.shop_cart_clear(bytea) to service_role;
grant execute on function public.shop_carts_purge_expired(int) to service_role;

do $$
begin
  create extension if not exists pg_cron;
  if exists (select 1 from cron.job where jobname = 'shop-purge') then
    perform cron.unschedule('shop-purge');
  end if;
  perform cron.schedule(
    'shop-purge',
    '17 * * * *',
    $cmd$select public.jobs_enqueue('shop.purge', 'shop.purge:' || floor(extract(epoch from now()) / 3600)::bigint::text)$cmd$
  );
exception
  when undefined_file or feature_not_supported or insufficient_privilege or invalid_schema_name or undefined_table then
    raise notice 'pg_cron unavailable (%): enqueue shop.purge (hourly) another way.', sqlerrm;
end $$;
