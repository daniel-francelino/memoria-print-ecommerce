-- Shipping method choice, rollout step 4: order snapshot and send (docs/espacos/shop-shipping-methods.md sections 3, 6 and 7).
--   * orders get the paid checkout's method, price, ETA and options at INSERT (orders_shipping_snapshot, keyed by the checkout idempotency key, requires a checkout in
--     a post-payment-attempt state with the same currency; any other insert gets nulls). orders_shipping_guard (plain BEFORE UPDATE) freezes them; only
--     pod_shipping_method_override (action pod.shipping_override, never auto-assigned) may set shipment_override_*, and every override is kept in order_shipping_overrides.
--   * pod_send_claim with a stored (or overridden) method NEVER re-picks: it uses that method whenever a latest recorded verified quote exists (expired allowed) and records
--     quoted vs charged cents on pod_orders (owner absorbs drift, spec section 7). No quote at all: the claim returns blocked [pod_shipment_method_missing] and leaves a
--     persistent marker on orders (shipment_blocked_reason/at) for the ERP review queue. Orders without a stored method keep the previous auto-pick unchanged.

insert into public.actions (key, module, description, admin_only, requires) values
  ('pod.shipping_override', 'pod', 'Trocar o método de envio de um pedido do site já pago antes do envio à produção', false, '{pod.view,pod.send}')
on conflict (key) do nothing;

alter table public.pod_orders
  add column shipment_quoted_cents bigint,
  add column shipment_charged_cents bigint,
  add column shipment_drift_cents bigint;
grant select (shipment_quoted_cents, shipment_charged_cents, shipment_drift_cents) on public.pod_orders to authenticated;

create table public.order_shipping_overrides (
  id          bigint generated always as identity primary key,
  order_id    uuid not null references public.orders (id) on delete restrict,
  from_method text,
  to_method   text not null check (char_length(to_method) between 1 and 200),
  reason      text not null check (char_length(reason) between 3 and 300),
  actor_id    uuid references public.profiles (id) on delete restrict,
  created_at  timestamptz not null default now()
);
create index order_shipping_overrides_order_idx on public.order_shipping_overrides (order_id, created_at desc);
alter table public.order_shipping_overrides enable row level security;
create policy "read shipping overrides" on public.order_shipping_overrides for select using (public.has_action('pod.view'));
revoke all on public.order_shipping_overrides from public, anon, authenticated, service_role;
grant select on public.order_shipping_overrides to authenticated;

create function public.order_shipping_overrides_immutable() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  raise exception 'forbidden';
end $$;
create trigger order_shipping_overrides_immutable_trg
  before update or delete on public.order_shipping_overrides
  for each row execute function public.order_shipping_overrides_immutable();
create trigger order_shipping_overrides_no_truncate_trg
  before truncate on public.order_shipping_overrides
  for each statement execute function public.order_shipping_overrides_immutable();

create function public.orders_shipping_snapshot() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c public.shop_checkouts;
begin
  new.shipment_method := null;
  new.shipment_price_cents := null;
  new.shipment_eta_min_days := null;
  new.shipment_eta_max_days := null;
  new.shipment_options := null;
  new.shipment_quotes_valid_until := null;
  new.shipment_blocked_reason := null;
  new.shipment_blocked_at := null;
  new.shipment_override_method := null;
  new.shipment_override_reason := null;
  new.shipment_override_by := null;
  new.shipment_override_at := null;
  if new.channel = 'site' and new.idempotency_key ~ '^checkout:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    select * into c from public.shop_checkouts where id = substr(new.idempotency_key, 10)::uuid;
    if found and c.shipment_method is not null and c.currency = new.currency
       and c.state in ('awaiting_payment', 'processing', 'paid', 'review', 'expired')
       and (c.order_id is null or c.order_id = new.id) then
      new.shipment_method := c.shipment_method;
      new.shipment_price_cents := c.shipping_cents;
      new.shipment_eta_min_days := c.shipping_eta_min;
      new.shipment_eta_max_days := c.shipping_eta_max;
      new.shipment_options := c.shipping_options;
      new.shipment_quotes_valid_until := c.shipping_quotes_valid_until;
    end if;
  end if;
  return new;
end $$;

create trigger orders_shipping_snapshot_trg
  before insert on public.orders
  for each row execute function public.orders_shipping_snapshot();

create function public.orders_shipping_guard() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if new.shipment_method is distinct from old.shipment_method
     or new.shipment_price_cents is distinct from old.shipment_price_cents
     or new.shipment_eta_min_days is distinct from old.shipment_eta_min_days
     or new.shipment_eta_max_days is distinct from old.shipment_eta_max_days
     or new.shipment_options is distinct from old.shipment_options
     or new.shipment_quotes_valid_until is distinct from old.shipment_quotes_valid_until then
    raise exception 'order_shipping_immutable';
  end if;
  if (new.shipment_override_method is distinct from old.shipment_override_method
      or new.shipment_override_reason is distinct from old.shipment_override_reason
      or new.shipment_override_by is distinct from old.shipment_override_by
      or new.shipment_override_at is distinct from old.shipment_override_at)
     and coalesce(current_setting('app.order_shipping_override', true), '') <> '1' then
    raise exception 'order_shipping_immutable';
  end if;
  return new;
end $$;

create trigger orders_shipping_guard_trg
  before update on public.orders
  for each row execute function public.orders_shipping_guard();

create function public.pod_order_method_shipping(
  p_order uuid, p_method text, p_provider text, p_env text, p_country text, p_currency text, p_current boolean
) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_cur text;
  v_base text := public.money_base_currency()::text;
  v_variants int;
  v_found int;
  v_sum bigint;
begin
  select count(distinct i.variant_id) into v_variants
    from public.order_items i where i.order_id = p_order and i.quantity - i.quantity_cancelled > 0;
  if v_variants = 0 or p_method is null then
    return null;
  end if;
  v_cur := case when exists (
      select 1
        from (select distinct i.variant_id from public.order_items i
               where i.order_id = p_order and i.quantity - i.quantity_cancelled > 0) it
        cross join lateral public.pod_priced_quotes(it.variant_id, p_country, p_env, p_provider, p_current) q
       where q.shipment_method = p_method and q.currency = p_currency)
    then p_currency else v_base end;
  select count(*), sum(t.ship * t.qty)::bigint into v_found, v_sum
    from (
      select it.qty, q.shipping_cents::bigint as ship
        from (
          select i.variant_id, sum(i.quantity)::bigint as qty
            from public.order_items i
           where i.order_id = p_order and i.quantity - i.quantity_cancelled > 0
           group by i.variant_id
        ) it
        cross join lateral public.pod_priced_quotes(it.variant_id, p_country, p_env, p_provider, p_current) q
       where q.shipment_method = p_method and q.currency = v_cur and q.shipping_cents is not null
    ) t;
  if v_found <> v_variants then
    return null;
  end if;
  return jsonb_build_object('cents', v_sum, 'currency', v_cur);
end $$;

create function public.pod_shipping_method_override(p_order uuid, p_method text, p_reason text, p_version int) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  o public.orders;
  v_method text := nullif(btrim(coalesce(p_method, '')), '');
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_provider text;
  v_env text;
  v_country text;
begin
  if not public.has_action('pod.shipping_override') then
    raise exception 'forbidden';
  end if;
  if p_version is null then
    raise exception 'setting_invalid';
  end if;
  if v_method is null or char_length(v_method) > 200 or v_method ~ '[[:cntrl:]]' then
    raise exception 'shipping_method_invalid';
  end if;
  if v_reason is null or char_length(v_reason) < 3 or char_length(v_reason) > 300 then
    raise exception 'pod_send_reason_required';
  end if;
  select * into o from public.orders where id = p_order for update;
  if not found then
    raise exception 'pod_order_invalid';
  end if;
  if o.version <> p_version then
    raise exception 'version_conflict';
  end if;
  if o.channel <> 'site' or o.shipment_method is null or o.status in ('cancelled', 'completed')
     or not public.pod_order_paid(p_order) then
    raise exception 'pod_order_invalid';
  end if;
  if exists (
       select 1 from public.pod_orders po
        where po.order_id = p_order and po.state not in ('superseded', 'canceled')) then
    raise exception 'pod_order_invalid';
  end if;
  select l.provider into v_provider
    from public.order_items i
    join public.pod_variant_links l on l.variant_id = i.variant_id and l.status = 'verified'
   where i.order_id = p_order and i.quantity - i.quantity_cancelled > 0
   order by i.line_no limit 1;
  if v_provider is null then
    raise exception 'pod_order_invalid';
  end if;
  select pp.environment into v_env from public.pod_providers pp where pp.code = v_provider and pp.active;
  if not found then
    raise exception 'pod_provider_inactive';
  end if;
  v_country := upper(btrim(coalesce(o.delivery_address ->> 'country', '')));
  if public.pod_order_method_shipping(p_order, v_method, v_provider, v_env, v_country, o.currency::text, true) is null then
    raise exception 'shipping_method_unavailable';
  end if;
  insert into public.order_shipping_overrides (order_id, from_method, to_method, reason, actor_id)
  values (p_order, coalesce(o.shipment_override_method, o.shipment_method), v_method, v_reason, auth.uid());
  perform set_config('app.order_shipping_override', '1', true);
  update public.orders
     set shipment_override_method = v_method, shipment_override_reason = v_reason,
         shipment_override_by = auth.uid(), shipment_override_at = now(),
         shipment_blocked_reason = null, shipment_blocked_at = null,
         version = version + 1, updated_at = now()
   where id = p_order;
  perform set_config('app.order_shipping_override', '', true);
end $$;

create or replace function public.pod_send_claim(
  p_order uuid, p_actor uuid, p_manual boolean default false, p_reason text default null
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_lease constant interval := interval '10 minutes';
  v_manual boolean := coalesce(p_manual, false);
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  o public.orders;
  v_live public.pod_orders;
  v_prev public.pod_orders;
  v_resend boolean := coalesce(current_setting('app.pod_resend', true), '') = '1';
  v_attempt int;
  v_pod public.pod_orders;
  v_blockers text[];
  v_provider text;
  v_env text;
  v_country text;
  v_addr jsonb;
  v_email text;
  v_phone text;
  v_phone_c text;
  v_name text;
  v_method text;
  v_ship jsonb;
  v_item public.order_items;
  v_link public.pod_variant_links;
  v_file public.print_files;
  v_stored text;
  v_quote jsonb;
  v_q_cents bigint;
begin
  if p_order is null or p_actor is null
     or not exists (select 1 from public.profiles pr where pr.id = p_actor and pr.status = 'approved') then
    raise exception 'pod_send_actor_invalid';
  end if;
  if v_manual then
    if v_reason is null or char_length(v_reason) < 3 or char_length(v_reason) > 300 then
      raise exception 'pod_send_reason_required';
    end if;
    if not exists (
         select 1 from public.profiles pr
           join public.roles r on r.id = pr.role_id
          where pr.id = p_actor and pr.status = 'approved'
            and ((r.key = 'admin' and r.is_system)
                 or exists (select 1 from public.role_actions ra where ra.role_id = r.id and ra.action_key = 'pod.send'))) then
      raise exception 'pod_send_actor_invalid';
    end if;
  else
    v_reason := null;
  end if;

  select * into o from public.orders where id = p_order for no key update;
  if not found then
    raise exception 'pod_order_invalid';
  end if;

  select * into v_live from public.pod_orders
   where order_id = p_order and state not in ('superseded', 'canceled') for update;
  if found and v_live.state = 'submitting' then
    if v_live.lease_expires_at > now() then
      return jsonb_build_object('status', 'in_progress', 'pod_order_id', v_live.id, 'reference_id', v_live.reference_id);
    end if;
    update public.pod_orders set lease_expires_at = now() + c_lease where id = v_live.id;
    return jsonb_build_object('status', 'resume') || public.pod_send_payload(v_live.id);
  end if;
  if not found then
    select * into v_prev from public.pod_orders where order_id = p_order order by attempt_no desc limit 1;
    if found and not (v_resend and v_prev.state = 'superseded') then
      return jsonb_build_object('status', 'blocked', 'blockers', jsonb_build_array('already_sent'));
    end if;
  end if;

  v_blockers := public.pod_send_gate(p_order, v_manual, v_reason);
  if cardinality(v_blockers) > 0 then
    return jsonb_build_object('status', 'blocked', 'blockers', to_jsonb(v_blockers));
  end if;

  select l.provider into v_provider
    from public.order_items i
    join public.pod_variant_links l on l.variant_id = i.variant_id and l.status = 'verified'
   where i.order_id = p_order and i.quantity - i.quantity_cancelled > 0
   order by i.line_no limit 1;
  if v_provider is null then
    raise exception 'pod_order_invalid';
  end if;
  select pp.environment into v_env from public.pod_providers pp where pp.code = v_provider and pp.active;
  if not found then
    raise exception 'pod_provider_inactive';
  end if;

  v_addr := case when jsonb_typeof(o.delivery_address) = 'object' then o.delivery_address else '{}'::jsonb end;
  v_country := upper(btrim(coalesce(v_addr ->> 'country', '')));
  select c.customer_email, c.customer_phone into v_email, v_phone
    from public.shop_checkouts c where c.order_id = p_order order by c.created_at desc limit 1;
  if v_email is null and o.customer_id is not null then
    select cu.email, cu.phone into v_email, v_phone_c from public.customers cu where cu.id = o.customer_id;
    v_phone := coalesce(nullif(btrim(coalesce(v_phone, '')), ''), v_phone_c);
  end if;
  v_email := nullif(btrim(coalesce(v_email, '')), '');
  v_name := nullif(btrim(coalesce(v_addr ->> 'recipient', v_addr ->> 'name', '')), '');
  if v_email is null or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+$' or char_length(v_email) > 254
     or v_name is null
     or nullif(btrim(coalesce(v_addr ->> 'line1', '')), '') is null
     or nullif(btrim(coalesce(v_addr ->> 'city', '')), '') is null
     or nullif(btrim(coalesce(v_addr ->> 'postalCode', '')), '') is null
     or v_country !~ '^[A-Z]{2}$' then
    raise exception 'pod_recipient_invalid';
  end if;
  v_ship := jsonb_strip_nulls(jsonb_build_object(
    'name', v_name,
    'email', v_email,
    'phone', nullif(btrim(coalesce(v_phone, '')), ''),
    'line1', btrim(v_addr ->> 'line1'),
    'line2', nullif(btrim(coalesce(v_addr ->> 'line2', '')), ''),
    'city', btrim(v_addr ->> 'city'),
    'region', nullif(btrim(coalesce(v_addr ->> 'region', '')), ''),
    'postalCode', btrim(v_addr ->> 'postalCode'),
    'country', v_country));

  v_stored := coalesce(o.shipment_override_method, o.shipment_method);
  if v_stored is not null then
    v_quote := public.pod_order_method_shipping(p_order, v_stored, v_provider, v_env, v_country, o.currency::text, false);
    if v_quote is null then
      update public.orders
         set shipment_blocked_reason = 'pod_shipment_method_missing', shipment_blocked_at = now()
       where id = p_order and shipment_blocked_reason is distinct from 'pod_shipment_method_missing';
      return jsonb_build_object('status', 'blocked', 'blockers', jsonb_build_array('pod_shipment_method_missing'));
    end if;
    v_method := v_stored;
    if v_quote->>'currency' = o.currency::text then
      v_q_cents := (v_quote->>'cents')::bigint;
    end if;
    if o.shipment_blocked_reason is not null then
      update public.orders set shipment_blocked_reason = null, shipment_blocked_at = null where id = p_order;
    end if;
  else
    with lines as (
      select distinct i.variant_id from public.order_items i
       where i.order_id = p_order and i.quantity - i.quantity_cancelled > 0
    ), latest as (
      select distinct on (q.variant_id, q.shipment_method) q.variant_id, q.shipment_method, q.shipping_cents
        from public.pod_cost_quotes q
        join lines l on l.variant_id = q.variant_id
        join public.pod_variant_links lk on lk.id = q.link_id and lk.status = 'verified' and lk.product_uid = q.product_uid
       where q.provider = v_provider and q.environment = v_env and q.country_code = v_country
         and q.currency = o.currency and q.quoted_at > now() - interval '7 days'
         and q.shipment_method is not null
       order by q.variant_id, q.shipment_method, q.quoted_at desc, q.id desc
    )
    select t.shipment_method into v_method
      from latest t
     group by t.shipment_method
    having count(*) = (select count(*) from lines)
     order by sum(coalesce(t.shipping_cents, 2147483647)::bigint), t.shipment_method
     limit 1;
  end if;
  if v_method is null then
    raise exception 'pod_shipment_method_missing';
  end if;

  v_attempt := coalesce(v_prev.attempt_no, 0) + 1;
  insert into public.pod_orders
    (order_id, provider, attempt_no, reference_id, ship_to, shipment_method, currency, sent_by, manual_send, manual_reason,
     confirmed_previous_failed_by, confirmed_previous_failed_at, resend_searched_reference, resend_searched_at,
     shipment_quoted_cents, shipment_charged_cents, shipment_drift_cents)
  values (p_order, v_provider, v_attempt, o.number || case when v_attempt = 1 then '' else '-R' || v_attempt end, v_ship,
          v_method, o.currency, p_actor, v_manual, v_reason,
          case when v_attempt > 1 then p_actor end, case when v_attempt > 1 then now() end,
          case when v_attempt > 1 then v_prev.reference_id end,
          case when v_attempt > 1 then coalesce(nullif(current_setting('app.pod_resend_searched_at', true), '')::timestamptz, now()) end,
          v_q_cents, case when v_q_cents is not null then o.shipment_price_cents end,
          case when v_q_cents is not null and o.shipment_price_cents is not null then v_q_cents - o.shipment_price_cents end)
  returning * into v_pod;

  for v_item in
    select * from public.order_items where order_id = p_order and quantity - quantity_cancelled > 0 order by line_no
  loop
    select * into v_link from public.pod_variant_links
     where variant_id = v_item.variant_id and provider = v_provider and status = 'verified';
    select f.* into v_file from public.print_files f
     where f.link_id = v_link.id and f.variant_id = v_item.variant_id and f.status = 'ready'
       and case when v_item.art_approval or v_item.offer = 'custom'
             then exists (select 1 from public.order_attachments oa where oa.id = f.order_attachment_id and oa.order_id = p_order)
             else f.order_attachment_id is null
                  or exists (select 1 from public.order_attachments oa where oa.id = f.order_attachment_id and oa.order_id = p_order)
           end
     order by (f.order_attachment_id is not null) desc, f.created_at desc, f.id
     limit 1;
    if not found then
      raise exception 'pod_item_invalid';
    end if;
    insert into public.pod_order_items
      (pod_order_id, order_id, order_item_id, item_reference, product_uid, quantity, print_file_id)
    values (v_pod.id, p_order, v_item.id, v_pod.reference_id || '-' || v_item.line_no, v_link.product_uid,
            v_item.quantity - v_item.quantity_cancelled, v_file.id);
  end loop;

  update public.pod_orders set state = 'submitting', lease_expires_at = now() + c_lease where id = v_pod.id;
  return jsonb_build_object('status', 'claimed') || public.pod_send_payload(v_pod.id);
end $$;

revoke all on function public.orders_shipping_snapshot() from public, anon, authenticated, service_role;
revoke all on function public.orders_shipping_guard() from public, anon, authenticated, service_role;
revoke all on function public.order_shipping_overrides_immutable() from public, anon, authenticated, service_role;
revoke all on function public.pod_order_method_shipping(uuid, text, text, text, text, text, boolean) from public, anon, authenticated, service_role;
revoke all on function public.pod_shipping_method_override(uuid, text, text, int) from public, anon;
grant execute on function public.pod_shipping_method_override(uuid, text, text, int) to authenticated;
revoke all on function public.pod_send_claim(uuid, uuid, boolean, text) from public, anon, authenticated, service_role;
grant execute on function public.pod_send_claim(uuid, uuid, boolean, text) to service_role;
