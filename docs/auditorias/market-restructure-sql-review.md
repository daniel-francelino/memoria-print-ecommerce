# Market restructure Phase A: SQL review

Scope: `supabase/migrations/20270203000100/200/300_*.sql`, tests L76 and edits to L10/L11/L28-L33/L51, `supabase/seeders/dev/004_shop_pilot.sql`. Read-only review by reading and diffing; nothing was executed (no database, no CLI). Zone: critical (checkout cap, price/margin).

Verdict: **changes required (2 HIGH, see "Owner correction" at the end)**. Production SQL is otherwise correct by reading. The HIGH findings supersede the verdict text and the cap analysis above where they conflict.

## Verified (no finding)

1. Redefinitions diffed against the latest prior body (extracted with awk, `diff`):
   - `market_unit_economics_calc` vs `20261108000100:255`: only `create or replace`, `v_floor` declaration/select, the `margin_unset` test, `v_pct := 0`, `v_abs := v_floor`, and the three `market_price_meets` / `market_margin_required_cents` argument pairs. Everything else identical (same `security definer`, `search_path = public`, ACL kept by `create or replace`).
   - `market_upsert` vs `20261108000300`: only the three keys removed from `allowed`, the lock list and the update set.
   - `market_set_state` vs `20261108000300`: only the one condition line replaced (floor row for `m.currency` + `weekly_order_cap_active and daily_order_cap is not null`).
   - `shop_checkout_begin` vs `20270105000100:85`: only `c_week`, `v_cap`, `v_open` removed and the lock/count block replaced by `shop_cap:global` + `shop_cap_reached()`. Grants unchanged (service_role only).
   - `shop_settings_set` vs `20270202001900`: only the two keys in `allowed` and two `case` lines added.
   - `shop_market_cap_reached(uuid)`: signature kept, so `shop_quote` is not redefined; ACL (revoked from all) is retained.
   No other migration reads `m.min_margin_*` or `markets.weekly_order_cap` (grep).
2. Security: all new functions are `security definer` with `search_path = public, pg_temp` (the three older redefinitions keep their original `public`). `shop_margin_floor_set`: `has_action('markets.configure')` first, revoked from public/anon/service_role, granted to authenticated; anon fails inside `has_action`. `shop_cap_reached` revoked from every role (only definer callers). New tables: RLS on, select-only grants, delete/truncate/log update blocked by triggers, writes only via the function. `shop_checkouts` rows are inserted only by `shop_checkout_begin`, so the one lock covers every cap-relevant insert.
3. Cap logic: counting rule equals the old one minus the market filter; rolling `now() - interval` windows; `shop_cap_reached` is `stable` but is evaluated as its own statement after `pg_advisory_xact_lock`, so under READ COMMITTED it sees every committed begin (visibility is correct). Lock order is `shop_idem:<key>`, then row locks on the cart's own open checkouts, then `shop_cap:global`; no code takes the cap lock before another lock, and the holder never needs another waiter's rows, so no deadlock. The cap check stays after the idempotent-reuse return and after the stale-checkout expiry loop (the cart's own expired holds free their slot in the same transaction). `cap_reached` returns `{status:'cap_reached'}` without error as before. Null semantics: `daily_order_cap` null disables only the daily test; `weekly_order_cap` null (seeded) means no weekly limit, matching the owner decision; `weekly_order_cap_active = false` disables both (and skips the lock).
4. Floor: the seed is `insert ... on conflict do nothing`, the cap `update` is guarded by `daily_order_cap is null` (the column was just added, so it runs once; re-run is impossible anyway because `add column` is not idempotent). `shop_margin_floor_set` rules are consistent: absent row needs `p_version is null`, existing row needs a matching non-null version, concurrent first inserts resolve through `unique_violation -> version_conflict`, validation precedes the version check. Delete/truncate of floors is blocked, so `margin_unset` can only occur for a currency that never had a row (GBP/USD/CAD markets stay unopenable, as intended). The strict gate (`shop_variant_public_price`) hides variants below a raised floor with no further code.
6. L10 vectors recomputed by hand from `market_fee_cents = (total*bps+5000)/10000 + fixed`, cost 1000, quoted shipping 500, card 150 bps + 25:
   - 1400: fee 54, margin 346, floor 350, min 1404 (1403 gives 349), shortfall 4; 1403 gives shortfall 1; 1404 gives margin 350. OK.
   - fee 200 bps at 1406: fee 63, margin 343; min 1413 (1412 gives 349), shortfall 7. OK.
   - shipping 0, floor 350: min 1396 (1395 gives 349). Floor 300: 1345 gives fee 45, margin 300; 1344 gives 299. OK.
   - two methods, floor 350: google_pay at 1405 fee 55, margin 350; 1404 gives 349; card is 54. OK.
   - floor 100000000 gives `impossible`. OK.
   - L11/L29-L33/L51 floor 352 with price 1406: fee 54, margin 352 (boundary, passes); 1395 stays below (342). OK. (L11 other prices 2080/8647 pass trivially.)

## Findings (ranked)

### F1. Medium: dev seeder aborts for any variant priced below about 18.61 EUR
`supabase/seeders/dev/004_shop_pilot.sql:150-163` calls `market_price_set(..., v.price_cents)` then `market_price_activate` for up to 6 products; the filter at line 101 only requires price >= 500. With the seeder's own placeholders (cost 30 % + 250 shipping on a `flat_zone` market, card 150 bps + 25) the margin is below 1000 for any price under 1861 cents (1861 gives exactly 1000, 1860 gives 999). The dev snapshot catalog has many variants at 600, 1200, 1500, 1700 (grep of `price_cents` in `supabase/seeders/dev`), so activation raises `margin_below_minimum` and the whole `do` block aborts (pilot not opened). The old 10 % rule never triggered this.
Fix: in the seeder, raise the price to `min_price_cents` from `public.market_unit_economics(...)` (or `greatest(price, min)`), or filter products whose variants reach the floor. Separately, tell the owner: with real Gelato costs a 10 EUR profit floor makes the 6-17 EUR prints unsellable (business consequence, not a defect).

### F2. Medium: L28 breaks (seed version is now 2)
`supabase/tests/L28.sql:94` asserts seed `version = 2`, but lines 110-120 still assume 1: `shop_settings_set(..., 1)` now raises `version_conflict` before the intended `setting_invalid` (version is checked before the update, `tables.sql:137`), line 115 asserts `version = 1`, lines 117-120 expect 2 and 3. Fix: read the version into a variable (as L51:144 does) or adjust all literals by +1.

### F3. Medium: L05 not updated
`supabase/tests/L05.sql:79` still sends `min_margin_kind`, `min_margin_value`, `weekly_order_cap` to `market_upsert`, which now raises `setting_invalid`. Fix: drop those keys (the seeded floor and cap already satisfy the gate).

### F4. Medium: abandoned checkouts can lock the whole store (D4, now store-wide)
`global_cap.sql:12-17` counts unexpired `created`/`awaiting_payment` checkouts. With cap 3 for the entire store, three unpaid checkouts by any anonymous visitor close every market for `checkout_ttl_minutes` (31) and can be repeated indefinitely (about 6 requests per hour). Previously this was per market with cap 10. Owner has D4 pending; the effect is now a cheap store-wide denial of sales. Fix options: per-IP/per-email rate limit in the begin path (`client_ip_hash` exists), count open holds only when a payment session is `open`, or shorter TTL for the first hold. At minimum record the owner's explicit acceptance.

### F5. Medium: cap and master-switch changes are not logged; `shop_economics_log` has dead fields
`shop_settings_set` (`tables.sql:110-206`) updates `daily_order_cap`, `weekly_order_cap`, `weekly_order_cap_active` with no reason and no `shop_economics_log` row; only `updated_by/updated_at` (overwritten on every change) remain. The log's check allows `daily_order_cap` and `weekly_order_cap` and the doc (section 2) lists them, but nothing writes them. Raising the cap or flipping the switch (which disables the daily cap too) is the control that bounds exposure and is only guarded by `shop.manage`. Assess: not a correctness bug, an audit gap versus the doc. Fix: an `AFTER UPDATE` trigger on `shop_settings` writing old/new for the three cap fields (add a `cap_active` field to the check; reason can be a fixed marker since `shop_settings_set` has no reason argument), or a dedicated `shop_order_caps_set(..., p_reason, p_version)` and remove those keys from `shop_settings_set`. Otherwise amend the doc to say caps are not logged.

### F6. Medium: weekly semantics diverge from the doc and leave a dead setting
Owner decision: no weekly limit. The migration adds a new `weekly_order_cap` column and enforces it, while `weekly_order_cap_default` (NOT NULL, default 10) is no longer read by any SQL but is still writable and carried by TS (`CAP_KEYS` in `src/lib/erp/markets/store-limits.functions.ts:8`, `shopSettingsPatch`). Doc section 2 still says the default column "means weekly cap", section 4 and section 10 still say 21 per week, and section 3 says `market_set_state` needs "a weekly value" (the SQL needs `daily_order_cap is not null`, which is correct for the owner decision). Risk: someone edits `weekly_order_cap_default` expecting enforcement. Fix: update the doc; stop sending `weekly_order_cap_default` from the UI; consider dropping the unused `weekly_order_cap` column if no weekly limit is wanted (YAGNI), or document it as optional.

### F7. Low: L76 gaps
- `L76.sql:202-203`: the "paid inside 24 h counts" assertion is vacuous; three open checkouts already reach the cap (line 190), so it passes even if paid rows were ignored. Reduce the open ones to two first.
- No executed or scripted cross-market begin/concurrency test (doc step 4 acceptance says extend L31); only a comment (lines 3-6). L31 still uses PT only.
- Nothing tests that a checkout older than 24 h but inside 7 d is excluded by the daily cap with a weekly cap set.

### F8. Low: behaviors to accept explicitly
- A late payment on an `expired` checkout (state goes to `paid`/`review`, created_at inside the window) can push the count above the cap; a paid order cancelled by the customer still holds its slot for 24 h (no cancelled state in `shop_checkouts`). The cap is an exposure limit, not a hard guarantee.
- `shop_margin_floor_set` accepts 0 and no-op changes (logs a row); lowering is allowed by design (D3). The UI must pass `null` version for a currency without a row (first-insert rule), non-null otherwise.
- `s` is read before the cap lock (`shop_checkout_begin`), so a switch flipped during the call may be missed once; negligible.
- Count query has no index leading with `created_at` (`shop_checkouts_market_week_idx` leads with `market_id`); fine at current volume, add `(created_at) where state in (...)` if checkouts grow.
- Doc section 5/0: `margin_unset` for non-EUR currencies is intentional until Phase C.

## Doc contradictions to fix
Section 0/D1 (no weekly) vs sections 2, 4, 10 (21 per week, two windows); section 3 `market_set_state` text; `weekly_order_cap_default` meaning; "version-guarded seed" is moot (single-run migration, guard is `daily_order_cap is null`).

## Owner correction (received after the review): 3 orders/day is a goal, not a cap

The cap must be optional, OFF by default (switch off, no daily value), and must never gate market opening. Against that rule:

### H1. HIGH: cap seeded ON with daily 3 (store stops selling after 3 orders)
`supabase/migrations/20270203000100_market_restructure_tables.sql:45-50` sets `daily_order_cap = 3, weekly_order_cap_active = true`. `shop_checkout_begin` (`20270203000300:240-245`) then answers `cap_reached` and `shop_quote` hides prices store-wide once 3 checkouts exist in 24 h. Fix: new seed `daily_order_cap = null`, `weekly_order_cap_active = false` (do not touch `version` unless a row changes); keep `shop_cap_reached` (`000300:9-11`) returning false when off (already does). Update the asserts that encode the old seed: `L10.sql` (about line 146-148), `L28.sql:93`, `L76.sql:92-98`, and the L31/L32/L33/L51 setups (which currently switch the cap off/on explicitly; with the new seed only the tests that exercise the cap need to enable it).

### H2. HIGH: `market_set_state` requires a cap to open a market
`20270203000200_market_restructure_economics.sql:386` requires `weekly_order_cap_active and daily_order_cap is not null`, so with the cap off no market can reach pilot/open (`market_criteria_unmet`). Fix: delete that condition (keep the floor-exists condition at line 385). Then the L05/L10/L29-L33 tests that open markets no longer depend on the cap seed. Doc sections 3, 8 ("gate hint") must drop the cap requirement.

Consequences for earlier findings: F4 (abandoned checkouts lock the store) only applies if the owner turns the cap on; F5 (cap changes unlogged) stays but is lower priority; F6 (weekly semantics) stays; L28 (F2) must be rewritten anyway because the seed version bump disappears if the seed update is removed (no `version = 2`): revert the L28 edit to version 1 and `weekly_order_cap_active` false.

## Added review: `20270203000400_market_restructure_admin_reads.sql` and `L77.sql`

- Guard `shop.view` inside a `security definer` function; revoked from public/anon, granted to authenticated; L77 covers anon and no-permission users. OK.
- Low: `search_path = public` lacks `pg_temp` (other new functions use `public, pg_temp`).
- Low: `next_daily_free_at` / `next_weekly_free_at` use the OLDEST counted checkout; when the count is already above the cap (late payments) or cap is lower than the count, the real free slot is the `(count - cap + 1)`-th oldest, so the date shown is too early. Correct only when count = cap.
- Low: the usage query duplicates the counting predicate of `shop_cap_reached`; if one changes the other drifts. Prefer one shared helper.
- New policy `read shop margin floors by shop view` (line 38-39) is additive to the `markets.view` policy (permissive policies OR together); acceptable, grants the floor to `shop.view` holders (low sensitivity).
