alter table public.shop_settings add column previous_price_display boolean not null default false;

create or replace function public.shop_settings_set(p_patch jsonb, p_version int) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  s public.shop_settings;
  allowed text[] := array[
    'max_quantity_per_item', 'max_cart_lines', 'cart_ttl_days', 'checkout_ttl_minutes',
    'weekly_order_cap_default', 'weekly_order_cap_active', 'checkout_retention_days', 'checkout_retention_active',
    'pii_retention_days', 'pod_auto_send',
    'tracking_code_ttl_minutes', 'tracking_max_attempts', 'tracking_max_failures_per_day',
    'previous_price_display'
  ];
begin
  if not public.has_action('shop.manage') then
    raise exception 'forbidden';
  end if;
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' or p_patch = '{}'::jsonb then
    raise exception 'setting_invalid';
  end if;
  if exists (select 1 from jsonb_object_keys(p_patch) k where k <> all (allowed)) then
    raise exception 'setting_invalid';
  end if;

  select * into s from public.shop_settings for update;
  if p_version is not null and s.version <> p_version then
    raise exception 'version_conflict';
  end if;

  begin
    update public.shop_settings set
      max_quantity_per_item = case when p_patch ? 'max_quantity_per_item'
                                   then (p_patch->>'max_quantity_per_item')::int else max_quantity_per_item end,
      max_cart_lines = case when p_patch ? 'max_cart_lines' then (p_patch->>'max_cart_lines')::int else max_cart_lines end,
      cart_ttl_days = case when p_patch ? 'cart_ttl_days' then (p_patch->>'cart_ttl_days')::int else cart_ttl_days end,
      checkout_ttl_minutes = case when p_patch ? 'checkout_ttl_minutes'
                                  then (p_patch->>'checkout_ttl_minutes')::int else checkout_ttl_minutes end,
      weekly_order_cap_default = case when p_patch ? 'weekly_order_cap_default'
                                      then (p_patch->>'weekly_order_cap_default')::int else weekly_order_cap_default end,
      weekly_order_cap_active = case when p_patch ? 'weekly_order_cap_active'
                                     then (p_patch->>'weekly_order_cap_active')::boolean else weekly_order_cap_active end,
      checkout_retention_days = case when p_patch ? 'checkout_retention_days'
                                     then (p_patch->>'checkout_retention_days')::int else checkout_retention_days end,
      checkout_retention_active = case when p_patch ? 'checkout_retention_active'
                                       then (p_patch->>'checkout_retention_active')::boolean else checkout_retention_active end,
      pii_retention_days = case when p_patch ? 'pii_retention_days'
                                then (p_patch->>'pii_retention_days')::int else pii_retention_days end,
      pod_auto_send = case when p_patch ? 'pod_auto_send' then (p_patch->>'pod_auto_send')::boolean else pod_auto_send end,
      tracking_code_ttl_minutes = case when p_patch ? 'tracking_code_ttl_minutes'
                                       then (p_patch->>'tracking_code_ttl_minutes')::int else tracking_code_ttl_minutes end,
      tracking_max_attempts = case when p_patch ? 'tracking_max_attempts'
                                       then (p_patch->>'tracking_max_attempts')::int else tracking_max_attempts end,
      tracking_max_failures_per_day = case when p_patch ? 'tracking_max_failures_per_day'
                                       then (p_patch->>'tracking_max_failures_per_day')::int else tracking_max_failures_per_day end,
      previous_price_display = case when p_patch ? 'previous_price_display'
                                    then (p_patch->>'previous_price_display')::boolean else previous_price_display end,
      version = version + 1,
      updated_at = now(),
      updated_by = auth.uid();
  exception
    when check_violation or not_null_violation or invalid_text_representation or numeric_value_out_of_range
      or invalid_parameter_value or datatype_mismatch then
      raise exception 'setting_invalid';
  end;
end $$;

create or replace function public.market_variant_prices_guard() returns trigger
language plpgsql as $$
begin
  if old.state = 'retired'
     or new.market_id <> old.market_id
     or new.variant_id <> old.variant_id
     or new.created_at <> old.created_at
     or (old.activated_at is not null and new.activated_at is distinct from old.activated_at)
     or (old.state = 'active'
         and (new.state <> 'retired' or new.price_cents <> old.price_cents or new.currency <> old.currency))
     or (old.activated_at is null and new.activated_at is not null
         and (old.state <> 'draft' or new.state <> 'active' or new.activated_at <> now()))
     or (new.state = 'retired'
         and (new.retired_at is distinct from now()
              or (new.activated_at is not null and new.retired_at < new.activated_at)
              or (old.state = 'draft' and new.activated_at is not null)))
     or (new.state <> 'retired' and new.retired_at is not null)
     or (new.state = 'draft' and new.activated_at is not null) then
    raise exception 'forbidden';
  end if;
  return new;
end $$;

create function public.market_variant_prices_insert_guard() returns trigger
language plpgsql as $$
begin
  if new.created_at <> now()
     or (new.activated_at is not null and (new.state = 'draft' or new.activated_at <> now()))
     or (new.retired_at is not null and (new.state <> 'retired' or new.retired_at <> now())) then
    raise exception 'forbidden';
  end if;
  return new;
end $$;

create trigger market_variant_prices_insert_guard_trg
  before insert on public.market_variant_prices
  for each row execute function public.market_variant_prices_insert_guard();

create function public.market_state_log_insert_guard() returns trigger
language plpgsql as $$
begin
  if new.created_at <> now() then
    raise exception 'forbidden';
  end if;
  return new;
end $$;

create trigger market_state_log_insert_guard_trg
  before insert on public.market_state_log
  for each row execute function public.market_state_log_insert_guard();

revoke all on function public.market_variant_prices_insert_guard() from public, anon, authenticated;
revoke all on function public.market_state_log_insert_guard() from public, anon, authenticated;
revoke insert, update, delete on table public.market_state_log from anon, authenticated;

create or replace function public.shop_variant_previous_price(p_variant uuid, p_market uuid, p_currency text, p_at timestamptz)
returns int
language plpgsql stable security definer set search_path = public as $$
declare
  c_window constant interval := interval '720 hours';
  c_display constant interval := interval '720 hours';
  v_cur text;
  v_price int;
  v_run_start timestamptz;
  v_start timestamptz;
  v_window_public boolean;
  v_covered boolean;
  v_ref int;
begin
  if p_variant is null or p_market is null or p_at is null then
    return null;
  end if;
  if not coalesce((select s.previous_price_display from public.shop_settings s), false) then
    return null;
  end if;
  v_cur := coalesce(nullif(upper(btrim(coalesce(p_currency, ''))), ''),
                    (select m.currency::text from public.markets m where m.id = p_market));
  if v_cur is null or public.shop_variant_public_price(p_variant, p_market, v_cur) is null then
    return null;
  end if;

  with points as (
    select l.created_at as t from public.market_state_log l where l.market_id = p_market
    union
    select pl.created_at from public.shop_pause_log pl
  ), segs as (
    select t as ps, coalesce(lead(t) over (order by t), 'infinity'::timestamptz) as pe from points
  ), flagged as (
    select g.ps, g.pe,
           coalesce((select l.to_state in ('pilot', 'open') from public.market_state_log l
                      where l.market_id = p_market and l.created_at <= g.ps
                      order by l.created_at desc, l.id desc limit 1), false)
           and not coalesce((select pl.paused from public.shop_pause_log pl
                              where pl.created_at <= g.ps
                              order by pl.created_at desc, pl.id desc limit 1), false) as pub
      from segs g
  ), numbered as (
    select f.ps, f.pe, f.pub,
           row_number() over (order by f.ps) - row_number() over (partition by f.pub order by f.ps) as grp
      from flagged f
  ), periods as (
    select min(g.ps) as ps, max(g.pe) as pe from numbered g where g.pub group by g.grp
  ), ordered as (
    select p.price_cents, p.activated_at, coalesce(p.retired_at, 'infinity'::timestamptz) as ret, p.state,
           row_number() over (order by p.activated_at, p.retired_at nulls last, p.created_at, p.id) as rn
      from public.market_variant_prices p
     where p.market_id = p_market and p.variant_id = p_variant and p.currency = v_cur
       and p.activated_at is not null and p.state in ('active', 'retired')
       and not (p.state = 'retired' and p.retired_at <= p.activated_at)
  ), lagged as (
    select o.*, lag(o.price_cents) over (order by o.rn) as prev_price from ordered o
  ), runs as (
    select l.*, sum(case when l.prev_price is distinct from l.price_cents then 1 else 0 end)
                  over (order by l.rn) as run_no
      from lagged l
  ), last_run as (
    select r.run_no, r.price_cents from runs r
     where r.rn = (select max(x.rn) from runs x) and r.state = 'active'
  ), cur as (
    select lr.price_cents, min(r.activated_at) as run_start
      from runs r join last_run lr on lr.run_no = r.run_no
     group by lr.price_cents
  ), first_public as (
    select cur.price_cents, cur.run_start,
           (select min(greatest(cur.run_start, pp.ps)) from periods pp where pp.pe > cur.run_start) as eff_start
      from cur
  ), earlier as (
    select r.price_cents, greatest(r.activated_at, pp.ps) as s, least(r.ret, pp.pe) as e
      from runs r
      cross join periods pp
     where r.run_no < (select run_no from last_run)
       and greatest(r.activated_at, pp.ps) < least(r.ret, pp.pe)
  )
  select fp.price_cents, fp.run_start, fp.eff_start,
         exists (select 1 from periods pp where pp.ps <= fp.eff_start - c_window and pp.pe >= fp.eff_start),
         (select min(e.s) from earlier e) <= fp.eff_start - c_window,
         (select min(e.price_cents) from earlier e
           where e.s < fp.eff_start and e.e > fp.eff_start - c_window)
    into v_price, v_run_start, v_start, v_window_public, v_covered, v_ref
    from first_public fp;

  if v_price is null or v_start is null or v_ref is null
     or v_window_public is not true or v_covered is not true then
    return null;
  end if;
  if p_at < v_start or p_at >= v_start + c_display or v_price >= v_ref then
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
                              and public.shop_variant_public_price(pv.id, m.id, v_cur) is not null
                         ) x),
                     'variantCount', g.variants
                   ) order by g.name, g.id) from page g), '[]'::jsonb)
    into v_total, v_items;

  return jsonb_build_object('status', 'ok', 'currency', v_cur, 'total', v_total, 'items', v_items);
end $$;
