alter table public.markets
  add constraint markets_duty_mode_no_ddp check (duty_mode is distinct from 'ddp') not valid;
alter table public.markets validate constraint markets_duty_mode_no_ddp;

alter table public.markets
  add constraint markets_margin_absolute_range
  check (min_margin_kind is distinct from 'absolute_cents' or min_margin_value <= 100000000) not valid;
alter table public.markets validate constraint markets_margin_absolute_range;

create or replace function public.market_upsert(p_id uuid, p_patch jsonb, p_version int) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  m public.markets;
  allowed text[] := array[
    'name', 'currency', 'default_locale', 'locales', 'url_prefix', 'offers', 'tax_mode', 'duty_mode',
    'shipping_mode', 'min_margin_kind', 'min_margin_value', 'weekly_order_cap', 'payment_methods', 'notes'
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
           'min_margin_kind', 'min_margin_value', 'weekly_order_cap', 'payment_methods'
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
      min_margin_kind = case when p_patch ? 'min_margin_kind'
                             then p_patch->>'min_margin_kind' else min_margin_kind end,
      min_margin_value = case when p_patch ? 'min_margin_value'
                              then (p_patch->>'min_margin_value')::int else min_margin_value end,
      weekly_order_cap = case when p_patch ? 'weekly_order_cap'
                              then (p_patch->>'weekly_order_cap')::int else weekly_order_cap end,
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
       or m.min_margin_kind is null or m.min_margin_value is null or m.weekly_order_cap is null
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

create or replace function public.pod_link_variant(
  p_variant uuid, p_provider text, p_product_uid text, p_spec jsonb, p_version int
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  l public.pod_variant_links;
  v_uid text := btrim(coalesce(p_product_uid, ''));
  v_spec jsonb := coalesce(p_spec, '{}'::jsonb);
  v_reset boolean;
begin
  if not public.has_action('pod.link') then
    raise exception 'forbidden';
  end if;
  if v_uid = '' or char_length(v_uid) > 200 or jsonb_typeof(v_spec) <> 'object' then
    raise exception 'setting_invalid';
  end if;
  perform 1 from public.product_variants where id = p_variant;
  if not found then
    raise exception 'variant_not_found';
  end if;
  perform 1 from public.product_variants where id = p_variant and supply = 'external';
  if not found then
    raise exception 'setting_invalid';
  end if;
  perform 1 from public.pod_providers where code = p_provider;
  if not found then
    raise exception 'pod_provider_not_found';
  end if;
  if exists (
    select 1 from public.pod_variant_links
     where variant_id = p_variant and provider <> p_provider and status <> 'retired'
  ) then
    raise exception 'pod_variant_already_linked';
  end if;

  select * into l from public.pod_variant_links
   where variant_id = p_variant and provider = p_provider for update;

  begin
    if not found then
      insert into public.pod_variant_links (variant_id, provider, product_uid, spec, created_by, updated_by)
      values (p_variant, p_provider, v_uid, v_spec, auth.uid(), auth.uid())
      returning * into l;
    else
      if p_version is null or l.version <> p_version then
        raise exception 'version_conflict';
      end if;
      v_reset := l.product_uid <> v_uid or l.spec is distinct from v_spec or l.status = 'retired';
      if v_reset and public.market_variant_has_active_price(p_variant) then
        raise exception 'price_active_exists';
      end if;
      if v_reset then
        update public.pod_variant_destinations
           set status = 'unverified', verified_by = null, verified_at = null,
               version = version + 1, updated_at = now(), updated_by = auth.uid()
         where link_id = l.id and status <> 'unverified';
      end if;
      update public.pod_variant_links
         set product_uid = v_uid,
             spec = v_spec,
             status = case when v_reset then 'draft' else l.status end,
             verified_by = case when v_reset then null else l.verified_by end,
             verified_at = case when v_reset then null else l.verified_at end,
             version = version + 1,
             updated_at = now(),
             updated_by = auth.uid()
       where id = l.id
       returning * into l;
    end if;
  exception
    when unique_violation then
      raise exception 'version_conflict';
    when check_violation or not_null_violation or foreign_key_violation
      or invalid_text_representation or numeric_value_out_of_range or invalid_parameter_value
      or datatype_mismatch or string_data_right_truncation then
      raise exception 'setting_invalid';
  end;

  return l.id;
end $$;

create or replace function public.pod_set_link_status(p_link uuid, p_status text, p_version int) returns void
language plpgsql security definer set search_path = public as $$
declare
  l public.pod_variant_links;
begin
  if not public.has_action('pod.link') then
    raise exception 'forbidden';
  end if;
  if p_status is null or p_status not in ('draft', 'verified', 'retired') then
    raise exception 'setting_invalid';
  end if;
  select * into l from public.pod_variant_links where id = p_link for update;
  if not found then
    raise exception 'pod_link_not_found';
  end if;
  if p_version is null or l.version <> p_version then
    raise exception 'version_conflict';
  end if;
  if l.status = p_status
     or not (
       (l.status = 'draft' and p_status in ('verified', 'retired'))
       or (l.status = 'verified' and p_status in ('draft', 'retired'))
       or (l.status = 'retired' and p_status = 'draft')
     ) then
    raise exception 'setting_invalid';
  end if;
  if p_status <> 'verified' and public.market_variant_has_active_price(l.variant_id) then
    raise exception 'price_active_exists';
  end if;
  if p_status = 'verified' and not exists (
    select 1 from public.pod_variant_destinations where link_id = l.id and status = 'verified'
  ) then
    raise exception 'setting_invalid';
  end if;
  if l.status = 'retired' and exists (
    select 1 from public.pod_variant_links
     where variant_id = l.variant_id and id <> l.id and status <> 'retired'
  ) then
    raise exception 'pod_variant_already_linked';
  end if;

  begin
    if l.status = 'retired' then
      update public.pod_variant_destinations
         set status = 'unverified', verified_by = null, verified_at = null,
             version = version + 1, updated_at = now(), updated_by = auth.uid()
       where link_id = l.id and status <> 'unverified';
    end if;
    update public.pod_variant_links
       set status = p_status,
           verified_by = case when p_status = 'verified' then auth.uid() end,
           verified_at = case when p_status = 'verified' then now() end,
           version = version + 1,
           updated_at = now(),
           updated_by = auth.uid()
     where id = l.id;
  exception
    when unique_violation then
      raise exception 'version_conflict';
    when check_violation or not_null_violation then
      raise exception 'setting_invalid';
  end;
end $$;

create or replace function public.pod_set_destination(
  p_link uuid, p_country text, p_status text, p_fulfillment_country text, p_evidence text, p_version int
) returns void
language plpgsql security definer set search_path = public as $$
declare
  l public.pod_variant_links;
  d public.pod_variant_destinations;
  v_country text := upper(btrim(coalesce(p_country, '')));
  v_fulfillment text := nullif(upper(btrim(coalesce(p_fulfillment_country, ''))), '');
  v_evidence text := nullif(btrim(coalesce(p_evidence, '')), '');
  v_verified boolean := p_status = 'verified';
begin
  if not public.has_action('pod.link') then
    raise exception 'forbidden';
  end if;
  if p_status is null or p_status not in ('unverified', 'verified', 'unavailable')
     or v_country !~ '^[A-Z]{2}$'
     or (v_fulfillment is not null and v_fulfillment !~ '^[A-Z]{2}$')
     or (v_evidence is not null and char_length(v_evidence) > 2000)
     or (v_verified and v_evidence is null) then
    raise exception 'setting_invalid';
  end if;
  select * into l from public.pod_variant_links where id = p_link for update;
  if not found then
    raise exception 'pod_link_not_found';
  end if;
  if l.status = 'retired' then
    raise exception 'setting_invalid';
  end if;
  perform 1 from public.markets where country_code = v_country;
  if not found then
    raise exception 'setting_invalid';
  end if;

  if p_status <> 'verified' and public.market_variant_has_active_price(l.variant_id, v_country) then
    raise exception 'price_active_exists';
  end if;

  select * into d from public.pod_variant_destinations
   where link_id = p_link and country_code = v_country for update;

  begin
    if not found then
      insert into public.pod_variant_destinations
        (link_id, country_code, status, fulfillment_country, evidence, verified_by, verified_at,
         created_by, updated_by)
      values
        (p_link, v_country, p_status, v_fulfillment, v_evidence,
         case when v_verified then auth.uid() end, case when v_verified then now() end,
         auth.uid(), auth.uid());
    else
      if p_version is null or d.version <> p_version then
        raise exception 'version_conflict';
      end if;
      update public.pod_variant_destinations
         set status = p_status,
             fulfillment_country = v_fulfillment,
             evidence = v_evidence,
             verified_by = case when v_verified then auth.uid() end,
             verified_at = case when v_verified then now() end,
             version = version + 1,
             updated_at = now(),
             updated_by = auth.uid()
       where link_id = p_link and country_code = v_country;
    end if;
  exception
    when unique_violation then
      raise exception 'version_conflict';
    when check_violation or not_null_violation or foreign_key_violation
      or invalid_text_representation or numeric_value_out_of_range or invalid_parameter_value
      or datatype_mismatch or string_data_right_truncation then
      raise exception 'setting_invalid';
  end;
end $$;
