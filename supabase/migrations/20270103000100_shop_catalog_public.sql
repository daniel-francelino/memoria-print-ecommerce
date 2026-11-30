-- L29 (Phase 3, T3.3): public catalog for anonymous visitors. Existing migrations are untouched. Nothing here is executed against a database yet.
--   * shop_markets_public(), shop_catalog(market, search, limit, offset), shop_product(market, product): anon and authenticated, stable,
--     security definer, fixed search_path, statement timeout. They never depend on the CMS publishing state (DI-15).
--   * A market is listed only when it is pilot/open, the store is not paused and no tax rule is active (same gates as shop_quote; an active tax rule answers market_not_open).
--   * A variant whose economics calculation fails drops out of the catalog instead of failing the whole read.
--   * A variant is listed only when shop_quote would price it without a blocker: active price in the market currency, verified POD link and
--     destination, production provider, active product and variant, and economics status ok. Costs, margins, POD data and internal reasons never leave.
--   * Only authorial products offered by the market are listed. Page size is capped at 48, offset at 10000, search at 80 characters.
-- Public statuses: ok, market_not_open, unavailable, item_unavailable. Error code: catalog_input_invalid.

create function public.shop_catalog_gate(p_market uuid) returns text
language plpgsql stable security definer set search_path = public as $$
declare
  m public.markets;
  s public.shop_settings;
begin
  select * into m from public.markets where id = p_market;
  if not found or m.state not in ('pilot', 'open') then
    return 'market_not_open';
  end if;
  select * into s from public.shop_settings;
  if exists (select 1 from public.market_tax_rules where market_id = m.id and active) then
    return 'market_not_open';
  end if;
  if s.store_paused then
    return 'unavailable';
  end if;
  return null;
end $$;

create function public.shop_variant_public_price(p_variant uuid, p_market uuid) returns int
language plpgsql stable security definer set search_path = public as $$
declare
  m public.markets;
  v_price int;
  v_currency text;
  eco jsonb;
begin
  select * into m from public.markets where id = p_market;
  if not found then
    return null;
  end if;
  select p.price_cents, p.currency::text into v_price, v_currency
    from public.market_variant_prices p
   where p.market_id = m.id and p.variant_id = p_variant and p.state = 'active';
  if not found or v_currency <> m.currency::text then
    return null;
  end if;
  if not exists (
    select 1
      from public.product_variants pv
      join public.pod_variant_links l on l.variant_id = pv.id and l.status = 'verified'
      join public.pod_variant_destinations d
        on d.link_id = l.id and d.country_code = m.country_code and d.status = 'verified'
      join public.pod_providers pr on pr.code = l.provider and pr.active and pr.environment = 'production'
      join public.products prod on prod.id = pv.product_id and prod.status = 'active'
     where pv.id = p_variant and pv.supply = 'external' and pv.status = 'active'
  ) then
    return null;
  end if;
  begin
    eco := public.market_unit_economics_calc(p_variant, m.id, v_price, true);
  exception
    when others then
      return null;
  end;
  if eco->>'status' = 'ok' and eco->>'shipping_charged_cents' is not null then
    return v_price;
  end if;
  return null;
end $$;

create function public.shop_markets_public() returns jsonb
language sql stable security definer set search_path = public set statement_timeout = '2s' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', m.id,
           'countryCode', m.country_code,
           'name', m.name,
           'currency', m.currency::text,
           'defaultLocale', m.default_locale,
           'locales', to_jsonb(m.locales),
           'urlPrefix', m.url_prefix
         ) order by m.name, m.id), '[]'::jsonb)
    from public.markets m
   where m.state in ('pilot', 'open') and public.shop_catalog_gate(m.id) is null
$$;

create function public.shop_catalog(p_market uuid, p_search text, p_limit int, p_offset int) returns jsonb
language plpgsql stable security definer set search_path = public set statement_timeout = '3s' as $$
declare
  c_default_limit constant int := 24;
  c_max_limit constant int := 48;
  c_max_offset constant int := 10000;
  c_max_search constant int := 80;
  v_search text := nullif(btrim(coalesce(p_search, '')), '');
  v_limit int := coalesce(p_limit, c_default_limit);
  v_offset int := coalesce(p_offset, 0);
  v_gate text;
  v_pattern text;
  v_total bigint;
  v_items jsonb;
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
  v_pattern := case when v_search is null then null
                    else '%' || replace(replace(replace(v_search, '\', '\\'), '%', '\%'), '_', '\_') || '%' end;

  with ready as (
    select p.id, p.name, min(pr.price) as from_cents, count(*) as variants
      from public.products p
      join public.product_variants pv on pv.product_id = p.id and pv.status = 'active'
      cross join lateral (select public.shop_variant_public_price(pv.id, m.id) as price) pr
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
                     'fromPriceCents', g.from_cents,
                     'variantCount', g.variants
                   ) order by g.name, g.id) from page g), '[]'::jsonb)
    into v_total, v_items;

  return jsonb_build_object('status', 'ok', 'currency', m.currency::text, 'total', v_total, 'items', v_items);
end $$;

create function public.shop_product(p_market uuid, p_product uuid) returns jsonb
language plpgsql stable security definer set search_path = public set statement_timeout = '3s' as $$
declare
  v_gate text;
  m public.markets;
  p public.products;
  v_variants jsonb;
begin
  v_gate := public.shop_catalog_gate(p_market);
  if v_gate is not null then
    return jsonb_build_object('status', v_gate, 'currency', null, 'product', null);
  end if;
  select * into m from public.markets where id = p_market;
  select * into p from public.products where id = p_product;
  if not found or p.status <> 'active' or p.offer <> 'authorial' or not ('authorial' = any (m.offers)) then
    return jsonb_build_object('status', 'item_unavailable', 'currency', m.currency::text, 'product', null);
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', r.id,
           'sku', r.sku,
           'priceCents', r.price,
           'leadTimeDays', r.lead_time_days,
           'options', r.options
         ) order by r.price, r.sku), '[]'::jsonb)
    into v_variants
    from (
      select pv.id, pv.sku, pv.lead_time_days, public.shop_variant_public_price(pv.id, m.id) as price,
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
    return jsonb_build_object('status', 'item_unavailable', 'currency', m.currency::text, 'product', null);
  end if;
  return jsonb_build_object(
    'status', 'ok',
    'currency', m.currency::text,
    'product', jsonb_build_object(
      'id', p.id,
      'name', p.name,
      'description', p.description,
      'variants', v_variants
    )
  );
end $$;

revoke all on function public.shop_catalog_gate(uuid) from public, anon, authenticated;
revoke all on function public.shop_variant_public_price(uuid, uuid) from public, anon, authenticated;
revoke all on function public.shop_markets_public() from public;
revoke all on function public.shop_catalog(uuid, text, int, int) from public;
revoke all on function public.shop_product(uuid, uuid) from public;
grant execute on function public.shop_markets_public() to anon, authenticated;
grant execute on function public.shop_catalog(uuid, text, int, int) to anon, authenticated;
grant execute on function public.shop_product(uuid, uuid) to anon, authenticated;
