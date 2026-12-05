-- L71 customer account erasure and retention hook (CA-5, docs/espacos/customer-account-architecture.md section 7). Nothing here is executed against a database yet.
--   * customer_account_erase(p_token_hash, p_email_hmac): service_role only. Needs a session with a fresh step-up. One transaction, under the
--     same per-e-mail advisory lock the sign-in functions take, so an in-flight sign-in either finishes first (and its session is erased too)
--     or runs after (and creates a new, empty account). Deletes the account (credentials, sessions, security events and OAuth flows cascade),
--     login codes, fail-log rows, live and used tracking codes, waitlist rows and newsletter rows of the e-mail, then writes the tombstone
--     (HMAC only, never the e-mail) and queues the account_security_notice e-mail with event account_erased.
--     orders, order_items, payments, refunds, disputes, shop_checkouts and customers are NOT touched (no FK, section 7.2 is a legal decision).
--     Answers: ok | invalid (no valid session, also the answer to a repeated call) | step_up_required.
--   * customer_pii_anonymise_due(p_limit): the retention hook. OFF while shop_settings.pii_retention_months is null (the default); then it returns
--     status off and touches nothing. When set (owner, accountant and data-integrity-auditor decision), it anonymises the customers fiche of
--     customers whose orders and sales are all older than the period, with no open order, return, refund or dispute. It does NOT anonymise
--     shop_checkouts: shop_checkouts_guard freezes those columns and changing it is a separate reviewed step. payments are never touched.
--     Note: shop_settings.pii_retention_days (L28) is a different, older setting that nothing reads yet; the owner must pick one.
--   * New value for the e-mail payload event: account_erased (src/lib/shared/email/types.ts).

create function public.customer_account_erase(p_token_hash bytea, p_email_hmac bytea) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_invalid constant jsonb := jsonb_build_object('status', 'invalid');
  g jsonb;
  v_account uuid;
  v_email text;
  v_locale text;
  v_tomb uuid;
begin
  if p_token_hash is null or octet_length(p_token_hash) <> 32
     or p_email_hmac is null or octet_length(p_email_hmac) <> 32 then
    return c_invalid;
  end if;
  g := public.customer_session_guard(p_token_hash, true);
  if g ->> 'status' <> 'ok' then
    return case when g ->> 'status' = 'step_up_required' then g else c_invalid end;
  end if;
  v_account := (g ->> 'accountId')::uuid;
  v_email := g ->> 'email';
  select locale into v_locale from public.customer_accounts where id = v_account;

  delete from public.customer_login_codes where email_norm = v_email or new_email_norm = v_email;
  delete from public.customer_oauth_flows where account_id = v_account or google_email_norm = v_email;
  delete from public.customer_login_fail_log where email_norm = v_email;
  delete from public.shop_tracking_codes where email_norm = v_email;
  delete from public.shop_waitlist where email_norm = v_email;
  if to_regclass('public.newsletter_subscribers') is not null then
    execute 'delete from public.newsletter_subscribers where email_norm = $1' using v_email;
  end if;
  delete from public.customer_accounts where id = v_account;

  insert into public.customer_account_erasures (email_hmac) values (p_email_hmac) returning id into v_tomb;
  perform public.shop_email_enqueue('account_erased:' || v_tomb::text, jsonb_build_object(
    'template', 'account_security_notice',
    'to', v_email,
    'locale', coalesce(v_locale, 'pt'),
    'event', 'account_erased'));
  return jsonb_build_object('status', 'ok');
end $$;

create function public.customer_pii_anonymise_due(p_limit int default 100) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_name constant text := 'Anonymised';
  s public.shop_settings;
  v_cutoff timestamptz;
  v_ids uuid[];
  n int := 0;
begin
  select * into s from public.shop_settings;
  if s is null or s.pii_retention_months is null then
    return jsonb_build_object('status', 'off', 'anonymised', 0);
  end if;
  v_cutoff := now() - make_interval(months => s.pii_retention_months);
  select coalesce(array_agg(x.id), '{}') into v_ids from (
    select c.id
      from public.customers c
     where c.name <> c_name
       and c.created_at < v_cutoff
       and c.updated_at < v_cutoff
       and not exists (
             select 1 from public.orders o
              where o.customer_id = c.id
                and (o.created_at >= v_cutoff or o.status not in ('completed', 'cancelled')))
       and not exists (select 1 from public.sales sl where sl.customer_id = c.id and sl.created_at >= v_cutoff)
       and not exists (
             select 1 from public.return_requests rr join public.orders o on o.id = rr.order_id
              where o.customer_id = c.id and rr.state in ('requested', 'approved', 'received'))
       and not exists (
             select 1
               from public.receivables r
               left join public.orders o on o.id = r.order_id
               left join public.sales sl on sl.id = r.sale_id
              where (o.customer_id = c.id or sl.customer_id = c.id)
                and (exists (select 1 from public.payment_refunds pr
                              where pr.receivable_id = r.id and pr.state in ('requested', 'pending'))
                     or exists (select 1 from public.payment_disputes d join public.payments p on p.id = d.payment_id
                                 where p.receivable_id = r.id and d.state in ('needs_response', 'under_review'))))
     order by c.updated_at
     limit greatest(1, least(coalesce(p_limit, 100), 1000))
       for update of c skip locked) x;
  update public.customers
     set name = c_name, email = null, phone = null, phone_country = null, instagram = null, birth_date = null,
         address_recipient = null, address_line1 = null, address_line2 = null, postal_code = null, city = null,
         country = null, source_ref = null, notes = null, status = 'archived'
   where id = any (v_ids);
  get diagnostics n = row_count;
  return jsonb_build_object('status', 'ok', 'anonymised', n);
end $$;

revoke all on function public.customer_account_erase(bytea, bytea) from public, anon, authenticated;
revoke all on function public.customer_pii_anonymise_due(int) from public, anon, authenticated;
grant execute on function public.customer_account_erase(bytea, bytea) to service_role;
grant execute on function public.customer_pii_anonymise_due(int) to service_role;
