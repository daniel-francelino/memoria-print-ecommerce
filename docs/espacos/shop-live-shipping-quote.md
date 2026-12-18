# Shop: live shipping quote bridge

Status: migration applied in production (2026-12-12); `shipping_live_quote` and `shipping_method_choice` ON for PT; `lineItems` mapper done; Gelato quote contract confirmed against the real API (2026-12-12). Not yet exercised end to end in the browser. Critical zone (price/checkout/Gelato send). Extends `shop-shipping-methods.md`. Single migration: `20270216000100_shipping_live_quote.sql` (no 0217 file).

## Flow

1. `getShippingQuote` (server fn) calls `shop_live_quote_context`: cart hash, provider, productUid per line.
2. `PodProvider.quote` (Gelato `orders:quote`). `GelatoUnconfirmed.QuoteContract=true` since the real-API check; `products[].price` is the LINE total.
3. `shop_live_quote_record` validates every option, drops those below the per-line margin floor, then keeps up to 3: the cheapest, the fastest when different, then the next cheapest. Rows are immutable, 15 min.
4. `shop_checkout_begin` (same signature, ACL kept): live path needs method AND expected cents (else `shipping_method_invalid` / `shipping_price_changed`); snapshot must match cart, hash, country, currency, method and postcode; floor re-checked per line; stores the snapshot id (`shipping_quote_ids` stays null).
5. Orders copy the snapshot id; `order_shipping_costs` (costs.view only) gets quoted shipping and expected items cost. `pod_order_method_shipping` requires stored option + snapshot provider, country, currency.

## SQL contract (TS must follow)

`shop_live_quote_record(p_token_hash, p_cart_hash, p_country, p_postal, p_provider, p_currency, p_options)`:

- `p_options`: ALL offered methods, one per method uid, 1..20 entries. TS must not pre-cap to 3; SQL filters then caps.
- Each option: `method`, `shippingCents`, `itemsCents`, `etaMin`, `etaMax`, `quoteRef`, `name`, and `lineItems: [{variantId, itemsCents}]`, exactly one entry per cart line (all variants, no duplicates).
- `lineItems[].itemsCents` is the LINE TOTAL in cents (unit cost x quantity). `itemsCents` must equal their sum. Any violation raises `quote_input_invalid`. If the sandbox shows `products[].price` is a unit price, TS multiplies by quantity before sending.
- `p_postal` max 15 chars; it is stored only as `sha256(cartId:normalisedPostcode)`.
- `shop_checkout_begin`: ship_to needs `firstName`, `lastName` (1..25), `line1` 35, `line2` 35, `city` 30, `postalCode` 15, `region` 35 (required for AU, CA, US); `name` is ignored and composed `first last`; stored in `ship_to` with `firstName`/`lastName`/`name`. Customer name is the composed name; phone 3..25. `p_expected_shipping_cents` is part of `request_hash` on the live path.
- Addresses JSON (`customer_address_json`, create, update): `firstName`, `lastName` (required on write), `name` composed. Legacy rows have null first/last and must be edited before checkout.
- `pod_send_claim` ship_to: adds `firstName`/`lastName` when both exist; `name` fallback kept for legacy orders.
- Postcode rule: snapshot postcode hash must equal the address one; a country-level snapshot only matches an address whose postcode normalises to nothing.

## Decisions

- Margin floor per LINE: `linePrice - lineCost - feeShare - shippingBufferShare >= floor x qty`; payment fee split in proportion to line price (rounded up). No cross-subsidy.
- FX buffer (`fx_buffer_bps`) applied to live item and shipping cost outside the base currency; needs `multi_currency_ready`.
- Price drift quote vs billing is measured, not blocked: `order_shipping_costs` billed columns (write-once via `order_shipping_billing_record`, service_role) and generated drift columns. Nothing calls it yet. The ops margin panel is not changed.
- ERP override on a live order picks only among the stored options; nothing is recomputed. Dearer override shows as drift in `pod_orders`.
- Cancelled lines after payment: shipping paid and stored method stay unchanged; no shipping refund or re-quote rule exists. Owner/accountant decision pending.
- Retention: unreferenced quote rows are purged 24 h after expiry by `shop_shipping_quotes_purge`, called from `shop_carts_purge_expired` (hourly `shop.purge` job). Referenced rows stay with the order.
- `shipping_live_quote` needs `shipping_method_choice` (check constraint); `market_shipping_choice_set(false)` clears it.
- Not behind the switches: ambiguous alias fix in the cached path, `shop_carts.region` null no longer rejects a typed region, names and limits above. With both switches off the cached path is otherwise the 20270209000300 logic; `request_hash` changes (ship_to has first/last).

## Open

- Gelato: `price` net/gross, billing currency, method uid stable.
- VAT is not modelled (checkout writes `tax_cents = 0`). If retail and Gelato prices include 23% PT VAT, real margins at qty 1 would be about 10.55 / 9.79 / 8.32 EUR for the 6.74 / 10.56 / 17.79 shipping options against a 10 EUR floor. Owner decision (2026-12-12): VAT stays NOT modelled for now (`tax_mode = not_collected`, 23% for PT noted only); revisit once the business activity is opened and the accountant gives the opinion (criterion E5). Until then, margins are on the gross price.
- No payment fees are seeded: `shop_live_option_ok` returns false while any enabled method has null fee, so live quotes end `no_options` until fees are set for every enabled method of the market.
- Gelato may split a cart into several quote groups; only a single group covering every line is offered (`no_single_quote` otherwise). Merging groups is not implemented.
- `SearchReferenceFilter=true`: an empty search is `none_confirmed`. If Gelato indexes a new order late, an immediate resend could duplicate it. Mitigations: deterministic `orderReferenceId`, operator-gated resend after `POD_RESEND_MIN_AGE_MS`. Confirm the index lag with an order created seconds before the search.
- `itemReferenceId` is optional in the Gelato quote schema; if absent the option is dropped (fails closed).
- `cart_hash` ignores productUid (re-link between quote and begin stays valid).

## Pre-enable checklist

1. Owner-authorised sandbox check, then flip `QuoteContract`; keep markets disabled until done.
2. Apply on a LOCAL database; run these assertions (inside `begin; ... rollback;`):
   1. Migration applies; `count(*) from markets where shipping_live_quote` = 0.
   2. anon/authenticated cannot execute `shop_live_quote_record`; service_role can; `shop_checkout_begin(...)` still not executable by service_role.
   3. Both flags off: begin via `shop_checkout_begin_account` gives same totals, options, quote ids; `shipping_live_quote_id` null.
   4. Choice on, live off: begin with a method succeeds (alias `opt`).
   5. Both on: record then begin with method + expected succeeds; `shipping_live_quote_id` = chosen row, `shipping_quote_ids` null.
   6. `update shop_shipping_quotes` and `truncate` raise `shipping_quote_immutable`.
   7. Cart changed: record with old hash raises `cart_changed`; begin raises `shipping_quote_stale`.
   8. Expired snapshot: `shipping_quote_stale`; method not in batch: `shipping_method_unavailable`; wrong cents: `shipping_price_changed`.
   9. Other cart, country or postcode snapshot: `shipping_quote_stale`.
   10. All options below the floor: record returns `unavailable`, 0 rows.
   11. Order from paid checkout copies `shipment_live_quote_id`; updating it raises `order_shipping_immutable`; one `order_shipping_costs` row exists.
   12. `pod_send_claim` uses the live method; override outside `shipment_options` raises `shipping_method_unavailable`; wrong provider/country/currency returns blocked.
   13. No row with more than 3 options in `shop_checkouts.shipping_options` / `orders.shipment_options`.
   14. Two sessions: record holds the cart lock; `shop_cart_add` waits; then begin raises `shipping_quote_stale`.
   15. `npm run check:consistency`, `npm run db:types`, typecheck.
   16. Begin with method null or expected null on live path raises `shipping_method_invalid` / `shipping_price_changed`.
   17. Same idempotency key with another expected value raises `checkout_idempotency_conflict`.
   18. Checkout insert with a snapshot of another cart/method/price or expired raises `checkout_record_invalid`; live market without snapshot too.
   19. Record with `lineItems` missing, duplicated, wrong sum raises `quote_input_invalid`; a line below floor drops the option though the cart total passes.
   20. Cheapest plus fastest: with 5 valid options, 3 rows stored including the fastest.
   21. `shop_shipping_quotes_purge(100)` deletes only unreferenced rows expired > 24 h; referenced rows stay.
   22. `update markets set shipping_live_quote = true, shipping_method_choice = false` fails; `market_shipping_choice_set(false)` clears live.
   23. Address create/update without first/last or with line1 > 35 returns `invalid`; US without region invalid; json has `firstName`/`lastName`.
   24. Begin with a typed region and null cart region succeeds; AU/CA/US without region raises `checkout_ship_to_invalid`.
   25. `order_shipping_billing_record` twice with same values ok, different values raises `order_shipping_immutable`; drift columns computed.
3. Reviews: ecommerce-integrations, financial-auditor, data-integrity-auditor, security-analyst, code-reviewer.
4. Enable `shipping_method_choice`, then `shipping_live_quote`, in test mode first.

> Update 2026-12-18: the live-quote path no longer requires the destination to equal the market country; see `shop-destination-vs-market.md`.
