# Gelato integration review

Date: 2026-12-02. Reviewer: `ecommerce-integrations`. Scope: `docs/espacos/gelato-integration.md` and the implemented adapter (`src/lib/shared/pod/gelato`, `src/lib/erp/pod`, Gelato webhook, `pod_events`, `pod_send_gate`, `pod_orders`). No Gelato or Stripe endpoint was called; no `.env*` read.

## Verdict: Blocked for any real Gelato call (send, quote refresh, resend)

Two adapter divergences can cause a duplicate production order or a dead quote path, and the official docs could not be read directly. Fix the adapter items B1 and H1 and re-check the OPEN items in the browser before the first sandbox/draft pass.

## Evidence limits (read first)

- `https://dashboard.gelato.com/docs/*` and `https://developers.gelato.com/docs/*` (301 to dashboard) return **HTTP 403** to automated fetch (WebFetch and curl). **No official page was read directly.** Nothing below is "verified on the official page".
- Tags: **SPEC** = OpenAPI mirrored by apis.io (https://artifacts.apis.io/gelato/openapi/gelato-orders-api-openapi.yml, https://artifacts.apis.io/gelato/openapi/gelato-product-catalog-api-openapi.yml; secondary copy, thin: no quote response schema, no status enum, no cost fields). **SEARCH** = official page as summarized by a web-search result. **3P** = third-party article/connector. **OPEN** = unknown.
- The owner has the docs open: tick every SPEC/SEARCH row there; answer every OPEN row there.

## Contrato verificado

| Topic | Fact | Tag / URL |
|---|---|---|
| Auth, hosts | `X-API-KEY` header; `order.gelatoapis.com`, `product.gelatoapis.com`, `shipment.gelatoapis.com`, `ecommerce.gelatoapis.com` | SPEC |
| Quote | `POST /v4/orders:quote`; required `orderReferenceId`, `customerReferenceId`, `recipient`, `products`; optional `currency`; `allowMultipleQuotes`; response `quotes[]` with `fulfillmentCountry`, `shipmentMethods[]`, `products[]` | SPEC; SEARCH https://dashboard.gelato.com/docs/orders/v4/quote/ |
| Quote tax / validity | No tax, fee or validity field in any source | OPEN |
| Create | `POST /v4/orders`; required `orderReferenceId`, `customerReferenceId`, `items`, `shippingAddress`; `orderType` `order` (default) or `draft`; `currency`, `shipmentMethodUid` optional | SPEC |
| Draft to order | `PATCH /v4/orders/{orderId}` body `{"orderType":"order"}`, drafts only | SPEC |
| Get / search / cancel | `GET /v4/orders/{orderId}`, `POST /v4/orders:search`, `POST /v4/orders/{orderId}:cancel` (before production) | SPEC |
| Search filters | `channels, countries, currencies, financialStatuses, fulfillmentStatuses, orderTypes, startDate, endDate, limit, offset`; no reference filter listed | SPEC |
| Product | `GET product.gelatoapis.com/v3/products/{productUid}` with `supportedCountries`, `notSupportedCountries`, `isStockable`, `isPrintable` | SPEC |
| Stock | `POST product.gelatoapis.com/v3/stock/region-availability`, 1 to 250 UIDs, per-region status | SEARCH https://developers.gelato.com/docs/products/stock/region-availability/ |
| v3 to v4 | v4 replaced `fileUrl` with `files` (multiple raster files) | SEARCH https://developers.gelato.com/docs/orders/migrationGuides/ |
| Webhook events | `order_status_updated`, `order_item_status_updated`, `order_item_tracking_code_updated`; payload `id` with `os_` prefix | SEARCH https://dashboard.gelato.com/docs/webhooks/ ; 3P |
| Webhook retries | 3 attempts, 5 s apart, without 2xx | SEARCH same page |
| Webhook auth | No signature found. Dashboard has a custom Authorization header (name + generated key) | 3P https://www.odoo.com/documentation/18.0/applications/sales/sales/gelato.html |
| Files | PDF/PNG/TIFF/SVG/JPEG, PDF/X, publicly downloadable URL; ~300 DPI | 3P https://designyff.com/blog/gelato-api-nextjs-print-on-demand/ ; SEARCH https://www.gelato.com/glossary/print-file |
| Sandbox | None found; test via drafts, quote, auto-cancelled test orders | 3P / SEARCH https://www.gelato.com/au/order-flow |
| Duplicate reference | No idempotency key on create | 3P (designyff); behavior OPEN |

Still OPEN: quote validity and tax; draft expiry/delete/billing/revalidation; duplicate `orderReferenceId` behavior; whether search includes canceled and drafts and by which field; status enum (`in_production`, `on_hold`, `draft`, `uploading`, `not_connected` seen only in 3P/v2); cancel window; cost fields and invoice API; `currency` meaning; reference id limits; file `type` values, size, signed URL, expiry, rejection timing; webhook event-id semantics, ordering, official auth; rate-limit numbers; whether test orders and drafts are billed; product UID format; split-order behavior.

## Bloqueadores

**B1. Search by reference may not filter, so "not found" can be a false negative (duplicate order).**
Evidence: `gelato-provider.server.ts:148` posts `{ orderReferenceIds: [referenceId], limit: 2 }` to `/v4/orders:search`; the spec lists no such filter (SPEC). If the unknown field is ignored, Gelato returns recent unrelated orders, the client-side filter (`:152`) finds no match and returns `null`. `resend.ts` and the `pod.resume` miss counter treat `null` as proof that nothing exists; `pod_resend_prepare` accepts "searched, outcome none".
Risk: a second paid-for production order for the same payment after an `unknown_outcome`.
Fix: confirm the real filter field in the Search page (GelatoConnect help uses singular `orderReferenceId`, a different product). Until confirmed, never treat `null` as "none" for resend: also page through `GET`/search by date window, or require `getOrder` by known id; keep `-R{n}` resend manual and blocked. Add a contract test with a recorded real response. Confirm search includes `draft` and `canceled` (use `orderTypes`/`fulfillmentStatuses` filters explicitly).

## Alta

**H1. Quote path is v3, spec is v4.** `endpoints.ts:4` `GELATO_QUOTE_PATH = "/v3/orders:quote"` on the order host; spec: `/v4/orders:quote` (SPEC). Risk: 404 -> `not_found`, quote refresh never succeeds, markets never ready (fails closed, no money loss, but no sale). Fix: change the constant, re-check the request body (v4 uses `files` not `fileUrl`) and response mapping against a real draft/quote response.

**H2. Quote recipient is incomplete.** `mapping.ts:30` sends only `country` and `postCode`; a 3P guide says a complete recipient (name, address, city, post code, e-mail) is required, and prices may depend on it. Risk: 4xx on every quote, or country-level price that differs from the real order cost (margin gate on wrong data). Fix: confirm, then send a full recipient for per-address quotes; keep the placeholder recipient only if the docs allow it.

**H3. Webhook authenticity is a shared secret only; bodies drive state and revenue.** `verifier.ts` compares header `x-gelato-webhook-secret`; this matches what the Gelato dashboard supports (custom header name + key, 3P) but gives no body integrity or replay protection. `pod_event_process` (migration `20270124000100`, line ~244-256) advances state from the body status; no `getOrder` confirmation exists in the webhook path (only `send.ts`, `resend.ts`, `cancel.ts` call the provider). `pod_status_map.confirmed` is never read by the processor. L47 recognizes revenue at delivery, so a forged `delivered` event is financial. Fix: set the header name in the Gelato dashboard to match; rotate the secret; for `shipped`/`delivered`/`canceled`/`failed` events confirm with `getOrder(external_id)` before applying (the doc's own G11 mitigation); gate on `confirmed = true` or document why not.

**H4. Split orders break reference lookup.** One order may become several connected orders sharing `orderReferenceId` (3P, `connectedOrderIds`). `findOrderByReference` throws `UnexpectedResponse` on more than one match (`:153`); `pod_orders` holds a single `external_id`. Risk: stuck attempts, shipments/tracking from the second order dropped. Fix: confirm with Gelato; model connected ids or at least open an exception instead of looping.

## Média

**M1. Status vocabulary is provisional.** `PodOrderStatus` and `pod_status_map` seed (`created, passed, printed, shipped, delivered, failed, canceled`) are `confirmed=false`. Sources also show `in_production`, `on_hold`, `draft`, `uploading`, `not_connected`. An unmapped status is stored as `ignored/unknown_status` (terminal per L58): safe but noisy, and `on_hold`/`failed` signals could be missed. Fix: confirm the enum, add map rows by migration, route `on_hold` to an exception.

**M2. Webhook shape.** Normalizer reads `event`, `orderId`, `orderReferenceId`, `fulfillmentStatus`, `id`, nested `items[].fulfillments[]`. 3P/SEARCH agree on the event names and `id`; item events carry item-level status: correctly ignored (SQL only accepts `order_status_updated` and `order_item_tracking_code_updated`). Confirm that `order_item_tracking_code_updated` carries `trackingCode` where `trackingOf` looks, and event-id uniqueness per delivery (retries) vs per change (dedupe could drop a legitimate repeat). OPEN.

**M3. Draft not implemented; the manual `pod.send` queue is the only owner gate.** Acceptable as fallback B. The draft design needs: enum `draft` handling, PATCH idempotency, confirmed billing semantics. Do not build until OPEN items answered.

**M4. File type and URL.** `POD_PRINT_FILE_TYPE = "default"` (`send-types.ts:54`) and 6 h signed URLs are unconfirmed. If Gelato needs a public URL (3P), signed R2 URLs usually work but fetch timing/redirect handling is OPEN; a rejected file surfaces as a failed order only after Gelato fetches it.

**M5. No Gelato sandbox.** Plans that gate on a "Gelato sandbox pass" (L44 note) cannot be met as written. Use `orderType: "draft"` and the quote endpoint only; whether drafts are billed is OPEN. Treat the first real order as production money.

**M6. Cost and invoice.** The order spec has no price/tax/fee fields and no invoice API was found: `billed_cents` has no confirmed source. Plan `pod.reconcile_cost` only after the Gelato dashboard/invoice export is inspected.

## Baixa

- L1. `GELATO_QUOTE_TTL_MS` (15 min) is an internal assumption; label it so and keep the snapshot shorter than Stripe session.
- L2. `GELATO_ORDER_TYPE` is a constant `"order"`; a later `draft` mode should be a parameter of `createOrder`, not a second constant.
- L3. Reference regex (`mapping.ts:125`) is stricter than any documented limit: fine, keep.
- L4. `buildQuoteRequest` sends `orderReferenceId: "quote"` for every quote; harmless if quotes are not stored by reference, confirm.
- L5. Webhook route accepts all methods and answers 405 for non-POST: fine.
- L6. `GelatoConfig` has no environment check (no sandbox): keep `APP_ENV` only for the webhook livemode default.

## Verified as consistent with the spec

Create path/host (`POST https://order.gelatoapis.com/v4/orders`), get (`/v4/orders/{orderId}`), search path, cancel path (`:cancel`), `X-API-KEY`, product path/host (`/v3/products/{uid}` on product host), required create fields (`orderReferenceId`, `customerReferenceId`, `items`, `shippingAddress`), `orderType: "order"`, `files[{type,url}]`. `createOrder` never retried and `unknown_outcome` on any non-definite failure is the right posture given no documented idempotency key. Deterministic `reference_id`, write-ahead `calling`, unique reference and active-attempt index, and pay-first gate (`pod_send_gate`, hard blockers on trigger) are independent of Gelato behavior and stand.

## Perguntas em aberto (owner, in the docs open in the browser)

1. Search page: which body field filters by `orderReferenceId`? Are drafts and canceled orders included by default? (B1)
2. Quote page: response schema, tax, validity, required recipient fields; is `/v3/orders:quote` still live? (H1, H2)
3. Create page: duplicate `orderReferenceId` behavior; `files[].type` values; file size/DPI; does creation validate files synchronously? (G5, G7, G19)
4. Draft: expiry, delete, billed or not, who confirms in the dashboard, PATCH idempotency. (Q1, M3)
5. Webhooks page: auth options, event id semantics, retries vs duplicates, ordering, status list. (H3, M1, M2)
6. Is there a sandbox or test key? Are test/draft orders charged? Rate limits?
7. Where does the order cost (items, shipping, tax, fee) appear: order response, invoice export, dashboard only? (M6)
8. Product decisions already tracked in `gelato-integration.md` section 13 and plan section 11 remain open (shipping policy, VAT/OSS, markets, retention).

## Testes recomendados

- Contract tests with recorded Gelato JSON (quote v4, create, get, search, webhook samples) once captured from a draft/quote call; no live calls in CI.
- `findOrderByReference`: filter ignored (response with unrelated orders) must never yield "none" for resend; response with two orders for one reference; draft and canceled included.
- `createOrder` timeout then reference search finds the order: exactly one `pod_orders` external id, no second create.
- Duplicate webhook (same `id`), same event re-sent after 5 s retry, out-of-order (`delivered` before `shipped`, `printed` after `shipped`), unknown status, unknown event type, missing/wrong secret header, forged `delivered` with real order only `printed` (must not apply once `getOrder` confirmation exists).
- Quote: v4 path, currency mismatch in shipment method, missing `shipmentMethodUid`, 429 stops batch, full vs partial recipient.
- Gate: no `createOrder` before payment, refund between claim and call, dispute, art not approved, `pod.submit` double run and two-session claim race (SQL, two psql sessions).
- Draft (when built): PATCH twice, refund before confirm, confirm outcome unknown resolved by `getOrder`.
