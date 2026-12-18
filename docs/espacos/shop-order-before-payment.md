# Order created before payment

Status: **implemented behind a flag, not enabled.** `shop_settings.order_before_payment_enabled` is `false` by default; with it off, checkout behaves as before (order created at settlement). Critical zone (checkout, Stripe webhook): reviewed by `ecommerce-integrations`, `financial-auditor`, `security-analyst` and `data-integrity-auditor`.

Sections below "Today (evidence)" through "Impact" are the original proposal and design notes. Where they differ from "Final decisions" here, the decisions win (for example the 24 h lifetime replaces the 45 min TTL of Decision 3). "Today (evidence)" describes the flag-off path.

## Where things are

- Migrations: `supabase/migrations/20270223000100` to `20270223000900` (`order_awaiting_payment*`).
- Design: `docs/design/order-awaiting-payment-step1.md`, `-step2.md`, `-ui.md`, `-tests.md`.
- Audit reports: `docs/auditorias/order-awaiting-payment-*.md` (step, T1 to T9b reviews).
- Pending owner items: `docs/espacos/shop-pending-decisions.md`.
- Scheduler contract: `docs/espacos/scheduled-jobs-and-cron-api.md`.

## Final decisions

Source: `shop-pending-decisions.md` (the full table, including open items, lives there).

- Order number assigned at payment (`orders.number` is null while unpaid; `public_code` is the reference). Gaps after rollback still possible (accountant to confirm).
- Unpaid lifetime 24 h (Stripe Checkout maximum). Expiry sweep is Stripe-first with a 15 min grace; job kind `shop.expire`.
- New order statuses `awaiting_payment`, `expired`, `failed` (terminal; never deleted). Unpaid orders are excluded from revenue, receivables, reports, analytics, calendar, POD and invoices.
- Late payment on an expired/failed order: manual review, refund proposed by default; customer email only after staff decide (email still to build).
- Max 5 awaiting orders per account. Only the signed-in account that owns the checkout may pay or resume. Unpaid expired/failed orders visible in the account for 30 days.
- Retention: checkout personal data scrubbed after 90 days (`shop_orders_unpaid_scrub`).
- Card and wallets only at launch; MB Way, Multibanco and transfer stay off until per-method deadlines exist.
- Return page polls up to 60 s, then "confirming payment" with a link to the account.
- ERP: own route `/admin/orders/awaiting`; actions `orders.view_awaiting` and `orders.resolve_awaiting`, not auto-granted, to be assigned to administrators.
- Two late payments on one order: keep the `duplicate_charge` block; resolve the exception first, then refund.

## How to enable safely

Do not turn the flag on in production until all are done:

1. `memoria-print-api` (sibling repo, already built) calls `POST /api/jobs/tick` every 1 min and alerts through `/health`. `shop.expire` is enqueued every 10 min by pg_cron (`shop-expire`, migration `20270223001000`, key `shop.expire:<10-min bucket>`). Deploy that service with the prod `JOBS_TICK_SECRET` and point an uptime monitor at its `/health`.
2. `orders.view_awaiting` and `orders.resolve_awaiting`: the system `admin` role has them implicitly (`has_action` is true for `is_admin()`); no role is granted them in `role_actions`. Grant them to another role only deliberately.
3. Local `npx supabase db reset`, then `npm run check:consistency`, `npm run db:types` (empty diff) and SQL tests `L105`, `L106`, `L88`.
4. Stripe test-mode run: pay, abandon (expiry), pay after expiry (review), duplicate session.
5. Owner reviews the open items in `shop-pending-decisions.md` (known gaps: late-payment email, concurrency tests, checkout PII readable with `shop.view`).
6. Turn the flag on through `shop_settings_set` (the change is logged).

## ERP runbook

- List: `/admin/orders/awaiting` (needs `orders.view_awaiting`). Shows awaiting, expired, failed and review cases. Buyer name and email are visible only with `orders.resolve_awaiting`.
- Review cases (late payment, amount or currency mismatch, settle failure): open the case, then resolve it with a reason (min. 3 characters). Resolving closes an order still awaiting payment as `failed`; it never pays it.
- Resolve first, then refund: the refund is requested only after the review is resolved. Refunds follow the normal flow in [Pagamentos](../modulos/pagamentos.md).
- Payment exceptions (for example `duplicate_charge`) stay open, and keep blocking refunds, until closed with `payment_exception_resolve_staff`.
- [confirm] exact button labels in the UI; see `docs/design/order-awaiting-payment-ui.md`.


## Today (evidence)

- Before Stripe, the server stores a `shop_checkouts` row: lines, totals, address, customer, terms. States `created -> awaiting_payment -> processing -> paid | expired | failed | review` (`20270102000100_shop_tables.sql:234`).
- No order exists yet. `order_id` is set only when `state = 'paid'` (`shop_checkouts_order_state_check`). The order is created at settlement from the Stripe webhook (`shop_checkout_settle`, `20270111000100_email_jobs.sql:86`).
- So a paid checkout is not lost if the webhook is late: the stored checkout is the source. The gap is that the team sees no order and the customer has no order number until payment is confirmed.

## Owner request

When the customer confirms items, address and shipping and goes to pay, create the order first with state "awaiting payment", then redirect to Stripe. Payment confirmation (webhook) moves it to paid. Reason: if the system and Stripe fail between the two steps, a paid customer must still have an order.

## Proposed flow

1. Server recalculates cart, price, shipping (as today), creates checkout and order `awaiting_payment` in one transaction, same idempotency key.
2. Stripe session is created with the order id in metadata; its id is stored on the order.
3. Webhook (signature on raw body, event stored first, idempotent) moves `awaiting_payment -> paid`. Browser return never confirms payment.
4. Expiry or failure moves it to `expired` or `failed` (never deleted). Unpaid orders are cancelled by the existing expiry job.
5. Stripe paid but order missing or inconsistent: state `review`, alert, never lost.

## Rules (must hold)

- Pay first, produce later: nothing goes to Gelato until `paid`.
- An unpaid order must not count as revenue, receivable, stock reservation (unless owner wants a hold), production, or "orders" in analytics and reports. Every consumer filters by state.
- Customer emails: order confirmation only after `paid`. Awaiting-payment page and "pay again" link are allowed.
- Review request email (see `shop-product-page-plan.md`) only for paid, delivered orders.
- Order number: decide whether `awaiting_payment` orders consume a number (gaps in numbering) or get it on payment. Owner and accountant decide.
- Abandoned orders: retention and cleanup rule needed (personal data, RGPD).
- `payments` stay immutable; refunds unchanged.

## Decisions (recommended)

Recommendations from code and docs research. Product and fiscal points stay with owner/accountant.

1. **Order number: assign at payment; show `public_code` before.**
   - Why: `orders.number` is a gapless-looking `OS-YYYY-NNNN` from `order_number_seq` used as column default (`20261005000800_orders.sql:18-23`); sequences never roll back, so unpaid orders would burn numbers. `orders.public_code` (`MP-XXXX-XXXX`, random, immutable, `20270220000100_order_public_code.sql`) is already the customer-facing reference and carries no gap semantics.
   - So: the awaiting-payment order has `public_code` only; `number` is filled on `paid` (nullable until then, or a separate sequence only at settle). Customer pages, emails and "pay again" links use `public_code`.
   - Confirm: owner accepts `number` being null while unpaid. Accountant: whether PT fiscal documents need gapless numbering is about invoices (the ERP issues none, `CLAUDE.md` §4), not orders; do not assume.

2. **Reservation: none.**
   - Why: external-supply (Gelato) variants have no stock and no reservations (`ecommerce-gelato-pagamentos.md:287`); carts do not reserve (`:248`). Stock tables exist (`20261005000700_stock.sql`) for in-house items only, and `shop_checkout_settle` never touches them (`20270111000100_email_jobs.sql:86-275`).
   - So: no hold. Re-validate availability, price and shipping at pay time (existing recalculation) and in settle.
   - Confirm: owner, only if a future in-house stock item is sold in the shop (then a hold with the same TTL).

3. **Lifetime: reuse `shop_settings.checkout_ttl_minutes` (default 45, min 31).**
   - Why: it already bounds `shop_checkouts.expires_at` (guard `20270105000050_shop_checkout_guard.sql`; trigger checks `expires_at <= ttl`) and Stripe Checkout `expires_at` must be 30 min to 24 h after creation (<https://docs.stripe.com/api/checkout/sessions/create>); `20270219000100_checkout_reuse_min_lifetime.sql` reuses a checkout only with more than 31 min left.
   - So: order expires with its checkout via the existing expiry job (`shop_checkout_begin` expiry loop, `20270105000100_shop_checkout.sql:390`). `awaiting_payment` and `processing` stay live past `expires_at` because a late webhook can still pay (`20270212000300_account_checkout_review_fixes.sql:2`); a late paid event on an expired order goes to `review`/`late_payment` exception (settle, `email_jobs.sql:234-243`), never auto-cancelled.
   - Confirm: owner, longer TTL for async methods (MB Way, Multibanco, bank transfer): not verified in Stripe docs yet, deadlines per method needed. Retention of expired orders (RGPD): owner/legal.

4. **Resume on the same order (not restart).**
   - Why: one order, one `public_code`, no duplicates; `shop_checkout_begin` already reuses the open checkout (`20270219000100...:298`) and idempotency key per attempt; `payment_sessions` supports several sessions per checkout and settle expires siblings and flags `duplicate_charge` if two are paid (`email_jobs.sql:245-259`).
   - So: "pay again" creates a new Stripe session for the same order only if the previous one is `expired`/`canceled` (expire the old via API first, else two payable sessions); with under 31 min left, restart the order (cart still intact) instead of a short session. Never edit lines or totals on a resumed order.
   - Confirm: none for owner; test the double-session race.

5. **ERP: separate "Awaiting payment" list; excluded everywhere else.**
   - Why: `orders.status` already has `draft` (stale-draft alert in dashboard, `20261005001800_dashboard.sql:32`; `draft` filter in `src/lib/erp/orders/schemas.ts:27`) so reusing it would pollute that meaning; use a new status `awaiting_payment` (plus `expired`/`failed` or map to `cancelled` with reason).
   - Must filter out (verify each): receivables/payments creation, `order_totals`-based reports and dashboard (`20261005001200_reports.sql`, `001800_dashboard.sql`), calendar due dates (`002200_calendar.sql`, `20261005000800_orders.sql:825`), costs margin (`src/lib/erp/costs/costs.functions.ts:255,421`), fairs (`fairs.functions.ts:296`), customers lifetime value (`customers.functions.ts:347`), shop analytics `paid_orders` (`20270202002800_shop_analytics.sql:151`), customer account lists and reorder/cancel (`20270202000500`, `002000`), POD send gate (`20270114000100_pod_send_gate.sql`), invoices (`20270112000100`), email jobs, order library.
   - Confirm: owner, who may see the list (new `Action.Orders.*` permission, not auto-granted).

## Touch points

- SQL: `shop_checkout_begin` (create order in awaiting state, same transaction and idem key), `shop_checkout_settle` (promote the existing order instead of `shop_order_create`; keep `v_ref`/`external_ref` idempotency; assign `number`), `shop_order_create` (accept awaiting state, no receivable), expiry loop (`20270105000100:390`), `orders` status check + `shop_checkouts_order_state_check`, `order_totals` consumers above, `has_action` on the new list function, RLS.
- TS: `src/lib/erp/orders` (`schemas.ts`, `types.ts`, `orders.functions.ts`, list UI), `src/lib/shared/auth/actions.ts`, Stripe session creation (order id in metadata, `client_reference_id`), `npm run check:consistency` for enum parity, `db:types`.
- Docs: `pagamentos.md`, `vendas.md`, `ecommerce-gelato-pagamentos.md`.

## Incremental sequence

1. Migration: status `awaiting_payment`, nullable `number` until paid, filters on every consumer above (no behaviour change yet; flow still creates orders at settle).
2. `shop_checkout_begin` creates the awaiting order; settle promotes it (feature flag on `shop_settings`).
3. Expiry/failed transitions and the `late_payment` path for the awaiting order.
4. ERP "Awaiting payment" list + permission; resume-payment endpoint.
5. Emails: confirmation only on `paid`; pay-again link.

## Test scenarios (money/webhook)

- Duplicate webhook: one payment row, one number, one confirmation email.
- Webhook before browser return and browser return without webhook: only webhook marks paid.
- Out-of-order: `expired` event after `paid` does not regress state.
- Paid after expiry: order goes to review, payment recorded, no Gelato send.
- Retry of begin with same idem key: one order. Different cart: new order, old one expired.
- Two sessions paid for one order: `duplicate_charge` exception, no second payment/order.
- Amount or currency mismatch: no promotion, exception opened.
- Unpaid order absent from reports, receivables, analytics, POD send, calendar.
- Gelato send blocked until `paid`.

## Impact (hypotheses, to confirm by `software-architect`)

New order state and transitions, change in `shop_checkout_begin` / settle, filters in ERP lists, finance and analytics reads, email triggers, docs `pagamentos.md` and `vendas.md`, `ecommerce-gelato-pagamentos.md`.
