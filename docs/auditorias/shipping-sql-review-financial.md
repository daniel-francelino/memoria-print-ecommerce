# Shipping method SQL: financial review

Scope: `supabase/migrations/20270209000{100,200,300,400}_*.sql` against `docs/espacos/shop-shipping-methods.md`. Read-only. SQL was not executed (no DB); findings come from reading the code and diffing it against the previous function bodies.

## Findings (ranked)

### H1. Manual send can ship a cheaper or slower method than the customer paid for
`20270209000400_shipping_orders_send.sql:286-318`. If the stored method has no current quote or its price drifted, `v_manual = true` drops through to the old 7-day auto-pick of the cheapest method. A customer who paid for option 2 (faster, dearer) then gets option 1. This breaks spec §1 ("the paid method is the method Gelato ships with") and §7 (the operator picks a similar or faster ETA). The customer is overcharged for the service delivered.
Fix: when `v_stored is not null`, never auto-pick. Use `v_stored` if `v_quote` is not null. Otherwise raise `pod_shipment_method_missing` for manual sends too, and send staff to `pod_shipping_method_override`. Keep the auto-pick only for orders with no stored method.

### H2. A 1-cent drift blocks automatic send, which contradicts spec §7
`20270209000400_shipping_orders_send.sql:289-296`. The send requires `quoted sum = shipment_price_cents` exactly, so any quote refresh that moves the price up or down blocks a paid order. Spec §7 says the owner absorbs increases and keeps decreases. Combined with H1, the obvious staff fix (manual send) also downgrades the method.
Fix: accept the stored method whenever a current verified quote exists, whatever the price. Store the delta (`quoted_now - shipment_price_cents`) on `pod_orders` for the ERP report and alert (D4). Add a tolerance only if the owner chooses a buffer.

### M3. The line-level worst-of-own-two check blocks the whole cart
`20270209000200_shipping_economics_quote.sql:75-81, 532-550`. With the flag on, each line's status uses the variant's own two cheapest methods, not the cart's offered pair. If either breaks the floor, the line is `margin_below_minimum` and the cart is blocked. Spec §5 says to drop the failing option, not block the cart. The per-option check at L589-610 already enforces the floor exactly. No money is lost, but sales are lost for no reason.
Fix: when `v_choice` is on, do not block on the shipping-dependent margin status of the default path. Rely on the per-option loop, and block only when no option survives (already done at L611-613).

### M4. Three different quote filters price the same method
- Charged price: `20270209000200:152-155`. Max over `pod_cost_quotes_current` across any non-retired link, provider, environment and region.
- Offered set and `quoteIds`: `20270209000100:97-99`. Verified link only.
- Send comparison: `20270209000400:99-104`. Verified link, provider and environment.

A pricier row from an unverified link or another region can inflate the charged shipping. The send comparison then mismatches (which feeds H2), and `shipping_quote_ids` does not trace the row that was actually charged.
Fix: one helper that returns the priced row per (variant, method, country), with identical filters (verified link, active provider, environment, region rule). Use it in economics, candidates and send.

### M5. No server signal when shipping drifts between quote and checkout begin
`20270209000300_shipping_checkout.sql:266-282, 309-310, 359-361`. The server price wins, which is correct. But begin creates the payment session immediately and returns no "price changed" flag, so the confirm step in spec §7 row 2 cannot happen.
Fix: add an optional `p_expected_shipping_cents` that is used for comparison only, never for pricing. On mismatch, return `shipping_price_changed` without inserting a checkout or session.

### L6. The actual Gelato shipping cost is not recorded
Nothing stores the actual Gelato shipping cost against `shipment_price_cents`, so the spec §7 logging and the ERP "charged vs cost" report have no data source.
Fix: store the quoted cost at claim and the actual cost from the provider response or webhook on `pod_orders`.

### L7. Cancelled lines skew the send comparison
`20270209000400:79, 93-95`. A fully cancelled line is excluded from the sum but was part of the charged snapshot, so the sum mismatches and auto-send blocks. Partial cancellations are consistent (`i.quantity` includes cancelled units). This is moot once H2 is fixed.

### L8. Non-base currency shipping is not pure pass-through
`20270209000200:184-187`. Shipping is converted with `fx_buffer_bps`, rounded up per unit and then multiplied by quantity, so the customer pays the FX buffer on shipping. The send comparison is skipped across currencies (`20270209000400:291`). This is owner-safe, but it should be documented or decided. PT/EUR is unaffected.

### Info
- The fixed fee and half-up rounding are applied per unit (`market_fee_cents`, `20270209000200:263, 306`). This is more conservative than the real order-level Stripe fee, so the floor holds.
- The economics output `quote_id` is the worst single row, while `product_cents` and `shipping_cents` are independent maxima across methods (`20270209000200:144-155`). This is conservative but cannot be traced to one row.

## Verified correct
- The payment fee is charged on price + shipping (`market_price_meets` and `market_fee_cents(v_price + v_charged)`, `20270209000200:263, 306`). Shipping is left out of production cost in `quoted` mode (L224-226).
- The 10 EUR floor is checked per line for each offered method with that method's own `product_cents` and `shipping_cents` (`20270209000200:589-610`). This is stricter than worst-of-two. Failing options are dropped, and if none are left, the cart is blocked.
- Shipping is computed per line × quantity, and multi-line carts sum across lines (`20270209000100:115`, `20270209000200:604`). Amounts are integer cents in bigint with cap checks.
- The Stripe amount is server subtotal + selected option only (`20270209000300:309-310, 352, 361`). The insert guard checks that the method and price belong to the stored options (L56-60). The session amount must equal the total (L87-92).
- Order totals: the shipping charge on the order comes from `c.shipping_cents` (`20270111000100_email_jobs.sql:198-200`), which is the same value copied to `orders.shipment_price_cents` (`20270209000400:27`). The value is immutable (L44-51). Refund functions are untouched.
- With the flag off, economics is identical to the previous version (diff: only `v_meths` filters, which do nothing when the flag is off) and `pod_send_claim` behaves as before.
