-- Product reviews, phase 2 (T5): token and public functions. Existing migrations are untouched.
-- Token mechanism: the caller passes the raw token (64 lowercase hex chars, 32 random bytes) minted at send time; the functions hash it
-- (sha256 over the decoded bytes) and look it up in review_requests.token_hash. The raw token is never stored or returned.
--   * peek/submit accept only a token that is: found by hash, status 'sent', not used, not expired. Anything else (unknown, malformed, used,
--     expired, void) raises the same error review_token_invalid, so a caller cannot tell the cases apart.
--   * review_delete_own accepts the same token also after it was used (the token is the proof of authorship until token_expires_at; a void
--     token has no hash, so it never matches). Deleting leaves a tombstone: the line can never be reviewed again.
--   * All functions are security definer, service_role only. Rate limiting is applied by the route layer.
-- Error codes: review_token_invalid, review_rating_invalid, review_body_invalid.

create function public.review_token_hash(p_token text) returns bytea
language sql immutable set search_path = public, pg_temp as $$
  select case when p_token ~ '^[0-9a-f]{64}$' then sha256(decode(p_token, 'hex')) end
$$;

revoke all on function public.review_token_hash(text) from public, anon, authenticated;

create function public.review_peek(p_token text) returns jsonb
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
   where rr.token_hash = v_hash and rr.status = 'sent' and rr.token_used_at is null and rr.token_expires_at > now()
     and not exists (select 1 from public.product_reviews pr where pr.order_item_id = rr.order_item_id);
  if v_result is null then
    raise exception 'review_token_invalid';
  end if;
  return v_result;
end $$;

create function public.review_first_name(p_order uuid) returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select nullif(left(substring(btrim(n) from '^[^[:space:]]+'), 80), '')
    from (
      select coalesce(
        (select c.customer_name from public.shop_checkouts c where c.order_id = p_order order by c.created_at desc limit 1),
        (select cu.name from public.orders o join public.customers cu on cu.id = o.customer_id where o.id = p_order)) as n
    ) s
$$;

revoke all on function public.review_first_name(uuid) from public, anon, authenticated;

create function public.review_submit(p_token text, p_rating int, p_body text, p_anonymous boolean) returns jsonb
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
begin
  if v_hash is null then
    raise exception 'review_token_invalid';
  end if;
  select * into v_req from public.review_requests where token_hash = v_hash for update;
  if not found or v_req.status <> 'sent' or v_req.token_used_at is not null or v_req.token_expires_at <= now() then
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
  update public.review_requests set token_used_at = now() where id = v_req.id;
  insert into public.product_reviews (order_item_id, product_id, variant_id, rating, body, display_name, locale)
  values (v_item.id, v_product, v_item.variant_id, p_rating, v_body,
          case when coalesce(p_anonymous, true) then null else public.review_first_name(v_item.order_id) end,
          coalesce(v_locale, 'pt-PT'))
  returning id into v_review;
  return jsonb_build_object('status', 'pending');
exception when unique_violation then
  raise exception 'review_token_invalid';
end $$;

create function public.review_delete_own(p_token text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_hash bytea := public.review_token_hash(p_token);
  v_req public.review_requests%rowtype;
  v_review public.product_reviews%rowtype;
begin
  if v_hash is null then
    raise exception 'review_token_invalid';
  end if;
  select * into v_req from public.review_requests where token_hash = v_hash for update;
  if not found or v_req.status <> 'sent' or v_req.token_expires_at <= now() or v_req.token_used_at is null then
    raise exception 'review_token_invalid';
  end if;
  select * into v_review from public.product_reviews where order_item_id = v_req.order_item_id for update;
  if not found then
    raise exception 'review_token_invalid';
  end if;
  if v_review.status <> 'deleted' then
    update public.product_reviews
       set status = 'deleted', rating = null, body = null, display_name = null, rejection_reason = null,
           deleted_at = now(), version = version + 1
     where id = v_review.id;
  end if;
  return jsonb_build_object('status', 'deleted');
end $$;

create function public.review_public_list(p_product uuid, p_page int default 1, p_page_size int default 10) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  c_min_count_for_average constant int := 5;
  c_page_size_max constant int := 50;
  v_page int := greatest(coalesce(p_page, 1), 1);
  v_size int := least(greatest(coalesce(p_page_size, 10), 1), c_page_size_max);
  v_count int;
  v_average numeric;
  v_items jsonb;
begin
  if p_product is null then
    return jsonb_build_object('count', 0, 'average', null, 'items', '[]'::jsonb);
  end if;
  select count(*)::int, avg(r.rating)
    into v_count, v_average
    from public.product_reviews r
    join public.products p on p.id = r.product_id
   where r.product_id = p_product and r.status = 'approved' and p.status = 'active';
  select coalesce(jsonb_agg(jsonb_build_object(
           'rating', t.rating, 'body', t.body, 'displayName', t.display_name, 'createdAt', t.created_at) order by t.created_at desc, t.id), '[]'::jsonb)
    into v_items
    from (
      select r.id, r.rating, r.body, r.display_name, r.created_at
        from public.product_reviews r
        join public.products p on p.id = r.product_id
       where r.product_id = p_product and r.status = 'approved' and p.status = 'active'
       order by r.created_at desc, r.id
       limit v_size offset (v_page - 1) * v_size
    ) t;
  return jsonb_build_object(
    'count', v_count,
    'average', case when v_count >= c_min_count_for_average then round(v_average, 2) end,
    'items', v_items);
end $$;

revoke all on function public.review_peek(text) from public, anon, authenticated;
revoke all on function public.review_submit(text, int, text, boolean) from public, anon, authenticated;
revoke all on function public.review_delete_own(text) from public, anon, authenticated;
revoke all on function public.review_public_list(uuid, int, int) from public, anon, authenticated;
grant execute on function public.review_peek(text) to service_role;
grant execute on function public.review_submit(text, int, text, boolean) to service_role;
grant execute on function public.review_delete_own(text) to service_role;
grant execute on function public.review_public_list(uuid, int, int) to service_role;
