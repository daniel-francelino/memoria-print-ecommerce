# R3 refund state for customer cancellation: money and integrity review

Status: read-only review by `financial-auditor`, saved by the main session. Static reading; the migration is unapplied and nothing ran. Verdict: no blocking finding; three non-blocking items; one DB test recommended before enabling the setting.

## What holds

| Topic | Result |
|---|---|
| "Latest" refund | Ordered by `created_at desc, id desc` (customer_cancel.sql:104-106), same as prepare's replay lookup (:141-143). Prepare allows at most one live refund per order and numbers attempts with count+1 (:154), so attempt :n+1 exists only after :n is failed or canceled |
| Key collisions | Prefix is `refund:customer_cancel:` + full 36-char order uuid + `:`: order 12 cannot match order 123; a uuid has only hex digits and `-`, so no `%`/`_` wildcard from the id. The only wildcard is the `_` inside `customer_cancel`; other refund keys (`refund:pod_cancel:`, `refund:return:`, `external_refund:`) do not fit |
| Staff refund on the same order | Not shown as customer pending (key has no `customer_cancel` segment); a live or succeeded staff refund still makes `eligible=false`; UI returns null (fails closed) |
| Owner check, setting OFF, output | Same owner check as `customer_order_get`; setting OFF or foreign order gives `refund_state='none'`, `eligible=false`; output has no ids, amounts or gateway refs |
| `failed` semantics | Written only when there is no payment ref or the gateway rejected definitively; unknown outcomes stay `requested` (maps to pending); a second attempt cannot start while the first outcome is unconfirmed |
| Late success after failed/canceled | Row stays failed/canceled; ledger refund row `succeeded_after_<state>` and a `customer_cancel`-tagged `refund_without_payment` exception; `customer_cancel_eligible` returns false; order stays open for staff |
| UI while pending | Cancel button never offered (double guard: `eligible` false and `serverPending`) |
| Malformed answer | Strict zod with exactly four states; parse failure or RPC error returns NO_STATE (eligible=false) |
| Copy | No timing or SLA promised |

## Findings (all non-blocking)

| # | Sev | Finding | Action |
|---|---|---|---|
| 1 | Medium | The "verifying" text promises an e-mail "quando estiver concluído", but a failed refund sends none (the trigger only restores due and logs); `refund_state='failed'` is returned but never rendered, so the customer sees the button return silently, and after a late success nothing at all | Soften the copy; render a neutral line for `failed` with a support link |
| 2 | Low | No customer-visible output for `succeeded` when `eligible` is false (order cancelled: UI null; order stays open on the in-transit exception path) | Confirm order detail shows "cancelled"; staff are told by the exception |
| 3 | Low | State RPC and prepare use an unanchored `LIKE`; trigger and settle use anchored `~ '^...:[0-9]+$'` | Use the anchored regex everywhere |
| 4 | Low | Schema parse failure returns NO_STATE without logging | Log a constant failure reason |

## Test after applying the migration (test DB, staging keys only)

1. Setting OFF: `refund_state='none'`, `eligible=false` for owner and non-owner.
2. Foreign order number and unknown session: `none`/false, identical to `customer_order_get` not-found.
3. :1 requested then pending: state pending, eligible false, UI shows verifying and no button.
4. :1 failed: due restored, state failed, eligible true; prepare creates :2; latest is :2 and the state follows it.
5. Late success after failed: row stays failed, ledger refund row exists, tagged exception open, eligible false, prepare returns not_eligible.
6. Staff refund on the same order (key without `customer_cancel`): `refund_state` stays none; eligible false while live or succeeded.
7. Two orders, one cancelled and one open: no cross-order state; assert the count is exact.
8. Mutated key (`refund:customerXcancel:<uuid>:1`): not matched once finding 3 is applied.
9. Concurrency: two simultaneous customer clicks give one new row and one replay; state mid-flight shows pending.
