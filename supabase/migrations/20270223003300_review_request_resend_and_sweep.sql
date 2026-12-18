-- Product reviews, recheck fixes N1 and N2. Earlier migrations are untouched.
--   * N1: a send that failed after the provider may have accepted it ('failed' outcome) re-queues the request with a new token. The earlier token
--     stays valid (prev_token_hash) until the new one is used, the request is deleted or voided, or it expires, so the customer never holds
--     only a dead link. The e-mail provider idempotency key is stable per line (application code), so a duplicate is also deduplicated there.
--     Using either token promotes it and clears the other.
--   * N2: review_request_sweep walks the delivered lines with a persisted cursor (delivery time, line id), a bounded batch per run, and
--     one failing line cannot stop the others. Lines that never become eligible no longer starve the rest: the cursor moves past them
--     and wraps to the start of the 14 day window after the last batch.

alter table public.review_requests
  add column prev_token_hash bytea check (prev_token_hash is null or octet_length(prev_token_hash) = 32),
  add column prev_token_expires_at timestamptz;
alter table public.review_requests
  add constraint review_requests_prev_token_pair_check check ((prev_token_hash is null) = (prev_token_expires_at is null));
create index review_requests_prev_token_idx on public.review_requests (prev_token_hash) where prev_token_hash is not null;

create function public.review_requests_prev_guard() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if new.status not in ('scheduled', 'sent') or new.token_used_at is not null then
    new.prev_token_hash := null;
    new.prev_token_expires_at := null;
  end if;
  return new;
end $$;

create trigger review_requests_prev_guard_trg
  before update on public.review_requests
  for each row execute function public.review_requests_prev_guard();

create or replace function public.review_peek(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_hash bytea := public.review_token_hash(p_token);
  v_result jsonb;
begin
  if v_hash is null then
    raise exception 'review_token_invalid';
  end if;
  select jsonb_build_object(
           'productName', oi.product_name,
           'variantLabel', oi.description,
           'bodyMax', 2000,
           'canShowFirstName', public.review_first_name(oi.order_id) is not null)
    into v_result
    from public.review_requests rr
    join public.order_items oi on oi.id = rr.order_item_id
   where rr.token_used_at is null
     and ((rr.token_hash = v_hash and rr.status = 'sent' and rr.token_expires_at > now())
          or (rr.prev_token_hash = v_hash and rr.status in ('scheduled', 'sent') and rr.prev_token_expires_at > now()))
     and not exists (select 1 from public.product_reviews pr where pr.order_item_id = rr.order_item_id);
  if v_result is null then
    raise exception 'review_token_invalid';
  end if;
  return v_result;
end $$;

create or replace function public.review_submit(p_token text, p_rating int, p_body text, p_anonymous boolean) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_body_max constant int := 2000;
  v_hash bytea := public.review_token_hash(p_token);
  v_req public.review_requests%rowtype;
  v_item public.order_items%rowtype;
  v_product uuid;
  v_body text := btrim(coalesce(p_body, ''));
  v_locale text;
  v_review uuid;
  v_via_prev boolean;
begin
  if v_hash is null then
    raise exception 'review_token_invalid';
  end if;
  select * into v_req from public.review_requests where token_hash = v_hash or prev_token_hash = v_hash for update;
  if not found or v_req.token_used_at is not null then
    raise exception 'review_token_invalid';
  end if;
  v_via_prev := coalesce(v_req.prev_token_hash = v_hash, false);
  if v_via_prev and not (v_req.status in ('scheduled', 'sent') and v_req.prev_token_expires_at > now()) then
    raise exception 'review_token_invalid';
  end if;
  if not v_via_prev and not (v_req.status = 'sent' and v_req.token_expires_at > now()) then
    raise exception 'review_token_invalid';
  end if;
  if p_rating is null or p_rating not between 1 and 5 then
    raise exception 'review_rating_invalid';
  end if;
  if char_length(v_body) not between 1 and c_body_max then
    raise exception 'review_body_invalid';
  end if;
  select * into v_item from public.order_items where id = v_req.order_item_id;
  select pv.product_id into v_product from public.product_variants pv where pv.id = v_item.variant_id;
  select case split_part(lower(c.locale), '-', 1) when 'en' then 'en' when 'es' then 'es' else 'pt-PT' end
    into v_locale
    from public.shop_checkouts c where c.order_id = v_item.order_id order by c.created_at desc limit 1;
  if v_via_prev then
    update public.review_requests
       set status = 'sent', sent_at = coalesce(sent_at, now()), token_hash = prev_token_hash, token_expires_at = prev_token_expires_at,
           token_used_at = now()
     where id = v_req.id;
  else
    update public.review_requests set token_used_at = now() where id = v_req.id;
  end if;
  insert into public.product_reviews (order_item_id, product_id, variant_id, rating, body, display_name, locale)
  values (v_item.id, v_product, v_item.variant_id, p_rating, v_body,
          case when coalesce(p_anonymous, true) then null else public.review_first_name(v_item.order_id) end,
          coalesce(v_locale, 'pt-PT'))
  returning id into v_review;
  return jsonb_build_object('status', 'pending');
exception when unique_violation then
  raise exception 'review_token_invalid';
end $$;

create or replace function public.review_request_send_failed(p_item uuid, p_token text, p_outcome text) returns boolean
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
       set status = 'scheduled', sent_at = null,
           prev_token_hash = v_req.token_hash, prev_token_expires_at = v_req.token_expires_at,
           token_hash = null, token_expires_at = null,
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

create table public.review_sweep_cursor (
  id boolean primary key default true check (id),
  after_at timestamptz,
  after_item uuid
);
insert into public.review_sweep_cursor (id) values (true);
alter table public.review_sweep_cursor enable row level security;
revoke all on table public.review_sweep_cursor from public, anon, authenticated, service_role;

create or replace function public.review_request_sweep(p_limit int default 200) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_window constant interval := interval '14 days';
  c_min_item constant uuid := '00000000-0000-0000-0000-000000000000';
  cur public.review_sweep_cursor%rowtype;
  r record;
  v_from timestamptz;
  v_item uuid;
  v_at timestamptz;
  v_seen int := 0;
  n int := 0;
begin
  if p_limit is null or p_limit not between 1 and 1000 then
    raise exception 'review_sweep_invalid';
  end if;
  select * into cur from public.review_sweep_cursor where id for update skip locked;
  if not found then
    return 0;
  end if;
  v_from := now() - c_window;
  if cur.after_at is null or cur.after_at < v_from then
    cur.after_at := v_from;
    cur.after_item := c_min_item;
  end if;
  for r in
    select poi.order_item_id as item, max(po.updated_at) as delivered_at
      from public.pod_orders po
      join public.pod_order_items poi on poi.pod_order_id = po.id
     where po.state = 'delivered' and po.updated_at >= cur.after_at
       and not exists (select 1 from public.review_requests rr where rr.order_item_id = poi.order_item_id)
     group by poi.order_item_id
    having (max(po.updated_at), poi.order_item_id) > (cur.after_at, cur.after_item)
     order by max(po.updated_at), poi.order_item_id
     limit p_limit
  loop
    v_seen := v_seen + 1;
    v_item := r.item;
    v_at := r.delivered_at;
    begin
      if public.review_request_schedule(r.item) then
        n := n + 1;
      end if;
    exception when others then
      raise warning 'review_sweep_line_failed % %', sqlstate, r.item;
    end;
  end loop;
  if v_seen < p_limit then
    update public.review_sweep_cursor set after_at = null, after_item = null where id;
  else
    update public.review_sweep_cursor set after_at = v_at, after_item = v_item where id;
  end if;
  return n;
end $$;

revoke all on function public.review_requests_prev_guard() from public, anon, authenticated, service_role;
revoke all on function public.review_request_sweep(int) from public, anon, authenticated, service_role;
