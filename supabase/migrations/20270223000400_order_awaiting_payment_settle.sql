create or replace function public.shop_checkout_settle(p_checkout uuid, p_session uuid, p_facts jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_uuid constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  c_kinds constant text[] := array['amount_mismatch', 'currency_mismatch', 'settle_failed'];
  c public.shop_checkouts;
  s public.payment_sessions;
  sib public.payment_sessions;
  o public.orders;
  v_ref text;
  v_key text;
  v_amount bigint;
  v_currency text;
  v_method text;
  v_detail jsonb;
  v_event uuid;
  v_phone text;
  v_source uuid;
  v_customer uuid;
  v_items jsonb;
  v_charges jsonb := '[]'::jsonb;
  v_payload jsonb;
  v_order uuid;
  v_receivable uuid;
  v_payment uuid;
  v_total bigint;
  v_receipts bigint;
  v_market text;
  v_paused boolean;
  v_late boolean;
  v_expired jsonb := '[]'::jsonb;
  v_reason text;
  v_sqlstate text;
  v_kind text;
  v_k text;
  v_details jsonb;
  v_answer jsonb;
  v_stored text;
  v_opened boolean := true;
begin
  if p_checkout is null or p_session is null or jsonb_typeof(p_facts) is distinct from 'object' then
    raise exception 'settle_facts_invalid';
  end if;
  select * into c from public.shop_checkouts where id = p_checkout for update;
  if not found then
    raise exception 'checkout_not_found';
  end if;
  select * into s from public.payment_sessions
   where id = p_session and kind = 'checkout' and checkout_id = c.id for update;
  if not found then
    raise exception 'gateway_record_invalid';
  end if;

  v_ref := nullif(btrim(coalesce(p_facts ->> 'paymentRef', '')), '');
  v_key := case when v_ref is not null then s.provider || ':' || v_ref else 'checkout:' || c.id::text end;
  v_amount := case when (p_facts ->> 'amountCents') ~ '^[0-9]{1,15}$' then (p_facts ->> 'amountCents')::bigint end;
  v_currency := upper(btrim(coalesce(p_facts ->> 'currency', '')));
  v_event := case when (p_facts ->> 'eventId') ~* c_uuid then (p_facts ->> 'eventId')::uuid end;
  v_method := coalesce(nullif(btrim(p_facts ->> 'method'), ''), 'card');
  v_method := case when v_method in ('mbway', 'transfer', 'card', 'other') then v_method else 'other' end;
  v_detail := public.payments_method_detail_sanitize(p_facts -> 'methodDetail');
  v_details := jsonb_build_object(
    'checkout_id', c.id, 'provider', s.provider, 'session_external_id', s.external_id, 'event_id', v_event,
    'payment_ref', v_ref, 'amount_cents', v_amount, 'currency', nullif(v_currency, ''),
    'expected_amount_cents', c.total_cents, 'expected_currency', c.currency);

  if c.order_id is not null then
    v_answer := public.shop_checkout_settle_answer(c.id, true);
    select external_ref into v_stored from public.payments where id = (v_answer ->> 'paymentId')::uuid;
    if v_ref is not null and v_ref is distinct from v_stored
       and not exists (select 1 from public.payments where provider = s.provider and external_ref = v_ref) then
      perform public.payment_exception_open('duplicate_charge', s.id, v_event, 'duplicate_charge:' || v_key,
        v_details || jsonb_build_object('reason', 'replay_other_payment_ref', 'receivable_id', v_answer ->> 'receivableId',
                                        'payment_id', v_answer ->> 'paymentId'));
    end if;
    perform public.shop_email_order_confirmation(c.id);
    return v_answer;
  end if;

  if v_ref is not null and c.state in ('review', 'failed') then
    select p.id, r.id, od.id into v_payment, v_receivable, v_order
      from public.payments p
      join public.receivables r on r.id = p.receivable_id
      join public.orders od on od.id = r.order_id
     where od.checkout_id = c.id and p.provider = s.provider and p.external_ref = v_ref
     limit 1;
    if v_payment is not null then
      return jsonb_build_object('status', 'review', 'reason', 'late_payment', 'replayed', true, 'checkoutId', c.id,
                                'orderId', v_order, 'receivableId', v_receivable, 'paymentId', v_payment,
                                'exceptionOpened', true);
    end if;
  end if;

  begin
    if v_ref is null or char_length(v_ref) > 200 then
      raise exception 'settle_facts_invalid';
    end if;
    if v_currency is distinct from c.currency::text then
      raise exception 'currency_mismatch';
    end if;
    if v_amount is distinct from c.total_cents then
      raise exception 'amount_mismatch';
    end if;
    if s.external_id is null then
      raise exception 'settle_session_unattached';
    end if;

    select * into o from public.orders where checkout_id = c.id for update;
    if o.id is not null and o.currency::text is distinct from c.currency::text then
      raise exception 'currency_mismatch';
    end if;

    if o.id is not null and (o.status <> 'awaiting_payment' or c.state in ('expired', 'failed')) then
      if o.status <> 'awaiting_payment' and not (public.order_status_unpaid(o.status) or o.status = 'cancelled') then
        raise exception 'settle_order_state';
      end if;
      if o.status = 'awaiting_payment' then
        update public.orders
           set status = case c.state when 'failed' then 'failed' else 'expired' end,
               cancelled_at = now(),
               cancel_reason = case c.state when 'failed' then 'payment_failed' else 'payment_expired' end
         where id = o.id and status = 'awaiting_payment';
        perform public.order_log(o.id, case c.state when 'failed' then 'failed' else 'expired' end, 'awaiting_payment',
                                 case c.state when 'failed' then 'failed' else 'expired' end,
                                 case c.state when 'failed' then 'payment_failed' else 'payment_expired' end);
        o.status := case c.state when 'failed' then 'failed' else 'expired' end;
      end if;

      select id into v_receivable from public.receivables where order_id = o.id;
      if v_receivable is null then
        v_receivable := public.receivable_create(o.id, null, null, c.total_cents, 0, current_date);
      end if;
      insert into public.payments
        (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, currency, source,
         provider, external_ref, method_detail)
      values (v_receivable, 'receipt', v_method, c.total_cents, c.total_cents, current_date, gen_random_uuid(),
              c.currency, 'gateway', s.provider, v_ref, v_detail)
      on conflict (provider, external_ref) where external_ref is not null do nothing
      returning id into v_payment;
      if v_payment is null then
        raise exception 'gateway_record_invalid';
      end if;
      perform public.receivable_set_due(v_receivable, 0, 'Pagamento após expiração', 'order', o.id);

      select count(*) into v_receipts from public.payments
       where receivable_id = v_receivable and kind = 'receipt' and source = 'gateway';
      if v_receipts > 1 then
        perform public.payment_exception_open('duplicate_charge', s.id, v_event, 'duplicate_charge:' || v_key,
          v_details || jsonb_build_object('reason', 'late_second_payment', 'receivable_id', v_receivable,
                                          'payment_id', v_payment));
      end if;

      update public.payment_sessions
         set state = case when state in ('created', 'open', 'processing', 'expired') then 'succeeded' else state end,
             order_id = o.id
       where id = s.id;
      if c.state <> 'failed' then
        update public.shop_checkouts set state = 'review', paid_at = coalesce(c.paid_at, now()) where id = c.id;
      end if;
      perform public.order_log(o.id, 'late_payment', o.status, o.status, 'payment_after_close');
      perform public.payment_exception_open('late_payment', s.id, v_event, 'late_payment:' || v_key,
        v_details || jsonb_build_object('receivable_id', v_receivable, 'order_id', o.id, 'order_status', o.status,
                                        'checkout_state', c.state, 'session_state', s.state,
                                        'proposed_action', 'refund'));
      return jsonb_build_object('status', 'review', 'reason', 'late_payment', 'replayed', false, 'checkoutId', c.id,
                                'orderId', o.id, 'receivableId', v_receivable, 'paymentId', v_payment,
                                'exceptionOpened', true);
    end if;

    v_phone := case when c.customer_phone ~ '^\+?[0-9 ()./-]{6,25}$' then c.customer_phone end;
    select id into v_source from public.customer_sources where lower(name) = 'site';
    insert into public.customers
      (name, email, phone, address_recipient, address_line1, address_line2, postal_code, city, country,
       source_id, source_ref)
    values (btrim(c.customer_name),
            case when lower(btrim(c.customer_email)) ~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
                 then lower(btrim(c.customer_email)) end,
            v_phone,
            left(c.ship_to ->> 'name', 120), left(c.ship_to ->> 'line1', 160), left(c.ship_to ->> 'line2', 160),
            left(c.ship_to ->> 'postalCode', 20), left(c.ship_to ->> 'city', 80), c.ship_to ->> 'country',
            v_source, 'checkout:' || c.id::text)
    returning id into v_customer;

    if o.id is not null then
      v_payload := public.shop_checkout_order_payload(c);
      select t.agreed_cents into v_total from public.order_totals t where t.order_id = o.id;
      if v_total is distinct from c.total_cents
         or (select count(*) from public.order_items i where i.order_id = o.id)
            <> jsonb_array_length(coalesce(v_payload -> 'items', '[]'::jsonb))
         or (select coalesce(sum(i.quantity), 0) from public.order_items i where i.order_id = o.id)
            <> (select coalesce(sum((e ->> 'quantity')::bigint), 0) from jsonb_array_elements(coalesce(v_payload -> 'items', '[]'::jsonb)) e)
         or exists (
              select 1
                from (select ch.kind, sum(ch.amount_cents) as amount from public.order_charges ch
                       where ch.order_id = o.id group by ch.kind) x
                full join (select e ->> 'kind' as kind, sum((e ->> 'amountCents')::bigint) as amount
                             from jsonb_array_elements(coalesce(v_payload -> 'charges', '[]'::jsonb)) e group by 1) y
                  on y.kind = x.kind
               where x.amount is distinct from y.amount) then
        raise exception 'settle_total_mismatch';
      end if;
      update public.orders
         set status = 'confirmed', confirmed_at = now(), customer_id = v_customer, due_date = current_date
       where id = o.id and status = 'awaiting_payment';
      if not found then
        raise exception 'settle_promote_failed';
      end if;
      v_order := o.id;
      perform public.order_log(v_order, 'confirmed', 'awaiting_payment', 'confirmed', null);
    else
      v_payload := public.shop_checkout_order_payload(c);
      v_items := v_payload -> 'items';
      v_charges := v_payload -> 'charges';
      v_order := public.shop_order_create(
        v_customer, c.currency, current_date,
        c.ship_to || jsonb_build_object('recipient', c.ship_to ->> 'name'),
        v_items, v_charges, 'checkout:' || c.id::text, null);
      if (select x.status from public.orders x where x.id = v_order) is distinct from 'confirmed' then
        raise exception 'settle_order_state';
      end if;
      select t.agreed_cents into v_total from public.order_totals t where t.order_id = v_order;
      if v_total is distinct from c.total_cents then
        raise exception 'settle_total_mismatch';
      end if;
    end if;

    select id into v_receivable from public.receivables where order_id = v_order;
    if v_receivable is null then
      v_receivable := public.receivable_create(v_order, null, v_customer, c.total_cents, 0, current_date);
    end if;

    insert into public.payments
      (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, currency, source,
       provider, external_ref, method_detail)
    values (v_receivable, 'receipt', v_method, c.total_cents, c.total_cents, current_date, gen_random_uuid(),
            c.currency, 'gateway', s.provider, v_ref, v_detail)
    on conflict (provider, external_ref) where external_ref is not null do nothing
    returning id into v_payment;
    if v_payment is null then
      raise exception 'gateway_record_invalid';
    end if;

    select m.state into v_market from public.markets m where m.id = c.market_id;
    select ss.store_paused into v_paused from public.shop_settings ss;
    v_late := c.paid_at is null and (c.state = 'expired' or s.state in ('expired', 'failed', 'canceled'));
    update public.payment_sessions
       set state = case when state in ('created', 'open', 'processing', 'expired') then 'succeeded' else state end,
           order_id = v_order
     where id = s.id;
    if v_late or v_paused or coalesce(v_market, '') <> all (array['pilot', 'open']) then
      perform public.payment_exception_open('late_payment', s.id, v_event, 'late_payment:' || v_key,
        v_details || jsonb_build_object('receivable_id', v_receivable, 'session_state', s.state,
                                        'checkout_state', c.state, 'market_state', v_market, 'store_paused', v_paused));
    end if;

    for sib in
      select * from public.payment_sessions
       where checkout_id = c.id and kind = 'checkout' and id <> s.id and state in ('created', 'open', 'processing')
       order by id
       for update
    loop
      if sib.state = 'processing' then
        perform public.payment_exception_open('duplicate_charge', sib.id, v_event, 'duplicate_charge:session:' || sib.id::text,
          v_details || jsonb_build_object('reason', 'other_session_processing', 'receivable_id', v_receivable,
                                          'paid_session_id', s.id, 'payment_id', v_payment));
      else
        update public.payment_sessions set state = 'expired' where id = sib.id;
        v_expired := v_expired || jsonb_build_object('sessionId', sib.id, 'externalId', sib.external_id);
      end if;
    end loop;

    update public.shop_checkouts
       set state = 'paid', paid_at = coalesce(c.paid_at, now()), order_id = v_order
     where id = c.id;

    if c.cart_id is not null then
      delete from public.shop_cart_items where cart_id = c.cart_id;
      perform public.shop_cart_touch(c.cart_id);
    end if;

    perform public.shop_email_order_confirmation(c.id);

    foreach v_k in array c_kinds loop
      perform public.payment_exception_resolve(v_k || ':' || v_key, 'settled');
    end loop;
    return public.shop_checkout_settle_answer(c.id, false) || jsonb_build_object('expiredSessions', v_expired);
  exception when others then
    get stacked diagnostics v_sqlstate = returned_sqlstate;
    if v_sqlstate like '40%' or v_sqlstate = '55P03' then
      raise;
    end if;
    v_reason := case when sqlerrm ~ '^[a-z][a-z0-9_]{2,60}$' then sqlerrm else 'settle_error' end;
  end;

  v_kind := case when v_reason = any (c_kinds) then v_reason else 'settle_failed' end;
  begin
    update public.shop_checkouts
       set state = 'review', paid_at = coalesce(c.paid_at, now())
     where id = c.id and state <> 'review';
  exception when others then
    null;
  end;
  begin
    update public.payment_sessions set state = 'succeeded'
     where id = s.id and external_id is not null and state in ('created', 'open', 'processing', 'expired')
       and v_amount = c.total_cents and v_currency = c.currency::text;
  exception when others then
    null;
  end;
  begin
    perform public.payment_exception_open(v_kind, s.id, v_event, v_kind || ':' || v_key,
      v_details || jsonb_build_object('reason', v_reason, 'sqlstate', v_sqlstate));
  exception when others then
    v_opened := false;
  end;
  return jsonb_build_object('status', 'review', 'reason', v_reason, 'checkoutId', c.id, 'exceptionOpened', v_opened);
end $$;

revoke all on function public.shop_checkout_settle(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.shop_checkout_settle(uuid, uuid, jsonb) to service_role;
