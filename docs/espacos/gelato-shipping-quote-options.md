# Shipping cost before Stripe: options (analysis only)

## Summary

1. Gelato has a real quote endpoint: `POST https://order.gelatoapis.com/v4/orders:quote` (`gelato-orders-api.md` §5). It returns per-method `price`, `currency`, ETA days/dates. `GET shipment.gelatoapis.com/v1/shipment-methods?country=` lists methods but has NO prices.
2. The quote request needs `recipient` (country mandatory in our mapping; whether postcode/city are required is not stated: [confirmar]), `products[]` (`productUid`, `quantity`), `currency`, and two reference ids.
3. The docs say nothing about rate limits, latency, quote validity, VAT on shipping, or whether prices are guaranteed at order time.
4. The project already built most of this server side: `pod_cost_quotes` (country-level cache, 30 d TTL), `shop_quote` (per-line shipping sum), `shop_shipping_options` / two-cheapest design (`shop-shipping-methods.md`), and `shop_checkout_begin` snapshots `shipping_cents`.
5. The gap is only the public site: no server function calls `shop_quote` (no `ShopQuote` in `ServiceRpc`, `service.server.ts:63-71`), and `order-summary.tsx:79` hardcodes "No pagamento" (bag shows "—", L62-64).
6. Smallest first step: expose a read-only server function over the existing `shop_quote` (cached, country-level) and show "Envio" + total in the checkout summary. No live Gelato call, no new money rules; `shop_checkout_begin` stays the only authority.
7. Recommended: B now (cached country-level, already pass-through at cost), then optional A (live per-address re-quote) only if cached accuracy proves insufficient.
8. Money rules hold: browser price ignored; server re-quotes at begin; amount frozen in `shop_checkouts`; Stripe shipping from snapshot (`checkout.ts:152-171`).
9. Residual risk: Gelato charges more than the customer paid; today the owner absorbs it (`shop-shipping-methods.md` §7). VAT on shipping: pending with accountant.
10. Owner decisions listed in section 5 (markets, currency, free threshold, margin, ETA display, two-method choice).

## 1. What Gelato exposes (docs/gelato)

| Item | Evidence | Value |
|---|---|---|
| Quote | `gelato-orders-api.md` §5 (L362-433); `gelato-shipments-api.md` L90 | `POST https://order.gelatoapis.com/v4/orders:quote`; v3 `/v3/orders:quote` and v2 `api.gelato.com/v2/quote` are legacy (L638, L652) |
| Auth | `gelato-orders-api.md` L8 | header `X-API-KEY` (server only) |
| Request | L398-407 | `orderReferenceId`*, `customerReferenceId`*, `currency`* (ISO 4217, same list as Create), `recipient`* (same fields/limits as `ShippingAddressObject`), `products`* (`itemReferenceId` unique, `productUid`, `quantity` >= 1, optional `pageCount`, `files`), `allowMultipleQuotes` (default true) |
| Response | L409-433 | `quotes[]` {`id`, `itemReferenceIds`, `fulfillmentCountry`, `shipmentMethods[]`, `products[]`}. Method: `name`, `shipmentMethodUid`, `price` (double), `currency`, `minDeliveryDays`/`maxDeliveryDays`, `minDeliveryDate`/`maxDeliveryDate`, `type`, `isPrivate`, `isBusiness`, `totalWeight`, `numberOfParcels`. Product: `price`, `currency` |
| Multi-shipment | L407 | Gelato tries one production centre; otherwise returns several quotes (one per centre). `allowMultipleQuotes=false` aggregates into one quote with min/max ETAs |
| Methods list | `gelato-shipments-api.md` §1 | `GET https://shipment.gelatoapis.com/v1/shipment-methods?country=PT`: uid, type, name, isBusiness/isPrivate, hasTracking, supportedCountries. No price |
| Order create | `gelato-orders-api.md` L163 | `shipmentMethodUid` accepts `normal`/`standard`/`express` or a Quote uid; comma list = cheapest of them; empty = cheapest |
| Price policy | `getting-started-with-api-integration.md` L37 | shipping prices are dynamic, per country/method, not on the dashboard; use the quote |
| Guide | `gelato-guides.md` L252 | "in doubt about price or method, call Quote order before sending" |
| Receipt | `gelato-orders-api.md` L290 | `shippingPrice*` with `Vat`/`InclVat` variants exist on the receipt of an order (cost side, after the fact) |

Not in the docs (all [confirmar]): rate limits (no 429 text), latency, quote expiry or price guarantee, whether `price` includes VAT, whether postcode/city/address are required or change the price (code flag `GelatoUnconfirmed.QuoteRequiresFullRecipient = false`, `unconfirmed.ts:11`), which fields are required in `recipient` for a quote (the example sends full address), behavior when a `productUid` is unsupported in the country, sandbox vs live quote differences, handling of files at quote time (optional in the doc).

## 2. What we need to quote

- Minimum we send today (`mapping.ts:66-93`): country, plus postcode/state/city/addressLine1/name/email when present; items as `productUid` + `quantity`; currency. Country-level quotes are marked `Unconfirmed` with reason `quote_country_level_recipient` (`mapping.ts:97-101`). Whether a country-only recipient is accepted is [confirmar] (sandbox test needed).
- Address: checkout already collects a full `shipTo` with `country` and `postalCode` (`checkout-types.ts:24-44`). The address is known only at the checkout step, not in the bag.
- `productUid`: stored per variant in `pod_variant_links.product_uid` (`20261106000100_pod_links.sql:17`); quotes are keyed by variant/country/method in `pod_cost_quotes`. Authorial catalog prints are covered when a verified link exists.
- Missing today:
  - Customised prints: the plan says they follow quote, art approval, then payment (`ecommerce-gelato-pagamentos.md` L15, L90). Their `productUid`/size comes from a request, not a catalog variant; shipping would be priced at the order-quote step, not in the shop cart. [confirmar] how the cart handles them (not inspected in depth).
  - A public server function for `shop_quote` (see summary 5), and the TS public quote schema (`quote-types.ts:136-160`) exposes `shippingStatus`/`shippingCents` only; `shippingOptions`/method are in SQL (`20270209000200`) but not in TS types/UI.
  - `shop_shipping_quotes` per-address snapshot (proposed in `gelato-integration.md` L200-212) does not exist.
  - Tax on shipping: quote has `tax: not_modeled` (`quote.ts:269`).

## 3. Architectures

| | A. Live quote per address | B. Cached country-level (exists in SQL) | C. Flat rate per market | D. Keep "at payment" |
|---|---|---|---|---|
| Accuracy | Highest (address and cart specific; multi-centre aware) | Good for pass-through; conservative sum of per-line cost (D5 in `shop-shipping-methods.md`), can overcharge vs a combined parcel | Fixed; over/under-charges per order | Same data as B, shown late |
| Complexity | High: server fn + Gelato call + snapshot table + expiry + UI debounce | Low: read `shop_quote`, render. SQL/economics done | Low: `shipping_mode = flat_zone` exists (`quote.ts:219-253`, status `included`) | None |
| Failure modes | Gelato down or slow (budget 6 s, one retry, then "unavailable", `gelato-integration.md` L68); address incomplete; quote drift; several quotes per cart; rate limits unknown | Stale cache (30 d TTL; refresh job in `scheduled-jobs-and-cron-api.md`); quote missing for variant/country blocks the cart (`shipping unavailable`); custom prints not covered | Loses money on heavy/far destinations; simple | UX: no price until Stripe; conversion loss |
| Who pays difference | Owner if Gelato charges more than snapshot | Same (`shop-shipping-methods.md` §7) | Owner (flat) | Same as B |
| Stripe fit | Compute at begin, send as `shipping` line (`checkout.ts:163`) | Same, already wired | Same, or `Included` | Same |
| Gateway fit | No `PaymentGateway` change; only `PodProvider.quote` (`provider.ts:27`) | None | None | None |

Notes common to A and B:
- The browser may display the quote, but `shop_checkout_begin` must recompute and the Stripe amount comes only from the stored snapshot (`checkout.ts:152-171`, `snapshotIsConsistent` L90-97). Browser values are never inputs.
- If the begin result differs from the value the customer saw, return an explicit "shipping changed" state and require re-confirmation before redirecting to Stripe. Migration `20270209000300` already has `p_expected_shipping_cents` for comparison only.
- Passing shipping as a Checkout Session `shipping_options` vs a line item: today it is a named line item via the gateway; changing it is a Stripe-contract decision [confirmar] in current Stripe docs, not needed for this feature.
- Custom prints: quote at the order-quote/art-approval step (Gelato Quote with the final productUid), then charge. Out of scope for the shop cart.

## 4. Critical-zone concerns

- Integer cents and explicit currency: `toCents` rounds a double `price` (`mapping.ts:48`); currency of each method is checked equal to the request (`mapping.ts:120`). Keep the check; reject mixed currency. Stored `shipping_cents` + currency on the checkout.
- Expiry: code assumes 30-day validity (`endpoints.ts:6`), which the Gelato docs do not state: [confirmar]. A live quote (A) should store `expires_at` (proposal: 15 min) and fail with `shipping_quote_expired`.
- Reconciliation: payment amount is frozen at begin; Gelato cost is recorded after send (`pod_orders.billed_shipping_cents`, proposed in `gelato-integration.md` L199). Report shipping charged minus Gelato shipping per order. Owner absorbs gaps; no post-payment charge to the customer.
- Idempotency: begin is idempotent by `p_idem` and returns the same snapshot (`checkout.ts:105-118`). A live quote call is read-only and safe to retry; do not reuse `orderReferenceId` of real orders (code uses the literal `"quote"`, `mapping.ts:84`; [confirmar] that duplicates are accepted for quotes).
- Method consistency: the method paid must be the method shipped; today `pod_send` re-picks (`shop-shipping-methods.md` §2); migration `20270209000400_shipping_orders_send.sql` addresses it. Verify applied state before enabling.
- Refunds: shipping is part of the Stripe charge; refund policy for shipping (full vs items only, returns) is an owner/legal decision. Refunds go through the API, never by editing `payments`.
- VAT on shipping: pending with the accountant; do not model. Quote `tax` stays `not_modeled`; summary has `vatNote`. Whether Gelato's `price` is net or gross is [confirmar].
- Security: Gelato key server only; quote endpoint is an abuse and cost surface: rate limit per session/IP (reuse `token-bucket.ts`/`rate-limit.ts` in `src/lib/site/shop`), cache by (cart revision, country).

## 5. Open decisions for the owner

1. Markets and countries at launch (PT only? EU?) and the currency per market (EUR assumed in docs, not decided)?
2. Pass-through at Gelato cost, flat zone price, or cost plus margin on shipping?
3. Free-shipping threshold? Absorbed by whom, and within the 10 EUR floor?
4. Show one price (cheapest) or let the customer choose between the two cheapest methods (D1-D3 in `shop-shipping-methods.md`)?
5. Show a delivery estimate (min-max days)? Business days wording?
6. Accept owner absorbing price drift, or add a safety buffer (D4)?
7. Shipping refund policy on returns/withdrawal; accountant ruling on VAT of shipping.
8. How are customised prints shipped and priced (at quote/approval time)?

## 6. Recommendation and phases

Recommended: B first (cached, country-level, already margin-checked), keep A as an optional upgrade.

1. Verify in Gelato sandbox only (owner-authorised): country-only vs full recipient on `orders:quote`, price net/gross, currency, rate limits. Clears the [confirmar] items.
2. Add `ShopQuote` to the service RPC allowlist and a public server function (rate limited) returning `shippingStatus`, `shippingCents`, currency, ETA; extend TS public quote types to the SQL output.
3. Order summary: show "Envio" (price or "Indisponível"), total, and "preco do envio mudou" state; replace `atPayment`/`totalAtPayment` when quote is `ok`. Bag keeps "—" until a country is known.
4. Enable method choice (`markets.shipping_method_choice`) per market after owner decisions; confirm `pod_send` uses the stored method.
5. Only if needed: per-address live quote with `shop_shipping_quotes` snapshot, 6 s budget, no guessed price on failure.

Required reviews (critical zone): `ecommerce-integrations`, `financial-auditor`, `data-integrity-auditor`, `security-analyst`, `code-reviewer`; tests via `test-designer` (quote changes between summary and begin, Gelato down, missing quote, currency mismatch, duplicate begin).
