-- L51 (Phase 6, T6.1 + T6.2): weekly order cap in the public quote and an audited store pause. Existing migrations are untouched. Nothing here is executed against a database yet.
--   * The cap itself is already enforced by shop_checkout_begin (L31): under pg_advisory_xact_lock('shop_cap:' || market) it counts processing/paid/review
--     checkouts and open unexpired ones of the last 7 days against markets.weekly_order_cap (or shop_settings.weekly_order_cap_default) and answers
--     { status: cap_reached } without an error. The lock is held to the end of the transaction, so two simultaneous begins on one market are serialized
--     and can never exceed the cap. That body is not redefined here.
--   * shop_market_cap_reached(market) is the read-only form of the same count (internal). shop_quote now adds the public blocker cap_reached (status stays
--     blocked, prices and payment methods are hidden) so the cart can say so before checkout. The quote takes no lock; begin stays the authority.
--   * Pausing one market keeps using market_set_state (shop.manage may pause, resuming needs markets.switch; every change lands in market_state_log with a reason).
--     A paused market answers market_not_open to quote, cart and begin; paid orders and the manual send (L43 market_paused gate) are untouched.
--   * shop_store_pause_set(paused, reason, version): shop.manage only, version-locked (version required), reason required, one immutable row per change in shop_pause_log.
--     shop_settings_set no longer accepts store_paused (create or replace of the L34 body; all other keys unchanged), so the pause is always audited.
-- Error codes: cap_reached (public quote blocker, not an exception). Reused: forbidden, reason_required, setting_invalid, version_conflict.

create table public.shop_pause_log (
  id          bigint generated always as identity primary key,
  paused      boolean not null,
  reason      text not null check (char_length(reason) between 1 and 300),
  actor_id    uuid,
  created_at  timestamptz not null default now()
);
create index shop_pause_log_created_idx on public.shop_pause_log (created_at desc);

create trigger shop_pause_log_immutable_trg
  before update or delete on public.shop_pause_log for each row execute function public.shop_block_change();
create trigger shop_pause_log_no_truncate_trg
  before truncate on public.shop_pause_log for each statement execute function public.shop_block_change();

alter table public.shop_pause_log enable row level security;
create policy "read shop pause log" on public.shop_pause_log for select to authenticated using (public.has_action('shop.view'));
revoke all on table public.shop_pause_log from public, anon, authenticated, service_role;
grant select on table public.shop_pause_log to authenticated;

create function public.shop_store_pause_set(p_paused boolean, p_reason text, p_version int) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  s public.shop_settings;
  v_reason text := btrim(coalesce(p_reason, ''));
begin
  if not public.has_action('shop.manage') then
    raise exception 'forbidden';
  end if;
  if p_paused is null or p_version is null then
    raise exception 'setting_invalid';
  end if;
  if v_reason = '' then
    raise exception 'reason_required';
  end if;
  if char_length(v_reason) > 300 then
    raise exception 'setting_invalid';
  end if;

  select * into s from public.shop_settings for update;
  if s.version <> p_version then
    raise exception 'version_conflict';
  end if;
  if s.store_paused = p_paused then
    raise exception 'setting_invalid';
  end if;

  update public.shop_settings
     set store_paused = p_paused, version = version + 1, updated_at = now(), updated_by = auth.uid();
  insert into public.shop_pause_log (paused, reason, actor_id) values (p_paused, v_reason, auth.uid());
end $$;

create function public.shop_market_cap_reached(p_market uuid) returns boolean
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  c_week constant interval := interval '7 days';
  m public.markets;
  s public.shop_settings;
  v_cap int;
  v_count int;
begin
  select * into s from public.shop_settings;
  if not s.weekly_order_cap_active then
    return false;
  end if;
  select * into m from public.markets where id = p_market;
  if not found then
    return false;
  end if;
  v_cap := coalesce(m.weekly_order_cap, s.weekly_order_cap_default);
  select count(*) into v_count from public.shop_checkouts k
   where k.market_id = m.id and k.created_at >= now() - c_week
     and (k.state in ('processing', 'paid', 'review')
          or (k.state in ('created', 'awaiting_payment') and k.expires_at > now()));
  return v_count >= v_cap;
end $$;

create or replace function public.shop_quote(p_market uuid, p_country text, p_region text, p_lines jsonb)
returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp set statement_timeout = '2s' as $$
declare
  c jsonb := public.shop_quote_calc(p_market, p_country, p_region, p_lines);
  r record;
  v_ok boolean := c->>'status' = 'ok';
  v_capped boolean := false;
  v_blockers text[] := '{}'::text[];
  v_lines jsonb := '[]'::jsonb;
  v_status text;
  v_line_ok boolean;
begin
  if v_ok and public.shop_market_cap_reached(p_market) then
    v_capped := true;
    v_ok := false;
  end if;
  for r in
    select t.b from jsonb_array_elements_text(c->'blockers') with ordinality as t(b, ord) order by t.ord
  loop
    v_blockers := public.shop_quote_blocker_add(v_blockers, public.shop_quote_public_code(r.b));
  end loop;
  if v_capped then
    v_blockers := public.shop_quote_blocker_add(v_blockers, 'cap_reached');
  end if;
  for r in
    select t.e from jsonb_array_elements(c->'lines') with ordinality as t(e, ord) order by t.ord
  loop
    v_status := r.e->>'status';
    v_line_ok := v_status = 'ok' and not v_capped;
    if v_status not in ('ok', 'not_evaluated') then
      v_status := public.shop_quote_public_code(v_status);
    end if;
    v_lines := v_lines || jsonb_build_array(jsonb_build_object(
      'variantId', r.e->'variantId',
      'quantity', r.e->'quantity',
      'unitPriceCents', case when v_line_ok then r.e->'unitPriceCents' else 'null'::jsonb end,
      'lineTotalCents', case when v_line_ok then r.e->'lineTotalCents' else 'null'::jsonb end,
      'status', v_status
    ));
  end loop;
  return jsonb_build_object(
    'status', case when v_capped then to_jsonb('blocked'::text) else c->'status' end,
    'blockers', to_jsonb(v_blockers),
    'maxQuantityPerItem', c->'maxQuantityPerItem',
    'currency', c->'currency',
    'lines', v_lines,
    'subtotalCents', case when v_ok then c->'subtotalCents' else 'null'::jsonb end,
    'shippingStatus', case when v_ok then c->'shippingStatus' else to_jsonb('unavailable'::text) end,
    'shippingCents', case when v_ok then c->'shippingCents' else 'null'::jsonb end,
    'tax', c->'tax',
    'totalCents', case when v_ok then c->'totalCents' else 'null'::jsonb end,
    'paymentMethods', case when v_ok then c->'paymentMethods' else '[]'::jsonb end,
    'quotedAt', c->'quotedAt'
  );
end $$;

create or replace function public.shop_settings_set(p_patch jsonb, p_version int) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  s public.shop_settings;
  allowed text[] := array[
    'max_quantity_per_item', 'max_cart_lines', 'cart_ttl_days', 'checkout_ttl_minutes',
    'weekly_order_cap_default', 'weekly_order_cap_active', 'checkout_retention_days', 'checkout_retention_active',
    'pii_retention_days', 'pod_auto_send',
    'tracking_code_ttl_minutes', 'tracking_max_attempts', 'tracking_max_failures_per_day'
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
revoke all on function public.shop_market_cap_reached(uuid) from public, anon, authenticated, service_role;
revoke all on function public.shop_store_pause_set(boolean, text, int) from public, anon, service_role;
grant execute on function public.shop_store_pause_set(boolean, text, int) to authenticated;
revoke all on function public.shop_quote(uuid, text, text, jsonb) from public;
grant execute on function public.shop_quote(uuid, text, text, jsonb) to anon, authenticated;
