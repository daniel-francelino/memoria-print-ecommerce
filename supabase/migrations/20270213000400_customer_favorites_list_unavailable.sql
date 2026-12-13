-- Customer favorites list keeps prints that are no longer buyable (replaces the "dropped without a reason" rule of 20270202001000).
--   * customer_favorites_list(token, market) now answers one entry per favorite. A buyable print keeps its previous fields and gets
--     available = true. A print that shop_product does not answer ok for (unpublished, archived, not sold in the market, no stock) answers
--     only {productId, available: false}: no name, price or variants, so nothing that is not public leaves the database.
--   * Signature, grants and the other favorites functions are unchanged. A deleted product still removes its favorites (cascade).
create or replace function public.customer_favorites_list(p_token_hash bytea, p_market uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_account uuid := public.customer_session_account(p_token_hash);
  v_currency text;
  v_items jsonb := '[]'::jsonb;
  f record;
  s jsonb;
  v_variants jsonb;
begin
  if v_account is null then
    return jsonb_build_object('status', 'none');
  end if;
  if p_market is null then
    return jsonb_build_object('status', 'invalid');
  end if;
  for f in
    select product_id from public.customer_favorites
     where account_id = v_account
     order by created_at desc, product_id
  loop
    s := public.shop_product(p_market, f.product_id);
    if s ->> 'status' <> 'ok' then
      v_items := v_items || jsonb_build_array(jsonb_build_object('productId', f.product_id, 'available', false));
      continue;
    end if;
    v_currency := s ->> 'currency';
    v_variants := s -> 'product' -> 'variants';
    v_items := v_items || jsonb_build_array(jsonb_build_object(
      'productId', f.product_id,
      'available', true,
      'name', s -> 'product' ->> 'name',
      'fromPriceCents', (select min((x ->> 'priceCents')::int) from jsonb_array_elements(v_variants) x),
      'variantCount', jsonb_array_length(v_variants),
      'variantId', case when jsonb_array_length(v_variants) = 1 then v_variants -> 0 ->> 'id' else null end));
  end loop;
  return jsonb_build_object('status', 'ok', 'currency', v_currency, 'items', v_items);
end $$;
