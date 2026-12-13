# Live shipping quote: financial review

Scope: `supabase/migrations/20270216000100_shipping_live_quote.sql` (unapplied), `docs/espacos/shop-live-shipping-quote.md`, plus the economics it builds on (`20270209000200`, `20270209000400`, `market_fee_cents`). Read-only review. No SQL was run and no tests were executed. The numbers below were checked by hand with integer cent arithmetic (Python).

Verdict: **do not enable `shipping_live_quote` yet.** Cents and currency handling are sound, and the Stripe amount comes only from the server. Two cost-input problems (B1, B2) can still let an order be sold below cost.

## What holds (verified in code)

- Every amount is an integer number of cents (`bigint`). The snapshot stores its currency, and the server checks that currency against the cart currency (`20270216000100:65`, `:399`, `:666`). The Gelato mapping throws if the quoted currency differs from the requested one (`src/lib/shared/pod/gelato/mapping.ts:122`), and `selectLiveOptions` filters by currency again (`src/lib/site/shop/shipping-quote.ts:101`).
- Payment fee base: `market_fee_cents(subtotal + shipping)` is checked for every enabled payment method. An unknown fee or a missing floor makes the option fail (`:303-321`, `:288-302`).
- Worst case among the offered options: each stored option is checked on its own live shipping and items cost (`:448-449`), and `shop_checkout_begin` checks the chosen option again with the current subtotal (`:733-736`). This is stricter than "worst of the offered options".
- Stripe amount: `payment_sessions.amount_cents = v_subtotal + v_shipping` with `v_shipping = v_snap.shipping_cents` (`:731`, `:784`, `:793`). Stripe lines come from the server snapshot (`src/lib/site/shop/checkout.ts:158-170`), guarded by `snapshotIsConsistent` (`checkout.ts:90-96`). The browser value `p_expected_shipping_cents` is only compared (`:741`).
- Tax: the order is blocked when any `market_tax_rules` is active (`:191-193`), and `tax_cents = 0`. There is no discount or free-shipping path in the shop checkout (D7 is out of scope).

## Margin floor: cart-level vs the per-unit rule

The new check is `subtotal - items_cents - fee(subtotal + shipping) >= floor * units` (`:316-318`). The existing per-unit rule is `price - cost - fee(price + unit_shipping) >= floor` for each line (`20261108000100_market_pricing.sql:233-239`, used per line in `20270209000200:608-610`).

- **Charging the fee once is acceptable.** The per-unit rule is stricter only by `(units - 1) x fee_fixed` plus rounding, and a fixed fee per transaction is how Stripe actually charges [confirmar Stripe pricing for the account]. Example: 3 units at 1800, cost 700 each, shipping 600, fee 150 bps + 25. Cart margin is 3185 against a requirement of 3000. The per-unit rule gives 1045 per unit, 3135 in total. The difference is 50 cents (2 x 25).
- **Multiplying the floor by units allows cross-subsidy.** The live path never runs per-line economics (`shop_live_lines_calc`, `:195-242`). Example: A (price 6000, live cost 2000) plus B (price 2000, live cost 2300), shipping 500. The fee is 153 and the cart margin is 3547 against 2000 required, so the cart passes. Under the per-unit rule, line B gives -359 and would be blocked. If A is later cancelled or returned, the shop ships B at a loss. With accurate inputs and `floor >= 0`, the cart as a whole cannot go below cost. Single lines can.

## Findings

### Blocking

**B1. `itemsCents` may ignore quantity.** `mapping.ts:116-118` sums `products[].price` once per product. If Gelato returns a unit price rather than a line total [confirmar], the item cost is understated whenever quantity is above 1. Example: 4 units at 1500, true unit cost 1600, shipping 600, fee 124. The check computes 6000 - 1600 - 124 = 4276 against 4000 required, so the option passes. The true margin is 6000 - 6400 - 124 = **-524**: a loss on the order. The only test uses quantity 1 (`mapping.test.ts:13,113`). Fix:
- Confirm the meaning of `products[].price` in the sandbox.
- Multiply by quantity if it is a unit price.
- Add a test with quantity 3.
- Until this is confirmed, have `shop_live_quote_record` reject options where `items_cents` is below `sum(quantity) x` the cached minimum `product_cents` for each variant.

**B2. No per-line floor in the live path.** See the cross-subsidy example above. Fix (recommended): keep the cart-level fee, but also require every line to meet the floor. Store per-product live cost in the snapshot (Gelato returns per-product prices), and in `shop_live_option_ok` check `line_price - line_cost - fee_share >= floor x qty`, with the fee split in proportion to price. If the owner explicitly accepts cross-subsidy instead, record that decision in `shop-shipping-methods.md` section 5 and in `pagamentos.md`.

### Important

**I1. Price drift is absorbed and invisible.** The customer pays the snapshot. Gelato bills at order creation, which can be days later: checkout TTL is up to 1440 minutes (`20270102000100:27`), then payment, then art approval. The 15-minute TTL only gates `begin`. For live orders, `pod_order_method_shipping` returns the snapshot price (`:871-881`). As a result, `pod_send_claim` records `shipment_quoted_cents = charged` and `shipment_drift_cents = 0` (`20270209000400:386-387`), so drift is never measured at send time. Exposure per order is at most the margin above the floor (example: 1 unit at 2500, cost 1200, shipping 400, margin 1231, about 2.31 EUR of headroom) and becomes a loss once drift exceeds the margin. Fix:
- At send, re-quote live and record the new quote in `shipment_quoted_cents` and the drift.
- Block or alert above a threshold (owner decision D4).
- Reconcile `pod_orders.billed_cents` against the snapshot `items_cents + shipping_cents` in the ops margin panel.

**I2. Country-level snapshots are accepted for any postcode.** `postal_norm is null` matches every address (`:667`), and the postcode is optional when quoting (`shipping-quote.ts:181,206`). For Portugal this includes Azores and Madeira (postcodes 9xxx), where shipping is likely higher [confirmar with Gelato]. The quote is also made without a full recipient (doc line 22 [confirmar]). Fix: in the live path, require `postal_norm = v_postal` at `begin` (drop the `is null` branch), or re-quote at `begin` with the full address.

**I3. FX and billing currency.** In non-EUR markets the live costs are taken in the market currency with no `fx_buffer_bps`. The cached path applies a buffer (`20270209000200:190-191`); the live path does not (`:289-299` converts only the floor). If Gelato bills in the account currency (EUR) [confirmar], the FX difference is unbuffered. Fix: apply `fx_buffer_bps` to `items_cents + shipping_cents` when the billing currency differs from the market currency, or keep live quotes disabled outside the base currency.

**I4. Gelato price may be net of VAT.** Doc line 28 flags this as [confirmar]. If Gelato adds VAT that the company cannot reclaim, cost is understated by the VAT rate. VAT on shipping charged to the customer is also undefined. Pending with the accountant; no rule is assumed here.

**I5. Cancellations after payment are not handled.** The live branch ignores `quantity_cancelled` (`:869-881`) and returns the whole-cart snapshot shipping, even if lines were cancelled before the order was sent. Neither a shipping refund nor a re-quote for the remaining lines is defined. The full customer cancellation (before send) refunds everything. Gelato is not billed then, but the Stripe fee on subtotal plus shipping is lost (existing policy, `pagamentos.md:88`). Fix: define the shipping refund rule for partial cancellations and returns (owner and accountant), and recompute or re-quote at send when lines were cancelled.

**I6. A shipping override can pick a dearer stale option.** `pod_shipping_method_override` accepts any stored option (`:871-880`, `20270209000400:200`), priced as of the 15-minute snapshot. Any price above what the customer paid is absorbed by the shop. Fix: re-quote at override time, and show the drift against the price paid before confirming.

### Minor

- **M1.** The TS code keeps the 3 cheapest options before the SQL floor filter (`shipping-quote.ts:128`). A valid 4th option can be lost when one of the top 3 fails. Send up to 20 options and let SQL cap at 3.
- **M2.** `market_fee_cents` rounds half up (`market_pricing.sql:219`). For a cost estimate, rounding up (ceiling) is safer; the difference is under 1 cent per check [confirmar Stripe rounding].
- **M3.** `p_expected_shipping_cents` may be null, in which case the cheapest option is charged without a price confirmation (`:668`, `:741`). The amount is still decided by the server; this is a consent and UX gap. Consider requiring the expected value when the live path is on.
- **M4.** Store the per-option `items_cents` in the order margin report (the snapshot id is already copied, `:827`) so the expected margin can be audited against billed cost.

## [confirmar] list

Gelato: whether `products[].price` is a line total or a unit price, and whether it is net or gross; whether a country-only quote equals the price for a full address; island surcharges; billing currency; whether the method uid stays stable between quote and order. Stripe: fixed fee per transaction, and fee rounding. Accountant: VAT on shipping, VAT on the Gelato invoice, and the shipping refund policy. Actual fee values in `payment_method_fees` (the examples assume 150 bps + 25). Floor: 1000 EUR cents (`20270203000100:45-47`).
