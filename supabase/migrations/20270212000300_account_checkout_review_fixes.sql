-- Account required to buy, review fixes (docs/espacos/shop-account-required-checkout.md). Never edits an older migration.
--   * shop_cart_claim live-checkout check: awaiting_payment and processing are live regardless of expires_at (a late webhook can still pay);
--     created stays bounded by expires_at. It covers both the guest cart and the account cart, also when the account cart is the survivor.
--   * Nothing merged into the account cart (only a handle added to it): no re-price pass and no shop_cart_touch / revision bump.
--   * The re-price pass caps the quantity with least(quantity, max_quantity_per_item), so a lowered setting cannot make it fail.
--   * Counters: merged = lines carried over, dropped = lines removed, capped (new, additive) = lines whose quantity was truncated.
--     The merge applies the re-price availability predicate (shop_cart_line_price) before inserting, so an unavailable line neither takes a
--     line-cap slot nor is counted twice.
--   * Lock order: shop_checkout_settle locks the checkout, then touches its cart; the claim used to lock the carts, then the foreign key
--     (on delete set null) locked the checkouts of the deleted cart: a deadlock cycle. The claim now locks the settle-reachable checkouts
--     (expired, review, paid, failed) of both carts in id order before it locks the carts. Live states are refused before any delete.
--   * shop_checkout_begin is no longer executable by service_role: the only entry is shop_checkout_begin_account (security definer).

create function public.shop_cart_line_price(p_variant uuid, p_market uuid, p_currency text, out price_cents int, out version int)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  price_cents := public.shop_variant_public_price(p_variant, p_market, p_currency);
  version := null;
  if price_cents is not null then
    select p.version into version from public.market_variant_prices p
     where p.market_id = p_market and p.variant_id = p_variant and p.currency = p_currency and p.state = 'active';
  end if;
  if price_cents is null or version is null or not exists (
    select 1
      from public.product_variants pv
      join public.products pr on pr.id = pv.product_id and pr.offer = 'authorial'
      join public.markets m on m.id = p_market and 'authorial' = any (m.offers)
     where pv.id = p_variant
  ) then
    price_cents := null;
    version := null;
  end if;
end $$;

revoke all on function public.shop_cart_line_price(uuid, uuid, text) from public, anon, authenticated, service_role;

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
  v_capped int := 0;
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
  v_qty int;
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
    if v_g is not null and v_a is not null and v_g <> v_a then
      perform 1 from public.shop_checkouts c
       where c.cart_id in (v_g, v_a) and c.state in ('expired', 'review', 'paid', 'failed')
       order by c.id for update;
    end if;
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
    return public.shop_cart_view(g.id) || jsonb_build_object('merged', 0, 'dropped', 0, 'capped', 0);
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
    return public.shop_cart_view(a.id) || jsonb_build_object('merged', 0, 'dropped', 0, 'capped', 0);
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
        where k.cart_id in (g.id, a.id)
          and (k.state in ('awaiting_payment', 'processing')
               or (k.state = 'created' and k.expires_at > now()))) then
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
          select lp.price_cents, lp.version into v_price, v_version
            from public.shop_cart_line_price(r.variant_id, g.market_id, g.currency::text) lp;
          if v_price is null then
            v_dropped := v_dropped + 1;
            continue;
          end if;
          select quantity into v_sum from public.shop_cart_items where cart_id = g.id and variant_id = r.variant_id;
          if found then
            v_qty := least(v_sum + r.quantity, s.max_quantity_per_item);
            if v_sum + r.quantity > s.max_quantity_per_item then
              v_capped := v_capped + 1;
            end if;
            update public.shop_cart_items set quantity = v_qty where cart_id = g.id and variant_id = r.variant_id;
            v_merged := v_merged + 1;
          elsif (select count(*) from public.shop_cart_items where cart_id = g.id) >= s.max_cart_lines then
            v_dropped := v_dropped + 1;
          else
            insert into public.shop_cart_items (cart_id, variant_id, quantity, added_price_cents, added_price_revision)
            values (g.id, r.variant_id, least(r.quantity, s.max_quantity_per_item), v_price, v_version);
            if r.quantity > s.max_quantity_per_item then
              v_capped := v_capped + 1;
            end if;
            v_merged := v_merged + 1;
          end if;
        end loop;
      else
        select count(*) into v_dropped from public.shop_cart_items where cart_id = a.id;
      end if;
    end if;

    update public.shop_cart_handles set cart_id = v_survivor where cart_id = v_loser;
    update public.shop_cart_handles set created_at = now() where token_hash = p_token_hash and cart_id = v_survivor;
    delete from public.shop_carts where id = v_loser;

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
    select * into sv from public.shop_carts where id = v_survivor;
    for r in
      select i.variant_id, i.quantity from public.shop_cart_items i where i.cart_id = v_survivor
    loop
      select lp.price_cents, lp.version into v_price, v_version
        from public.shop_cart_line_price(r.variant_id, sv.market_id, sv.currency::text) lp;
      if v_price is null then
        delete from public.shop_cart_items where cart_id = v_survivor and variant_id = r.variant_id;
        v_dropped := v_dropped + 1;
      else
        if r.quantity > s.max_quantity_per_item then
          v_capped := v_capped + 1;
        end if;
        update public.shop_cart_items
           set quantity = least(quantity, s.max_quantity_per_item), added_price_cents = v_price, added_price_revision = v_version
         where cart_id = v_survivor and variant_id = r.variant_id;
      end if;
    end loop;
    perform public.shop_cart_touch(v_survivor);
  end if;

  return public.shop_cart_view(v_survivor) || jsonb_build_object('merged', v_merged, 'dropped', v_dropped, 'capped', v_capped);
end $$;

revoke execute on function public.shop_checkout_begin(bytea, int, text, jsonb, jsonb, uuid, boolean, bytea, text, bigint) from service_role;
