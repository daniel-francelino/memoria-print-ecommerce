-- Product reviews, integrity fixes (security + integrity audits). Earlier review migrations are untouched.
--   * H1/C1: dispatch stores public.review_token_hash(token), the same function peek/submit/delete use. Rows dispatched by the previous
--     version of this function (hash of the hex text) are reset to 'scheduled' below. No production rows exist (local databases only).
--   * M2: review_request_live(item, token) is the send-time re-check (request still sent with this token, line eligible, subscriber active).
--     The newsletter unsubscribe deletes the subscriber row, so a queued e-mail is dropped by this check.
--   * Send outcome feedback: review_request_send_failed(item, token, outcome) releases the token when the e-mail was not delivered
--     ('failed' re-queues with attempts + 1, 'dropped' and 'suppressed' park the request as skipped).
--   * Poison rows: attempts counter; after c_max_attempts failures the row is parked as skipped/dispatch_error and no longer blocks newer rows.
--   * Sweep: review_request_sweep schedules requests for recently delivered lines that have none (the delivered trigger only warns on error).
--     The dedupe key of the e-mail job includes the attempt number, so a re-queued request can enqueue again.

alter table public.review_requests add column attempts int not null default 0;

update public.review_requests
   set status = 'scheduled', sent_at = null, token_hash = null, token_expires_at = null, due_at = now()
 where status = 'sent' and token_used_at is null
   and not exists (select 1 from public.product_reviews pr where pr.order_item_id = review_requests.order_item_id);

create function public.review_request_live(p_item uuid, p_token text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select p_item is not null and public.review_token_hash(p_token) is not null
     and exists (
       select 1 from public.review_requests rr
        where rr.order_item_id = p_item and rr.status = 'sent' and rr.token_used_at is null
          and rr.token_expires_at > now() and rr.token_hash = public.review_token_hash(p_token))
     and public.review_request_block_reason(p_item) is null
$$;

create function public.review_request_send_failed(p_item uuid, p_token text, p_outcome text) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_max_attempts constant int := 3;
  v_hash bytea := public.review_token_hash(p_token);
  v_req public.review_requests%rowtype;
begin
  if p_item is null or v_hash is null or p_outcome is null or p_outcome not in ('failed', 'dropped', 'suppressed') then
    return false;
  end if;
  select * into v_req from public.review_requests
   where order_item_id = p_item and token_hash = v_hash and status = 'sent' and token_used_at is null for update;
  if not found then
    return false;
  end if;
  if p_outcome = 'failed' and v_req.attempts + 1 < c_max_attempts then
    update public.review_requests
       set status = 'scheduled', sent_at = null, token_hash = null, token_expires_at = null,
           attempts = attempts + 1, due_at = now() + interval '1 hour'
     where id = v_req.id;
  else
    update public.review_requests
       set status = 'skipped', token_hash = null, token_expires_at = null, attempts = attempts + 1,
           skip_reason = case p_outcome when 'suppressed' then 'suppressed' when 'dropped' then 'dropped' else 'send_failed' end
     where id = v_req.id;
  end if;
  return true;
end $$;

create function public.review_request_sweep(p_limit int default 200) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_item uuid;
  n int := 0;
begin
  if p_limit is null or p_limit not between 1 and 1000 then
    raise exception 'review_sweep_invalid';
  end if;
  for v_item in
    select distinct poi.order_item_id
      from public.pod_orders po
      join public.pod_order_items poi on poi.pod_order_id = po.id
     where po.state = 'delivered' and po.updated_at > now() - interval '14 days'
       and not exists (select 1 from public.review_requests rr where rr.order_item_id = poi.order_item_id)
     limit p_limit
  loop
    if public.review_request_schedule(v_item) then
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;

create or replace function public.review_request_dispatch(p_limit int default 50) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_ttl constant interval := interval '60 days';
  c_max_attempts constant int := 3;
  r record;
  v_reason text;
  v_token text;
  v_sent int := 0;
  v_email text;
  v_subscriber uuid;
begin
  if p_limit is null or p_limit not between 1 and 500 then
    raise exception 'review_dispatch_invalid';
  end if;
  begin
    perform public.review_request_sweep();
  exception when others then
    raise warning 'review_sweep_failed %', sqlstate;
  end;
  for r in
    select q.id, q.order_item_id, q.attempts from public.review_requests q
     where q.status = 'scheduled' and q.due_at <= now() and q.attempts < c_max_attempts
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
      select public.review_request_email(o.id) into v_email
        from public.order_items i join public.orders o on o.id = i.order_id where i.id = r.order_item_id;
      select s.id into v_subscriber from public.newsletter_subscribers s where s.email_norm = v_email and s.status = 'active';
      if v_subscriber is null then
        update public.review_requests set status = 'skipped', skip_reason = 'no_consent' where id = r.id;
        continue;
      end if;
      v_token := encode(extensions.gen_random_bytes(32), 'hex');
      update public.review_requests
         set status = 'sent', sent_at = now(),
             token_hash = public.review_token_hash(v_token), token_expires_at = now() + c_ttl
       where id = r.id;
      perform public.jobs_enqueue('email.send', 'email.send:review_request:' || r.order_item_id::text || ':' || r.attempts::text, jsonb_build_object(
        'template', 'review_request',
        'to', v_email,
        'locale', coalesce((select c.locale from public.shop_checkouts c join public.order_items i on i.order_id = c.order_id
                             where i.id = r.order_item_id order by c.created_at desc limit 1), 'pt'),
        'orderCode', (select o.public_code from public.order_items i join public.orders o on o.id = i.order_id where i.id = r.order_item_id),
        'productName', (select i.product_name from public.order_items i where i.id = r.order_item_id),
        'orderItemId', r.order_item_id,
        'subscriberId', v_subscriber,
        'token', v_token), null, 5);
      v_sent := v_sent + 1;
    exception when others then
      raise warning 'review_dispatch_failed % %', sqlstate, r.order_item_id;
      update public.review_requests
         set attempts = attempts + 1,
             status = case when attempts + 1 >= c_max_attempts then 'skipped' else status end,
             skip_reason = case when attempts + 1 >= c_max_attempts then 'dispatch_error' else skip_reason end
       where id = r.id;
    end;
  end loop;
  return v_sent;
end $$;

revoke all on function public.review_request_live(uuid, text) from public, anon, authenticated;
revoke all on function public.review_request_send_failed(uuid, text, text) from public, anon, authenticated;
revoke all on function public.review_request_sweep(int) from public, anon, authenticated, service_role;
grant execute on function public.review_request_live(uuid, text) to service_role;
grant execute on function public.review_request_send_failed(uuid, text, text) to service_role;
