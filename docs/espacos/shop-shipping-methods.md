# Shop: shipping method choice (two cheapest Gelato methods)

Status: proposal (design only). Critical zone: price/checkout/Gelato send. Related: `market-restructure.md`, `ecommerce-arquitetura-fluxos.md`, `ecommerce-roadmap.md`, `ecommerce-gelato-pagamentos.md`, `scheduled-jobs-and-cron-api.md` (quote refresh job lives there; not repeated here).

## 1. Goals / non-goals

Goals
- Shipping stays pass-through (market PT, `shipping_mode = quoted`): the customer pays what Gelato charges for the method chosen.
- Offer the two cheapest methods valid for the whole cart and destination, each with price and ETA; the customer picks one.
- The paid method is the method Gelato ships with. The owner never pays a method difference.
- Price is recomputed on the server only.

Non-goals
- No new carriers or manual rates; no `flat_zone` change (flat zone keeps its fixed rate).
- No live Gelato call at quote time (quotes come from `pod_cost_quotes`).
- No tax/duty change.

## 2. Current behavior

- Quotes: `pod_cost_quotes`, one row per (variant, country, shipment_method); view `pod_cost_quotes_current` filters `valid_until > now()` (`20261108000200_pod_quotes_hardening.sql`). TTL 30 days: `GELATO_QUOTE_TTL_MS` in `src/lib/shared/pod/gelato/endpoints.ts`, applied in `mapping.ts`.
- Economics: `market_unit_economics_calc` (`20270203000600_multi_currency_core.sql`, ~L209-215) picks the WORST quote (`order by product+shipping desc`) and sets `v_charged := v_shipping` (L283). Today the customer is charged the most expensive method (A4 to PT: 31-45 EUR instead of 6.74).
- Quote: `shop_quote` (`20270203000610_multi_currency_shop.sql`) sums `shipping_charged_cents * quantity` per line and returns `shippingStatus`/`shippingCents`. No method input or output.
- Checkout: `shop_checkout_begin` (`20270203000620_multi_currency_checkout.sql`, ~L268) reads `shippingCents` from `shop_quote`, stores `shipping_cents` and `total = subtotal + shipping` on `shop_checkouts`, and creates the Stripe payment row. No method stored.
- Send: `pod_send` (`20270115000100_pod_send.sql`, ~L173-194) re-picks, at send time, the cheapest method common to all lines, from quotes younger than 7 days (not 30). The customer's choice cannot reach it, and a 7-day window contradicts the 30-day TTL. `src/lib/erp/pod/send.ts` forwards `shipment_method` from the claim.
- Gap: the amount charged and the method shipped are decoupled today.

## 3. Proposed behavior

Selection (SQL, new function `shop_shipping_options(market, country, lines)`)
1. Per line, take current quotes (`pod_cost_quotes_current`, verified link, destination verified, same currency rules as economics, sandbox/manual/stale gates as `p_strict`).
2. Keep only methods present for EVERY variant in the cart (intersection). Method price = sum over lines of `shipping_cents * quantity`. Gelato may price a multi-item parcel lower than the sum; the sum is the conservative, owner-safe estimate (see decision D5).
3. Order by price asc, ETA max asc, method uid asc (deterministic ties). Return the first two. If only one exists, offer one; if none, shipping `unavailable` (cart blocked, as today).
4. ETA shown: range `min-max` days per method; for a multi-line cart, min = max of line mins, max = max of line maxes. If a quote lacks ETA, show the price only.
5. Default selection: the cheapest. Cart view shows the cheapest price as "from X".

Pricing
- `shop_quote` gets an optional `p_shipment_method`. Output adds `shippingOptions: [{method, shippingCents, etaMin, etaMax}]` and `shippingSelected`. `shippingCents` = chosen option price (or cheapest when none chosen). Product price, tax and total keep the current flow. Payment fee applies to price + shipping, as today.
- Economics is split: unit price and margin are computed per variant without choosing a shipping method (see section 5); shipping is a separate pass-through term.

Storage of the choice (immutable)
- `shop_checkouts` gains `shipment_method text`, `shipping_eta_min int`, `shipping_eta_max int`, `shipping_options jsonb` (the two offered options with prices at checkout time) and the quote ids used. Guard trigger `shop_checkouts_guard` makes them immutable once set, like the other price columns.
- `shop_checkout_begin` takes the method, recomputes options server-side, rejects a method not in the current top two (`shipping_method_unavailable`), and writes the snapshot. The amount sent to Stripe is `subtotal + shipping` from the server result only.
- The order created from the paid checkout copies method, price and ETA (new columns on `orders`, immutable). Webhook confirmation is unchanged.
- `pod_send` reads `orders.shipment_method` instead of re-picking. It keeps the existing recipient/country checks and writes the same value to `pod_orders.shipment_method`; `orderReferenceId` stays deterministic. The old auto-pick remains only as an explicit manual-send fallback with a reason (ERP).

## 4. Changes per layer

| Layer | Change |
|---|---|
| SQL | New `shop_shipping_options`; `shop_quote` option output and method input; `shop_checkouts` and `orders` columns plus guards; `shop_checkout_begin` validation and snapshot; `pod_send` uses the stored method; new error codes in `src/lib/shared/auth/errors.ts`. New migration only; never edit existing ones. |
| Economics | `market_unit_economics_calc` stops charging the worst shipping; see section 5. Update `shop_variant_public_price` gate (needs at least one shipping option). |
| Server (TS) | Quote and checkout server functions accept `shipmentMethod`; zod schema; never trust a browser price. `send.ts` and `pod` types pass the order method. |
| Stripe | PaymentIntent/session amount from the server snapshot only; metadata carries checkout id, not price. |
| Gelato | Order create uses the stored method uid; reject if the provider says the method is invalid (see section 7). |
| Site UI | Radio list of two options in cart/checkout (name, price, "X-Y dias uteis"), default cheapest, total updates; error state when the option vanished. |
| ERP | Order detail shows method, price charged, ETA and offered options; `variant-pod-quotes-card.tsx` already lists methods per quote. Report: shipping charged vs Gelato shipping cost per order. |
| i18n (pt-PT) | Keys for "Envio", "Entrega estimada", "{min}-{max} dias", "Mais barato", "Esta opcao de envio ja nao esta disponivel, escolha outra", "O preco do envio mudou". Per `shop-content-i18n.md`. |

## 5. Margin rule

- Floor: 10 EUR absolute profit per unit after production cost and payment fees. Shipping is pass-through and not part of profit.
- Production cost = product cost only. Recommended: shipping is excluded from `v_cost` for `quoted` mode, because it is charged at cost.
- The fee component is still computed on price + shipping, so the margin check must use the highest shipping among the two offered options (the worst case the customer can pick), not the cheapest and not all methods. This keeps the floor valid whichever of the two is chosen.
- Product cost can differ per method in Gelato quotes (`product_cents` per row). Use the worst `product_cents` among the offered two for the floor; charge the actual chosen row at order time.
- If any offered option breaks the floor, drop it from the offer (not from the cart); if none is left, price is `unavailable`.

## 6. Freshness

- Quotes valid 30 days (`valid_until`). The scheduled refresh job is specified in `scheduled-jobs-and-cron-api.md`; this feature only depends on it keeping current rows for every active (variant, PT).
- Align `pod_send` freshness (7 days) with the real contract: send must not fail only because a quote is older than 7 days. Recommended: send does not re-quote at all; it validates the stored method uid against the verified link and trusts the checkout snapshot.
- Checkout snapshot records `valid_until` of the quotes used. A checkout stays valid for its own expiry (`shop_checkouts_expire_due`), independent of later refreshes.

## 7. Failure cases and who bears the difference

| Case | Behavior |
|---|---|
| Method not in the top two at `shop_checkout_begin` (price changed, quote expired) | Reject with `shipping_method_unavailable`; UI re-shows the new options; nothing charged. |
| Price drifts between quote and begin | The server price wins; UI shows "o preco do envio mudou" and asks to confirm before payment. |
| Method vanishes after payment, before send | Do not auto-switch silently. Order goes to an ERP review queue (`pod_shipment_method_missing`); operator picks the nearest method at similar or faster ETA. Owner bears any extra cost; customer is never charged afterwards. |
| Gelato charges more than the snapshot at send | Owner bears the difference (the customer already paid the snapshot). Logged in ERP; sustained gaps feed an alert and a safety buffer decision (D4). |
| Gelato charges less | Owner keeps the difference. |
| Multi-line parcel split by Gelato | Same as above; the sum estimate is conservative (D5). |

## 8. Tests (to be designed by `test-designer`; runner is Vitest)

- Selection: single and multi-variant intersection, ties, one method only, none, missing ETA, sandbox/manual/stale gates, currency mismatch.
- Pricing: total = price + chosen shipping; payment fee on both; floor holds for the worst of the two.
- Checkout: browser-supplied price ignored; method not offered rejected; snapshot immutable; idempotent retry gives the same snapshot.
- Send: stored method reaches the provider payload; missing method path; deterministic reference unchanged.
- Consistency: `npm run check:consistency` for new enums/errors.

## 9. Rollout (small steps, each merge-safe)

1. Migration: columns, `shop_shipping_options`, new error codes (no behavior change).
2. `shop_quote` returns options and optional method; economics stops charging the worst shipping; margin per section 5. Behind a market flag.
3. `shop_checkout_begin` validates and snapshots; amount from the snapshot.
4. Order columns copied from checkout; `pod_send` uses the stored method; manual-send fallback.
5. Site UI and pt-PT texts; ERP order view and report.
6. Enable on PT in Stripe test mode and Gelato sandbox; end-to-end run; then production.

Required independent reviews (critical zone): `code-reviewer` on every step; `ecommerce-integrations` (steps 3-4, Stripe amount and Gelato payload); `financial-auditor` (step 2 economics/margin and who bears differences); `data-integrity-auditor` (steps 1, 3, 4: immutability, snapshot, idempotency); `security-analyst` (step 3: server-only price, input validation); `test-reviewer` on the test suite.

## 10. Open owner decisions

- D1. Reading of "always the 2 cheapest": customer chooses between the two cheapest valid methods (recommended), versus the shop silently shipping with the single cheapest. The latter is simpler, and the former matches the stated goal of showing price and ETA. Confirm.
- D2. Default option: cheapest preselected (recommended).
- D3. Ties and slow methods: when the cheapest has a much longer ETA, still offer the two cheapest (recommended, simple), or the cheapest plus the cheapest faster one.
- D4. Drift protection: add a small percentage buffer on shipping, or none (recommended: none, owner absorbs, review after 30 days of data).
- D5. Multi-line shipping estimate: sum of per-line shipping (recommended, conservative) or a cart-level Gelato quote at checkout (accurate, needs a live API call; not recommended now).
- D6. Method vanishes after payment: owner picks the replacement in ERP and absorbs the extra cost (recommended), or refund.
- D7. Free shipping threshold or shipping discounts: out of scope now (recommended).
