# Market restructure: SQL test run (LOCAL DB only)

Status: stopped at the turn limit. No migration was edited: this battery found no confirmed defect in `20270203000100-0900`. Only the local Supabase (`supabase_db_memoria-print`) was used.

## Fixture setup
- Admin `hello@memoriaprint.pt` (approved, admin) exists after `npx supabase db reset` (migration `20261005000100_seed_admin.sql`).
- Seeders must run inside `begin; ... commit;` (they use transaction-local `set_config`); in autocommit they fail with `forbidden`.
- 001 fails with `option_invalid` (stale: needs `product_attribute_usage`); 002 already provides 75 products, 78 variants, 6 customers. 002, 002b, 003 apply.
- 004 (dev-only shop pilot) opens PT and seeds prices and payment methods, which breaks tests that assume a closed, unpriced PT (L05, L10, L29-L33, L51, L80, L83). The battery was run WITHOUT 004.
- 002 does not advance sequences: after seeding run `select setval('public.order_number_seq',1000), setval('public.sale_number_seq',1000), setval('public.purchase_number_seq',1000)`.

## Results
- Run 1 (no fixtures): 15 PASS / 48 FAIL (63 tests).
- Final (seeders 002, 002b, 003, sequences advanced, no 004; L84-L86 excluded; 62 tests): 27 PASS / 35 FAIL.
- New tests L76-L80, L82, L83 PASS. L81 FAILS `currency_mismatch` (other developer's file, not touched).

## Changes (tests only, category b: stale versus older migrations or the new design)
- L45 L47 L50 L53 L56 L57 L58 L62 L75: `order_attachments.storage_key` has been unique since 20261012000300; attachment key made unique per row. Only L45 passes; the others fail later for unrelated reasons (L47 status_invalid, L50 refund_original_invalid, L53 alert vector, L56 malformed array literal, L57 shop_checkouts_order_state_check, L58 permission denied on pod_events, L62 blocker no_payment, L75 market_not_open).
- L76: GB cart rejected (`currency_not_released`). Now uses an EUR market `ES`, opens PT and ES, and the checkout helper ships to the market country. PASS.
- L82: needs `market_settings.multi_currency_ready`, USD/GBP active, a USD sale and receivable for USD payments, receivable base 1000 so a refund of 500 fits, and `reset role` before reading `payment_fx_records`. PASS.
- L05: `tax_mode` `not_collected` (gate `tax_not_modeled` since 20261108000300); now stops at `payment_method_missing` (older gate, fixture).
- L37: `shop_current_terms` returns 5 keys since 20270201000100; count updated. PASS.
- L28: checkout_ttl_minutes 45 (20270105000050); now stops at `setting_invalid` (older).
- L74: PT opened in the fixture; still fails `state: eligible for the owner` (customer cancel, unrelated).

## Failing and left alone (not caused by 20270203*)
- L14: tripwire, `refund_payment` source names a currency since 20270101000100.
- L20, L27: fixtures need a payments.view-only profile or an admin auth context (`receivable_balances` filters by `has_action`).
- L22: 11 queued jobs from the snapshot are claimed first (environment).
- L26: one active session per receivable (20261202000100), fixture clash.
- L29: `market_tax_rules_inactive_only` (20261108000100). L30-L33: `authenticated` has SELECT on `shop_carts` by design since 20270102000100; tests expect denial.
- L18 L19 L39 L41 L42 L43 L46 L49 L61 L63 L64: older gateway/shop/POD fixtures, not analysed in depth.
- L09 (print_files permission), L11 (needs 17 active variations), L81 (other developer).
- L10: `flat zone vector failed`: got min_price 1905 and margin_required 350, test expects 2080 for the free-shipping case. The returned vector is arithmetically consistent with the 350 floor; needs owner review of the expected vector versus `market_unit_economics_calc` (20270203000200/600). Not confirmed as a defect.

## Baseline comparison (local DB, `db reset --version 20270202003200`, same fixtures, L76-L86 skipped)
- Seeder 001 does apply on a clean DB (the earlier `option_invalid` came from a half-seeded DB); disregard the "001 is stale" note above.
- Baseline FAIL: 36 tests (L05 L09 L10 L11 L14 L18 L19 L20 L22 L26-L33 L39 L41-L43 L46 L47 L49 L50 L51 L53 L56-L58 L61-L64 L74 L75). Full chain FAIL: 36 incl. L81 (28 after the L10 fix below).
- Regressions (PASS at baseline, FAIL in full chain): none. Identical error text in both chains for every shared failure except L05, L10, L28, L29-L33, whose baseline error is a missing new object (`shop_margin_floors`, `daily_order_cap`), so the committed tests already target the new design; their full-chain failures are old-schema behaviour (L29 inactive_only 20261108000100, L30-L33 shop_carts grant 20270102000100, L28 TTL/settings, L05 payment_method gate).
- L51 fails at baseline (needs new objects) and passes in the full chain.
- Pre-existing failures (identical at baseline): L09 L11 L14 L18 L19 L20 L22 L26 L27 L39 L41 L42 L43 L46 L47 L49 L50 L53 L56 L57 L58 L61 L62 L63 L64 L74 L75.

## L10 verdict
Test vector wrong, function correct. The 2080 vector came from the old 25 percent margin (25 percent of 2080 = 520); after the switch to the 350 EUR floor, cost 1500 (1000 product + 500 shipping), fee 2.9 percent gives min price 1905 (1905 - 55 - 1500 = 350). Test updated (min 1905, below-minimum probe 1904). L10 now PASS. No migration changed.

## Analytics migrations and final run
- Full chain (`npx supabase db reset`, local) applies without error up to `20270204000200`.
- L84 PASS, L86 PASS. L85: fixture fix only (`min/max(uuid)` does not exist: cast through text). PASS.
- L81 (now readable): two test fixture bugs, both fixed in the test: USD payments inserted without `currency` (default EUR tripped `payments_currency_match`), and the expected EUR to-collect was computed as owner, where `receivable_balances` (filtered by `has_action`) returns no rows; now computed after switching to the admin role. PASS. `20270203000700` untouched, no defect found.
- Final run after reset and fixtures (no seeder 004): 33 PASS / 33 FAIL of 66. Failing set is the pre-existing set from the baseline comparison (L22 now passes on a fresh DB); no regression. No migration edited.
