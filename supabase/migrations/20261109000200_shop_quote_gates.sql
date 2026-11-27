create or replace function public.market_price_ready(p_variant uuid, p_market uuid, p_production boolean) returns void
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
  perform 1
    from public.product_variants v
    join public.products p on p.id = v.product_id
   where v.id = p_variant and v.status = 'active' and p.status = 'active'
     for share of v, p;
  if not found then
    raise exception 'variant_not_active';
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
