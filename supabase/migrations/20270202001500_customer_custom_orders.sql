-- Customer area P5a (CAP-13, link only): custom orders created in the ERP, listed read-only in the account. Existing migrations are untouched.
-- Nothing here is executed against a database yet.
--   * Linkage rule: an ERP order belongs to the account when its customer (orders.customer_id) is active and customers.email_norm equals the
--     account email_norm. The account e-mail is always verified (e-mail code, Google verified e-mail or change-e-mail code), the account is
--     resolved from the session token hash in SQL, and the app never passes an account id or e-mail.
--   * Custom order = a live line with offer custom, or an order linked to a site custom request. Drafts are never listed (not agreed yet).
--     Orders that already have a site checkout are left to customer_orders_list, so no order shows twice.
--   * Returns only: number, status, createdAt, dueDate, awaitingApproval (same rule as the portal: order confirmed, in progress or ready, and a live line in the approval step with an art version awaiting) and
--     hasPortalLink (an active, unexpired link whose order is inside the 30 day window after it ends, same rule as order_portal_find).
--     NEVER the portal token or password, the grants, money, lines, address, notes, costs, contacts or any internal field. The page that
--     approves art stays /o/<token> with its password gate; the account only says that the team link exists.
--   * Read only, service_role only, latest 50 orders, no cursor. No new error codes.

create function public.customer_custom_orders_list(p_token_hash bytea) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  c_limit constant int := 50;
  v_account uuid := public.customer_session_account(p_token_hash);
  v_email text;
  v_items jsonb;
begin
  if v_account is null then
    return jsonb_build_object('status', 'none');
  end if;
  select email_norm into v_email from public.customer_accounts where id = v_account;
  if v_email is null then
    return jsonb_build_object('status', 'none');
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'number', p.number,
           'status', p.status,
           'createdAt', p.created_at,
           'dueDate', p.due_date,
           'awaitingApproval', p.awaiting_approval,
           'hasPortalLink', p.has_link) order by p.created_at desc, p.id desc), '[]'::jsonb)
    into v_items
    from (
      select o.id, o.number, o.status, o.created_at, o.due_date,
             (o.status in ('confirmed', 'in_progress', 'ready')
              and exists (select 1 from public.order_items i
                           where i.order_id = o.id and i.quantity > i.quantity_cancelled
                             and i.stage = 'approval'
                             and exists (select 1 from public.order_art_versions x
                                          where x.item_id = i.id and x.state = 'awaiting'))) as awaiting_approval,
             (exists (select 1 from public.order_portal_links l
                       where l.order_id = o.id and l.status = 'active'
                         and (l.expires_at is null or l.expires_at > now()))
              and not (o.status = 'completed' and o.completed_at is not null
                       and o.completed_at + interval '30 days' <= now())
              and not (o.status = 'cancelled' and o.cancelled_at is not null
                       and o.cancelled_at + interval '30 days' <= now())) as has_link
        from public.orders o
        join public.customers c on c.id = o.customer_id
       where c.status = 'active' and c.email_norm = v_email
         and o.status <> 'draft'
         and (exists (select 1 from public.order_items i
                       where i.order_id = o.id and i.offer = 'custom' and i.quantity > i.quantity_cancelled)
              or exists (select 1 from public.site_custom_requests x where x.order_id = o.id))
         and not exists (select 1 from public.shop_checkouts k where k.order_id = o.id)
       order by o.created_at desc, o.id desc
       limit c_limit
    ) p;

  return jsonb_build_object('status', 'ok', 'items', v_items);
end $$;

revoke all on function public.customer_custom_orders_list(bytea) from public, anon, authenticated;
grant execute on function public.customer_custom_orders_list(bytea) to service_role;
