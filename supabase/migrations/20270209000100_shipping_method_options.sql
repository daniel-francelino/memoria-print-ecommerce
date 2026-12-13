-- Shipping method choice (docs/espacos/shop-shipping-methods.md), rollout step 1: columns, flag, option selection. No behavior change while markets.shipping_method_choice is false.
--   * markets.shipping_method_choice (default false) enables the choice for quoted-shipping markets; only market_shipping_choice_set (markets.configure, version, reason,
--     market not in pilot/open, audited in market_state_log) writes it.
--   * shop_checkouts and orders get the shipping snapshot columns. The shop_checkouts guard already freezes every column outside its small mutable list;
--     the order snapshot is frozen by orders_shipping_guard (migration 20270209000400).
--   * shop_shipping_select is the ONLY place that decides which methods are offered (today: the two cheapest by price). Change the rule here only.
--   * pod_priced_quotes is the ONE source of the priced quote row per (variant, method): verified link, active provider, null region preferred, then highest
--     shipping. The offered options, the economics charge and the send check all read it, so shipping_quote_ids trace the rows that were charged.
--   * shop_shipping_candidates is internal (no grants): the intersection of methods valid for every variant of the cart, priced as the sum of per-line
--     shipping x quantity, in the quote currency. It is a ranking helper only; the price charged comes from the economics per option (shop_quote_calc).
create function public.shop_shipping_option_has(p_options jsonb, p_method text, p_cents bigint) returns boolean
language sql immutable set search_path = public, pg_temp as $$
  select p_method is null
         or (jsonb_typeof(p_options) = 'array'
             and exists (select 1 from jsonb_array_elements(p_options) o
                          where o->>'method' = p_method and (o->>'shippingCents')::bigint = p_cents))
$$;

alter table public.markets
  add column shipping_method_choice boolean not null default false;

alter table public.shop_checkouts
  add column shipment_method text
    constraint shop_checkouts_shipment_method_check check (shipment_method is null or char_length(shipment_method) between 1 and 200),
  add column shipping_eta_min int
    constraint shop_checkouts_shipping_eta_min_check check (shipping_eta_min is null or shipping_eta_min between 0 and 365),
  add column shipping_eta_max int
    constraint shop_checkouts_shipping_eta_max_check check (shipping_eta_max is null or shipping_eta_max between 0 and 365),
  add column shipping_options jsonb
    constraint shop_checkouts_shipping_options_check
      check (shipping_options is null or (jsonb_typeof(shipping_options) = 'array' and jsonb_array_length(shipping_options) between 1 and 2)),
  add column shipping_quote_ids bigint[],
  add column shipping_quotes_valid_until timestamptz,
  add constraint shop_checkouts_shipment_pair_check check ((shipment_method is null) = (shipping_options is null)),
  add constraint shop_checkouts_shipment_option_check check (public.shop_shipping_option_has(shipping_options, shipment_method, shipping_cents)),
  add constraint shop_checkouts_shipping_eta_order_check check (shipping_eta_min is null or shipping_eta_max is null or shipping_eta_min <= shipping_eta_max);

alter table public.orders
  add column shipment_method text
    constraint orders_shipment_method_check check (shipment_method is null or char_length(shipment_method) between 1 and 200),
  add column shipment_price_cents bigint
    constraint orders_shipment_price_check check (shipment_price_cents is null or shipment_price_cents between 0 and 2147483647),
  add column shipment_eta_min_days int
    constraint orders_shipment_eta_min_check check (shipment_eta_min_days is null or shipment_eta_min_days between 0 and 365),
  add column shipment_eta_max_days int
    constraint orders_shipment_eta_max_check check (shipment_eta_max_days is null or shipment_eta_max_days between 0 and 365),
  add column shipment_options jsonb
    constraint orders_shipment_options_check
      check (shipment_options is null or (jsonb_typeof(shipment_options) = 'array' and jsonb_array_length(shipment_options) between 1 and 2)),
  add column shipment_quotes_valid_until timestamptz,
  add column shipment_blocked_reason text
    constraint orders_shipment_blocked_reason_check check (shipment_blocked_reason is null or char_length(shipment_blocked_reason) between 1 and 100),
  add column shipment_blocked_at timestamptz,
  add column shipment_override_method text
    constraint orders_shipment_override_method_check
      check (shipment_override_method is null or char_length(shipment_override_method) between 1 and 200),
  add column shipment_override_reason text
    constraint orders_shipment_override_reason_check
      check (shipment_override_reason is null or char_length(shipment_override_reason) between 3 and 300),
  add column shipment_override_by uuid references public.profiles (id) on delete restrict,
  add column shipment_override_at timestamptz,
  add constraint orders_shipment_pair_check
    check ((shipment_method is null) = (shipment_price_cents is null) and (shipment_method is null) = (shipment_options is null)),
  add constraint orders_shipment_option_check check (public.shop_shipping_option_has(shipment_options, shipment_method, shipment_price_cents)),
  add constraint orders_shipment_eta_order_check
    check (shipment_eta_min_days is null or shipment_eta_max_days is null or shipment_eta_min_days <= shipment_eta_max_days),
  add constraint orders_shipment_override_pair_check
    check ((shipment_override_method is null) = (shipment_override_reason is null)
           and (shipment_override_method is null) = (shipment_override_by is null)
           and (shipment_override_method is null) = (shipment_override_at is null));

create function public.shop_shipping_select(p_candidates jsonb) returns jsonb
language sql immutable set search_path = public as $$
  select coalesce(jsonb_agg(t.e order by t.ord), '[]'::jsonb)
    from (
      select c.e,
             row_number() over (
               order by (c.e->>'shippingCents')::bigint,
                        coalesce((c.e->>'etaMax')::int, 2147483647),
                        (c.e->>'method') collate "C"
             ) as ord
        from jsonb_array_elements(coalesce(p_candidates, '[]'::jsonb)) c(e)
       order by 2
       limit 2
    ) t
$$;

create function public.shop_shipping_methods_of(p_options jsonb) returns text[]
language sql immutable set search_path = public as $$
  select coalesce(array_agg(t.e->>'method' order by t.ord), '{}'::text[])
    from jsonb_array_elements(coalesce(p_options, '[]'::jsonb)) with ordinality as t(e, ord)
$$;

create function public.pod_priced_quotes(
  p_variant uuid, p_country text, p_env text, p_provider text, p_current boolean
) returns table (
  id bigint, provider text, shipment_method text, currency text, product_cents int, shipping_cents int,
  eta_min_days int, eta_max_days int, valid_until timestamptz, quoted_at timestamptz, environment text, source text, region text
)
language sql stable security definer set search_path = public, pg_temp as $$
  select z.id, z.provider::text, z.shipment_method::text, z.currency::text, z.product_cents::int, z.shipping_cents::int,
         z.eta_min_days::int, z.eta_max_days::int, z.valid_until, z.quoted_at, z.environment::text, z.source::text, z.region::text
    from (
      select distinct on (w.shipment_method) w.*
        from (
          select distinct on (q.provider, coalesce(q.region, ''), q.shipment_method) q.*
            from public.pod_cost_quotes q
            join public.pod_variant_links l on l.id = q.link_id and l.status = 'verified' and l.product_uid = q.product_uid
            join public.pod_providers pr on pr.code = q.provider and pr.active
           where q.variant_id = p_variant and q.country_code = p_country and q.shipment_method is not null
             and (p_env is null or q.environment = p_env) and (p_provider is null or q.provider = p_provider)
           order by q.provider, coalesce(q.region, ''), q.shipment_method, q.quoted_at desc, q.id desc
        ) w
       where not p_current or w.valid_until is null or w.valid_until > now()
       order by w.shipment_method, (w.region is null) desc, w.shipping_cents desc nulls last, w.id desc
    ) z
$$;

create function public.shop_shipping_candidates(p_market uuid, p_lines jsonb, p_currency text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  m public.markets;
  v_cur text;
  v_base text := public.money_base_currency()::text;
  v_out jsonb;
begin
  select * into m from public.markets where id = p_market;
  if not found or p_lines is null or jsonb_typeof(p_lines) <> 'array' then
    return '[]'::jsonb;
  end if;
  v_cur := coalesce(nullif(upper(btrim(coalesce(p_currency, ''))), ''), m.currency::text);

  with ln as (
    select lower(e->>'variantId')::uuid as vid, sum((e->>'quantity')::int) as qty
      from jsonb_array_elements(p_lines) e
     where (e->>'variantId') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       and coalesce(e->>'quantity', '') ~ '^[0-9]{1,4}$'
     group by 1
  ), src as (
    select ln.vid, ln.qty, q.id, q.currency as cur, q.shipment_method as meth, q.shipping_cents,
           q.eta_min_days, q.eta_max_days, q.valid_until
      from ln
      cross join lateral public.pod_priced_quotes(ln.vid, m.country_code, null, null, true) q
     where q.shipping_cents is not null and q.product_cents is not null
  ), qc as (
    select s.vid, case when bool_or(s.cur = v_cur) then v_cur else v_base end as qcur
      from src s group by s.vid
  ), per_line as (
    select s.vid, s.qty, s.meth,
           max(s.shipping_cents)::bigint as ship,
           max(s.eta_min_days) as eta_min,
           max(s.eta_max_days) as eta_max,
           bool_or(s.eta_min_days is null or s.eta_max_days is null) as eta_gap,
           min(s.valid_until) as valid_until
      from src s
      join qc on qc.vid = s.vid and qc.qcur = s.cur
     group by s.vid, s.qty, s.meth
  ), agg as (
    select p.meth,
           sum(p.ship * p.qty)::bigint as ship,
           case when bool_or(p.eta_gap) then null else max(p.eta_min) end as eta_min,
           case when bool_or(p.eta_gap) then null else max(p.eta_max) end as eta_max,
           min(p.valid_until) as valid_until,
           count(*) as lines
      from per_line p
     group by p.meth
  ), idl as (
    select s.meth, array_agg(distinct s.id) as ids
      from src s
      join qc on qc.vid = s.vid and qc.qcur = s.cur
     group by s.meth
  )
  select
    case when (select count(*) from qc) = (select count(*) from ln)
              and (select count(distinct qcur) from qc) = 1
              and (select count(*) from ln) > 0
         then coalesce(jsonb_agg(jsonb_build_object(
                'method', a.meth,
                'shippingCents', a.ship,
                'etaMin', a.eta_min,
                'etaMax', a.eta_max,
                'validUntil', to_char(a.valid_until at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
                'quoteIds', to_jsonb(i.ids),
                'quoteCurrency', (select qcur from qc limit 1)
              ) order by a.ship, a.meth collate "C"), '[]'::jsonb)
         else '[]'::jsonb end
    into v_out
    from agg a
    join idl i on i.meth = a.meth
   where a.lines = (select count(*) from ln) and a.ship <= 2147483647;
  return coalesce(v_out, '[]'::jsonb);
end $$;

create function public.market_shipping_choice_set(p_market uuid, p_enabled boolean, p_reason text, p_version int) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  m public.markets;
  v_reason text := btrim(coalesce(p_reason, ''));
begin
  if not public.has_action('markets.configure') then
    raise exception 'forbidden';
  end if;
  if p_enabled is null or p_version is null then
    raise exception 'setting_invalid';
  end if;
  if char_length(v_reason) not between 3 and 300 then
    raise exception 'reason_required';
  end if;
  select * into m from public.markets where id = p_market for update;
  if not found then
    raise exception 'market_not_found';
  end if;
  if m.version <> p_version then
    raise exception 'version_conflict';
  end if;
  if m.shipping_method_choice is not distinct from p_enabled then
    return;
  end if;
  if m.state in ('pilot', 'open') or (p_enabled and coalesce(m.shipping_mode, 'quoted') <> 'quoted') then
    raise exception 'market_transition_invalid';
  end if;
  update public.markets
     set shipping_method_choice = p_enabled, version = version + 1, updated_at = now(), updated_by = auth.uid()
   where id = m.id;
  insert into public.market_state_log (market_id, from_state, to_state, reason, actor_id, actor_kind)
  values (m.id, m.state, m.state, left('shipping_method_choice=' || p_enabled::text || ': ' || v_reason, 300), auth.uid(), 'user');
end $$;

revoke all on function public.shop_shipping_select(jsonb) from public, anon, authenticated, service_role;
revoke all on function public.shop_shipping_methods_of(jsonb) from public, anon, authenticated, service_role;
revoke all on function public.shop_shipping_candidates(uuid, jsonb, text) from public, anon, authenticated, service_role;
revoke all on function public.shop_shipping_option_has(jsonb, text, bigint) from public, anon, authenticated, service_role;
revoke all on function public.pod_priced_quotes(uuid, text, text, text, boolean) from public, anon, authenticated, service_role;
revoke all on function public.market_shipping_choice_set(uuid, boolean, text, int) from public, anon;
grant execute on function public.market_shipping_choice_set(uuid, boolean, text, int) to authenticated;
