-- Shipping method choice, rollout step 2: economics and quote (docs/espacos/shop-shipping-methods.md sections 3 and 5).
--   * market_unit_economics_calc gains p_methods. With markets.shipping_method_choice on (quoted markets only) the worst case is taken over the OFFERED methods
--     (own two cheapest when p_methods is null): worst product_cents, highest shipping_cents (fee base). Shipping stays out of the production cost. Flag off: unchanged.
--   * shop_quote_calc / shop_quote gain p_shipment_method. Options come from shop_shipping_select, each option is margin-checked with the full economics on every line
--     (an option that breaks the floor is dropped, not replaced); none left blocks shipping. Shipping total = sum of per-line shipping x quantity (D5).
--   * An unknown requested method falls back to the cheapest and sets shippingMethodChanged (read-only quote); shop_checkout_begin rejects it instead.
create function public.market_unit_economics_calc(
  p_variant uuid, p_market uuid, p_price_cents int, p_strict boolean, p_currency text, p_methods text[]
) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  m public.markets;
  st public.market_settings;
  meth record;
  v_qid bigint;
  v_env text;
  v_src text;
  v_status text;
  v_price bigint := p_price_cents;
  v_product bigint;
  v_shipping bigint;
  v_cost bigint;
  v_charged bigint;
  v_extra bigint := 0;
  v_mode text;
  v_rate bigint;
  v_rows int;
  v_incomplete int;
  v_methods int;
  v_unknown int;
  v_pct int;
  v_abs int;
  v_den int;
  v_slack bigint;
  v_closed bigint;
  v_start bigint := 1;
  v_try bigint;
  v_min bigint;
  v_fee bigint;
  v_fee_method text;
  v_all boolean;
  v_req bigint;
  v_margin bigint;
  v_short bigint;
  v_floor int;
  v_base text := public.money_base_currency()::text;
  v_cur text;
  v_qcur text;
  v_conv boolean := false;
  v_fx_rate bigint;
  v_fx_as_of timestamptz;
  v_eur_floor int;
  v_floor_big bigint;
  v_out jsonb;
  v_meths text[];
  v_pq_ids bigint[];
begin
  if p_price_cents is not null and p_price_cents < 1 then
    raise exception 'setting_invalid';
  end if;
  select * into m from public.markets where id = p_market;
  if not found then
    raise exception 'market_not_found';
  end if;
  perform 1 from public.product_variants where id = p_variant;
  if not found then
    raise exception 'variant_not_found';
  end if;
  select * into st from public.market_settings;
  v_mode := coalesce(m.shipping_mode, 'quoted');
  v_cur := coalesce(nullif(upper(btrim(coalesce(p_currency, ''))), ''), m.currency::text);
  perform 1 from public.currencies where code = v_cur;
  if not found then
    raise exception 'currency_not_released';
  end if;
  if coalesce(m.shipping_method_choice, false) and v_mode = 'quoted' then
    if p_methods is not null then
      v_meths := p_methods;
    else
      v_meths := public.shop_shipping_methods_of(public.shop_shipping_select(public.shop_shipping_candidates(
        p_market, jsonb_build_array(jsonb_build_object('variantId', p_variant, 'quantity', 1)), v_cur)));
    end if;
    select coalesce(array_agg(pq.id), '{}'::bigint[]) into v_pq_ids
      from public.pod_priced_quotes(p_variant, m.country_code, null, null, true) pq
     where pq.shipment_method = any (v_meths);
  end if;

  if (p_currency is not null or v_cur <> v_base)
     and not exists (select 1 from public.currencies where code = v_cur and active) then
    v_status := 'currency_not_released';
  elsif v_cur <> v_base then
    if not coalesce(st.multi_currency_ready, false) then
      v_status := 'multi_currency_not_ready';
    elsif st.fx_buffer_bps is null then
      v_status := 'fx_buffer_unknown';
    else
      v_fx_rate := public.fx_latest_rate_micro(v_base, v_cur);
      if v_fx_rate is null then
        v_status := 'fx_rate_missing';
      else
        select r.as_of into v_fx_as_of
          from public.fx_reference_rates r
         where r.base = v_base and r.quote = v_cur
         order by r.as_of desc, r.id desc
         limit 1;
      end if;
    end if;
  end if;

  if v_price is null then
    select p.price_cents into v_price
      from public.market_variant_prices p
     where p.market_id = p_market and p.variant_id = p_variant and p.currency = v_cur
       and p.state in ('draft', 'active')
     order by (p.state = 'draft') desc
     limit 1;
  end if;

  if v_cur <> v_base and v_status is null then
    if exists (
      select 1 from public.pod_cost_quotes_current q
       where q.variant_id = p_variant and q.country_code = m.country_code and q.currency = v_cur
    ) then
      v_qcur := v_cur;
    else
      v_qcur := v_base;
    end if;
  end if;

  select count(*), count(*) filter (where q.product_cents is null or q.shipping_cents is null)
    into v_rows, v_incomplete
    from public.pod_cost_quotes_current q
   where q.variant_id = p_variant and q.country_code = m.country_code and (v_meths is null or q.id = any (v_pq_ids))
     and (v_qcur is null or q.currency = v_qcur);

  if v_status is not null then
    null;
  elsif v_rows = 0 or v_incomplete > 0 then
    if v_rows = 0 and v_qcur is not null and exists (
      select 1 from public.pod_cost_quotes_current q
       where q.variant_id = p_variant and q.country_code = m.country_code and (v_meths is null or q.id = any (v_pq_ids))
    ) then
      v_status := 'currency_mismatch';
    else
      v_status := 'cost_unknown';
    end if;
  else
    select q.id, q.product_cents, q.shipping_cents, q.environment, q.source
      into v_qid, v_product, v_shipping, v_env, v_src
      from public.pod_cost_quotes_current q
     where q.variant_id = p_variant and q.country_code = m.country_code and (v_meths is null or q.id = any (v_pq_ids))
       and (v_qcur is null or q.currency = v_qcur)
     order by q.product_cents::bigint + q.shipping_cents desc, q.quoted_at desc, q.id desc
     limit 1;
    if v_meths is not null then
      select max(q.product_cents), max(q.shipping_cents) into v_product, v_shipping
        from public.pod_cost_quotes_current q
       where q.variant_id = p_variant and q.country_code = m.country_code
         and (v_qcur is null or q.currency = v_qcur) and q.id = any (v_pq_ids);
    end if;
    if v_qcur is null and exists (
      select 1 from public.pod_cost_quotes_current q
       where q.variant_id = p_variant and q.country_code = m.country_code and (v_meths is null or q.id = any (v_pq_ids)) and q.currency <> v_cur
    ) then
      v_status := 'currency_mismatch';
    elsif p_strict and exists (
      select 1 from public.pod_cost_quotes_current q
       where q.variant_id = p_variant and q.country_code = m.country_code and (v_meths is null or q.id = any (v_pq_ids))
         and (v_qcur is null or q.currency = v_qcur) and q.environment = 'sandbox'
    ) then
      v_status := 'quote_sandbox';
    elsif p_strict and exists (
      select 1 from public.pod_cost_quotes_current q
       where q.variant_id = p_variant and q.country_code = m.country_code and (v_meths is null or q.id = any (v_pq_ids))
         and (v_qcur is null or q.currency = v_qcur) and q.source = 'manual'
    ) then
      v_status := 'quote_manual';
    elsif p_strict and st.quote_max_age_active and exists (
      select 1 from public.pod_cost_quotes_current q
       where q.variant_id = p_variant and q.country_code = m.country_code and (v_meths is null or q.id = any (v_pq_ids))
         and (v_qcur is null or q.currency = v_qcur)
         and q.quoted_at < now() - make_interval(days => st.quote_max_age_days)
    ) then
      v_status := 'quote_stale';
    end if;
  end if;

  if v_status is null and v_qcur is not null and v_qcur <> v_cur then
    v_conv := true;
    v_product := public.market_fx_convert_cents(v_product, v_fx_rate, st.fx_buffer_bps, true);
    v_shipping := public.market_fx_convert_cents(v_shipping, v_fx_rate, st.fx_buffer_bps, true);
    if v_product is null or v_shipping is null then
      v_status := 'impossible';
    end if;
  end if;

  if v_status is null then
    if v_cur = v_base then
      select f.min_cents into v_floor from public.shop_margin_floors f where f.currency = v_cur;
    else
      select f.min_cents into v_eur_floor from public.shop_margin_floors f where f.currency = v_base;
      if v_eur_floor is not null then
        v_floor_big := public.market_fx_convert_cents(v_eur_floor, v_fx_rate, 0, true);
        if v_floor_big is null or v_floor_big > 100000000 then
          v_status := 'impossible';
        else
          v_floor := v_floor_big::int;
        end if;
      end if;
    end if;
  end if;

  if v_status is null and v_floor is null then
    v_status := 'margin_unset';
  end if;

  if v_status is null then
    if v_mode = 'flat_zone' then
      select max(r.amount_cents) into v_rate
        from public.market_shipping_rates r
       where r.market_id = m.id and r.active and r.mode = 'fixed' and r.currency = m.currency;
      if v_rate is null then
        v_status := 'shipping_unset';
      end if;
      v_charged := 0;
      v_extra := v_shipping;
    else
      v_charged := v_shipping;
    end if;
    v_cost := v_product + v_extra;
  end if;

  if v_status is null then
    select count(*), count(*) filter (where fee.fee_bps is null)
      into v_methods, v_unknown
      from public.market_payment_methods mp
      join public.payment_method_catalog c on c.code = mp.method
      left join lateral public.payment_method_fee_resolve(c.code, v_cur) fee on true
     where mp.market_id = m.id and mp.enabled and c.active
       and (c.allowed_countries is null or m.country_code = any (c.allowed_countries))
       and (c.allowed_currencies is null or v_cur = any (c.allowed_currencies));
    if v_methods = 0 then
      v_status := 'payment_method_missing';
    elsif v_unknown > 0 then
      v_status := 'fee_unknown';
    end if;
  end if;

  if v_status is null then
    v_pct := 0;
    v_abs := v_floor;
    for meth in
      select c.code, fee.fee_bps, fee.fee_fixed_cents
        from public.market_payment_methods mp
        join public.payment_method_catalog c on c.code = mp.method
        cross join lateral public.payment_method_fee_resolve(c.code, v_cur) fee
       where mp.market_id = m.id and mp.enabled and c.active
         and (c.allowed_countries is null or m.country_code = any (c.allowed_countries))
         and (c.allowed_currencies is null or v_cur = any (c.allowed_currencies))
    loop
      v_den := 10000 - meth.fee_bps - v_pct;
      if v_den <= 100 then
        v_status := 'impossible';
        exit;
      end if;
      v_slack := (5000 + v_den - 1) / v_den;
      v_closed := ((v_cost + meth.fee_fixed_cents + v_abs) * 10000 + meth.fee_bps * v_charged + v_den - 1) / v_den;
      if v_closed > 100000000 then
        v_status := 'impossible';
        exit;
      end if;
      v_start := greatest(v_start, v_closed - v_slack - 1);
    end loop;
  end if;

  if v_status is null then
    for v_try in v_start .. least(v_start + 1100, 100000000) loop
      v_all := true;
      for meth in
        select fee.fee_bps, fee.fee_fixed_cents
          from public.market_payment_methods mp
          join public.payment_method_catalog c on c.code = mp.method
          cross join lateral public.payment_method_fee_resolve(c.code, v_cur) fee
         where mp.market_id = m.id and mp.enabled and c.active
           and (c.allowed_countries is null or m.country_code = any (c.allowed_countries))
           and (c.allowed_currencies is null or v_cur = any (c.allowed_currencies))
      loop
        if not public.market_price_meets(
             v_try, v_charged, v_cost, 'absolute_cents', v_floor, meth.fee_bps, meth.fee_fixed_cents
           ) then
          v_all := false;
          exit;
        end if;
      end loop;
      if v_all then
        v_min := v_try;
        exit;
      end if;
    end loop;
    if v_min is null then
      v_status := 'impossible';
    end if;
  end if;

  if v_status is null and v_price is null then
    v_status := 'price_unknown';
  end if;

  if v_status is null then
    select c.code, public.market_fee_cents(v_price + v_charged, fee.fee_bps, fee.fee_fixed_cents)
      into v_fee_method, v_fee
      from public.market_payment_methods mp
      join public.payment_method_catalog c on c.code = mp.method
      cross join lateral public.payment_method_fee_resolve(c.code, v_cur) fee
     where mp.market_id = m.id and mp.enabled and c.active
       and (c.allowed_countries is null or m.country_code = any (c.allowed_countries))
       and (c.allowed_currencies is null or v_cur = any (c.allowed_currencies))
     order by public.market_fee_cents(v_price + v_charged, fee.fee_bps, fee.fee_fixed_cents) desc, c.code collate "C"
     limit 1;
    v_req := public.market_margin_required_cents(v_price, 'absolute_cents', v_floor);
    v_margin := v_price - v_cost - v_fee;
    if exists (
      select 1
        from public.market_payment_methods mp
        join public.payment_method_catalog c on c.code = mp.method
        cross join lateral public.payment_method_fee_resolve(c.code, v_cur) fee
       where mp.market_id = m.id and mp.enabled and c.active
         and (c.allowed_countries is null or m.country_code = any (c.allowed_countries))
         and (c.allowed_currencies is null or v_cur = any (c.allowed_currencies))
         and not public.market_price_meets(
               v_price, v_charged, v_cost, 'absolute_cents', v_floor, fee.fee_bps, fee.fee_fixed_cents)
    ) then
      v_status := 'below_minimum';
      v_short := greatest(v_min - v_price, 1);
    else
      v_status := 'ok';
      v_short := 0;
    end if;
  end if;

  v_out := jsonb_build_object(
    'status', v_status,
    'currency', v_cur,
    'price_cents', v_price,
    'total_cents', v_price + v_charged,
    'product_cents', v_product,
    'shipping_cents', v_shipping,
    'shipping_mode', v_mode,
    'shipping_charged_cents', v_charged,
    'shipping_rate_cents', v_rate,
    'cost_cents', v_cost,
    'tax_status', 'not_modeled',
    'tax_cents', null,
    'fee_cents', v_fee,
    'fee_method', v_fee_method,
    'margin_required_cents', v_req,
    'margin_cents', v_margin,
    'min_price_cents', v_min,
    'shortfall_cents', v_short,
    'quote_id', v_qid,
    'shipping_methods', to_jsonb(v_meths),
    'quote_environment', v_env,
    'quote_source', v_src
  );
  if v_cur <> v_base then
    v_out := v_out || jsonb_build_object(
      'cost_source', case when v_conv then 'converted' else 'provider' end,
      'fx_rate_micro', v_fx_rate,
      'fx_as_of', v_fx_as_of,
      'fx_buffer_bps', case when v_conv then st.fx_buffer_bps end,
      'floor_cents', v_floor
    );
  end if;
  return v_out;
end $$;

create or replace function public.market_unit_economics_calc(
  p_variant uuid, p_market uuid, p_price_cents int, p_strict boolean, p_currency text
) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select public.market_unit_economics_calc(p_variant, p_market, p_price_cents, p_strict, p_currency, null::text[])
$$;

create function public.shop_quote_calc(
  p_market uuid, p_country text, p_region text, p_lines jsonb, p_currency text, p_shipment_method text
)
returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp set statement_timeout = '3s' as $$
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
  v_choice boolean := false;
  v_method text := nullif(btrim(coalesce(p_shipment_method, '')), '');
  v_cands jsonb;
  v_sel jsonb;
  v_options jsonb := '[]'::jsonb;
  v_selected text;
  v_changed boolean := false;
  v_opt record;
  v_ln record;
  v_opt_ok boolean;
  v_opt_ship bigint;
  v_opt_eco jsonb;
  v_opt_item jsonb;
  v_pick jsonb;
  v_fail text;
  v_qids jsonb;
begin
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) > c_max_lines
     or char_length(v_country) > 8
     or (v_region is not null and char_length(v_region) > 80)
     or (p_currency is not null and char_length(btrim(p_currency)) > 8)
     or (v_method is not null and (char_length(v_method) > 200 or v_method ~ '[[:cntrl:]]')) then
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
    v_choice := not v_flat and coalesce(m.shipping_method_choice, false);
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
          if v_choice then
            eco := jsonb_build_object('status', 'ok', 'shipping_charged_cents', 0);
          else
            eco := public.market_unit_economics_calc(r.vid, m.id, v_price, true, v_cur);
          end if;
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
          if v_status = 'ok' and not v_choice then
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

  if v_choice and v_gate is null and not v_empty and v_shipping_ok then
    v_cands := public.shop_shipping_candidates(
      m.id,
      (select jsonb_agg(jsonb_build_object('variantId', l.e->>'variantId', 'quantity', l.e->'quantity') order by l.ord)
         from jsonb_array_elements(v_lines) with ordinality as l(e, ord)),
      v_cur);
    v_sel := public.shop_shipping_select(v_cands);
    for v_opt in
      select t.e, t.ord from jsonb_array_elements(v_sel) with ordinality as t(e, ord) order by t.ord
    loop
      v_opt_ok := true;
      v_opt_ship := 0;
      v_qids := '[]'::jsonb;
      for v_ln in
        select l.e, l.ord from jsonb_array_elements(v_lines) with ordinality as l(e, ord) order by l.ord
      loop
        v_opt_eco := public.market_unit_economics_calc(
          (v_ln.e->>'variantId')::uuid, m.id, (v_ln.e->>'unitPriceCents')::int, true, v_cur,
          array[v_opt.e->>'method']);
        if v_opt_eco->>'status' <> 'ok' or v_opt_eco->>'shipping_charged_cents' is null then
          v_opt_ok := false;
          v_fail := coalesce(v_fail, v_opt_eco->>'status');
          exit;
        end if;
        if v_opt_eco->>'quote_id' is not null then
          v_qids := v_qids || jsonb_build_array((v_opt_eco->>'quote_id')::bigint);
        end if;
        v_opt_ship := v_opt_ship + (v_opt_eco->>'shipping_charged_cents')::bigint * (v_ln.e->>'quantity')::bigint;
      end loop;
      if v_opt_ok and v_opt_ship between 0 and c_max_total then
        v_opt_item := (v_opt.e - 'shippingCents' - 'quoteIds')
          || jsonb_build_object('shippingCents', v_opt_ship, 'quoteIds', v_qids);
        v_options := v_options || jsonb_build_array(v_opt_item);
      end if;
    end loop;
    if jsonb_array_length(v_options) = 0 then
      v_shipping_ok := false;
      v_blockers := public.shop_quote_blocker_add(v_blockers, 'shipping_unavailable');
      if v_fail is not null then
        v_blockers := public.shop_quote_blocker_add(v_blockers, case v_fail
          when 'currency_mismatch' then 'cost_currency_mismatch'
          when 'below_minimum' then 'margin_below_minimum'
          when 'impossible' then 'margin_impossible'
          when 'shipping_unset' then 'shipping_rate_missing'
          when 'fee_unknown' then 'payment_fee_unknown'
          else v_fail end);
      end if;
    else
      if v_method is not null then
        select o into v_pick from jsonb_array_elements(v_options) o where o->>'method' = v_method limit 1;
      end if;
      if v_pick is null then
        v_changed := v_method is not null;
        v_pick := v_options->0;
      end if;
      v_selected := v_pick->>'method';
      v_shipping := (v_pick->>'shippingCents')::bigint;
    end if;
  end if;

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
    'shippingOptions', case when v_shipping_ok then v_options else '[]'::jsonb end,
    'shippingSelected', case when v_shipping_ok then to_jsonb(v_selected) else 'null'::jsonb end,
    'shippingMethodChanged', v_changed,
    'tax', jsonb_build_object('status', 'not_modeled', 'cents', null),
    'totalCents', v_total_out,
    'paymentMethods', to_jsonb(v_methods),
    'quotedAt', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
  );
end $$;

create or replace function public.shop_quote_calc(p_market uuid, p_country text, p_region text, p_lines jsonb, p_currency text)
returns jsonb
language sql stable security definer set search_path = public, pg_temp set statement_timeout = '3s' as $$
  select public.shop_quote_calc(p_market, p_country, p_region, p_lines, p_currency, null::text)
$$;

create function public.shop_quote(
  p_market uuid, p_country text, p_region text, p_lines jsonb, p_currency text, p_shipment_method text
)
returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp set statement_timeout = '2s' as $$
declare
  c jsonb := public.shop_quote_calc(p_market, p_country, p_region, p_lines, p_currency, p_shipment_method);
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
    'shippingOptions', case when v_ok then (
      select coalesce(jsonb_agg(jsonb_build_object(
               'method', o->'method', 'shippingCents', o->'shippingCents', 'etaMin', o->'etaMin', 'etaMax', o->'etaMax')
               order by t.ord), '[]'::jsonb)
        from jsonb_array_elements(c->'shippingOptions') with ordinality as t(o, ord)) else '[]'::jsonb end,
    'shippingSelected', case when v_ok then c->'shippingSelected' else 'null'::jsonb end,
    'shippingMethodChanged', case when v_ok then c->'shippingMethodChanged' else to_jsonb(false) end,
    'tax', c->'tax',
    'totalCents', case when v_ok then c->'totalCents' else 'null'::jsonb end,
    'paymentMethods', case when v_ok then c->'paymentMethods' else '[]'::jsonb end,
    'quotedAt', c->'quotedAt'
  );
end $$;

create or replace function public.shop_quote(p_market uuid, p_country text, p_region text, p_lines jsonb, p_currency text)
returns jsonb
language sql stable security definer set search_path = public, pg_temp set statement_timeout = '2s' as $$
  select public.shop_quote(p_market, p_country, p_region, p_lines, p_currency, null::text)
$$;

revoke all on function public.market_unit_economics_calc(uuid, uuid, int, boolean, text, text[]) from public, anon, authenticated, service_role;
revoke all on function public.shop_quote_calc(uuid, text, text, jsonb, text, text) from public, anon, authenticated, service_role;
revoke all on function public.shop_quote(uuid, text, text, jsonb, text, text) from public;
grant execute on function public.shop_quote(uuid, text, text, jsonb, text, text) to anon, authenticated;
