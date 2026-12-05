-- S7 customer invoices (P7, CAP-12), plumbing only. Existing migrations are untouched; nothing here is executed against a database yet.
--   * Everything is hidden while shop_settings.customer_invoices_enabled is false (default): the setting is read first, inside SQL.
--   * Only ACTIVE (not voided) rows of shop_invoices, tied to an active team PDF of the same order, of the buyer's own order.
--     Ownership is the verified e-mail, as in customer_order_get; a foreign or unknown order answers the same empty list.
--   * customer_invoices_list never returns a storage path, order id, issuer reference, attachment id or any internal field.
--   * customer_invoice_document resolves one document for server-side signing and is the only place a storage key leaves SQL;
--     the app signs a short-lived link and never forwards the key.
--   * No tax rule, no tax wording; the ERP does not issue certified invoices. Service role only, no new error codes.

create function public.customer_invoices_list(p_token_hash bytea, p_number text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  c_empty constant jsonb := jsonb_build_object('status', 'ok', 'items', '[]'::jsonb);
  v_enabled boolean := coalesce((select s.customer_invoices_enabled from public.shop_settings s limit 1), false);
  v_account uuid;
  v_ref text := upper(btrim(coalesce(p_number, '')));
  v_email text;
  v_order uuid;
  v_items jsonb;
begin
  if not v_enabled then
    return c_empty;
  end if;
  v_account := public.customer_session_account(p_token_hash);
  if v_account is null then
    return jsonb_build_object('status', 'none');
  end if;
  if char_length(v_ref) not between 1 and 40 then
    return c_empty;
  end if;
  select email_norm into v_email from public.customer_accounts where id = v_account;
  select o.id into v_order
    from public.orders o
   where o.number = v_ref
     and exists (select 1 from public.shop_checkouts c
                  where c.order_id = o.id and lower(c.customer_email) = v_email)
   limit 1;
  if v_order is null then
    return c_empty;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', i.id,
           'kind', i.kind,
           'series', i.series,
           'number', i.number,
           'issuedAt', i.issued_at) order by i.issued_at, i.created_at, i.id), '[]'::jsonb)
    into v_items
    from public.shop_invoices i
    join public.order_attachments a on a.id = i.document_attachment_id and a.order_id = i.order_id
   where i.order_id = v_order
     and i.voided_at is null
     and a.status = 'active'
     and a.source = 'team'
     and a.mime = 'application/pdf';

  return jsonb_build_object('status', 'ok', 'items', v_items);
end $$;

create function public.customer_invoice_document(p_token_hash bytea, p_number text, p_document uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  c_not_found constant jsonb := jsonb_build_object('status', 'not_found');
  v_enabled boolean := coalesce((select s.customer_invoices_enabled from public.shop_settings s limit 1), false);
  v_account uuid;
  v_ref text := upper(btrim(coalesce(p_number, '')));
  v_email text;
  v_order uuid;
  v_key text;
begin
  if not v_enabled then
    return c_not_found;
  end if;
  v_account := public.customer_session_account(p_token_hash);
  if v_account is null then
    return jsonb_build_object('status', 'none');
  end if;
  if p_document is null or char_length(v_ref) not between 1 and 40 then
    return c_not_found;
  end if;
  select email_norm into v_email from public.customer_accounts where id = v_account;
  select o.id into v_order
    from public.orders o
   where o.number = v_ref
     and exists (select 1 from public.shop_checkouts c
                  where c.order_id = o.id and lower(c.customer_email) = v_email)
   limit 1;
  if v_order is null then
    return c_not_found;
  end if;

  select a.storage_key into v_key
    from public.shop_invoices i
    join public.order_attachments a on a.id = i.document_attachment_id and a.order_id = i.order_id
   where i.id = p_document
     and i.order_id = v_order
     and i.voided_at is null
     and a.status = 'active'
     and a.source = 'team'
     and a.mime = 'application/pdf';
  if v_key is null then
    return c_not_found;
  end if;
  return jsonb_build_object('status', 'ok', 'path', v_key);
end $$;

revoke all on function public.customer_invoices_list(bytea, text) from public, anon, authenticated;
revoke all on function public.customer_invoice_document(bytea, text, uuid) from public, anon, authenticated;
grant execute on function public.customer_invoices_list(bytea, text) to service_role;
grant execute on function public.customer_invoice_document(bytea, text, uuid) to service_role;
