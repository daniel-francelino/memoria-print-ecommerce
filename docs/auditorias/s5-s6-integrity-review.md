# S5 customer cancellation and S6 e-mail webhook: integrity review

Status: read-only review by `data-integrity-auditor`, saved by the main session (the agent cannot write report files). Static reading plus one vitest run; no DB or concurrency tests. Migrations 20270202001900, 002000 and 002300 are unapplied.

## Verdicts

| Slice | Apply migrations | Enable / ship |
|---|---|---|
| S5 customer cancellation | Non-blocking (switch defaults to false) | Blocked until S5-1 (template) and the financial review F1/F2 are fixed |
| S6 e-mail webhook and suppression | Non-blocking | Apply migration 002300 BEFORE the code (S6-1); inert until a verifier is registered (S6-3) |

## Blocking

| ID | Finding | Fix |
|---|---|---|
| S5-1 | Trigger enqueues template `order_cancelled` (customer_cancel.sql:203-204) but `EmailTemplate` and `emailPayloadSchema` have no such member: ZodError goes through the generic retry path and the job dies after 5 attempts; the customer never gets the notice. Money state unaffected | Add the template (schema, renderer, enum) before enabling. Assigned to slice S3b |
| S6-1 | Deployment order: every `email.send` job calls `email_suppression_check`; without the RPC the job throws and, on the last attempt, the payload is scrubbed so login codes, order confirmations and support replies are lost permanently. `shop.purge` also throws on `email_events_purge`, so `purgeSupportAttachments` never runs | Apply migration 002300, then deploy. Roll back code first, never the migration |

## Non-blocking (ranked)

| Area | Finding |
|---|---|
| S5 lock order | prepare takes orders FOR UPDATE then receivable FOR UPDATE; settle takes receivable, refund row, then the trigger locks orders (reverse). Deadlock is real but narrow. A victim settle rolls back whole; refund stays `requested`/`pending` and `sweepRefundOrphans` (every 15 min, after ~1 h) reconciles. Fix in a new migration: take the order lock first in `payment_refund_settle` for keys `refund:customer_cancel:%`; retry on 40P01 |
| S5 send race | Correct: one winner (`pod_send_claim` FOR NO KEY UPDATE conflicts with `order_lock`). Confirm under real concurrency |
| S5 trigger | Atomic, duplicate firing harmless, status never regresses, pod_orders only pending to canceled. Low gaps: no in_transit check (shipped quantity overwritten while money is refunded); staff `cancel_order` during a live refund then a failed refund restores due on a cancelled order with no exception (same as financial review F1) |
| S5 replay | Same row returned, Stripe key `refund:<id>` prevents double refund. If the process dies between prepare and the gateway call the customer cannot retry for ~1 h 15 min |
| S5 restoration failure | Opens exception `customer_cancel_due:<id>`; blocks any later raise of due; needs a runbook |
| S5 late success | `succeeded_after_failed` posts the ledger and opens `refund_without_payment`; order stays open; staff runbook: `cancel_order`, `receivable_set_due` to 0, resolve exception. Tag exception details with `customer_cancel` |
| S5 settings | `shop_settings_set` redefinition clean (only two keys added). Run `db:types` after apply |
| S6 event store | Unique (provider, provider_event_id), idempotent processing, out-of-order safe. Low: no sweeper for stored-but-unprocessed events; malformed event retried forever by the provider (verifier `parse` should drop it) |
| S6 hash scheme | HMAC-SHA256 with IP_HASH_SECRET over `email-recipient:` + normalised address, TS only. Rotation orphans suppressions (fails open) and invalidates newsletter unsubscribe links; needs a dual-secret window. Account erasure does not call `email_suppression_forget`; `recipient_hash` on events has no index |
| S6 purge | 90 days, batch 1..5000, suppressions survive. Handler loop sits after carts and before `purgeSupportAttachments`: isolate so a throw does not skip it |
| S6 rules | marketing blocked by any reason, transactional only by hard_bounce. `kindOf` defaults everything to transactional, so newsletter confirm still goes to complaint-suppressed addresses. Suppressed hard-bounce login codes give the user no feedback; no ops counter. `manual` has no insert RPC |

## Failing test (fixed by the main session)

`handlers.test.ts` "shop purge handler": expected call list lacked `["email_events_purge", {p_limit: 1000}]`. Entry added.

## After-apply checklist (isolated DB)

1. Apply 001900, 002000, 002300 in order; `db:types`, `check:consistency`, typecheck, lint, unit tests.
2. Settings keys accepted, old keys kept, unknown rejected, version bumped, defaults false; switch off gives `eligible=false` / `not_eligible`.
3. Eligibility matrix (custom, shipped, non-pending pod_orders, partial/double receipt, reversal, live/succeeded refund, dispute, open money exception) all refused; foreign/unknown order answers identically.
4. Prepare: due to 0 and refund `requested` with `requested_by` null in one transaction; repeat returns `replay:true`; failed then new prepare gives key `...:2`.
5. Settle: succeeded cancels, releases stock, cancels pending pod_orders, one log row, one e-mail; replay no-op; failed/canceled restore due and keep order open; forced restore failure opens `customer_cancel_due:<id>` and the settle commits.
6. Concurrency: `pod_send_claim` vs `customer_cancel_prepare` has one winner; `payment_refund_settle` vs replayed prepare/staff edit: deadlock leaves refund `requested` and the sweep reconciles.
7. Late success posts the ledger, opens `refund_without_payment`, order stays open.
8. `order_cancelled` job reaches `done` (needs S5-1 fix).
9. S6: duplicate events concurrent and sequential give one row; stored-but-unprocessed processed on next delivery; hard_bounce suppresses all, complaint only marketing, delivered after hard_bounce changes nothing.
10. Purge: 0, 5001 and null raise `email_events_purge_invalid`; 90-day rows in batches of 1000; suppressions survive; `email_suppression_forget` clears both tables.
11. Send job: suppressed address scrubbed and completed without send; RPC failure retries and sends nothing; missing IP_HASH_SECRET sends nothing.
12. `shop.purge` against the migrated DB calls every purge RPC and still runs `purgeSupportAttachments`.
13. `anon`/`authenticated` cannot execute the new functions; `service_role` has no table grants.
