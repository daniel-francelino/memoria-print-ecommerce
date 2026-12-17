-- Usage: docker exec -i supabase_db_memoria-print psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 < supabase/tests/L118.sql   (rolls back; LOCAL DATABASE ONLY, superuser)
-- Needs migrations up to 20270223002100.
-- Covers: unique order line, rating range, status values, content and rejection checks, tombstone rule, no grants, RLS, restrict FKs, token constraints, action not granted.
begin;

create function pg_temp.ok(p_ok boolean, p_what text) returns void
language plpgsql as $$
begin
  if p_ok is not true then
    raise exception 'assertion failed: %', p_what;
  end if;
end $$;

create function pg_temp.expect(p_sql text, p_error text) returns void
language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlerrm like p_error || '%' then
      return;
    end if;
    raise;
  end;
  raise exception 'expected error %, got none: %', p_error, p_sql;
end $$;

do $$
declare
  v_item uuid;
  v_item2 uuid;
  v_product uuid;
  v_variant uuid;
  v_review uuid;
  r text;
begin
  select oi.id, oi.variant_id, pv.product_id into v_item, v_variant, v_product
    from public.order_items oi join public.product_variants pv on pv.id = oi.variant_id limit 1;
  if v_item is null then
    raise exception 'needs at least one order item in the local database';
  end if;
  select oi.id into v_item2 from public.order_items oi where oi.id <> v_item limit 1;

  perform pg_temp.ok(exists (select 1 from public.actions where key = 'orders.moderate_reviews'), 'action exists');
  perform pg_temp.ok(not exists (select 1 from public.role_actions where action_key = 'orders.moderate_reviews'), 'action granted to no role');

  perform pg_temp.ok((select relrowsecurity from pg_class where oid = 'public.review_requests'::regclass), 'rls review_requests');
  perform pg_temp.ok((select relrowsecurity from pg_class where oid = 'public.product_reviews'::regclass), 'rls product_reviews');
  perform pg_temp.ok(not exists (select 1 from pg_policies where tablename in ('review_requests', 'product_reviews')), 'no policies');
  foreach r in array array['anon', 'authenticated', 'service_role'] loop
    perform pg_temp.ok(not has_table_privilege(r, 'public.review_requests', 'select') and not has_table_privilege(r, 'public.review_requests', 'insert')
      and not has_table_privilege(r, 'public.review_requests', 'update') and not has_table_privilege(r, 'public.review_requests', 'delete'), 'no grants review_requests ' || r);
    perform pg_temp.ok(not has_table_privilege(r, 'public.product_reviews', 'select') and not has_table_privilege(r, 'public.product_reviews', 'insert')
      and not has_table_privilege(r, 'public.product_reviews', 'update') and not has_table_privilege(r, 'public.product_reviews', 'delete'), 'no grants product_reviews ' || r);
  end loop;

  insert into public.review_requests (order_item_id, due_at) values (v_item, now() + interval '24 hours');
  perform pg_temp.expect(format('insert into public.review_requests (order_item_id, due_at) values (%L, now())', v_item), 'duplicate key');
  perform pg_temp.expect(format('update public.review_requests set status = %L where order_item_id = %L', 'bogus', v_item), 'new row for relation');
  perform pg_temp.expect(format('update public.review_requests set status = %L where order_item_id = %L', 'sent', v_item), 'new row for relation');
  perform pg_temp.expect(format('update public.review_requests set status = %L where order_item_id = %L', 'skipped', v_item), 'new row for relation');
  perform pg_temp.expect(format('update public.review_requests set token_hash = %L where order_item_id = %L', '\x00'::bytea, v_item), 'new row for relation');
  perform pg_temp.expect(format('update public.review_requests set token_hash = decode(repeat(%L, 32), %L) where order_item_id = %L', '00', 'hex', v_item), 'new row for relation');
  update public.review_requests set token_hash = decode(repeat('ab', 32), 'hex'), token_expires_at = now() + interval '60 days', status = 'sent', sent_at = now()
   where order_item_id = v_item;
  if v_item2 is not null then
    perform pg_temp.expect(format('insert into public.review_requests (order_item_id, due_at, token_hash, token_expires_at) values (%L, now(), decode(repeat(%L, 32), %L), now())', v_item2, 'ab', 'hex'), 'duplicate key');
  end if;

  perform pg_temp.expect(format('insert into public.product_reviews (order_item_id, product_id, variant_id, rating, body, locale) values (%L, %L, %L, 0, %L, %L)', v_item, v_product, v_variant, 'x', 'en'), 'new row for relation');
  perform pg_temp.expect(format('insert into public.product_reviews (order_item_id, product_id, variant_id, rating, body, locale) values (%L, %L, %L, 6, %L, %L)', v_item, v_product, v_variant, 'x', 'en'), 'new row for relation');
  perform pg_temp.expect(format('insert into public.product_reviews (order_item_id, product_id, variant_id, rating, body, locale) values (%L, %L, %L, 5, %L, %L)', v_item, v_product, v_variant, '', 'en'), 'new row for relation');
  perform pg_temp.expect(format('insert into public.product_reviews (order_item_id, product_id, variant_id, rating, body, locale) values (%L, %L, %L, 5, repeat(%L, 2001), %L)', v_item, v_product, v_variant, 'x', 'en'), 'new row for relation');
  perform pg_temp.expect(format('insert into public.product_reviews (order_item_id, product_id, variant_id, rating, body, locale, status) values (%L, %L, %L, 5, %L, %L, %L)', v_item, v_product, v_variant, 'x', 'en', 'published'), 'new row for relation');
  perform pg_temp.expect(format('insert into public.product_reviews (order_item_id, product_id, variant_id, rating, body, locale, status) values (%L, %L, %L, 5, %L, %L, %L)', v_item, v_product, v_variant, 'x', 'en', 'rejected'), 'new row for relation');
  perform pg_temp.expect(format('insert into public.product_reviews (order_item_id, product_id, variant_id, rating, body, locale) values (%L, %L, %L, 5, %L, %L)', v_item, v_product, v_variant, 'x', 'fr'), 'new row for relation');

  insert into public.product_reviews (order_item_id, product_id, variant_id, rating, body, display_name, locale)
    values (v_item, v_product, v_variant, 5, 'great', 'Ana', 'pt-PT') returning id into v_review;
  perform pg_temp.expect(format('insert into public.product_reviews (order_item_id, product_id, variant_id, rating, body, locale) values (%L, %L, %L, 4, %L, %L)', v_item, v_product, v_variant, 'again', 'en'), 'duplicate key');
  update public.product_reviews set status = 'approved' where id = v_review;
  perform pg_temp.expect(format('update public.product_reviews set status = %L, rejection_reason = null where id = %L', 'rejected', v_review), 'new row for relation');
  update public.product_reviews set status = 'rejected', rejection_reason = 'spam' where id = v_review;

  perform pg_temp.expect(format('update public.product_reviews set status = %L, deleted_at = now() where id = %L', 'deleted', v_review), 'new row for relation');
  update public.product_reviews
     set status = 'deleted', rating = null, body = null, display_name = null, rejection_reason = null, deleted_at = now()
   where id = v_review;
  perform pg_temp.ok((select body is null and display_name is null and rating is null and status = 'deleted' from public.product_reviews where id = v_review), 'tombstone erased');
  perform pg_temp.expect(format('insert into public.product_reviews (order_item_id, product_id, variant_id, rating, body, locale) values (%L, %L, %L, 5, %L, %L)', v_item, v_product, v_variant, 'again', 'en'), 'duplicate key');
  perform pg_temp.expect(format('update public.product_reviews set status = %L, body = %L where id = %L', 'pending', 'back', v_review), 'new row for relation');

  perform pg_temp.expect(format('delete from public.order_items where id = %L', v_item), 'update or delete on table');
end $$;

rollback;
