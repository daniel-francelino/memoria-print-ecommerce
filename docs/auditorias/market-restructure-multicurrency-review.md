# Market restructure Phase C step 10: multi-currency SQL review

Scope: `supabase/migrations/20270203000600_multi_currency_core.sql` (core), `...000610_multi_currency_shop.sql` (shop), `...000620_multi_currency_checkout.sql` (checkout), `supabase/tests/L80.sql`. Read-only static review; nothing executed. Method: each redefined function was extracted from the latest prior migration and diffed against the new body.

Verdict: **APPROVE WITH CONDITIONS.** No blocker found on the EUR path or on charge integrity. Fix M1 and M2 before releasing any non-EUR currency. The rest can follow.

## Check results

| # | Check | Result |
|---|---|---|
| 1 | Function diffs vs latest prior body | Only intended currency lines changed. Verified for `market_unit_economics_calc` (vs 0200), `market_economics_raise`, `market_active_prices_gate`, `market_price_set`, `market_price_activate`, `payment_method_fee_set` (vs 0100), `shop_quote_calc`, `shop_quote` (vs 0121), `shop_variant_public_price`, `shop_catalog`, `shop_product` (vs 0103), `shop_cart_view` (vs 0201), `shop_cart_create`, `shop_cart_add` (vs 0104), `shop_checkouts_guard` (vs 0105-050), `shop_checkout_begin` (vs 0203-300, Phase A cap lock kept). The 4-arg signatures are kept as `create or replace` delegators, so their ACLs are preserved. |
| 2 | EUR byte-identical | Yes. Extra jsonb keys (`cost_source`, `fx_rate_micro`, `fx_buffer_bps`, `floor_cents`) are added only when `v_cur <> EUR`. Rounding, order and floor lookup are unchanged. Fee resolution for EUR returns the legacy catalog columns (card 280 + 25, mb_way 150 + 25 with `fee_currency` EUR), so results are the same. L80 asserts `eco = eco_null = eco_eur`. |
| 3 | `market_fx_convert_cents` | Good. numeric math (no overflow), rate < 1 or negative raises `setting_invalid`. Cost, shipping and floor round UP (seller-safe). Result above 1e15 returns null, which the caller maps to `impossible`. See L1. |
| 4 | Fee precedence | `payment_method_fees` row wins. Otherwise the legacy column applies only if `fee_currency = v_cur` and both values are non-null. Otherwise `fee_unknown`, which fails closed. MB WAY: `allowed_currencies = {EUR}` excludes it from non-EUR calcs, and the table check forbids a non-EUR mb_way fee. |
| 5 | Checkout | Currency comes from `shop_carts.currency` (server side). `shop_checkout_begin` has no currency argument. It recomputes via `shop_quote_calc(..., v_cur)`, price rows are matched on currency and `q->>'currency'` is checked. Reuse requires `o.currency = v_cur`, otherwise the old checkout is expired. The trigger checks cart currency = checkout currency and that the currency is active. Lock order is unchanged (cart FOR UPDATE, idem advisory, price share, checkout FOR UPDATE, global cap advisory). No new lock, so no new deadlock path. |
| 7 | Grants | Every new function is revoked from public. Helpers and calc are also revoked from anon and authenticated. User RPCs are granted only to `authenticated`. `shop_cart_*` is service_role only. `payment_method_fees` has RLS, a select policy with action checks, no write grant to anyone, and delete/truncate triggers. `shop_quote`, `shop_catalog` and `shop_product` stay anon-callable and expose only the currency. |
| 8 | Index change | Safe. Production rows are all EUR, and `(market, variant, currency)` is a weaker uniqueness than `(market, variant)`, so no existing row can violate it. Drop and create run in the same migration transaction (brief ACCESS EXCLUSIVE lock). The `shop_carts` backfill runs before the guard is replaced, so a closed non-EUR market cannot trip `currency_not_released`. |
| 9 | L80 vectors | Recomputed, all correct. Fee = `(total*bps+5000)/10000 + fixed` (half-up). EUR 1406: fee 54, margin 352. USD floor 352*1.1 = 387.2 -> 388. USD 1572: cost 1122, shipping 561, fee 32+30 = 62, margin 388. 1571 -> 387, below. Direct USD quote 900/400: 1344 gives fee 26+30 = 56, margin 388. 1343 -> 387, below. 1000 @ 1.1 @ 200 bps = 1122. 1001 -> 1102 up / 1101 down. The absurd-rate case returns null. |
| 10 | Doc / decisions | Consistent with D15 (store-wide `currencies.active`, no `market_currencies`). The doc still mentions `market_currencies` in sections 0, 7 and 10, so update the text. |

## Findings (ranked)

### Medium

**M1. Market opening and payment-method gates still use the legacy per-market fee check.**
`20261108000300_pricing_gates.sql:170` and `20270203000200_market_restructure_economics.sql:404-416` (`market_set_state`) require `c.fee_currency = m.currency` on the legacy columns. They ignore `payment_method_fees`. A non-EUR market (GB, US, CA) can only be opened if the legacy `fee_currency` is that currency, which contradicts the new per-currency table. It fails closed (no money risk) but blocks the planned rollout.
Fix: redefine the check in a new migration to use `payment_method_fee_resolve(c.code, m.currency)`.

**M2. Unbounded FX rate age.**
`fx_latest_rate_micro` (0510:88) returns the latest row regardless of `as_of`, and calc uses it directly (core:157). With the job down, costs and the floor keep converting at an arbitrarily old rate. The `fx_buffer_bps` is the only protection. The owner said no limit, but a rate that is wrong in the seller's disfavour is silent.
Fix (recommended, optional per owner): `market_settings.fx_max_age_hours` plus status `fx_rate_stale`. At minimum, expose the rate `as_of` in the economics jsonb for non-EUR and alert on age.

**M3. Gate blast radius.**
`market_active_prices_gate` (core:484) runs for every active price, with `p_open = true` from `market_set_state` (0200:416) and the shipping and payment-method gates. If any active non-EUR price loses its rate or fee, or `multi_currency_ready` is switched off, or a currency is deactivated, then ALL market maintenance (state change, shipping rates, payment methods) of that market raises, including for its EUR prices. Today it is harmless (no live non-EUR prices) and it fails closed. It becomes an operations trap once USD is live.
Fix: document it, or make the gate skip (and report) non-released currencies when `p_open = false`. Add a "retire price" or "pause currency" path that is not gated.

**M4. Minor-unit assumption.**
All math assumes 100 minor units and a rate between major units. Zero-decimal currencies (JPY) and three-decimal currencies (KWD) would be mispriced by 100x or 10x, and Stripe amounts differ for them. Nothing in `currencies` enforces this.
Fix: add a `minor_unit` guard, or restrict `currencies.active` to 2-decimal codes until supported. Record it as a decision.

### Low

**L1. bigint overflow before `impossible`.** `market_fx_convert_cents` caps at 1e15 (core:61), but calc then computes `(v_cost+fee+floor)*10000` (core:315), which overflows bigint above about 9.2e14 and raises `numeric_value_out_of_range` instead of returning `impossible`. `shop_quote_calc` has no handler (`shop_variant_public_price` does). It needs a rate above about 450,000 per EUR, so only a typo in a manual rate. Fix: set `c_cap` to 100000000 (anything higher is `impossible` anyway). Also bound `fx_rate_insert` to a sane range.

**L2. `shop_cart_set_currency` (610:645).** (a) Items with no price in the new currency keep the old currency's `added_price_cents` (a snapshot with the wrong unit; the view recomputes it, so display only). Fix: null it, or document it. (b) It does not guard an open `awaiting_payment` checkout. A later `checkout_begin` expires it and raises `checkout_in_progress` when processing, so there is no money risk, but the UI may show a stale payment. (c) There is no rate limit at this layer; check the server function.

**L3. Idempotent replay ignores currency (checkout:204-213).** A replay returns the prior checkout even if the cart currency has changed since. It is the same cart and request hash, so the data shown is the checkout's own currency, which is consistent. Pre-existing pattern. No action needed beyond a note.

**L4. `flat_zone` rate lookup uses `m.currency` (core:269).** For a cart in a currency different from the market's, `shipping_unset` is decided on rates in the market currency. The charged amount is 0 and the cost is converted, so there is no money impact, only a possibly wrong status.

**L5. Unlocked reads.** `market_price_activate` shares-locks catalog rows but not `payment_method_fees` or `market_settings`. A concurrent fee or buffer change between the check and the commit leaves a price active below the floor until the next recompute (every quote and checkout recomputes, so charges stay safe). `payment_method_fee_currency_set` logs `affected_active_prices` after the fact. Fix (optional): `for share` on `payment_method_fees` in activate.

**L6. Error code changes.** `price_currency_mismatch` is removed, and `setting_invalid` becomes `currency_not_released` in `market_price_activate`. New codes: `multi_currency_not_ready`, `fx_buffer_unknown`, `fx_rate_missing`, `currency_not_released`. Verify that `src/lib/shared/auth/errors.ts` and `npm run check:consistency` cover them.

**L7. Fee rounding is half-up (`market_fee_cents`, pre-existing).** It can under-count by up to 1 cent per sale versus a ceiling. The floor absorbs it. The conversion path rounds up. Mention only.

**L8. Tests missing.** There is no case for: the L1 overflow, a stale rate, anon denied on `shop_cart_set_currency` and `payment_method_fees`, the mb_way USD fee rejection, `payment_method_fee_currency_set` on a price below the floor, or the M1 market opening in a non-EUR market.

## Not found (checked)

- Client cannot choose the charged currency at checkout.
- No new jsonb key or rounding change on the EUR path.
- No write path for anon.
- No new lock or lock-order change.
- Index migration is safe on current production rows.
