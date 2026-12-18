-- Product reviews: account erasure also anonymises the account's reviews and review requests (audit M1/H2). Earlier migrations are untouched.
--   * Reviews of the account's order lines become tombstones (same shape as review_delete_own: text, rating and name erased, row kept so the
--     line can never be reviewed again). Their review_requests are voided and lose the token hash.
--   * Queued email.send review_request jobs for the address are redacted with the other account templates.
--   * Body is customer_account_erase from 20270223000700 plus the two blocks marked by the review statements.

create or replace function public.customer_account_erase(p_token_hash bytea, p_email text, p_email_hmac bytea) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_invalid constant jsonb := jsonb_build_object('status', 'invalid');
  g jsonb;
  v_account uuid;
  v_email text;
  v_locale text;
  v_tomb uuid;
  r record;
  v_sqlstate text;
begin
  if p_token_hash is null or octet_length(p_token_hash) <> 32
     or p_email is null or p_email_hmac is null or octet_length(p_email_hmac) <> 32 then
    return c_invalid;
  end if;
  g := public.customer_session_guard(p_token_hash, true);
  if g ->> 'status' <> 'ok' then
    return case when g ->> 'status' = 'step_up_required' then g else c_invalid end;
  end if;
  v_account := (g ->> 'accountId')::uuid;
  v_email := g ->> 'email';
  if lower(btrim(p_email)) is distinct from v_email then
    return c_invalid;
  end if;
  select locale into v_locale from public.customer_accounts where id = v_account;

  delete from public.customer_login_codes where email_norm = v_email or new_email_norm = v_email;
  delete from public.customer_oauth_flows where account_id = v_account or google_email_norm = v_email;
  delete from public.customer_login_fail_log where email_norm = v_email;
  delete from public.shop_tracking_codes where email_norm = v_email;
  delete from public.shop_waitlist where email_norm = v_email;
  if to_regclass('public.newsletter_subscribers') is not null then
    if not exists (select 1 from information_schema.columns
                    where table_schema = 'public' and table_name = 'newsletter_subscribers' and column_name = 'email_norm') then
      raise exception 'newsletter_email_column_missing';
    end if;
    execute 'delete from public.newsletter_subscribers where email_norm = $1' using v_email;
  end if;
  update public.product_reviews pr
     set status = 'deleted', rating = null, body = null, display_name = null, rejection_reason = null,
         deleted_at = now(), version = pr.version + 1
   where pr.status <> 'deleted'
     and pr.order_item_id in (select i.id from public.order_items i join public.orders o on o.id = i.order_id
                               where public.review_request_email(o.id) = v_email);
  update public.review_requests rq
     set status = 'void', token_hash = null, token_expires_at = null
   where rq.status <> 'void'
     and rq.order_item_id in (select i.id from public.order_items i join public.orders o on o.id = i.order_id
                               where public.review_request_email(o.id) = v_email);
  for r in
    select o.id, o.checkout_id, o.status from public.orders o
      join public.shop_checkouts k on k.id = o.checkout_id
     where k.account_id = v_account and o.status in ('awaiting_payment', 'expired', 'failed') and o.confirmed_at is null
       and k.paid_at is null
       and not exists (
         select 1 from public.payment_exceptions e join public.payment_sessions ps on ps.id = e.session_id
          where ps.checkout_id = k.id and e.state = 'open')
       and not exists (
         select 1 from public.receivables rc where rc.order_id = o.id and public.receivable_received(rc.id) <> 0)
     order by o.created_at
       for update of o skip locked
  loop
    begin
      if r.status = 'awaiting_payment' then
        perform public.shop_checkout_expire_one(r.checkout_id);
      end if;
      update public.orders set delivery_address = null, notes = null
       where id = r.id and status in ('expired', 'failed');
      perform public.shop_checkout_pii_scrub(r.checkout_id);
    exception when others then
      get stacked diagnostics v_sqlstate = returned_sqlstate;
      if v_sqlstate like '40%' or v_sqlstate = '55P03' then
        raise;
      end if;
    end;
  end loop;
  delete from public.customer_accounts where id = v_account;

  update public.jobs
     set payload = '{}'::jsonb, payload_redacted_at = now(), updated_at = now()
   where kind = 'email.send' and payload_redacted_at is null
     and payload ->> 'template' in ('account_code', 'account_security_notice', 'tracking_code', 'review_request')
     and lower(payload ->> 'to') = v_email;

  insert into public.customer_account_erasures (email_hmac) values (p_email_hmac) returning id into v_tomb;
  perform public.shop_email_enqueue('account_erased:' || gen_random_uuid()::text, jsonb_build_object(
    'template', 'account_security_notice',
    'to', v_email,
    'locale', coalesce(v_locale, 'pt'),
    'event', 'account_erased',
    'expiresAt', to_char((now() + interval '24 hours') at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')));
  return jsonb_build_object('status', 'ok');
end $$;
