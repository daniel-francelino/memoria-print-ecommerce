alter table public.market_settings
  add column fx_buffer_bps int check (fx_buffer_bps is null or fx_buffer_bps between 0 and 10000);

alter table public.shop_economics_log drop constraint if exists shop_economics_log_field_check;
alter table public.shop_economics_log
  add constraint shop_economics_log_field_check
  check (field in ('daily_order_cap', 'weekly_order_cap', 'cap_active', 'margin_floor', 'fx_buffer_bps'));

drop index public.market_variant_prices_active_uniq;
drop index public.market_variant_prices_draft_uniq;
create unique index market_variant_prices_active_uniq
  on public.market_variant_prices (market_id, variant_id, currency) where state = 'active';
create unique index market_variant_prices_draft_uniq
  on public.market_variant_prices (market_id, variant_id, currency) where state = 'draft';

create table public.payment_method_fees (
  method          text not null references public.payment_method_catalog (code) on delete restrict,
  currency        char(3) not null references public.currencies (code) on delete restrict,
  fee_bps         int not null check (fee_bps between 0 and 10000),
  fee_fixed_cents int not null check (fee_fixed_cents between 0 and 100000000),
  version         int not null default 1,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  updated_by      uuid,
  primary key (method, currency),
  constraint payment_method_fees_mb_way_eur check (method <> 'mb_way' or currency = 'EUR')
);

create trigger payment_method_fees_no_delete_trg
  before delete on public.payment_method_fees for each row execute function public.market_block_change();
create trigger payment_method_fees_no_truncate_trg
  before truncate on public.payment_method_fees for each statement execute function public.market_block_change();

alter table public.payment_method_fees enable row level security;
create policy "read payment method fees" on public.payment_method_fees
  for select to authenticated using (public.has_action('markets.view') and public.has_action('costs.view'));
revoke all on table public.payment_method_fees from public, anon, authenticated, service_role;
grant select on table public.payment_method_fees to authenticated;

create function public.payment_method_fee_resolve(p_method text, p_currency text)
returns table (fee_bps int, fee_fixed_cents int)
language sql stable set search_path = public as $$
  select f.fee_bps, f.fee_fixed_cents
    from public.payment_method_fees f
   where f.method = p_method and f.currency = p_currency
  union all
  select c.fee_bps, c.fee_fixed_cents
    from public.payment_method_catalog c
   where c.code = p_method and c.fee_currency = p_currency
     and c.fee_bps is not null and c.fee_fixed_cents is not null
     and not exists (select 1 from public.payment_method_fees f where f.method = c.code and f.currency = p_currency)
  limit 1
$$;

create function public.market_fx_convert_cents(
  p_cents bigint, p_rate_micro bigint, p_extra_bps int, p_up boolean
) returns bigint
language plpgsql immutable as $$
declare
  c_den constant numeric := 10000000000;
  c_cap constant numeric := 100000000;
  v_num numeric;
  v_out numeric;
begin
  if p_cents is null or p_cents < 0 or p_rate_micro is null or p_rate_micro < 1
     or p_extra_bps is null or p_extra_bps < 0 then
    raise exception 'setting_invalid';
  end if;
  v_num := p_cents::numeric * p_rate_micro::numeric * (10000 + p_extra_bps)::numeric;
  if p_up then
    v_out := div(v_num + c_den - 1, c_den);
  else
    v_out := div(v_num, c_den);
  end if;
  if v_out > c_cap then
    return null;
  end if;
  return v_out::bigint;
end $$;

create function public.market_unit_economics_calc(
  p_variant uuid, p_market uuid, p_price_cents int, p_strict boolean, p_currency text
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
  v_base text := public.money_base_currency()::text;
  v_cur text;
  v_qcur text;
  v_conv boolean := false;
  v_fx_rate bigint;
  v_fx_as_of timestamptz;
  v_eur_floor int;
  v_floor_big bigint;
  v_out jsonb;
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
   where q.variant_id = p_variant and q.country_code = m.country_code
     and (v_qcur is null or q.currency = v_qcur);

  if v_status is not null then
    null;
  elsif v_rows = 0 or v_incomplete > 0 then
    if v_rows = 0 and v_qcur is not null and exists (
      select 1 from public.pod_cost_quotes_current q
       where q.variant_id = p_variant and q.country_code = m.country_code
    ) then
      v_status := 'currency_mismatch';
    else
      v_status := 'cost_unknown';
    end if;
  else
    select q.id, q.product_cents, q.shipping_cents, q.environment, q.source
      into v_qid, v_product, v_shipping, v_env, v_src
      from public.pod_cost_quotes_current q
     where q.variant_id = p_variant and q.country_code = m.country_code
       and (v_qcur is null or q.currency = v_qcur)
     order by q.product_cents::bigint + q.shipping_cents desc, q.quoted_at desc, q.id desc
     limit 1;
    if v_qcur is null and exists (
      select 1 from public.pod_cost_quotes_current q
       where q.variant_id = p_variant and q.country_code = m.country_code and q.currency <> v_cur
    ) then
      v_status := 'currency_mismatch';
    elsif p_strict and exists (
      select 1 from public.pod_cost_quotes_current q
       where q.variant_id = p_variant and q.country_code = m.country_code
         and (v_qcur is null or q.currency = v_qcur) and q.environment = 'sandbox'
    ) then
      v_status := 'quote_sandbox';
    elsif p_strict and exists (
      select 1 from public.pod_cost_quotes_current q
       where q.variant_id = p_variant and q.country_code = m.country_code
         and (v_qcur is null or q.currency = v_qcur) and q.source = 'manual'
    ) then
      v_status := 'quote_manual';
    elsif p_strict and st.quote_max_age_active and exists (
      select 1 from public.pod_cost_quotes_current q
       where q.variant_id = p_variant and q.country_code = m.country_code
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
  p_variant uuid, p_market uuid, p_price_cents int, p_strict boolean
) returns jsonb
language sql stable security definer set search_path = public as $$
  select public.market_unit_economics_calc(p_variant, p_market, p_price_cents, p_strict, null::text)
$$;

create function public.market_unit_economics(
  p_variant uuid, p_market uuid, p_price_cents int, p_strict boolean, p_currency text
) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not (public.has_action('markets.view') and public.has_action('costs.view')) then
    raise exception 'forbidden';
  end if;
  return public.market_unit_economics_calc(p_variant, p_market, p_price_cents, coalesce(p_strict, false), p_currency);
end $$;

create or replace function public.market_economics_raise(p_eco jsonb) returns void
language plpgsql immutable set search_path = public as $$
declare
  v_status text := p_eco->>'status';
begin
  if v_status = 'ok' then
    return;
  elsif v_status = 'cost_unknown' then
    raise exception 'cost_unknown';
  elsif v_status = 'currency_mismatch' then
    raise exception 'cost_currency_mismatch';
  elsif v_status = 'quote_sandbox' then
    raise exception 'quote_sandbox';
  elsif v_status = 'quote_manual' then
    raise exception 'quote_manual';
  elsif v_status = 'quote_stale' then
    raise exception 'quote_stale';
  elsif v_status = 'margin_unset' then
    raise exception 'margin_unset';
  elsif v_status = 'shipping_unset' then
    raise exception 'shipping_rate_missing';
  elsif v_status = 'payment_method_missing' then
    raise exception 'payment_method_missing';
  elsif v_status = 'fee_unknown' then
    raise exception 'payment_fee_unknown';
  elsif v_status = 'currency_not_released' then
    raise exception 'currency_not_released';
  elsif v_status = 'multi_currency_not_ready' then
    raise exception 'multi_currency_not_ready';
  elsif v_status = 'fx_buffer_unknown' then
    raise exception 'fx_buffer_unknown';
  elsif v_status = 'fx_rate_missing' then
    raise exception 'fx_rate_missing';
  elsif v_status = 'impossible' then
    raise exception 'margin_impossible';
  elsif v_status = 'below_minimum' then
    raise exception 'margin_below_minimum'
      using detail = format('shortfall_cents=%s min_price_cents=%s currency=%s',
                            p_eco->>'shortfall_cents', p_eco->>'min_price_cents', p_eco->>'currency');
  end if;
  raise exception 'setting_invalid';
end $$;

create or replace function public.market_active_prices_gate(p_market uuid, p_open boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  m public.markets;
  pr public.market_variant_prices;
  v_base text := public.money_base_currency()::text;
begin
  select * into m from public.markets where id = p_market;
  for pr in
    select * from public.market_variant_prices where market_id = p_market and state = 'active' for share
  loop
    if pr.currency::text <> v_base and pr.currency::text <> m.currency::text then
      continue;
    end if;
    if not exists (select 1 from public.currencies c where c.code = pr.currency and c.active) then
      raise exception 'currency_not_released';
    end if;
    if p_open then
      perform public.market_price_ready(pr.variant_id, p_market, true);
    end if;
    perform public.market_economics_raise(
      public.market_unit_economics_calc(pr.variant_id, p_market, pr.price_cents, p_open, pr.currency::text));
  end loop;
end $$;

create function public.market_price_set(
  p_market uuid, p_variant uuid, p_price_cents int, p_version int, p_currency text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  m public.markets;
  d public.market_variant_prices;
  v_previous int;
  v_cur text;
begin
  if not (public.has_action('markets.configure') and public.has_action('prices.update')) then
    raise exception 'forbidden';
  end if;
  if p_price_cents is null or p_price_cents < 1 or p_price_cents > 100000000 then
    raise exception 'setting_invalid';
  end if;
  select * into m from public.markets where id = p_market for share;
  if not found then
    raise exception 'market_not_found';
  end if;
  perform 1 from public.product_variants where id = p_variant;
  if not found then
    raise exception 'variant_not_found';
  end if;
  v_cur := coalesce(nullif(upper(btrim(coalesce(p_currency, ''))), ''), m.currency::text);
  perform 1 from public.currencies where code = v_cur;
  if not found then
    raise exception 'setting_invalid';
  end if;

  select * into d from public.market_variant_prices
   where market_id = p_market and variant_id = p_variant and currency = v_cur and state = 'draft' for update;

  begin
    if not found then
      if p_version is not null then
        raise exception 'version_conflict';
      end if;
      insert into public.market_variant_prices
        (market_id, variant_id, currency, price_cents, created_by, updated_by)
      values (p_market, p_variant, v_cur, p_price_cents, auth.uid(), auth.uid())
      returning * into d;
    else
      if p_version is null or d.version <> p_version then
        raise exception 'version_conflict';
      end if;
      v_previous := d.price_cents;
      update public.market_variant_prices
         set price_cents = p_price_cents,
             version = version + 1,
             updated_at = now(),
             updated_by = auth.uid()
       where id = d.id
       returning * into d;
    end if;
    insert into public.market_variant_price_log
      (price_id, market_id, variant_id, currency, event, price_cents, previous_price_cents, actor_id)
    values (d.id, d.market_id, d.variant_id, d.currency, 'set', d.price_cents, v_previous, auth.uid());
  exception
    when unique_violation then
      raise exception 'version_conflict';
    when check_violation or not_null_violation or foreign_key_violation
      or invalid_text_representation or numeric_value_out_of_range or invalid_parameter_value
      or datatype_mismatch or string_data_right_truncation then
      raise exception 'setting_invalid';
  end;

  return d.id;
end $$;

create or replace function public.market_price_set(p_market uuid, p_variant uuid, p_price_cents int, p_version int)
returns uuid
language sql security definer set search_path = public as $$
  select public.market_price_set(p_market, p_variant, p_price_cents, p_version, null::text)
$$;

create or replace function public.market_price_activate(p_price uuid, p_version int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  p public.market_variant_prices;
  m public.markets;
  old_active public.market_variant_prices;
  eco jsonb;
begin
  if not (public.has_action('markets.configure') and public.has_action('prices.update')
          and public.has_action('costs.view')) then
    raise exception 'forbidden';
  end if;
  select * into p from public.market_variant_prices where id = p_price;
  if not found then
    raise exception 'price_not_found';
  end if;
  select * into m from public.markets where id = p.market_id for share;
  select * into p from public.market_variant_prices where id = p_price for update;
  if p_version is null or p.version <> p_version then
    raise exception 'version_conflict';
  end if;
  if p.state <> 'draft' then
    raise exception 'setting_invalid';
  end if;
  if not exists (select 1 from public.currencies where code = p.currency and active) then
    raise exception 'currency_not_released';
  end if;
  if (select count(*) from public.currencies where active) > 1
     and not coalesce((select multi_currency_ready from public.market_settings), false) then
    raise exception 'multi_currency_not_ready';
  end if;

  select * into old_active from public.market_variant_prices
   where market_id = p.market_id and variant_id = p.variant_id and currency = p.currency and state = 'active' for update;
  if found and m.state in ('pilot', 'open') then
    raise exception 'market_transition_invalid';
  end if;

  perform public.market_price_ready(p.variant_id, p.market_id, m.state in ('pilot', 'open'));
  perform 1
    from public.market_payment_methods mp
    join public.payment_method_catalog c on c.code = mp.method
   where mp.market_id = m.id and mp.enabled
     for share of mp, c;
  perform 1 from public.market_shipping_rates where market_id = m.id and active for share;

  eco := public.market_unit_economics_calc(p.variant_id, p.market_id, p.price_cents, true, p.currency::text);
  perform public.market_economics_raise(eco);

  begin
    if old_active.id is not null then
      update public.market_variant_prices
         set state = 'retired', retired_at = now(), retired_by = auth.uid(),
             version = version + 1, updated_at = now(), updated_by = auth.uid()
       where id = old_active.id;
      insert into public.market_variant_price_log
        (price_id, market_id, variant_id, currency, event, price_cents, previous_price_cents, actor_id)
      values (old_active.id, old_active.market_id, old_active.variant_id, old_active.currency,
              'retire', old_active.price_cents, null, auth.uid());
    end if;
    update public.market_variant_prices
       set state = 'active', activated_at = now(), activated_by = auth.uid(),
           version = version + 1, updated_at = now(), updated_by = auth.uid()
     where id = p.id;
    insert into public.market_variant_price_log
      (price_id, market_id, variant_id, currency, event, price_cents, previous_price_cents, economics, actor_id)
    values (p.id, p.market_id, p.variant_id, p.currency, 'activate', p.price_cents,
            old_active.price_cents, eco, auth.uid());
  exception
    when unique_violation then
      raise exception 'version_conflict';
    when check_violation or not_null_violation then
      raise exception 'setting_invalid';
  end;

  return eco;
end $$;

create or replace function public.payment_method_fee_set(
  p_code text, p_fee_bps int, p_fee_fixed_cents int, p_fee_currency text, p_version int
) returns void
language plpgsql security definer set search_path = public as $$
declare
  c public.payment_method_catalog;
  pr record;
  v_currency text := nullif(upper(btrim(coalesce(p_fee_currency, ''))), '');
  v_affected int := 0;
begin
  if not (public.has_action('markets.configure') and public.has_action('costs.manage')) then
    raise exception 'forbidden';
  end if;
  select * into c from public.payment_method_catalog where code = p_code for update;
  if not found then
    raise exception 'payment_method_not_found';
  end if;
  if p_version is null or c.version <> p_version then
    raise exception 'version_conflict';
  end if;
  begin
    update public.payment_method_catalog
       set fee_bps = p_fee_bps, fee_fixed_cents = p_fee_fixed_cents, fee_currency = v_currency,
           version = version + 1, updated_at = now(), updated_by = auth.uid()
     where code = c.code;
  exception
    when check_violation or not_null_violation or foreign_key_violation
      or invalid_text_representation or numeric_value_out_of_range or invalid_parameter_value
      or datatype_mismatch or string_data_right_truncation then
      raise exception 'setting_invalid';
  end;

  for pr in
    select p.variant_id, p.market_id, p.price_cents, p.currency
      from public.market_variant_prices p
      join public.markets mk on mk.id = p.market_id and mk.state in ('pilot', 'open')
      join public.market_payment_methods mp
        on mp.market_id = p.market_id and mp.method = p_code and mp.enabled
     where p.state = 'active'
  loop
    if public.market_unit_economics_calc(pr.variant_id, pr.market_id, pr.price_cents, true, pr.currency::text)->>'status' <> 'ok' then
      v_affected := v_affected + 1;
    end if;
  end loop;

  insert into public.payment_method_fee_log
    (method, old_fee_bps, old_fee_fixed_cents, old_fee_currency, new_fee_bps, new_fee_fixed_cents,
     new_fee_currency, affected_active_prices, actor_id)
  values (c.code, c.fee_bps, c.fee_fixed_cents, c.fee_currency, p_fee_bps, p_fee_fixed_cents,
          v_currency, v_affected, auth.uid());
end $$;

create function public.payment_method_fee_currency_set(
  p_method text, p_currency text, p_fee_bps int, p_fee_fixed_cents int, p_version int
) returns void
language plpgsql security definer set search_path = public as $$
declare
  c public.payment_method_catalog;
  f public.payment_method_fees;
  pr record;
  v_currency text := upper(btrim(coalesce(p_currency, '')));
  v_affected int := 0;
begin
  if not (public.has_action('markets.configure') and public.has_action('costs.manage')) then
    raise exception 'forbidden';
  end if;
  if v_currency !~ '^[A-Z]{3}$' or p_fee_bps is null or p_fee_fixed_cents is null then
    raise exception 'setting_invalid';
  end if;
  select * into c from public.payment_method_catalog where code = p_method for share;
  if not found then
    raise exception 'payment_method_not_found';
  end if;
  if c.fee_currency is not distinct from v_currency then
    raise exception 'setting_invalid';
  end if;
  perform 1 from public.currencies where code = v_currency;
  if not found then
    raise exception 'setting_invalid';
  end if;

  select * into f from public.payment_method_fees where method = p_method and currency = v_currency for update;
  begin
    if not found then
      if p_version is not null then
        raise exception 'version_conflict';
      end if;
      insert into public.payment_method_fees (method, currency, fee_bps, fee_fixed_cents, updated_by)
      values (p_method, v_currency, p_fee_bps, p_fee_fixed_cents, auth.uid());
    else
      if p_version is null or f.version <> p_version then
        raise exception 'version_conflict';
      end if;
      update public.payment_method_fees
         set fee_bps = p_fee_bps, fee_fixed_cents = p_fee_fixed_cents,
             version = version + 1, updated_at = now(), updated_by = auth.uid()
       where method = p_method and currency = v_currency;
    end if;
  exception
    when unique_violation then
      raise exception 'version_conflict';
    when check_violation or not_null_violation or foreign_key_violation
      or invalid_text_representation or numeric_value_out_of_range or invalid_parameter_value
      or datatype_mismatch or string_data_right_truncation then
      raise exception 'setting_invalid';
  end;

  for pr in
    select p.variant_id, p.market_id, p.price_cents
      from public.market_variant_prices p
      join public.markets mk on mk.id = p.market_id and mk.state in ('pilot', 'open')
      join public.market_payment_methods mp
        on mp.market_id = p.market_id and mp.method = p_method and mp.enabled
     where p.state = 'active' and p.currency = v_currency
  loop
    if public.market_unit_economics_calc(pr.variant_id, pr.market_id, pr.price_cents, true, v_currency)->>'status' <> 'ok' then
      v_affected := v_affected + 1;
    end if;
  end loop;

  insert into public.payment_method_fee_log
    (method, old_fee_bps, old_fee_fixed_cents, old_fee_currency, new_fee_bps, new_fee_fixed_cents,
     new_fee_currency, affected_active_prices, actor_id)
  values (p_method, f.fee_bps, f.fee_fixed_cents, case when f.method is null then null else v_currency end,
          p_fee_bps, p_fee_fixed_cents, v_currency, v_affected, auth.uid());
end $$;

create function public.market_fx_buffer_set(p_bps int, p_reason text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_reason text := btrim(coalesce(p_reason, ''));
  v_old int;
begin
  if not public.has_action('markets.configure') then
    raise exception 'forbidden';
  end if;
  if p_bps is null or p_bps not between 0 and 10000 then
    raise exception 'setting_invalid';
  end if;
  if v_reason = '' then
    raise exception 'reason_required';
  end if;
  if char_length(v_reason) > 300 then
    raise exception 'setting_invalid';
  end if;
  select fx_buffer_bps into v_old from public.market_settings for update;
  update public.market_settings set fx_buffer_bps = p_bps, updated_at = now();
  insert into public.shop_economics_log (field, currency, old_value, new_value, reason, actor_id)
  values ('fx_buffer_bps', null, v_old, p_bps, v_reason, auth.uid());
end $$;

create or replace function public.market_set_state(p_market uuid, p_to text, p_reason text, p_version int)
returns void
language plpgsql security definer set search_path = public as $$
declare
  m public.markets;
  v_reason text := btrim(coalesce(p_reason, ''));
  v_base text := public.money_base_currency()::text;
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
       or not exists (select 1 from public.shop_margin_floors where currency = v_base)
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
        cross join lateral public.payment_method_fee_resolve(c.code, m.currency::text) fee
       where mp.market_id = m.id and mp.enabled and c.active
         and fee.fee_bps is not null and fee.fee_fixed_cents is not null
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

create function public.fx_rate_age_hours(p_base text, p_quote text) returns numeric
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_as_of timestamptz;
begin
  if auth.uid() is not null and not public.has_action('markets.view') then
    raise exception 'forbidden';
  end if;
  select r.as_of into v_as_of
    from public.fx_reference_rates r
   where r.base = upper(btrim(coalesce(p_base, ''))) and r.quote = upper(btrim(coalesce(p_quote, '')))
   order by r.as_of desc, r.id desc
   limit 1;
  if v_as_of is null then
    return null;
  end if;
  return round(extract(epoch from (now() - v_as_of)) / 3600.0, 2);
end $$;

revoke all on function public.payment_method_fee_resolve(text, text) from public, anon, authenticated;
revoke all on function public.market_fx_convert_cents(bigint, bigint, int, boolean) from public, anon, authenticated;
revoke all on function public.market_unit_economics_calc(uuid, uuid, int, boolean, text) from public, anon, authenticated;
revoke all on function public.market_unit_economics(uuid, uuid, int, boolean, text) from public, anon;
revoke all on function public.market_price_set(uuid, uuid, int, int, text) from public, anon;
revoke all on function public.payment_method_fee_currency_set(text, text, int, int, int) from public, anon;
revoke all on function public.market_fx_buffer_set(int, text) from public, anon, service_role;
revoke all on function public.fx_rate_age_hours(text, text) from public, anon;
grant execute on function public.fx_rate_age_hours(text, text) to authenticated, service_role;
grant execute on function public.market_unit_economics(uuid, uuid, int, boolean, text) to authenticated;
grant execute on function public.market_price_set(uuid, uuid, int, int, text) to authenticated;
grant execute on function public.payment_method_fee_currency_set(text, text, int, int, int) to authenticated;
grant execute on function public.market_fx_buffer_set(int, text) to authenticated;
