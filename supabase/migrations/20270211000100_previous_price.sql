create or replace function public.market_variant_prices_guard() returns trigger
language plpgsql as $$
begin
  if old.state = 'retired'
     or new.market_id <> old.market_id
     or new.variant_id <> old.variant_id
     or new.created_at <> old.created_at
     or (old.activated_at is not null and new.activated_at is distinct from old.activated_at)
     or (old.state = 'active'
         and (new.state <> 'retired' or new.price_cents <> old.price_cents or new.currency <> old.currency)) then
    raise exception 'forbidden';
  end if;
  return new;
end $$;

create index market_variant_prices_history_idx
  on public.market_variant_prices (market_id, variant_id, currency, activated_at)
  where activated_at is not null;

create function public.shop_variant_previous_price(p_variant uuid, p_market uuid, p_currency text, p_at timestamptz)
returns int
language plpgsql stable security definer set search_path = public as $$
declare
  c_window constant interval := interval '30 days';
  c_display constant interval := interval '30 days';
  v_cur text;
  v_public_start timestamptz;
  v_price int;
  v_run_start timestamptz;
  v_covered boolean;
  v_ref int;
begin
  if p_variant is null or p_market is null or p_at is null then
    return null;
  end if;
  v_cur := coalesce(nullif(upper(btrim(coalesce(p_currency, ''))), ''),
                    (select m.currency::text from public.markets m where m.id = p_market));
  if v_cur is null or public.shop_variant_public_price(p_variant, p_market, v_cur) is null then
    return null;
  end if;
  select min(l.created_at) into v_public_start
    from public.market_state_log l
   where l.market_id = p_market and l.to_state in ('pilot', 'open');
  if v_public_start is null then
    return null;
  end if;

  with ordered as (
    select p.price_cents, p.activated_at, p.retired_at, p.state,
           lag(p.price_cents) over w as prev_price,
           row_number() over (order by p.activated_at desc, p.created_at desc, p.id desc) as rev_pos
      from public.market_variant_prices p
     where p.market_id = p_market and p.variant_id = p_variant and p.currency = v_cur
       and p.activated_at is not null and p.state in ('active', 'retired')
    window w as (order by p.activated_at, p.created_at, p.id)
  ), runs as (
    select o.*, sum(case when o.prev_price is distinct from o.price_cents then 1 else 0 end)
                  over (order by o.activated_at, rev_pos desc) as run_no
      from ordered o
  ), last_run as (
    select r.run_no from runs r where r.rev_pos = 1 and r.state = 'active'
  ), cur as (
    select r.price_cents, min(r.activated_at) as run_start
      from runs r join last_run lr on lr.run_no = r.run_no
     group by r.price_cents
  ), earlier as (
    select r.price_cents, greatest(r.activated_at, v_public_start) as s,
           coalesce(r.retired_at, 'infinity'::timestamptz) as e
      from runs r
     where r.run_no < (select run_no from last_run)
  ), valid as (
    select * from earlier where s < e
  )
  select cur.price_cents, cur.run_start,
         (select min(v.s) from valid v) <= cur.run_start - c_window,
         (select min(v.price_cents) from valid v where v.s < cur.run_start and v.e > cur.run_start - c_window)
    into v_price, v_run_start, v_covered, v_ref
    from cur;

  if v_price is null or v_ref is null or v_covered is not true then
    return null;
  end if;
  if p_at >= v_run_start + c_display or v_price >= v_ref then
    return null;
  end if;
  return v_ref;
end $$;

revoke all on function public.shop_variant_previous_price(uuid, uuid, text, timestamptz) from public, anon, authenticated;

create or replace function public.shop_catalog(
  p_market uuid, p_search text, p_limit int, p_offset int, p_currency text, p_locale text
) returns jsonb
language plpgsql stable security definer set search_path = public set statement_timeout = '3s' as $$
declare
  c_default_limit constant int := 24;
  c_max_limit constant int := 48;
  c_max_offset constant int := 10000;
  c_max_search constant int := 80;
  v_search text := nullif(btrim(coalesce(p_search, '')), '');
  v_limit int := coalesce(p_limit, c_default_limit);
  v_offset int := coalesce(p_offset, 0);
  v_loc text := case when lower(btrim(coalesce(p_locale, ''))) in ('pt', 'en', 'es')
                     then lower(btrim(p_locale)) else 'pt' end;
  v_gate text;
  v_pattern text;
  v_total bigint;
  v_items jsonb;
  v_cur text;
  v_now timestamptz := now();
  m public.markets;
begin
  if v_limit not between 1 and c_max_limit or v_offset not between 0 and c_max_offset
     or (v_search is not null and char_length(v_search) > c_max_search) then
    raise exception 'catalog_input_invalid';
  end if;
  v_gate := public.shop_catalog_gate(p_market);
  if v_gate is not null then
    return jsonb_build_object('status', v_gate, 'currency', null, 'total', 0, 'items', '[]'::jsonb);
  end if;
  select * into m from public.markets where id = p_market;
  v_cur := coalesce(nullif(upper(btrim(coalesce(p_currency, ''))), ''), m.currency::text);
  if p_currency is not null
     and not exists (select 1 from public.currencies c where c.code = v_cur and c.active) then
    raise exception 'currency_not_released';
  end if;
  v_pattern := case when v_search is null then null
                    else '%' || replace(replace(replace(v_search, '\', '\\'), '%', '\%'), '_', '\_') || '%' end;

  with ready as (
    select p.id, p.name, min(pr.price) as from_cents, count(*) as variants
      from public.products p
      join public.product_variants pv on pv.product_id = p.id and pv.status = 'active'
      cross join lateral (select public.shop_variant_public_price(pv.id, m.id, v_cur) as price) pr
     where p.status = 'active' and p.offer = 'authorial' and 'authorial' = any (m.offers)
       and (v_pattern is null or p.name ilike v_pattern)
       and pr.price is not null
     group by p.id, p.name
  ), page as (
    select * from ready order by name, id limit v_limit offset v_offset
  )
  select (select count(*) from ready),
         coalesce((select jsonb_agg(jsonb_build_object(
                     'id', g.id,
                     'name', g.name,
                     'slug', coalesce(
                       (select s.slug from public.product_slugs s where s.product_id = g.id and s.locale = v_loc),
                       (select s.slug from public.product_slugs s where s.product_id = g.id and s.locale = 'pt')),
                     'slugs', coalesce(
                       (select jsonb_object_agg(s.locale, s.slug) from public.product_slugs s where s.product_id = g.id),
                       '{}'::jsonb),
                     'fromPriceCents', g.from_cents,
                     'previousPriceCents', (
                       select case when bool_and(x.prev is not null) then min(x.prev) end
                         from (
                           select public.shop_variant_previous_price(pv.id, m.id, v_cur, v_now) as prev
                             from public.product_variants pv
                            where pv.product_id = g.id and pv.status = 'active'
                              and public.shop_variant_public_price(pv.id, m.id, v_cur) = g.from_cents
                         ) x),
                     'variantCount', g.variants
                   ) order by g.name, g.id) from page g), '[]'::jsonb)
    into v_total, v_items;

  return jsonb_build_object('status', 'ok', 'currency', v_cur, 'total', v_total, 'items', v_items);
end $$;

create or replace function public.shop_product(p_market uuid, p_product uuid, p_currency text, p_locale text) returns jsonb
language plpgsql stable security definer set search_path = public set statement_timeout = '3s' as $$
declare
  v_gate text;
  v_cur text;
  v_loc text := case when lower(btrim(coalesce(p_locale, ''))) in ('pt', 'en', 'es')
                     then lower(btrim(p_locale)) else 'pt' end;
  m public.markets;
  p public.products;
  v_variants jsonb;
  v_now timestamptz := now();
begin
  v_gate := public.shop_catalog_gate(p_market);
  if v_gate is not null then
    return jsonb_build_object('status', v_gate, 'currency', null, 'product', null);
  end if;
  select * into m from public.markets where id = p_market;
  v_cur := coalesce(nullif(upper(btrim(coalesce(p_currency, ''))), ''), m.currency::text);
  if p_currency is not null
     and not exists (select 1 from public.currencies c where c.code = v_cur and c.active) then
    raise exception 'currency_not_released';
  end if;
  select * into p from public.products where id = p_product;
  if not found or p.status <> 'active' or p.offer <> 'authorial' or not ('authorial' = any (m.offers)) then
    return jsonb_build_object('status', 'item_unavailable', 'currency', v_cur, 'product', null);
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', r.id,
           'sku', r.sku,
           'priceCents', r.price,
           'previousPriceCents', public.shop_variant_previous_price(r.id, m.id, v_cur, v_now),
           'leadTimeDays', r.lead_time_days,
           'options', r.options
         ) order by r.price, r.sku), '[]'::jsonb)
    into v_variants
    from (
      select pv.id, pv.sku, pv.lead_time_days, public.shop_variant_public_price(pv.id, m.id, v_cur) as price,
             coalesce((
               select jsonb_agg(jsonb_build_object('attribute', a.name, 'option', o.name)
                                order by a.sort_order, a.name, o.sort_order, o.name)
                 from public.product_variant_options vo
                 join public.product_attributes a on a.id = vo.attribute_id
                 join public.product_attribute_options o on o.id = vo.option_id
                where vo.variant_id = pv.id and a.status = 'active' and o.status = 'active'
             ), '[]'::jsonb) as options
        from public.product_variants pv
       where pv.product_id = p.id and pv.status = 'active'
    ) r
   where r.price is not null;

  if v_variants = '[]'::jsonb then
    return jsonb_build_object('status', 'item_unavailable', 'currency', v_cur, 'product', null);
  end if;
  return jsonb_build_object(
    'status', 'ok',
    'currency', v_cur,
    'product', jsonb_build_object(
      'id', p.id,
      'name', p.name,
      'slug', coalesce(
        (select s.slug from public.product_slugs s where s.product_id = p.id and s.locale = v_loc),
        (select s.slug from public.product_slugs s where s.product_id = p.id and s.locale = 'pt')),
      'slugs', coalesce(
        (select jsonb_object_agg(s.locale, s.slug) from public.product_slugs s where s.product_id = p.id),
        '{}'::jsonb),
      'description', p.description,
      'variants', v_variants
    )
  );
end $$;
