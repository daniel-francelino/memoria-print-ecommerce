# Order before payment, T3 settle: integration review

Scope: uncommitted `supabase/migrations/20270223000400_order_awaiting_payment_settle.sql` (`shop_checkout_settle`) and `supabase/tests/L108.sql`, against `docs/design/order-awaiting-payment-step2.md` rev 3 (3.4, 4, 6, 7), `order-awaiting-payment-tests.md` and the four step2 reviews. Read only: nothing was executed (no db reset, no psql); all claims below are from reading SQL.

**Verdict: APPROVE WITH CHANGES.** No money-loss or duplicate-order blocker found in the settle itself. One design claim is false (refund proposal), one visibility gap, and test gaps that matter for a money zone.

## Verified (evidence)

- Latest prior definition is `20270111000100_email_jobs.sql:86-306`. `20270212000300` does not redefine settle (only a comment, line 9); `20270125000100` and others only reference it. Nothing after 20270111 changes it, so no later fix is lost.
- Mechanical diff, new vs `20270111000100`: unchanged are the guards (`settle_facts_invalid`, ref length, currency, amount, `settle_session_unattached`), customer insert, receivable and payment insert with `on conflict (provider, external_ref) do nothing`, market/paused `late_payment`, sibling loop (processing => `duplicate_charge`, else expired), checkout `paid`, cart clear, email, `c_kinds` resolve, the whole error handler, ACL (`:309-310`). Added: arm 1 kept (`:67-78`); arm 2 replay (`:80-92`); `o` lookup and currency check (`:108-111`); late branch (`:113-164`); promotion (`:180-199`); legacy branch now reads items/charges from `shop_checkout_order_payload` (`20270223000300:1-24`, logic identical to the removed inline code) plus an `settle_order_state` assertion (`:208`) that cannot fire with `p_awaiting` false. No silent regression found.
- Legacy path (flag off, no order for checkout): `o.id is null`, so late and promotion branches are skipped; arm 2 only runs a read that finds nothing (legacy orders have `checkout_id` null). Behaviour, log row (`confirmed`, from null) and return shape unchanged; L108 `o11` asserts it.
- Promotion (`:192-197`): explicit `update ... where status='awaiting_payment'`, `not found` raises `settle_promote_failed`; number comes from `orders_number_assign` on awaiting->confirmed (`20270223000200:20-32`); `orders_receivable`/`orders_cost_estimates` only act on `old.status='draft'`, so they do not fire (same as the legacy direct-insert-as-confirmed, no cost estimates in either path). Total, item count, quantity sum and charges are compared before promoting.
- Replay and race: checkout row is locked first (`:44`), so duplicate or concurrent webhooks serialize; arm 1/arm 2/`on conflict` give one payment. Settle is only reachable from the webhook (`gateway_event_checkout`, `20270107000100:155`); `src` has no other caller (`service.server.ts:74` only registers the name), so the browser return cannot settle.
- `expired` / `payment.failed` event after `paid`: `20270107000100:131,144` require `c.order_id is null` and session `created/open`; no effect after paid. Trigger-based order close (3.6) is not implemented yet; the late branch handles an `awaiting_payment` order under an `expired`/`failed` checkout by closing it first (`:113-124`), so the missing trigger is covered.
- Late path: payment recorded once (arm 2 for duplicates, `on conflict`), receivable base = total then `receivable_set_due(...,0,...)` (installment may reach 0, check is `>= 0`), no promotion, no number, no customer, no email (also guarded by `shop_email_order_confirmation` late_payment filter, `20270111000100:51`), cart kept, checkout `review` with `paid_at` (guard allows `expired>review`, `20270216000100:859-860`).
- POD gate stays closed: `pod_send_hard_blockers` raises `order_not_open` for expired/failed/cancelled and `order_number_missing` (`20270223000200:203-209`); `pod_order_paid` needs `due_cents > 0`, and late receivable due is 0 (`20270114000100:26-36`). Two independent gates. `orderReferenceId` untouched.
- Amount/currency: validated before the late branch, so a wrong-amount late payment never records money; goes to handler (`amount_mismatch`/`currency_mismatch`).

## Findings

### H1 (High). "Refund proposed" is only a JSON field; the refund-orphans path does not do what the design says
Evidence: step2 3.4.4 and test D10 rely on "refund-orphans path 20261208000100". That migration's `payment_refund_orphans_list` (`20261208000100:96-114`) only lists existing `payment_refunds` rows in `requested` without `external_id` and retries them. It never creates a refund. In settle, the "proposal" is `'proposed_action','refund'` inside `payment_exceptions.details` (`:160`) plus the existing `payment.exception` notification to `payments.gateway` (`20261209000100:28-45`, label "Pagamento recebido depois de a sessão terminar").
What does work (by reading): `payment_refund_request` (`20261204000100:291-357`) needs `payments.refund`, a receivable and an original payment on it; `payment_receivable_money_open` ignores kind `late_payment` (`:107-117`); `payment_refundable_list` cap = received - due = total (`20261208000100:32`). So a staff user can refund a single late payment through the existing refund screen. No automatic proposal, no ticket, no owner SLA.
Risk: the owner decision D-R4 ("refund proposed") is satisfied only if a person with `payments.refund` watches the notification. Money stays held until then, customer unnotified.
Fix: reword design/doc to "late_payment exception + notification; refund by staff via refund UI"; do not cite refund-orphans. Optional: show a "Refund" action on the late_payment exception row.
Regression test: new case in L108 (or D10): after the late settle, as a user with `payments.refund` call `payment_refund_request(rid, payment_id, total, 'late', key, actor)`; assert a `requested` refund, `payments` row count unchanged, `payment_refundable_list` refundable = total; then with a second late payment assert request is refused with `receivable_money_open`.

### M1 (Medium). A second late payment (different ref) blocks refunding both
Evidence: `:144-148` opens `duplicate_charge` with `receivable_id`; `payment_receivable_money_open` includes `duplicate_charge` (`20261204000100:112`), so `payment_refund_request` raises `receivable_money_exception_open` (`:334`) and `payment_refundable_list.blocked='exception'`. Staff must resolve the exception before refunding either charge. Likely intended, but design 3.4.4/D09 says "refund not blocked" and L108 `o5` only asserts exception exists.
Fix: document the order of operations (resolve duplicate_charge, then refund both) or exclude `reason='late_second_payment'` from `payment_receivable_money_open`. Add the assertion in L108 either way.

### M2 (Medium). Staff cannot tell who paid; failed-checkout late payment is invisible as `review`
Evidence: `payment_exceptions_open_list` joins `receivable_overview` (`20261207000100:75-80`), whose `order_number` and `customer_name` are null here (order has no number, `customer_id` null, `20270101000100:589-598`). The exception details carry ids only. For a checkout in `failed`, state stays `failed` with `paid_at` null: `shop_checkouts_paid_check` (`20270102000100:282`) forbids `review` without paid_at, and the guard has no `failed>review` (`20270216000100:856-860`), so the code correctly does not move it (`:153-155`). Recoverable and visible: yes, through the open `late_payment` exception, notification and receivable with `to_refund = total`. Not visible: any view keyed on checkout `review` (T4 `shop_checkout_review_resolve`, T9 "review shown from the checkout exception") will miss late payments on `failed` checkouts; retention scrub excludes "review checkout" (step2 5), so a `failed` checkout with unrefunded money could be scrubbed (PII gone) while the exception is open. Hypothesis, not verified in the purge code.
Fix: key every staff view and the scrub exclusion on "open payment_exception for the checkout's sessions", not on checkout state; add buyer email/name lookup via `details.checkout_id` for staff.
Test: L108 o4 variant: `payment_exceptions_open_list` returns the row; scrub candidate query excludes the order/checkout.

### M3 (Medium). Customer paid, gets nothing
Late path sends no email and the order stays `expired`. The customer is charged with no message until staff refunds. Product decision (open question): send a "payment received after expiry, refund coming" email? Not implemented, not specified.

### L1 (Low). `payment_sessions.order_id` not set on the late path
Consequence: `pod_send_hard_blockers` `review_hold` (`20270223000200:226-229`) joins `s.order_id`, so it does not fire; harmless because `order_not_open` and `due_cents > 0` already block. Any reader that finds an order's sessions via `payment_sessions.order_id` will miss this payment (reconciliation by order). Recommend setting `order_id = o.id` in the late update (`:150-152`), or document. No FK problem expected, not verified against `payment_sessions` constraints.

### L2 (Low, pre-existing, now more visible). Second paid session after promotion records no payment
Arm 1 (`:70-75`) only opens `duplicate_charge`; the second charge has no `payments` row, so `payment_refund_request` cannot refund it (needs an original payment). Identical to legacy; design 7 says "second never promotes", D12 says "both payments recorded", which is wrong for the promoted case. Align the doc or record the payment like the late path.

### L3 (Low). Promotion path honours an expired session when checkout is still live
`v_late` (`:235`) with order awaiting promotes and holds via `late_payment` + `review_hold` (legacy behaviour, matches the design only for `o.status <> awaiting`). Acceptable; note in the design that "late" has two meanings.

### L4 (Low). Items are compared by count and sum, not identity
`:183-189` plus `agreed_cents` equality is adequate (L108 o9 covers price tamper); a swapped variant at equal price would pass. Defense in depth only.

## Test review (L108)

Covers: promotion, replay x3, second ref, expired/cancelled/failed late, replay of late, two late refs, amount/currency/order mismatch with retry, flag off with open awaiting order, legacy, ACL. Good and specific. Gaps, ranked:
1. No refund request on a late payment (D10), no blocked-refund assertion for two late refs (H1, M1).
2. No event-level test through `gateway_event_process` (duplicate event id, `expired` after `paid` D05, `payment.failed` after paid); settle is only called directly.
3. No concurrency (D02 concurrent, D11 settle vs expiry); needs pgbench or two sessions, cannot be in a single-transaction psql file.
4. No assertion that `pod_send_gate`/`pod_send_hard_blockers` returns `order_not_open`/`no_payment` for the late-paid order (only "no job, no pod_orders row").
5. Order closing is simulated with `session_replication_role=replica` (`:106-113`); when the T4 trigger exists, rerun with the real trigger path.
6. Late payment on `failed` checkout: no assertion on `payment_exceptions_open_list` or notification row (M2).
7. Late payment with mismatched amount/currency (should record nothing) is not tested.

## Open questions (owner)
- M3: customer email when a payment arrives after expiry?
- Who owns refunding late payments and in what time (notification goes to `payments.gateway`; refund needs `payments.refund`)?
- Keep `duplicate_charge` blocking refunds of a late double payment (M1)?

## Required before merge
H1 doc fix and test, M1 decision plus assertion, M2 scrub/visibility rule recorded for T4/T5. Gaps 2 and 4 added to L108 or the T4 follow-up. Nothing needs to change in the settle SQL for correctness; L1 is optional.
