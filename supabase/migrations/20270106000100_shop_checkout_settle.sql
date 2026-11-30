-- L32 (Phase 3, T3.6): shop_checkout_settle. Existing migrations are untouched. Nothing here is executed against a database yet.
--   * shop_checkout_settle(p_checkout, p_session, p_facts) is called only by the gateway event path (L33), as service_role, with the
--     verified payment facts { paymentRef, amountCents, currency, method?, methodDetail?, eventId? }. L33 must pass paymentRef = the
--     payment_intent id, amountCents = amount_total, currency, eventId = the stored event uuid, and call settle only for payment_status
--     paid or async_payment_succeeded. An unknown method is stored as 'other': L33 maps the provider payment types to
--     mbway/transfer/card/other. Everything else comes from the immutable checkout snapshot, never from the browser.
--   * In one transaction it creates a site customer (always new; source 'Site' when it exists, source_ref 'checkout:<id>'; an e-mail the
--     customers check rejects is stored as null; duplicates are left to the ERP duplicate detection, an existing customer is never
--     reused or touched), the order through shop_order_create (p_idem = 'checkout:' || id; delivery_address = snapshot + recipient;
--     shipping and non-included tax as order_charges), checks order_totals = checkout total, creates the receivable (base = total, one
--     installment due today), records the gateway receipt, marks the session succeeded with the order, expires the other created/open
--     sessions of the checkout (answer expiredSessions: [{ sessionId, externalId }] so the caller can expire them at the gateway; a
--     sibling in processing opens duplicate_charge) and empties the linked cart so the buyer cannot pay twice.
--   * The receipt is inserted here with the same columns and conflict rule as payments_record_gateway (source gateway, provider and
--     external_ref unique): that function accepts only receivable sessions, and a checkout session has no receivable until now.
--     payments is never updated or deleted.
--   * Repeatable: a checkout that already has its order answers the same order with replayed true. A replay with another paymentRef
--     that is not recorded yet opens duplicate_charge ('duplicate_charge:<provider>:<ref>') and still answers the stored order.
--     A retry from review runs the body again (review -> paid is allowed).
--   * Failure never rolls back received money and never raises to the webhook path (except serialization, deadlock and lock-timeout errors, SQLSTATE 40xxx and 55P03, which are re-raised so the event retries with backoff; siblings are locked in id order): the body runs in a sub-transaction; on any error its
--     writes are undone, the checkout moves to review (paid_at set; a state that cannot reach review, such as created or failed, stays
--     as it is), the session is marked succeeded when amount and currency matched, and a payment_exceptions row is opened (kind
--     amount_mismatch, currency_mismatch or settle_failed; dedupe '<kind>:<provider>:<paymentRef>', or '<kind>:checkout:<id>' without a
--     ref). The reason is a known snake_case code or settle_error (+ sqlstate), never the raw message. Details carry checkout_id,
--     provider, session_external_id, event_id, payment_ref, amounts; they are immutable, so receivable_id exists only where known when
--     written. Opening the exception is itself guarded (answer exceptionOpened false if it failed).
--     A mismatch records no receipt: its money is traced only through the exception details (staff reconcile with the gateway).
--   * On success only the exceptions of this same paymentRef are resolved. A late payment (expired checkout or session, first payment)
--     or one for a closed market or paused store is honored and opens late_payment with the market state.
--   * Unusable arguments raise: settle_facts_invalid (null ids or facts not an object), checkout_not_found, gateway_record_invalid
--     (session not of the checkout). A missing or oversized paymentRef is not an argument error: it answers review.
--   * Follow-up jobs: no handler for a confirmation e-mail exists yet (L39 owns email.send), so none is enqueued.
-- Answer shape: { status: settled, replayed, checkoutId, state, orderId, customerId, receivableId, paymentId, expiredSessions } or
--   { status: review, reason, checkoutId, exceptionOpened }.
-- New error codes: settle_facts_invalid, settle_total_mismatch, settle_session_unattached. Reused: checkout_not_found,
--   gateway_record_invalid, amount_mismatch, currency_mismatch.

create function public.shop_checkout_settle_answer(p_checkout uuid, p_replayed boolean) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c public.shop_checkouts;
  v_receivable uuid;
  v_payment uuid;
begin
  select * into c from public.shop_checkouts where id = p_checkout;
  select id into v_receivable from public.receivables where order_id = c.order_id;
  select id into v_payment from public.payments
   where receivable_id = v_receivable and kind = 'receipt' and source = 'gateway'
   order by recorded_at, id limit 1;
  return jsonb_build_object(
    'status', 'settled',
    'replayed', p_replayed,
    'checkoutId', c.id,
    'state', c.state,
    'orderId', c.order_id,
    'customerId', (select o.customer_id from public.orders o where o.id = c.order_id),
    'receivableId', v_receivable,
    'paymentId', v_payment
  );
end $$;

create function public.shop_checkout_settle(p_checkout uuid, p_session uuid, p_facts jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_uuid constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  c_kinds constant text[] := array['amount_mismatch', 'currency_mismatch', 'settle_failed'];
  c public.shop_checkouts;
  s public.payment_sessions;
  sib public.payment_sessions;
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
  v_order uuid;
  v_receivable uuid;
  v_payment uuid;
  v_total bigint;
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
    return v_answer;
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

    select jsonb_agg(jsonb_build_object(
             'variantId', t.e ->> 'variantId',
             'quantity', t.e -> 'quantity',
             'unitPriceCents', t.e -> 'unitCents',
             'sku', t.e ->> 'sku',
             'name', t.e ->> 'name') order by t.ord)
      into v_items
      from jsonb_array_elements(c.lines) with ordinality as t(e, ord);
    if c.shipping_cents > 0 then
      v_charges := v_charges || jsonb_build_array(
        jsonb_build_object('kind', 'shipping', 'amountCents', c.shipping_cents, 'label', 'Frete'));
    end if;
    if c.tax_cents > 0 and not c.tax_included then
      v_charges := v_charges || jsonb_build_array(
        jsonb_build_object('kind', 'tax', 'amountCents', c.tax_cents, 'label', 'Imposto'));
    end if;

    v_order := public.shop_order_create(
      v_customer, c.currency, current_date,
      c.ship_to || jsonb_build_object('recipient', c.ship_to ->> 'name'),
      v_items, v_charges, 'checkout:' || c.id::text, null);
    select t.agreed_cents into v_total from public.order_totals t where t.order_id = v_order;
    if v_total is distinct from c.total_cents then
      raise exception 'settle_total_mismatch';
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

revoke all on function public.shop_checkout_settle_answer(uuid, boolean) from public, anon, authenticated, service_role;
revoke all on function public.shop_checkout_settle(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.shop_checkout_settle(uuid, uuid, jsonb) to service_role;
