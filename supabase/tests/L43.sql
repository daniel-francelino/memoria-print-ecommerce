-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L43.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY, superuser)
-- Needs the migrations up to 20270114000100, the seeded PT market, the seeded provider 'gelato', one product variant without a
-- pod link, a second variant, and an approved system admin profile. NOT executed yet.
begin;

create function pg_temp.expect(p_sql text, p_error text) returns void
language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlerrm = p_error or (p_error = 'permission denied' and sqlerrm like 'permission denied%')
       or (right(p_error, 1) = '%' and sqlerrm like p_error) then
      return;
    end if;
    raise;
  end;
  raise exception 'expected error %, got none: %', p_error, p_sql;
end $$;

create function pg_temp.as_role(p_role text, p_user uuid default null) returns void
language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims',
    case when p_user is null then '' else json_build_object('sub', p_user::text, 'role', p_role)::text end, true);
  execute format('set local role %I', p_role);
end $$;

create function pg_temp.owner() returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '', true);
  reset role;
end $$;

create function pg_temp.site_order(
  p_variant uuid, p_paid boolean default true, p_offer text default 'authorial', p_price int default 1000
) returns uuid
language plpgsql as $$
declare
  o uuid;
begin
  insert into public.orders (channel, status, delivery_method, delivery_address)
  values ('site', 'confirmed', 'shipping',
          '{"recipient":"Ana","name":"Ana","line1":"Rua 1","city":"Lisboa","postalCode":"1000-001","country":"PT"}')
  returning id into o;
  insert into public.order_items
    (order_id, line_no, variant_id, sku, product_name, description, offer, supply, unit_price_cents, quantity, approved_at)
  values (o, 1, p_variant, 'L43', 'Print', 'd', p_offer, 'made_to_order', p_price, 2, now());
  insert into public.receivables (order_id, base_cents) values (o, p_price * 2);
  if p_paid and p_price > 0 then
    insert into public.payments (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id)
    select r.id, 'receipt', 'card', p_price * 2, p_price * 2, current_date, gen_random_uuid()
      from public.receivables r where r.order_id = o;
  end if;
  return o;
end $$;

create function pg_temp.has_blocker(p_order uuid, p_code text, p_manual boolean default false) returns boolean
language sql as $$ select p_code = any (public.pod_send_blockers(p_order, p_manual)) $$;

create function pg_temp.pod_insert_sql(p_order uuid, p_by uuid) returns text
language sql as $$
  select format('insert into public.pod_orders (order_id, provider, reference_id, ship_to, currency, sent_by) values (%L, ''gelato'', %L, ''{}'', ''EUR'', %L)',
                p_order, (select number from public.orders where id = p_order), p_by)
$$;

do $$
declare
  var uuid := (select v.id from public.product_variants v
                where not exists (select 1 from public.pod_variant_links l where l.variant_id = v.id) limit 1);
  var2 uuid := (select v.id from public.product_variants v
                 where v.id is distinct from (select v2.id from public.product_variants v2
                   where not exists (select 1 from public.pod_variant_links l where l.variant_id = v2.id) limit 1) limit 1);
  admin_id uuid := (select p.id from public.profiles p join public.roles r on r.id = p.role_id
                     where r.key = 'admin' and r.is_system and p.status = 'approved' limit 1);
  oa uuid; ob uuid; oc uuid; od uuid; oe uuid; ofx uuid; og uuid; oh uuid; oi uuid; oj uuid; ok uuid; ol uuid; om uuid; on_ uuid;
  na text;
  link uuid; att uuid; pay uuid;
  b text[];
  cnt int;
  ready boolean;
begin
  if var is null or var2 is null or admin_id is null then
    raise exception 'needs one variant without a pod link, a second variant and an approved admin';
  end if;

  oa := pg_temp.site_order(var);
  ob := pg_temp.site_order(var, false);
  oc := pg_temp.site_order(var2);
  od := pg_temp.site_order(var);
  oe := pg_temp.site_order(var);
  ofx := pg_temp.site_order(var);
  select number into na from public.orders where id = oa;

  insert into public.pod_variant_links (variant_id, provider, product_uid, status, verified_by, verified_at)
  values (var, 'gelato', 'l43-uid', 'verified', admin_id, now()) returning id into link;
  insert into public.pod_variant_destinations (link_id, country_code, status, evidence, verified_by, verified_at)
  values (link, 'PT', 'verified', 'l43 evidence', admin_id, now());
  insert into public.order_attachments (order_id, title, storage_key, checksum, mime, size_bytes)
  values (oa, 'Art', 'l43/a.png', 'l43a', 'image/png', 100) returning id into att;
  insert into public.print_files
    (link_id, variant_id, order_attachment_id, storage_key, source_checksum, spec, spec_hash, mime, size_bytes, width_px, height_px, status)
  values (link, var, att, 'l43/a.png', repeat('a', 64), '{}', repeat('b', 64), 'image/png', 100, 3000, 2000, 'ready');
  update public.markets set state = 'open' where country_code = 'PT';

  b := public.pod_send_blockers(oa, false);
  if cardinality(b) <> 0 then
    raise exception 'happy order should have no blockers, got %', b;
  end if;
  if not pg_temp.has_blocker(ob, 'no_payment') then raise exception 'unpaid order must report no_payment'; end if;
  if (public.pod_send_blockers(ob, false))[1] <> 'no_payment' then raise exception 'priority order: payment first'; end if;
  if not pg_temp.has_blocker(oc, 'no_variant_link') then raise exception 'variant without a verified link must be blocked'; end if;
  if pg_temp.has_blocker(oc, 'destination_unverified') or pg_temp.has_blocker(oc, 'print_file_invalid') then
    raise exception 'a missing link must not also report destination or file';
  end if;
  if not pg_temp.has_blocker(od, 'print_file_invalid') then
    raise exception 'a print file attached to another order must not count';
  end if;
  if public.pod_send_blockers(gen_random_uuid(), false) <> array['order_not_found'] then
    raise exception 'unknown order';
  end if;

  insert into public.payments (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id)
  select r.id, 'refund', 'card', 2000, -2000, current_date, gen_random_uuid() from public.receivables r where r.order_id = oe;
  if not pg_temp.has_blocker(oe, 'no_payment') then raise exception 'a refunded order is unpaid again'; end if;
  perform pg_temp.expect(pg_temp.pod_insert_sql(oe, admin_id), 'pod_send_blocked');

  update public.orders set delivery_address = delivery_address - 'line1' where id = oa;
  if not pg_temp.has_blocker(oa, 'address_incomplete', true) then raise exception 'missing line1'; end if;
  update public.orders set delivery_address = delivery_address || '{"line1":"Rua 1","country":"P"}' where id = oa;
  if not pg_temp.has_blocker(oa, 'address_incomplete') then raise exception 'bad country'; end if;
  update public.orders set delivery_address = delivery_address || '{"country":"PT"}', delivery_method = 'pickup' where id = oa;
  if not pg_temp.has_blocker(oa, 'address_incomplete') then raise exception 'pickup is not shippable'; end if;
  update public.orders set delivery_method = 'shipping' where id = oa;

  update public.pod_variant_destinations set status = 'unverified' where link_id = link;
  if not pg_temp.has_blocker(oa, 'destination_unverified') then raise exception 'unverified destination'; end if;
  update public.pod_variant_destinations set status = 'unavailable' where link_id = link;
  if not pg_temp.has_blocker(oa, 'destination_unverified') then raise exception 'unavailable destination'; end if;
  update public.pod_variant_destinations set status = 'verified' where link_id = link;

  update public.markets set state = 'closed' where country_code = 'PT';
  if not pg_temp.has_blocker(oa, 'market_closed', true) then raise exception 'closed market blocks even manually'; end if;
  perform pg_temp.expect(pg_temp.pod_insert_sql(oa, admin_id), 'pod_send_blocked');
  update public.markets set state = 'waitlist' where country_code = 'PT';
  if not pg_temp.has_blocker(oa, 'market_closed', true) then raise exception 'waitlist market blocks'; end if;
  update public.markets set state = 'paused' where country_code = 'PT';
  if not pg_temp.has_blocker(oa, 'market_paused', false) then raise exception 'paused blocks the automatic send'; end if;
  if cardinality(public.pod_send_blockers(oa, true)) <> 0 then raise exception 'P8: paused market allows a manual send of a paid order'; end if;
  update public.markets set state = 'pilot' where country_code = 'PT';
  if cardinality(public.pod_send_blockers(oa, false)) <> 0 then raise exception 'pilot market sends'; end if;
  update public.markets set state = 'open' where country_code = 'PT';

  update public.orders set status = 'draft' where id = oa;
  if not pg_temp.has_blocker(oa, 'order_not_open') then raise exception 'draft order'; end if;
  update public.orders set status = 'cancelled' where id = oa;
  if not pg_temp.has_blocker(oa, 'order_not_open', true) then raise exception 'cancelled order'; end if;
  update public.orders set status = 'completed' where id = oa;
  if not pg_temp.has_blocker(oa, 'order_not_open', true) then raise exception 'completed order'; end if;
  perform pg_temp.expect(pg_temp.pod_insert_sql(oa, admin_id), 'pod_send_blocked');
  update public.orders set status = 'confirmed' where id = oa;

  og := pg_temp.site_order(var, true, 'authorial', 0);
  if not pg_temp.has_blocker(og, 'no_payment') then raise exception 'fully discounted order is never auto-paid'; end if;

  oh := pg_temp.site_order(var);
  select p.id into pay from public.payments p join public.receivables r on r.id = p.receivable_id where r.order_id = oh;
  insert into public.payment_disputes (provider, external_id, payment_id, amount_cents, currency)
  values ('stripe', 'dp_l43', pay, 2000, 'EUR');
  if not pg_temp.has_blocker(oh, 'payment_disputed', true) then raise exception 'open dispute blocks even manually'; end if;
  perform pg_temp.expect(pg_temp.pod_insert_sql(oh, admin_id), 'pod_send_blocked');
  update public.payment_disputes set state = 'won', closed_at = now() where external_id = 'dp_l43';
  if pg_temp.has_blocker(oh, 'payment_disputed') then raise exception 'closed dispute no longer blocks'; end if;

  oi := pg_temp.site_order(var);
  select p.id into pay from public.payments p join public.receivables r on r.id = p.receivable_id where r.order_id = oi;
  insert into public.payment_refunds (receivable_id, original_payment_id, provider, amount_cents, currency, reason, idempotency_key)
  select r.id, pay, 'stripe', 500, 'EUR', 'l43', 'l43-refund' from public.receivables r where r.order_id = oi;
  if not pg_temp.has_blocker(oi, 'refund_pending', true) then raise exception 'requested refund blocks even manually'; end if;
  perform pg_temp.expect(pg_temp.pod_insert_sql(oi, admin_id), 'pod_send_blocked');
  update public.payment_refunds set state = 'canceled' where idempotency_key = 'l43-refund';
  if pg_temp.has_blocker(oi, 'refund_pending') then raise exception 'canceled refund no longer blocks'; end if;

  oj := pg_temp.site_order(var);
  insert into public.pod_exceptions (order_id, kind) values (oj, 'provider_failed');
  if not pg_temp.has_blocker(oj, 'review_hold', true) then raise exception 'open exception holds even manually'; end if;
  perform pg_temp.expect(pg_temp.pod_insert_sql(oj, admin_id), 'pod_send_blocked');

  ok := pg_temp.site_order(var);
  update public.orders set delivery_address = delivery_address - 'city' where id = ok;
  perform pg_temp.expect(pg_temp.pod_insert_sql(ok, admin_id), 'pod_send_blocked');

  ol := pg_temp.site_order(var, true, 'custom');
  update public.order_items set approved_at = null where order_id = ol;
  if not pg_temp.has_blocker(ol, 'art_not_approved', true) then raise exception 'custom line without approval'; end if;
  perform pg_temp.expect(pg_temp.pod_insert_sql(ol, admin_id), 'pod_send_blocked');
  update public.order_items set approved_at = now() where order_id = ol;
  if not pg_temp.has_blocker(ol, 'print_file_invalid') then raise exception 'custom line needs a file of its own attachment'; end if;

  om := pg_temp.site_order(var);
  update public.order_items set art_approval = true, approved_at = null where order_id = om;
  if not pg_temp.has_blocker(om, 'art_not_approved') then raise exception 'authorial art_approval line without approval'; end if;
  update public.order_items set approved_at = now() where order_id = om;
  if pg_temp.has_blocker(om, 'art_not_approved') then raise exception 'approved art_approval line'; end if;
  if not pg_temp.has_blocker(om, 'print_file_invalid') then raise exception 'art_approval line needs an attachment of its order'; end if;

  update public.shop_settings set invoice_required_to_release = true;
  if not pg_temp.has_blocker(oa, 'invoice_required', true) then raise exception 'invoice required'; end if;
  update public.shop_settings set invoice_required_to_release = false;

  on_ := pg_temp.site_order(var);
  update public.order_items set quantity_cancelled = quantity where order_id = on_;
  if not pg_temp.has_blocker(on_, 'no_items') then raise exception 'no live lines'; end if;

  if (public.pod_send_gate(oa, true, null))[1] <> 'manual_reason_required' then raise exception 'manual needs a reason'; end if;
  if 'manual_reason_required' = any (public.pod_send_gate(oa, true, 'owner ok')) then raise exception 'reason accepted'; end if;
  if 'manual_reason_required' = any (public.pod_send_gate(oa)) then raise exception 'automatic needs no reason'; end if;
  if cardinality(public.pod_send_blockers(oa, false)) <> 0 then raise exception 'order should be ready again'; end if;

  insert into public.pod_orders (order_id, provider, reference_id, ship_to, currency, sent_by)
  values (oa, 'gelato', na, '{"name":"Ana","country":"PT"}', 'EUR', admin_id);
  if not pg_temp.has_blocker(oa, 'already_sent') then raise exception 'a live attempt must report already_sent'; end if;

  perform pg_temp.as_role('anon');
  perform pg_temp.expect(format('select public.pod_send_gate(%L)', oa), 'permission denied');
  perform pg_temp.expect(format('select public.pod_send_blockers(%L, true)', oa), 'permission denied');
  perform pg_temp.expect(format('select public.pod_send_hard_blockers(%L)', oa), 'permission denied');
  perform pg_temp.expect(format('select public.pod_order_paid(%L)', oa), 'permission denied');
  perform pg_temp.expect(format('select public.pod_order_blockers(%L, true)', oa), 'permission denied');
  perform pg_temp.expect(format('select public.shop_order_paid(%L)', oa), 'permission denied');
  perform pg_temp.expect('select * from public.shop_order_overview', 'permission denied');

  perform pg_temp.as_role('authenticated', admin_id);
  perform pg_temp.expect(format('select public.pod_send_gate(%L)', oa), 'permission denied');
  perform pg_temp.expect(format('select public.pod_send_blockers(%L, true)', oa), 'permission denied');
  perform pg_temp.expect(format('select public.pod_send_hard_blockers(%L)', oa), 'permission denied');
  perform pg_temp.expect(format('select public.pod_order_paid(%L)', oa), 'permission denied');
  perform pg_temp.expect('select ship_to from public.shop_order_overview', 'column "ship_to" does not exist');
  perform pg_temp.expect('select delivery_address from public.shop_order_overview', 'column "delivery_address" does not exist');
  select count(*) into cnt from public.shop_order_overview where order_id = oa;
  if cnt <> 1 then raise exception 'overview should list the site order for shop.view'; end if;
  select s.ready_auto into ready from public.shop_order_overview s where s.order_id = oa;
  if ready then raise exception 'an order with a live attempt is not ready'; end if;
  if public.pod_order_blockers(ofx, false) is null then raise exception 'admin must see blockers'; end if;
  if not public.shop_order_paid(ofx) then raise exception 'admin sees paid'; end if;
  select count(*) into cnt from public.shop_order_overview
   where order_id = ob and not paid and 'no_payment' = any (send_blockers);
  if cnt <> 1 then raise exception 'unpaid order must show in the overview as unpaid'; end if;
  select count(*) into cnt from public.shop_order_overview
   where order_id = ofx and paid and ready_auto is not null and ready_manual is not null;
  if cnt <> 1 then raise exception 'overview exposes paid, ready_auto and ready_manual'; end if;

  perform pg_temp.as_role('authenticated');
  select count(*) into cnt from public.shop_order_overview;
  if cnt <> 0 then raise exception 'no shop.view, no rows'; end if;
  if public.pod_order_blockers(oa, true) is not null then raise exception 'no pod.view, no blockers'; end if;

  perform pg_temp.as_role('service_role');
  if not ('no_payment' = any (public.pod_send_gate(ob))) then raise exception 'service_role runs the gate'; end if;
  perform pg_temp.expect(format('select public.pod_send_blockers(%L, true)', oa), 'permission denied');
  perform pg_temp.expect(format('select public.pod_send_hard_blockers(%L)', oa), 'permission denied');
  perform pg_temp.expect(format('select public.pod_order_paid(%L)', oa), 'permission denied');
  perform pg_temp.expect(format('select public.pod_order_blockers(%L, true)', oa), 'permission denied');
  perform pg_temp.expect(pg_temp.pod_insert_sql(ob, admin_id), 'pod_send_blocked');

  perform pg_temp.owner();
  raise notice 'L43 ok';
end $$;

rollback;
