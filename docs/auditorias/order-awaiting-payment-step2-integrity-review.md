# Order awaiting payment, steps 2-3: integrity review of the design

Scope: `docs/design/order-awaiting-payment-step2.md`, against `order-awaiting-payment-integrity.md` (F1-F9) and `order-awaiting-payment-step2-integration-review.md` (B1, B2, H1, H2). Read-only; no code run. Paths under `supabase/migrations/`.

**Verdict: approve with changes.** F1-F3 and F6-F8 are resolved by the design. The lock order is consistent and the uniqueness constraints are sufficient. Two High findings (D1, D2) must be fixed before T1/T3 merge. B1, B2, H1 and H2 still stand.

## Findings (severity-ranked)

### D1. High: `orders_number_assign` gives a number to unpaid orders when they are cancelled
- Evidence: design 1 (number rule) sets the number on `BEFORE INSERT OR UPDATE` when `number is null and status <> 'awaiting_payment'`. The cancel trigger in 3.6 runs `update orders set status='cancelled'`, so this rule fires and calls `nextval`. That contradicts the design's own "cancelled unpaid order keeps number null". It uses up a sequence value for every abandoned checkout, and it gives a cancelled unpaid order a real `OS-` number that `customer_order_get` will then accept (`20270220000100:210`). There is no immutability guard on `orders.number`.
- Fix: on INSERT, keep `new.number is null and new.status <> 'awaiting_payment'`. On UPDATE, assign only when `old.status = 'awaiting_payment' and new.status = 'confirmed'`. Add a guard that rejects any change to `number` once it is set.
- Test: awaiting -> cancelled (trigger and sweep) leaves `number` null and `order_number_seq` unchanged. Promotion assigns exactly one number. `update orders set number = ...` on a numbered order raises.

### D2. High: an awaiting order whose checkout is in `review` has no way out
- Evidence: settle failures (amount or currency mismatch, `settle_failed`, `20270111000100:274-285`) leave the checkout in `review` and the order in `awaiting_payment`. The sweep skips `review` (3.6). The `order_lock` guard (3.5) blocks `cancel_order`. The `review` resolve action is deferred to step 4 (O4). The result is a dead state: the customer may be charged and the order is immortal, and staff cannot cancel or refund it from the order.
- Fix: in T3, ship a minimal `shop_checkout_review_resolve(p_checkout, p_action 'cancel')`. It needs a new action that is not auto-granted. It locks checkout, then session, then order, cancels the awaiting order with `cancel_reason 'payment_review'`, logs the change and leaves the money to the refund flow. Alternative: keep the flag off in production until step 4 ships.
- Test: amount mismatch, then resolve: order `cancelled`, number null, exception resolved, no receivable or payment created.

### D3. Medium: the late-payment path is not idempotent on duplicate webhooks
- Evidence: the replay branch (3.4.1) matches only `state='paid'`, while the late path leaves the checkout in `review`. A duplicate webhook therefore runs the late path again. The payment insert then hits `on conflict ... do nothing` and `v_payment is null` raises `gateway_record_invalid` (`20270111000100:223-231`). The handler then opens a spurious `settle_failed` exception (`:274+`). The subtransaction rollback discards the duplicate customer, so no money is duplicated, but the result is false alerts on every retry.
- Fix: add a replay branch for `c.state='review' and exists (payments where provider=s.provider and external_ref=v_ref)` that returns the stored answer. In the late path, look up the existing payment instead of raising.
- Test: two identical late webhooks give 1 payment, 1 receivable, at most 1 customer, and only the `late_payment` exception.

### D4. Medium: the order status log is wrong for the new transitions
- Evidence: `shop_order_create` always logs `'confirmed'` (`20270101000100:941`). The cancel trigger (3.6) writes no log row.
- Fix: when `p_awaiting`, log `awaiting_payment`. Log `awaiting_payment -> confirmed` in the promotion and `awaiting_payment -> cancelled` (with the reason) in `shop_order_cancel_unpaid`.
- Test: the `order_status_log` sequence for begin, then promotion, and for begin, then expiry.

### D5. Medium: PII on unpaid orders escapes the retention job
- Evidence: the erasure job selects by `o.customer_id = c.id` (`20270202000800:76-80`). Awaiting and cancelled-unpaid orders have `customer_id null` (F8 design), so their `delivery_address` is never scrubbed. The design's edit to the erasure predicate (3.5) has no effect for these orders.
- Fix: as part of O3, add a scrub step for `checkout_id is not null and confirmed_at is null and cancelled_at < cutoff`.
- Test: a cancelled-unpaid order older than the cutoff has `delivery_address` scrubbed. Paid orders are untouched.

### D6. Low: sweep locking details
- `select ... from shop_checkouts c join orders o ... for update skip locked` locks the order rows too, which breaks the checkout -> session -> order lock order. Use `for update of c skip locked`. Give each row its own `begin ... exception` block so that `checkout_in_progress` skips only that row. With these two changes, concurrent runs are safe: rows are skipped or rechecked, `expire_one` checks state before updating (`20270105000100:81`), and the trigger fires only on a state change. Apply H1 (expire at Stripe first).

### D7. Low: `orders.checkout_id` contract
- Declare `on delete restrict` (same as `shop_checkouts.order_id`, `20270102000100:38`). Make the column immutable once set (same pattern as `orders_public_code_immutable`, `20270220000100:60`). Add `check (checkout_id is null or channel = 'site')`. The partial unique index is correct, and no code path deletes checkouts.

### D8. Low: `order_lock` coverage
- All 46 functions that call `order_lock` go through the guard. The batch callers cannot reach an awaiting order: `notify_scan_orders` uses a status allow-list and `pod_events_alert_sweep` only covers orders that have `pod_orders`. So the new raise cannot abort a batch. The design's bypass list misses `finalize_portal_attachment` (`20261012001100`). It is reachable only through a staff-created portal link; add the same reject there.

## Verification of the requested points
- **F1-F9:** F1, F2, F3, F6, F7 (in T1) and F8 are resolved. F4 is resolved, apart from D2 and D3. F5's constraint is in `20270223000100`, but D1 undermines it. F9 is unchanged and sound.
- **Transitions:** there is no regression path. The trigger fires only on a change into `expired`/`failed`, and event apply never moves a checkout out of `paid` or `review` (`20270107000100:133,146`). The one dead state is awaiting + `review` (D2).
- **Number under concurrency:** `nextval` is atomic and `orders.number` is unique (`20261005000800:22`). A settle rollback after promotion leaves a gap in the numbering, which is acceptable. Begin no longer uses up numbers once D1 is fixed.
- **Lock order** (checkout, then session, then order) is the same in settle (`20270111000100:136-141`), event apply (`20270107000100:53,110`), `payment_session_expire_stale` (`:460-462`) and `expire_one` under the caller's checkout lock.
- **Duplicates:** these constraints prevent duplicate rows from a duplicate webhook or two paid sessions: `payments (provider, external_ref)` partial unique, `receivables.order_id` unique, `orders_idempotency_key_uniq` (`20270101000100:21`), `shop_checkouts_order_uniq` and the new unique `checkout_id`. Customer creation is idempotent because it runs under the checkout lock with the replay branch, and its subtransaction rolls back on error. D3 covers the remaining gap.
- **Flag and rollout:** settle chooses its path from the data, so legacy checkouts finish on the legacy path. All legacy rows already have a number, so the trigger does nothing for them. Once awaiting rows exist, the migration cannot be rolled back (the default and NOT NULL cannot return), so rollback means turning the flag off only. State this in the rollout notes.

## Minimal changes
D1 and D2 before merge. D3 and D4 in T3. D5 with O3. D6, D7 and D8 in T1/T3. B1, B2, H1 and H2 still apply.
