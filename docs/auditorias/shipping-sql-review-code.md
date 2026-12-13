# Shipping method choice: SQL code review

Scope: migrations `20270209000{100,200,300,400}`, `supabase/tests/L95.sql`, `errors.ts`. Read-only, nothing executed (no Postgres). Verdict: no blocker found in syntax or regression; 2 behavior findings should be fixed before enabling the flag.

## Diff verification (mechanical, done with `diff` against the latest prior definitions)
Each redefined body equals its predecessor plus only the intended hunks. Nothing dropped.
- `market_unit_economics_calc` (6 args) vs `20270203000600` L81-430: only `p_methods`/`v_meths`, `v_meths is null or ... = any(v_meths)` on every quote query, the max() block, and the `shipping_methods` output key. Flag off gives `v_meths = null`, so the same queries run as before.
- `shop_quote_calc` (6 args) vs `20270203000610` L41-269: only the new vars, input check, `v_choice`, `not v_choice` on the per-line shipping sum, the option block, and 3 output keys.
- `shop_quote` (6 args) vs `20270203000610` L293-349: only the pass-through and 3 output keys.
- `shop_checkouts_guard` vs `20270203000620` L1-81: only the two INSERT checks. `shop_checkout_begin` vs `20270203000620` L82-: only the method, hash, option, reuse and insert hunks. `shop_checkout_view` vs `20270105000100` L27-: only the 4 keys.
- `pod_send_claim` vs `20270120000100`: only `v_stored`/`v_quote` and the wrapped auto-pick (re-indented, same text). Signature and defaults unchanged.
- Overloads: 5-arg economics/`shop_quote_calc`/`shop_quote` become SQL wrappers that call the new 6-arg (same param names, same return type, `create or replace` is legal). No defaults on the 6-arg versions, so no ambiguity. The old 8-arg `shop_checkout_begin` is dropped, so the 9-arg one with a default is unambiguous. Named-arg callers (PostgREST/supabase-js) still work.
- Grants: all new internals revoked from public/anon/authenticated/service_role; `shop_quote` 6-arg re-granted to anon/authenticated; `begin` 9-arg to service_role only; `pod_send_claim` regranted; override and flag RPCs to authenticated with `has_action`. `search_path` set everywhere; internals use `public, pg_temp`.
- Flag-off behavior: identical numbers and errors. Only additive JSON keys (`shippingOptions: []`, `shippingSelected: null`, `shippingMethodChanged: false`, `shipping_methods: null`, view keys). TS zod objects are not strict on these.
- Syntax: no error found by reading (CTE-in-CASE aggregate, `with ... select into`, `before update of` triggers, `jsonb_array_elements(...) alias` idiom all valid). Order trigger key `substr(key, 10)` is correct for `'checkout:'` (9 chars); `shop_order_create` inserts `channel='site'` and the same key.

## Findings (ranked)

1. MEDIUM-HIGH. Exact price equality blocks paid orders on any quote drift. `20270209000400` L289-296: automatic send raises `pod_shipment_method_missing` when the re-quoted sum differs from `shipment_price_cents` (in either direction). Quotes refresh at least every 30 days, so drift is routine. The spec (section 7) says the owner absorbs it and the order is not stuck. Partial cancellation also triggers it (the open-quantity sum differs from the paid sum). The error name is misleading too. Fix: when `v_quote is not null`, always use `v_stored`. Treat a price difference as a logged/alerted condition (or block only when quote > paid beyond a tolerance, as an explicit owner decision D4), and reserve `pod_shipment_method_missing` for a method that has no quote.

2. MEDIUM. A manual send/resend on drift silently re-picks the cheapest method. Same block, L289-318: when `v_quote` is not null but prices differ and `v_manual`, `v_method` stays null and the 7-day auto-pick runs. The customer paid for method X and may be shipped with method Y, and the staff member is not told. It also hits `pod_resend_prepare` (always manual). Fix: same as finding 1 (stored method wins when it still has a quote). Fall back to auto-pick only when `v_quote is null`.

3. MEDIUM. `market_shipping_choice_set` (`...000100` L162-186) changes what customers are charged (worst method to cheapest) with no state guard and no audit row. `market_update` forbids pricing/shipping config changes in `pilot`/`open` (`20261105000100` L164-168) and `market_set_state` writes `market_state_log`. Fix: write an audit row (actor, from/to, reason param) and decide explicitly whether to allow it live. Also drop the `p_version is not null` bypass for this RPC, or document it.

4. MEDIUM. `pod_shipping_method_override` (`...000400` L115-165): re-running overwrites the previous override with no history; no `order_status_log` entry (unlike `pod_resend_prepare`); no `p_version` (project convention: optimistic lock) and `orders.version`/`updated_at` are not bumped. Fix: add an `order_status_log` row (extend the action list if constrained), add `p_version` with `version_conflict`, bump version.

5. LOW. Price drift between quote and begin is accepted silently. `shop_checkout_begin` only rejects a vanished method; if the method price changed, the customer is charged the new price (spec section 7 wants a confirmation). Fix: optional `p_expected_shipping_cents` (default null) raising a `shipping_price_changed` error (new code in `errors.ts`) when it differs. Can wait for the TS step.

6. LOW. Reuse/idempotency compares `shipping_options` jsonb that embeds `validUntil` (a timestamptz rendered with the session TimeZone) and `quoteIds` (`...000300` L325-326). A quote refresh or a TimeZone difference creates a new checkout and expires the old one. Safe but noisy. Fix: emit `validUntil` with `to_char(... at time zone 'utc' ...)` in `shop_shipping_candidates` L137, and compare only `method` and `shippingCents`.

7. LOW. `c.e->>'method' collate "C"` (`...000100` L59) parses as `c.e ->> ('method' collate "C")` (COLLATE binds tighter than `->>`). It still yields a "C"-collated result, so it works by accident. Fix: `(c.e->>'method') collate "C"`.

8. LOW. `shop_shipping_options` (`...000100` L149-160) is unused by any function and skips the margin check; a future caller could offer an option below the floor. Fix: drop it, or comment that it is not a pricing source. Keep L95's coverage via `shop_shipping_select`.

9. LOW. Currency scope mismatch: at checkout, economics for a base-currency market does not filter `q.currency` (`v_qcur` is null), while `pod_order_method_shipping` filters `q.currency = v_cur` (L103). With mixed-currency quote rows the sums can differ and block send. Fix: normalize both sides (filter currency in both) or see finding 1.

10. LOW (performance/abuse). Flag-on `shop_quote` is anon-callable: per line, 1 candidates call + 1 economics call, plus 2 economics calls per offered option; `shop_catalog`/`shop_variant_public_price` add one candidates call per variant. Timeouts (2s/3s) bound it, but rate limiting and a load test with 20 lines are advised before enabling.

11. INFO. `src/lib/shared/supabase/database.types.ts` still has the 8-arg `shop_checkout_begin` Args and none of the new RPCs; run `npm run db:types` after the migrations are applied. `errors.ts` is fine (3 new codes; `shipping_unavailable` maps to `item_unavailable` through `shop_quote_public_code`). L95.sql is syntactically sound but covers only the pure rule, defaults and grants. The fixture scenarios (intersection, margin drop, begin snapshot, claim behavior) remain untested, and findings 1-2 are the ones that most need a fixture test.

## Not verified
Real parse/plan in Postgres; runtime plpgsql errors (lazy compile); the `COLLATE` on an `unknown` literal (finding 7) behaves as described but was not run.
