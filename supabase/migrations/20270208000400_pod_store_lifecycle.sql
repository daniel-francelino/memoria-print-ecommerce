create function public.pod_store_links_set(p_store uuid, p_to text) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_n int;
begin
  if p_to is null or p_to not in ('draft', 'retired') then
    raise exception 'setting_invalid';
  end if;
  update public.pod_variant_links l
     set status = p_to, verified_by = null, verified_at = null,
         version = l.version + 1, updated_at = now(), updated_by = auth.uid()
    from public.pod_store_variants x
   where x.store_product_id = p_store and l.id = x.link_id
     and ((p_to = 'draft' and l.status = 'verified') or (p_to = 'retired' and l.status <> 'retired'));
  get diagnostics v_n = row_count;
  return v_n;
end $$;

create function public.pod_store_link_verify_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'verified' and old.status is distinct from 'verified' and exists (
    select 1 from public.pod_store_variants sv
      join public.pod_store_products sp on sp.id = sv.store_product_id
     where sv.link_id = new.id and sp.state in ('deleting', 'disconnected', 'deleted')
  ) then
    raise exception 'store_state_invalid';
  end if;
  return new;
end $$;

create trigger pod_store_link_verify_guard_trg
  before update of status on public.pod_variant_links for each row execute function public.pod_store_link_verify_guard();

create function public.pod_store_begin_action(p_id uuid, p_version int, p_action text, p_reason text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r public.pod_store_products;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_open int := 0;
  v_to text;
  v_lease interval := interval '2 minutes';
  v_override boolean := false;
begin
  if p_action is null or p_action not in ('publish', 'update', 'disconnect', 'delete')
     or (v_reason is not null and char_length(v_reason) not between 3 and 300) then
    raise exception 'setting_invalid';
  end if;
  if p_action = 'publish' and not public.has_action('pod.store_publish') then
    raise exception 'forbidden';
  end if;
  if p_action = 'update' and not public.has_action('pod.store_manage') then
    raise exception 'forbidden';
  end if;
  if p_action in ('disconnect', 'delete')
     and not (public.has_action('pod.store_manage') and public.has_action('pod.link')) then
    raise exception 'forbidden';
  end if;

  r := public.pod_store_lock(p_id, p_version);
  if r.op is not null and r.op_lease_expires_at > now() then
    raise exception 'store_in_flight';
  end if;
  if not (case p_action
            when 'publish' then r.state in ('draft', 'publish_failed', 'disconnected')
            when 'update' then r.state in ('draft', 'active', 'publish_failed')
            when 'disconnect' then r.state in ('draft', 'active', 'publish_failed')
            else r.state in ('draft', 'publishing', 'active', 'publish_failed', 'disconnected', 'deleting')
                 or (r.state = 'create_unknown' and r.gelato_product_id is not null)
          end) then
    raise exception 'store_state_invalid';
  end if;
  if p_action = 'publish' and not r.links_synced then
    raise exception 'store_links_pending';
  end if;
  if p_action = 'delete' and r.state = 'active' and v_reason is null then
    raise exception 'setting_invalid';
  end if;

  if p_action in ('disconnect', 'delete') then
    v_open := public.pod_store_open_orders(r.id);
    if v_open > 0 then
      if v_reason is null then
        raise exception 'store_open_orders';
      end if;
      v_override := true;
    end if;
    perform public.pod_store_links_set(r.id, 'draft');
  end if;

  v_to := case when p_action = 'delete' then 'deleting' else r.state end;
  update public.pod_store_products
     set state = v_to, op = p_action, op_lease_expires_at = now() + v_lease,
         last_error_code = case when p_action = 'delete' then null else last_error_code end,
         remote_missing = case when p_action = 'delete' then false else remote_missing end,
         version = version + 1, updated_at = now(), updated_by = auth.uid()
   where id = r.id;

  if v_override then
    perform public.pod_store_log(r.id, 'override', r.state, r.state, 'ok', 'store_open_orders', v_reason, null);
  end if;
  perform public.pod_store_log(r.id, p_action, r.state, v_to, 'ok', null, v_reason, r.gelato_status);
  return jsonb_build_object('state', v_to, 'version', r.version + 1, 'open_orders', v_open);
end $$;

create function public.pod_store_finish_action(
  p_id uuid, p_version int, p_action text, p_outcome text, p_code text
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r public.pod_store_products;
  v_code text := nullif(btrim(coalesce(p_code, '')), '');
begin
  if not public.has_action('pod.store_manage') then
    raise exception 'forbidden';
  end if;
  if p_action is null or p_action not in ('publish', 'update', 'disconnect', 'delete')
     or p_outcome is null or p_outcome not in ('failed', 'unknown')
     or (v_code is not null and v_code !~ '^[A-Za-z0-9_.:-]{1,80}$') then
    raise exception 'setting_invalid';
  end if;
  r := public.pod_store_lock(p_id, p_version);
  if r.op is distinct from p_action or r.state in ('creating', 'create_unknown', 'create_failed', 'deleted') then
    raise exception 'store_state_invalid';
  end if;
  update public.pod_store_products
     set op = null, op_lease_expires_at = null, last_error_code = v_code,
         version = version + 1, updated_at = now(), updated_by = auth.uid()
   where id = r.id;
  perform public.pod_store_log(r.id, p_action, r.state, r.state, p_outcome, v_code, null, null);
  return jsonb_build_object('state', r.state, 'version', r.version + 1);
end $$;

create function public.pod_store_record_update(
  p_id uuid, p_version int, p_title text, p_description_hash text
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r public.pod_store_products;
  v_title text := btrim(coalesce(p_title, ''));
begin
  if not public.has_action('pod.store_manage') then
    raise exception 'forbidden';
  end if;
  if char_length(v_title) not between 1 and 500 or coalesce(p_description_hash, '') !~ '^[0-9a-f]{64}$' then
    raise exception 'setting_invalid';
  end if;
  r := public.pod_store_lock(p_id, p_version);
  if r.state not in ('draft', 'active', 'publish_failed') then
    raise exception 'store_state_invalid';
  end if;
  update public.pod_store_products
     set pushed_title = v_title, pushed_description_hash = p_description_hash, pushed_at = now(),
         op = case when op = 'update' then null else op end,
         op_lease_expires_at = case when op = 'update' then null else op_lease_expires_at end,
         last_error_code = null, version = version + 1, updated_at = now(), updated_by = auth.uid()
   where id = r.id;
  perform public.pod_store_log(r.id, 'update', r.state, r.state, 'ok', null, null, r.gelato_status);
  return jsonb_build_object('state', r.state, 'version', r.version + 1);
end $$;

create function public.pod_store_ack_image(p_id uuid, p_version int, p_image_version uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r public.pod_store_products;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if not public.has_action('pod.store_manage') then
    raise exception 'forbidden';
  end if;
  if p_image_version is null or v_reason is null or char_length(v_reason) not between 3 and 300 then
    raise exception 'setting_invalid';
  end if;
  r := public.pod_store_lock(p_id, p_version);
  if r.state in ('creating', 'create_unknown', 'create_failed', 'deleted') then
    raise exception 'store_state_invalid';
  end if;
  perform 1
    from public.product_images pi
    join public.media_versions mv on mv.id = pi.version_id
   where pi.product_id = r.product_id and pi.version_id = p_image_version
     and mv.mime in ('image/jpeg', 'image/png');
  if not found then
    raise exception 'setting_invalid';
  end if;
  update public.pod_store_products
     set image_version_id = p_image_version, version = version + 1, updated_at = now(), updated_by = auth.uid()
   where id = r.id;
  perform public.pod_store_log(r.id, 'ack_image', r.state, r.state, 'ok', null, v_reason, r.gelato_status);
  return jsonb_build_object('state', r.state, 'version', r.version + 1);
end $$;

create function public.pod_store_finish_delete(p_id uuid, p_version int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r public.pod_store_products;
begin
  if not (public.has_action('pod.store_manage') and public.has_action('pod.link')) then
    raise exception 'forbidden';
  end if;
  r := public.pod_store_lock(p_id, p_version);
  if r.state = 'deleted' then
    return jsonb_build_object('state', 'deleted', 'version', r.version);
  end if;
  if r.state <> 'deleting' then
    raise exception 'store_state_invalid';
  end if;
  perform public.pod_store_links_set(r.id, 'retired');
  update public.pod_store_products
     set state = 'deleted', op = null, op_lease_expires_at = null, last_error_code = null, last_error = null,
         remote_missing = false, version = version + 1, updated_at = now(), updated_by = auth.uid()
   where id = r.id;
  perform public.pod_store_log(r.id, 'delete', 'deleting', 'deleted', 'ok', null, null, r.gelato_status);
  return jsonb_build_object('state', 'deleted', 'version', r.version + 1);
end $$;

revoke all on function public.pod_store_links_set(uuid, text) from public, anon, authenticated, service_role;
revoke all on function public.pod_store_link_verify_guard() from public, anon, authenticated, service_role;
revoke all on function public.pod_store_begin_action(uuid, int, text, text) from public, anon;
revoke all on function public.pod_store_finish_action(uuid, int, text, text, text) from public, anon;
revoke all on function public.pod_store_record_update(uuid, int, text, text) from public, anon;
revoke all on function public.pod_store_ack_image(uuid, int, uuid, text) from public, anon;
revoke all on function public.pod_store_finish_delete(uuid, int) from public, anon;
grant execute on function public.pod_store_begin_action(uuid, int, text, text) to authenticated;
grant execute on function public.pod_store_finish_action(uuid, int, text, text, text) to authenticated;
grant execute on function public.pod_store_record_update(uuid, int, text, text) to authenticated;
grant execute on function public.pod_store_ack_image(uuid, int, uuid, text) to authenticated;
grant execute on function public.pod_store_finish_delete(uuid, int) to authenticated;
