# S9 aggregate analytics: critical-zone review

Read-only review of the working tree. Nothing was executed (no DB, no tests). Platform claims about Cloudflare/Nitro `waitUntil` are **[confirmar]**: not verified against official docs here, and no `waitUntil` usage exists in `src` (grep empty).

**Verdict: Pronto com ajustes. One blocking finding (B1, webhook latency). The rest is non-blocking.**

## Blocking

### B1. Awaited analytics call on the Stripe webhook response path
- `src/lib/erp/payments/gateway/webhook/ingest.ts` (last lines of `ingestStripeWebhook`): `await countPaidSession(deps.rpc, processed)` runs before the 2xx is returned. `countSafely` (`src/lib/shared/jobs/analytics-count.ts:26-45`) caps it at `ANALYTICS_BUDGET_MS = 1500`.
- Risk: `.claude/CLAUDE.md` section 4 says "responder 2xx rápido". The truth of payment is already committed by `GatewayEventProcess` (and `expireSiblingSessions` already adds a Stripe call). A degraded Supabase adds up to 1.5 s of pure telemetry latency to every settled-payment delivery. The Stripe timeout/retry threshold is **[confirmar]** in docs.stripe.com. Retries are safe (state is already `processed`, so `AlreadyHandled`), but they are noise and make the platform look unhealthy. A non-critical metric must not sit on a critical response path.
- Recommended fix (in order of safety):
  1. **Best: remove the webhook hook.** Derive `paid` from data that is already authoritative. Either count settled checkouts in a job step (`shop.purge` or a small rollup job reading `shop_checkouts`/`payments` by `paid_at` day and market), or compute `paid` in `shop_analytics_report` and `ops_panel_conversion` from the checkouts already marked paid. This removes both the latency and the undercount in B1/M1, and needs no platform API. It needs a `paid_at`-style column to exist **[confirmar]**.
  2. **If the live hook stays: schedule it after the response with the platform primitive.** On Cloudflare Workers that is `ExecutionContext.waitUntil(promise)`, reached in Nitro/h3 as `event.waitUntil(...)` or `event.context.cloudflare.context.waitUntil(...)` **[confirmar for this TanStack Start + Nitro version]**. Change `IngestDeps` to take `defer: (p: Promise<unknown>) => void`; the route passes `waitUntil`. In tests and when no `waitUntil` exists, fall back to awaiting with a **short** budget (about 250 ms), never to a bare `void promise`. On Workers an unawaited promise without `waitUntil` can be cancelled when the response is sent, so the count is silently lost.
  3. Minimum if neither is possible: lower the webhook budget to 250-300 ms. This is still on the path, so it is a mitigation, not a fix.
- Do not move the count into `gateway_event_process` or `shop_checkout_settle` (critical SQL, same-transaction coupling, widens blast radius).

## Non-blocking, ranked

### M1. Paid is skipped when `expireSiblingSessions` throws (undercount)
`ingest.ts`: `processed = outcome` is set, then `await expireSiblingSessions(...)` is inside the same `try`. If the Stripe sibling expiry throws, the `catch` returns `ProcessingFailed` before `countPaidSession` runs. The event is already `processed` in SQL, so a Stripe retry returns `AlreadyHandled` and the count is lost for good. Undercounting skews the conversion rate downward exactly when Stripe's API is flaky. Fix: take the count out of this control flow (B1 option 1 or 2 fixes it too), or call it before sibling expiry.

### M2. Latency also added to user paths
- `checkout.ts`, `notifyStarted` after `attach`: up to 1.5 s before the redirect URL is returned.
- `cart.functions.ts` `addToCart`: `await countAddToBag` adds up to 1.5 s to the add-to-bag response.
- Failure isolation is correct, but the budget is too generous for UX. Use `waitUntil`, or lower the budget to about 300 ms. `startCheckout` already has the session URL by then, so a deferred count loses nothing.

### M3. Untested hook paths
`src/lib/shared/jobs/analytics-count.test.ts` covers `countSafely`, `settledSessionOf` and `countPaidSession` branches only. No test for:
- `countAddToBag` (`src/lib/site/shop/analytics.server.ts`): not-ok result, missing product, variant not in cart, uses server `productId`, never throws.
- `notifyStarted` / `onCheckoutStarted` in `runCheckout`: not called on replay, not called on gateway failure, a throwing hook does not change the outcome.
- `ingestStripeWebhook` wiring: replay and review outcomes do not count; a throwing/hanging rpc still returns 200.
- The "rejection after the timeout" case: the test only checks the hang. Add a rpc that rejects after the budget and assert no unhandled rejection.
- Postgres behaviour (idempotent upsert, `count_paid` on a non-paid checkout) is only string-checked in `analytics-migration.test.ts`.

### M4. Scope creep in `jobs/handlers.ts`, outside S9
The diff also changes: purge failure semantics (steps now continue and throw at the end), the support storage source, the refund-execute import path, and `createEmailHandlers({ sender: createEmailSender(...) })` replacing `createNotConfiguredEmailSender()`. The email sender swap changes live behaviour in a payments job file. It needs its own review and should not ride on an analytics slice. The analytics step itself (`["analytics", batchedPurge(ServiceRpc.ShopAnalyticsPurge, ...)]`) is correct, and `handlers.test.ts:111` covers it.

### L1. Retention is hard-coded
`shop_analytics_purge` fixes 13 months. Plan A9 says "owner-set retention". Confirm with the owner or move it to a setting.

### L2. No DB-level dedupe on paid or begin
`shop_analytics_count*` is `total + 1` with no key. Exactly-once relies on the caller (`checkout_settled`, `!replayed`). That is acceptable: a dedupe key would need a per-order identifier, which violates the privacy rule. Document it as accepted, with the undercount direction (see M1).

### L3. In-flight cutover and clamp
`paid_counted` can exceed `checkouts` in the first window after deploy, because checkouts begun before the migration are paid after it. `conversionBpsOf` clamps to 10000 (`ops-panels.test.ts:16`), so there is no wrong output, but footnote it.

### L4. Small-cell re-identification
Day + country + language + product with counts of 1 on a small shop can be linked to a known order by timing. Low risk. Consider suppressing cells below a threshold in `shop_analytics_report`.

## Checks answered

1. **Failure isolation: OK.** `countSafely` wraps `rpc` in try/catch inside an async IIFE and only logs a fixed tag. The racing promise never rejects, so a rejection after the timeout is already caught (no unhandled rejection) and the timer is cleared. `notifyStarted` adds a second try/catch. `countAddToBag` has no outer try, but its pre-work is pure property access and the rpc is inside `countSafely`; a `logError` throw is the only theoretical path. Cost is latency (B1, M2), not exceptions.
2. **Latency: see B1 and M2.**
3. **Paid truth: OK.** Counted only when `settledSessionOf` sees `result: "checkout_settled"` with a uuid `session_id`. The SQL emits `checkout_replayed` for a replay (`20270107000100_shop_checkout_events.sql:164`) and `checkout_review`/`unattached` otherwise, so none are counted. `shop_analytics_count_paid` re-checks `c.state = 'paid'` and reads market and locale from the DB. Amount and currency are never read or accepted. The only gap is M1 (undercount).
4. **checkout_begin: OK.** Counted after a successful `attach` and only when `!snapshot.replayed`. The settled-state early return and every failure return precede it. Inputs, price, shipping and tax are untouched; the `CheckoutDeps` change is an optional callback. Market and locale come from `shop_checkouts`.
5. **add_to_bag: OK.** The product id comes from `result.cart.items.find(variantId).productId` (server cart result). The browser supplies only `marketId`/`variantId`, which the cart RPC already validated; `shop_analytics_count` additionally checks the market exists and nulls an unknown product. Repeat clicks count repeat adds (event semantics).
6. **Privacy: OK.** The table has day/event/country/product/language/total and nothing else. No cookie, IP or per-user data is read by the new code. Rate-limit keys `cart:new|tok|ip` are unchanged in `cart-core.server.ts:85,102,119`, with the same limits. RLS is on with all grants revoked, including from `service_role`. All writers are service-only definer functions with `search_path` pinned.
7. **Purge, upsert, CHECK: OK.** The upsert target matches the expression unique index. The event is allowlisted by both the CHECK and the function. Country and language are CHECK-constrained. Purge is batched (1-5000; the handler uses 1000), runs inside the existing `shop.purge` job, and an unknown event raises `analytics_invalid`. Minor: the purge subselect has no `skip locked`, which is harmless for a single job.
8. **`ops_panel_conversion` redefinition: OK.** It is `create or replace`, so the signature `(int)` and the existing grants (revoke public/anon/service_role, grant authenticated, `20270123000100_ops_panels.sql:262,266`) are preserved. The guard (`shop.view` and `pod.view`), `ops_panel_invalid` validation, the `visitors` and `paid_orders` columns and their sources are identical to the previous definition. The diff is additive: `checkouts` and `paid_counted` columns, plus a country union branch from the analytics table. The TS side (`ops-panels-types.ts:39-41,96-100`, `order-ops-panels.tsx:159`) consumes the new fields. The H1 fix works: the rate is now `paid_counted / checkouts`, from one source and one population, with `visitors` kept as informational only. See L3.
9. **Untested:** see M3.

## Test scenarios to add
- Duplicate Stripe delivery and a second settling event for the same checkout: `paid` +1 total.
- `expireSiblingSessions` throws: `paid` is still counted (after the M1 fix).
- Analytics rpc hangs, and rejects after the budget: webhook returns 200 within the cap with no unhandled rejection.
- `checkout_begin`: idempotent retry with the same attempt id counts once; gateway failure counts zero.
- `add_to_bag` with a rejected cart result, and with a variant missing from the returned cart: no count, no throw.
- SQL: `count_paid` on a non-paid checkout returns without writing; unknown market raises `analytics_invalid`; purge keeps rows inside 13 months.

## S9b resolution

Decision (owner-delegated, safest option): no analytics on critical or user-facing paths except a short add-to-bag counter; checkouts started and paid come from `shop_checkouts`.

| Finding | Resolution |
|---|---|
| B1 webhook latency | Removed. `ingest.ts` has no analytics call and no import (remaining diff in that file is from another slice) |
| M1 paid skipped when sibling expiry throws | Moot: no paid counter. Paid is read from the checkout state |
| M2 latency on user paths | `checkout_begin` hook removed (`checkout.ts`, `checkout.functions.ts` restored to HEAD). `add_to_bag` budget lowered from 1500 to 300 ms and the hook is fully isolated (try/catch around the work, late rejection swallowed) |
| M3 untested hooks | Added `analytics.server.test.ts` (counts server product id, no count on failed result/missing variant, never throws, 300 ms budget, late rejection) and updated `analytics-count.test.ts`. Webhook and checkout hook tests are no longer needed (hooks removed) |
| M4 handlers.ts scope creep | Not touched in S9b. The analytics purge step is kept; the other handlers.ts changes still need their own review |
| L2 no dedupe | Moot for paid and started. add_to_bag stays an event counter by design |
| L3 cutover, paid > begin | Moot for the cohort. Removed the 100% caps; a visible flag shows if paid > started |
| Integrity F1 paid undercount | Fixed: paid is the cohort state, no webhook/sweep/reprocess/crash path can lose it |
| F2 window and population | Fixed: whole UTC days for every column; checkouts and paid are one cohort. visitors and paid_orders stay informational and are explained in the note |
| F3 pre-counter history | Started and paid have full history. Only add_to_bag has a start date, shown in the panel |
| F4 400 days vs 13 months | The report rejects a start older than the 13-month retention; the doc is updated |
| Abandoned includes open checkouts | Labelled in both panels |

Removed SQL: `shop_analytics_count_checkout_begin`, `shop_analytics_count_paid`, their ServiceRpc entries and tests. The CHECK and function allowlist now hold `product_view` and `add_to_bag` only (the report still returns derived `checkout_begin` and `paid`). Edited the unapplied migration directly.

Open: the migration is still unapplied and untested against a database (the SQL cohort queries are only string-checked); L1 (retention hard-coded at 13 months) and L4 (small cells) remain; `shop_checkouts` has no index on `created_at`, which is fine at current volume.

