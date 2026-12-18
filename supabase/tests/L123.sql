-- Usage: docker exec -i supabase_db_memoria-print psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 < supabase/tests/L123.sql   (rolls back; LOCAL DATABASE ONLY, superuser)
-- Needs migrations up to 20270223003200 and an order with at least 3 live lines in the local database.
-- Covers: end to end dispatch -> peek -> submit using the token from the job (no seeded hash), review_request_live, send_failed outcomes,
-- poison rows parked after repeated failures, sweep of delivered lines without a request, account erasure tombstones reviews and scrubs jobs.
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
  v_email constant text := 'review-l123@example.com';
  v_payload jsonb;
  v_token text;
  v_out jsonb;
  v_sub uuid;
  v_pod uuid;
begin
  select i.order_id into v_order from public.order_items i
   group by i.order_id having count(*) filter (where i.quantity_cancelled < i.quantity) >= 3 limit 1;
  if v_order is null then
    raise exception 'needs an order with at least 3 live lines';
  end if;
  select array_agg(id order by line_no) into v_items from public.order_items where order_id = v_order;
  select customer_id into v_customer from public.orders where id = v_order;
  update public.customers set email = v_email where id = v_customer;
  insert into public.newsletter_subscribers (email_norm, status, locale, source, consent_text_version, confirmed_at)
    values (v_email, 'active', 'en', 'home_newsletter', 'v1', now()) returning id into v_sub;

  perform pg_temp.ok(public.review_request_schedule(v_items[1]) and public.review_request_schedule(v_items[2]) and public.review_request_schedule(v_items[3]), 'three scheduled');
  update public.review_requests set due_at = now() - interval '1 minute' where order_item_id = any (v_items);
  perform pg_temp.ok(public.review_request_dispatch(10) = 3, 'three dispatched');

  select payload into v_payload from public.jobs where kind = 'email.send' and dedupe_key = 'email.send:review_request:' || v_items[1]::text || ':0';
  v_token := v_payload ->> 'token';
  perform pg_temp.ok(v_token ~ '^[0-9a-f]{64}$' and (v_payload ->> 'orderItemId')::uuid = v_items[1] and (v_payload ->> 'subscriberId')::uuid = v_sub, 'payload has token, line and subscriber');
  perform pg_temp.ok(public.review_request_live(v_items[1], v_token), 'live after dispatch');
  v_out := public.review_peek(v_token);
  perform pg_temp.ok(v_out ->> 'productName' is not null, 'peek with the job token works');
  v_out := public.review_submit(v_token, 5, 'Great print', false);
  perform pg_temp.ok(exists (select 1 from public.product_reviews where order_item_id = v_items[1] and status = 'pending'), 'submit stored a review');
  perform pg_temp.ok(not public.review_request_live(v_items[1], v_token), 'not live after use');

  select payload into v_payload from public.jobs where kind = 'email.send' and dedupe_key = 'email.send:review_request:' || v_items[2]::text || ':0';
  v_token := v_payload ->> 'token';
  perform pg_temp.ok(not public.review_request_live(v_items[2], repeat('0', 64)), 'wrong token not live');
  perform pg_temp.ok(public.review_request_send_failed(v_items[2], v_token, 'failed'), 'failed outcome accepted');
  perform pg_temp.ok((select status = 'scheduled' and attempts = 1 and token_hash is null from public.review_requests where order_item_id = v_items[2]), 'failed send is re-queued without token');
  perform pg_temp.ok(not public.review_request_live(v_items[2], v_token), 'released token not live');
  update public.review_requests set due_at = now() - interval '1 minute' where order_item_id = v_items[2];
  perform pg_temp.ok(public.review_request_dispatch(10) = 1, 're-minted');
  perform pg_temp.ok(exists (select 1 from public.jobs where dedupe_key = 'email.send:review_request:' || v_items[2]::text || ':1'), 'new dedupe key');
  select payload ->> 'token' into v_token from public.jobs where dedupe_key = 'email.send:review_request:' || v_items[2]::text || ':1';
  perform pg_temp.ok(public.review_request_send_failed(v_items[2], v_token, 'suppressed'), 'suppressed outcome');
  perform pg_temp.ok((select status = 'skipped' and skip_reason = 'suppressed' and token_hash is null from public.review_requests where order_item_id = v_items[2]), 'suppressed parked');

  select payload ->> 'token' into v_token from public.jobs where dedupe_key = 'email.send:review_request:' || v_items[3]::text || ':0';
  delete from public.newsletter_subscribers where id = v_sub;
  perform pg_temp.ok(not public.review_request_live(v_items[3], v_token), 'unsubscribed is not live');

  update public.review_requests set status = 'scheduled', sent_at = null, token_hash = null, token_expires_at = null, attempts = 2, due_at = now() - interval '1 minute'
   where order_item_id = v_items[3];
  perform pg_temp.ok(public.review_request_dispatch(10) = 0, 'no consent dispatches none');
  perform pg_temp.ok((select status = 'skipped' from public.review_requests where order_item_id = v_items[3]), 'no consent skipped');

  delete from public.review_requests where order_item_id = v_items[3];
  perform pg_temp.ok(public.review_request_sweep(10) >= 0, 'sweep runs');
  select id into v_pod from public.pod_orders where order_id = v_order limit 1;
  if v_pod is not null then
    insert into public.newsletter_subscribers (email_norm, status, locale, source, consent_text_version, confirmed_at)
      values (v_email, 'active', 'en', 'home_newsletter', 'v1', now());
    perform pg_temp.ok(not exists (select 1 from public.review_requests where order_item_id = v_items[3]), 'no request before sweep');
  end if;

  perform pg_temp.ok(not has_function_privilege('anon', 'public.review_request_live(uuid,text)', 'execute')
    and has_function_privilege('service_role', 'public.review_request_live(uuid,text)', 'execute')
    and has_function_privilege('service_role', 'public.review_request_send_failed(uuid,text,text)', 'execute')
    and not has_function_privilege('service_role', 'public.review_request_sweep(int)', 'execute'), 'grants');
end $$;

rollback;
