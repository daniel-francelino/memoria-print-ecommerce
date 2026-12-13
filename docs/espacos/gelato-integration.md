# Gelato integration: abstract POD provider, draft orders, live shipping, availability

> Architecture proposal, docs only. Basis: repo reading on 2026-12-02. API facts were re-checked on 2026-12-02 by `ecommerce-integrations` (see [../auditorias/gelato-integration-review.md](../auditorias/gelato-integration-review.md)). **`dashboard.gelato.com/docs` and `developers.gelato.com` (301 to dashboard) return HTTP 403 to automated fetch, so no official page was read directly.** Evidence tags: `[SPEC]` = stated in the Gelato OpenAPI file as mirrored at https://artifacts.apis.io/gelato/openapi/gelato-orders-api-openapi.yml (secondary mirror, indexed from https://apis.io/apis/gelato/gelato-orders-api/); `[SEARCH]` = official page content as summarized by a web-search result (page not opened); `[3P]` = third-party article or connector guide; `[CONFIRM IN GELATO DOCS]` = still unknown. Nothing is `[VERIFIED]` against the live official page until the owner re-checks `[SPEC]`/`[SEARCH]` items in the browser. Everything else about the API stays `[CONFIRM IN GELATO DOCS]` and is collected in section 14. Schema changes are tagged `[SCHEMA — needs approval]`. Pending owner decisions are asked (section 13), never assumed. Related: [ecommerce-gelato-pagamentos.md](ecommerce-gelato-pagamentos.md), [ecommerce-fatos-tecnicos.md](ecommerce-fatos-tecnicos.md) (G1-G20), [ecommerce-progresso.md](ecommerce-progresso.md) (L42-L64).

## 1. Executive summary

Most of the integration already exists (L05-L64). This document is therefore a **gap analysis plus a design for the delta**, not a greenfield design. Do not rebuild what is listed in section 2.

Biggest findings:

1. **Draft orders do not exist in code.** Code creates `orderType: "order"` (`GELATO_ORDER_TYPE`); `draft` is only mentioned in the plan doc (G20). The API does have them: `orderType` enum is `order | draft` and `PATCH /v4/orders/{orderId}` with `{"orderType":"order"}` converts a draft `[SPEC]` (https://apis.io/apis/gelato/gelato-orders-api/). "Owner confirms before production" is today approximated by the manual `pod.send` queue (`pod_auto_send` off): the owner clicks, the real order is created. A true Gelato draft needs two new provider operations, one new state and one new action.
2. **Shipping at checkout is country-level and cached**, not per address: `shop_quote` reads `pod_cost_quotes` (worst live row per market country, `quote_max_age_days`). The provider `quote()` already accepts a full address, so a per-address live quote is feasible; the DB side (snapshot bound to cart + address) is missing.
3. **Tax is deliberately not modeled**: an active tax rule blocks the market, `tax_cents = 0`, markets open only with `tax_mode = not_collected`. Accountant decision pending. Storage for tax already exists (`order_charges`, `sales.tax_cents`, `shop_checkouts.tax_cents`).
4. **Variant link is already manual and verified** (`pod_variant_links`, `print_files`, readiness, `no_variant_link` gate). Gap: stock/availability signal.
5. **Availability** has no feed. Only `pod_variant_destinations.status` (manual/quote-derived) and quote failure (variant dropped from catalog) exist.

## 2. What already exists (verified in repo)

| Area | Existing | Where |
|---|---|---|
| Provider interface | `PodProvider`: `getProduct`, optional `listDestinations`, `quote`, `createOrder`, `getOrder`, `findOrderByReference`, `cancelOrder` | `src/lib/shared/pod/provider.ts`, `types.ts` |
| Typed errors | `PodErrorCode` (invalid_request, auth, not_found, rate_limited, unavailable, timeout, network, unexpected_response), `retryable` flag | `shared/pod/errors.ts` |
| Gelato adapter + fake | endpoints/schemas/mapping isolated; fake for tests; key `GELATO_API_KEY` server-only; `createOrder` never retried, returns `unknown_outcome` | `shared/pod/gelato/*`, `shared/pod/fake`, `erp/pod/provider-factory.server.ts` |
| Link per variant | `pod_providers`, `pod_variant_links` (product_uid, spec, draft/verified/retired), `pod_variant_destinations`, `pod_cost_quotes`, ERP card and tab "Produção externa" | migration `20261106000100`, `components/erp/catalog/variant-pod-link-card.tsx` |
| Print file | `print_files`, spec hash, px + bleed + formats (SQL is source, `file-spec.ts` mirrors) | `20261107000100` |
| Cost quotes / readiness | quote refresh (max 15 countries, stop at first 429, 5 min freshness), readiness gaps, margin gate | `erp/pod/quote-refresh.ts`, `readiness.ts`, `20261108*` |
| Public quote | `shop_quote` (server recomputes; browser sends no amount), `item_unavailable` blocker, `cap_reached`, rate gates | `20261109*`, `site/shop/cart*`, `checkout.ts` |
| Pay first | `pod_send_gate` blockers (`no_payment`, `payment_disputed`, `refund_pending`, `review_hold`, `market_closed`, `address_incomplete`, `no_variant_link`, `destination_unverified`, `print_file_invalid`, `art_not_approved`, `already_sent`); hard blockers re-checked by trigger | `20270114000100` |
| Idempotent send | deterministic `reference_id` (unique, `-R{n}` resend), write-ahead `calling`, lease, `unknown_outcome` -> `findOrderByReference`, `pod.resume` job | `20270113/15`, `erp/pod/send*.ts` |
| State machine | `pod_orders.state`: pending, submitting, submitted, accepted, printed, shipped, delivered, failed, cancel_requested, canceled, superseded; forward-only trigger | `20270113000100` |
| Webhook | `/api/webhooks/gelato` shared-secret header, inbox `pod_events`, `pod_status_map` (seed `confirmed=false`), drain job, alerts, reprocess | `20270124*`, `erp/pod/webhook/*` |
| Ops | shipments/tracking, exceptions, cancel, resend, reprint, returns, cost panels | L47-L63 |
| Auto send | job `pod.submit` after settle, flag `shop_settings.pod_auto_send` (off) | L57 |
| Actions | `pod.view/link/send/cancel/reprint`, `markets.*`, `shop.*` | `shared/auth/actions.ts` |
| Money | cents int, currency explicit, `order_charges`, `billed_cents` write-once | L27, L42 |

Not found: any availability/stock feed, any `draft`, per-address quote storage, Gelato invoice ingestion (`billed_cents` never written, L53 gap).

## 3. Feasibility verdict per requirement

| # | Requirement | Verdict | Why |
|---|---|---|---|
| 1 | Shipping from Gelato by address, shown at checkout, server recalculates | **Depends on confirmation** (design Yes) | `quote()` takes `shipTo` + items and returns `shippingCents`, method, ETA; interface ready. **Code calls `/v3/orders:quote` but the published spec is `POST /v4/orders:quote` `[SPEC]`: fix before relying on it.** A full recipient (name, address line, city, post code, e-mail) is needed, country alone is not enough `[3P]`; adapter sends only country+postCode. Quote validity is not documented in anything read (adapter assumes 15 min, `GELATO_QUOTE_TTL_MS`: an internal rule, not a Gelato fact). Method choice rule: Q3. DB snapshot + checkout step to build |
| 2 | Taxes from destination | **Partial** | Model stores tax per order/line; no tax/fee/validity field appears in the quote spec `[SPEC]` (the spec defines no quote response schema at all) and no source read shows VAT in a quote: treat as **not returned** until the owner sees a real sandbox/draft response `[CONFIRM IN GELATO DOCS]`; rule (IVA/OSS/duties DAP) is accountant decision, not invented here |
| 3 | Draft on Gelato, owner confirms | **Yes at API level; behaviour to confirm** | `orderType: "draft"` and `PATCH /v4/orders/{orderId}` (draft to order) exist `[SPEC]`; that a draft is never printed or charged is `[3P]` (https://designyff.com/blog/gelato-api-nextjs-print-on-demand/: converts "in the dashboard or with the Order Patch API"), draft expiry, delete and revalidation are `[CONFIRM IN GELATO DOCS]`. Fallback that needs no Gelato support: hold in ERP (internal `pending` + manual send, which already exists). See 6.3 |
| 4 | ERP products linked to Gelato variant, manual link | **Yes (exists)** | gaps: link-time validation against the API (`getProduct`), per-link availability |
| 5 | Stock/availability | **Feasible** | Gelato has a stock endpoint `POST https://product.gelatoapis.com/v3/stock/region-availability` (1 to 250 product UIDs, per-region status, `invalid_request_too_many_products` error) `[SEARCH]` (https://developers.gelato.com/docs/products/stock/region-availability/, 301 to dashboard.gelato.com/docs/products/stock/region-availability/). `GET /v3/products/{productUid}` returns `supportedCountries`, `notSupportedCountries`, `isStockable`, `isPrintable` `[SPEC]` (https://artifacts.apis.io/gelato/openapi/gelato-product-catalog-api-openapi.yml). Stock is volatile and not a reservation `[3P]` (Composio). Schema for snapshot is new |

## 4. Provider abstraction

Keep the existing `PodProvider` (domain never imports Gelato). Proposed **additions**, all optional-capability so another provider can omit them and the domain degrades safely:

| Operation | Input | Output | Notes |
|---|---|---|---|
| `quote(input)` (exists) | items `{productUid, quantity}`, `shipTo` (country, postalCode, region, city, address), `currency` | `PodQuote[]` (itemsCents, shippingCents, priceCents, currency, ETAs, `shipmentMethodUid`, `validUntil`, `taxCents?`) | add optional `taxCents: number \| null` (null = provider does not say) and `taxIncluded: boolean \| null`. Never default to 0 |
| `createOrder(input)` (exists) | add `mode: "draft" \| "order"` | `created` or `unknown_outcome` | never auto-retried; caller reconciles by `findOrderByReference` |
| `confirmDraft(externalId, referenceId)` (new) | draft id | `PodOrder` | Gelato: `PATCH /v4/orders/{orderId}` body `{"orderType":"order"}`, only drafts can be patched `[SPEC]`. Idempotency of a repeated PATCH is `[CONFIRM IN GELATO DOCS]`; resolve by `getOrder` (is `orderType` still `draft`?) before any retry. A third-party connector says that if `items` is sent, omitted existing items are removed `[3P]` (https://docs.composio.dev/toolkits/gelato.md): send the body above only. Feature flag `capabilities.draft` |
| `discardDraft(externalId)` (new) | draft id | `PodOrder` | no delete-draft operation appears in the order spec `[SPEC]` (operations: create, search, quote, get, patch draft, cancel); a connector lists "delete draft" `[3P]` unverified. Until confirmed, discard = `cancelOrder` if Gelato accepts it for a draft `[CONFIRM IN GELATO DOCS]` |
| `checkAvailability(items, country)` (new, optional) | productUid[], country | per item `{ state: available \| unavailable \| unknown, reason code, checkedAt }` | Gelato: `POST /v3/stock/region-availability` `[SEARCH]` (regions like `US-CA`, `ROW`; statuses in stock / out of stock replenishable / non-stockable; mapping from country to region `[CONFIRM IN GELATO DOCS]`), plus `supportedCountries`/`notSupportedCountries`/`isPrintable` from `getProduct` `[SPEC]` |
| `capabilities` (new) | - | `{ draft, availability, destinations, shippingByAddress, taxInQuote }` | lets the domain pick fallbacks without provider names |
| `getOrder`, `findOrderByReference`, `cancelOrder`, `getProduct`, `listDestinations` (exist) | | | |

Cross-cutting contract (already followed, keep):

- Money: integer cents plus ISO currency in every input/output; adapter converts decimal at the edge (`MINOR_UNIT_EXPONENT`, allowlist EUR/USD/GBP/BRL, fail closed otherwise).
- Errors: `PodError` with `code`, `retryable`, `status`; add `PodErrorCode.OutcomeUnknown`-style handling stays in `PodCreateOrderResult`, not as exception. Add `Conflict` (duplicate reference) only after the real duplicate behavior is seen (G5: not documented in anything read; the create endpoint documents no idempotency key `[3P]`; a `preventDuplicate` parameter is mentioned only in GelatoConnect help, a different product, and is not in the public order spec `[SPEC]`).
- Idempotency: `referenceId` deterministic from order number (`-R{n}` for explicit resend); `itemReferenceId` deterministic per line; reads retried (max 3, 15 s deadline), writes never.
- Timeouts: 10 s default per call; checkout shipping quote budget 6 s with one retry on `retryable`, then "shipping unavailable, try again" (never a guessed price).
- Rate limits: honor 429 and stop the batch (exists); numeric limits not published in anything read `[CONFIRM IN GELATO DOCS: G14]`; 429 + exponential backoff is the advised behavior `[3P]`.
- Secrets: `GELATO_API_KEY`, `GELATO_WEBHOOK_SECRET` (>= 32 chars, distinct) server only; sandbox vs production key checked against `APP_ENV` (exists for Stripe). No separate Gelato sandbox host or key was found: the spec lists only production hosts `[SPEC]`, and testing is by draft orders, the quote endpoint, or test orders cancelled automatically `[3P]`/`[SEARCH]` (https://www.gelato.com/au/order-flow). Do not plan a Gelato "test mode" key check until confirmed.
- Adapter isolation: only `shared/pod/gelato/{endpoints,schemas,mapping}.ts` change when the doc answers arrive.

The Gelato adapter additions: `mode` -> `orderType` mapping, `confirmDraft` endpoint, availability probe, tax parsing. All `[CONFIRM IN GELATO DOCS]`; until confirmed, `capabilities` returns false and the domain uses the fallbacks in section 6.3 and 8.

## 5. Shipping and tax at checkout (req. 1 and 2)

### 5.1 Design

Today: `shop_quote(cart)` -> country-level worst cached quote -> `shop_checkout_begin` recomputes server-side. Keep that as the **fallback and estimate** (cart page, "from X"). Add a **per-address binding step**:

```mermaid
sequenceDiagram
  participant B as Browser
  participant S as Server fn (checkout)
  participant DB as Postgres
  participant P as PodProvider
  B->>S: address (country, postal, city, ...) + cart cookie
  S->>DB: read cart (server), lines, market, per-line link (verified)
  S->>S: validate address, hash(address+cart revision)
  S->>P: quote(items, shipTo, market currency)  (timeout 6s)
  P-->>S: methods[] (shipping, ETA, tax?)
  S->>DB: shop_shipping_quote_record(cart, addr_hash, methods, expires)
  S-->>B: shipping options (display only)
  B->>S: chosen method id + checkout begin
  S->>DB: shop_checkout_begin reads stored quote by id, checks cart revision, addr_hash, not expired, margin gate
  DB-->>S: totals (items + shipping + tax) -> Stripe session amount
```

Rules:

- Browser sends address and a method *key*, never an amount. Server ignores any price.
- Quote snapshot is immutable, bound to `(cart_id, cart_revision, address_hash, currency)`; expiry = min(provider validity, ~15 min) and must outlive the Stripe session or be rechecked at settle (`shop_checkouts` TTL floor is 45 min: keep the *stored* shipping amount in the checkout, which is already frozen at begin).
- Margin gate re-run with the real shipping (`market_unit_economics`); failure -> `margin_below_minimum` blocker.
- Shipping charged to the customer: pass-through of provider cost (mode `quoted`) or fixed zone (mode `fixed`/`flat_zone`, exists). Which one per market is an owner decision (Q4). Customer-facing shipping may add a margin; not assumed.
- If the provider is down: fall back to the cached country quote only if the owner allows it (Q5); otherwise block with a retryable message.
- Address is minimized: not stored until checkout begin; the snapshot stores `address_hash` and country/postal prefix only. Full recipient is copied immutably to `pod_orders.ship_to` at send time (exists).

### 5.2 Tax

- Gelato returns tax in the quote or not: no tax field is in the quote spec `[SPEC]`; unconfirmed. The domain must treat `taxCents = null` as "unknown", never 0.
- Everything that decides IVA/OSS/IOSS/duties (who collects, inclusive vs exclusive, rate by destination, threshold) is **pending accountant decision**. Do not encode rates. Existing guard stays: market cannot open while a tax rule is `not_modeled` unless `tax_mode = not_collected`.
- Data model preserves tax: `shop_checkouts.tax_cents/tax_included`, `order_charges` (kind per charge), `sales.tax_cents`. Add per-line tax only when the accountant says it is needed (Q6) `[SCHEMA — needs approval]`.
- Gelato's own tax/duty on its invoice (cost side) is separate from customer-side tax: record in the invoice-ingestion proposal (6.5), never netted silently.

## 6. Draft order lifecycle (req. 3)

### 6.1 Decision

Two options, both behind the same state machine:

- **A. True Gelato draft** (needs `capabilities.draft`): create `draft` at Gelato after payment; owner confirms in the ERP (or in the Gelato dashboard; see 6.4); `confirmDraft` turns it into a production order. Pro: owner sees it in Gelato too; whether Gelato validates files/address at draft creation (G19) is `[CONFIRM IN GELATO DOCS]` (the quote endpoint sends file URLs for validation `[3P]`). Con: draft expiry/removal and charging behavior unconfirmed.
- **B. ERP-held draft (fallback, works today)**: after payment, the order waits in the existing send queue (`ready_auto`/manual); owner reviews and clicks send, which creates the real order. Pro: zero Gelato dependency. Con: no early validation at Gelato.

Recommendation: implement the abstraction for A, ship B first (it exists), switch per provider by `capabilities.draft` and a setting (`pod_confirmation_mode`: `auto | review`, default `review`). `auto` == existing `pod_auto_send`. Owner approval needed (Q1).

### 6.2 Sequence

```mermaid
sequenceDiagram
  participant St as Stripe
  participant W as Webhook (gateway)
  participant DB as Postgres
  participant J as Job pod.submit
  participant P as PodProvider
  participant O as Owner (ERP)
  St->>W: checkout.session.completed (signed)
  W->>DB: store event (unique id) then shop_checkout_settle (receipt, order paid)
  W-->>St: 2xx fast
  DB->>J: enqueue pod.submit (after settle)
  J->>DB: pod_send_claim (gate: paid, no dispute, file ok, link verified...) -> state submitting, reference_id deterministic
  J->>P: createOrder(mode draft, referenceId)
  alt created
    P-->>J: draft id
    J->>DB: pod_send_record draft -> state draft, external_id (write-once)
    DB-->>O: notification pod.draft_ready
    O->>DB: pod_draft_confirm(order, version, reason?) [pod.confirm]
    DB->>DB: re-run hard gate (still paid? refund? dispute?) -> state confirming
    DB->>P: confirmDraft(external_id)  (server fn)
    P-->>DB: ok -> state submitted
  else unknown_outcome
    J->>P: findOrderByReference
    P-->>J: found (record) or none (resume per L45 rules)
  end
  P-->>W: status webhooks (passed, printed, shipped + tracking)
  W->>DB: pod_event_ingest/process -> forward-only transitions, shipment, e-mail
```

### 6.3 State machine (`pod_orders`, forward-only, never regresses)

Existing ranks: `pending(0) -> submitting -> submitted -> accepted -> printed -> shipped -> delivered`; side states `failed`, `cancel_requested`, `canceled`, `superseded`.

Proposed `[SCHEMA — needs approval]`: add `draft` (after `submitting`, before `submitted`) and `confirming` (lease, like `submitting`; protects against double-confirm and unknown outcome).

| From | To | Trigger | Rule |
|---|---|---|---|
| pending | submitting | `pod_send_claim` | gate OK, lease 10 min |
| submitting | draft | `pod_send_record(draft)` | external_id write-once; provider created a draft |
| submitting | submitted | existing path (mode order, review mode off) | |
| draft | confirming | `pod_draft_confirm` | `pod.confirm`, version check, hard gate re-run |
| confirming | submitted | provider confirmed | |
| confirming | draft | provider refused/no-op, no state change at provider | owner may retry; `unknown` keeps lease and uses `getOrder` |
| draft | canceled | `pod_draft_discard` or refund before confirm | discard at provider first (`discardDraft`), then state; if discard fails, exception `provider_failed`, state stays |
| submitted..printed | accepted/printed/shipped/delivered | webhook | forward-only; skip ranks allowed; unknown status ignored + alert |
| any live | failed | provider failure | not after `shipped` |

A draft order response carries `orderType: "draft"` and `fulfillmentStatus` (a search example shows `draft`) `[SEARCH]`; the webhook behavior for drafts is `[CONFIRM IN GELATO DOCS: G10, G17, G20]`; `pod_status_map` stays data, `confirmed=false` until verified.

### 6.4 Confirmation in Gelato instead of the ERP

If the owner confirms in the Gelato dashboard, the ERP learns it only through webhook/`getOrder` polling (status leaves draft). Map "no longer draft" -> `draft -> submitted` (webhook path allowed). Still safe: the draft is created only after payment, and refund-before-confirm opens an exception if the draft is confirmed elsewhere (guard exists for "production follows refund"). ERP confirmation is the primary path because it re-checks the payment gate at confirm time.

### 6.5 Refund before confirmation, duplicates, unpaid sends

- Refund requested/succeeded while `draft`: gate blocker `refund_pending`/`no_payment` blocks `pod_draft_confirm`; ERP shows "discard draft"; `pod_draft_discard` discards at provider then `canceled`. Extend `cancel_from_state` check to allow `draft` and make `pod_cancel_request` accept it (L49 only accepts submitted/accepted). A refund event must **also** auto-open an exception `refund_with_live_draft` (no automatic cancel; owner decides, `pod.cancel`).
- Duplicates: unique `reference_id`, partial unique `pod_orders_active_uniq (order_id)`, write-ahead before call, `findOrderByReference` before any resend (exists), `confirmDraft` idempotent by external id, `confirming` lease.
- No send without payment: only `pod_send_claim` creates provider orders and it requires the gate; hard blockers re-enforced by trigger on insert and on `pending -> submitting`; add the same re-check on `draft -> confirming` `[SCHEMA — needs approval]`. The browser return page never triggers anything: truth is the Stripe webhook.
- Gelato invoice/cost: no code writes `billed_cents`. Propose job `pod.reconcile_cost` reading `getOrder` price fields `[CONFIRM IN GELATO DOCS]` into `pod_orders.billed_cents` plus split columns (7.1).

## 7. Data model proposal `[SCHEMA — needs approval]`

Reuse first. New or changed objects only:

### 7.1 Changes

| Object | Change | Reason |
|---|---|---|
| `pod_orders.state` CHECK + guard | add `draft`, `confirming`; ranks array updated; `cancel_from_state` allows `draft` | 6.3 |
| `pod_orders` | `confirmed_by uuid`, `confirmed_at timestamptz` (write-once, consistent pair), `draft_expires_at timestamptz null` | audit of owner confirmation |
| `pod_orders` | `billed_items_cents`, `billed_shipping_cents`, `billed_tax_cents` int null (sum must equal `billed_cents` when all set) | cost split and tax on supplier side |
| `shop_shipping_quotes` (new) | `id uuid pk`, `cart_id`, `cart_revision int`, `address_hash text`, `country char(2)`, `postal_prefix text`, `currency char(3)`, `options jsonb` (method key, shipping_cents, tax_cents null, eta, provider quote ref), `provider`, `environment`, `created_at`, `expires_at`; unique `(cart_id, cart_revision, address_hash)`; no full address; RLS none, service_role writes/reads; purged by `shop.purge` | per-address snapshot |
| `pod_variant_availability` (new) | `variant_id`, `link_id`, `country char(2)`, `state` (`available`,`unavailable`,`unknown`), `reason text` (code), `source` (`quote`,`api`,`manual`), `checked_at`, `version`; PK `(link_id, country)`; read via security-invoker view for `pod.view`, anon only through `shop_catalog` | 8 |
| `shop_settings` | `pod_confirmation_mode` (`auto`,`review`; default `review`), `availability_max_age_minutes`, `availability_unknown_policy` (`block`,`allow`; Q8) | |
| enum / TS | `PodOrderState` extended (TS + SQL must coincide: `npm run check:consistency`) | |

Indices: unique `(reference_id)` (exists), partial unique active attempt (exists), `shop_shipping_quotes (expires_at)`, `pod_variant_availability (country, state)`.

### 7.2 Functions (service_role unless noted; writes only by protected functions, reads by RLS)

| Function | Gate | Purpose |
|---|---|---|
| `shop_shipping_quote_record(...)` | service_role, in `ServiceRpc` allowlist | store snapshot |
| `shop_checkout_begin` (redefine from latest) | service_role | consume snapshot id, not country quote; fail `shipping_quote_expired` |
| `pod_send_record` (redefine from latest) | service_role | outcome `draft` |
| `pod_draft_confirm(order, version, reason)` | `has_action(Action.Pod.Confirm)` | re-gate, `draft -> confirming` |
| `pod_draft_confirm_record(...)` | service_role | `confirming -> submitted` / back / unknown |
| `pod_draft_discard(order, version, reason)` | `has_action(Action.Pod.Cancel)` | discard path |
| `pod_availability_record(...)` | service_role | upsert snapshot (monotonic by `checked_at`) |
| `shop_catalog` / `shop_product` / `shop_quote` (redefine from latest) | anon | read availability, emit `item_unavailable` |

Each redefinition must start from the **latest** migration body (lesson from L47). Never edit existing migrations.

### 7.3 Permissions (proposed, NOT assigned to any existing role)

`Action.Pod.Confirm = "pod.confirm"` (confirm drafts; SQL catalog + TS `actions.ts`). Alternative: reuse `pod.send` (Q2). `pod.cancel` reused for discard. No other new action.

### 7.4 RLS / privacy

New tables: RLS on, no policy for anon/authenticated except the view above; `ship_to` stays excluded from authenticated column grants (exists); quote snapshot has no full address.

## 8. Availability (req. 5)

Facts: a stock endpoint exists (`POST /v3/stock/region-availability`, 1 to 250 UIDs) `[SEARCH]`; the product object has `supportedCountries`, `notSupportedCountries`, `isStockable`, `isPrintable` `[SPEC]`. Region-to-country mapping and the status vocabulary are `[CONFIRM IN GELATO DOCS]`. Design works either way:

- **Signals** (priority): (1) `checkAvailability` if the adapter supports it; (2) result of a probe `quote` for the variant and country (success with a method = shippable); (3) `listDestinations`; (4) manual `pod_variant_destinations.status` (exists, stays authoritative for "unavailable").
- **Frequency**: scheduled job `pod.availability` (pg_cron/tick, like `pod.resume`) refreshes variants of open/pilot markets, oldest first, batch capped (rate limit; stop on first 429), default every 6 h `availability_max_age_minutes` configurable; on-demand refresh button in the ERP link card; **checkout begin** does one live probe for the cart lines only when the snapshot is older than a short window (e.g., 15 min), reusing the shipping quote call (a successful per-address quote is also the availability proof for those lines).
- **Cache**: snapshot table above; catalog reads snapshot only (anon never calls Gelato). Existing in-memory 30 s catalog cache stays.
- **Effect on storefront**: `unavailable` -> variant not buyable: existing "Indisponível" card and detail without buy button; server `shop_cart_add` / `shop_quote` return `item_unavailable`. `unknown` older than max age follows `availability_unknown_policy` (Q8; default recommended: allow while the last known state is `available` and the price quote is fresh, block otherwise, since cost quotes already go stale).
- **Transitions**: quote failure with provider `invalid_request`/not-found for a product marks `unavailable` (reason code); transient errors (`timeout`, `rate_limited`, `unavailable`) never flip state, only count as unknown after max age.
- **No-link guard**: a variant with `supply = external` and no verified link, no ready print file, no verified destination, or missing quote is already non-sellable (`market_price_ready`, `no_variant_link`). Keep; show the missing item list in the ERP tab (readiness gaps exist).
- **Stock reservation**: none for external supply (plan doc).

## 9. Manual variant link (req. 4)

Already implemented. Remaining recommendations:

- At link save (status `verified`), call `getProduct(productUid)` and store title/attributes as `evidence` (today textual evidence is accepted; progress L06 note). Fail closed if the API says not found.
- Spec per variant (`spec`: width_px, height_px, bleed_px, orientation, formats) stays provisional (G7, G19). Formats: PDF, PNG, TIFF, SVG, JPEG; PDF must be PDF/X (X-1a:2003 or X-4) `[3P]` (designyff, Polotno); Gelato glossary says ~300 DPI at final size `[SEARCH]` (https://www.gelato.com/glossary/print-file); v4 `files` is an array of `{type, url}` and supports multiple raster files `[SPEC]`/`[SEARCH]` (migration guide https://developers.gelato.com/docs/orders/migrationGuides/). Min DPI per product, size limit, URL expiry, signed URLs and rejection timing: `[CONFIRM IN GELATO DOCS]`. The ERP file check (dimensions + 2 x bleed, format) is the first line of defense; Gelato validation at draft creation is the second (a benefit of option A).
- ERP shows per variant: product UID, spec, file status (`print_file_missing/stale`), destinations, current quote and age, availability snapshot, readiness gaps, margin. Selling is blocked until all green (existing gates). Retiring a link blocks sale (exists).
- Known open: composite FK `(link_id, variant_id)` on print files (L09 B1).

## 10. Errors, reconciliation, observability

| Concern | Strategy |
|---|---|
| Unknown outcome on create | `unknown_outcome` -> `findOrderByReference` -> found: record; none: resume with miss counter; `failed` only after 30 min and 3 misses (exists) |
| Confirm unknown outcome | `confirming` lease; resolve with `getOrder` (status no longer draft = confirmed) before any retry |
| Stuck states | `pod.resume` (10 min), `pod.events` drain (2 min), alerts sweep (exists). Add: `pod.draft_reminder` notification if a draft waits > N hours (Q9) |
| Webhook loss | polling reconciliation `pod.poll`: `getOrder` for live attempts older than X without events, treating webhook bodies as hints `[CONFIRM IN GELATO DOCS: G11, G18]`. Provider response is the truth |
| Cost drift | panel `ops_panel_cost_divergence` exists; fill `billed_cents` (6.5) |
| Duplicate/replay | event unique id, idempotent processors, forward-only guard |
| Logging | `logError` with `name:code` only; never keys, signed URLs, addresses, e-mails, phones; payload redaction on jobs (exists) |
| Metrics | counts per `PodErrorCode`, state age histogram, quote latency/timeouts, availability unknown ratio |

### 10.1 Webhook confirm step (S4, S4b)

A webhook body is a hint. Events with a side-effect claim (shipped, delivered, canceled, failed, or tracking) are applied only after the server reads the order with `getOrder` by the stored external id and records the answer (`pod_event_confirm`: status, external id, time). Missing, older than 15 minutes, other id, unknown state or an unmet claim: `retry` (backoff, alert at 5 attempts, drain stops at 20). Claim shipped or delivered is met by the same or a higher confirmed rank; failed or canceled only by the same state.

- Tracking-only events (partial shipment, order-level status may lag) claim `tracking`: met when the confirmed order is printed or higher and the stored id matches `[confirmar G10 partial shipment]`. Nothing else unconfirmed is applied.
- A failed or canceled status with tracking confirms the status only; the tracking is skipped (`tracking_skipped:status_claim`).
- `on_hold` and the dead-attempt `provider_order_exists` exception need no confirmation (alert only, no state change). `draft` and `uploading` are never progress and open no exception on dead attempts.
- Inline confirm in the webhook is capped at 2.5 s; if a confirmation under 60 s old for the stored id exists, `getOrder` is skipped (redeliveries). The sweep and manual reprocess confirm first.

## 11. Security and GDPR

- API key and webhook secret server only, never `VITE_`; sandbox vs production key mismatch fails closed.
- Webhook auth: shared-secret header today (constant-time compare, 401 if unset). Gelato's webhook docs were not readable. Third-party sources agree there is **no HMAC signature**: the dashboard webhook form has an "Authorization" option with a configurable header name and a generated key (Odoo connector guide https://www.odoo.com/documentation/18.0/applications/sales/sales/gelato.html uses header name `signature`) `[3P]`. So a shared-secret custom header (what the code does) is the available mechanism; header name must be set to `x-gelato-webhook-secret` in the dashboard. Official confirmation `[CONFIRM IN GELATO DOCS: G11]`; until then treat bodies as hints and confirm through `getOrder` before advancing state (G11 mitigation in facts doc).
- Recipient data copied immutably to `pod_orders.ship_to` (service-only read); quote snapshots keep no full address; retention/erasure of `ship_to`, `pod_events`, snapshots is an owner/lawyer decision (open since DI-14).
- Signed print-file URLs are short-lived, access logged (`print_file_access_log`); TTL vs Gelato download timing `[CONFIRM IN GELATO DOCS: G7]` (the URL must be publicly downloadable by Gelato `[3P]`).
- New action `pod.confirm` is not assigned automatically; draft confirmation records actor and time.
- Card data never touches server or DB (Stripe Checkout).

## 12. Test plan (for `test-designer`; no tests written here)

Provider (fake + contract tests against recorded Gelato fixtures once confirmed): quote money conversion and currency allowlist; `taxCents` null vs 0; per-address quote; `createOrder` unknown outcome never retried; `confirmDraft` idempotent; `checkAvailability` mapping; typed errors per status; rate-limit stop.

Domain/SQL: state machine matrix (every from/to, no regression, `draft`/`confirming` leases, skip ranks by webhook); send gate with draft (refund/dispute/payment reversal between draft and confirm blocks confirm); duplicate `pod.submit` and double click confirm (two sessions); refund before confirm leads to discard/exception; unique reference and active-attempt index; webhook replay and out-of-order; webhook unknown status; hard blockers on `draft -> confirming`; `shop_checkout_begin` rejects expired/other-address/other-revision snapshot, ignores browser amounts; margin gate with real shipping; availability transitions (transient errors do not flip); `item_unavailable` from cart and quote; no-link variant not sellable; RLS and `has_action` for `pod.confirm`; check:consistency for new enum values and action.

E2E (sandbox only, test keys): paid order -> draft -> confirm -> printed -> shipped -> tracking mail; address change re-quotes.

## 13. Open questions to the owner (never assumed)

1. Approve draft strategy: Gelato draft (A) when confirmed, ERP-held (B) until then? Default mode `review` with `auto` opt-in?
2. Who may confirm drafts: new `pod.confirm` or reuse `pod.send`? Is four-eyes needed above a value?
3. Which shipping method is sold per market (cheapest, fastest, fixed)? Shown to customer as a choice or a single method?
4. Shipping to the customer: pass-through of Gelato cost, fixed zone price, free above a threshold, or with margin?
5. If the Gelato quote fails at checkout: block, or fall back to the cached country quote?
6. Tax: accountant decisions on IVA/OSS/IOSS, duties (DAP), inclusive vs exclusive pricing, per-line tax storage, which markets open first.
7. Do customers see the delivery ETA from the quote?
8. Availability `unknown` policy and refresh interval; sell when Gelato status is unknown?
9. Draft waiting reminders: after how many hours; who is notified; does a draft auto-expire/cancel?
10. Expected volume (rate limits, batch sizes) and whether sandbox orders are billed.
11. Retention periods for recipient data, events, snapshots.
12. Pending §11 of the e-commerce plan stays: markets, currency, shipping tables, invoicing, custom products.

## 14. Checklist: Gelato API facts and their verification status

Status key: **SPEC** = in the OpenAPI file mirrored at https://artifacts.apis.io/gelato/openapi/gelato-orders-api-openapi.yml (orders) and `.../gelato-product-catalog-api-openapi.yml`; **SEARCH** = official page as summarized by a search result, page not opened; **3P** = third-party; **OPEN** = `[CONFIRM IN GELATO DOCS]`. Official pages (`https://dashboard.gelato.com/docs/...`) return 403 to automated fetch; the owner should tick the SPEC/SEARCH items in the browser.

Shipping and tax:
- [ ] Quote endpoint: `POST https://order.gelatoapis.com/v4/orders:quote` (SPEC). **Code uses `/v3/orders:quote`: mismatch.** Request required fields: `orderReferenceId`, `customerReferenceId`, `recipient`, `products` (`itemReferenceId`, `productUid`, `quantity`); optional `currency` (SPEC); `allowMultipleQuotes` boolean: true = one quote per fulfillment facility, false = single aggregated quote (SEARCH, https://dashboard.gelato.com/docs/orders/v4/quote/). Response: `quotes[]` with `id`, `itemReferenceIds`, `fulfillmentCountry`, `shipmentMethods[]` (`name`, `shipmentMethodUid`, `price`, `currency`, `minDeliveryDays`, `maxDeliveryDays`), `products[]` (`itemReferenceId`, `price`, `currency`) (SEARCH + 3P). The spec itself defines no response schema. Whether `postCode`/city change the price, and that a complete recipient is required: 3P says yes (https://designyff.com/blog/gelato-api-nextjs-print-on-demand/), OPEN officially. Decimal `price` as number: consistent with samples (SEARCH), OPEN for rounding rules.
- [ ] Tax/VAT/duties in quote: OPEN (no field in any source read; treat as not returned).
- [ ] Quote validity period: OPEN (not documented in anything read; `GELATO_QUOTE_TTL_MS` is an internal assumption).
- [ ] Shipping per item mix (`groupIndex`, multiple quotes): partly SEARCH (`allowMultipleQuotes`); price rules OPEN.
- [ ] `shipmentMethodUid` stability (G8): accepted values on create `normal`, `standard`, `express` or a UID from a quote; omitted = cheapest (3P). Stability OPEN. Method list endpoint: `GET /v1/shipment-methods` (SPEC, https://apis.io/apis/gelato/gelato-shipment-api/).

Orders and drafts:
- [ ] Create: `POST https://order.gelatoapis.com/v4/orders`; required `orderReferenceId`, `customerReferenceId`, `items`, `shippingAddress`; optional `orderType`, `currency`, `shipmentMethodUid` (SPEC). `orderType` = `order` (default) or `draft` (SPEC). Items: `itemReferenceId`, `productUid`, `files[{type,url}]`, `quantity`. Address fields: `firstName,lastName,companyName,addressLine1,addressLine2,city,postCode,state,country,email,phone`; none marked required in the spec, but names max 25 and address lines max 35 chars, `state` required for US/CA/AU (3P).
- [ ] Draft to production: `PATCH /v4/orders/{orderId}` body `{"orderType":"order"}`, only drafts (SPEC); also convertible in the dashboard (3P). Draft expiry, delete, who confirms in the dashboard, revalidation on confirm, idempotency of repeated PATCH: OPEN. "Draft is never printed or charged": 3P only.
- [ ] Duplicate `orderReferenceId` (G5): OPEN. No idempotency key is documented on create (3P). Do not assume reject or return-existing.
- [ ] Search (G6): `POST /v4/orders:search`, spec filters: `channels, countries, currencies, financialStatuses, fulfillmentStatuses, orderTypes, startDate, endDate, limit, offset` (SPEC). **No `orderReferenceIds` filter appears in the spec; code sends `orderReferenceIds`.** GelatoConnect help shows `orderReferenceId` (singular) as a search body field (different product). Whether search includes canceled/drafts: `orderTypes`/`fulfillmentStatuses` filters exist, default inclusion OPEN. Response `{orders: [...]}` (SPEC); search results show `orderType` and `fulfillmentStatus` (SEARCH).
- [ ] Reference limits/charset (G4): OPEN (spec states none). Code's `^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$` is internal.
- [ ] Multi-item and split orders (G16): one order can become several connected orders sharing the `orderReferenceId`, create response lists `connectedOrderIds` (3P). Code assumes one provider order per reference: OPEN risk.
- [ ] Statuses (G10, G17): order object has `fulfillmentStatus` (string, no enum in spec) and `financialStatus` (SPEC). Values seen: `created`, `uploading`, `passed`, `not_connected` (v2 docs, SEARCH https://developers.gelato.com/docs/orders/order_details/); `draft`, `failed`, `in_production`, `printed`, `shipped`, `delivered`, `canceled`, `on_hold` (3P / GelatoConnect). Full list OPEN.
- [ ] Cancel: `POST /v4/orders/{orderId}:cancel`, only before production starts (SPEC). Exact window and error body OPEN.
- [ ] Cost fields / invoices: the order schema has no price/tax/fee fields (SPEC); a get-order example shows `retailShippingPriceInclVat` null (SEARCH). Invoice API: none found. `billed_cents` source OPEN.
- [ ] `currency` on an order (G9): optional string, no description (SPEC). Meaning OPEN. Quote sample showed top-level `currency` USD with a shipment price in EUR (SEARCH, 2019 sample): keep the per-price currency check.

Products and availability:
- [ ] Product: `GET https://product.gelatoapis.com/v3/products/{productUid}` returns `productUid, attributes, weight, dimensions, supportedCountries, notSupportedCountries, isStockable, isPrintable` (SPEC). Also `GET /v3/catalogs`, `POST /v3/catalogs/{catalogUid}/products:search`, `GET /v3/products/{productUid}/cover-dimensions` (SPEC). UID format: no description in spec; UIDs are long underscore-joined strings, store them, do not build them (3P).
- [ ] Stock: `POST https://product.gelatoapis.com/v3/stock/region-availability`, 1 to 250 UIDs, per-region availability, volatile (SEARCH, 3P). Prices API: https://dashboard.gelato.com/docs/products/prices/ (listed, not read).
- [ ] Print file: formats PDF/PNG/TIFF/SVG/JPEG, PDF/X, publicly downloadable URL (3P); ~300 DPI (SEARCH glossary); `type` value `default` used by code: OPEN. Size limit, signed URL support, URL expiry, rejection timing: OPEN.

Webhooks and platform:
- [ ] Events: `order_status_updated`, `order_item_status_updated`, `order_item_tracking_code_updated` (SEARCH/3P). Payload has `id` (prefix `os_`), `event`, `orderId`, `orderReferenceId`, `fulfillmentStatus`, `items[]` with `fulfillments[]` (`trackingCode`, `trackingUrl`, `shipmentMethodName`, ...) (SEARCH/3P). Event id uniqueness per delivery vs per change, ordering: OPEN.
- [ ] Retries: 3 attempts, 5 s apart, without 2xx (SEARCH, https://developers.gelato.com/docs/webhooks, 301 to dashboard.gelato.com/docs/webhooks).
- [ ] Authentication: no signature documented in anything read; dashboard offers a custom Authorization header (name + generated key) (3P, Odoo guide). Official statement OPEN.
- [ ] Sandbox (G15): none found; spec lists production hosts only. Test orders: drafts, quote, or "test orders automatically cancelled" via API Portal (SEARCH, https://www.gelato.com/au/order-flow). Whether drafts/test orders are billed: OPEN.
- [ ] Rate limits and error codes (G14): 429 exists, numbers OPEN; error body `{code, message}` with no code list (SPEC).
- [ ] Auth/base URLs: `X-API-KEY` header; hosts `order.gelatoapis.com`, `product.gelatoapis.com`, `shipment.gelatoapis.com`, `ecommerce.gelatoapis.com` (SPEC; the apis.io shipment profile lists the order host for `/v1/shipment-methods`, so confirm).

## 15. Implementation order (by risk and dependency)

0. **Fix adapter divergences found in the review** (quote path v3 to v4; reference search filter; see the review doc). Blocks any real Gelato call.
1. **Confirm the OPEN API facts** (section 14) by reading the official pages in the browser and with draft orders; update `ecommerce-fatos-tecnicos.md`. Blocks 3-7 only in the adapter.
2. Approve schema and owner answers Q1-Q5 (section 13).
3. Provider contract: `capabilities`, optional `taxCents`, `createOrder.mode`, `confirmDraft`, `discardDraft`, `checkAvailability` in interface, fake and Gelato adapter (behind capabilities; tests first).
4. Availability: `pod_variant_availability`, job `pod.availability`, wiring into `shop_catalog/shop_quote/cart` (`item_unavailable`), ERP indicator. Lowest risk, independent of drafts.
5. Per-address shipping: `shop_shipping_quotes`, `shop_checkout_begin` redefinition, checkout UI step, margin gate with real shipping. Critical zone: `ecommerce-integrations` + `financial-auditor` review.
6. Draft lifecycle: states, `pod_send_record(draft)`, `pod_draft_confirm/discard`, `pod.confirm`, notification, cancel path extension, refund exception, webhook mapping. Critical: `ecommerce-integrations`, `data-integrity-auditor`, `code-reviewer`; two-session concurrency tests.
7. Cost reconciliation `pod.reconcile_cost` and tax columns after accountant answers.
8. Update docs: `docs/modulos/pagamentos.md`, `vendas.md`, plan doc §14 where behavior changes; no contradiction left.

Validation to run per step: `npm run typecheck`, `npm run lint`, `npm run check:consistency`, `npm run db:types` after applied migrations; never claim tests passed unless executed.
