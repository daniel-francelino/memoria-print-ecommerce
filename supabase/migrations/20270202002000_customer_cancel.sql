-- S5 / P8 customer cancellation up to the safe boundary. Feature switch: shop_settings.customer_cancellation_enabled (default false, 20270202001900).
-- Nothing here is executed against a database yet. Existing migrations are untouched; payments rows are never updated or deleted.
--   * customer_cancel_eligible(order): internal. Order open (confirmed/in_progress/ready), no line is custom or needs art approval, nothing shipped,
--     every pod_orders row is still 'pending', fully paid by exactly one gateway receipt (received = due = receipt, no refund movement, no live or
--     succeeded refund, no dispute, no open money exception). Full refund only.
--   * customer_order_cancel_state(token, number): service_role. { status:'ok', eligible, refund_state none|pending|succeeded|failed (latest customer-cancel refund of the owner's order; no ids or amounts) } ; unknown/foreign/ineligible/setting OFF all answer eligible=false.
--   * customer_cancel_prepare(token, number): service_role. Resolves the order only for the verified e-mail owner, rechecks the setting and
--     the eligibility UNDER LOCKS, lowers the due to 0 (DI-31: due drops before the money leaves, same transaction) and creates the payment_refunds row
--     'requested' (key refund:customer_cancel:<order>:<n>, requested_by null). A repeat while that refund is live returns the same row (replay).
--     Answers { status:'not_eligible' } for every refusal, never a distinguishing code.
--   * Lock used for the cancel vs Gelato send race: orders row FOR UPDATE (order_lock), then receivables row FOR UPDATE. pod_send_claim takes the
--     orders row FOR NO KEY UPDATE first, which conflicts, so exactly one wins: if the send claims first the pod_orders row is past 'pending' and prepare
--     answers not_eligible; if prepare commits first the live refund (refund_pending) and the lowered due (no_payment) are hard send blockers.
--   * payment_refunds trigger customer_cancel_refund_settled: on 'succeeded' cancels the order (like cancel_order), cancels pending pod_orders, logs and enqueues
--     the customer notice (template order_cancelled, shop_email_enqueue); on 'failed'/'canceled' restores the due and logs, the order stays open.
--     Staff actions during a live refund: failed/canceled on a cancelled or completed order does NOT restore the due, it opens an unknown_event exception
--     (details.tag customer_cancel) so the refund owed stays visible; succeeded with a shipment in transit or on a completed order opens the same exception
--     and leaves the order as is; succeeded with delivered goods completes the order (remainder cancelled, like cancel_order), opens the exception and sends no notice.
--     Lock order: prepare takes order then receivable; payment_refund_settle (20270202003200) takes the order first for these keys, so the trigger order lock is a re-entry.
-- No new error codes: refusals are returned as data.

create function public.customer_cancel_eligible(p_order uuid) returns boolean
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  o public.orders;
  r public.receivables;
  v_due bigint;
  v_received bigint;
  v_receipts int;
  orig public.payments;
begin
  select * into o from public.orders where id = p_order;
  if not found or o.status <> all (array['confirmed', 'in_progress', 'ready']) then
    return false;
  end if;
  if exists (select 1 from public.order_items i
              where i.order_id = o.id
                and (i.offer = 'custom' or i.art_approval or i.quantity_shipped > 0 or i.quantity_delivered > 0)) then
    return false;
  end if;
  if exists (select 1 from public.pod_orders p where p.order_id = o.id and p.state <> 'pending') then
    return false;
  end if;
  select * into r from public.receivables where order_id = o.id;
  if not found or r.currency <> o.currency then
    return false;
  end if;
  v_due := public.receivable_due(r.id);
  v_received := public.receivable_received(r.id);
  if v_due <= 0 or v_received <> v_due then
    return false;
  end if;
  select count(*) into v_receipts from public.payments g
   where g.receivable_id = r.id and g.kind = 'receipt'
     and not exists (select 1 from public.payments z where z.kind = 'reversal' and z.original_id = g.id);
  select * into orig from public.payments g
   where g.receivable_id = r.id and g.kind = 'receipt' and g.source = 'gateway'
     and not exists (select 1 from public.payments z where z.kind = 'reversal' and z.original_id = g.id)
   order by g.recorded_at, g.id limit 1;
  if not found or v_receipts <> 1 or orig.amount_cents <> v_due or orig.currency <> o.currency then
    return false;
  end if;
  if exists (select 1 from public.payments x where x.receivable_id = r.id and x.kind in ('refund', 'reversal'))
     or exists (select 1 from public.payment_refunds f
                 where f.receivable_id = r.id and f.state in ('requested', 'pending', 'succeeded'))
     or exists (select 1 from public.payment_disputes d
                 join public.payments p on p.id = d.payment_id
                where p.receivable_id = r.id and d.state in ('needs_response', 'under_review', 'lost'))
     or public.payment_receivable_money_open(r.id) then
    return false;
  end if;
  return true;
end $$;

create function public.customer_cancel_order_of(p_token_hash bytea, p_number text) returns uuid
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_account uuid := public.customer_session_account(p_token_hash);
  v_ref text := upper(btrim(coalesce(p_number, '')));
  v_email text;
  v_order uuid;
begin
  if v_account is null or char_length(v_ref) not between 1 and 40 then
    return null;
  end if;
  select email_norm into v_email from public.customer_accounts where id = v_account;
  select o.id into v_order from public.orders o
   where o.number = v_ref
     and exists (select 1 from public.shop_checkouts c where c.order_id = o.id and lower(c.customer_email) = v_email)
   limit 1;
  return v_order;
end $$;

create function public.customer_order_cancel_state(p_token_hash bytea, p_number text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_order uuid := public.customer_cancel_order_of(p_token_hash, p_number);
  v_on boolean;
  v_state text;
  v_refund text := 'none';
begin
  select customer_cancellation_enabled into v_on from public.shop_settings;
  if coalesce(v_on, false) and v_order is not null then
    select f.state into v_state from public.payment_refunds f
     where f.idempotency_key ~ ('^refund:customer_cancel:' || v_order::text || ':[0-9]+$')
     order by f.created_at desc, f.id desc limit 1;
    v_refund := case
      when v_state in ('requested', 'pending') then 'pending'
      when v_state = 'succeeded' then 'succeeded'
      when v_state in ('failed', 'canceled') then 'failed'
      else 'none' end;
  end if;
  return jsonb_build_object('status', 'ok',
    'eligible', coalesce(v_on, false) and v_order is not null and public.customer_cancel_eligible(v_order),
    'refund_state', v_refund);
end $$;

create function public.customer_cancel_prepare(p_token_hash bytea, p_number text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_refused constant jsonb := jsonb_build_object('status', 'not_eligible');
  v_order uuid := public.customer_cancel_order_of(p_token_hash, p_number);
  v_on boolean;
  v_prefix text;
  v_n int;
  o public.orders;
  r public.receivables;
  f public.payment_refunds;
  orig public.payments;
begin
  select customer_cancellation_enabled into v_on from public.shop_settings;
  if not coalesce(v_on, false) or v_order is null then
    return c_refused;
  end if;
  o := public.order_lock(v_order, null);
  select * into r from public.receivables where order_id = o.id for update;
  if not found then
    return c_refused;
  end if;
  v_prefix := 'refund:customer_cancel:' || o.id::text || ':';
  select * into f from public.payment_refunds
   where receivable_id = r.id and idempotency_key ~ ('^' || v_prefix || '[0-9]+$') and state in ('requested', 'pending')
   order by created_at desc, id desc limit 1;
  if found then
    return jsonb_build_object('status', 'ok', 'replay', true, 'refund', public.payment_refund_json(f));
  end if;
  if not public.customer_cancel_eligible(o.id) then
    return c_refused;
  end if;
  select * into orig from public.payments g
   where g.receivable_id = r.id and g.kind = 'receipt' and g.source = 'gateway'
     and not exists (select 1 from public.payments z where z.kind = 'reversal' and z.original_id = g.id)
   order by g.recorded_at, g.id limit 1;
  select count(*) + 1 into v_n from public.payment_refunds where idempotency_key ~ ('^' || v_prefix || '[0-9]+$');

  perform public.receivable_set_due(r.id, 0, 'Cancelamento pelo cliente ' || o.number, 'customer_cancel', o.id);
  insert into public.payment_refunds
    (receivable_id, original_payment_id, provider, amount_cents, currency, reason, requested_by, idempotency_key)
  values (r.id, orig.id, orig.provider, orig.amount_cents, orig.currency, 'Cancelamento pelo cliente ' || o.number,
          null, v_prefix || v_n::text)
  returning * into f;
  insert into public.order_status_log (order_id, action, from_status, to_status, reason, actor_id)
  values (o.id, 'customer_cancel_requested', o.status, o.status, left(v_prefix || v_n::text, 300), null);
  return jsonb_build_object('status', 'ok', 'replay', false, 'refund', public.payment_refund_json(f));
end $$;

create function public.customer_cancel_refund_settled() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_key constant text := '^refund:customer_cancel:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}):[0-9]+$';
  c_tag constant text := 'customer_cancel';
  v_text text := (regexp_match(new.idempotency_key, c_key))[1];
  o public.orders;
  line public.order_items;
  v_email text;
  v_locale text;
  v_delivered int;
  v_transit boolean;
  v_final text;
begin
  if v_text is null or new.state is not distinct from old.state then
    return new;
  end if;
  select * into o from public.orders where id = v_text::uuid for update;
  if not found then
    return new;
  end if;
  if new.state in ('failed', 'canceled') then
    if o.status in ('cancelled', 'completed') then
      perform public.payment_exception_open('unknown_event', null, null,
        'customer_cancel_refund_' || new.state || ':' || new.id,
        jsonb_build_object('reason', 'customer_cancel_refund_' || new.state || '_order_closed', 'tag', c_tag,
                           'refund_id', new.id, 'receivable_id', new.receivable_id, 'order_id', o.id,
                           'order_status', o.status, 'amount_cents', new.amount_cents));
      insert into public.order_status_log (order_id, action, from_status, to_status, reason, actor_id)
      values (o.id, 'customer_cancel_refund_' || new.state, o.status, o.status, left(new.idempotency_key, 300), null);
      return new;
    end if;
    begin
      perform public.receivable_set_due(new.receivable_id, public.receivable_due(new.receivable_id) + new.amount_cents,
        'Cancelamento pelo cliente não reembolsado ' || o.number, 'customer_cancel', o.id);
      insert into public.order_status_log (order_id, action, from_status, to_status, reason, actor_id)
      values (o.id, 'customer_cancel_refund_' || new.state, o.status, o.status, left(new.idempotency_key, 300), null);
    exception when others then
      perform public.payment_exception_open('unknown_event', null, null, 'customer_cancel_due:' || new.id,
        jsonb_build_object('reason', 'customer_cancel_due_not_restored', 'tag', c_tag, 'refund_id', new.id,
                           'receivable_id', new.receivable_id, 'order_id', o.id, 'error', left(sqlerrm, 200)));
    end;
    return new;
  end if;
  if new.state <> 'succeeded' or o.status = 'cancelled' then
    return new;
  end if;
  select coalesce(sum(quantity_delivered), 0), coalesce(bool_or(quantity_shipped > quantity_delivered), false)
    into v_delivered, v_transit from public.order_items where order_id = o.id;
  if o.status = 'completed' or v_transit then
    perform public.payment_exception_open('unknown_event', null, null, 'customer_cancel_refund_succeeded:' || new.id,
      jsonb_build_object('reason', case when v_transit then 'customer_cancel_refund_succeeded_in_transit'
                                        else 'customer_cancel_refund_succeeded_order_completed' end,
                         'tag', c_tag, 'refund_id', new.id, 'receivable_id', new.receivable_id, 'order_id', o.id,
                         'order_status', o.status, 'amount_cents', new.amount_cents));
    insert into public.order_status_log (order_id, action, from_status, to_status, reason, actor_id)
    values (o.id, 'customer_cancel_refund_succeeded', o.status, o.status, left(new.idempotency_key, 300), null);
    return new;
  end if;
  v_final := case when v_delivered = 0 then 'cancelled' else 'completed' end;
  for line in select * from public.order_items where order_id = o.id loop
    perform public.stock_release('order', line.id);
  end loop;
  update public.order_items
     set quantity_cancelled = quantity - quantity_delivered, quantity_prepared = quantity_delivered,
         quantity_shipped = quantity_delivered
   where order_id = o.id;
  update public.pod_orders set state = 'canceled' where order_id = o.id and state = 'pending';
  update public.orders
     set status = v_final, cancel_reason = 'Cancelamento pelo cliente', cancelled_at = now(),
         completed_at = case when v_final = 'completed' then now() else completed_at end,
         version = version + 1, updated_at = now(), updated_by = null
   where id = o.id;
  insert into public.order_status_log (order_id, action, from_status, to_status, reason, actor_id)
  values (o.id, case when v_final = 'cancelled' then 'cancelled' else 'remainder_cancelled' end, o.status, v_final,
          'customer_cancel', null);
  if v_final = 'completed' then
    perform public.payment_exception_open('unknown_event', null, null, 'customer_cancel_refund_succeeded:' || new.id,
      jsonb_build_object('reason', 'customer_cancel_refund_succeeded_with_delivery', 'tag', c_tag, 'refund_id', new.id,
                         'receivable_id', new.receivable_id, 'order_id', o.id, 'amount_cents', new.amount_cents));
    return new;
  end if;
  select lower(btrim(c.customer_email)), coalesce(nullif(c.locale, ''), 'pt') into v_email, v_locale
    from public.shop_checkouts c where c.order_id = o.id order by c.created_at desc limit 1;
  if v_email ~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' and char_length(v_email) <= 254 then
    perform public.shop_email_enqueue('order_cancelled:' || o.id::text, jsonb_build_object(
      'template', 'order_cancelled', 'to', v_email, 'locale', v_locale, 'orderNumber', o.number));
  end if;
  return new;
end $$;

create trigger payment_refunds_customer_cancel_settled_trg
  after update of state on public.payment_refunds for each row execute function public.customer_cancel_refund_settled();

revoke all on function public.customer_cancel_eligible(uuid) from public, anon, authenticated, service_role;
revoke all on function public.customer_cancel_order_of(bytea, text) from public, anon, authenticated, service_role;
revoke all on function public.customer_cancel_refund_settled() from public, anon, authenticated, service_role;
revoke all on function public.customer_order_cancel_state(bytea, text) from public, anon, authenticated;
revoke all on function public.customer_cancel_prepare(bytea, text) from public, anon, authenticated;
grant execute on function public.customer_order_cancel_state(bytea, text) to service_role;
grant execute on function public.customer_cancel_prepare(bytea, text) to service_role;
