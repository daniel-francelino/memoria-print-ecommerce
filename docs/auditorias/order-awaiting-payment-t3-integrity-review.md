# Order awaiting payment, T3/T4 settle + close: data integrity review

Scope: uncommitted `supabase/migrations/20270223000400_order_awaiting_payment_settle.sql` (S), `20270223000500_order_awaiting_payment_close.sql` (C), `supabase/tests/L108.sql`, `L109.sql` (T109), against `docs/design/order-awaiting-payment-step2.md` rev 3 (3.4-3.7, 1 table, 5, 7). Read-only: no test or DB command was run; every claim comes from reading the SQL.

**Verdict: APPROVE WITH CHANGES.** No path was found where money ends up recorded on an `expired`/`failed` order with no exception, and no path assigns a number to an unpaid order. Two medium retention gaps and one medium resolve-state gap must be fixed before the flag goes on in production.

## Verified (evidence)

- **Lock order, checkout then session then order, holds everywhere:** settle (S:44, 48, 108, siblings 256-260 in id order); `gateway_event_checkout_lock` (`20270107000100:53-55`); `payment_session_expire_stale` (`20270107000100:460-462`); `shop_checkout_expire_checked` (C:54, then `expire_one` session -> checkout row already held); `shop_checkouts_expire_due` (`20270105000100:394`); begin stale loop (`20270223000300:397-413`); resolve (C:78, 82, 89). `expire_one` locks the session before the checkout (`20270105000100:71-81`), but every caller already holds the checkout lock, so the effective order is unchanged.
- **Paid webhook vs sweep:** both serialize on the checkout row. If the sweep goes first, the checkout is `expired`, the trigger moves the order to `expired`, and settle then takes the late path (S:113-167): it records the payment once (`on conflict`, S:138), opens `late_payment` (S:161), and sets the receivable due to 0 (S:143). If settle goes first, the checkout is `paid`, so `expire_checked` returns null (C:55), and `expire_due` and the candidates exclude it (state filter re-evaluated under `for update`). Any failure inside the late block rolls back the payment insert and the handler opens `settle_failed` (S:287-316). If the open itself fails, `gateway_event_checkout` opens or retries (`20270107000100:168-176`). **Result: an order cannot end `expired`/`failed` with a `payments` row and no open exception.** A promoted order cannot be expired later: `paid>expired` is not an allowed checkout transition (`20270216000100:856-860`), and the trigger only matches `awaiting_payment` (C:10).
- **Close trigger (C:1-23):** it fires only on a real state change to `expired`/`failed`. It updates only `status = 'awaiting_payment'` and writes one log row only when a row changed, so a second fire or a second expiry is a no-op (T109:220-225, 263). It never touches `confirmed`+ orders. The begin inline close (`20270223000300:417-423`) now always finds the order already closed by the trigger: it is dead code, but there is no double log.
- **No number on unpaid orders:** `orders_number_assign` assigns only on an insert of a paid status or on `awaiting_payment -> confirmed` (`20270223000200:23-26`). `orders_number_status_check` (`:17-18`) makes `expired -> confirmed` fail, because the number stays null, so a direct resurrection to a paid status is impossible at the DB level. T109:217-219 checks `order_number_seq` is unchanged.
- **Duplicate webhook uniqueness:** `payments_provider_ref_uniq` (`20261201000100:38`); `receivables.order_id unique` (`20261005000900:23`); `orders_checkout_id_uniq` (`20270223000200:2`); `payment_exceptions_dedupe_uniq` (`20261202000100:236`); `payment_sessions_one_active_checkout_uniq` (`:101-103`, so only one live session per checkout and the candidates' "latest session" is the only one); `shop_checkouts_order_uniq`. Replay arms S:67-92.
- **Scrub never touches money or open exceptions:** it excludes open exceptions on any session of the checkout (C:157-159) and `receivable_received <> 0` (C:160-161). Rows are locked with `skip locked` (C:164). It is idempotent through `delivery_address/notes is not null` (C:156; T109:319). Because the late settle locks the order (S:108), a concurrent scrub skips it.
- **Candidates:** limit 1..500, grace >= 0 (C:29). Rows with `processing` are excluded (C:41); `review`, `paid` and `failed` are excluded by the state filter (C:39).

## Findings (severity-ranked)

### M1. Checkout PII is never scrubbed (retention gap vs D-O3, 90 days)
Evidence: the scrub only nulls `orders.delivery_address/notes` (C:166). `shop_checkouts.customer_email`, `customer_name`, `customer_phone`, `ship_to` and `client_ip_hash` are frozen by `shop_checkouts_guard` (`20270216000100:772, 848-853`; only `state, paid_at, order_id, cart_id, account_id, updated_at` may change). `ship_to`, `customer_email` and `customer_name` are `not null` with checks (`20270102000100:257-261`). No migration deletes or redacts `shop_checkouts` rows, and `orders.checkout_id ... on delete restrict` blocks deletion anyway. Design 5 lists these fields as scrubbed. As written, the PII of every unpaid checkout is kept forever, and the privacy notice ("90 days") would be false.
Minimal fix (new migration):
- Add `scrubbed_at timestamptz` to `shop_checkouts`.
- In the guard's UPDATE branch, allow exactly the fields `customer_email, customer_name, customer_phone, ship_to, client_ip_hash, scrubbed_at` to change only when all of the following hold:
  - `current_setting('app.checkout_scrub', true) = '1'`;
  - `old.state in ('expired','failed')`, `old.paid_at is null` and `old.scrubbed_at is null`;
  - the new values are fixed redaction placeholders: email `redacted+<id>@invalid`, name `-`, phone null, `ship_to` reduced to `{"country":...}`, ip null.
- Relax or adjust `shop_checkouts_ship_to_check` if the reduced `ship_to` does not pass it.
- In the scrub, `set_config('app.checkout_scrub','1',true)` and update the checkout under the same exclusions as the order. Use `scrubbed_at is null` for idempotency.
Regression test: T109 o9 asserts the checkout email, name, phone and `ship_to` are redacted and `client_ip_hash` is null. A second run is a no-op. A direct update without the setting raises `checkout_immutable`. A `paid`/`review` checkout is untouched.

### M2. Orders whose checkout is `review` are never scrubbed, even after refund and resolution
Evidence: C:162 excludes `k.state = 'review'`. `review` only exits to `paid` (`20270216000100:860`), and resolve leaves the checkout in `review` (C:63-110; T109:294). Every expired/late-paid or mismatch order therefore keeps its address forever, even with received = 0 and every exception resolved. The money (C:160-161) and open-exception (C:157-159) checks already protect what C:162 was meant to protect.
Fix: drop C:162, or replace it with "no open exception and received = 0", which is already present.
Test: after `pg_temp.refund_all` on the o1 late payment and `payment_exception_resolve_staff`, set `cancelled_at` back 100 days. The scrub then nulls the address.

### M3. Resolve can close an order whose checkout and Stripe session are still live
Evidence: resolve requires any open `late_payment/amount_mismatch/currency_mismatch/settle_failed` on the checkout's sessions (C:83-88). It does not check checkout state or session liveness. Example: `settle_failed` with reason `session_not_attached` (`20270107000100:103-108`) leaves the checkout `created`/`awaiting_payment` and the session open. Resolve then sets the order to `failed` (C:93-98) while the customer can still pay. A payment would go through the late path: it is recorded, an exception is opened, and nothing is lost, but the customer is charged for an order already marked failed. Likewise, after an amount mismatch, the session stays `open` in the DB (S:304-306 only marks it `succeeded` on a matching amount) and nothing ever closes it.
Fix: in resolve, when the order is `awaiting_payment`, also expire the live sessions and move a `created/awaiting_payment/processing` checkout to `failed` under the locks already held. The trigger then closes the order. Return the external ids so TS can expire them at Stripe. Alternatively, refuse with `checkout_live` unless the checkout is `review/expired/failed`.
Test: open `settle_failed` on a live checkout, resolve, then assert the checkout is `failed`, the session is not live, and a later settle returns `review`/`late_payment`.

### L1. Resolve is not log-idempotent and leaves exceptions open by design
A repeated resolve on a non-awaiting order logs `review_resolved` each time (C:100; T109:285 calls it twice). This differs from design 3.4.6 ("resolves the exception"): exceptions stay open until `payment_exception_resolve_staff` (gated by `payments.resolve`, `20261207000100:93`). That is acceptable because the open exception keeps refunds/scrub honest. One gap remains: a staff user can resolve a `late_payment` exception without refunding. Money stays protected by C:160 and by `to_refund` on the receivable, but nothing alerts anyone afterwards. Fix: log only on state change, update design 3.4.6 to say so, and optionally have the review list also show `to_refund > 0` receivables of unpaid orders.

### L2. Amount/currency-mismatch money stays outside the ledger
Pre-existing behaviour: no `payments` row is written. Once staff resolve the exception, nothing in the DB shows that a charge exists at Stripe. This needs the runbook "refund at Stripe, then resolve". No change asked in T3.

### L3. Candidate row locks are cosmetic
`for update ... skip locked` inside an RPC (C:44) is released when the RPC returns, before the Stripe call. Two sweeps can process the same checkout. This is safe: Stripe expire is idempotent and `expire_checked` returns null the second time (T109:263). The design says "read-only", but the function takes locks. `expire_checked` does not re-check grace (C:55). `checkout_in_progress` from `expire_one` is not caught, so per-row isolation depends on TS making one RPC per row (T6 must assert this).

### L4. No DB-level guard against `expired/failed -> awaiting_payment` or between unpaid statuses
Only definer functions write orders (no write RLS), and `orders_number_status_check` blocks moves to paid statuses. Defence in depth: add a BEFORE UPDATE OF status trigger that raises when `old.status in ('expired','failed') and new.status <> old.status`.

### L5. Scrub vs a very late payment
If the scrub runs first, a later late settle records money on an order with a null address. This is harmless for refunds and practically unreachable, because the Stripe session lives at most 24 h.

## Test gaps
- T109 closes `o2` with a direct UPDATE instead of `gateway_event_checkout` `payment.failed`. Add one event-level case.
- There is no concurrency test (settle vs `expire_checked`, two sweeps). It needs two sessions, so it cannot go in a single rollback file. Request authorisation and an isolated DB.
- The scrub cases M1 and M2 above are missing, and no case covers resolve on a live checkout (M3).

## Required before the production flag
Fix M1, M2 and M3 with their tests. L1 needs a design-doc update. The rest is optional.
