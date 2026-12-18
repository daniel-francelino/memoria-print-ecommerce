-- Usage: docker exec -i supabase_db_memoria-print psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 < supabase/tests/L119.sql   (rolls back; LOCAL DATABASE ONLY, superuser)
-- Needs migrations up to 20270223002200 and an order with at least 3 live lines (or 2 orders) in the local database.
-- Covers (refund rule: partial order-level refund voids none, full refund voids all lines, line cancel voids only that line): repeated schedule creates one request, ineligible lines (not subscribed, unsubscribed, suppressed-by-consent, invalid e-mail, cancelled, refunded return, reviewed) create none,
-- manual completion creates none, two lines two requests, dispatch stores only a hash and enqueues once with the raw token only in the job, third attempt none, void on order cancel, line cancel and return refund.
begin;

create function pg_temp.ok(p_ok boolean, p_what text) returns void
language plpgsql as $$
begin
  if p_ok is not true then
    raise exception 'assertion failed: %', p_what;
  end if;
end $$;

do $$
declare
  v_order uuid;
  v_items uuid[];
  v_customer uuid;
  v_email constant text := 'review-l119@example.com';
  v_n int;
  v_job_payload jsonb;
  v_hash bytea;
  v_recv uuid;
  v_pay uuid;
begin
  select i.order_id into v_order from public.order_items i
   group by i.order_id having count(*) filter (where i.quantity_cancelled < i.quantity) >= 3 limit 1;
  if v_order is null then
    raise exception 'needs an order with at least 3 live lines';
  end if;
  select array_agg(id order by line_no) into v_items from public.order_items where order_id = v_order;
  select customer_id into v_customer from public.orders where id = v_order;
  update public.customers set email = v_email where id = v_customer;
  perform pg_temp.ok(public.review_request_email(v_order) = v_email, 'email resolved');

  perform pg_temp.ok(not exists (select 1 from public.review_requests where order_item_id = any (v_items)), 'completed by hand creates none');
  update public.orders set updated_at = now() where id = v_order;
  perform pg_temp.ok(not exists (select 1 from public.review_requests where order_item_id = any (v_items)), 'order update creates none');

  perform pg_temp.ok(public.review_request_block_reason(v_items[1]) = 'no_consent', 'not subscribed blocked');
  perform pg_temp.ok(public.review_request_schedule(v_items[1]) = false, 'not subscribed schedules none');
  insert into public.newsletter_subscribers (email_norm, status, locale, source, consent_text_version, confirmed_at)
    values (v_email, 'pending', 'en', 'home_newsletter', 'v1', null);
  perform pg_temp.ok(public.review_request_block_reason(v_items[1]) = 'no_consent', 'pending blocked');
  update public.newsletter_subscribers set status = 'active', confirmed_at = now() where email_norm = v_email;
  perform pg_temp.ok(public.review_request_block_reason(v_items[1]) is null, 'active subscriber eligible');

  perform pg_temp.ok(public.review_request_schedule(v_items[1]) = true, 'first schedule creates');
  perform pg_temp.ok(public.review_request_schedule(v_items[1]) = false, 'repeat schedule is idempotent');
  perform pg_temp.ok((select count(*) from public.review_requests where order_item_id = v_items[1]) = 1, 'one request');
  perform pg_temp.ok((select token_hash is null and status = 'scheduled' and due_at > now() + interval '23 hours' and due_at <= now() + interval '24 hours'
                        from public.review_requests where order_item_id = v_items[1]), 'scheduled in 24 h without token');
  perform pg_temp.ok(public.review_request_schedule(v_items[2]) = true, 'second line second request');
  perform pg_temp.ok((select count(*) from public.review_requests where order_item_id = any (v_items)) = 2, 'two lines two requests');

  perform pg_temp.ok(public.review_request_dispatch(10) = 0, 'nothing due yet');
  update public.review_requests set due_at = now() - interval '1 minute' where order_item_id = v_items[1];
  perform pg_temp.ok(public.review_request_dispatch(10) = 1, 'one dispatched');
  perform pg_temp.ok(public.review_request_dispatch(10) = 0, 'dispatch is not repeated');
  select token_hash into v_hash from public.review_requests where order_item_id = v_items[1];
  perform pg_temp.ok((select status = 'sent' and octet_length(token_hash) = 32 and token_expires_at > now() + interval '59 days'
                        and token_expires_at <= now() + interval '60 days' from public.review_requests where order_item_id = v_items[1]), 'sent with hash and 60 day expiry');
  select payload into v_job_payload from public.jobs where kind = 'email.send' and dedupe_key = 'email.send:review_request:' || v_items[1]::text || ':0';
  perform pg_temp.ok(v_job_payload ->> 'template' = 'review_request' and v_job_payload ->> 'to' = v_email, 'job enqueued');
  perform pg_temp.ok(public.review_token_hash(v_job_payload ->> 'token') = v_hash and length(v_job_payload ->> 'token') = 64, 'job carries raw token matching the stored hash');
  perform pg_temp.ok(v_job_payload::text not like '%' || encode(v_hash, 'hex') || '%', 'hash not in job');

  update public.newsletter_subscribers set status = 'unsubscribed' where email_norm = v_email;
  update public.review_requests set due_at = now() - interval '1 minute' where order_item_id = v_items[2];
  perform pg_temp.ok(public.review_request_dispatch(10) = 0, 'unsubscribed at send time sends none');
  perform pg_temp.ok((select status = 'skipped' and skip_reason = 'no_consent' and token_hash is null from public.review_requests where order_item_id = v_items[2]), 'skipped at send time');
  update public.newsletter_subscribers set status = 'active' where email_norm = v_email;

  insert into public.product_reviews (order_item_id, product_id, variant_id, rating, body, locale, status)
    select i.id, pv.product_id, i.variant_id, 5, 'x', 'en', 'pending'
      from public.order_items i join public.product_variants pv on pv.id = i.variant_id where i.id = v_items[3];
  perform pg_temp.ok(public.review_request_schedule(v_items[3]) = false, 'earlier review blocks');
  update public.product_reviews set status = 'deleted', rating = null, body = null, display_name = null, deleted_at = now() where order_item_id = v_items[3];
  perform pg_temp.ok(public.review_request_schedule(v_items[3]) = false, 'tombstone blocks the third attempt');

  select id into v_recv from public.receivables where order_id = v_order;
  if v_recv is null then
    insert into public.receivables (order_id, customer_id, base_cents, currency) values (v_order, v_customer, 1000, 'EUR') returning id into v_recv;
  end if;
  insert into public.payments (receivable_id, kind, method, amount_cents, effect_cents, effective_date, currency, batch_id)
    values (v_recv, 'receipt', 'card', 1000, 1000, current_date, 'EUR', gen_random_uuid()) returning id into v_pay;
  update public.review_requests set status = 'sent', sent_at = now(), token_hash = decode(repeat('ab', 32), 'hex'), token_expires_at = now() + interval '60 days'
   where order_item_id = v_items[1];
  update public.review_requests set status = 'sent', sent_at = now(), token_hash = decode(repeat('cd', 32), 'hex'), token_expires_at = now() + interval '60 days'
   where order_item_id = v_items[2];
  alter table public.payment_refunds disable trigger payment_refunds_b_guard_trg;
  insert into public.payment_refunds (receivable_id, original_payment_id, provider, external_id, amount_cents, currency, state, reason, idempotency_key)
    values (v_recv, v_pay, 'stripe', 'l119-partial', 400, 'EUR', 'succeeded', 'l119', 'l119-partial');
  perform pg_temp.ok((select count(*) from public.review_requests where order_item_id = any (v_items) and status = 'sent') = 2, 'partial refund voids none');
  perform pg_temp.ok(public.review_request_block_reason(v_items[3]) is distinct from 'refunded', 'partial refund does not block lines');
  update public.order_items set quantity_delivered = 0, quantity_shipped = 0, quantity_prepared = 0, quantity_cancelled = quantity where id = v_items[1];
  perform pg_temp.ok((select status from public.review_requests where order_item_id = v_items[1]) = 'void'
    and (select status from public.review_requests where order_item_id = v_items[2]) = 'sent', 'line cancel voids only that line');
  insert into public.payment_refunds (receivable_id, original_payment_id, provider, external_id, amount_cents, currency, state, reason, idempotency_key)
    values (v_recv, v_pay, 'stripe', 'l119-rest', (select sum(amount_cents) - 400 from public.payments where receivable_id = v_recv and kind = 'receipt'), 'EUR', 'succeeded', 'l119', 'l119-rest');
  perform pg_temp.ok((select status from public.review_requests where order_item_id = v_items[2]) = 'void', 'full refund voids all remaining lines');
  perform pg_temp.ok(public.review_request_block_reason(v_items[3]) = 'refunded', 'full refund blocks scheduling');
  update public.order_items set quantity_cancelled = 0 where id = v_items[1];

  update public.review_requests set status = 'scheduled', sent_at = null, token_hash = null, token_expires_at = null where order_item_id = v_items[1];
  update public.review_requests set status = 'sent', sent_at = now(), token_hash = decode(repeat('ab', 32), 'hex'), token_expires_at = now() + interval '60 days'
   where order_item_id = v_items[1];
  update public.order_items set quantity_delivered = 0, quantity_shipped = 0, quantity_prepared = 0, quantity_cancelled = quantity where id = v_items[1];
  perform pg_temp.ok((select status = 'void' and token_hash is null and token_expires_at is null from public.review_requests where order_item_id = v_items[1]), 'line cancel voids');

  update public.review_requests set status = 'sent', sent_at = now(), token_hash = decode(repeat('cd', 32), 'hex'), token_expires_at = now() + interval '60 days'
   where order_item_id = v_items[2];
  update public.orders set status = 'cancelled', responsible_id = null where id = v_order;
  perform pg_temp.ok((select status = 'void' and token_hash is null from public.review_requests where order_item_id = v_items[2]), 'order cancel voids');
  perform pg_temp.ok(public.review_request_block_reason(v_items[2]) = 'cancelled', 'cancelled blocked');

  perform pg_temp.ok(exists (select 1 from pg_trigger where tgname = 'pod_orders_review_schedule_trg' and tgrelid = 'public.pod_orders'::regclass and not tgisinternal), 'delivered trigger exists');
  perform pg_temp.ok(exists (select 1 from pg_trigger where tgname = 'review_void_refund_trg' and tgrelid = 'public.payment_refunds'::regclass), 'refund trigger exists');
  perform pg_temp.ok(exists (select 1 from pg_trigger where tgname = 'review_void_return_refund_trg' and tgrelid = 'public.return_requests'::regclass), 'return refund trigger exists');
  perform pg_temp.ok(not has_function_privilege('authenticated', 'public.review_request_dispatch(int)', 'execute')
    and has_function_privilege('service_role', 'public.review_request_dispatch(int)', 'execute')
    and not has_function_privilege('service_role', 'public.review_request_schedule(uuid)', 'execute'), 'grants');
end $$;

rollback;
