-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L46.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY, superuser)
-- Needs the migrations up to 20270116000100, the seeded PT market, the seeded provider 'gelato', one product variant, one
-- legal_document_versions row and an approved system admin profile. NOT executed yet.
begin;
alter table public.shop_checkouts disable trigger shop_checkouts_a_account_trg;

create function pg_temp.paid_site_order(p_variant uuid, p_paid boolean, p_paid_ago interval) returns uuid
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
  values (o, 1, p_variant, 'L46', 'Print', 'd', 'authorial', 'made_to_order', 1000, 2, now());
  insert into public.receivables (order_id, base_cents) values (o, 2000);
  if p_paid then
    insert into public.payments (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id)
    select r.id, 'receipt', 'card', 2000, 2000, current_date, gen_random_uuid() from public.receivables r where r.order_id = o;
  end if;
  insert into public.shop_checkouts
    (market_id, state, currency, lines, subtotal_cents, shipping_cents, tax_cents, tax_included, total_cents, ship_to,
     customer_email, customer_name, locale, terms_version_id, terms_accepted_at, idempotency_key, expires_at, paid_at,
     order_id, created_at)
  select (select id from public.markets where country_code = 'PT'), 'paid', 'EUR',
         jsonb_build_array(jsonb_build_object('variantId', p_variant, 'priceRowId', gen_random_uuid(), 'sku', 'L46',
           'name', 'Print', 'quantity', 2, 'unitCents', 1000, 'lineCents', 2000, 'priceRevision', 1)),
         2000, 0, 0, true, 2000, '{}'::jsonb, 'l46@example.com', 'Ana', 'pt-PT',
         (select id from public.legal_document_versions limit 1), now() - p_paid_ago, 'l46:' || o,
         now() - p_paid_ago + interval '1 hour', now() - p_paid_ago, o, now() - p_paid_ago - interval '1 minute';
  return o;
end $$;

create function pg_temp.active_alerts(p_order uuid) returns int
language sql as $$
  select count(*)::int from public.notifications
   where kind = 'pod.unsent' and ref_type = 'order' and ref_id = p_order and status = 'active'
$$;

do $$
declare
  var uuid := (select id from public.product_variants limit 1);
  admin_id uuid := (select p.id from public.profiles p join public.roles r on r.id = p.role_id
                     where r.key = 'admin' and r.is_system and p.status = 'approved' limit 1);
  oa uuid; ob uuid; oc uuid; oe uuid;
  n int; first_count int; pod uuid;
begin
  if var is null or admin_id is null then
    raise exception 'needs one variant and an approved admin';
  end if;
  assert exists (select 1 from public.notification_kinds where kind = 'pod.unsent' and required_action = 'pod.send'),
    'pod.unsent is registered for pod.send';

  alter table public.shop_checkouts disable trigger user;
  oa := pg_temp.paid_site_order(var, true, interval '3 hours');
  ob := pg_temp.paid_site_order(var, true, interval '10 minutes');
  oc := pg_temp.paid_site_order(var, false, interval '3 hours');
  oe := pg_temp.paid_site_order(var, true, interval '4 hours');

  set local role service_role;
  n := public.pod_unsent_notify(120, 100);
  reset role;
  assert pg_temp.active_alerts(oa) >= 1, 'paid, unsent and old: notified';
  assert pg_temp.active_alerts(ob) = 0, 'under the threshold: not notified';
  assert pg_temp.active_alerts(oc) = 0, 'unpaid: not notified';
  assert n >= 2, 'at least the two eligible orders examined';

  first_count := pg_temp.active_alerts(oa);
  set local role service_role;
  perform public.pod_unsent_notify(120, 100);
  reset role;
  assert pg_temp.active_alerts(oa) = first_count, 'second run does not duplicate';

  insert into public.pod_orders (order_id, provider, reference_id, state, ship_to, currency, sent_by)
  values (oa, 'gelato', 'L46-' || substr(oa::text, 1, 8), 'pending', '{}'::jsonb, 'EUR', admin_id)
  returning id into pod;
  update public.pod_orders set state = 'submitting', lease_expires_at = now() + interval '10 minutes' where id = pod;
  update public.pod_orders set state = 'submitted', external_id = 'l46-ext', lease_expires_at = null where id = pod;
  set local role service_role;
  perform public.pod_unsent_notify(120, 100);
  reset role;
  assert pg_temp.active_alerts(oa) = 0, 'a sent copy resolves the alert';
  assert pg_temp.active_alerts(oe) >= 1, 'other unsent orders keep their alert';

  set local role service_role;
  n := public.pod_unsent_notify(-5, 0);
  reset role;
  assert n = 1, 'p_limit below 1 is clamped to 1';
  set local role service_role;
  perform public.pod_unsent_notify(-5, 100);
  reset role;
  assert pg_temp.active_alerts(ob) = 1, 'p_minutes below 5 is clamped to 5 (10 minute old order is eligible)';

  set local role service_role;
  n := public.pod_unsent_notify(999999, 99999);
  reset role;
  assert n between 0 and 500, 'large arguments are clamped, no error';
  set local role service_role;
  n := public.pod_unsent_notify(null, null);
  reset role;
  assert n >= 0, 'null arguments use the defaults';

  begin
    set local role authenticated;
    perform public.pod_unsent_notify(120, 100);
    reset role;
    raise exception 'authenticated must not run pod_unsent_notify';
  exception when insufficient_privilege then
    reset role;
  end;

  begin
    set local role anon;
    perform public.pod_unsent_notify(120, 100);
    reset role;
    raise exception 'anon must not run pod_unsent_notify';
  exception when insufficient_privilege then
    reset role;
  end;
end $$;

rollback;
