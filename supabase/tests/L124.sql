-- Usage: docker exec -i supabase_db_memoria-print psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 < supabase/tests/L124.sql   (rolls back; LOCAL DATABASE ONLY, superuser)
-- Needs migrations up to 20270223003300, one product variant and one profile.
-- Delivered pod orders are inserted with session_replication_role = replica (guard and delivered triggers off, FK checks off; the table check
-- constraints still apply and are satisfied: state delivered with external_id, reference_id format, lease null). That isolates the sweep from the trigger.
-- Covers: sweep schedules delivered lines without a request and skips refunded, cancelled, unsubscribed, reviewed and out-of-window lines;
-- the sweep cursor walks ineligible lines without starving eligible ones; a failing line does not stop the sweep; poison dispatch rows are parked;
-- resend after a failed send keeps the earlier token valid until the new one is used; customer_account_erase with a review and a queued review job.
begin;

create function pg_temp.ok(p_ok boolean, p_what text) returns void
language plpgsql as $$
begin
  if p_ok is not true then
    raise exception 'assertion failed: %', p_what;
  end if;
end $$;

create function pg_temp.h(p_text text) returns bytea language sql as $$ select sha256(convert_to(p_text, 'UTF8')) $$;

create function pg_temp.line(p_tag text, p_variant uuid, p_profile uuid, p_age interval, p_status text default 'confirmed') returns uuid
language plpgsql as $$
declare
  v_customer uuid;
  v_order uuid;
  v_item uuid;
  v_pod uuid;
  v_email text := 'l124-' || p_tag || '@example.com';
begin
  insert into public.customers (name, email) values ('Ana L124 ' || p_tag, v_email) returning id into v_customer;
  insert into public.orders (channel, status, delivery_method, delivery_address, customer_id)
  values ('site', p_status, 'shipping',
          '{"recipient":"Ana","name":"Ana","line1":"Rua 1","city":"Lisboa","postalCode":"1000-001","country":"PT"}', v_customer)
  returning id into v_order;
  insert into public.order_items (order_id, line_no, variant_id, sku, product_name, description, offer, supply, unit_price_cents, quantity, approved_at)
  values (v_order, 1, p_variant, 'L124', 'Print ' || p_tag, 'd', 'authorial', 'made_to_order', 1000, 2, now())
  returning id into v_item;
  insert into public.receivables (order_id, base_cents) values (v_order, 2000);
  insert into public.payments (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id)
  select r.id, 'receipt', 'card', 2000, 2000, current_date, gen_random_uuid() from public.receivables r where r.order_id = v_order;
  set local session_replication_role = replica;
  insert into public.pod_orders (order_id, provider, reference_id, external_id, state, ship_to, currency, sent_by, created_at, updated_at)
  select v_order, 'gelato', 'L124-' || p_tag || '-' || substr(gen_random_uuid()::text, 1, 8), 'ext-' || gen_random_uuid()::text, 'delivered', '{}', 'EUR', p_profile,
         now() - p_age, now() - p_age
  returning id into v_pod;
  insert into public.pod_order_items (pod_order_id, order_id, order_item_id, item_reference, product_uid, quantity, print_file_id)
  values (v_pod, v_order, v_item, 'ref-' || p_tag, 'l124-uid', 2, gen_random_uuid());
  set local session_replication_role = origin;
  return v_item;
end $$;

create function pg_temp.subscribe(p_tag text) returns uuid
language sql as $$
  insert into public.newsletter_subscribers (email_norm, status, locale, source, consent_text_version, confirmed_at)
  values ('l124-' || p_tag || '@example.com', 'active', 'en', 'home_newsletter', 'v1', now()) returning id
$$;

do $$
declare
  v_variant uuid := (select id from public.product_variants limit 1);
  v_profile uuid := (select id from public.profiles limit 1);
  v_refunded uuid; v_cancelled uuid; v_nosub uuid; v_reviewed uuid; v_old uuid;
  v_ok1 uuid; v_ok2 uuid; v_ok3 uuid; v_bad uuid;
  v_all uuid[];
  v_n int;
  v_total int;
  v_cursor public.review_sweep_cursor%rowtype;
begin
  if v_variant is null or v_profile is null then
    raise exception 'needs a variant and a profile';
  end if;

  v_refunded := pg_temp.line('refunded', v_variant, v_profile, interval '10 hours');
  v_cancelled := pg_temp.line('cancelled', v_variant, v_profile, interval '9 hours', 'cancelled');
  v_nosub := pg_temp.line('nosub', v_variant, v_profile, interval '8 hours');
  v_reviewed := pg_temp.line('reviewed', v_variant, v_profile, interval '7 hours');
  v_old := pg_temp.line('old', v_variant, v_profile, interval '20 days');
  v_ok1 := pg_temp.line('ok1', v_variant, v_profile, interval '6 hours');
  v_ok2 := pg_temp.line('ok2', v_variant, v_profile, interval '5 hours');
  v_ok3 := pg_temp.line('ok3', v_variant, v_profile, interval '4 hours');
  v_bad := pg_temp.line('bad', v_variant, v_profile, interval '3 hours');
  v_all := array[v_refunded, v_cancelled, v_nosub, v_reviewed, v_old, v_ok1, v_ok2, v_ok3, v_bad];

  perform pg_temp.subscribe(t) from unnest(array['refunded', 'cancelled', 'reviewed', 'old', 'ok1', 'ok2', 'ok3', 'bad']) as t;

  alter table public.payment_refunds disable trigger payment_refunds_b_guard_trg;
  insert into public.payment_refunds (receivable_id, original_payment_id, provider, external_id, amount_cents, currency, state, reason, idempotency_key)
  select r.id, p.id, 'stripe', 'l124-refund', 2000, 'EUR', 'succeeded', 'l124', 'l124-refund'
    from public.receivables r join public.payments p on p.receivable_id = r.id
    join public.order_items i on i.order_id = r.order_id where i.id = v_refunded limit 1;
  perform pg_temp.ok(public.review_request_block_reason(v_refunded) = 'refunded', 'fixture: refunded line is blocked as refunded');
  perform pg_temp.ok(public.review_request_block_reason(v_cancelled) = 'cancelled', 'fixture: cancelled');
  perform pg_temp.ok(public.review_request_block_reason(v_nosub) = 'no_consent', 'fixture: not subscribed');

  insert into public.product_reviews (order_item_id, product_id, variant_id, status, deleted_at, locale)
  select v_reviewed, pv.product_id, pv.id, 'deleted', now(), 'en' from public.product_variants pv where pv.id = v_variant;
  perform pg_temp.ok(public.review_request_block_reason(v_reviewed) = 'reviewed', 'fixture: tombstone blocks');

  delete from public.review_requests where order_item_id = any (v_all);
  update public.review_sweep_cursor set after_at = null, after_item = null;

  perform pg_temp.ok(public.review_request_sweep(1000) = 4, 'sweep schedules the eligible lines (ok1, ok2, ok3, bad) in one batch');
  perform pg_temp.ok((select count(*) from public.review_requests where order_item_id = any (array[v_ok1, v_ok2, v_ok3, v_bad]) and status = 'scheduled') = 4,
    'eligible lines have a scheduled request');
  perform pg_temp.ok(not exists (select 1 from public.review_requests where order_item_id = any (array[v_refunded, v_cancelled, v_nosub, v_reviewed, v_old])),
    'ineligible and out-of-window lines have no request');
  perform pg_temp.ok(public.review_request_sweep(1000) = 0, 'second sweep schedules nothing new');
  select * into v_cursor from public.review_sweep_cursor;
  perform pg_temp.ok(v_cursor.after_at is null, 'cursor wraps after a short batch');

  delete from public.review_requests where order_item_id = any (array[v_ok1, v_ok2, v_ok3, v_bad]);
  update public.review_sweep_cursor set after_at = null, after_item = null;
  v_total := 0;
  for v_n in 1..6 loop
    v_total := v_total + public.review_request_sweep(2);
  end loop;
  perform pg_temp.ok(v_total = 4, 'small batches walk past ineligible lines and still schedule every eligible line exactly once');
  perform pg_temp.ok(not exists (select 1 from public.review_requests where order_item_id = any (array[v_refunded, v_cancelled, v_nosub, v_reviewed, v_old])),
    'small batches still skip ineligible lines');

  delete from public.review_requests where order_item_id = any (array[v_ok1, v_ok2, v_ok3, v_bad]);
  update public.review_sweep_cursor set after_at = null, after_item = null;
  create function pg_temp.fail_bad() returns trigger language plpgsql as $f$
  begin
    if new.order_item_id = current_setting('l124.bad')::uuid then
      raise exception 'l124_poison_line';
    end if;
    return new;
  end $f$;
  perform set_config('l124.bad', v_bad::text, true);
  create trigger l124_fail_bad before insert on public.review_requests for each row execute function pg_temp.fail_bad();
  perform pg_temp.ok(public.review_request_sweep(1000) = 3, 'a failing line does not stop the sweep of the others');
  perform pg_temp.ok(not exists (select 1 from public.review_requests where order_item_id = v_bad), 'the failing line has no request');
  drop trigger l124_fail_bad on public.review_requests;
  update public.review_sweep_cursor set after_at = null, after_item = null;
  perform pg_temp.ok(public.review_request_sweep(1000) = 1, 'the failing line is scheduled once it stops failing');
end $$;

do $$
declare
  v_variant uuid := (select id from public.product_variants limit 1);
  v_profile uuid := (select id from public.profiles limit 1);
  v_good uuid; v_poison uuid;
  v_sent int;
  v_token text;
  v_token2 text;
  v_payload jsonb;
begin
  v_poison := pg_temp.line('poison', v_variant, v_profile, interval '2 hours');
  v_good := pg_temp.line('good', v_variant, v_profile, interval '1 hour');
  perform pg_temp.subscribe('poison');
  perform pg_temp.subscribe('good');
  delete from public.review_requests where order_item_id = any (array[v_poison, v_good]);
  insert into public.review_requests (order_item_id, due_at) values (v_poison, now() - interval '2 minutes'), (v_good, now() - interval '1 minute');

  create function pg_temp.fail_job() returns trigger language plpgsql as $f$
  begin
    if new.dedupe_key like 'email.send:review_request:' || current_setting('l124.poison') || ':%' then
      raise exception 'l124_poison_job';
    end if;
    return new;
  end $f$;
  perform set_config('l124.poison', v_poison::text, true);
  create trigger l124_fail_job before insert on public.jobs for each row execute function pg_temp.fail_job();

  perform pg_temp.ok(public.review_request_dispatch(10) = 1, 'run 1: the good row is sent even though the poison row fails');
  perform pg_temp.ok((select status = 'scheduled' and attempts = 1 from public.review_requests where order_item_id = v_poison), 'poison attempt 1 stays scheduled');
  update public.review_requests set due_at = now() - interval '1 minute' where order_item_id = v_poison;
  perform public.review_request_dispatch(10);
  perform pg_temp.ok((select status = 'scheduled' and attempts = 2 from public.review_requests where order_item_id = v_poison), 'poison attempt 2 stays scheduled');
  perform public.review_request_dispatch(10);
  perform pg_temp.ok((select status = 'skipped' and skip_reason = 'dispatch_error' and token_hash is null and attempts = 3
                        from public.review_requests where order_item_id = v_poison), 'poison row is parked as skipped/dispatch_error on attempt 3');
  perform pg_temp.ok(public.review_request_dispatch(10) = 0, 'a parked row is never picked again');
  drop trigger l124_fail_job on public.jobs;

  select payload ->> 'token' into v_token from public.jobs where dedupe_key = 'email.send:review_request:' || v_good::text || ':0';
  perform pg_temp.ok(v_token is not null and public.review_request_live(v_good, v_token), 'good row token is live');
  perform pg_temp.ok(public.review_request_send_failed(v_good, v_token, 'failed'), 'ambiguous failure releases the request');
  perform pg_temp.ok((select status = 'scheduled' and token_hash is null and prev_token_hash is not null from public.review_requests where order_item_id = v_good),
    'request is re-queued and the earlier token is kept as prev');
  perform pg_temp.ok(not public.review_request_live(v_good, v_token), 'the earlier token is no longer the live send token');
  perform pg_temp.ok(public.review_peek(v_token) ->> 'productName' is not null, 'the earlier token still opens the review page while re-queued');

  update public.review_requests set due_at = now() - interval '1 minute' where order_item_id = v_good;
  perform pg_temp.ok(public.review_request_dispatch(10) = 1, 'resend mints a new token');
  select payload ->> 'token' into v_token2 from public.jobs where dedupe_key = 'email.send:review_request:' || v_good::text || ':1';
  perform pg_temp.ok(v_token2 is not null and v_token2 <> v_token and public.review_request_live(v_good, v_token2), 'new token is live');
  perform pg_temp.ok(public.review_peek(v_token) ->> 'productName' is not null and public.review_peek(v_token2) ->> 'productName' is not null,
    'both tokens open the page until one is used');
  perform public.review_submit(v_token, 5, 'Great', true);
  perform pg_temp.ok((select token_used_at is not null and prev_token_hash is null from public.review_requests where order_item_id = v_good),
    'using the earlier token consumes the request and clears prev');
  begin
    perform public.review_peek(v_token2);
    raise exception 'new token must be dead after the earlier one was used';
  exception when others then
    perform pg_temp.ok(sqlerrm = 'review_token_invalid', 'new token refused after use of the earlier one');
  end;
  perform pg_temp.ok(public.review_delete_own(v_token) ->> 'status' = 'deleted', 'delete works with the promoted token');
end $$;

do $$
declare
  v_variant uuid := (select id from public.product_variants limit 1);
  v_profile uuid := (select id from public.profiles limit 1);
  v_item uuid; v_item2 uuid;
  v_email constant text := 'l124-erase@example.com';
  v_account uuid;
  v_token text := repeat('ab', 32);
  v_job uuid;
  v_got jsonb;
  v_prev text;
begin
  v_item := pg_temp.line('erase', v_variant, v_profile, interval '1 hour');
  v_item2 := pg_temp.line('erase2', v_variant, v_profile, interval '1 hour');
  update public.customers set email = v_email where email = 'l124-erase2@example.com';
  perform pg_temp.subscribe('erase');
  insert into public.customer_accounts (email_norm) values (v_email) returning id into v_account;
  insert into public.customer_credentials (account_id, kind) values (v_account, 'email_code');
  insert into public.customer_sessions (account_id, token_hash, method, idle_expires_at, expires_at, step_up_at)
  values (v_account, pg_temp.h('l124-tok'), 'email_code', now() + interval '1 day', now() + interval '2 days', now());

  delete from public.review_requests where order_item_id = any (array[v_item, v_item2]);
  insert into public.product_reviews (order_item_id, product_id, variant_id, rating, body, display_name, locale, status)
  select v_item, pv.product_id, pv.id, 5, 'Loved it', 'Ana', 'en', 'approved' from public.product_variants pv where pv.id = v_variant;
  insert into public.review_requests (order_item_id, due_at, status, sent_at, token_hash, token_expires_at, token_used_at)
  values (v_item, now(), 'sent', now(), public.review_token_hash(v_token), now() + interval '60 days', now());
  insert into public.review_requests (order_item_id, due_at, status, sent_at, token_hash, token_expires_at, prev_token_hash, prev_token_expires_at)
  values (v_item2, now(), 'scheduled', null, null, null, public.review_token_hash(repeat('cd', 32)), now() + interval '60 days');
  v_job := public.jobs_enqueue('email.send', 'email.send:review_request:' || v_item2::text || ':0', jsonb_build_object('template', 'review_request',
             'to', v_email, 'locale', 'pt', 'orderCode', 'MP-ABCD-EFGH', 'productName', 'Print', 'orderItemId', v_item2,
             'subscriberId', gen_random_uuid(), 'token', repeat('cd', 32)));

  v_got := public.customer_account_erase(pg_temp.h('l124-tok'), v_email, pg_temp.h('l124-tomb'));
  perform pg_temp.ok(v_got ->> 'status' = 'ok', 'erase succeeds: ' || v_got::text);
  perform pg_temp.ok((select status = 'deleted' and rating is null and body is null and display_name is null from public.product_reviews where order_item_id = v_item),
    'review became a tombstone');
  perform pg_temp.ok((select count(*) from public.review_requests where order_item_id = any (array[v_item, v_item2]) and status = 'void'
                         and token_hash is null and prev_token_hash is null) = 2, 'requests are void and lose both token hashes');
  perform pg_temp.ok(not exists (select 1 from public.jobs where kind = 'email.send' and payload ->> 'template' = 'review_request' and payload ->> 'token' is not null
                                  and payload ->> 'to' = v_email), 'queued review job lost its token and recipient');
  perform pg_temp.ok(not public.review_request_schedule(v_item2), 'a voided line is not re-scheduled');
  perform pg_temp.ok(public.review_public_list((select product_id from public.product_reviews where order_item_id = v_item))::text is not null, 'public list still works');
  begin
    perform public.review_peek(repeat('cd', 32));
    raise exception 'queued earlier token must be refused after erasure';
  exception when others then
    perform pg_temp.ok(sqlerrm = 'review_token_invalid', 'earlier token refused after erasure');
  end;
end $$;

rollback;
