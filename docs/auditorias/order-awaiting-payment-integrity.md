# Order awaiting payment: integrity audit (pre-implementation)

Scope: `docs/espacos/shop-order-before-payment.md`, `docs/design/order-awaiting-payment-step1.md`. Read-only review of migrations (latest definitions). No code run. Paths are relative to `supabase/migrations/`.

## Verdict
Step 1 (status, nullable `number`, read filters) is safe to build with one fix (F5). Step 2 is **not safe as designed**: settle's idempotency branch, the prepaid guard and the promotion update must be redesigned first (F1-F4).

## Findings (severity-ranked)

### F1. Critical: settle replay branch is keyed on `shop_checkouts.order_id`
- Evidence: `20270111000100_email_jobs.sql:149-160` returns the stored answer as soon as `c.order_id is not null`. `20270102000100_shop_tables.sql:283` (`shop_checkouts_order_state_check`) allows `order_id` only when `state='paid'`.
- Failure: step 2 links the order at begin, so the constraint must be relaxed or the link moved. If `order_id` is set at begin and the branch is kept, the first real `paid` webhook hits the replay branch: **no payment row, no receivable, order stays `awaiting_payment`, customer charged**. (Constraint kept: begin fails outright.)
- Guard: link via `orders.checkout_id` (or keep `shop_checkouts.order_id` null until paid). Replay branch keyed on `c.state = 'paid' and c.paid_at is not null`, never on the order link.
- Test: begin creates awaiting order, then settle with valid facts gives 1 payment, 1 receivable, order `confirmed`, checkout `paid`. Second identical call gives the same ids and no new rows.

### F2. Critical: `shop_order_create` idempotency returns the awaiting order unpromoted
- Evidence: `20270101000100_order_charges.sql:840-843` returns the existing id for the same key; settle passes `'checkout:' || c.id` (`email_jobs.sql:207-210`), which begin would also use.
- Failure: settle "creates" the order, gets the awaiting one back, records the payment, and the status stays `awaiting_payment`. Then POD gate (`order_not_open`), calendar and reports all skip a paid order. Silent stall.
- Guard: settle runs `update orders set status='confirmed', confirmed_at=now(), number=<next> where id=v_order and status='awaiting_payment'`. Check `found`, and if it fails open a `settle_failed`/`late_payment` exception (no blind update). Re-verify lines and charges against `c.lines`/`c.total_cents` (already done by `settle_total_mismatch`, `:211-214`; keep it).
- Test: settle on awaiting order gives `status='confirmed'`, `number` not null, `order_log` has `awaiting_payment -> confirmed`.

### F3. High: `orders_prepaid_guard` blocks creating the awaiting order
- Evidence: `20270101000100_order_charges.sql:34-38`. Insert with `prepaid` needs `status='confirmed'`, and an update to `prepaid` needs `old.payment_terms='prepaid'`.
- Failure: begin raises `terms_invalid` (or terms stay null and settle cannot set them).
- Guard: allow insert with `status in ('confirmed','awaiting_payment')` and `channel='site'`; keep the update rule.
- Test: insert awaiting+prepaid+site succeeds; awaiting+prepaid+direct fails; update `on_delivery -> prepaid` fails.

### F4. High: promotion vs terminal states (cancel, expiry, late payment)
- Evidence: `cancel_order` only rejects `completed/cancelled` (`20261005000800_orders.sql:695`), so ERP can cancel an awaiting order while its Stripe session is still open. Expiry only touches `shop_checkouts` (`20270105000100_shop_checkout.sql:81`). `v_late` reads the checkout and session state only (`email_jobs.sql:234`).
- Failure: (a) ERP cancels, then the customer pays. Checkout not expired, so `v_late=false` and no exception opens; an unguarded promotion turns `cancelled` back into `confirmed` (state regression), or the payment sits on a cancelled order with no alert. (b) Expiry moves the order out of `awaiting_payment`, then a late webhook arrives: same problem.
- Guard: promotion only from `awaiting_payment` (F2). Any other status: record the payment (never lose money) and open `late_payment` with `order_status` in details. Never auto-confirm. Reject `cancel_order` on `awaiting_payment` (expiry job owns it), or make it also expire the checkout and session first. Allowed transitions: `awaiting_payment -> confirmed | expired(or cancelled)`. Nothing leads back to `awaiting_payment`, and `expired`/`cancelled` never go to `confirmed` automatically.
- Test: cancel or expire, then settle: payment row exists, exception `late_payment` open, status unchanged, `pod_send_gate` contains `order_not_open` and `review_hold`. Also: `expired` event after `paid` leaves `confirmed`.

### F5. High: `orders_number_required` breaks the expiry/cancel transition
- Evidence: step 1 adds `check (status='awaiting_payment' or number is not null)` (design 1.3).
- Failure: when step 3 moves an unpaid order to `expired`/`cancelled`, `number` is null and the CHECK rejects the update, so the sweep (`shop_checkout.sql:388-398`) aborts per row and abandoned orders stay `awaiting_payment` forever. Assigning a number at expiry would burn numbers, the very thing decision 1 avoids.
- Guard: key the check on payment, not status: `check (number is not null or confirmed_at is null)` (shop orders get `confirmed_at` at promotion; ERP orders at `confirm_order`). Drafts already have a number via default; step 2 drops the default only on the shop insert path.
- Test: awaiting order with null number moves to expired/cancelled. A `confirmed` order with null number fails. Duplicate non-null number fails. Many null numbers are allowed.

### F6. High: negative status guards that let an unpaid order be edited or advanced
| Evidence (latest def.) | Effect on `awaiting_payment` |
|---|---|
| `20270117000100_pod_shipments.sql:62` `order_refresh_status` skips only `draft/cancelled/completed` (also inline `:460`, `20270124000100_pod_events.sql:539`, `20270126000100_pod_milestones.sql:230`) | any line/stage change can derive `in_progress/ready/delivering`, skipping promotion |
| `20261015000100_order_line_changes.sql:24-29` `order_lock_for_lines` rejects only `draft` | staff can add, cancel or reprice lines, so the order total drifts from `c.total_cents` and settle fails with `settle_total_mismatch` after the customer paid |
| `20261005000800_orders.sql:299` (update), `:695` (cancel), `:738` (tasks); `20261005001300_fairs.sql:775`; `20261012000400_order_attachments_limits.sql:50,113,145`; `20261012000700_order_art.sql:71` | edits, fair link, attachments, art on an unpaid order |
| `20270202000800_customer_account_erasure.sql:80` `not in ('completed','cancelled')` | an abandoned awaiting order counts as "open" and blocks RGPD erasure until expired |
- Guard: one shared helper `order_assert_paid_or_draft(o)` (raise `order_awaiting_payment`) called in `order_lock` callers above, and add `awaiting_payment` to the skip list of `order_refresh_status`. For erasure, treat `awaiting_payment` past `expires_at` as closed.
- Test: for each ERP write RPC, calling it on an awaiting order raises `order_awaiting_payment`. `order_refresh_status` on an awaiting order is a no-op.

### F7. Medium: POD reference guard is NULL-blind
- Evidence: `20270129000100_pod_reprint.sql:219` (and earlier copies) `if new.reference_id <> o.number || ... then`. With `o.number` null the expression is NULL, so the check is **skipped**.
- Failure: today the gate blocks unpaid orders (`20270114000100_pod_send_gate.sql:53-58`: status allow-list + `pod_order_paid`), so this is defence in depth. But a promoted order whose number assignment failed could get a `pod_orders` row with an arbitrary reference (Gelato duplicate risk).
- Guard: `if o.number is null or new.reference_id is distinct from ... then raise`. Add `order_number_missing` to `pod_send_hard_blockers`.
- Test: inserting a `pod_orders` row for an order with null number raises.

### F8. Medium: customer row created per unpaid checkout
- Evidence: settle inserts a new `customers` row each time (`email_jobs.sql:178-188`). `shop_order_create` requires `p_customer` (`order_charges.sql:845`).
- Failure: if begin creates the order (and so the customer), every abandoned checkout leaves a customer with PII. That pollutes the ERP customers list and lifetime value (`customers.functions.ts:347` filters orders, not customers) and widens the RGPD footprint.
- Guard: create the order with `customer_id` null at begin (column is nullable, `20261005000800_orders.sql:24`) and attach the customer at promotion; or purge customers whose only orders expired within the retention window.
- Test: abandoned checkout after the sweep: 0 new rows in `customers`.

### F9. Low: duplicate charge and double sessions
- Evidence: sibling loop `email_jobs.sql:245-259` and replay `duplicate_charge` `:152-157` are sound once F1 keys replay on `state='paid'`. `payments` unique `(provider, external_ref)` (`:226`) blocks a duplicate row.
- Guard: keep both. "Pay again" must expire the old session (API) before inserting a new `payment_sessions` row, as the plan says.
- Test: two sessions, both paid: 1 order, 2 payments only if two distinct refs (second one under the `duplicate_charge` exception), and the second never promotes anything.

## Verified safe (no change needed)
`receivables.order_id` is unique (`20261005000900_payments.sql:23`). `orders_receivable`/`orders_cost_estimates` (`payments.sql:400`, `costs.sql:277`) are AFTER UPDATE and never fired for shop orders (born `confirmed` by INSERT). Settle creates the receivable explicitly (`email_jobs.sql:216-219`). **Do not** widen these triggers to `awaiting_payment`: the receivable would be created with the order's `deposit_cents/due_date` before settle, and settle would reuse it. Note: shop orders today get **no** `order_item_cost_estimates` (pre-existing margin gap, separate from this feature; flag to `financial-auditor`). `confirm_order` no-ops on non-draft (`orders.sql:358`). POD gate, `shop_orders_without_invoice`, `paid_orders` analytics, calendar, dashboard and customer cancel are allow-list or payment-based (matches design 3A). Weekly cap counts checkouts, not orders (`20270203000300_market_restructure_global_cap.sql:12-15`).

## Required before step 2
F1, F2, F3, F4, F5 (adjust step 1 check now), F6 guards. F7 and F8 in the same change set. Money/webhook tests above go to `test-designer`.
