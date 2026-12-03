-- Customer area P1 (F8 favorites, CAP-8). Existing migrations are untouched. Nothing here is executed against a database yet.
--   * customer_favorites holds only (account id, product id, created_at). RLS on, no policy, every grant revoked: closed to anon,
--     authenticated and service_role; only the security definer functions below touch it.
--   * Both foreign keys cascade. customer_account_erase (20270202000800) deletes the customer_accounts row, so erasure removes the
--     favorites without editing that function. A deleted product removes its favorites too.
--   * Every function takes the session token hash and resolves the account in SQL (customer_session_account); the app never passes an
--     account id. Service role only. Read functions do not extend the session.
--   * customer_favorites_set(token, product, on): idempotent add or remove. Adding checks the product is active and authorial and
--     enforces the per-account limit under a row lock on the account. A foreign, unknown or inactive product answers not_found.
--   * customer_favorites_ids(token): the product ids of the account, for the heart state. Separate from the cached public catalog.
--   * customer_favorites_list(token, market): current price and availability come from shop_product, the same source the product page
--     uses. A product that is not buyable in the market is dropped from the answer without a reason.
--   * No new price or write path to the cart or checkout: the bag still goes through shop_cart_add.
-- Answers: ok | none (no valid session) | invalid | not_found | limit.

create table public.customer_favorites (
  account_id uuid not null references public.customer_accounts (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (account_id, product_id)
);

create index customer_favorites_account_created_idx on public.customer_favorites (account_id, created_at desc);

alter table public.customer_favorites enable row level security;
revoke all on table public.customer_favorites from public, anon, authenticated, service_role;

create function public.customer_favorites_set(p_token_hash bytea, p_product uuid, p_on boolean) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_limit constant int := 50;
  v_account uuid := public.customer_session_account(p_token_hash);
begin
  if v_account is null then
    return jsonb_build_object('status', 'none');
  end if;
  if p_product is null or p_on is null then
    return jsonb_build_object('status', 'invalid');
  end if;
  perform 1 from public.customer_accounts where id = v_account for update;
  if not p_on then
    delete from public.customer_favorites where account_id = v_account and product_id = p_product;
    return jsonb_build_object('status', 'ok');
  end if;
  if exists (select 1 from public.customer_favorites where account_id = v_account and product_id = p_product) then
    return jsonb_build_object('status', 'ok');
  end if;
  if not exists (
    select 1 from public.products p where p.id = p_product and p.status = 'active' and p.offer = 'authorial'
  ) then
    return jsonb_build_object('status', 'not_found');
  end if;
  if (select count(*) from public.customer_favorites where account_id = v_account) >= c_limit then
    return jsonb_build_object('status', 'limit');
  end if;
  insert into public.customer_favorites (account_id, product_id) values (v_account, p_product);
  return jsonb_build_object('status', 'ok');
end $$;

create function public.customer_favorites_ids(p_token_hash bytea) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_account uuid := public.customer_session_account(p_token_hash);
begin
  if v_account is null then
    return jsonb_build_object('status', 'none');
  end if;
  return jsonb_build_object('status', 'ok', 'ids', coalesce((
    select jsonb_agg(f.product_id order by f.created_at desc, f.product_id)
      from public.customer_favorites f
     where f.account_id = v_account
  ), '[]'::jsonb));
end $$;

create function public.customer_favorites_list(p_token_hash bytea, p_market uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_account uuid := public.customer_session_account(p_token_hash);
  v_currency text;
  v_items jsonb := '[]'::jsonb;
  f record;
  s jsonb;
  v_variants jsonb;
begin
  if v_account is null then
    return jsonb_build_object('status', 'none');
  end if;
  if p_market is null then
    return jsonb_build_object('status', 'invalid');
  end if;
  for f in
    select product_id from public.customer_favorites
     where account_id = v_account
     order by created_at desc, product_id
  loop
    s := public.shop_product(p_market, f.product_id);
    if s ->> 'status' <> 'ok' then
      continue;
    end if;
    v_currency := s ->> 'currency';
    v_variants := s -> 'product' -> 'variants';
    v_items := v_items || jsonb_build_array(jsonb_build_object(
      'productId', f.product_id,
      'name', s -> 'product' ->> 'name',
      'fromPriceCents', (select min((x ->> 'priceCents')::int) from jsonb_array_elements(v_variants) x),
      'variantCount', jsonb_array_length(v_variants),
      'variantId', case when jsonb_array_length(v_variants) = 1 then v_variants -> 0 ->> 'id' else null end));
  end loop;
  return jsonb_build_object('status', 'ok', 'currency', v_currency, 'items', v_items);
end $$;

revoke all on function public.customer_favorites_set(bytea, uuid, boolean) from public, anon, authenticated;
revoke all on function public.customer_favorites_ids(bytea) from public, anon, authenticated;
revoke all on function public.customer_favorites_list(bytea, uuid) from public, anon, authenticated;
grant execute on function public.customer_favorites_set(bytea, uuid, boolean) to service_role;
grant execute on function public.customer_favorites_ids(bytea) to service_role;
grant execute on function public.customer_favorites_list(bytea, uuid) to service_role;
