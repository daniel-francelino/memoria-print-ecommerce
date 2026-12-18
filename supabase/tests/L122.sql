-- Usage: docker exec -i supabase_db_memoria-print psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 < supabase/tests/L122.sql   (rolls back; LOCAL DATABASE ONLY, superuser)
-- Needs migrations up to 20270223003000 and an order with at least 1 live line in the local database.
-- Covers: pg_cron job reviews-dispatch every 10 minutes enqueuing reviews.dispatch with a bucketed dedupe key (same bucket one job, no payload), dispatch payload carries the subscriber id and the raw token only in the email job.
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
  v_cmd text;
  v_schedule text;
  v_first uuid;
  v_second uuid;
  v_order uuid;
  v_item uuid;
  v_customer uuid;
  v_sub uuid;
  v_email constant text := 'review-l122@example.com';
  v_payload jsonb;
begin
  select schedule, command into v_schedule, v_cmd from cron.job where jobname = 'reviews-dispatch';
  perform pg_temp.ok(v_schedule = '*/10 * * * *', 'cron runs every 10 minutes');
  execute v_cmd into v_first;
  execute v_cmd into v_second;
  perform pg_temp.ok(v_first is not null and v_first = v_second, 'same bucket enqueues one job');
  perform pg_temp.ok((select kind = 'reviews.dispatch' and dedupe_key like 'reviews.dispatch:%' and payload = '{}'::jsonb and state = 'queued'
                        from public.jobs where id = v_first), 'job kind, dedupe key and empty payload');

  select i.order_id into v_order from public.order_items i where i.quantity_cancelled < i.quantity limit 1;
  if v_order is null then
    raise exception 'needs an order with at least 1 live line';
  end if;
  select id into v_item from public.order_items where order_id = v_order and quantity_cancelled < quantity order by line_no limit 1;
  select customer_id into v_customer from public.orders where id = v_order;
  update public.customers set email = v_email where id = v_customer;
  insert into public.newsletter_subscribers (email_norm, status, locale, source, consent_text_version, confirmed_at)
    values (v_email, 'active', 'en', 'home_newsletter', 'v1', now()) returning id into v_sub;
  perform pg_temp.ok(public.review_request_schedule(v_item) = true, 'scheduled');
  update public.review_requests set due_at = now() - interval '1 minute' where order_item_id = v_item;
  perform pg_temp.ok(public.review_request_dispatch(10) >= 1, 'dispatched');
  select payload into v_payload from public.jobs where dedupe_key = 'email.send:review_request:' || v_item::text || ':0';
  perform pg_temp.ok(v_payload ->> 'template' = 'review_request' and (v_payload ->> 'subscriberId')::uuid = v_sub, 'payload carries subscriber id');
  perform pg_temp.ok(length(v_payload ->> 'token') = 64 and length(v_payload ->> 'productName') > 0, 'payload carries token and product name');
end $$;

rollback;
