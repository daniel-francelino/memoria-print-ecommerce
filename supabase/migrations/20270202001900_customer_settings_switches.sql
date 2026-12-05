-- S5 settings plumbing: two switches, both OFF by default (customer cancellation P8, customer invoices P7).
-- shop_settings_set is redefined from the body of 20270202000250 with the two keys added to the allowlist; nothing else changes.

alter table public.shop_settings
  add column customer_cancellation_enabled boolean not null default false,
  add column customer_invoices_enabled boolean not null default false;

create or replace function public.shop_settings_set(p_patch jsonb, p_version int) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  s public.shop_settings;
  allowed text[] := array[
    'max_quantity_per_item', 'max_cart_lines', 'cart_ttl_days', 'checkout_ttl_minutes',
    'weekly_order_cap_default', 'weekly_order_cap_active', 'checkout_retention_days', 'checkout_retention_active',
    'pii_retention_days', 'pod_auto_send',
    'tracking_code_ttl_minutes', 'tracking_max_attempts', 'tracking_max_failures_per_day',
    'account_code_ttl_minutes', 'account_code_max_attempts', 'account_max_failures_per_day',
    'account_max_failures_per_email_day', 'account_max_failures_global_hour', 'account_max_codes_per_ip_day',
    'account_max_codes_per_email_day', 'account_session_idle_days', 'account_session_max_days',
    'account_step_up_minutes', 'account_password_max_failures', 'account_password_lock_minutes',
    'customer_cancellation_enabled', 'customer_invoices_enabled'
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
      account_code_ttl_minutes = case when p_patch ? 'account_code_ttl_minutes'
                 then (p_patch->>'account_code_ttl_minutes')::int else account_code_ttl_minutes end,
      account_code_max_attempts = case when p_patch ? 'account_code_max_attempts'
                 then (p_patch->>'account_code_max_attempts')::int else account_code_max_attempts end,
      account_max_failures_per_day = case when p_patch ? 'account_max_failures_per_day'
                 then (p_patch->>'account_max_failures_per_day')::int else account_max_failures_per_day end,
      account_max_failures_per_email_day = case when p_patch ? 'account_max_failures_per_email_day'
                 then (p_patch->>'account_max_failures_per_email_day')::int else account_max_failures_per_email_day end,
      account_max_failures_global_hour = case when p_patch ? 'account_max_failures_global_hour'
                 then (p_patch->>'account_max_failures_global_hour')::int else account_max_failures_global_hour end,
      account_max_codes_per_ip_day = case when p_patch ? 'account_max_codes_per_ip_day'
                 then (p_patch->>'account_max_codes_per_ip_day')::int else account_max_codes_per_ip_day end,
      account_max_codes_per_email_day = case when p_patch ? 'account_max_codes_per_email_day'
                 then (p_patch->>'account_max_codes_per_email_day')::int else account_max_codes_per_email_day end,
      account_session_idle_days = case when p_patch ? 'account_session_idle_days'
                 then (p_patch->>'account_session_idle_days')::int else account_session_idle_days end,
      account_session_max_days = case when p_patch ? 'account_session_max_days'
                 then (p_patch->>'account_session_max_days')::int else account_session_max_days end,
      account_step_up_minutes = case when p_patch ? 'account_step_up_minutes'
                 then (p_patch->>'account_step_up_minutes')::int else account_step_up_minutes end,
      account_password_max_failures = case when p_patch ? 'account_password_max_failures'
                 then (p_patch->>'account_password_max_failures')::int else account_password_max_failures end,
      account_password_lock_minutes = case when p_patch ? 'account_password_lock_minutes'
                 then (p_patch->>'account_password_lock_minutes')::int else account_password_lock_minutes end,
      customer_cancellation_enabled = case when p_patch ? 'customer_cancellation_enabled'
                 then (p_patch->>'customer_cancellation_enabled')::boolean else customer_cancellation_enabled end,
      customer_invoices_enabled = case when p_patch ? 'customer_invoices_enabled'
                 then (p_patch->>'customer_invoices_enabled')::boolean else customer_invoices_enabled end,
      version = version + 1,
      updated_at = now(),
      updated_by = auth.uid();
  exception
    when check_violation or not_null_violation or invalid_text_representation or numeric_value_out_of_range
      or invalid_parameter_value or datatype_mismatch then
      raise exception 'setting_invalid';
  end;
end $$;

revoke all on function public.shop_settings_set(jsonb, int) from public, anon, service_role;
grant execute on function public.shop_settings_set(jsonb, int) to authenticated;
