# Order awaiting payment: T6 integration review

Verdict: **APPROVE WITH CHANGES.** The TypeScript is sound and money-safe in its own paths, but two gaps outside the handler undermine the Stripe-first guarantee and the alert. Both must be closed before the flag can be enabled anywhere. The flag stays off by default, so nothing is exposed today.

Scope: uncommitted T6 TypeScript compared with design rev 3 (3.3, 3.6, 3.7, 5, T6), `shop-pending-decisions.md` and the T2 to T4 audits. Read-only; no external API called. Contract notes: Stripe expire endpoint `POST /v1/checkout/sessions/{id}/expire` and `expires_at` 30 min to 24 h are as recalled and as encoded in `stripe/endpoints.ts:3,19-20`; I did not re-fetch docs.stripe.com in this pass (mark as `[confirmar]` until the developer does).

## Verified OK

- Stripe first, then DB: `shop-expire.ts:50-53` expires at Stripe, and `mayCloseLocally` only allows closing on Expired or Gone. Complete or Failed leaves the checkout open (`expire-session.ts:47-48`).
- Complete session is never expired: `inspect` runs before `expireSession` (`expire-session.ts:35-36`). If the expire call races a payment, it re-inspects and returns Complete (`:42-43`).
- Idempotency: fixed key `expire:<id>`; creation keeps `snapshot.sessionIdempotencyKey`.
- Metadata: only `checkout_id` (uuid-validated, `requests.ts:92-97`); `client_reference_id` unchanged; `success_url` has no public code (`checkout.functions.ts:107`).
- Flag off behaves as before: filter, `checkoutId` and the late-check path apply only when `orderState === "awaiting_payment"` (`checkout.ts:182-185,207`). `orderState` is nullish in the schema.
- Clamp: 1435 min ceiling from `now`; DB expiry is also capped at 1435 (`begin.sql:457`), so Stripe expiry is never later than the DB expiry.
- cap_reached and begin exceptions: the `begin ... exception when CR001` block (`begin.sql:395-455`) encloses the supersede loop, so the DB rolls back and no stale ids are orphaned. `awaiting_limit` rolls back the whole transaction.
- Secrets/logs: only `errorLabel` (name:code) is logged.
- Flag switch: boolean-only patch (`schemas.ts`, SQL `jsonb_typeof` check), `Action.Shop.Manage` gate, key allow-list, default false.
- Webhook handlers untouched (pay first, produce later preserved). No suspicious or out-of-scope code found.

## High

**H1. The hourly `shop.purge` step `checkouts_expire` still closes checkouts in the DB with no Stripe check and no grace.**
Evidence: `handlers.ts:112-116` calls `shop_checkouts_expire_due` (`20270105000100:379-404`). It filters only `state in (created, awaiting_payment)`, `expires_at <= now()` and no `processing` session. Design 3.6 says "stays as hourly backstop".
Risk: a session paid just before expiry whose webhook is late is still `open` in the DB, so this sweep expires the checkout and order. The settle then lands on an expired checkout and goes to manual review plus refund. This defeats the 15-minute grace and the "paid-but-unsettled never expired in DB" rule.
Fix: new migration so `shop_checkouts_expire_due` applies `expires_at <= now() - 75 min` (or only touches checkouts with no session and no `external_id`), or drop the step from `createShopPurgeHandler`.
Test: handlers test asserting the step is gone or uses the grace. SQL test: an `open` session with `expires_at` 20 min ago is not closed by `expire_due`.

**H2. `shop.expire` is never enqueued.**
Evidence: `rg "shop.expire"` finds no migration or cron; only the handler registration (`handlers.ts:57,174`). T6 requires the 10-minute enqueue and the scheduler for `/api/jobs/tick`.
Risk: the handler and the stale alert never run. With H1 only the hourly DB-only sweep acts. The flag switch warning text claims a scheduler exists.
Fix: migration with `cron.schedule('shop-expire', '*/10 * * * *', jobs_enqueue('shop.expire', 'shop.expire:' || bucket))` and the external scheduler (option A), both before the flag can be enabled.
Test: SQL test that the cron entry and dedupe key exist; runbook check.

## Medium

**M1. Resume trusts the renewed snapshot.** `checkout-resume.ts:73-79` opens a session from `renewSession` output without `snapshotIsConsistent`, an `awaiting_payment` check, or comparing lines, total and currency with the original snapshot. The "never edits lines/totals" rule is not enforced in TS. Fix: reject unless `renewed.totalCents`, `currency` and `lines` equal the original and `snapshotIsConsistent` holds. Test: renewSession returning a different total gives unavailable and no `createCheckoutSession`.

**M2. Superseded sessions are not retried.** `expireStale` (`checkout.ts:169-175`) only logs Failed or Complete. If begin commits but the response or Stripe call fails, the old checkout is already `expired` in the DB, so `shop.expire` never selects it (`candidates` takes only created/awaiting). The old Stripe session may stay payable until its own expiry. Payment would land in manual review. Fix: accept (document) or let `shop.expire` also scan sessions of expired checkouts with `external_id` still open (cheap query on `payment_sessions`). Test: begin returns stale ids, Stripe 500, then a later sweep expires them.

**M3. Handler budget.** `SHOP_EXPIRE_LIMIT = 100` with up to 2 sequential Stripe calls each, against `handlerTimeoutMs` 15 s (`runner.ts`). A backlog aborts mid-batch and retries (rows are idempotent, so safe) but can reach dead and raise false alerts. Fix: limit about 20 or a time check. Test: abort mid-batch leaves the remaining rows untouched.

## Low

- L1. `external_id` null candidates close as Gone (`shop-expire.ts:29-30`). Safe only because the Stripe session `expires_at` equals the DB expiry and is past by the 15-minute grace. Add a comment-free constant or test pinning that assumption.
- L2. Stale alert runs only after a clean first loop (`:60-72`); one persistent Failed row hides the stale alert. The first throw is itself an alert, so acceptable.
- L3. Stale alert via thrown error depends on retries reaching `dead`; confirm the dead-job notification exists (not found in `shared/jobs` by quick search).
- L4. `openCheckoutSession` checks the 30-minute minimum with `deps.now()` while the gateway re-checks with its own clock; an edge of a few ms near exactly 30 min yields a gateway invalid error instead of the late message.
- L5. Flag warning text in `customer-switches-card.tsx` states preconditions the system does not verify (H2); keep as manual checklist.

## Recommended regression tests

1. SQL: `shop_checkouts_expire_due` does not close a checkout with an open session inside the grace window (H1).
2. Resume: renewed snapshot with a changed total is refused (M1).
3. Handler: more than N candidates with an aborted signal does not mark unprocessed rows (M3).
4. Existing tests already cover Stripe 404, Complete skip, race to Complete, Stripe 500 keeps the order open, and the stale alert.
