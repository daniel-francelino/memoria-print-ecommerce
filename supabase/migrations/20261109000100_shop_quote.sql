create function public.shop_quote_blocker_add(p_blockers text[], p_key text) returns text[]
language sql immutable as $$
  select case when p_key = any (p_blockers) then p_blockers else array_append(p_blockers, p_key) end
$$;

create function public.shop_quote_public_code(p_key text) returns text
language sql immutable as $$
  select case
    when p_key in ('market_not_open', 'destination_not_served', 'cart_empty', 'cart_quantity_invalid',
                   'cart_quantity_too_large', 'total_too_large') then p_key
    when p_key = 'tax_not_modeled' then 'unavailable'
    else 'item_unavailable'
  end
$$;

create function public.shop_quote_calc(p_market uuid, p_country text, p_region text, p_lines jsonb)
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
  v_gate text;
  v_flat boolean := false;
  v_blockers text[] := '{}'::text[];
  v_methods text[] := '{}'::text[];
  v_lines jsonb := '[]'::jsonb;
  v_status text;
  v_price int;
  v_price_currency text;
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
     or (v_region is not null and char_length(v_region) > 80) then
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
  elsif v_country <> m.country_code then
    v_gate := 'destination_not_served';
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
      select p.price_cents, p.currency::text into v_price, v_price_currency
        from public.market_variant_prices p
       where p.market_id = m.id and p.variant_id = r.vid and p.state = 'active';
      if not found then
        v_status := 'price_unavailable';
      elsif v_price_currency <> m.currency::text then
        v_status := 'price_currency_mismatch';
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
          eco := public.market_unit_economics_calc(r.vid, m.id, v_price, true);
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
       and (c.allowed_currencies is null or m.currency::text = any (c.allowed_currencies));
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
    'currency', case when v_gate is null then m.currency::text end,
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

create function public.shop_quote_diagnostics(p_market uuid, p_country text, p_region text, p_lines jsonb)
returns jsonb
language plpgsql stable security definer set search_path = public set statement_timeout = '5s' as $$
begin
  if not (public.has_action('markets.view') and public.has_action('costs.view')) then
    raise exception 'forbidden';
  end if;
  return public.shop_quote_calc(p_market, p_country, p_region, p_lines);
end $$;

create function public.shop_quote(p_market uuid, p_country text, p_region text, p_lines jsonb)
returns jsonb
language plpgsql stable security definer set search_path = public set statement_timeout = '2s' as $$
declare
  c jsonb := public.shop_quote_calc(p_market, p_country, p_region, p_lines);
  r record;
  v_ok boolean := c->>'status' = 'ok';
  v_blockers text[] := '{}'::text[];
  v_lines jsonb := '[]'::jsonb;
  v_status text;
  v_line_ok boolean;
begin
  for r in
    select t.b from jsonb_array_elements_text(c->'blockers') with ordinality as t(b, ord) order by t.ord
  loop
    v_blockers := public.shop_quote_blocker_add(v_blockers, public.shop_quote_public_code(r.b));
  end loop;
  for r in
    select t.e from jsonb_array_elements(c->'lines') with ordinality as t(e, ord) order by t.ord
  loop
    v_status := r.e->>'status';
    v_line_ok := v_status = 'ok';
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
    'status', c->'status',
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

revoke all on function public.shop_quote_blocker_add(text[], text) from public, anon, authenticated;
revoke all on function public.shop_quote_public_code(text) from public, anon, authenticated;
revoke all on function public.shop_quote_calc(uuid, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.shop_quote_diagnostics(uuid, text, text, jsonb) from public, anon;
revoke all on function public.shop_quote(uuid, text, text, jsonb) from public;
grant execute on function public.shop_quote_diagnostics(uuid, text, text, jsonb) to authenticated;
grant execute on function public.shop_quote(uuid, text, text, jsonb) to anon, authenticated;
