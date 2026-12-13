create function public.pod_store_begin_create(
  p_product uuid, p_template_id text, p_store_id text, p_placeholder text, p_image_version uuid, p_mapping jsonb
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  c_id constant text := '^[A-Za-z0-9_-]{1,100}$';
  c_uuid constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  v_template text := btrim(coalesce(p_template_id, ''));
  v_store text := btrim(coalesce(p_store_id, ''));
  v_placeholder text := btrim(coalesce(p_placeholder, ''));
  v_id uuid := gen_random_uuid();
  v_tag text;
  v_elem jsonb;
  v_variant uuid;
  v_tv text;
  v_uid text;
  v_seen_variants uuid[] := '{}';
  v_seen_templates text[] := '{}';
begin
  if not (public.has_action('pod.store_manage') and public.has_action('pod.link')) then
    raise exception 'forbidden';
  end if;
  if v_template !~ c_id or v_store !~ c_id or char_length(v_placeholder) not between 1 and 200
     or p_product is null or p_image_version is null
     or not (case when jsonb_typeof(p_mapping) = 'array' then jsonb_array_length(p_mapping) between 1 and 100 else false end) then
    raise exception 'setting_invalid';
  end if;
  perform 1 from public.products where id = p_product;
  if not found then
    raise exception 'product_not_found';
  end if;
  perform 1 from public.pod_providers where code = 'gelato';
  if not found then
    raise exception 'pod_provider_not_found';
  end if;
  perform 1
    from public.product_images pi
    join public.media_versions mv on mv.id = pi.version_id
   where pi.product_id = p_product and pi.version_id = p_image_version and mv.mime in ('image/jpeg', 'image/png');
  if not found then
    raise exception 'setting_invalid';
  end if;
  if exists (
    select 1 from public.pod_store_products
     where provider = 'gelato' and store_id <> v_store and state not in ('create_failed', 'deleted')
  ) then
    raise exception 'setting_invalid';
  end if;
  if exists (
    select 1 from public.pod_store_products
     where product_id = p_product and template_id = v_template and state not in ('create_failed', 'deleted')
  ) then
    raise exception 'store_duplicate';
  end if;

  v_tag := 'mp-' || substr(replace(v_id::text, '-', ''), 1, 12);

  begin
    insert into public.pod_store_products
      (id, product_id, store_id, template_id, placeholder_name, image_version_id, correlation_tag, state,
       op, op_lease_expires_at)
    values
      (v_id, p_product, v_store, v_template, v_placeholder, p_image_version, v_tag, 'creating',
       'create', now() + interval '5 minutes');

    for v_elem in select * from jsonb_array_elements(p_mapping) loop
      if jsonb_typeof(v_elem) <> 'object' or coalesce(v_elem ->> 'variantId', '') !~ c_uuid then
        raise exception 'setting_invalid';
      end if;
      v_variant := (v_elem ->> 'variantId')::uuid;
      v_tv := btrim(coalesce(v_elem ->> 'templateVariantId', ''));
      v_uid := btrim(coalesce(v_elem ->> 'expectedProductUid', ''));
      if char_length(v_tv) not between 1 and 100 or char_length(v_uid) not between 1 and 200
         or v_variant = any (v_seen_variants) or v_tv = any (v_seen_templates) then
        raise exception 'setting_invalid';
      end if;
      v_seen_variants := v_seen_variants || v_variant;
      v_seen_templates := v_seen_templates || v_tv;
      perform 1 from public.product_variants where id = v_variant and product_id = p_product;
      if not found then
        raise exception 'variant_not_found';
      end if;
      perform 1 from public.product_variants where id = v_variant and supply = 'external';
      if not found then
        raise exception 'setting_invalid';
      end if;
      if exists (
        select 1 from public.pod_variant_links
         where variant_id = v_variant and status <> 'retired' and (provider <> 'gelato' or product_uid <> v_uid)
      ) or exists (
        select 1 from public.pod_store_variants where variant_id = v_variant and live
      ) then
        raise exception 'store_duplicate';
      end if;
      insert into public.pod_store_variants (store_product_id, variant_id, template_variant_id, expected_product_uid)
      values (v_id, v_variant, v_tv, v_uid);
    end loop;
  exception
    when unique_violation then
      raise exception 'store_duplicate';
    when check_violation or not_null_violation or foreign_key_violation
      or invalid_text_representation or datatype_mismatch or string_data_right_truncation then
      raise exception 'setting_invalid';
  end;

  perform public.pod_store_log(v_id, 'create', null, 'creating', 'ok', null, null, null);
  return jsonb_build_object('id', v_id, 'version', 1, 'correlation_tag', v_tag);
end $$;

create function public.pod_store_record_create(
  p_id uuid, p_version int, p_gelato_product_id text, p_gelato_status text, p_title text,
  p_description_hash text, p_variants jsonb
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r public.pod_store_products;
  v_gid text := btrim(coalesce(p_gelato_product_id, ''));
  v_status text := nullif(btrim(coalesce(p_gelato_status, '')), '');
  v_elem jsonb;
  v_tv text;
  v_conn text;
  v_count int;
  sv public.pod_store_variants;
  v_mismatch boolean := false;
begin
  if not public.has_action('pod.store_manage') then
    raise exception 'forbidden';
  end if;
  r := public.pod_store_lock(p_id, p_version);
  if r.state not in ('creating', 'create_unknown') then
    raise exception 'store_state_invalid';
  end if;
  if v_gid !~ '^[A-Za-z0-9_-]{1,100}$' or (v_status is not null and v_status !~ '^[a-z0-9_.:-]{1,60}$')
     or char_length(btrim(coalesce(p_title, ''))) not between 1 and 500
     or coalesce(p_description_hash, '') !~ '^[0-9a-f]{64}$'
     or jsonb_typeof(p_variants) is distinct from 'array' then
    raise exception 'setting_invalid';
  end if;
  select count(*) into v_count from public.pod_store_variants where store_product_id = r.id;
  if jsonb_array_length(p_variants) <> 0 and jsonb_array_length(p_variants) <> v_count then
    raise exception 'setting_invalid';
  end if;

  begin
    update public.pod_store_products
       set gelato_product_id = v_gid, gelato_status = v_status, last_observed_at = now()
     where id = r.id;

    for v_elem in select * from jsonb_array_elements(p_variants) loop
      if jsonb_typeof(v_elem) <> 'object' then
        raise exception 'setting_invalid';
      end if;
      v_tv := btrim(coalesce(v_elem ->> 'templateVariantId', ''));
      select * into sv from public.pod_store_variants where store_product_id = r.id and template_variant_id = v_tv;
      if not found then
        raise exception 'setting_invalid';
      end if;
      v_conn := coalesce(nullif(btrim(coalesce(v_elem ->> 'connectionStatus', '')), ''), 'unknown');
      if v_conn not in ('pending', 'created', 'connected', 'not_connected', 'ignored', 'unknown') then
        v_conn := 'unknown';
      end if;
      if nullif(btrim(coalesce(v_elem ->> 'productUid', '')), '') is distinct from sv.expected_product_uid then
        v_mismatch := true;
      else
        update public.pod_store_variants
           set gelato_variant_id = nullif(btrim(coalesce(v_elem ->> 'gelatoVariantId', '')), ''),
               product_uid = sv.expected_product_uid, connection_status = v_conn,
               version = version + 1, updated_at = now()
         where id = sv.id;
      end if;
    end loop;

    if v_mismatch then
      update public.pod_store_products
         set state = 'create_unknown', op = null, op_lease_expires_at = null,
             last_error_code = 'store_uid_mismatch', last_error = null,
             version = version + 1, updated_at = now(), updated_by = auth.uid()
       where id = r.id;
      perform public.pod_store_log(r.id, 'create', r.state, 'create_unknown', 'failed', 'store_uid_mismatch', null, v_status);
      return jsonb_build_object('ok', false, 'code', 'store_uid_mismatch', 'state', 'create_unknown',
                                'version', r.version + 1);
    end if;

    update public.pod_store_products
       set state = 'draft', pushed_title = btrim(p_title), pushed_description_hash = p_description_hash,
           pushed_at = now(), op = null, op_lease_expires_at = null, last_error_code = null, last_error = null,
           version = version + 1, updated_at = now(), updated_by = auth.uid()
     where id = r.id;
  exception
    when unique_violation then
      raise exception 'store_duplicate';
    when check_violation or not_null_violation or invalid_text_representation
      or datatype_mismatch or string_data_right_truncation then
      raise exception 'setting_invalid';
  end;

  perform public.pod_store_log(r.id, 'create', r.state, 'draft', 'ok', null, null, v_status);
  return jsonb_build_object('ok', true, 'state', 'draft', 'version', r.version + 1);
end $$;

create function public.pod_store_mark_create_failed(
  p_id uuid, p_version int, p_unknown boolean, p_code text, p_reason text
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r public.pod_store_products;
  v_code text := nullif(btrim(coalesce(p_code, '')), '');
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_to text;
begin
  if not public.has_action('pod.store_manage') then
    raise exception 'forbidden';
  end if;
  if p_unknown is null or (v_code is not null and v_code !~ '^[A-Za-z0-9_.:-]{1,80}$')
     or (v_reason is not null and char_length(v_reason) not between 3 and 300) then
    raise exception 'setting_invalid';
  end if;
  r := public.pod_store_lock(p_id, p_version);
  if r.state not in ('creating', 'create_unknown') then
    raise exception 'store_state_invalid';
  end if;
  v_to := case when p_unknown then 'create_unknown' else 'create_failed' end;
  if r.state = 'create_unknown' and not p_unknown and v_reason is null then
    raise exception 'setting_invalid';
  end if;
  update public.pod_store_products
     set state = v_to, op = null, op_lease_expires_at = null, last_error_code = v_code,
         last_error = v_reason, version = version + 1, updated_at = now(), updated_by = auth.uid()
   where id = r.id;
  perform public.pod_store_log(r.id, 'create', r.state, v_to, case when p_unknown then 'unknown' else 'failed' end,
                               v_code, v_reason, null);
  return jsonb_build_object('state', v_to, 'version', r.version + 1);
end $$;

create function public.pod_store_link_variants(p_id uuid, p_version int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r public.pod_store_products;
  sv public.pod_store_variants;
  l public.pod_variant_links;
  v_link uuid;
  v_all boolean;
  v_has boolean;
begin
  if not (public.has_action('pod.store_manage') and public.has_action('pod.link')) then
    raise exception 'forbidden';
  end if;
  r := public.pod_store_lock(p_id, p_version);
  if r.state not in ('draft', 'publishing', 'active', 'publish_failed') then
    raise exception 'store_state_invalid';
  end if;

  for sv in
    select * from public.pod_store_variants where store_product_id = r.id order by id for update
  loop
    if sv.gelato_variant_id is null or sv.product_uid is null then
      continue;
    end if;
    select * into l from public.pod_variant_links where variant_id = sv.variant_id and provider = r.provider;
    v_has := found;
    if v_has and l.status <> 'retired' and l.product_uid is distinct from sv.product_uid then
      raise exception 'store_duplicate';
    end if;
    v_link := public.pod_link_variant(
      sv.variant_id, r.provider, sv.product_uid,
      case when v_has then l.spec else '{}'::jsonb end,
      case when v_has then l.version end);
    update public.pod_store_variants
       set link_id = v_link, version = version + 1, updated_at = now()
     where id = sv.id;
  end loop;

  select bool_and(link_id is not null) into v_all from public.pod_store_variants where store_product_id = r.id;
  update public.pod_store_products
     set links_synced = coalesce(v_all, false), version = version + 1, updated_at = now(), updated_by = auth.uid()
   where id = r.id;
  perform public.pod_store_log(r.id, 'link', r.state, r.state, 'ok', null, null, null);
  return jsonb_build_object('links_synced', coalesce(v_all, false), 'version', r.version + 1);
end $$;

revoke all on function public.pod_store_begin_create(uuid, text, text, text, uuid, jsonb) from public, anon;
revoke all on function public.pod_store_record_create(uuid, int, text, text, text, text, jsonb) from public, anon;
revoke all on function public.pod_store_mark_create_failed(uuid, int, boolean, text, text) from public, anon;
revoke all on function public.pod_store_link_variants(uuid, int) from public, anon;
grant execute on function public.pod_store_begin_create(uuid, text, text, text, uuid, jsonb) to authenticated;
grant execute on function public.pod_store_record_create(uuid, int, text, text, text, text, jsonb) to authenticated;
grant execute on function public.pod_store_mark_create_failed(uuid, int, boolean, text, text) to authenticated;
grant execute on function public.pod_store_link_variants(uuid, int) to authenticated;
