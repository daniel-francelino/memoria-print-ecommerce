-- DEV ONLY. Opens the PT market as 'pilot' so the public shop (/shop, cart, checkout) can be exercised locally.
-- Every value below is a TEST PLACEHOLDER, not a business decision: prices mirror product_variants.price_cents, shipping and fees are made up,
-- the legal texts are samples, no tax is collected (tax_mode = not_collected) and no Stripe/Gelato key is stored.
-- Direct DML exists only where the project has no RPC: pod_providers (gelato flagged active/production so the catalog gate passes;
-- real Gelato calls still depend on an API key, which this seed never sets) and the zero-stock variant conversion uses save_variant.
-- The EUR margin floor (10.00 EUR in production) is lowered to 0.50 EUR in the dev database only, because the placeholder costs
-- (30 % of price plus 2.50 shipping) would make every variant under about 18.61 EUR fail margin_below_minimum.
-- Idempotent: every step checks current state first and uses the protected functions (guards and state machine intact).

select set_config(
  'request.jwt.claims',
  json_build_object('sub', (select id from auth.users where email = 'hello@memoriaprint.pt'), 'role', 'authenticated')::text,
  true
);

do $$
declare
  c_country constant text := 'PT';
  c_currency constant text := 'EUR';
  c_provider constant text := 'gelato';
  c_evidence constant text := 'DEV SEED placeholder: test evidence, not a real verification.';
  c_flat_rate_cents constant int := 490;
  c_quote_shipping_cents constant int := 250;
  c_fee_bps constant int := 150;
  c_fee_fixed_cents constant int := 25;
  c_product_cost_percent constant int := 30;
  c_max_products constant int := 6;
  c_dev_floor_cents constant int := 50;
  m public.markets;
  v_id uuid;
  c record;
  v record;
  v_link uuid;
  v_link_version int;
  v_price uuid;
  v_version int;
  v_label text;
  v_kind text;
begin
  if not exists (select 1 from auth.users where email = 'hello@memoriaprint.pt') then
    raise exception 'dev admin hello@memoriaprint.pt not found';
  end if;

  update public.pod_providers
     set active = true, environment = 'production', version = version + 1, updated_at = now()
   where code = c_provider and not (active and environment = 'production');

  select * into m from public.markets where country_code = c_country;
  if not found then
    raise exception 'market % not found', c_country;
  end if;

  if m.state not in ('pilot', 'open') then
    perform public.market_upsert(m.id, jsonb_build_object(
      'default_locale', 'pt-PT',
      'locales', jsonb_build_array('pt-PT'),
      'offers', jsonb_build_array('authorial'),
      'tax_mode', 'not_collected',
      'duty_mode', 'not_applicable',
      'shipping_mode', 'flat_zone',
      'payment_methods', jsonb_build_array('card'),
      'notes', 'DEV SEED: pilot market with placeholder values.'
    ), m.version);

    for c in select code from public.market_criteria where market_id = m.id and status = 'pending' loop
      perform public.market_set_criterion(m.id, c.code, 'met', c_evidence);
    end loop;
  end if;

  select * into m from public.markets where id = m.id;

  select version into v_version from public.shop_margin_floors where currency = c_currency and min_cents > c_dev_floor_cents;
  if found then
    perform public.shop_margin_floor_set(c_currency, c_dev_floor_cents, 'DEV SEED: placeholder costs cannot reach the production floor', v_version);
  end if;

  select version into v_version from public.payment_method_catalog where code = 'card' and fee_bps is null;
  if found then
    perform public.payment_method_fee_set('card', c_fee_bps, c_fee_fixed_cents, c_currency, v_version);
  end if;

  if not exists (select 1 from public.market_payment_methods where market_id = m.id and method = 'card') then
    perform public.market_payment_method_set(m.id, 'card', true, 0, null);
  elsif m.state not in ('pilot', 'open') then
    select version into v_version from public.market_payment_methods
     where market_id = m.id and method = 'card' and not enabled;
    if found then
      perform public.market_payment_method_set(m.id, 'card', true, 0, v_version);
    end if;
  end if;

  if not exists (select 1 from public.market_shipping_rates
                  where market_id = m.id and zone = 'default' and method = 'standard') then
    perform public.market_shipping_rate_set(m.id, 'default', 'standard', 'fixed', c_flat_rate_cents, true, null);
  end if;

  if not exists (select 1 from public.product_variants where supply = 'external') then
    for c in
      select p.id as product_id
        from public.products p
       where p.status = 'active' and p.offer = 'authorial'
         and exists (select 1 from public.product_variants pv where pv.product_id = p.id and pv.status = 'active')
         and not exists (
           select 1
             from public.product_variants pv
             left join public.stock_items si on si.variant_id = pv.id
             left join public.stock_balances sb on sb.item_id = si.id
            where pv.product_id = p.id and pv.status = 'active'
              and (pv.supply <> 'stock' or pv.price_cents < 500 or coalesce(sb.physical, 0) <> 0 or coalesce(sb.reserved, 0) <> 0)
         )
       order by p.name, p.id
       limit c_max_products
    loop
      for v in
        select pv.id, pv.product_id, pv.sku, pv.price_cents, pv.lead_time_days, pv.version,
               coalesce((select array_agg(vo.option_id) from public.product_variant_options vo where vo.variant_id = pv.id),
                        '{}'::uuid[]) as option_ids
          from public.product_variants pv
         where pv.product_id = c.product_id and pv.status = 'active'
      loop
        perform public.save_variant(v.id, v.product_id, v.sku, v.option_ids, v.price_cents, 'external',
                                    v.lead_time_days, 'active', false, null, v.version);
      end loop;
    end loop;
  end if;

  for v in
    select pv.id, pv.sku, pv.price_cents
      from public.product_variants pv
      join public.products p on p.id = pv.product_id
     where pv.supply = 'external' and pv.status = 'active' and p.status = 'active' and p.offer = 'authorial'
     order by pv.sku
  loop
    select id, version into v_link, v_link_version from public.pod_variant_links
     where variant_id = v.id and provider = c_provider and status <> 'retired';
    if not found then
      v_link := public.pod_link_variant(v.id, c_provider, 'DEV_PLACEHOLDER_' || v.sku, '{}'::jsonb, null);
    end if;

    if not exists (select 1 from public.pod_variant_destinations
                    where link_id = v_link and country_code = c_country and status = 'verified') then
      select d.version into v_version from public.pod_variant_destinations d
       where d.link_id = v_link and d.country_code = c_country;
      perform public.pod_set_destination(v_link, c_country, 'verified', c_country, c_evidence, v_version);
    end if;

    select version into v_link_version from public.pod_variant_links where id = v_link and status <> 'verified';
    if found then
      perform public.pod_set_link_status(v_link, 'verified', v_link_version);
    end if;

    if not exists (select 1 from public.pod_cost_quotes_current
                    where variant_id = v.id and country_code = c_country and source = 'provider'
                      and environment = 'production') then
      perform public.pod_record_quote(
        v.id, c_provider, c_country, null, c_currency,
        (v.price_cents * c_product_cost_percent) / 100, c_quote_shipping_cents, 'dev_placeholder',
        3, 7, 'DEV-SEED-PLACEHOLDER', null,
        'DEV_PLACEHOLDER_' || v.sku, 'provider');
    end if;

    if m.state not in ('pilot', 'open')
       and not exists (select 1 from public.market_variant_prices
                        where market_id = m.id and variant_id = v.id and state = 'active') then
      select id, version into v_price, v_version from public.market_variant_prices
       where market_id = m.id and variant_id = v.id and state = 'draft';
      if not found then
        v_price := public.market_price_set(m.id, v.id, v.price_cents, null);
        select version into v_version from public.market_variant_prices where id = v_price;
      end if;
      perform public.market_price_activate(v_price, v_version);
    end if;
  end loop;

  foreach v_kind in array array['terms', 'privacy', 'returns'] loop
    if not exists (select 1 from public.legal_document_versions where kind = v_kind and locale = 'pt-PT') then
      v_label := 'dev-sample-1';
      perform public.legal_document_publish(
        v_kind, 'pt-PT', v_label,
        encode(sha256(convert_to('texto de exemplo (' || v_kind || ') - DEV SEED', 'UTF8')), 'hex'),
        'dev-seed');
    end if;
  end loop;

  if not exists (select 1 from public.return_policies where country_code = c_country) then
    perform public.return_policy_set(c_country, 14, null);
  end if;

  select * into m from public.markets where id = m.id;
  if m.state not in ('pilot', 'open') then
    perform public.market_set_state(m.id, 'pilot', 'DEV SEED: pilot market for local purchase flow tests', m.version);
  end if;
end $$;
