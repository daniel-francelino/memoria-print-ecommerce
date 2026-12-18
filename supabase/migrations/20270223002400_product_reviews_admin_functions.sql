-- Product reviews, phase 2 (T5): moderation functions. Existing migrations are untouched.
-- Guarded by has_action('orders.moderate_reviews'); callable by authenticated sessions only through that guard. Version-checked.
-- Error codes: forbidden, review_status_invalid, review_not_found, review_reason_invalid, review_transition_invalid, version_conflict.

create function public.review_admin_list(p_status text, p_limit int default 50, p_offset int default 0) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_result jsonb;
begin
  if not public.has_action('orders.moderate_reviews') then
    raise exception 'forbidden';
  end if;
  if p_status is null or p_status not in ('pending', 'approved', 'rejected') then
    raise exception 'review_status_invalid';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', t.id, 'version', t.version, 'status', t.status, 'rating', t.rating, 'body', t.body,
           'displayName', t.display_name, 'locale', t.locale, 'createdAt', t.created_at,
           'rejectionReason', t.rejection_reason, 'moderatedAt', t.moderated_at,
           'productName', t.product_name, 'variantLabel', t.description, 'orderCode', t.public_code)
           order by t.created_at, t.id), '[]'::jsonb)
    into v_result
    from (
      select r.id, r.version, r.status, r.rating, r.body, r.display_name, r.locale, r.created_at, r.rejection_reason,
             r.moderated_at, oi.product_name, oi.description, o.public_code
        from public.product_reviews r
        join public.order_items oi on oi.id = r.order_item_id
        join public.orders o on o.id = oi.order_id
       where r.status = p_status
       order by r.created_at, r.id
       limit least(greatest(coalesce(p_limit, 50), 1), 200) offset greatest(coalesce(p_offset, 0), 0)
    ) t;
  return v_result;
end $$;

create function public.review_admin_moderate(p_id uuid, p_version int, p_to text, p_reason text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_review public.product_reviews%rowtype;
  v_reason text := btrim(coalesce(p_reason, ''));
begin
  if not public.has_action('orders.moderate_reviews') then
    raise exception 'forbidden';
  end if;
  if p_to is null or p_to not in ('approved', 'rejected', 'deleted') then
    raise exception 'review_status_invalid';
  end if;
  if p_to = 'rejected' and char_length(v_reason) not between 3 and 500 then
    raise exception 'review_reason_invalid';
  end if;
  select * into v_review from public.product_reviews where id = p_id for update;
  if not found then
    raise exception 'review_not_found';
  end if;
  if v_review.version <> p_version then
    raise exception 'version_conflict';
  end if;
  if v_review.status = 'deleted' or v_review.status = p_to then
    raise exception 'review_transition_invalid';
  end if;
  if p_to = 'deleted' then
    update public.product_reviews
       set status = 'deleted', rating = null, body = null, display_name = null, rejection_reason = null,
           deleted_at = now(), moderated_by = auth.uid(), moderated_at = now(), version = version + 1
     where id = p_id;
  else
    update public.product_reviews
       set status = p_to, rejection_reason = case when p_to = 'rejected' then v_reason end,
           moderated_by = auth.uid(), moderated_at = now(), version = version + 1
     where id = p_id;
  end if;
  return jsonb_build_object('id', p_id, 'status', p_to, 'version', v_review.version + 1);
end $$;

create function public.review_admin_approve(p_id uuid, p_version int) returns jsonb
language sql security definer set search_path = public, pg_temp as $$
  select public.review_admin_moderate(p_id, p_version, 'approved', null)
$$;

create function public.review_admin_reject(p_id uuid, p_version int, p_reason text) returns jsonb
language sql security definer set search_path = public, pg_temp as $$
  select public.review_admin_moderate(p_id, p_version, 'rejected', p_reason)
$$;

create function public.review_admin_delete(p_id uuid, p_version int) returns jsonb
language sql security definer set search_path = public, pg_temp as $$
  select public.review_admin_moderate(p_id, p_version, 'deleted', null)
$$;

revoke all on function public.review_admin_moderate(uuid, int, text, text) from public, anon, authenticated;
revoke all on function public.review_admin_list(text, int, int) from public, anon;
revoke all on function public.review_admin_approve(uuid, int) from public, anon;
revoke all on function public.review_admin_reject(uuid, int, text) from public, anon;
revoke all on function public.review_admin_delete(uuid, int) from public, anon;
grant execute on function public.review_admin_list(text, int, int) to authenticated;
grant execute on function public.review_admin_approve(uuid, int) to authenticated;
grant execute on function public.review_admin_reject(uuid, int, text) to authenticated;
grant execute on function public.review_admin_delete(uuid, int) to authenticated;
