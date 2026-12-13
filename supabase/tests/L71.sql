-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L71.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY)
-- Needs the migrations up to 20270202000900 (erase has the 3-argument form since 000900). Sequential only.
-- Retention hook: only the OFF state is asserted. The active path is NOT safe to enable (see 000800 header and the note at the end).
begin;

create function pg_temp.h(p_text text) returns bytea language sql as $$ select sha256(convert_to(p_text, 'UTF8')) $$;

do $$
declare
  e constant text := 'erase.me@example.pt';
  other constant text := 'keep.me@example.pt';
  acc uuid;
  got jsonb;
  n int;
  tomb bytea := pg_temp.h('tomb');
  v_customers int;
  v_orders int;
  v_checkouts int;
  v_job uuid;
  v_keep_job uuid;
  v_order uuid;
begin
  insert into public.customer_accounts (email_norm) values (e) returning id into acc;
  insert into public.customer_credentials (account_id, kind) values (acc, 'email_code');
  insert into public.customer_sessions (account_id, token_hash, method, idle_expires_at, expires_at)
  values (acc, pg_temp.h('tok'), 'email_code', now() + interval '1 day', now() + interval '2 days');
  insert into public.customer_security_events (account_id, kind) values (acc, 'password_changed');
  insert into public.customer_login_codes (email_norm, purpose, code_hash, expires_at)
  values (e, 'login', pg_temp.h('c1'), now() + interval '10 minutes');
  insert into public.customer_login_codes (email_norm, purpose, new_email_norm, code_hash, expires_at)
  values ('someone@example.pt', 'change_email', e, pg_temp.h('c2'), now() + interval '10 minutes');
  insert into public.customer_oauth_flows (state_hash, intent, google_sub, google_email_norm, expires_at)
  values (pg_temp.h('flow'), 'signin', 'sub-e', e, now() + interval '10 minutes');
  insert into public.customer_login_fail_log (email_norm, ip_hash) values (e, pg_temp.h('ip'));
  select id into v_order from public.orders limit 1;
  insert into public.shop_tracking_codes (order_id, email_norm, code_hash, expires_at)
  values (v_order, e, pg_temp.h('tc'), now() + interval '1 day');
  insert into public.shop_waitlist (email_norm, country_code, locale, consent_text_version, confirm_token_hash)
  values (e, 'PT', 'pt-PT', 'v1', repeat('a', 64));
  insert into public.customers (name, email) values ('Erase Me', e);
  insert into public.customer_accounts (email_norm) values (other);
  insert into public.customer_login_codes (email_norm, purpose, code_hash, expires_at)
  values (other, 'login', pg_temp.h('c3'), now() + interval '10 minutes');

  v_job := public.jobs_enqueue('email.send', 'email.send:l71-code', jsonb_build_object('template', 'account_code', 'to', e,
             'locale', 'pt', 'codeId', gen_random_uuid(), 'code', '123456', 'expiresAt', '2099-01-01T00:00:00Z', 'ttlMinutes', 10));
  v_keep_job := public.jobs_enqueue('email.send', 'email.send:l71-order', jsonb_build_object('template', 'order_confirmation',
             'to', e, 'locale', 'pt', 'orderCode', 'MP-ABCD-EFGH', 'totalCents', 100, 'currency', 'EUR'));
  perform public.jobs_enqueue('email.send', 'email.send:l71-other', jsonb_build_object('template', 'account_code', 'to', other,
             'locale', 'pt', 'codeId', gen_random_uuid(), 'code', '123456', 'expiresAt', '2099-01-01T00:00:00Z', 'ttlMinutes', 10));

  select count(*) into v_customers from public.customers;
  select count(*) into v_orders from public.orders;
  select count(*) into v_checkouts from public.shop_checkouts;

  got := public.customer_account_erase(pg_temp.h('tok'), e, tomb);
  if got ->> 'status' <> 'step_up_required' then raise exception 'step-up must be required: %', got; end if;
  if not exists (select 1 from public.customer_accounts where id = acc) then raise exception 'nothing may be erased without step-up'; end if;

  got := public.customer_account_erase(pg_temp.h('tok'), e, decode('00', 'hex'));
  if got ->> 'status' <> 'invalid' then raise exception 'bad hmac length must be invalid: %', got; end if;

  update public.customer_sessions set step_up_at = now() where token_hash = pg_temp.h('tok');
  got := public.customer_account_erase(pg_temp.h('tok'), other, tomb);
  if got ->> 'status' <> 'invalid' or not exists (select 1 from public.customer_accounts where id = acc) then
    raise exception 'an e-mail that is not the session e-mail must be refused: %', got;
  end if;

  update public.customer_sessions set step_up_at = now() - interval '1 day' where token_hash = pg_temp.h('tok');
  got := public.customer_account_erase(pg_temp.h('tok'), e, tomb);
  if got ->> 'status' <> 'step_up_required' then raise exception 'an expired step-up must be required again: %', got; end if;
  update public.customer_sessions set step_up_at = now() where token_hash = pg_temp.h('tok');

  got := public.customer_account_erase(pg_temp.h('tok'), upper(e), tomb);
  if got ->> 'status' <> 'ok' then raise exception 'erase must succeed: %', got; end if;
  if exists (select 1 from public.customer_accounts where id = acc)
     or exists (select 1 from public.customer_credentials where account_id = acc)
     or exists (select 1 from public.customer_sessions where account_id = acc)
     or exists (select 1 from public.customer_security_events where account_id = acc) then
    raise exception 'account, credentials, sessions and events must be gone';
  end if;
  if exists (select 1 from public.customer_login_codes where email_norm = e or new_email_norm = e)
     or exists (select 1 from public.customer_oauth_flows where google_email_norm = e)
     or exists (select 1 from public.customer_login_fail_log where email_norm = e)
     or exists (select 1 from public.shop_tracking_codes where email_norm = e)
     or exists (select 1 from public.shop_waitlist where email_norm = e) then
    raise exception 'codes, oauth flows, fail log, tracking codes and waitlist must be gone';
  end if;
  if not exists (select 1 from public.customer_accounts where email_norm = other)
     or not exists (select 1 from public.customer_login_codes where email_norm = other) then
    raise exception 'another account must be untouched';
  end if;
  if (select count(*) from public.customers) <> v_customers or (select count(*) from public.orders) <> v_orders
     or (select count(*) from public.shop_checkouts) <> v_checkouts
     or not exists (select 1 from public.customers where email = e) then
    raise exception 'customers, orders and shop_checkouts must stay untouched';
  end if;
  select count(*) into n from public.customer_account_erasures where email_hmac = tomb;
  if n <> 1 then raise exception 'one tombstone expected: %', n; end if;

  -- Jobs: pending account mails to the address are scrubbed, order mails stay, other addresses stay, the notice is queued with an expiry.
  if (select payload from public.jobs where id = v_job) <> '{}'::jsonb or (select payload_redacted_at from public.jobs where id = v_job) is null then
    raise exception 'a pending code mail to the erased address must be scrubbed';
  end if;
  if (select payload ->> 'to' from public.jobs where id = v_keep_job) is distinct from e then
    raise exception 'the order confirmation of a kept order must stay';
  end if;
  if (select payload ->> 'to' from public.jobs where dedupe_key = 'email.send:l71-other') is distinct from other then
    raise exception 'jobs of other addresses must stay';
  end if;
  select count(*) into n from public.jobs
   where payload ->> 'template' = 'account_security_notice' and payload ->> 'event' = 'account_erased' and payload ->> 'to' = e
     and payload ? 'expiresAt' and dedupe_key like 'email.send:account_erased:%';
  if n <> 1 then raise exception 'one account_erased notice with an expiry expected: %', n; end if;
  if exists (select 1 from public.jobs where dedupe_key = 'email.send:account_erased:' || (select id::text from public.customer_account_erasures where email_hmac = tomb)) then
    raise exception 'the notice dedupe key must not use the tombstone id';
  end if;

  got := public.customer_account_erase(pg_temp.h('tok'), e, tomb);
  select count(*) into n from public.customer_account_erasures where email_hmac = tomb;
  if got ->> 'status' <> 'invalid' or n <> 1 then raise exception 'repeat must be a no-op: % %', got, n; end if;

  if exists (select 1 from public.customer_account_erasures where erased_at is null) then raise exception 'tombstone shape'; end if;

  -- Retention hook stays off by default. The active path is NOT safe to enable yet: it anonymises every customer without recent
  -- activity (including prospects and the seed customers), it has no unpaid-receivable check, and address copies in orders and
  -- shop_checkouts stay. Keep shop_settings.pii_retention_months null until the owner and the accountant decide the rules.
  if (select pii_retention_months from public.shop_settings) is not null then
    raise exception 'pii_retention_months must stay null until the retention rules are decided';
  end if;
  got := public.customer_pii_anonymise_due(10);
  if got ->> 'status' <> 'off' then raise exception 'retention hook must be off by default: %', got; end if;
end $$;

rollback;
