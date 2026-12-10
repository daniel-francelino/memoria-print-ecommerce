alter table public.shop_carts
  add column account_id uuid references public.customer_accounts (id) on delete cascade;
create unique index shop_carts_account_uniq on public.shop_carts (account_id) where account_id is not null;

create table public.shop_cart_handles (
  token_hash bytea primary key check (octet_length(token_hash) = 32),
  cart_id    uuid not null references public.shop_carts (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index shop_cart_handles_cart_idx on public.shop_cart_handles (cart_id, created_at);
alter table public.shop_cart_handles enable row level security;
revoke all on table public.shop_cart_handles from public, anon, authenticated, service_role;

create or replace function public.shop_carts_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  c char(2);
  mc char(3);
begin
  if tg_op = 'INSERT' then
    select country_code, currency into c, mc from public.markets where id = new.market_id;
    if c is null or c <> new.country_code then
      raise exception 'cart_market_mismatch';
    end if;
    new.currency := coalesce(new.currency, mc);
    if not exists (select 1 from public.currencies where code = new.currency and active) then
      raise exception 'currency_not_released';
    end if;
    if exists (select 1 from public.shop_cart_handles where token_hash = new.token_hash) then
      raise exception 'cart_token_conflict';
    end if;
  elsif new.id is distinct from old.id or new.token_hash is distinct from old.token_hash
        or new.created_at is distinct from old.created_at then
    raise exception 'cart_immutable';
  elsif old.account_id is not null and new.account_id is distinct from old.account_id then
    raise exception 'cart_immutable';
  elsif new.currency is distinct from old.currency
        and not exists (select 1 from public.currencies where code = new.currency and active) then
    raise exception 'currency_not_released';
  end if;
  return new;
end $$;

create function public.shop_cart_handles_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_max constant int := 20;
begin
  perform 1 from public.shop_carts where id = new.cart_id for update;
  if not found then
    raise exception 'cart_not_found';
  end if;
  if exists (select 1 from public.shop_carts where token_hash = new.token_hash) then
    raise exception 'cart_token_conflict';
  end if;
  if (select count(*) from public.shop_cart_handles where cart_id = new.cart_id) >= c_max then
    raise exception 'cart_handle_limit';
  end if;
  return new;
end $$;

create trigger shop_cart_handles_guard_trg
  before insert on public.shop_cart_handles
  for each row execute function public.shop_cart_handles_guard();

create or replace function public.shop_cart_load(p_token_hash bytea) returns public.shop_carts
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c public.shop_carts;
begin
  if p_token_hash is null or octet_length(p_token_hash) <> 32 then
    raise exception 'cart_not_found';
  end if;
  select * into c from public.shop_carts where token_hash = p_token_hash for update;
  if not found then
    select k.* into c
      from public.shop_cart_handles h
      join public.shop_carts k on k.id = h.cart_id
     where h.token_hash = p_token_hash
       for update of k;
  end if;
  if not found or c.expires_at <= now() then
    raise exception 'cart_not_found';
  end if;
  return c;
end $$;

create function public.shop_cart_claim(p_token_hash bytea, p_session_hash bytea, p_new_token_hash bytea) returns jsonb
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

revoke all on function public.shop_cart_handles_guard() from public, anon, authenticated;
revoke all on function public.shop_cart_claim(bytea, bytea, bytea) from public, anon, authenticated;
grant execute on function public.shop_cart_claim(bytea, bytea, bytea) to service_role;
