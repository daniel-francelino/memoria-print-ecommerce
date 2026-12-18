-- Usage: docker exec -i supabase_db_memoria-print psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 < supabase/tests/L120.sql   (rolls back; LOCAL DATABASE ONLY, superuser)
-- Needs migrations up to 20270223002400, at least eight order items (one with a resolvable first name) and an approved admin profile.
-- Covers: token single use and expiry, double submit refused, void/unknown/malformed tokens give the same error, approved-only public read,
-- average hidden below the threshold, moderation permission, tombstone blocks re-review, public output has no ids or PII, grants.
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
    if sqlerrm = p_error then
      return;
    end if;
    raise exception 'expected error %, got %: %', p_error, sqlerrm, p_sql;
  end;
  raise exception 'expected error %, got none: %', p_error, p_sql;
end $$;

create function pg_temp.tok(p_n int) returns text
language sql immutable as $$ select encode(sha256(convert_to('l120-' || p_n, 'utf8')), 'hex') $$;

do $$
declare
  v_items uuid[];
  v_named uuid;
  v_i int;
  v_prod uuid;
  v_var uuid;
  v_out jsonb;
  v_row public.product_reviews%rowtype;
  v_admin uuid;
  v_fn text;
begin
  select array_agg(id order by id) into v_items from (select id from public.order_items order by id limit 8) s;
  if coalesce(array_length(v_items, 1), 0) < 8 then
    raise exception 'needs at least eight order items in the local database';
  end if;
  select oi.id into v_named from public.order_items oi where public.review_first_name(oi.order_id) is not null limit 1;
  if v_named is null then
    raise exception 'needs an order item whose order has a customer name';
  end if;
  v_items := array_prepend(v_named, array_remove(v_items, v_named));
  v_items := v_items[1:8];
  select id into v_admin from public.profiles p where p.status = 'approved'
     and exists (select 1 from public.roles r where r.id = p.role_id and r.key = 'admin' and r.is_system) limit 1;
  perform pg_temp.ok(v_admin is not null, 'approved admin profile');

  select pv.product_id, oi.variant_id into v_prod, v_var from public.order_items oi
    join public.product_variants pv on pv.id = oi.variant_id where oi.id = v_items[1];
  update public.products set status = 'active' where id = v_prod;

  for v_i in 1..4 loop
    insert into public.review_requests (order_item_id, due_at, status, sent_at, token_hash, token_expires_at)
    values (v_items[v_i], now(), 'sent', now(), sha256(decode(pg_temp.tok(v_i), 'hex')), now() + interval '60 days');
  end loop;
  update public.review_requests set token_expires_at = now() - interval '1 second', token_hash = sha256(decode(pg_temp.tok(3), 'hex'))
   where order_item_id = v_items[3];
  update public.review_requests set status = 'void', token_hash = null, token_expires_at = null where order_item_id = v_items[4];

  foreach v_fn in array array['review_peek(text)', 'review_submit(text,int,text,boolean)', 'review_delete_own(text)', 'review_public_list(uuid,int,int)'] loop
    perform pg_temp.ok(has_function_privilege('service_role', 'public.' || v_fn, 'execute'), 'service_role executes ' || v_fn);
    perform pg_temp.ok(not has_function_privilege('anon', 'public.' || v_fn, 'execute') and not has_function_privilege('authenticated', 'public.' || v_fn, 'execute'), 'no anon/authenticated ' || v_fn);
  end loop;
  foreach v_fn in array array['review_admin_list(text,int,int)', 'review_admin_approve(uuid,int)', 'review_admin_reject(uuid,int,text)', 'review_admin_delete(uuid,int)'] loop
    perform pg_temp.ok(has_function_privilege('authenticated', 'public.' || v_fn, 'execute') and not has_function_privilege('anon', 'public.' || v_fn, 'execute'), 'authenticated only ' || v_fn);
  end loop;

  v_out := public.review_peek(pg_temp.tok(1));
  perform pg_temp.ok((select array_agg(k order by k) from jsonb_object_keys(v_out) k) = array['bodyMax', 'canShowFirstName', 'productName', 'variantLabel'], 'peek exposes only product, variant and options');
  perform pg_temp.ok((v_out ->> 'canShowFirstName')::boolean, 'peek says a first name is available');

  perform pg_temp.expect(format('select public.review_peek(%L)', pg_temp.tok(99)), 'review_token_invalid');
  perform pg_temp.expect(format('select public.review_peek(%L)', 'zz'), 'review_token_invalid');
  perform pg_temp.expect(format('select public.review_peek(%L)', null), 'review_token_invalid');
  perform pg_temp.expect(format('select public.review_peek(%L)', pg_temp.tok(3)), 'review_token_invalid');
  perform pg_temp.expect(format('select public.review_peek(%L)', pg_temp.tok(4)), 'review_token_invalid');
  perform pg_temp.expect(format('select public.review_submit(%L, 5, %L, false)', pg_temp.tok(3), 'x'), 'review_token_invalid');
  perform pg_temp.expect(format('select public.review_submit(%L, 5, %L, false)', pg_temp.tok(4), 'x'), 'review_token_invalid');
  perform pg_temp.expect(format('select public.review_submit(%L, 5, %L, false)', pg_temp.tok(99), 'x'), 'review_token_invalid');
  perform pg_temp.expect(format('select public.review_delete_own(%L)', pg_temp.tok(99)), 'review_token_invalid');
  perform pg_temp.expect(format('select public.review_delete_own(%L)', pg_temp.tok(1)), 'review_token_invalid');

  perform pg_temp.expect(format('select public.review_submit(%L, 0, %L, false)', pg_temp.tok(1), 'x'), 'review_rating_invalid');
  perform pg_temp.expect(format('select public.review_submit(%L, 6, %L, false)', pg_temp.tok(1), 'x'), 'review_rating_invalid');
  perform pg_temp.expect(format('select public.review_submit(%L, 5, %L, false)', pg_temp.tok(1), '   '), 'review_body_invalid');
  perform pg_temp.expect(format('select public.review_submit(%L, 5, %L, false)', pg_temp.tok(1), repeat('x', 2001)), 'review_body_invalid');
  perform pg_temp.ok(not exists (select 1 from public.product_reviews where order_item_id = v_items[1]) and
    (select token_used_at is null from public.review_requests where order_item_id = v_items[1]), 'invalid input does not consume the token');

  v_out := public.review_submit(pg_temp.tok(1), 5, '  Lovely print  ', false);
  perform pg_temp.ok(v_out ->> 'status' = 'pending', 'submit returns pending');
  select * into v_row from public.product_reviews where order_item_id = v_items[1];
  perform pg_temp.ok(v_row.status = 'pending' and v_row.rating = 5 and v_row.body = 'Lovely print', 'review stored pending and trimmed');
  perform pg_temp.ok(v_row.display_name is not null and v_row.display_name !~ '\s' and v_row.display_name = public.review_first_name((select order_id from public.order_items where id = v_items[1])), 'first name derived server-side');
  perform pg_temp.ok(v_row.product_id = v_prod and v_row.variant_id = v_var, 'product and variant from the order line');
  perform pg_temp.ok((select token_used_at is not null from public.review_requests where order_item_id = v_items[1]), 'token marked used');
  perform pg_temp.expect(format('select public.review_submit(%L, 4, %L, false)', pg_temp.tok(1), 'again'), 'review_token_invalid');
  perform pg_temp.expect(format('select public.review_peek(%L)', pg_temp.tok(1)), 'review_token_invalid');
  perform pg_temp.ok((select count(*) from public.product_reviews where order_item_id = v_items[1]) = 1, 'still one review for the line');

  v_out := public.review_submit(pg_temp.tok(2), 3, 'Fine', true);
  perform pg_temp.ok((select display_name is null from public.product_reviews where order_item_id = v_items[2]), 'anonymous stores no name');

  perform pg_temp.ok((public.review_public_list(v_prod, 1, 10) ->> 'count')::int = 0, 'pending reviews are not public');
  perform pg_temp.ok(jsonb_array_length(public.review_public_list(v_prod, 1, 10) -> 'items') = 0, 'pending reviews not listed');

  perform set_config('l120.admin', v_admin::text, true);
  perform set_config('l120.r1', (select id::text from public.product_reviews where order_item_id = v_items[1]), true);
  perform set_config('l120.r2', (select id::text from public.product_reviews where order_item_id = v_items[2]), true);
  perform set_config('l120.product', v_prod::text, true);
end $$;

select set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid()::text, 'role', 'authenticated')::text, true);
set local role authenticated;

do $$
declare
  r1 uuid := current_setting('l120.r1')::uuid;
  v_msg text;
begin
  begin perform public.review_admin_list('pending', 10, 0); v_msg := 'none'; exception when others then v_msg := sqlerrm; end;
  if v_msg <> 'forbidden' then raise exception 'list without permission: %', v_msg; end if;
  begin perform public.review_admin_approve(r1, 1); v_msg := 'none'; exception when others then v_msg := sqlerrm; end;
  if v_msg <> 'forbidden' then raise exception 'approve without permission: %', v_msg; end if;
  begin perform public.review_admin_reject(r1, 1, 'spam'); v_msg := 'none'; exception when others then v_msg := sqlerrm; end;
  if v_msg <> 'forbidden' then raise exception 'reject without permission: %', v_msg; end if;
  begin perform public.review_admin_delete(r1, 1); v_msg := 'none'; exception when others then v_msg := sqlerrm; end;
  if v_msg <> 'forbidden' then raise exception 'delete without permission: %', v_msg; end if;
  begin perform public.review_peek('00'); v_msg := 'none'; exception when others then v_msg := sqlerrm; end;
  if v_msg not like 'permission denied%' then raise exception 'authenticated must not peek: %', v_msg; end if;
end $$;

reset role;
select set_config('request.jwt.claims', json_build_object('sub', current_setting('l120.admin'), 'role', 'authenticated')::text, true);
set local role authenticated;

do $$
declare
  r1 uuid := current_setting('l120.r1')::uuid;
  r2 uuid := current_setting('l120.r2')::uuid;
  v_list jsonb;
  v_msg text;
  v_out jsonb;
begin
  v_list := public.review_admin_list('pending', 10, 0);
  if not (v_list @> jsonb_build_array(jsonb_build_object('id', r1::text)) or exists (select 1 from jsonb_array_elements(v_list) e where e ->> 'id' = r1::text)) then
    raise exception 'pending list misses review';
  end if;
  begin perform public.review_admin_list('deleted', 10, 0); v_msg := 'none'; exception when others then v_msg := sqlerrm; end;
  if v_msg <> 'review_status_invalid' then raise exception 'status filter: %', v_msg; end if;
  begin perform public.review_admin_reject(r2, 1, 'no'); v_msg := 'none'; exception when others then v_msg := sqlerrm; end;
  if v_msg <> 'review_reason_invalid' then raise exception 'reason required: %', v_msg; end if;
  begin perform public.review_admin_reject(r2, 1, ''); v_msg := 'none'; exception when others then v_msg := sqlerrm; end;
  if v_msg <> 'review_reason_invalid' then raise exception 'empty reason: %', v_msg; end if;
  begin perform public.review_admin_approve(r1, 7); v_msg := 'none'; exception when others then v_msg := sqlerrm; end;
  if v_msg <> 'version_conflict' then raise exception 'version check: %', v_msg; end if;
  begin perform public.review_admin_approve(gen_random_uuid(), 1); v_msg := 'none'; exception when others then v_msg := sqlerrm; end;
  if v_msg <> 'review_not_found' then raise exception 'not found: %', v_msg; end if;
  v_out := public.review_admin_reject(r2, 1, 'Off topic');
  if v_out ->> 'status' <> 'rejected' or (v_out ->> 'version')::int <> 2 then raise exception 'reject result %', v_out; end if;
  v_out := public.review_admin_approve(r1, 1);
  if v_out ->> 'status' <> 'approved' or (v_out ->> 'version')::int <> 2 then raise exception 'approve result %', v_out; end if;
  begin perform public.review_admin_approve(r1, 2); v_msg := 'none'; exception when others then v_msg := sqlerrm; end;
  if v_msg <> 'review_transition_invalid' then raise exception 'same status: %', v_msg; end if;
  v_list := public.review_admin_list('rejected', 10, 0);
  if not exists (select 1 from jsonb_array_elements(v_list) e where e ->> 'id' = r2::text and e ->> 'rejectionReason' = 'Off topic') then
    raise exception 'rejected list misses reason';
  end if;
end $$;

reset role;

do $$
declare
  v_prod uuid := current_setting('l120.product')::uuid;
  v_var uuid;
  v_items uuid[];
  v_out jsonb;
  v_i int;
  v_item jsonb;
  v_rid uuid;
begin
  select array_agg(id order by id) into v_items from (select id from public.order_items where id not in (select order_item_id from public.product_reviews) order by id limit 6) s;
  select variant_id into v_var from public.product_reviews where id = current_setting('l120.r1')::uuid;

  v_out := public.review_public_list(v_prod, 1, 10);
  perform pg_temp.ok((v_out ->> 'count')::int = 1 and jsonb_array_length(v_out -> 'items') = 1, 'only the approved review is public');
  perform pg_temp.ok(v_out -> 'average' = 'null'::jsonb, 'average hidden at count 1');
  perform pg_temp.ok((select array_agg(k order by k) from jsonb_object_keys(v_out) k) = array['average', 'count', 'items'], 'public top-level keys');
  v_item := v_out -> 'items' -> 0;
  perform pg_temp.ok((select array_agg(k order by k) from jsonb_object_keys(v_item) k) = array['body', 'createdAt', 'displayName', 'rating'], 'public item has no ids or PII');
  perform pg_temp.ok(v_out::text !~* '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}', 'no uuid in public output');
  perform pg_temp.ok(v_item ->> 'displayName' !~ '\s', 'first name only');

  for v_i in 1..3 loop
    insert into public.product_reviews (order_item_id, product_id, variant_id, rating, body, locale, status)
    values (v_items[v_i], v_prod, v_var, 1 + v_i, 'x' || v_i, 'en', 'approved');
  end loop;
  v_out := public.review_public_list(v_prod, 1, 10);
  perform pg_temp.ok((v_out ->> 'count')::int = 4 and v_out -> 'average' = 'null'::jsonb, 'average hidden at count 4');
  insert into public.product_reviews (order_item_id, product_id, variant_id, rating, body, locale, status)
  values (v_items[4], v_prod, v_var, 5, 'x4', 'en', 'approved');
  v_out := public.review_public_list(v_prod, 1, 10);
  perform pg_temp.ok((v_out ->> 'count')::int = 5 and (v_out ->> 'average')::numeric = round((5 + 2 + 3 + 4 + 5)::numeric / 5, 2), 'average shown at count 5');
  perform pg_temp.ok(jsonb_array_length(public.review_public_list(v_prod, 1, 2) -> 'items') = 2 and jsonb_array_length(public.review_public_list(v_prod, 3, 2) -> 'items') = 1, 'pagination');
  perform pg_temp.ok(jsonb_array_length(public.review_public_list(v_prod, 1, 1000) -> 'items') = 5, 'page size capped, all shown');
  perform pg_temp.ok((public.review_public_list(gen_random_uuid(), 1, 10) ->> 'count')::int = 0, 'unknown product is empty');

  v_out := public.review_delete_own(pg_temp.tok(1));
  perform pg_temp.ok(v_out ->> 'status' = 'deleted', 'delete_own returns deleted');
  select id into v_rid from public.product_reviews where id = current_setting('l120.r1')::uuid and status = 'deleted'
     and rating is null and body is null and display_name is null and deleted_at is not null and version = 3;
  perform pg_temp.ok(v_rid is not null, 'tombstone erased content and bumped version');
  perform pg_temp.ok((public.review_public_list(v_prod, 1, 10) ->> 'count')::int = 4, 'deleted review leaves the public list');
  perform pg_temp.ok(public.review_delete_own(pg_temp.tok(1)) ->> 'status' = 'deleted', 'delete_own is idempotent');
  perform pg_temp.expect(format('select public.review_submit(%L, 5, %L, false)', pg_temp.tok(1), 'again'), 'review_token_invalid');
  perform pg_temp.expect(format('select public.review_peek(%L)', pg_temp.tok(1)), 'review_token_invalid');
  perform pg_temp.ok((select count(*) from public.product_reviews where order_item_id = (select order_item_id from public.product_reviews where id = v_rid)) = 1, 'the line keeps its single tombstone row');
  update public.review_requests set token_used_at = null where order_item_id = (select order_item_id from public.product_reviews where id = v_rid);
  perform pg_temp.expect(format('select public.review_submit(%L, 5, %L, false)', pg_temp.tok(1), 'again'), 'review_token_invalid');
  perform pg_temp.expect(format('select public.review_peek(%L)', pg_temp.tok(1)), 'review_token_invalid');
end $$;

do $$
declare
  v_id uuid;
  v_ver int;
begin
  select id, version into v_id, v_ver from public.product_reviews where status = 'approved' and body = 'x1';
  perform set_config('l120.admin_del', v_id::text, true);
  perform set_config('l120.admin_del_ver', v_ver::text, true);
end $$;

select set_config('request.jwt.claims', json_build_object('sub', current_setting('l120.admin'), 'role', 'authenticated')::text, true);
set local role authenticated;

do $$
declare
  v_id uuid := current_setting('l120.admin_del')::uuid;
  v_out jsonb;
  v_msg text;
begin
  v_out := public.review_admin_delete(v_id, current_setting('l120.admin_del_ver')::int);
  if v_out ->> 'status' <> 'deleted' then raise exception 'admin delete result %', v_out; end if;
  begin perform public.review_admin_approve(v_id, 2); v_msg := 'none'; exception when others then v_msg := sqlerrm; end;
  if v_msg <> 'review_transition_invalid' then raise exception 'deleted cannot be moderated: %', v_msg; end if;
end $$;

reset role;

do $$
begin
  perform pg_temp.ok((select status = 'deleted' and body is null and rating is null and moderated_by is not null from public.product_reviews where id = current_setting('l120.admin_del')::uuid), 'admin delete erased content and recorded the moderator');
  perform pg_temp.ok((public.review_public_list(current_setting('l120.product')::uuid, 1, 10) ->> 'count')::int = 3, 'admin-deleted review leaves the public list');
end $$;

rollback;
