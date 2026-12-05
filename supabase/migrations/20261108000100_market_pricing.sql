alter table public.market_settings
  add column quote_max_age_days int not null default 7 check (quote_max_age_days between 1 and 365),
  add column quote_max_age_active boolean not null default false;

create table public.payment_method_catalog (
  code               text primary key check (code ~ '^[a-z][a-z0-9_]{1,29}$'),
  name               text not null check (char_length(name) between 1 and 80),
  kind               text not null check (kind in ('card', 'wallet', 'bank_transfer', 'local')),
  allowed_countries  text[] check (
                       allowed_countries is null
                       or (cardinality(allowed_countries) between 1 and 50
                           and array_position(allowed_countries, null) is null
                           and array_to_string(allowed_countries, ',') ~ '^[A-Z]{2}(,[A-Z]{2})*$')
                     ),
  allowed_currencies text[] check (
                       allowed_currencies is null
                       or (cardinality(allowed_currencies) between 1 and 10
                           and array_position(allowed_currencies, null) is null)
                     ),
  active             boolean not null default true,
  fee_bps            int check (fee_bps is null or fee_bps between 0 and 10000),
  fee_fixed_cents    int check (fee_fixed_cents is null or fee_fixed_cents between 0 and 100000000),
  fee_currency       char(3) references public.currencies (code) on delete restrict,
  notes              text check (notes is null or char_length(notes) <= 1000),
  version            int not null default 1,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  updated_by         uuid,
  constraint payment_method_catalog_fixed_currency check (fee_fixed_cents is null or fee_currency is not null),
  constraint payment_method_catalog_mb_way_pt_eur check (
    code <> 'mb_way'
    or coalesce(allowed_countries = array['PT']::text[] and allowed_currencies = array['EUR']::text[], false)
  ),
  constraint payment_method_catalog_multibanco_pt check (
    code <> 'multibanco' or coalesce(allowed_countries = array['PT']::text[], false)
  )
);

create table public.market_payment_methods (
  market_id  uuid not null references public.markets (id) on delete restrict,
  method     text not null references public.payment_method_catalog (code) on delete restrict,
  enabled    boolean not null default false,
  position   int not null default 0 check (position between 0 and 1000),
  version    int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid,
  primary key (market_id, method)
);

create table public.market_variant_prices (
  id           uuid primary key default gen_random_uuid(),
  market_id    uuid not null references public.markets (id) on delete restrict,
  variant_id   uuid not null references public.product_variants (id) on delete restrict,
  currency     char(3) not null references public.currencies (code) on delete restrict,
  price_cents  int not null check (price_cents between 1 and 100000000),
  state        text not null default 'draft' check (state in ('draft', 'active', 'retired')),
  version      int not null default 1,
  activated_at timestamptz,
  activated_by uuid,
  retired_at   timestamptz,
  retired_by   uuid,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  created_by   uuid,
  updated_by   uuid,
  constraint market_variant_prices_active_when check (state <> 'active' or activated_at is not null),
  constraint market_variant_prices_retired_when check (state <> 'retired' or retired_at is not null)
);
create unique index market_variant_prices_active_uniq
  on public.market_variant_prices (market_id, variant_id) where state = 'active';
create unique index market_variant_prices_draft_uniq
  on public.market_variant_prices (market_id, variant_id) where state = 'draft';
create index market_variant_prices_variant_idx on public.market_variant_prices (variant_id, market_id);

create table public.market_variant_price_log (
  id                   bigint generated always as identity primary key,
  price_id             uuid not null references public.market_variant_prices (id) on delete restrict,
  market_id            uuid not null references public.markets (id) on delete restrict,
  variant_id           uuid not null references public.product_variants (id) on delete restrict,
  currency             char(3) not null references public.currencies (code) on delete restrict,
  event                text not null check (event in ('set', 'activate', 'retire')),
  price_cents          int not null,
  previous_price_cents int,
  economics            jsonb,
  actor_id             uuid,
  created_at           timestamptz not null default now()
);
create index market_variant_price_log_price_idx on public.market_variant_price_log (price_id, id);
create index market_variant_price_log_variant_idx
  on public.market_variant_price_log (variant_id, market_id, id desc);

create table public.market_shipping_rates (
  id           uuid primary key default gen_random_uuid(),
  market_id    uuid not null references public.markets (id) on delete restrict,
  zone         text not null default 'default' check (zone ~ '^[a-z0-9][a-z0-9_-]{0,39}$'),
  method       text not null default 'standard' check (method ~ '^[a-z0-9][a-z0-9_-]{0,39}$'),
  mode         text not null default 'quoted' check (mode in ('quoted', 'fixed')),
  amount_cents int check (amount_cents is null or amount_cents between 0 and 100000000),
  currency     char(3) not null references public.currencies (code) on delete restrict,
  active       boolean not null default false,
  version      int not null default 1,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  created_by   uuid,
  updated_by   uuid,
  constraint market_shipping_rates_natural_uniq unique (market_id, zone, method),
  constraint market_shipping_rates_fixed_amount check ((mode = 'fixed') = (amount_cents is not null)),
  constraint market_shipping_rates_active_fixed check (not active or mode = 'fixed')
);

create table public.market_tax_rules (
  id         uuid primary key default gen_random_uuid(),
  market_id  uuid not null references public.markets (id) on delete restrict,
  code       text not null check (code ~ '^[a-z][a-z0-9_]{1,39}$'),
  kind       text not null check (kind in ('vat', 'sales_tax', 'gst', 'customs_duty', 'other')),
  rate_bps   int check (rate_bps is null or rate_bps between 0 and 10000),
  tax_mode   text check (tax_mode is null or tax_mode in ('inclusive', 'exclusive', 'not_collected')),
  duty_mode  text not null default 'dap' check (duty_mode in ('dap', 'not_applicable')),
  active     boolean not null default false,
  notes      text not null check (char_length(notes) <= 1000 and position('[confirmar]' in notes) > 0),
  version    int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid,
  constraint market_tax_rules_natural_uniq unique (market_id, code),
  constraint market_tax_rules_inactive_only check (not active)
);

create function public.market_block_change() returns trigger
language plpgsql as $$
begin
  raise exception 'forbidden';
end $$;

create trigger market_variant_price_log_immutable_trg
  before update or delete on public.market_variant_price_log
  for each row execute function public.market_block_change();

create trigger market_variant_price_log_no_truncate_trg
  before truncate on public.market_variant_price_log
  for each statement execute function public.market_block_change();

create trigger market_variant_prices_no_delete_trg
  before delete on public.market_variant_prices
  for each row execute function public.market_block_change();

create trigger market_variant_prices_no_truncate_trg
  before truncate on public.market_variant_prices
  for each statement execute function public.market_block_change();

create function public.market_variant_prices_guard() returns trigger
language plpgsql as $$
begin
  if old.state = 'retired'
     or new.market_id <> old.market_id
     or new.variant_id <> old.variant_id
     or new.created_at <> old.created_at
     or (old.state = 'active'
         and (new.state <> 'retired' or new.price_cents <> old.price_cents or new.currency <> old.currency)) then
    raise exception 'forbidden';
  end if;
  return new;
end $$;

create trigger market_variant_prices_guard_trg
  before update on public.market_variant_prices
  for each row execute function public.market_variant_prices_guard();

create function public.market_payment_methods_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.enabled and not exists (
    select 1
      from public.markets m, public.payment_method_catalog c
     where m.id = new.market_id
       and c.code = new.method
       and c.active
       and (c.allowed_countries is null or m.country_code = any (c.allowed_countries))
       and (c.allowed_currencies is null or m.currency = any (c.allowed_currencies))
  ) then
    raise exception 'payment_method_not_allowed';
  end if;
  return new;
end $$;

create trigger market_payment_methods_guard_trg
  before insert or update on public.market_payment_methods
  for each row execute function public.market_payment_methods_guard();


create table public.payment_method_fee_log (
  id                    bigint generated always as identity primary key,
  method                text not null references public.payment_method_catalog (code) on delete restrict,
  old_fee_bps           int,
  old_fee_fixed_cents   int,
  old_fee_currency      char(3),
  new_fee_bps           int,
  new_fee_fixed_cents   int,
  new_fee_currency      char(3),
  affected_active_prices int not null default 0,
  actor_id              uuid,
  created_at            timestamptz not null default now()
);
create index payment_method_fee_log_method_idx on public.payment_method_fee_log (method, id desc);

create trigger payment_method_fee_log_immutable_trg
  before update or delete on public.payment_method_fee_log
  for each row execute function public.market_block_change();

create trigger payment_method_fee_log_no_truncate_trg
  before truncate on public.payment_method_fee_log
  for each statement execute function public.market_block_change();

create function public.market_fee_cents(p_total bigint, p_fee_bps int, p_fee_fixed int) returns bigint
language sql immutable as $$
  select (p_total * p_fee_bps + 5000) / 10000 + p_fee_fixed
$$;

create function public.market_margin_required_cents(p_price bigint, p_kind text, p_value int) returns bigint
language plpgsql immutable as $$
begin
  if p_kind = 'percent_bps' then
    return (p_price * p_value + 9999) / 10000;
  elsif p_kind = 'absolute_cents' then
    return p_value::bigint;
  end if;
  raise exception 'setting_invalid';
end $$;

create function public.market_price_meets(
  p_price bigint, p_shipping_charged bigint, p_cost bigint, p_kind text, p_value int,
  p_fee_bps int, p_fee_fixed int
) returns boolean
language sql immutable as $$
  select p_price - p_cost - public.market_fee_cents(p_price + p_shipping_charged, p_fee_bps, p_fee_fixed)
         >= public.market_margin_required_cents(p_price, p_kind, p_value)
$$;

create function public.market_variant_has_active_price(p_variant uuid, p_country text default null)
returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select true
      from public.market_variant_prices p
      join public.markets m on m.id = p.market_id
     where p.variant_id = p_variant and p.state = 'active'
       and (p_country is null or m.country_code = p_country)
     limit 1
  ), false)
$$;

create function public.market_unit_economics_calc(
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

  if v_status is null and (m.min_margin_kind is null or m.min_margin_value is null) then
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
    v_pct := case when m.min_margin_kind = 'percent_bps' then m.min_margin_value else 0 end;
    v_abs := case when m.min_margin_kind = 'absolute_cents' then m.min_margin_value else 0 end;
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
             v_try, v_charged, v_cost, m.min_margin_kind, m.min_margin_value, meth.fee_bps, meth.fee_fixed_cents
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
    v_req := public.market_margin_required_cents(v_price, m.min_margin_kind, m.min_margin_value);
    v_margin := v_price - v_cost - v_fee;
    if exists (
      select 1
        from public.market_payment_methods mp
        join public.payment_method_catalog c on c.code = mp.method
       where mp.market_id = m.id and mp.enabled and c.active
         and (c.allowed_countries is null or m.country_code = any (c.allowed_countries))
         and (c.allowed_currencies is null or m.currency = any (c.allowed_currencies))
         and not public.market_price_meets(
               v_price, v_charged, v_cost, m.min_margin_kind, m.min_margin_value, c.fee_bps, c.fee_fixed_cents)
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

create function public.market_unit_economics(
  p_variant uuid, p_market uuid, p_price_cents int default null, p_strict boolean default false
) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not (public.has_action('markets.view') and public.has_action('costs.view')) then
    raise exception 'forbidden';
  end if;
  return public.market_unit_economics_calc(p_variant, p_market, p_price_cents, coalesce(p_strict, false));
end $$;

create function public.market_economics_raise(p_eco jsonb) returns void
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
  elsif v_status = 'impossible' then
    raise exception 'margin_impossible';
  elsif v_status = 'below_minimum' then
    raise exception 'margin_below_minimum'
      using detail = format('shortfall_cents=%s min_price_cents=%s currency=%s',
                            p_eco->>'shortfall_cents', p_eco->>'min_price_cents', p_eco->>'currency');
  end if;
  raise exception 'setting_invalid';
end $$;

create function public.market_price_ready(p_variant uuid, p_market uuid, p_production boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  m public.markets;
  l public.pod_variant_links;
  pv public.pod_providers;
begin
  select * into m from public.markets where id = p_market;
  perform 1 from public.product_variants where id = p_variant and supply = 'external' for share;
  if not found then
    raise exception 'variant_not_external';
  end if;
  select * into l from public.pod_variant_links where variant_id = p_variant and status <> 'retired' for share;
  if not found then
    raise exception 'pod_link_not_found';
  end if;
  if l.status <> 'verified' then
    raise exception 'pod_link_not_verified';
  end if;
  perform 1 from public.pod_variant_destinations
   where link_id = l.id and country_code = m.country_code and status = 'verified' for share;
  if not found then
    raise exception 'pod_destination_not_verified';
  end if;
  if p_production then
    select * into pv from public.pod_providers where code = l.provider for share;
    if not found or not pv.active or pv.environment <> 'production' then
      raise exception 'pod_provider_not_production';
    end if;
  end if;
end $$;

create function public.market_active_prices_gate(p_market uuid, p_open boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  m public.markets;
  pr public.market_variant_prices;
begin
  select * into m from public.markets where id = p_market;
  for pr in
    select * from public.market_variant_prices where market_id = p_market and state = 'active' for share
  loop
    if pr.currency <> m.currency then
      raise exception 'price_currency_mismatch';
    end if;
    if p_open then
      perform public.market_price_ready(pr.variant_id, p_market, true);
    end if;
    perform public.market_economics_raise(
      public.market_unit_economics_calc(pr.variant_id, p_market, pr.price_cents, p_open));
  end loop;
end $$;

create function public.market_price_set(p_market uuid, p_variant uuid, p_price_cents int, p_version int)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  m public.markets;
  d public.market_variant_prices;
  v_previous int;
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

  select * into d from public.market_variant_prices
   where market_id = p_market and variant_id = p_variant and state = 'draft' for update;

  begin
    if not found then
      if p_version is not null then
        raise exception 'version_conflict';
      end if;
      insert into public.market_variant_prices
        (market_id, variant_id, currency, price_cents, created_by, updated_by)
      values (p_market, p_variant, m.currency, p_price_cents, auth.uid(), auth.uid())
      returning * into d;
    else
      if p_version is null or d.version <> p_version then
        raise exception 'version_conflict';
      end if;
      v_previous := d.price_cents;
      update public.market_variant_prices
         set price_cents = p_price_cents,
             currency = m.currency,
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

create function public.market_price_activate(p_price uuid, p_version int) returns jsonb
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
  if p.currency <> m.currency then
    raise exception 'price_currency_mismatch';
  end if;
  if not exists (select 1 from public.currencies where code = m.currency and active) then
    raise exception 'setting_invalid';
  end if;
  if (select count(*) from public.currencies where active) > 1
     and not coalesce((select multi_currency_ready from public.market_settings), false) then
    raise exception 'multi_currency_not_ready';
  end if;

  select * into old_active from public.market_variant_prices
   where market_id = p.market_id and variant_id = p.variant_id and state = 'active' for update;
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

  eco := public.market_unit_economics_calc(p.variant_id, p.market_id, p.price_cents, true);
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

create function public.market_price_retire(p_price uuid, p_version int) returns void
language plpgsql security definer set search_path = public as $$
declare
  p public.market_variant_prices;
begin
  if not (public.has_action('markets.configure') and public.has_action('prices.update')) then
    raise exception 'forbidden';
  end if;
  select * into p from public.market_variant_prices where id = p_price;
  if not found then
    raise exception 'price_not_found';
  end if;
  perform 1 from public.markets where id = p.market_id for share;
  select * into p from public.market_variant_prices where id = p_price for update;
  if p_version is null or p.version <> p_version then
    raise exception 'version_conflict';
  end if;
  if p.state = 'retired' then
    raise exception 'setting_invalid';
  end if;
  begin
    update public.market_variant_prices
       set state = 'retired', retired_at = now(), retired_by = auth.uid(),
           version = version + 1, updated_at = now(), updated_by = auth.uid()
     where id = p.id;
    insert into public.market_variant_price_log
      (price_id, market_id, variant_id, currency, event, price_cents, previous_price_cents, actor_id)
    values (p.id, p.market_id, p.variant_id, p.currency, 'retire', p.price_cents, null, auth.uid());
  exception
    when check_violation or not_null_violation then
      raise exception 'setting_invalid';
  end;
end $$;

create function public.market_shipping_rate_set(
  p_market uuid, p_zone text, p_method text, p_mode text, p_amount_cents int, p_active boolean, p_version int
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  m public.markets;
  r public.market_shipping_rates;
  v_zone text := lower(btrim(coalesce(p_zone, '')));
  v_method text := lower(btrim(coalesce(p_method, '')));
  v_active boolean := coalesce(p_active, false);
begin
  if not public.has_action('markets.configure') then
    raise exception 'forbidden';
  end if;
  if p_mode is null or p_mode not in ('quoted', 'fixed')
     or (p_mode = 'fixed') <> (p_amount_cents is not null)
     or (v_active and p_mode <> 'fixed') then
    raise exception 'setting_invalid';
  end if;
  select * into m from public.markets where id = p_market for update;
  if not found then
    raise exception 'market_not_found';
  end if;
  if v_active and m.shipping_mode is distinct from 'flat_zone' then
    raise exception 'setting_invalid';
  end if;

  select * into r from public.market_shipping_rates
   where market_id = p_market and zone = v_zone and method = v_method for update;

  begin
    if not found then
      if p_version is not null then
        raise exception 'version_conflict';
      end if;
      insert into public.market_shipping_rates
        (market_id, zone, method, mode, amount_cents, currency, active, created_by, updated_by)
      values (p_market, v_zone, v_method, p_mode, p_amount_cents, m.currency, v_active, auth.uid(), auth.uid())
      returning * into r;
    else
      if p_version is null or r.version <> p_version then
        raise exception 'version_conflict';
      end if;
      if r.active and v_active and m.state in ('pilot', 'open')
         and (r.mode <> p_mode or r.amount_cents is distinct from p_amount_cents) then
        raise exception 'market_transition_invalid';
      end if;
      update public.market_shipping_rates
         set mode = p_mode, amount_cents = p_amount_cents, currency = m.currency, active = v_active,
             version = version + 1, updated_at = now(), updated_by = auth.uid()
       where id = r.id
       returning * into r;
    end if;
  exception
    when unique_violation then
      raise exception 'version_conflict';
    when check_violation or not_null_violation or foreign_key_violation
      or invalid_text_representation or numeric_value_out_of_range or invalid_parameter_value
      or datatype_mismatch or string_data_right_truncation then
      raise exception 'setting_invalid';
  end;

  if m.state in ('pilot', 'open') then
    perform public.market_active_prices_gate(m.id, false);
  end if;

  return r.id;
end $$;

create function public.market_payment_method_set(
  p_market uuid, p_method text, p_enabled boolean, p_position int, p_version int
) returns void
language plpgsql security definer set search_path = public as $$
declare
  m public.markets;
  r public.market_payment_methods;
  v_enabled boolean := coalesce(p_enabled, false);
  v_position int := coalesce(p_position, 0);
begin
  if not public.has_action('markets.configure') then
    raise exception 'forbidden';
  end if;
  select * into m from public.markets where id = p_market for update;
  if not found then
    raise exception 'market_not_found';
  end if;
  perform 1 from public.payment_method_catalog where code = p_method;
  if not found then
    raise exception 'payment_method_not_found';
  end if;

  select * into r from public.market_payment_methods where market_id = p_market and method = p_method for update;

  begin
    if not found then
      if p_version is not null then
        raise exception 'version_conflict';
      end if;
      if v_enabled and m.state in ('pilot', 'open') then
        raise exception 'market_transition_invalid';
      end if;
      insert into public.market_payment_methods (market_id, method, enabled, position, created_by, updated_by)
      values (p_market, p_method, v_enabled, v_position, auth.uid(), auth.uid());
    else
      if p_version is null or r.version <> p_version then
        raise exception 'version_conflict';
      end if;
      if v_enabled and not r.enabled and m.state in ('pilot', 'open') then
        raise exception 'market_transition_invalid';
      end if;
      if r.enabled and not v_enabled and m.state in ('pilot', 'open')
         and exists (select 1 from public.market_variant_prices
                      where market_id = p_market and state = 'active')
         and not exists (
           select 1 from public.market_payment_methods mp
             join public.payment_method_catalog c on c.code = mp.method and c.active
            where mp.market_id = p_market and mp.enabled and mp.method <> p_method) then
        raise exception 'market_transition_invalid';
      end if;
      update public.market_payment_methods
         set enabled = v_enabled, position = v_position,
             version = version + 1, updated_at = now(), updated_by = auth.uid()
       where market_id = p_market and method = p_method;
    end if;
  exception
    when unique_violation then
      raise exception 'version_conflict';
    when check_violation or not_null_violation or foreign_key_violation
      or invalid_text_representation or numeric_value_out_of_range or invalid_parameter_value
      or datatype_mismatch or string_data_right_truncation then
      raise exception 'setting_invalid';
  end;

  if m.state in ('pilot', 'open') then
    perform public.market_active_prices_gate(m.id, false);
  end if;
end $$;

create function public.payment_method_fee_set(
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
    select p.variant_id, p.market_id, p.price_cents
      from public.market_variant_prices p
      join public.markets mk on mk.id = p.market_id and mk.state in ('pilot', 'open')
      join public.market_payment_methods mp
        on mp.market_id = p.market_id and mp.method = p_code and mp.enabled
     where p.state = 'active'
  loop
    if public.market_unit_economics_calc(pr.variant_id, pr.market_id, pr.price_cents, true)->>'status' <> 'ok' then
      v_affected := v_affected + 1;
    end if;
  end loop;

  insert into public.payment_method_fee_log
    (method, old_fee_bps, old_fee_fixed_cents, old_fee_currency, new_fee_bps, new_fee_fixed_cents,
     new_fee_currency, affected_active_prices, actor_id)
  values (c.code, c.fee_bps, c.fee_fixed_cents, c.fee_currency, p_fee_bps, p_fee_fixed_cents,
          v_currency, v_affected, auth.uid());
end $$;

create function public.market_tax_rule_set(
  p_market uuid, p_code text, p_kind text, p_rate_bps int, p_tax_mode text, p_duty_mode text,
  p_notes text, p_version int
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  m public.markets;
  r public.market_tax_rules;
  v_code text := lower(btrim(coalesce(p_code, '')));
  v_notes text := btrim(coalesce(p_notes, ''));
  v_duty text := coalesce(p_duty_mode, 'dap');
begin
  if not public.has_action('markets.configure') then
    raise exception 'forbidden';
  end if;
  select * into m from public.markets where id = p_market for share;
  if not found then
    raise exception 'market_not_found';
  end if;

  select * into r from public.market_tax_rules where market_id = p_market and code = v_code for update;

  begin
    if not found then
      if p_version is not null then
        raise exception 'version_conflict';
      end if;
      insert into public.market_tax_rules
        (market_id, code, kind, rate_bps, tax_mode, duty_mode, notes, created_by, updated_by)
      values (p_market, v_code, p_kind, p_rate_bps, p_tax_mode, v_duty, v_notes, auth.uid(), auth.uid())
      returning * into r;
    else
      if p_version is null or r.version <> p_version then
        raise exception 'version_conflict';
      end if;
      update public.market_tax_rules
         set kind = p_kind, rate_bps = p_rate_bps, tax_mode = p_tax_mode, duty_mode = v_duty, notes = v_notes,
             version = version + 1, updated_at = now(), updated_by = auth.uid()
       where id = r.id
       returning * into r;
    end if;
  exception
    when unique_violation then
      raise exception 'version_conflict';
    when check_violation or not_null_violation or foreign_key_violation
      or invalid_text_representation or numeric_value_out_of_range or invalid_parameter_value
      or datatype_mismatch or string_data_right_truncation then
      raise exception 'setting_invalid';
  end;

  if m.state in ('pilot', 'open') then
    perform public.market_active_prices_gate(m.id, false);
  end if;

  return r.id;
end $$;

alter table public.payment_method_catalog enable row level security;
alter table public.market_payment_methods enable row level security;
alter table public.market_variant_prices enable row level security;
alter table public.market_variant_price_log enable row level security;
alter table public.market_shipping_rates enable row level security;
alter table public.market_tax_rules enable row level security;
alter table public.payment_method_fee_log enable row level security;

create policy "read payment method catalog" on public.payment_method_catalog
  for select using (public.has_action('markets.view') and public.has_action('costs.view'));
create policy "read market payment methods" on public.market_payment_methods
  for select using (public.has_action('markets.view'));
create policy "read market variant prices" on public.market_variant_prices
  for select using (public.has_action('markets.view'));
create policy "read market variant price log" on public.market_variant_price_log
  for select using (public.has_action('markets.view') and public.has_action('costs.view'));
create policy "read market shipping rates" on public.market_shipping_rates
  for select using (public.has_action('markets.view'));
create policy "read market tax rules" on public.market_tax_rules
  for select using (public.has_action('markets.view'));
create policy "read payment method fee log" on public.payment_method_fee_log
  for select using (public.has_action('markets.view') and public.has_action('costs.view'));

revoke all on function public.market_block_change() from public, anon, authenticated;
revoke all on function public.market_variant_prices_guard() from public, anon, authenticated;
revoke all on function public.market_payment_methods_guard() from public, anon, authenticated;
revoke all on function public.market_fee_cents(bigint, int, int) from public, anon, authenticated;
revoke all on function public.market_margin_required_cents(bigint, text, int) from public, anon, authenticated;
revoke all on function public.market_price_meets(bigint, bigint, bigint, text, int, int, int)
  from public, anon, authenticated;
revoke all on function public.market_variant_has_active_price(uuid, text) from public, anon, authenticated;
revoke all on function public.market_unit_economics_calc(uuid, uuid, int, boolean) from public, anon, authenticated;
revoke all on function public.market_economics_raise(jsonb) from public, anon, authenticated;
revoke all on function public.market_price_ready(uuid, uuid, boolean) from public, anon, authenticated;
revoke all on function public.market_active_prices_gate(uuid, boolean) from public, anon, authenticated;
revoke all on function public.market_unit_economics(uuid, uuid, int, boolean) from public, anon;
revoke all on function public.market_price_set(uuid, uuid, int, int) from public, anon;
revoke all on function public.market_price_activate(uuid, int) from public, anon;
revoke all on function public.market_price_retire(uuid, int) from public, anon;
revoke all on function public.market_shipping_rate_set(uuid, text, text, text, int, boolean, int) from public, anon;
revoke all on function public.market_payment_method_set(uuid, text, boolean, int, int) from public, anon;
revoke all on function public.payment_method_fee_set(text, int, int, text, int) from public, anon;
revoke all on function public.market_tax_rule_set(uuid, text, text, int, text, text, text, int) from public, anon;
grant execute on function public.market_unit_economics(uuid, uuid, int, boolean) to authenticated;
grant execute on function public.market_price_set(uuid, uuid, int, int) to authenticated;
grant execute on function public.market_price_activate(uuid, int) to authenticated;
grant execute on function public.market_price_retire(uuid, int) to authenticated;
grant execute on function public.market_shipping_rate_set(uuid, text, text, text, int, boolean, int) to authenticated;
grant execute on function public.market_payment_method_set(uuid, text, boolean, int, int) to authenticated;
grant execute on function public.payment_method_fee_set(text, int, int, text, int) to authenticated;
grant execute on function public.market_tax_rule_set(uuid, text, text, int, text, text, text, int) to authenticated;

revoke all on public.payment_method_catalog, public.market_payment_methods, public.market_variant_prices,
  public.market_variant_price_log, public.market_shipping_rates, public.market_tax_rules,
  public.payment_method_fee_log from public, anon;
revoke insert, update, delete, truncate on public.payment_method_catalog, public.market_payment_methods,
  public.market_variant_prices, public.market_variant_price_log, public.market_shipping_rates,
  public.market_tax_rules, public.payment_method_fee_log from authenticated;
grant select on public.payment_method_catalog, public.market_payment_methods, public.market_variant_prices,
  public.market_variant_price_log, public.market_shipping_rates, public.market_tax_rules,
  public.payment_method_fee_log to authenticated;

insert into public.payment_method_catalog
  (code, name, kind, allowed_countries, allowed_currencies, notes) values
  ('card', 'Cartão de crédito ou débito', 'card', null, null,
   'Taxa do gateway não definida [confirmar] com o dono e o financeiro.'),
  ('apple_pay', 'Apple Pay', 'wallet', null, null,
   'Taxa do gateway não definida [confirmar]. Disponibilidade por país não verificada [confirmar].'),
  ('google_pay', 'Google Pay', 'wallet', null, null,
   'Taxa do gateway não definida [confirmar]. Disponibilidade por país não verificada [confirmar].'),
  ('mb_way', 'MB WAY', 'local', array['PT'], array['EUR'],
   'Somente Portugal e euro. Taxa do gateway não definida [confirmar].'),
  ('multibanco', 'Multibanco', 'local', array['PT'], null,
   'Somente Portugal. Taxa do gateway e moeda aceita não definidas [confirmar].');
