-- Phase C step 11b: price suggestions and drift report (docs/espacos/market-restructure.md 7.3, 7.4, 7.5).
--   * market_price_suggest: read-only. Suggestion = EUR price x latest reference rate (rounded up to the cent), then rounded UP
--     to the next price ending in p_ending_cents (default 90). Economics come from market_unit_economics_calc (no margin logic here).
--     Nothing is written; the owner saves drafts through market_price_set and activates through market_price_activate (gate).
--   * market_price_drift_report: read-only. For each active price in a non-base currency: ok, warning (margin within
--     p_warning_bps of the floor above it), blocked (below the minimum, with shortfall and a suggested new price) or unknown.
--   * Economics are evaluated non-strict (margin math only); sandbox/manual/stale quote checks stay in the activation gate,
--     but both functions expose quote_environment, quote_source, quote_age_hours, quote_stale and fx_rate_age_hours so the UI can warn.
--   * Integer math only. Guard: markets.view and costs.view.

create function public.market_price_round_up(p_cents bigint, p_ending_cents int) returns bigint
language sql immutable as $$
  select case
    when p_cents is null or p_cents < 0 or p_ending_cents is null or p_ending_cents not between 0 and 99 then null
    else p_cents + ((p_ending_cents - (p_cents % 100) + 100) % 100)
  end
$$;

create function public.market_price_suggest(p_market uuid, p_currency text, p_ending_cents int default 90)
returns table (
  variant_id            uuid,
  sku                   text,
  product_name          text,
  eur_price_cents       int,
  current_price_id      uuid,
  current_state         text,
  current_price_cents   int,
  current_version       int,
  suggested_price_cents bigint,
  min_price_cents       bigint,
  shortfall_cents       bigint,
  status                text,
  differs               boolean,
  fx_as_of              timestamptz,
  fx_rate_age_hours     int,
  quote_environment     text,
  quote_source          text,
  quote_age_hours       int,
  quote_stale           boolean
)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare
  c_cap constant bigint := 100000000;
  v_base text := public.money_base_currency()::text;
  v_cur text := upper(btrim(coalesce(p_currency, '')));
  v_rate bigint;
  v_as_of timestamptz;
  v_fx_age int;
  v_qat timestamptz;
  v_max_active boolean;
  v_max_days int;
  v_raw bigint;
  v_sug bigint;
  v_eco jsonb;
  v_status text;
  r record;
begin
  if not (public.has_action('markets.view') and public.has_action('costs.view')) then
    raise exception 'forbidden';
  end if;
  if v_cur !~ '^[A-Z]{3}$' or v_cur = v_base or p_ending_cents is null or p_ending_cents not between 0 and 99 then
    raise exception 'setting_invalid';
  end if;
  perform 1 from public.markets where id = p_market;
  if not found then
    raise exception 'market_not_found';
  end if;
  perform 1 from public.currencies where code = v_cur;
  if not found then
    raise exception 'setting_invalid';
  end if;

  select ms.quote_max_age_active, ms.quote_max_age_days into v_max_active, v_max_days from public.market_settings ms;
  v_rate := public.fx_latest_rate_micro(v_base, v_cur);
  select fr.as_of into v_as_of
    from public.fx_reference_rates fr
   where fr.base = v_base and fr.quote = v_cur
   order by fr.as_of desc, fr.id desc
   limit 1;
  v_fx_age := case when v_as_of is null then null else floor(extract(epoch from now() - v_as_of) / 3600)::int end;

  for r in
    select p.variant_id as vid, v.sku as vsku, pr.name as pname, p.price_cents as eur_cents,
           cur.id as cur_id, cur.state as cur_state, cur.price_cents as cur_cents, cur.version as cur_version
      from public.market_variant_prices p
      join public.product_variants v on v.id = p.variant_id
      join public.products pr on pr.id = v.product_id
      left join lateral (
        select x.id, x.state, x.price_cents, x.version
          from public.market_variant_prices x
         where x.market_id = p.market_id and x.variant_id = p.variant_id
           and x.currency = v_cur and x.state in ('draft', 'active')
         order by (x.state = 'draft') desc
         limit 1
      ) cur on true
     where p.market_id = p_market and p.currency = v_base and p.state = 'active'
     order by pr.name collate "C", v.sku collate "C"
  loop
    v_sug := null;
    v_status := null;
    v_eco := null;
    v_qat := null;
    if v_rate is not null then
      v_raw := public.market_fx_convert_cents(r.eur_cents, v_rate, 0, true);
      v_sug := public.market_price_round_up(greatest(coalesce(v_raw, -1), 1), p_ending_cents);
      if v_raw is null or v_sug is null or v_sug > c_cap then
        v_sug := null;
        v_status := 'impossible';
      end if;
    end if;
    if v_status is null then
      v_eco := public.market_unit_economics_calc(r.vid, p_market, v_sug::int, false, v_cur);
      v_status := v_eco->>'status';
      select q.quoted_at into v_qat from public.pod_cost_quotes q where q.id = (v_eco->>'quote_id')::bigint;
    end if;

    variant_id := r.vid;
    sku := r.vsku;
    product_name := r.pname;
    eur_price_cents := r.eur_cents;
    current_price_id := r.cur_id;
    current_state := r.cur_state;
    current_price_cents := r.cur_cents;
    current_version := case when r.cur_state = 'draft' then r.cur_version end;
    suggested_price_cents := v_sug;
    min_price_cents := (v_eco->>'min_price_cents')::bigint;
    shortfall_cents := (v_eco->>'shortfall_cents')::bigint;
    status := v_status;
    differs := v_sug is not null and v_sug is distinct from r.cur_cents::bigint;
    fx_as_of := v_as_of;
    fx_rate_age_hours := v_fx_age;
    quote_environment := v_eco->>'quote_environment';
    quote_source := v_eco->>'quote_source';
    quote_age_hours := case when v_qat is null then null else floor(extract(epoch from now() - v_qat) / 3600)::int end;
    quote_stale := coalesce(v_max_active and v_qat is not null and v_qat < now() - make_interval(days => v_max_days), false);
    return next;
  end loop;
end $$;

create function public.market_price_drift_report(
  p_market uuid, p_currency text, p_warning_bps int default 1000, p_ending_cents int default 90
)
returns table (
  price_id              uuid,
  variant_id            uuid,
  sku                   text,
  product_name          text,
  price_cents           int,
  band                  text,
  status                text,
  margin_cents          bigint,
  margin_required_cents bigint,
  min_price_cents       bigint,
  shortfall_cents       bigint,
  suggested_price_cents bigint,
  fx_as_of              timestamptz,
  fx_rate_age_hours     int,
  quote_environment     text,
  quote_source          text,
  quote_age_hours       int,
  quote_stale           boolean
)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare
  c_cap constant bigint := 100000000;
  v_base text := public.money_base_currency()::text;
  v_cur text := upper(btrim(coalesce(p_currency, '')));
  v_eco jsonb;
  v_status text;
  v_band text;
  v_margin bigint;
  v_required bigint;
  v_min bigint;
  v_sug bigint;
  v_qat timestamptz;
  v_fx timestamptz;
  v_max_active boolean;
  v_max_days int;
  r record;
begin
  if not (public.has_action('markets.view') and public.has_action('costs.view')) then
    raise exception 'forbidden';
  end if;
  if v_cur !~ '^[A-Z]{3}$' or v_cur = v_base
     or p_warning_bps is null or p_warning_bps not between 0 and 10000
     or p_ending_cents is null or p_ending_cents not between 0 and 99 then
    raise exception 'setting_invalid';
  end if;
  perform 1 from public.markets where id = p_market;
  if not found then
    raise exception 'market_not_found';
  end if;
  perform 1 from public.currencies where code = v_cur;
  if not found then
    raise exception 'setting_invalid';
  end if;
  select ms.quote_max_age_active, ms.quote_max_age_days into v_max_active, v_max_days from public.market_settings ms;

  for r in
    select p.id as pid, p.variant_id as vid, v.sku as vsku, pr.name as pname, p.price_cents as cents
      from public.market_variant_prices p
      join public.product_variants v on v.id = p.variant_id
      join public.products pr on pr.id = v.product_id
     where p.market_id = p_market and p.currency = v_cur and p.state = 'active'
     order by pr.name collate "C", v.sku collate "C"
  loop
    v_eco := public.market_unit_economics_calc(r.vid, p_market, r.cents, false, v_cur);
    v_status := v_eco->>'status';
    v_margin := (v_eco->>'margin_cents')::bigint;
    v_required := (v_eco->>'margin_required_cents')::bigint;
    v_min := (v_eco->>'min_price_cents')::bigint;
    v_sug := null;
    v_fx := (v_eco->>'fx_as_of')::timestamptz;
    select q.quoted_at into v_qat from public.pod_cost_quotes q where q.id = (v_eco->>'quote_id')::bigint;
    if v_status = 'ok' then
      v_band := case
        when v_margin < v_required + (v_required * p_warning_bps + 9999) / 10000 then 'warning'
        else 'ok'
      end;
    elsif v_status = 'below_minimum' then
      v_band := 'blocked';
      v_sug := public.market_price_round_up(v_min, p_ending_cents);
      if v_sug is null or v_sug > c_cap then
        v_sug := v_min;
      end if;
    else
      v_band := 'unknown';
    end if;

    price_id := r.pid;
    variant_id := r.vid;
    sku := r.vsku;
    product_name := r.pname;
    price_cents := r.cents;
    band := v_band;
    status := v_status;
    margin_cents := v_margin;
    margin_required_cents := v_required;
    min_price_cents := v_min;
    shortfall_cents := (v_eco->>'shortfall_cents')::bigint;
    suggested_price_cents := v_sug;
    fx_as_of := v_fx;
    fx_rate_age_hours := case when v_fx is null then null else floor(extract(epoch from now() - v_fx) / 3600)::int end;
    quote_environment := v_eco->>'quote_environment';
    quote_source := v_eco->>'quote_source';
    quote_age_hours := case when v_qat is null then null else floor(extract(epoch from now() - v_qat) / 3600)::int end;
    quote_stale := coalesce(v_max_active and v_qat is not null and v_qat < now() - make_interval(days => v_max_days), false);
    return next;
  end loop;
end $$;

revoke all on function public.market_price_round_up(bigint, int) from public, anon, authenticated;
revoke all on function public.market_price_suggest(uuid, text, int) from public, anon;
revoke all on function public.market_price_drift_report(uuid, text, int, int) from public, anon;
grant execute on function public.market_price_suggest(uuid, text, int) to authenticated;
grant execute on function public.market_price_drift_report(uuid, text, int, int) to authenticated;
