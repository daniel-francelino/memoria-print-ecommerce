-- Customer area P3 (CAP-16): self-service data export. Existing migrations are untouched. Nothing here is executed against a database yet.
--   * customer_security_events accepts one new kind, data_exported. The event is written by customer_data_export itself, in the same
--     transaction as the read, so an export that is handed out is always logged, and it queues the account_security_notice e-mail to the
--     owner. It carries no IP and no payload (kind and time only). Sessions are capped at 200 (the zod schema cap).
--   * customer_data_export(p_token_hash): service_role only. Needs a session with a fresh step-up (customer_session_guard, strict: the
--     grace-period previous token is not accepted). Read-only apart from the security event. Answers: ok | invalid | step_up_required.
--     The answer is one JSON document built field by field (no row to_jsonb), so a column added later never leaks into the export:
--       account (e-mail, language, created, last login), signInMethods (credential kinds only: no hash, no Google subject),
--       sessions (active ones: device label, country, dates, current flag; no token, no public id, no IP), securityEvents (kind and time,
--       last 50), orders (the own-orders list, see below), favorites (product id, name, date), addresses (the saved fields, no id or version).
--   * orders: the existing customer_orders_list, paged in a loop, so the owner check is the same single place (an order belongs to the
--     account when a site checkout of that order has the account e-mail). 25 pages of 20 = 500 orders; beyond that orders.truncated is true.
--     Only the summary it returns (number, date, status, currency, total, item count): no address, e-mail, payment or internal field.
--   * Nothing is stored: the document is returned to the caller and generated again on the next request.

alter table public.customer_security_events drop constraint customer_security_events_kind_check;
alter table public.customer_security_events add constraint customer_security_events_kind_check check (kind in (
  'password_changed', 'password_reset', 'credential_added', 'credential_removed',
  'email_changed', 'sessions_revoked', 'locked', 'google_linked', 'data_exported'));

create function public.customer_data_export(p_token_hash bytea) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_invalid constant jsonb := jsonb_build_object('status', 'invalid');
  c_orders_page constant int := 20;
  c_orders_pages constant int := 25;
  c_events constant int := 50;
  c_sessions constant int := 200;
  g jsonb;
  v_account uuid;
  v_session uuid;
  a public.customer_accounts;
  v_cursor text;
  v_page jsonb;
  v_pages int := 0;
  v_orders jsonb := '[]'::jsonb;
  v_truncated boolean := false;
begin
  g := public.customer_session_guard(p_token_hash, true);
  if g ->> 'status' <> 'ok' then
    return case when g ->> 'status' = 'step_up_required' then g else c_invalid end;
  end if;
  v_account := (g ->> 'accountId')::uuid;
  v_session := (g ->> 'sessionId')::uuid;
  select * into a from public.customer_accounts where id = v_account;
  if not found then
    return c_invalid;
  end if;

  loop
    v_page := public.customer_orders_list(p_token_hash, v_cursor, c_orders_page);
    if v_page ->> 'status' <> 'ok' then
      return c_invalid;
    end if;
    v_orders := v_orders || (v_page -> 'items');
    v_cursor := v_page ->> 'next';
    v_pages := v_pages + 1;
    exit when v_cursor is null;
    if v_pages >= c_orders_pages then
      v_truncated := true;
      exit;
    end if;
  end loop;

  perform public.customer_security_notice(v_account, 'data_exported', true);

  return jsonb_build_object('status', 'ok', 'export', jsonb_build_object(
    'format', 'memoria-print-account-export',
    'version', 1,
    'exportedAt', now(),
    'account', jsonb_build_object(
      'email', a.email_norm,
      'language', a.locale,
      'createdAt', a.created_at,
      'lastLoginAt', a.last_login_at),
    'signInMethods', coalesce((
      select jsonb_agg(c.kind order by c.kind)
        from public.customer_credentials c
       where c.account_id = v_account), '[]'::jsonb),
    'sessions', coalesce((
      select jsonb_agg(jsonb_build_object(
               'label', x.ua_label,
               'country', x.country,
               'createdAt', x.created_at,
               'lastSeenAt', x.last_seen_at,
               'current', x.id = v_session) order by x.created_at desc, x.id)
        from (select s.id, s.ua_label, s.country, s.created_at, s.last_seen_at
                from public.customer_sessions s
               where s.account_id = v_account and s.revoked_at is null
                 and s.idle_expires_at > now() and s.expires_at > now()
               order by s.created_at desc, s.id
               limit c_sessions) x), '[]'::jsonb),
    'securityEvents', coalesce((
      select jsonb_agg(jsonb_build_object('kind', e.kind, 'createdAt', e.created_at) order by e.created_at desc, e.id desc)
        from (select ev.kind, ev.created_at, ev.id
                from public.customer_security_events ev
               where ev.account_id = v_account
               order by ev.created_at desc, ev.id desc
               limit c_events) e), '[]'::jsonb),
    'orders', jsonb_build_object('items', v_orders, 'truncated', v_truncated),
    'favorites', coalesce((
      select jsonb_agg(jsonb_build_object('productId', f.product_id, 'name', p.name, 'savedAt', f.created_at)
                       order by f.created_at desc, f.product_id)
        from public.customer_favorites f
        join public.products p on p.id = f.product_id
       where f.account_id = v_account), '[]'::jsonb),
    'addresses', coalesce((
      select jsonb_agg(jsonb_build_object(
               'label', d.label,
               'name', d.name,
               'line1', d.line1,
               'line2', d.line2,
               'city', d.city,
               'region', d.region,
               'postalCode', d.postal_code,
               'country', d.country,
               'createdAt', d.created_at) order by d.created_at, d.id)
        from public.customer_addresses d
       where d.account_id = v_account), '[]'::jsonb)));
end $$;

revoke all on function public.customer_data_export(bytea) from public, anon, authenticated;
grant execute on function public.customer_data_export(bytea) to service_role;
