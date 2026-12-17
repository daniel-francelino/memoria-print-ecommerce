# Order awaiting payment, T3 settle: financial review

Scope: uncommitted `supabase/migrations/20270223000400_order_awaiting_payment_settle.sql` (S) and `supabase/tests/L108.sql` (T), against `docs/design/order-awaiting-payment-step2.md` rev 3 §3.4, §4, §7 and `order-awaiting-payment-step2-financial-review.md` R1-R7. Read-only. L108 was **not executed** by this review (no DB access was used). Paths under `supabase/migrations/` unless stated.

## Verdict
**Approve with changes.** Money is recorded once, promotion matches the legacy settle, unpaid orders stay out of revenue and margin, and late payments become a refundable liability with no false overdue. F1-F3 must be closed before the flag goes on. F4-F7 are low.

## Verified (no change)
- **Payment recorded once.** Replay arm 1 (S:67-78) returns stored ids. A different ref opens `duplicate_charge` and adds no row (T:219-222). Arm 2 (S:80-92) covers `review` and `failed` late replays with no new exception (T:256-265, 285-288). `on conflict (provider, external_ref) do nothing` plus `gateway_record_invalid` (S:135-139, 227-231) cannot double-insert.
- **Parity with legacy settle** (`20270111000100_email_jobs.sql:190-230`): the payload helper (`20270223000300:1-24`) is byte-equivalent (items, `shipping` charge, `tax` only when `tax_cents > 0 and not tax_included`). The receivable is `receivable_create(order, null, customer, c.total_cents, 0, current_date)` with explicit `p_base` (S:219). The payment uses the same columns, method, currency and `effect = amount` (S:222-228). Promotion checks `order_totals.agreed_cents`, line count, quantity and charge sum against the checkout (S:182-191).
- **Currency/amount.** The facts' currency and amount are checked before any branch (S:98-103). The order currency is checked before both the late and promotion paths (S:109-111, R5). A mismatch never promotes and writes no payment (T:300-342).
- **Number.** Assigned only on `awaiting_payment -> confirmed` or on insert of a paid status (`20270223000200:20-29`). The late path leaves it null and the sequence unchanged (T:236-238).
- **Late payment liability.** `receivable_create(..., total)` then `receivable_set_due(rid, 0, ...)` (S:128, 140). `receivable_balances` (`20270101000100:565-587`) gives `to_refund = total` and `to_collect = 0`. The installment drops to 0, so it is not overdue. `late_payment` is not money-open (`20261204000100:112-113`), so `payment_refund_request` is allowed. A ledger refund posts `effect = -amount` (`20261204000100:171-176`), so after a full refund due = received = 0 (`no_amount`), with no overdue and no double count.
- **Cash and revenue.** Cash reads `payments` directly, with no order-status filter (`20270203000700_currency_safe_aggregates.sql:185-199, 406-413`), so a late receipt and its refund each count exactly once. Revenue comes only from `sales`, which this flow never creates. `openOrders` is an allow-list (`:207-211`).
- **Gelato.** No cost estimates (the trigger is keyed on `old.status = 'draft'`). The POD scan needs `ck.order_id = o.id and ck.paid_at` (`20270125000100:115-116`), and the late path leaves `order_id` null. T:252-253 asserts no `pod.submit` job.

## Findings (severity-ranked)

### F1. Medium: the refund path is asserted, not exercised
- Evidence: T:244 checks only `not payment_receivable_money_open(rid)`. No test calls `payment_refund_request` or `payment_refund_confirm` on a late-path receivable, so "refund works, nothing double-counts after a full refund" (§10) is unproven.
- Fix / regression test: in T, after o2 run `payment_refund_request(rid, payment, total, 'late', key, admin)` and then `payment_refund_confirm(id, 'succeeded', 're_l108_2')`. Assert received 0, due 0, status `no_amount`, `overdue` false, and the sum of receipts minus refunds for `pi_l108_2` equal to 0. Repeat for o4 (failed checkout).

### F2. Medium: two late payments block both refunds until manual resolution
- Evidence: S:142-148 opens `duplicate_charge` with `receivable_id`. That kind is money-open (`20261204000100:112-113`), so `payment_refund_request` raises `receivable_money_exception_open` (`:334-336`) for **both** recorded payments (to_refund = 2x total, T:295-298). This contradicts "refund proposed by default" for the double-pay case. Both payments are already in the ledger, unlike legacy `duplicate_charge`, where the money is held outside it.
- Fix: no policy change from me. Either document the runbook (resolve via `payment_exception_resolve_staff`, `20261207000100:87`, then refund each payment), or tag the exception `reason = 'late_second_payment'` and exclude it from money-open as `refund_matched_by_amount` is. Owner/finance decides.
- Test: o5 resolve then refund 2x gives `no_amount`, and cash net is 0.

### F3. Medium: a late payment on a `failed` checkout leaves `paid_at` null, the checkout `failed` and the session `failed`
- Evidence: this is forced by guards, not a bug. The checkout transitions have no `failed>review` (`20270216000100:856-860`), the `paid_at` check is `paid_at is not null = state in (paid, review)` (`20270102000100:282`), and the session guard has no `failed>succeeded` (`20261202000100:315-319`). It deviates from design §3.4.4 ("checkout `review` with `paid_at`, session `succeeded`").
- Cash impact: **none**. Cash, `to_refund` and the cash flow read `payments`/receivables. `paid_at` is read only by invoices and the POD scans, both keyed on `ck.order_id` (`20270112000100:209-212`, `20270116000100:36`, `20270125000100:115`).
- Visibility impact: anything that finds money-holding checkouts by `state = 'review'` or `paid_at is not null`, or sessions by `succeeded`, misses this case. Only the `late_payment` exception (with `receivable_id`, S:157-160) surfaces it.
- Fix: update design §3.4.4 and the §7 table to state the failed variant. The T4 `shop_checkout_review_resolve` and the ERP awaiting/review list must key on the open `late_payment` exception or the receivable, not only on checkout `review`. T:280-284 should also assert the session state and the exception details (`checkout_state = 'failed'`).

### F4. Low: the late branch accepts any non-awaiting status
- Evidence: S:113 uses `o.status <> 'awaiting_payment'`, so an inconsistent row (order `confirmed`+ with `c.order_id` null) would get `receivable_set_due(..., 0)` (S:140) on a real order's receivable, zeroing true debt.
- Fix: enter the late path only for `order_status_unpaid(o.status) or o.status = 'cancelled'`. Otherwise raise `settle_order_state` (it then falls to `settle_failed`/review).
- Test: force a confirmed order linked by `checkout_id` with null `c.order_id`. The settle returns `review` with `settle_failed`, and the receivable due is unchanged.

### F5. Low (accountant, R7): order number gaps
- Evidence: the promotion UPDATE (S:192) runs `nextval` in the trigger. Any later raise in the same block (S:229-231, sibling loop, email) rolls back and burns the number. Order numbers are not invoice numbers. Whether they must be gapless is for the accountant; do not assume.

### F6. Low: the promotion parity check sums charges without comparing kinds
- Evidence: S:188-189 would accept swapped shipping/tax amounts when the total matches. There is no tax today (VAT deferred), so the risk is latent.
- Fix: compare per `kind`. Test: alter one charge kind and expect `settle_total_mismatch`.

### F7. Info: T4 pieces absent from this migration
The checkout -> order close trigger (§3.6) and `shop_checkout_review_resolve` (§3.4.6) are not here. After an amount or currency mismatch, the order stays `awaiting_payment` indefinitely: the sweep skips `review`, and the money is held under the exception outside the ledger, as in legacy. It is not counted as revenue. The flag must stay off until they land (D2). The late-path receivable has no order number in `receivable_overview`, so traceability goes through the order id and the exception.

## Fiscal
No VAT/OSS or invoicing rule is assessed (deferred, accountant). Late-payment money is a customer liability (`to_refund`), not revenue.
