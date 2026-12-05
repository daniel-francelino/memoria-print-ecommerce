-- L39 (Phase 3, T3.12): e-mail jobs (kind email.send). Existing migrations are untouched. Nothing here is executed against a database yet.
--   * shop_email_enqueue(dedupe, payload): internal (no grant). Enqueues email.send with dedupe key 'email.send:' || dedupe, 5 attempts.
--     It swallows every error (sub-transaction), so an enqueue failure never rolls back the caller (received money, a stored code).
--   * shop_email_order_confirmation(checkout): internal. Builds the confirmation payload from the paid checkout (e-mail, locale, order
--     number, total) and enqueues it, dedupe 'order_confirmation:<order id>' (one e-mail per order). Skips an invalid e-mail. Swallows errors.
--   * shop_checkout_settle: latest definition (20270106000100) plus one call to shop_email_order_confirmation, inside the existing
--     failure-safe sub-block (its failure path undoes the order, so the call itself is wrapped and can never fail). Nothing else changed.
--   * shop_tracking_request: latest definition (20270108000100) plus the enqueue of the code (payload: code row id, plain code, expiry,
--     e-mail, locale, order number), dedupe 'tracking_code:<code id>'. The code exists in plain text only in this payload; the handler
--     scrubs it after sending or on the last attempt, and voids it unsent once expired. An enqueue failure is swallowed (answer unchanged).
--   * shop_waitlist_join: new optional last argument p_token (the plain confirmation token; the hash is still what is stored). The 6-argument
--     function is dropped and replaced (null token = no e-mail, as before). The e-mail is enqueued only when the row was inserted or its
--     token replaced (never for a confirmed row), dedupe 'waitlist_confirmation:<row id>:<first 16 of token hash>'.
--   * jobs_scrub_payload(id, claim token): service_role only. Empties the payload of a RUNNING email.* job of that claim and stamps
--     payload_redacted_at (jobs_redact works only on done/dead jobs). Idempotent. shop_tracking_code_live(id): the code is unused and unexpired.
--   * Order confirmation is also enqueued on a settle replay (heals a lost enqueue; dedupe) and never when a late_payment exception exists
--     for the checkout (DI-35, staff handles). Swallowed enqueue errors raise a WARNING with the sqlstate only.
--   * shop_waitlist: last_mail_at, mail_count. A join that carries a token replaces the token and mails only if the last mail is over 24 h old
--     and fewer than 5 were sent; otherwise the earlier link stays valid and nothing is sent.
--   Shipping notice: template exists in the handler, nothing enqueues it yet (L47).

alter table public.shop_waitlist
  add column last_mail_at timestamptz,
  add column mail_count int not null default 0 check (mail_count >= 0);

create function public.shop_email_enqueue(p_dedupe text, p_payload jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.jobs_enqueue('email.send', 'email.send:' || p_dedupe, p_payload, null, 5);
exception when others then
  raise warning 'shop_email_enqueue_failed %', sqlstate;
end $$;

create function public.shop_email_order_confirmation(p_checkout uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.shop_email_enqueue('order_confirmation:' || c.order_id::text, jsonb_build_object(
    'template', 'order_confirmation',
    'to', lower(btrim(c.customer_email)),
    'locale', coalesce(nullif(c.locale, ''), 'en'),
    'orderNumber', o.number,
    'totalCents', c.total_cents,
    'currency', c.currency::text))
    from public.shop_checkouts c
    join public.orders o on o.id = c.order_id
   where c.id = p_checkout
     and lower(btrim(c.customer_email)) ~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
     and not exists (
       select 1 from public.payment_exceptions e
         join public.payment_sessions ps on ps.id = e.session_id
        where ps.checkout_id = c.id and e.kind = 'late_payment');
exception when others then
  raise warning 'shop_email_order_confirmation_failed %', sqlstate;
end $$;

create function public.shop_tracking_code_live(p_id uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.shop_tracking_codes where id = p_id and used_at is null and expires_at > now())
$$;

create function public.jobs_scrub_payload(p_id uuid, p_token uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  j public.jobs;
begin
  select * into j from public.jobs where id = p_id for update;
  if not found then
    raise exception 'job_not_found';
  end if;
  if j.payload_redacted_at is not null then
    return;
  end if;
  if j.kind not like 'email.%' or j.state <> 'running' then
    raise exception 'job_invalid';
  end if;
  if p_token is null or j.claim_token is distinct from p_token then
    raise exception 'job_lock_lost';
  end if;
  update public.jobs
     set payload = '{}'::jsonb, payload_redacted_at = now(), updated_at = now()
   where id = p_id;
end $$;

drop function public.shop_waitlist_join(text, text, text, text, boolean, text);

create or replace function public.shop_checkout_settle(p_checkout uuid, p_session uuid, p_facts jsonb) returns jsonb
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
    perform public.shop_email_order_confirmation(c.id);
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

create or replace function public.shop_tracking_request(p_order_ref text, p_email text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_sent constant jsonb := jsonb_build_object('status', 'sent');
  s public.shop_settings;
  v_order uuid := public.shop_tracking_order(p_order_ref, p_email);
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_id uuid := gen_random_uuid();
  v_code text;
begin
  if v_order is null then
    return c_sent;
  end if;
  select * into s from public.shop_settings;
  if s is null then
    return c_sent;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('shop_tracking:' || v_order::text, 0));
  if exists (select 1 from public.shop_tracking_codes where order_id = v_order and created_at > now() - interval '60 seconds')
     or (select count(*) from public.shop_tracking_codes where order_id = v_order and created_at > now() - interval '24 hours') >= 5
     or public.shop_tracking_failures(v_order, v_email) >= s.tracking_max_failures_per_day then
    return c_sent;
  end if;
  v_code := lpad((('x' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))::bit(32)::bigint % 1000000)::text, 6, '0');
  update public.shop_tracking_codes set used_at = now()
   where order_id = v_order and email_norm = v_email and used_at is null;
  insert into public.shop_tracking_codes (id, order_id, email_norm, code_hash, expires_at)
  values (v_id, v_order, v_email, sha256(convert_to(v_code || ':' || v_id::text, 'UTF8')),
          now() + make_interval(mins => s.tracking_code_ttl_minutes));
  begin
    perform public.shop_email_enqueue('tracking_code:' || v_id::text, jsonb_build_object(
      'template', 'tracking_code',
      'to', v_email,
      'locale', coalesce((select c.locale from public.shop_checkouts c where c.order_id = v_order order by c.created_at limit 1), 'en'),
      'orderNumber', (select o.number from public.orders o where o.id = v_order),
      'codeId', v_id,
      'code', v_code,
      'expiresAt', (select t.expires_at from public.shop_tracking_codes t where t.id = v_id),
      'ttlMinutes', s.tracking_code_ttl_minutes));
  exception when others then
    raise warning 'shop_tracking_email_failed %', sqlstate;
  end;
  return c_sent;
end $$;

create function public.shop_waitlist_join(
  p_email text, p_country text, p_locale text, p_consent_version text, p_consent boolean, p_token_hash text,
  p_token text default null
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_country text := upper(btrim(coalesce(p_country, '')));
  v_locale text := btrim(coalesce(p_locale, ''));
  v_version text := btrim(coalesce(p_consent_version, ''));
  v_token text := lower(btrim(coalesce(p_token_hash, '')));
  s public.shop_settings;
  v_id uuid;
  v_mail boolean := coalesce(p_token ~ '^[A-Za-z0-9_-]{16,128}$', false);
  c_joined constant jsonb := jsonb_build_object('status', 'joined');
begin
  if not coalesce(p_consent, false) then
    raise exception 'waitlist_consent_required';
  end if;
  if char_length(v_email) not between 3 and 254 or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+$'
     or v_country !~ '^[A-Z]{2}$' or v_locale !~ '^[a-z]{2}(-[A-Z]{2})?$'
     or char_length(v_version) not between 1 and 40 or v_token !~ '^[0-9a-f]{64}$' then
    raise exception 'waitlist_invalid';
  end if;
  if exists (select 1 from public.markets where country_code = v_country and state in ('pilot', 'open')) then
    return c_joined;
  end if;
  select * into s from public.shop_settings;
  if s is null or (select count(*) from public.shop_waitlist where created_at > now() - interval '24 hours') >= s.waitlist_daily_cap then
    return c_joined;
  end if;
  begin
    insert into public.shop_waitlist
      (email_norm, country_code, locale, consent_text_version, confirm_token_hash, last_mail_at, mail_count)
    values (v_email, v_country, v_locale, v_version, v_token,
            case when v_mail then now() end, case when v_mail then 1 else 0 end)
    on conflict (email_norm, country_code) do update
      set confirm_token_hash = excluded.confirm_token_hash,
          last_mail_at = coalesce(excluded.last_mail_at, public.shop_waitlist.last_mail_at),
          mail_count = public.shop_waitlist.mail_count + excluded.mail_count
      where public.shop_waitlist.confirmed_at is null
        and (not v_mail or (public.shop_waitlist.mail_count < 5
             and (public.shop_waitlist.last_mail_at is null
                  or public.shop_waitlist.last_mail_at < now() - interval '24 hours')))
    returning id into v_id;
  exception
    when check_violation or unique_violation then
      raise exception 'waitlist_invalid';
  end;
  if v_id is not null and v_mail then
    perform public.shop_email_enqueue('waitlist_confirmation:' || v_id::text || ':' || left(v_token, 16), jsonb_build_object(
      'template', 'waitlist_confirmation', 'to', v_email, 'locale', v_locale, 'token', p_token));
  end if;
  return c_joined;
end $$;

revoke all on function public.shop_email_enqueue(text, jsonb) from public, anon, authenticated, service_role;
revoke all on function public.shop_email_order_confirmation(uuid) from public, anon, authenticated, service_role;
revoke all on function public.jobs_scrub_payload(uuid, uuid) from public, anon, authenticated;
revoke all on function public.shop_tracking_code_live(uuid) from public, anon, authenticated;
revoke all on function public.shop_waitlist_join(text, text, text, text, boolean, text, text) from public, anon, authenticated;
revoke all on function public.shop_checkout_settle(uuid, uuid, jsonb) from public, anon, authenticated;
revoke all on function public.shop_tracking_request(text, text) from public, anon, authenticated;
grant execute on function public.jobs_scrub_payload(uuid, uuid) to service_role;
grant execute on function public.shop_tracking_code_live(uuid) to service_role;
grant execute on function public.shop_waitlist_join(text, text, text, text, boolean, text, text) to service_role;
grant execute on function public.shop_checkout_settle(uuid, uuid, jsonb) to service_role;
grant execute on function public.shop_tracking_request(text, text) to service_role;
