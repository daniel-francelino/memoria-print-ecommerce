alter table public.shop_settings
  add column daily_order_cap int check (daily_order_cap is null or daily_order_cap between 1 and 100000),
  add column weekly_order_cap int check (weekly_order_cap is null or weekly_order_cap between 1 and 100000);

create table public.shop_margin_floors (
  currency    char(3) primary key references public.currencies (code),
  min_cents   int not null check (min_cents between 0 and 100000000),
  version     int not null default 1,
  updated_at  timestamptz not null default now(),
  updated_by  uuid
);

create table public.shop_economics_log (
  id          bigint generated always as identity primary key,
  field       text not null check (field in ('daily_order_cap', 'weekly_order_cap', 'cap_active', 'margin_floor')),
  currency    char(3),
  old_value   int,
  new_value   int,
  reason      text not null check (char_length(reason) between 1 and 300),
  actor_id    uuid,
  created_at  timestamptz not null default now()
);
create index shop_economics_log_created_idx on public.shop_economics_log (created_at desc);

create trigger shop_margin_floors_no_delete_trg
  before delete on public.shop_margin_floors for each row execute function public.shop_block_change();
create trigger shop_margin_floors_no_truncate_trg
  before truncate on public.shop_margin_floors for each statement execute function public.shop_block_change();
create trigger shop_economics_log_immutable_trg
  before update or delete on public.shop_economics_log for each row execute function public.shop_block_change();
create trigger shop_economics_log_no_truncate_trg
  before truncate on public.shop_economics_log for each statement execute function public.shop_block_change();

alter table public.shop_margin_floors enable row level security;
alter table public.shop_economics_log enable row level security;
create policy "read shop margin floors" on public.shop_margin_floors
  for select to authenticated using (public.has_action('markets.view'));
create policy "read shop economics log" on public.shop_economics_log
  for select to authenticated using (public.has_action('shop.view'));
revoke all on table public.shop_margin_floors from public, anon, authenticated, service_role;
revoke all on table public.shop_economics_log from public, anon, authenticated, service_role;
grant select on table public.shop_margin_floors to authenticated;
grant select on table public.shop_economics_log to authenticated;

insert into public.shop_margin_floors (currency, min_cents)
select 'EUR', 1000
 where exists (select 1 from public.currencies where code = 'EUR')
on conflict (currency) do nothing;

create function public.shop_margin_floor_set(p_currency text, p_cents int, p_reason text, p_version int)
returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  f public.shop_margin_floors;
  v_cur text := upper(btrim(coalesce(p_currency, '')));
  v_reason text := btrim(coalesce(p_reason, ''));
begin
  if not public.has_action('markets.configure') then
    raise exception 'forbidden';
  end if;
  if v_cur !~ '^[A-Z]{3}$' or p_cents is null or p_cents not between 0 and 100000000 then
    raise exception 'setting_invalid';
  end if;
  if v_reason = '' then
    raise exception 'reason_required';
  end if;
  if char_length(v_reason) > 300 then
    raise exception 'setting_invalid';
  end if;
  perform 1 from public.currencies where code = v_cur;
  if not found then
    raise exception 'setting_invalid';
  end if;

  select * into f from public.shop_margin_floors where currency = v_cur for update;
  if not found then
    if p_version is not null then
      raise exception 'version_conflict';
    end if;
    begin
      insert into public.shop_margin_floors (currency, min_cents, updated_by) values (v_cur, p_cents, auth.uid());
    exception
      when unique_violation then
        raise exception 'version_conflict';
    end;
    insert into public.shop_economics_log (field, currency, old_value, new_value, reason, actor_id)
    values ('margin_floor', v_cur, null, p_cents, v_reason, auth.uid());
  else
    if p_version is null or f.version <> p_version then
      raise exception 'version_conflict';
    end if;
    update public.shop_margin_floors
       set min_cents = p_cents, version = version + 1, updated_at = now(), updated_by = auth.uid()
     where currency = v_cur;
    insert into public.shop_economics_log (field, currency, old_value, new_value, reason, actor_id)
    values ('margin_floor', v_cur, f.min_cents, p_cents, v_reason, auth.uid());
  end if;
end $$;

revoke all on function public.shop_margin_floor_set(text, int, text, int) from public, anon, service_role;
grant execute on function public.shop_margin_floor_set(text, int, text, int) to authenticated;

create or replace function public.shop_settings_set(p_patch jsonb, p_version int) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  s public.shop_settings;
  n public.shop_settings;
  allowed text[] := array[
    'max_quantity_per_item', 'max_cart_lines', 'cart_ttl_days', 'checkout_ttl_minutes',
    'weekly_order_cap_default', 'weekly_order_cap_active', 'daily_order_cap', 'weekly_order_cap', 'checkout_retention_days', 'checkout_retention_active',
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
      daily_order_cap = case when p_patch ? 'daily_order_cap'
                             then (p_patch->>'daily_order_cap')::int else daily_order_cap end,
      weekly_order_cap = case when p_patch ? 'weekly_order_cap'
                              then (p_patch->>'weekly_order_cap')::int else weekly_order_cap end,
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

  select * into n from public.shop_settings;
  if n.daily_order_cap is distinct from s.daily_order_cap then
    insert into public.shop_economics_log (field, old_value, new_value, reason, actor_id)
    values ('daily_order_cap', s.daily_order_cap, n.daily_order_cap, 'settings_update', auth.uid());
  end if;
  if n.weekly_order_cap is distinct from s.weekly_order_cap then
    insert into public.shop_economics_log (field, old_value, new_value, reason, actor_id)
    values ('weekly_order_cap', s.weekly_order_cap, n.weekly_order_cap, 'settings_update', auth.uid());
  end if;
  if n.weekly_order_cap_active is distinct from s.weekly_order_cap_active then
    insert into public.shop_economics_log (field, old_value, new_value, reason, actor_id)
    values ('cap_active', s.weekly_order_cap_active::int, n.weekly_order_cap_active::int, 'settings_update', auth.uid());
  end if;
end $$;

revoke all on function public.shop_settings_set(jsonb, int) from public, anon, service_role;
grant execute on function public.shop_settings_set(jsonb, int) to authenticated;
