# Order awaiting payment, steps 2-3: financial review

Scope: `docs/design/order-awaiting-payment-step2.md` (design only), against `docs/espacos/shop-order-before-payment.md` and `order-awaiting-payment-integrity.md`. Read-only. Paths under `supabase/migrations/`. No tests run.

## Verdict
**Approve with changes.** The promotion path matches today's settle money flow (one receivable for `c.total_cents`, deposit 0, due today, one gateway receipt keyed `(provider, external_ref)`), and unpaid orders stay out of revenue, receivables, margin and POD. Four changes (R1-R4) are required before T3 merges; R5-R7 can go in the same change set.

## Verified (no change)
- Revenue comes only from `sales` (`report_sales_base`, `20270203000700:128-134`), which awaiting orders never create. `openOrders` is an allow-list (`:211`). There is no commissions module (no `commission` in migrations).
- `orders_receivable` and `orders_cost_estimates` fire only when `old.status = 'draft'` (`20261005000900:400`, `20261005001100:277`). So neither awaiting->confirmed nor awaiting->cancelled creates a receivable, cost estimate or due adjustment. Settle stays the only writer. (This keeps the existing gap where shop orders get no cost estimates. It is out of scope, but margin for shop sales stays `pending`/missing until Gelato's actual cost is posted.)
- `receivable_create` does not check order status (`20270101000100:235-263`). T5 answer: the late path can always record the payment, so drop the "exception-only fallback" in 3.4.4, because it would leave cash out of the ledger.
- `late_payment` is not a money-open kind (`20261204000100:112-113`), so a refund is not blocked by it.
- Gelato: `pod_send_gate` stays blocked for `awaiting_payment` and for cancelled-with-payment (`order_not_open`).

## Findings (severity-ranked)

### R1. High: the number trigger burns a number on every expired order
- Evidence: design §1 says to assign `if number is null and status <> 'awaiting_payment'`. The awaiting->cancelled UPDATE from §3.6 meets that condition, so every abandoned checkout takes a `nextval`. This contradicts "sequence never burns for unpaid orders" and gives cancelled unpaid orders fiscal-looking numbers.
- Fix: on INSERT, assign when `status <> 'awaiting_payment'` (ERP/POS drafts unchanged). On UPDATE, assign only when `old.status = 'awaiting_payment' and new.status = 'confirmed'`, or more generally when `new.confirmed_at is not null and number is null`. Never assign on `cancelled`.
- Test: begin then expire leaves `number is null`, and `order_number_seq` `last_value` is unchanged. Begin then settle gives the number once.

### R2. High: a late payment on a cancelled order leaves a phantom receivable after refund
- Evidence: 3.4.4 creates the receivable with base `c.total_cents` on an already-cancelled order. `receivable_balances` (`20270101000100:565-587`) gives due = total, received = total, status `paid`. After the refund (O2 "refund"), received becomes 0, so `to_collect = total` and it is overdue (installment due today). That counts as false debt in `toCollectCents`/`overdueCents` (`report_overview`, `20270203000700:194-199`). It is also the opposite of ERP cancel semantics, where `receivable_set_due` moves the due amount to what was delivered (`20261005000900:402-403`).
- Fix: in the late path, after `receivable_create`, call `receivable_set_due(rid, 0, 'Pagamento após expiração', 'order', o.id)`. The money then shows as `to_refund_cents` (a liability held for the customer, not revenue). Reinstatement (O4) restores due to `order_totals.current_cents`.
- Test: late path gives status `refund_pending`, `to_refund = total`, `to_collect = 0`. After a full refund the status is `no_amount`, with no overdue. Cash report counts the receipt and the refund exactly once each.

### R3. High: a replay of a late payment opens `settle_failed`, which blocks the refund
- Evidence: the replay branch is keyed on `state = 'paid'` (3.4.1), but the late path leaves the checkout in `review`. A second success event (different event id, same `payment_intent`) re-enters the protected block. Then `on conflict do nothing` gives `v_payment` null, today's code raises `gateway_record_invalid` (`20270111000100:228-230`), and the handler opens `settle_failed` (`:284-304`). `settle_failed` is money-open (`20261204000100:112-113`), so `payment_refund_request` fails with `receivable_money_exception_open` (`:334-336`).
- Fix: add a second replay arm: `c.state = 'review' and c.paid_at is not null and exists payment (s.provider, v_ref)` returns the stored ids with `status 'review'`, with no new exception. A different `v_ref` keeps the `duplicate_charge` rule.
- Test: send two late success events with the same ref. Result: 1 payment, 1 receivable, 1 `late_payment` exception, 0 `settle_failed`, and the refund request succeeds.

### R4. High (business rule change, owner decision before flag on): the late-payment policy differs from today
- Evidence: today a late payment on an expired checkout is honored. The order is created `confirmed` and flagged (`supabase/tests/L32.sql:291-304`, settle `:234-243`). The design parks it as a cancelled order plus manual `review` (3.4.4, O2). If our webhook endpoint is down longer than the 15-minute grace, every valid payment in that window becomes a manual case, which is the exact failure the owner wanted to avoid. Until the O4 resolve tool exists, the money is recorded (R2) but the customer gets neither goods nor a refund.
- Fix: ask the owner, do not assume. Option A, matching today: if `o.cancel_reason = 'payment_expired'` (only the system can cancel awaiting orders, §3.5) and no other checkout of the same `cart_id` is `paid`, reinstate the order to `confirmed` with `late_payment` open, plus email. Otherwise use `review`. Option B, the design as written: then the O4 resolve (reinstate or refund) action and an alert must exist before the flag goes on. Either way, update `L32.sql:291` and `pagamentos.md` to match.
- Test: covers whichever option is chosen, plus "cart re-ordered, old session paid late" gives `review` and no second fulfilment.

### R5. Medium: the order currency is not checked at promotion
- Evidence: 3.4.2-3 compares totals with `c.total_cents` but not `o.currency` with `c.currency`. The receipt is written in `c.currency` (`20270111000100:224-225`) and the receivable takes the order currency (`20270101000100:245-251`).
- Fix: `if o.currency is distinct from c.currency then raise 'currency_mismatch'` before the update.
- Test: a mismatched order currency gives `review` and `currency_mismatch`, with no payment row.

### R6. Low: the begin assertion ignores tax
- Evidence: 3.3.1 asserts `agreed_cents = v_subtotal + v_shipping`, but settle adds a tax charge when `tax_cents > 0 and not tax_included` (`20270111000100:202-205`). Tax is 0 today (`20270219000100:326`), so this only breaks if tax gets modelled (deferred).
- Fix: build the payload and assert only from the checkout row: `shop_checkout_order_payload(c)` with shipping and tax, compared against `c.total_cents`.

### R7. Low, for the accountant: order number gaps
- With R1, unpaid orders never take a number. Gaps are still possible because `nextval` is not transactional, for example when the settle subtransaction rolls back after the promotion UPDATE. Order numbers are not invoice numbers (the ERP issues no certified invoice, `CLAUDE.md` §4). Whether order numbers must be gapless is a question for the accountant, not something to assume.

## Unchanged and accepted
Duplicate paid sessions: the second one is not recorded in `payments`, only under `duplicate_charge`, which is money-open (`20270111000100:149-160,245-259`). Amount mismatch: no payment row, and the exception holds the money (`L32.sql:161-181`). Both behave as today.

## Minimal changes to approve
R1, R2, R3, R5 in the design text, and the owner's answer to R4/O2 (if B, O4 is a launch blocker). Proposed tests go to `test-designer`.
