alter table public.shop_carts
  add column currency char(3) references public.currencies (code) on delete restrict;
update public.shop_carts c set currency = m.currency from public.markets m where m.id = c.market_id;
alter table public.shop_carts alter column currency set not null;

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
  elsif new.id is distinct from old.id or new.token_hash is distinct from old.token_hash
        or new.created_at is distinct from old.created_at then
    raise exception 'cart_immutable';
  elsif new.currency is distinct from old.currency
        and not exists (select 1 from public.currencies where code = new.currency and active) then
    raise exception 'currency_not_released';
  end if;
  return new;
end $$;

create or replace function public.shop_quote_public_code(p_key text) returns text
language sql immutable as $$
  select case
    when p_key in ('market_not_open', 'destination_not_served', 'cart_empty', 'cart_quantity_invalid',
                   'cart_quantity_too_large', 'total_too_large', 'currency_not_released') then p_key
    when p_key = 'tax_not_modeled' then 'unavailable'
    else 'item_unavailable'
  end
$$;

create function public.shop_quote_calc(p_market uuid, p_country text, p_region text, p_lines jsonb, p_currency text)
returns jsonb
language plpgsql stable security definer set search_path = public set statement_timeout = '3s' as $$
declare
  c_max_lines constant int := 20;
  c_technical_quantity constant int := 999;
  c_default_quantity constant int := 10;
  c_max_quantity constant int := least(c_default_quantity, c_technical_quantity);
  c_max_total constant bigint := 2147483647;
  c_uuid constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  m public.markets;
  r record;
  eco jsonb;
  v_country text := upper(btrim(coalesce(p_country, '')));
  v_region text := nullif(btrim(coalesce(p_region, '')), '');
  v_cur text;
  v_gate text;
  v_flat boolean := false;
  v_blockers text[] := '{}'::text[];
  v_methods text[] := '{}'::text[];
  v_lines jsonb := '[]'::jsonb;
  v_status text;
  v_price int;
  v_unit bigint;
  v_line_total bigint;
  v_quantity int;
  v_subtotal bigint := 0;
  v_subtotal_ok boolean := true;
  v_shipping bigint := 0;
  v_shipping_ok boolean := true;
  v_subtotal_out bigint;
  v_shipping_out bigint;
  v_shipping_status text := 'unavailable';
  v_total bigint;
  v_total_out bigint;
  v_empty boolean;
begin
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) > c_max_lines
     or char_length(v_country) > 8
     or (v_region is not null and char_length(v_region) > 80)
     or (p_currency is not null and char_length(btrim(p_currency)) > 8) then
    raise exception 'quote_input_invalid';
  end if;
  if exists (
    select 1
      from jsonb_array_elements(p_lines) e
     where not coalesce(
       jsonb_typeof(e) = 'object'
       and jsonb_typeof(e->'variantId') = 'string'
       and (e->>'variantId') ~* c_uuid,
       false)
  ) then
    raise exception 'quote_input_invalid';
  end if;
  v_empty := jsonb_array_length(p_lines) = 0;

  select * into m from public.markets where id = p_market;
  if not found or m.state not in ('pilot', 'open') then
    v_gate := 'market_not_open';
  else
    v_cur := coalesce(nullif(upper(btrim(coalesce(p_currency, ''))), ''), m.currency::text);
    if v_country <> m.country_code then
      v_gate := 'destination_not_served';
    elsif not exists (select 1 from public.currencies c where c.code = v_cur and c.active) then
      v_gate := 'currency_not_released';
    end if;
  end if;

  if v_gate is not null then
    v_blockers := public.shop_quote_blocker_add(v_blockers, v_gate);
  elsif v_empty then
    v_blockers := public.shop_quote_blocker_add(v_blockers, 'cart_empty');
  else
    v_flat := coalesce(m.shipping_mode, 'quoted') = 'flat_zone';
  end if;

  for r in
    select g.vid, g.qty, g.bad
      from (
        select p.vid,
               min(p.ord) as first_ord,
               coalesce(sum(p.raw_qty) filter (where p.bad is null), 0) as qty,
               (array_agg(p.bad order by p.ord) filter (where p.bad is not null))[1] as bad
          from (
            select t.ord,
                   lower(t.e->>'variantId')::uuid as vid,
                   case
                     when coalesce(jsonb_typeof(t.e->'quantity'), 'missing') <> 'number' then 'cart_quantity_invalid'
                     when (t.e->>'quantity')::numeric <> trunc((t.e->>'quantity')::numeric)
                          or (t.e->>'quantity')::numeric < 1 then 'cart_quantity_invalid'
                     when (t.e->>'quantity')::numeric > c_max_quantity then 'cart_quantity_too_large'
                   end as bad,
                   case when coalesce(jsonb_typeof(t.e->'quantity'), 'missing') = 'number'
                        then (t.e->>'quantity')::numeric end as raw_qty
              from jsonb_array_elements(p_lines) with ordinality as t(e, ord)
          ) p
         group by p.vid
      ) g
     order by g.first_ord
  loop
    v_unit := null;
    v_line_total := null;
    v_quantity := null;
    if r.bad is null and r.qty between 1 and c_max_quantity then
      v_quantity := r.qty::int;
    end if;

    if v_gate is not null then
      v_status := 'not_evaluated';
    elsif r.bad is not null then
      v_status := r.bad;
    elsif v_quantity is null then
      v_status := 'cart_quantity_too_large';
    else
      select p.price_cents into v_price
        from public.market_variant_prices p
       where p.market_id = m.id and p.variant_id = r.vid and p.state = 'active' and p.currency = v_cur;
      if not found then
        v_status := 'price_unavailable';
      else
        v_unit := v_price;
        v_line_total := v_unit * v_quantity::bigint;
        if not exists (
          select 1
            from public.product_variants pv
            join public.pod_variant_links l on l.variant_id = pv.id and l.status = 'verified'
            join public.pod_variant_destinations d
              on d.link_id = l.id and d.country_code = m.country_code and d.status = 'verified'
            join public.pod_providers pr on pr.code = l.provider and pr.active and pr.environment = 'production'
            join public.products prod on prod.id = pv.product_id and prod.status = 'active'
           where pv.id = r.vid and pv.supply = 'external' and pv.status = 'active'
        ) then
          v_status := 'variant_not_sellable';
        else
          eco := public.market_unit_economics_calc(r.vid, m.id, v_price, true, v_cur);
          v_status := case eco->>'status'
            when 'ok' then 'ok'
            when 'below_minimum' then 'margin_below_minimum'
            when 'impossible' then 'margin_impossible'
            when 'margin_unset' then 'margin_unset'
            when 'cost_unknown' then 'cost_unknown'
            when 'currency_mismatch' then 'cost_currency_mismatch'
            when 'quote_sandbox' then 'quote_sandbox'
            when 'quote_manual' then 'quote_manual'
            when 'quote_stale' then 'quote_stale'
            when 'shipping_unset' then 'shipping_rate_missing'
            when 'payment_method_missing' then 'payment_method_missing'
            when 'fee_unknown' then 'payment_fee_unknown'
            when 'multi_currency_not_ready' then 'multi_currency_not_ready'
            when 'fx_buffer_unknown' then 'fx_buffer_unknown'
            when 'fx_rate_missing' then 'fx_rate_missing'
            else 'price_unavailable'
          end;
          if v_status = 'ok' and eco->>'shipping_charged_cents' is null then
            v_status := 'shipping_rate_missing';
          end if;
          if v_status = 'ok' then
            v_shipping := v_shipping + (eco->>'shipping_charged_cents')::bigint * v_quantity::bigint;
          end if;
        end if;
      end if;
    end if;

    if v_line_total is null then
      v_subtotal_ok := false;
    else
      v_subtotal := v_subtotal + v_line_total;
    end if;
    if v_status <> 'ok' then
      v_shipping_ok := false;
    end if;
    if v_status not in ('ok', 'not_evaluated') then
      v_blockers := public.shop_quote_blocker_add(v_blockers, v_status);
    end if;

    v_lines := v_lines || jsonb_build_array(jsonb_build_object(
      'variantId', r.vid::text,
      'quantity', v_quantity,
      'unitPriceCents', v_unit,
      'lineTotalCents', v_line_total,
      'status', v_status
    ));
  end loop;

  if v_gate is null then
    select coalesce(array_agg(c.code order by mp.position, c.code collate "C"), '{}'::text[])
      into v_methods
      from public.market_payment_methods mp
      join public.payment_method_catalog c on c.code = mp.method
     where mp.market_id = m.id and mp.enabled and c.active
       and (c.allowed_countries is null or m.country_code = any (c.allowed_countries))
       and (c.allowed_currencies is null or v_cur = any (c.allowed_currencies));
    if exists (select 1 from public.market_tax_rules where market_id = m.id and active) then
      v_blockers := public.shop_quote_blocker_add(v_blockers, 'tax_not_modeled');
    end if;
  end if;

  if v_gate is null and v_subtotal_ok then
    v_subtotal_out := v_subtotal;
  end if;
  if v_gate is null and not v_empty and v_shipping_ok then
    v_shipping_out := v_shipping;
    v_shipping_status := case when v_flat then 'included' else 'charged' end;
  end if;
  if cardinality(v_blockers) = 0 then
    v_total := v_subtotal + v_shipping;
    if v_total > c_max_total then
      v_blockers := public.shop_quote_blocker_add(v_blockers, 'total_too_large');
    else
      v_total_out := v_total;
    end if;
  end if;

  return jsonb_build_object(
    'status', case when cardinality(v_blockers) = 0 then 'ok' else 'blocked' end,
    'blockers', to_jsonb(v_blockers),
    'maxQuantityPerItem', c_max_quantity,
    'currency', case when v_gate is null then v_cur end,
    'lines', v_lines,
    'subtotalCents', v_subtotal_out,
    'shippingStatus', v_shipping_status,
    'shippingCents', v_shipping_out,
    'tax', jsonb_build_object('status', 'not_modeled', 'cents', null),
    'totalCents', v_total_out,
    'paymentMethods', to_jsonb(v_methods),
    'quotedAt', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
  );
end $$;

create or replace function public.shop_quote_calc(p_market uuid, p_country text, p_region text, p_lines jsonb)
returns jsonb
language sql stable security definer set search_path = public set statement_timeout = '3s' as $$
  select public.shop_quote_calc(p_market, p_country, p_region, p_lines, null::text)
$$;

create function public.shop_quote_diagnostics(
  p_market uuid, p_country text, p_region text, p_lines jsonb, p_currency text
) returns jsonb
language plpgsql stable security definer set search_path = public set statement_timeout = '5s' as $$
begin
  if not (public.has_action('markets.view') and public.has_action('costs.view')) then
    raise exception 'forbidden';
  end if;
  return public.shop_quote_calc(p_market, p_country, p_region, p_lines, p_currency);
end $$;

create or replace function public.shop_quote_diagnostics(p_market uuid, p_country text, p_region text, p_lines jsonb)
returns jsonb
language sql stable security definer set search_path = public set statement_timeout = '5s' as $$
  select public.shop_quote_diagnostics(p_market, p_country, p_region, p_lines, null::text)
$$;

create function public.shop_quote(p_market uuid, p_country text, p_region text, p_lines jsonb, p_currency text)
returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp set statement_timeout = '2s' as $$
declare
  c jsonb := public.shop_quote_calc(p_market, p_country, p_region, p_lines, p_currency);
  r record;
  v_ok boolean := c->>'status' = 'ok';
  v_capped boolean := false;
  v_blockers text[] := '{}'::text[];
  v_lines jsonb := '[]'::jsonb;
  v_status text;
  v_line_ok boolean;
begin
  if v_ok and public.shop_market_cap_reached(p_market) then
    v_capped := true;
    v_ok := false;
  end if;
  for r in
    select t.b from jsonb_array_elements_text(c->'blockers') with ordinality as t(b, ord) order by t.ord
  loop
    v_blockers := public.shop_quote_blocker_add(v_blockers, public.shop_quote_public_code(r.b));
  end loop;
  if v_capped then
    v_blockers := public.shop_quote_blocker_add(v_blockers, 'cap_reached');
  end if;
  for r in
    select t.e from jsonb_array_elements(c->'lines') with ordinality as t(e, ord) order by t.ord
  loop
    v_status := r.e->>'status';
    v_line_ok := v_status = 'ok' and not v_capped;
    if v_status not in ('ok', 'not_evaluated') then
      v_status := public.shop_quote_public_code(v_status);
    end if;
    v_lines := v_lines || jsonb_build_array(jsonb_build_object(
      'variantId', r.e->'variantId',
      'quantity', r.e->'quantity',
      'unitPriceCents', case when v_line_ok then r.e->'unitPriceCents' else 'null'::jsonb end,
      'lineTotalCents', case when v_line_ok then r.e->'lineTotalCents' else 'null'::jsonb end,
      'status', v_status
    ));
  end loop;
  return jsonb_build_object(
    'status', case when v_capped then to_jsonb('blocked'::text) else c->'status' end,
    'blockers', to_jsonb(v_blockers),
    'maxQuantityPerItem', c->'maxQuantityPerItem',
    'currency', c->'currency',
    'lines', v_lines,
    'subtotalCents', case when v_ok then c->'subtotalCents' else 'null'::jsonb end,
    'shippingStatus', case when v_ok then c->'shippingStatus' else to_jsonb('unavailable'::text) end,
    'shippingCents', case when v_ok then c->'shippingCents' else 'null'::jsonb end,
    'tax', c->'tax',
    'totalCents', case when v_ok then c->'totalCents' else 'null'::jsonb end,
    'paymentMethods', case when v_ok then c->'paymentMethods' else '[]'::jsonb end,
    'quotedAt', c->'quotedAt'
  );
end $$;

create or replace function public.shop_quote(p_market uuid, p_country text, p_region text, p_lines jsonb)
returns jsonb
language sql stable security definer set search_path = public, pg_temp set statement_timeout = '2s' as $$
  select public.shop_quote(p_market, p_country, p_region, p_lines, null::text)
$$;

create function public.shop_variant_public_price(p_variant uuid, p_market uuid, p_currency text) returns int
language plpgsql stable security definer set search_path = public as $$
declare
  m public.markets;
  v_price int;
  v_cur text;
  eco jsonb;
begin
  select * into m from public.markets where id = p_market;
  if not found then
    return null;
  end if;
  v_cur := coalesce(nullif(upper(btrim(coalesce(p_currency, ''))), ''), m.currency::text);
  if not exists (select 1 from public.currencies c where c.code = v_cur and c.active) then
    return null;
  end if;
  select p.price_cents into v_price
    from public.market_variant_prices p
   where p.market_id = m.id and p.variant_id = p_variant and p.state = 'active' and p.currency = v_cur;
  if not found then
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
    eco := public.market_unit_economics_calc(p_variant, m.id, v_price, true, v_cur);
  exception
    when others then
      return null;
  end;
  if eco->>'status' = 'ok' and eco->>'shipping_charged_cents' is not null then
    return v_price;
  end if;
  return null;
end $$;

create or replace function public.shop_variant_public_price(p_variant uuid, p_market uuid) returns int
language sql stable security definer set search_path = public as $$
  select public.shop_variant_public_price(p_variant, p_market, null::text)
$$;

create function public.shop_catalog(p_market uuid, p_search text, p_limit int, p_offset int, p_currency text)
returns jsonb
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
  v_cur text;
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
                     'fromPriceCents', g.from_cents,
                     'variantCount', g.variants
                   ) order by g.name, g.id) from page g), '[]'::jsonb)
    into v_total, v_items;

  return jsonb_build_object('status', 'ok', 'currency', v_cur, 'total', v_total, 'items', v_items);
end $$;

create or replace function public.shop_catalog(p_market uuid, p_search text, p_limit int, p_offset int) returns jsonb
language sql stable security definer set search_path = public set statement_timeout = '3s' as $$
  select public.shop_catalog(p_market, p_search, p_limit, p_offset, null::text)
$$;

create function public.shop_product(p_market uuid, p_product uuid, p_currency text) returns jsonb
language plpgsql stable security definer set search_path = public set statement_timeout = '3s' as $$
declare
  v_gate text;
  v_cur text;
  m public.markets;
  p public.products;
  v_variants jsonb;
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
      'description', p.description,
      'variants', v_variants
    )
  );
end $$;

create or replace function public.shop_product(p_market uuid, p_product uuid) returns jsonb
language sql stable security definer set search_path = public set statement_timeout = '3s' as $$
  select public.shop_product(p_market, p_product, null::text)
$$;

create or replace function public.shop_cart_view(p_cart uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c public.shop_carts;
  v_items jsonb;
begin
  select * into c from public.shop_carts where id = p_cart;
  select coalesce(jsonb_agg(jsonb_build_object(
           'variantId', i.variant_id,
           'productId', p.id,
           'productName', p.name,
           'sku', pv.sku,
           'quantity', i.quantity,
           'available', pr.price is not null,
           'unitPriceCents', pr.price,
           'lineCents', case when pr.price is null then null else pr.price::bigint * i.quantity end,
           'leadTimeDays', pv.lead_time_days,
           'options', coalesce((
             select jsonb_agg(jsonb_build_object('attribute', a.name, 'option', o.name)
                              order by a.sort_order, a.name, o.sort_order, o.name)
               from public.product_variant_options vo
               join public.product_attributes a on a.id = vo.attribute_id
               join public.product_attribute_options o on o.id = vo.option_id
              where vo.variant_id = pv.id and a.status = 'active' and o.status = 'active'
           ), '[]'::jsonb)
         ) order by i.created_at, i.variant_id), '[]'::jsonb)
    into v_items
    from public.shop_cart_items i
    join public.product_variants pv on pv.id = i.variant_id
    join public.products p on p.id = pv.product_id
    cross join lateral (select public.shop_variant_public_price(i.variant_id, c.market_id, c.currency::text) as price) pr
   where i.cart_id = c.id;
  return jsonb_build_object(
    'marketId', c.market_id,
    'countryCode', c.country_code,
    'currency', c.currency::text,
    'revision', c.revision,
    'expiresAt', c.expires_at,
    'items', v_items
  );
end $$;

create function public.shop_cart_create(p_token_hash bytea, p_market uuid, p_currency text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  s public.shop_settings;
  m public.markets;
  v_id uuid;
  v_cur text := nullif(upper(btrim(coalesce(p_currency, ''))), '');
begin
  if p_token_hash is null or octet_length(p_token_hash) <> 32 or p_market is null then
    raise exception 'cart_not_found';
  end if;
  perform public.shop_cart_gate(p_market);
  if v_cur is not null and not exists (select 1 from public.currencies where code = v_cur and active) then
    raise exception 'currency_not_released';
  end if;
  select * into m from public.markets where id = p_market;
  select * into s from public.shop_settings;
  insert into public.shop_carts (token_hash, market_id, country_code, currency, expires_at)
  values (p_token_hash, m.id, m.country_code, v_cur, now() + make_interval(days => s.cart_ttl_days))
  returning id into v_id;
  return public.shop_cart_view(v_id);
end $$;

create or replace function public.shop_cart_create(p_token_hash bytea, p_market uuid) returns jsonb
language sql security definer set search_path = public, pg_temp as $$
  select public.shop_cart_create(p_token_hash, p_market, null::text)
$$;

create or replace function public.shop_cart_add(p_token_hash bytea, p_market uuid, p_variant uuid, p_quantity int) returns jsonb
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
  v_price := public.shop_variant_public_price(p_variant, c.market_id, c.currency::text);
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
   where market_id = c.market_id and variant_id = p_variant and currency = c.currency and state = 'active';
  if exists (select 1 from public.shop_cart_items where cart_id = c.id and variant_id = p_variant) then
    update public.shop_cart_items set quantity = quantity + p_quantity where cart_id = c.id and variant_id = p_variant;
  else
    insert into public.shop_cart_items (cart_id, variant_id, quantity, added_price_cents, added_price_revision)
    values (c.id, p_variant, p_quantity, v_price, v_version);
  end if;
  perform public.shop_cart_touch(c.id);
  return public.shop_cart_view(c.id);
end $$;

create function public.shop_cart_set_currency(p_token_hash bytea, p_currency text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c public.shop_carts;
  v_cur text := upper(btrim(coalesce(p_currency, '')));
begin
  c := public.shop_cart_load(p_token_hash);
  if v_cur !~ '^[A-Z]{3}$' or not exists (select 1 from public.currencies where code = v_cur and active) then
    raise exception 'currency_not_released';
  end if;
  perform public.shop_cart_gate(c.market_id);
  if v_cur is distinct from c.currency::text then
    if exists (
      select 1 from public.shop_checkouts k
       where k.cart_id = c.id and k.state in ('created', 'awaiting_payment', 'processing') and k.expires_at > now()
    ) then
      raise exception 'checkout_in_progress';
    end if;
    if exists (
      select 1 from public.shop_cart_items it
       where it.cart_id = c.id
         and (public.shop_variant_public_price(it.variant_id, c.market_id, v_cur) is null
              or not exists (select 1 from public.market_variant_prices p
                              where p.market_id = c.market_id and p.variant_id = it.variant_id
                                and p.currency = v_cur and p.state = 'active'))
    ) then
      raise exception 'item_unavailable';
    end if;
    update public.shop_carts set currency = v_cur where id = c.id;
    update public.shop_cart_items i
       set added_price_cents = q.price, added_price_revision = q.ver
      from (
        select it.variant_id,
               public.shop_variant_public_price(it.variant_id, c.market_id, v_cur) as price,
               (select p.version from public.market_variant_prices p
                 where p.market_id = c.market_id and p.variant_id = it.variant_id
                   and p.currency = v_cur and p.state = 'active') as ver
          from public.shop_cart_items it
         where it.cart_id = c.id
      ) q
     where i.cart_id = c.id and i.variant_id = q.variant_id and q.price is not null and q.ver is not null;
    perform public.shop_cart_touch(c.id);
  end if;
  return public.shop_cart_view(c.id);
end $$;

revoke all on function public.shop_quote_calc(uuid, text, text, jsonb, text) from public, anon, authenticated;
revoke all on function public.shop_quote_diagnostics(uuid, text, text, jsonb, text) from public, anon;
revoke all on function public.shop_quote(uuid, text, text, jsonb, text) from public;
revoke all on function public.shop_variant_public_price(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.shop_catalog(uuid, text, int, int, text) from public;
revoke all on function public.shop_product(uuid, uuid, text) from public;
revoke all on function public.shop_cart_create(bytea, uuid, text) from public, anon, authenticated;
revoke all on function public.shop_cart_set_currency(bytea, text) from public, anon, authenticated;
grant execute on function public.shop_quote_diagnostics(uuid, text, text, jsonb, text) to authenticated;
grant execute on function public.shop_quote(uuid, text, text, jsonb, text) to anon, authenticated;
grant execute on function public.shop_catalog(uuid, text, int, int, text) to anon, authenticated;
grant execute on function public.shop_product(uuid, uuid, text) to anon, authenticated;
grant execute on function public.shop_cart_create(bytea, uuid, text) to service_role;
grant execute on function public.shop_cart_set_currency(bytea, text) to service_role;
