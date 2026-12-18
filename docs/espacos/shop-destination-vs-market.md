# Shop: shipping destination independent of market

Status: **decisions confirmed and implemented (2026-12-18), pending independent review.** Critical zone (checkout, price, Gelato send). Owner intent: in the first phase the market must not block a sale. A customer who wants delivery in the UK must see shipping options and be able to buy. Extends `shop-live-shipping-quote.md` and `market-restructure.md`.

## Principle

- **Market** = selling context: price, currency, tax treatment (and later, tax rules). Its purpose is to tax correctly, not to gate destinations.
- **Destination** = country of the shipping address. Availability is decided by the live Gelato quote, not by a market state.

## Implemented

- Migrations `20270224000100_shop_destination_independent_of_market.sql` and `20270224000200_orders_below_floor_batch.sql`; SQL test `supabase/tests/L125.sql`.
- `shop_carts.ship_country` holds the destination (null = market country); `shop_shipping_quotes.below_floor` flags quotes under the margin floor. Live path only: markets without live quotes keep destination = market country.
- Send gate: the open market is the order's selling market (`shop_checkouts.market_id`); verified destinations are required only for orders without a live quote.
- ERP: the Gelato send queue shows "Abaixo da margem mínima" (`orders_below_floor`, needs `costs.view`).
- Checkout: no country/market mismatch error; saved addresses of any country are offered.
- Not done: docs `market-activation-pt.md`, `shop-live-shipping-quote.md`, `modulos/vendas.md` still describe country = market; independent review (`ecommerce-integrations`, `financial-auditor`, `data-integrity-auditor`, `code-reviewer`); real Gelato quote for a non-PT address.

## Today (what blocks, before this change)

| Point | Evidence |
|---|---|
| Country selector lists only `pilot`/`open` markets; `GB` is seeded `closed` (GBP) | `20261105000100_markets.sql:351`, `country-bar.tsx` |
| Cart bound to `market_id` + `country_code`; country change discards the cart | `20270104000100_shop_cart.sql`, `country-bar.tsx` |
| Address country must equal market country | `checkout-form.tsx:350-354`, `20270216000100_shipping_live_quote.sql:789,832,994` |
| Live quote rejects non-open market or country <> market country | `shop_live_lines_calc`, line 291 |
| Live quote needs verified `pod_variant_destinations` for the country | `shop_live_provider_lines` line 246, line 331 |

## Launch rule (owner, 2026-12-18)

If a market is open, **every purchase is attributed to that market, whatever the shipping country.** A UK customer buying while only PT is open pays the PT price in EUR and the order is recorded under PT. The destination only decides whether Gelato can quote and ship it. Nothing is blocked for lack of a market in the destination country.

## Target behaviour

1. Cart stays on the selling market (PT: EUR, `not_collected`). No GBP, no multi-currency.
2. Shipping country comes from the address. Any country the provider quotes is allowed; no own allow-list or block-list.
3. No quoted option for a destination: checkout shows "no shipping to this destination" and does not proceed.
3b. Changing the shipping country keeps the cart and only re-quotes shipping (product price stays the PT market price).
4. Margin floor: a quote that puts a line below the floor does **not** block the sale. The order is flagged for internal review in the ERP (owner decision 4) so the loss is visible.
5. Order keeps the destination country for later tax work (accountant, E5). No tax rule is invented.

## Changes (new migration; never edit existing ones)

- `shop_live_lines_calc`, `shop_live_quote_context`, `shop_live_quote_record`, `shop_checkout_begin`, the order ship-to trigger and snapshot checks: compare against the **cart destination country**, not `m.country_code`; keep the market state gate for the selling market only.
- `shop_live_provider_lines`: drop the verified-destination requirement on the live path; the provider quote is the authority. Keep `pod_send_claim` guards (paid first, deterministic `orderReferenceId`, valid print file).
- Cart: separate destination country from market; changing destination keeps the cart and re-quotes (stale snapshots already return `shipping_quote_stale`).
- TS: remove `countryMismatch` in `checkout-form.tsx`; shipping country select lists all countries; drop the cart reset on destination change; update `checkout-prefill` and reorder flows that assume country = market.
- Docs to update when built: `market-activation-pt.md`, `shop-live-shipping-quote.md`, `modulos/vendas.md`.

## Decisions

| # | Decision | Status |
|---|---|---|
| 1 | Foreign customers pay the PT market price in EUR (GBP is Phase C of `market-restructure.md`) | **confirmed** |
| 2 | Open to any country the provider quotes (vs an allow-list) | **confirmed** |
| 3 | VAT/duties for non-PT destinations | **not modelled** (see `vat-deferred`; revisit with accountant) |
| 4 | Countries: only what Gelato quotes, no block-list | **confirmed** |
| 5 | Import duties notice at checkout: none for launch. Owner expects Gelato to ship from the nearest production hub, reducing duties. `[confirmar]` in the Gelato portal per destination | **confirmed, assumption unverified** |
| 6 | Quote below margin floor: sell anyway, flag the order for internal review in the ERP | **confirmed** |
| 7 | Destination change in checkout: keep cart, re-quote shipping | **confirmed** |

## Risks to review

- Duties/import VAT (UK, post-Brexit) are not modelled and no checkout notice ships at launch (decision 5). Local production by Gelato is an assumption: verify which hub serves each destination before relying on it.
- Selling below the floor (decision 6) needs a persisted flag on the order and an ERP view; without it the loss is invisible.
- Gelato quote availability and latency become the only destination gate.
- Existing SQL tests (`supabase/tests/L*.sql`) assert country = market; they need updating, plus new tests for a non-market destination, no-option destination, and floor breach.
- Review: `ecommerce-integrations`, `financial-auditor`, `data-integrity-auditor`, then `code-reviewer`.
