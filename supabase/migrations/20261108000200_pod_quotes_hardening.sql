alter table public.pod_cost_quotes
  add column environment text not null default 'sandbox' check (environment in ('sandbox', 'production')),
  add column source text not null default 'manual' check (source in ('provider', 'manual'));

alter table public.pod_cost_quotes
  add constraint pod_cost_quotes_product_range check (product_cents is null or product_cents <= 100000000),
  add constraint pod_cost_quotes_shipping_range check (shipping_cents is null or shipping_cents <= 100000000),
  add constraint pod_cost_quotes_eta_min_range check (eta_min_days is null or eta_min_days <= 365),
  add constraint pod_cost_quotes_eta_max_range check (eta_max_days is null or eta_max_days <= 365);

create or replace view public.pod_cost_quotes_current with (security_invoker = true) as
select c.id, c.link_id, c.variant_id, c.provider, c.product_uid, c.country_code, c.region, c.currency,
       c.product_cents, c.shipping_cents, c.shipment_method, c.eta_min_days, c.eta_max_days,
       c.quote_ref, c.quoted_at, c.valid_until, c.environment, c.source
  from (
    select distinct on (q.variant_id, q.provider, q.country_code, coalesce(q.region, ''), coalesce(q.shipment_method, ''))
           q.*
      from public.pod_cost_quotes q
      join public.pod_variant_links l
        on l.id = q.link_id and l.status <> 'retired' and l.product_uid = q.product_uid
     order by q.variant_id, q.provider, q.country_code, coalesce(q.region, ''), coalesce(q.shipment_method, ''),
              q.quoted_at desc, q.id desc
  ) c
 where c.valid_until is null or c.valid_until > now();

drop function public.pod_record_quote(
  uuid, text, text, text, text, int, int, text, int, int, text, timestamptz
);

create function public.pod_record_quote(
  p_variant uuid, p_provider text, p_country text, p_region text, p_currency text,
  p_product_cents int, p_shipping_cents int, p_shipment_method text,
  p_eta_min_days int, p_eta_max_days int, p_quote_ref text, p_valid_until timestamptz,
  p_product_uid text, p_source text
) returns bigint
language plpgsql security definer set search_path = public as $$
declare
  l public.pod_variant_links;
  pv public.pod_providers;
  v_currency text := upper(btrim(coalesce(p_currency, '')));
  v_country text := upper(btrim(coalesce(p_country, '')));
  v_uid text := btrim(coalesce(p_product_uid, ''));
  v_id bigint;
begin
  if not (public.has_action('pod.link') and public.has_action('costs.view')) then
    raise exception 'forbidden';
  end if;
  if p_source is null or p_source not in ('provider', 'manual')
     or (p_product_cents is not null and (p_product_cents < 0 or p_product_cents > 100000000))
     or (p_shipping_cents is not null and (p_shipping_cents < 0 or p_shipping_cents > 100000000))
     or (p_eta_min_days is not null and (p_eta_min_days < 0 or p_eta_min_days > 365))
     or (p_eta_max_days is not null and (p_eta_max_days < 0 or p_eta_max_days > 365))
     or (p_eta_min_days is not null and p_eta_max_days is not null and p_eta_min_days > p_eta_max_days)
     or (p_valid_until is not null and p_valid_until <= now()) then
    raise exception 'setting_invalid';
  end if;
  select * into l from public.pod_variant_links
   where variant_id = p_variant and provider = p_provider and status <> 'retired' for share;
  if not found then
    raise exception 'pod_link_not_found';
  end if;
  if v_uid = '' or v_uid <> l.product_uid then
    raise exception 'pod_product_uid_mismatch';
  end if;
  select * into pv from public.pod_providers where code = l.provider for share;
  if not found then
    raise exception 'pod_provider_not_found';
  end if;
  perform 1 from public.currencies where code = v_currency and active;
  if not found then
    raise exception 'setting_invalid';
  end if;
  perform 1 from public.markets where country_code = v_country;
  if not found then
    raise exception 'setting_invalid';
  end if;

  begin
    insert into public.pod_cost_quotes
      (link_id, variant_id, provider, product_uid, country_code, region, currency, product_cents,
       shipping_cents, shipment_method, eta_min_days, eta_max_days, quote_ref, valid_until, recorded_by,
       environment, source)
    values
      (l.id, p_variant, p_provider, l.product_uid, v_country,
       nullif(btrim(coalesce(p_region, '')), ''), v_currency, p_product_cents, p_shipping_cents,
       nullif(btrim(coalesce(p_shipment_method, '')), ''), p_eta_min_days, p_eta_max_days,
       nullif(btrim(coalesce(p_quote_ref, '')), ''), p_valid_until, auth.uid(),
       pv.environment, p_source)
    returning id into v_id;
  exception
    when check_violation or not_null_violation or foreign_key_violation
      or invalid_text_representation or numeric_value_out_of_range or invalid_parameter_value
      or datatype_mismatch or string_data_right_truncation then
      raise exception 'setting_invalid';
  end;

  return v_id;
end $$;

revoke all on function public.pod_record_quote(
  uuid, text, text, text, text, int, int, text, int, int, text, timestamptz, text, text
) from public, anon;
grant execute on function public.pod_record_quote(
  uuid, text, text, text, text, int, int, text, int, int, text, timestamptz, text, text
) to authenticated;
