create or replace function public.market_unit_economics_calc(
  p_variant uuid, p_market uuid, p_price_cents int, p_strict boolean
) returns jsonb
language plpgsql stable security definer set search_path = public as $$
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

  if v_price is null then
    select p.price_cents into v_price
      from public.market_variant_prices p
     where p.market_id = p_market and p.variant_id = p_variant and p.state in ('draft', 'active')
     order by (p.state = 'draft') desc
     limit 1;
  end if;

  select count(*), count(*) filter (where q.product_cents is null or q.shipping_cents is null)
    into v_rows, v_incomplete
    from public.pod_cost_quotes_current q
   where q.variant_id = p_variant and q.country_code = m.country_code;

  if v_rows = 0 or v_incomplete > 0 then
    v_status := 'cost_unknown';
  else
    select q.id, q.product_cents, q.shipping_cents, q.environment, q.source
      into v_qid, v_product, v_shipping, v_env, v_src
      from public.pod_cost_quotes_current q
     where q.variant_id = p_variant and q.country_code = m.country_code
     order by q.product_cents::bigint + q.shipping_cents desc, q.quoted_at desc, q.id desc
     limit 1;
    if exists (
      select 1 from public.pod_cost_quotes_current q
       where q.variant_id = p_variant and q.country_code = m.country_code and q.currency <> m.currency
    ) then
      v_status := 'currency_mismatch';
    elsif p_strict and exists (
      select 1 from public.pod_cost_quotes_current q
       where q.variant_id = p_variant and q.country_code = m.country_code and q.environment = 'sandbox'
    ) then
      v_status := 'quote_sandbox';
    elsif p_strict and exists (
      select 1 from public.pod_cost_quotes_current q
       where q.variant_id = p_variant and q.country_code = m.country_code and q.source = 'manual'
    ) then
      v_status := 'quote_manual';
    elsif p_strict and st.quote_max_age_active and exists (
      select 1 from public.pod_cost_quotes_current q
       where q.variant_id = p_variant and q.country_code = m.country_code
         and q.quoted_at < now() - make_interval(days => st.quote_max_age_days)
    ) then
      v_status := 'quote_stale';
    end if;
  end if;

  select f.min_cents into v_floor from public.shop_margin_floors f where f.currency = m.currency;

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
    select count(*),
           count(*) filter (where c.fee_bps is null or c.fee_fixed_cents is null
                                  or c.fee_currency is distinct from m.currency)
      into v_methods, v_unknown
      from public.market_payment_methods mp
      join public.payment_method_catalog c on c.code = mp.method
     where mp.market_id = m.id and mp.enabled and c.active
       and (c.allowed_countries is null or m.country_code = any (c.allowed_countries))
       and (c.allowed_currencies is null or m.currency = any (c.allowed_currencies));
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
      select c.code, c.fee_bps, c.fee_fixed_cents
        from public.market_payment_methods mp
        join public.payment_method_catalog c on c.code = mp.method
       where mp.market_id = m.id and mp.enabled and c.active
         and (c.allowed_countries is null or m.country_code = any (c.allowed_countries))
         and (c.allowed_currencies is null or m.currency = any (c.allowed_currencies))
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
        select c.fee_bps, c.fee_fixed_cents
          from public.market_payment_methods mp
          join public.payment_method_catalog c on c.code = mp.method
         where mp.market_id = m.id and mp.enabled and c.active
           and (c.allowed_countries is null or m.country_code = any (c.allowed_countries))
           and (c.allowed_currencies is null or m.currency = any (c.allowed_currencies))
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
    select c.code, public.market_fee_cents(v_price + v_charged, c.fee_bps, c.fee_fixed_cents)
      into v_fee_method, v_fee
      from public.market_payment_methods mp
      join public.payment_method_catalog c on c.code = mp.method
     where mp.market_id = m.id and mp.enabled and c.active
       and (c.allowed_countries is null or m.country_code = any (c.allowed_countries))
       and (c.allowed_currencies is null or m.currency = any (c.allowed_currencies))
     order by public.market_fee_cents(v_price + v_charged, c.fee_bps, c.fee_fixed_cents) desc, c.code collate "C"
     limit 1;
    v_req := public.market_margin_required_cents(v_price, 'absolute_cents', v_floor);
    v_margin := v_price - v_cost - v_fee;
    if exists (
      select 1
        from public.market_payment_methods mp
        join public.payment_method_catalog c on c.code = mp.method
       where mp.market_id = m.id and mp.enabled and c.active
         and (c.allowed_countries is null or m.country_code = any (c.allowed_countries))
         and (c.allowed_currencies is null or m.currency = any (c.allowed_currencies))
         and not public.market_price_meets(
               v_price, v_charged, v_cost, 'absolute_cents', v_floor, c.fee_bps, c.fee_fixed_cents)
    ) then
      v_status := 'below_minimum';
      v_short := greatest(v_min - v_price, 1);
    else
      v_status := 'ok';
      v_short := 0;
    end if;
  end if;

  return jsonb_build_object(
    'status', v_status,
    'currency', m.currency,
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
    'quote_environment', v_env,
    'quote_source', v_src
  );
end $$;

create or replace function public.market_upsert(p_id uuid, p_patch jsonb, p_version int) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  m public.markets;
  allowed text[] := array[
    'name', 'currency', 'default_locale', 'locales', 'url_prefix', 'offers', 'tax_mode', 'duty_mode',
    'shipping_mode', 'payment_methods', 'notes'
  ];
begin
  if not public.has_action('markets.configure') then
    raise exception 'forbidden';
  end if;
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' then
    raise exception 'setting_invalid';
  end if;
  if p_id is null then
    allowed := array_append(allowed, 'country_code');
  end if;
  if exists (select 1 from jsonb_object_keys(p_patch) k where k <> all (allowed)) then
    raise exception 'setting_invalid';
  end if;

  begin
    if p_id is null then
      insert into public.markets (country_code, name, currency, created_by, updated_by)
      values (
        upper(btrim(p_patch->>'country_code')), btrim(p_patch->>'name'),
        upper(btrim(p_patch->>'currency')), auth.uid(), auth.uid()
      )
      returning * into m;
    else
      select * into m from public.markets where id = p_id for update;
      if not found then
        raise exception 'market_not_found';
      end if;
      if p_version is not null and m.version <> p_version then
        raise exception 'version_conflict';
      end if;
      if p_patch ?| array['currency', 'shipping_mode']
         and (
           (p_patch ? 'currency' and upper(btrim(p_patch->>'currency')) is distinct from m.currency)
           or (p_patch ? 'shipping_mode' and p_patch->>'shipping_mode' is distinct from m.shipping_mode)
         )
         and (
           exists (select 1 from public.market_variant_prices where market_id = m.id and state = 'active')
           or exists (select 1 from public.market_shipping_rates where market_id = m.id and active)
         ) then
        raise exception 'market_transition_invalid';
      end if;
      if m.state in ('pilot', 'open') and p_patch ?| array[
           'currency', 'default_locale', 'locales', 'offers', 'tax_mode', 'duty_mode', 'shipping_mode',
           'payment_methods'
         ] then
        raise exception 'market_transition_invalid';
      end if;
    end if;

    update public.markets set
      name = case when p_patch ? 'name' then btrim(p_patch->>'name') else name end,
      currency = case when p_patch ? 'currency' then upper(btrim(p_patch->>'currency')) else currency end,
      default_locale = case when p_patch ? 'default_locale'
                            then nullif(btrim(p_patch->>'default_locale'), '') else default_locale end,
      locales = case when p_patch ? 'locales'
                     then array(select jsonb_array_elements_text(p_patch->'locales')) else locales end,
      url_prefix = case when p_patch ? 'url_prefix'
                        then nullif(btrim(p_patch->>'url_prefix'), '') else url_prefix end,
      offers = case when p_patch ? 'offers'
                    then array(select jsonb_array_elements_text(p_patch->'offers')) else offers end,
      tax_mode = case when p_patch ? 'tax_mode' then p_patch->>'tax_mode' else tax_mode end,
      duty_mode = case when p_patch ? 'duty_mode' then p_patch->>'duty_mode' else duty_mode end,
      shipping_mode = case when p_patch ? 'shipping_mode' then p_patch->>'shipping_mode' else shipping_mode end,
      payment_methods = case when p_patch ? 'payment_methods'
                             then array(select jsonb_array_elements_text(p_patch->'payment_methods'))
                             else payment_methods end,
      notes = case when p_patch ? 'notes' then nullif(btrim(p_patch->>'notes'), '') else notes end,
      version = case when p_id is null then version else version + 1 end,
      updated_at = now(),
      updated_by = auth.uid()
    where id = m.id
    returning * into m;
  exception
    when check_violation or not_null_violation or unique_violation or foreign_key_violation
      or invalid_text_representation or numeric_value_out_of_range or invalid_parameter_value
      or datatype_mismatch or string_data_right_truncation then
      raise exception 'setting_invalid';
  end;

  return m.id;
end $$;

create or replace function public.market_set_state(p_market uuid, p_to text, p_reason text, p_version int)
returns void
language plpgsql security definer set search_path = public as $$
declare
  m public.markets;
  v_reason text := btrim(coalesce(p_reason, ''));
begin
  if p_to is null or p_to not in ('closed', 'waitlist', 'pilot', 'open', 'paused') then
    raise exception 'market_transition_invalid';
  end if;
  if p_to = 'paused' then
    if not (public.has_action('markets.switch') or public.has_action('shop.manage')) then
      raise exception 'forbidden';
    end if;
  elsif not public.has_action('markets.switch') then
    raise exception 'forbidden';
  end if;
  if v_reason = '' then
    raise exception 'reason_required';
  end if;
  if char_length(v_reason) > 300 then
    raise exception 'setting_invalid';
  end if;

  select * into m from public.markets where id = p_market for update;
  if not found then
    raise exception 'market_not_found';
  end if;
  if p_version is not null and m.version <> p_version then
    raise exception 'version_conflict';
  end if;
  if not public.market_transition_allowed(m.state, p_to) then
    raise exception 'market_transition_invalid';
  end if;
  if m.state = 'paused' and p_to = 'open'
     and not exists (select 1 from public.market_state_log
                      where market_id = m.id and to_state in ('pilot', 'open')) then
    raise exception 'market_transition_invalid';
  end if;

  if p_to in ('pilot', 'open') then
    if m.default_locale is null or m.tax_mode is null or m.duty_mode is null or m.shipping_mode is null
       or not exists (select 1 from public.shop_margin_floors where currency = m.currency)
       or not exists (select 1 from public.currencies where code = m.currency and active)
       or ((select count(*) from public.currencies where active) > 1
           and not coalesce((select multi_currency_ready from public.market_settings), false))
       or (select count(*) from public.market_criteria where market_id = m.id) <> 11
       or exists (select 1 from public.market_criteria where market_id = m.id and status = 'pending') then
      raise exception 'market_criteria_unmet';
    end if;
    if m.tax_mode is distinct from 'not_collected' then
      raise exception 'tax_not_modeled';
    end if;
    perform 1
      from public.market_payment_methods mp
      join public.payment_method_catalog c on c.code = mp.method
     where mp.market_id = m.id
       for share of mp, c;
    perform 1 from public.market_shipping_rates where market_id = m.id and active for share;
    if not exists (
      select 1
        from public.market_payment_methods mp
        join public.payment_method_catalog c on c.code = mp.method
       where mp.market_id = m.id and mp.enabled and c.active
         and c.fee_bps is not null and c.fee_fixed_cents is not null and c.fee_currency = m.currency
         and (c.allowed_countries is null or m.country_code = any (c.allowed_countries))
         and (c.allowed_currencies is null or m.currency = any (c.allowed_currencies))
    ) then
      if exists (select 1 from public.market_payment_methods where market_id = m.id and enabled) then
        raise exception 'payment_fee_unknown';
      end if;
      raise exception 'payment_method_missing';
    end if;
    perform public.market_active_prices_gate(m.id, true);
  end if;

  update public.markets
     set state = p_to, version = version + 1, updated_at = now(), updated_by = auth.uid()
   where id = m.id;

  insert into public.market_state_log
    (market_id, from_state, to_state, reason, actor_id, actor_kind, criteria_snapshot)
  values
    (m.id, m.state, p_to, v_reason, auth.uid(), 'user', public.market_criteria_snapshot(m.id));
end $$;
