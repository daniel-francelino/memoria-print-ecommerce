# S5 customer cancellation: financial review

Scope: `supabase/migrations/20270202001900_customer_settings_switches.sql`, `20270202002000_customer_cancel.sql` (M2), `src/lib/site/shop/account/account-cancel*.ts`, the reused refund flow. Read-only; nothing was executed (M2 has never run against a database). Feature is OFF by default.

## Verdict

- Safe to merge with the switch OFF: yes.
- Safe to enable: no. Two blocking conditions (F1, F2) plus the A4 gates.

## Confirmed correct (evidence)

- Amount and currency come from the DB only: `orig.amount_cents/currency` inserted at M2:142-146; client input is only the order number (`account-cancel-types`, `account-cancel.ts:75`). The `PaymentRefundRequest` RPC is stubbed with the DB row (`account-cancel.ts:108-109`), so the `payments.refund` action check is bypassed by design; eligibility replaces it.
- Eligibility under lock: orders `FOR UPDATE` then receivables `FOR UPDATE` (M2:120-121), then `customer_cancel_eligible` re-run (M2:132). Covers open status, no custom/art-approval, nothing shipped/delivered, all pod_orders pending, one non-reversed receipt, received = due = receipt, any refund/reversal row, live or succeeded refund, dispute (incl. lost), open money exception (M2:31-69). Partial, multi-receipt and manual-receipt orders fail closed (`v_receipts <> 1`, `source = 'gateway'`).
- Cancel vs Gelato send: `pod_send_claim` takes orders `FOR NO KEY UPDATE`, which conflicts with prepare's `FOR UPDATE`; after prepare, `refund_pending` and `no_payment` (`pod_order_paid` needs due > 0) are hard blockers enforced by the pod_orders guard (`20270120000100:250-303`). Pending rows have no `billed_cents`/external id, so no Gelato cost exists and margin is untouched.
- Ledger at each state: requested/pending: due 0, received = amount, refund guard (`received - due - open`) is satisfied only because due was lowered first (`20261202000100:416-419`). Succeeded: `payment_refund_settle` posts the refund payment (payments never updated) then the trigger cancels. Failed/canceled: due restored by +amount (M2:170-181), append-only adjustments leave an audit trail. Trigger replicates `cancel_order`: stock release, quantities, status, log; `orders_receivable` then sets due to `order_totals.current_cents`, which is 0 because lines are cancelled first (charges excluded when no line is alive, `20270101000100:98-103`); delta 0, no double adjustment. No commissions or cost snapshot fire on `cancelled`.
- Idempotency: unique key `refund:customer_cancel:<order>:<n>` computed under the order lock; live refund replay at M2:126-131; gateway key `refund:<refund_id>`; double click yields NotEligible at the state pre-check or a replay.

## Findings

### F1 (High, blocks enablement): no exclusion between a live customer refund and staff order operations

- `customer_cancel_refund_settled` failed/canceled branch (M2:170-181) restores `due += amount` without checking `o.status`. If staff run `cancel_order` while the refund is requested/pending (nothing blocks it, `20261005000800:681-715`), the due is already 0; a later failed or swept-canceled refund raises it to the paid amount on a cancelled order. Receivable then reads fully paid, "to refund" = 0, and the refund obligation to the customer is invisible.
- Succeeded branch (M2:183-199) sets `cancelled` using `quantity - quantity_delivered` with no `delivered_total` or in-transit check, unlike `cancel_order` (`completed` when something was delivered). A staff delivery during the open refund window gives a cancelled order with delivered goods and a full refund.
- Fix proposal (not applied): in the failed branch skip the restore and open a payment exception when `o.status in ('cancelled','completed')`; in the succeeded branch open an exception instead of cancelling when any `quantity_delivered > 0`; optionally make `cancel_order`/delivery refuse while a `refund:customer_cancel:%` refund is live.

### F2 (High, blocks enablement): untested and unexecuted SQL

- No pgTAP/psql test under `supabase/tests` covers M2; test plan P8-11..14 (send race, post-cancel submit blocked, payments immutability, prepare idempotency) are unwritten, and M2 has never been applied. The vitest file covers only the TS orchestration with a fake gateway and a stubbed RPC; it cannot show eligibility, locking, trigger or ledger behavior.
- Condition: write and pass those DB scenarios plus F1 cases (failed after staff cancel, succeeded after delivery) on a local DB first.

### F3 (Medium, non-blocking with runbook): late success and ledger anomalies leave the order open

- `succeeded_after_failed/canceled` (`20261204000100:244-257`): refund is posted to the ledger and an exception opened, but the state stays failed so the trigger does not fire. Result: due restored, received 0, order open and unpaid (send blocked by `no_payment`), customer refunded and not notified. Needs staff to cancel; document in the runbook.
- Ledger post rejected: refund goes `succeeded` with `payment_id` null; the order is cancelled while received = amount, due = 0 until the exception is resolved (the refund guard counts it as open, so no second refund). Stripe async `failed` after `succeeded` opens `refund_failed_after_success` (line 238): cancelled order, customer not paid; staff payout required.
- Restore failure (`receivable_money_exception_open` or `refund_exceeds_after_adjustment`) is caught and an `unknown_event` exception opened (M2:176-179): due stays 0, paid order stuck, fail-visible but manual.

### F4 (Medium): lock order inversion

Settle holds the receivable then the trigger takes the order; prepare takes order then receivable. A deadlock aborts one side (webhook retries or prepare fails with no state change; refund remains requested, sweep reconciles). Acceptable but include a concurrent psql test (F2).

### F5 (Low): policy items for the accountant, no code defect

- DI-31 ("who lowers due on cancel"): the refund guard requires `received - due >= refund`, so due must drop before the refund is requested; there is no way to defer it. This matches the documented ERP rule (`pagamentos.md`: cancelling a paid order keeps "to refund" until refunded). If the accountant chooses otherwise, risk is transient understatement of due on open orders (minutes, up to about 65 min on an unknown outcome) and is reversible through append-only adjustments; no payments row is touched. Real refunds are still blocked until DI-31 is formally approved (`ecommerce-entrega-final.md:37`).
- Full gross refund including shipping; Stripe processing fee is not returned by Stripe and no cost entry records the loss; VAT/OSS is not adjusted (not invented, pending accountant). Revenue, cash and margin for cancelled orders therefore: revenue 0, cash net 0, unrecovered gateway fee not in margin.
- Retry after a failed attempt creates a new refund row with a new key; a late success of the first one is blocked by the Stripe charge cap and the guard (`refund_exceeds`), so double refund is not possible.

## Enablement conditions (switch stays OFF until all hold)

1. F1 fixed and F2 DB tests passing, including P8-11 race and the failed/succeeded-after-staff-action cases.
2. DI-31 and "who lowers due on cancel" decided in writing by the accountant; fee and VAT treatment of cancelled orders decided.
3. A4: Gelato send live, refund drill passed in Stripe test mode (success, pending then failed, timeout then sweep, late success).
4. Runbook for the F3 exceptions.
5. Update `docs/modulos/pagamentos.md`/`vendas.md` with the customer-cancel path.
