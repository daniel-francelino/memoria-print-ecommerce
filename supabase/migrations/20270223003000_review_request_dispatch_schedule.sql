-- Product reviews, T7: periodic dispatch of review request e-mails.
--   * review_request_dispatch is replaced (same signature and grants) so the e-mail payload also carries the newsletter subscriber id,
--     which the handler turns into the List-Unsubscribe link of this marketing e-mail. Nothing else changes.
--   * pg_cron enqueues the reviews.dispatch job every 10 minutes, bucketed so one run exists per window.
--     The queue is drained by POST /api/jobs/tick; the token is scrubbed from each email.send payload after the send.

create or replace function public.review_request_dispatch(p_limit int default 50) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_ttl constant interval := interval '60 days';
  r record;
  v_reason text;
  v_token text;
  v_sent int := 0;
  v_email text;
begin
  if p_limit is null or p_limit not between 1 and 500 then
    raise exception 'review_dispatch_invalid';
  end if;
  for r in
    select q.id, q.order_item_id from public.review_requests q
     where q.status = 'scheduled' and q.due_at <= now()
     order by q.due_at limit p_limit for update skip locked
  loop
    begin
      v_reason := public.review_request_block_reason(r.order_item_id);
      if v_reason is not null then
        update public.review_requests
           set status = case when v_reason in ('cancelled', 'refunded') then 'void' else 'skipped' end,
               skip_reason = case when v_reason in ('cancelled', 'refunded') then null else v_reason end
         where id = r.id;
        continue;
      end if;
      v_token := encode(extensions.gen_random_bytes(32), 'hex');
      update public.review_requests
         set status = 'sent', sent_at = now(),
             token_hash = sha256(convert_to(v_token, 'utf8')), token_expires_at = now() + c_ttl
       where id = r.id;
      select public.review_request_email(o.id) into v_email
        from public.order_items i join public.orders o on o.id = i.order_id where i.id = r.order_item_id;
      perform public.jobs_enqueue('email.send', 'email.send:review_request:' || r.order_item_id::text, jsonb_build_object(
        'template', 'review_request',
        'to', v_email,
        'locale', coalesce((select c.locale from public.shop_checkouts c join public.order_items i on i.order_id = c.order_id
                             where i.id = r.order_item_id order by c.created_at desc limit 1), 'pt'),
        'orderCode', (select o.public_code from public.order_items i join public.orders o on o.id = i.order_id where i.id = r.order_item_id),
        'productName', (select i.product_name from public.order_items i where i.id = r.order_item_id),
        'subscriberId', (select s.id from public.newsletter_subscribers s where s.email_norm = v_email),
        'token', v_token), null, 5);
      v_sent := v_sent + 1;
    exception when others then
      raise warning 'review_dispatch_failed %', sqlstate;
    end;
  end loop;
  return v_sent;
end $$;

do $$
begin
  create extension if not exists pg_cron;
  if exists (select 1 from cron.job where jobname = 'reviews-dispatch') then
    perform cron.unschedule('reviews-dispatch');
  end if;
  perform cron.schedule(
    'reviews-dispatch',
    '*/10 * * * *',
    $cmd$select public.jobs_enqueue('reviews.dispatch', 'reviews.dispatch:' || floor(extract(epoch from now()) / 600)::bigint::text)$cmd$
  );
exception
  when undefined_file or feature_not_supported or insufficient_privilege or invalid_schema_name or undefined_table then
    raise notice 'pg_cron unavailable (%): enqueue reviews.dispatch (every 10 min) another way.', sqlerrm;
end $$;
