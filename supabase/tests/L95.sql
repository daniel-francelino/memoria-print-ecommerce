-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L95.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY, superuser)
-- Needs migrations up to 20270209000400. NEVER EXECUTED. Covers ONLY: the pure selection rule, the flag default, the dropped/renamed signatures and the grant matrix.
-- It does NOT cover the order snapshot or its guard, pod_send_claim (H1/H2: stored method kept, drift recorded, missing-quote marker), the override audit, checkout begin,
-- or any margin/option scenario: those need seeded variants, verified links, quotes, a paid checkout and a gate-clean order, and no fixture was written. See the TODO list.
begin;
alter table public.shop_checkouts disable trigger shop_checkouts_a_account_trg;

create function pg_temp.ok(p_ok boolean, p_what text) returns void
language plpgsql as $$
begin
  if p_ok is not true then
    raise exception 'assertion failed: %', p_what;
  end if;
end $$;

do $$
declare
  v jsonb;
begin
  perform pg_temp.ok((select column_default from information_schema.columns
                       where table_schema = 'public' and table_name = 'markets' and column_name = 'shipping_method_choice') = 'false',
                     'flag defaults to off');
  perform pg_temp.ok(not exists (select 1 from public.markets where shipping_method_choice), 'no market has the flag on after migration');

  v := public.shop_shipping_select('[
    {"method":"c","shippingCents":900,"etaMax":5},
    {"method":"a","shippingCents":674,"etaMax":9},
    {"method":"b","shippingCents":674,"etaMax":3},
    {"method":"d","shippingCents":3100,"etaMax":2}]'::jsonb);
  perform pg_temp.ok(jsonb_array_length(v) = 2, 'two options at most');
  perform pg_temp.ok(v->0->>'method' = 'b' and v->1->>'method' = 'a', 'price asc, tie broken by faster etaMax');

  v := public.shop_shipping_select('[
    {"method":"z","shippingCents":500},{"method":"y","shippingCents":500}]'::jsonb);
  perform pg_temp.ok(v->0->>'method' = 'y' and v->1->>'method' = 'z', 'missing ETA ties by method uid');

  v := public.shop_shipping_select('[{"method":"only","shippingCents":100}]'::jsonb);
  perform pg_temp.ok(jsonb_array_length(v) = 1, 'single method offered alone');
  perform pg_temp.ok(public.shop_shipping_select('[]'::jsonb) = '[]'::jsonb, 'none gives empty');
  perform pg_temp.ok(public.shop_shipping_select(null) = '[]'::jsonb, 'null gives empty');
  perform pg_temp.ok(public.shop_shipping_methods_of('[{"method":"b"},{"method":"a"}]'::jsonb) = array['b', 'a'], 'methods keep order');

  perform pg_temp.ok(public.shop_shipping_candidates(gen_random_uuid(), '[]'::jsonb, null) = '[]'::jsonb, 'unknown market gives no candidates');
  perform pg_temp.ok(to_regprocedure('public.shop_shipping_options(uuid, text, jsonb, text)') is null, 'non-pricing shop_shipping_options not created');
end $$;

do $$
declare
  fn text;
begin
  foreach fn in array array[
    'public.shop_shipping_select(jsonb)', 'public.shop_shipping_methods_of(jsonb)',
    'public.shop_shipping_candidates(uuid, jsonb, text)', 'public.pod_priced_quotes(uuid, text, text, text, boolean)',
    'public.shop_shipping_option_has(jsonb, text, bigint)',
    'public.market_unit_economics_calc(uuid, uuid, int, boolean, text, text[])',
    'public.shop_quote_calc(uuid, text, text, jsonb, text, text)', 'public.orders_shipping_snapshot()',
    'public.orders_shipping_guard()', 'public.pod_order_method_shipping(uuid, text, text, text, text, text, boolean)'
  ] loop
    perform pg_temp.ok(not has_function_privilege('anon', fn, 'execute') and not has_function_privilege('authenticated', fn, 'execute')
                       and not has_function_privilege('service_role', fn, 'execute'), 'internal function closed: ' || fn);
  end loop;
  perform pg_temp.ok(has_function_privilege('anon', 'public.shop_quote(uuid, text, text, jsonb, text, text)', 'execute'), 'shop_quote 6 args open to anon');
  perform pg_temp.ok(not has_function_privilege('service_role',
    'public.shop_checkout_begin(bytea, int, text, jsonb, jsonb, uuid, boolean, bytea, text, bigint)', 'execute'), 'begin closed to service_role (wrapper only)');
  perform pg_temp.ok(not has_function_privilege('anon',
    'public.shop_checkout_begin(bytea, int, text, jsonb, jsonb, uuid, boolean, bytea, text, bigint)', 'execute'), 'begin closed to anon');
  perform pg_temp.ok(to_regprocedure('public.shop_checkout_begin(bytea, int, text, jsonb, jsonb, uuid, boolean, bytea)') is null, 'old 8-arg begin dropped');
  perform pg_temp.ok(to_regprocedure('public.shop_checkout_begin(bytea, int, text, jsonb, jsonb, uuid, boolean, bytea, text)') is null, 'intermediate 9-arg begin never created');
  perform pg_temp.ok(exists (select 1 from public.actions where key = 'pod.shipping_override'), 'override action exists');
  perform pg_temp.ok(not exists (select 1 from public.role_actions where action_key = 'pod.shipping_override'), 'override action not auto-assigned');
  perform pg_temp.ok(has_function_privilege('service_role', 'public.pod_send_claim(uuid, uuid, boolean, text)', 'execute'), 'claim still for service_role');
  perform pg_temp.ok(not has_function_privilege('anon', 'public.pod_shipping_method_override(uuid, text, text, int)', 'execute'), 'override closed to anon');
end $$;

-- TODO (needs fixtures, none written): H1/H2: paid order with stored method X and an expired quote for X still claims with X and records shipment_drift_cents, a missing quote
-- returns blocked pod_shipment_method_missing with orders.shipment_blocked_reason set (also for manual send, resend, reprint); override audit rows accumulate and cannot be updated;
-- override rejected for non-site, unpaid, cancelled or version-stale orders.
-- flag on + two variants with different method sets -> only the intersection is offered and prices are sum of shipping x quantity;
-- option that breaks the 10 EUR floor is dropped without backfill; unknown requested method -> shop_quote shippingMethodChanged, begin raises shipping_method_unavailable;
-- same idempotency key with another method -> checkout_idempotency_conflict; stored shipping_options/method immutable (checkout_immutable);
-- paid checkout -> orders.shipment_* copied, update raises order_shipping_immutable; pod_send_claim: stored method used without 7-day quote, price drift or missing quote
-- raises pod_shipment_method_missing unless manual, override only via pod_shipping_method_override; flag off -> every output and the claim behave as before.

rollback;
