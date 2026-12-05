# Gelato S4 review: webhook confirmation before side effects

Scope: working tree, migration `20270202002400_pod_webhook_confirm.sql`, `src/lib/erp/pod/webhook/*`, `events.ts`, `events.functions.ts`, `routes/api/webhooks/gelato.ts`, `shared/pod/*`. Read-only review. Nothing was executed (no DB, no tests, no Gelato calls). Gelato docs returned 403 (`dashboard.gelato.com/docs/orders/order_status/`), so every provider fact stays `[confirmar]`.

## Verdict

**Approved with changes. No blocking finding in the production path.** The gate is in SQL, fails closed, uses the stored external id and cannot be bypassed by a forged body. Blocking before the migration is applied or merged: the SQL test suites are stale (H1).

## Verified (evidence)

- Gate is in `pod_event_apply` (migration 224-242), after the dead/superseded/mismatch checks and before tracking and state writes. Missing, stale (>15 min), other-id, unknown-state and unmet-claim answers all return `retry` with no state change.
- Claim rule matches the spec: `pod_event_claim_met` (64-72) ranks shipped/delivered by `>=`, failed/canceled by equality; unknown or null confirmed state is false. A forged `delivered` for an order the provider reports `printed` (rank 3 < 5) is never applied.
- Confirmation uses the stored id: `pod_event_confirm_target` (74-102) returns `pod_orders.external_id`; `confirm.ts:36` calls `getOrder(target.external_id)`; `confirm.ts:37-40` also requires response id and reference to equal the stored values; apply re-checks `confirmed_external_id = p.external_id` (229).
- Diff of the new `pod_event_apply` against the 20270129000100 body (mechanical `diff`): only additions (2 constants, 3 variables, gate block, `on_hold` branch). Every earlier behaviour is preserved.
- Concurrency: `pod_event_confirm` and `pod_event_process` both lock the event row (`for update`); confirm during `processing` waits then no-ops unless the event is `failed`/`received`; lock order (event, then order/pod_order) matches the existing path, no new deadlock. A late confirm after timeout is harmless (fail-closed, next sweep re-confirms). Replay of a processed event is unchanged (`pod_event_process` returns `replayed`).
- Retry exhaustion: `pod_events_due` caps at `attempts < 20`; alert sweep fires at `attempts >= 5` (`POD_EVENT_ALERT_ATTEMPTS`, window 30 days). Backoff reaches about 14 h before exhaustion; manual reprocess (`events.ts`) confirms first.
- Webhook response: all paths return an empty body; confirm failures return 200 `processing_failed` internally; logs carry only event uuid and `error.name` (`confirm.ts:68,72,76-81`). Provider id goes through `encodeURIComponent` in the path (`gelato-provider.server.ts:121`) and comes from the DB, not the request; the API key is read server-side only (`confirm-provider.server.ts`).
- New map rows are consistent with forward-only rules: `on_hold` is not in `c_ranks`, so `v_progress` is false and no state moves; `in_production`->accepted, `draft`/`uploading`->submitted never exceed rank of an existing attempt, `cancel_requested>accepted` is still blocked (apply 309-310). No pay-first bypass: apply only touches existing `pod_orders`.
- Grants: confirm functions service_role only; helpers and `pod_event_apply` revoked from all. `pod_events` still has no table grant for service_role; the guard trigger keeps payload and identity frozen.

## Findings

### High

**H1. SQL tests are stale and will fail.** `supabase/tests/L56.sql:387-391` expects 7 map rows (now 11). L56, L58 (`:77` helper) and L62 (`:233` `delivered` event processed without confirmation, expects `delivered`) process shipped/delivered/canceled/failed events with no `pod_event_confirm`; they now return `retry`. Fix: update counts; add a helper that calls `pod_event_confirm` before `pod_event_process`; add new cases (below). Not run by me.

### Medium

**M1. Partial shipments may never confirm.** Confirmation reads an order-level state (`mapOrder`, `mapping.ts:143`: `fulfillmentStatus ?? status`). If Gelato keeps the order `printed`/`in_production` while one item already shipped, a tracking event (claim `shipped`) retries to exhaustion (about 14 h), then needs manual reprocess. Fail-closed, but customer tracking is delayed. Confirm in the portal whether order-level status moves to shipped on first shipment, or whether item-level state is needed.

**M2. `draft`/`uploading` open a misleading exception on dead attempts.** They map to rank 1, so `v_progress` is true (apply 198), which opens `provider_order_exists` ("Gelato has or produced this order") on failed/canceled/superseded attempts (apply 204-206, 216-221, 269-273). A draft is not production. Fix: exclude non-advancing map rows from `v_progress` (for example by a `pod_status_map` flag) or use a separate note.

**M3. Inline confirmation can hold the webhook response up to 4 s** (`types.ts:75`, `ingest.ts:84`, `handler.ts:58-65`), plus the process RPC. The Gelato webhook timeout is unknown `[confirmar]`. If it is shorter, Gelato will redeliver (safe: duplicates are idempotent) but each redelivery of a `failed` event triggers another `getOrder` (ingest does not skip confirm when `process` would defer). Consider lowering to about 2 s or confirming only in the sweep.

### Low

- **L1.** Event with status `failed`/`canceled` plus tracking gets claims `[failed, shipped]` (migration 54-60), which can never both be met, so it retries to exhaustion. Unlikely payload; make `shipped` not additive when the status claim is failed/canceled.
- **L2.** Unconfirmed paths that open only an exception (`provider_order_exists` at 204-206 and 216-221, `on_hold` at 297-304) act on the body alone. No state change, only alert noise from a holder of the shared secret. Acceptable; state it in the doc.
- **L3.** `pod_event_confirm` does not check that `p_external_id` equals the stored one (apply does, 229). Defence in depth only, service_role is trusted.
- **L4.** The `getOrder` path uses `encodeURIComponent`, which does not encode `.`; an id of `..` would alter the path. The id is provider-issued and stored, so risk is theoretical. Optionally validate `^[A-Za-z0-9_-]+$` before the request.
- **L5.** Sweep (`sweep.ts:35`) runs `getOrder` serially for up to 20 events with no per-call cap beyond the provider's 10 s plus retries; the job abort signal bounds it. Keep an eye on job duration.
- **L6.** Missing `GELATO_API_KEY` makes every side-effect event `not_configured` and retry silently until the failed-attempts alert at 5. Fail-closed is right; consider a config check at deploy.
- **L7.** Two concurrent confirmations can overwrite a newer answer with an older one; both are real provider states within 15 min, so the effect is a retry at worst.

## Tests to add

- SQL: forged `delivered` with confirmed `printed` stays `failed/confirmation_mismatch`, attempt unchanged; confirmation older than 15 min; confirmed id differing from stored id; confirmed `unknown` status; claim `shipped` with confirmed `delivered` applies; `canceled` with confirmed `failed` retries; `on_hold` opens `pod_provider_on_hold`, no state change, second `on_hold` appends; `draft` after `printed` changes nothing; event with `failed` + tracking (L1); 20 attempts then excluded from `pod_events_due`; two sessions confirm vs process; map has 11 rows.
- TS: slow provider (timeout) leaves webhook 200 and no confirmation; reprocess confirms before calling `pod_event_reprocess`.

## Confirm in the Gelato portal (`[confirmar]`)

1. Full order-level status list and exact strings (`created`, `passed`, `in_production`, `printed`, `shipped`, `delivered`, `failed`, `canceled`, `on_hold`, `draft`, `uploading`, `not_connected`?) and whether `getOrder` returns `fulfillmentStatus` or `status` (G10).
2. Whether order status turns `shipped` on first partial shipment, and item-level states (M1).
3. Whether the tracking-code event can arrive before the order is `shipped` (it would retry until it is).
4. Webhook delivery timeout and retry schedule (M3), and whether `on_hold` can be sent as an event.
5. Webhook custom header name and secret match `x-gelato-webhook-secret` (H3 of the integration review stays: shared secret only, no body signature).

## S4b resolution

Migration `20270202002400` edited in place (unapplied); no new migration. SQL tests were edited, not run (no local DB).

- **H1 fixed.** `supabase/tests/L56.sql`, `L58.sql`, `L62.sql`: map count 11, `pg_temp.confirm`/`cprocess` helpers (L56, L58) and `pod_event_confirm` before delivered in L62. New L56 cases: forged delivered for printed, unconfirmed, stale (20 min), other external id, unknown confirmed state, `fresh` flag, on_hold (opens exception, no state change, second appends), tracking-only unconfirmed/below printed/printed-or-higher, failed+tracking, draft/uploading on dead attempts.
- **M1 fixed (flagged).** Tracking-only events claim `tracking`, met by confirmed printed or higher with the stored id. `[confirmar G10]` stays: whether order-level status moves on first partial shipment.
- **M2 fixed.** `draft`/`uploading` are not progress; no `provider_order_exists` on failed, canceled, superseded or no-external-id dead attempts.
- **M3 fixed.** Inline timeout 4 s to 2.5 s; `pod_event_confirm_target` returns `fresh` (confirmation under 60 s for the stored id) and the TS skips `getOrder` (`PodConfirmOutcome.Fresh`). The 15-minute rule in apply is unchanged. No retry-cap guard added (the 60 s window already bounds redelivery cost).
- **L1 fixed.** A failed/canceled status never adds a tracking claim; its tracking is skipped with `tracking_skipped:status_claim`.
- **L2 documented** (gelato-integration.md 10.1). **L3 to L7 skipped:** L3 and L4 (defence in depth, theoretical), L5 (job duration watch), L6 (deploy config check), L7 (retry-only effect).
