-- pod_link_variant: provider_snapshot inside spec no longer counts as a spec change (re-saving never resets the link or its destinations because of provider metadata). Replaces 20261108000300 body verbatim except the v_reset comparison.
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
      v_reset := l.product_uid <> v_uid
        or (l.spec - 'provider_snapshot') is distinct from (v_spec - 'provider_snapshot')
        or l.status = 'retired';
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
