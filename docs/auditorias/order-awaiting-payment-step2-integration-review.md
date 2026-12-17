# Order awaiting payment, steps 2-3: integration review

Scope: `docs/design/order-awaiting-payment-step2.md`, `docs/espacos/shop-order-before-payment.md`, audit `order-awaiting-payment-integrity.md`. Read-only. Paths under `supabase/migrations/` unless noted.

**Verdict: approve with changes.** Webhook-is-truth, replay keyed on `state='paid'`, promote-only-from-awaiting, trigger-driven cancel and the flag design are sound. One blocker (B1) and one production gate (B2) must be closed first.

## Verified against Stripe docs
- Webhooks are required for fulfillment; handle `checkout.session.completed` and `checkout.session.async_payment_succeeded`, and check `payment_status` (unpaid on completion for delayed methods); `async_payment_failed` should be handled. <https://docs.stripe.com/checkout/fulfillment>
- Session default expiry 24 h, minimum `expires_at` 30 min; an expired session is no longer accessible and fires `checkout.session.expired`. <https://docs.stripe.com/payments/checkout/abandoned-carts>
- Consequence: a card payment cannot start on an expired session. The late-payment risk is (a) payment in flight at expiry, (b) delayed methods already `completed`, (c) a superseded session still open (begin stale loop).
- NOT verified (fetch returned no per-method data): MB Way and Multibanco deadlines. Keep `[confirmar]`.

## Blockers

### B1. T4 answered: the shipping snapshot triggers break the awaiting order (High, near-certain)
- Evidence: `20270216000100:1229-1231` (and `20270209000400:65-67`) copy the checkout's shipping snapshot into the order at INSERT only if `c.state in ('awaiting_payment','processing','paid','review','expired')`. Begin inserts the checkout without a state (`20270219000100:321-326`, so `created`) and would insert the order in the same transaction. Result: shipment method, price, ETA, options and `shipment_live_quote_id` stay null. `orders_shipping_guard` (`20270209000400:104`, `20270216000100:1260`) then makes them immutable on UPDATE, so promotion cannot fix it, and `orders_live_shipping_cost_trg` (AFTER INSERT, `:1256`) writes no `order_shipping_costs` row. Outcome: paid order with no shipping snapshot or cost, so the POD send gate or shipping margin is wrong.
- Fix: add `'created'` to the state list in the latest `orders_shipping_snapshot` (recreate from `20270216000100:1209`). Add a test: begin with flag on gives an order whose `shipment_*` and `order_shipping_costs` equal the checkout's.
- Other T4 results: no AFTER INSERT triggers on `orders`/`order_items` assume confirmed (only `orders_live_shipping_cost_trg`); BEFORE INSERT ones are neutral (`orders_currency_guard`, `order_items_art_approval`, `order_items_code_description`, `orders_physical_base`). The AFTER UPDATE OF status triggers are keyed on `old.status='draft'` (`20261005000900:400`, `20261005001100:277`) or `completed` (`20261005001000:457`), so `awaiting_payment -> confirmed` fires none: no duplicate receivable. Side effect: no `order_item_cost_estimates` for shop orders (pre-existing gap, already flagged to financial-auditor).

### B2. No caller for `/api/jobs/tick` (production gate)
- Evidence: route exists (`src/routes/api/jobs/tick.ts`); no scheduler calls it (`docs/espacos/scheduled-jobs-and-cron-api.md` section 1). Without it the sweep never runs, so a begin whose Stripe session was never created leaves an immortal unpaid order and an open `created` checkout.
- Required before flag on in prod: scheduler calling tick (authenticated, secret server-only), `shop.expire_orders` registered, an alert if the oldest `awaiting_payment` order is older than `expires_at + grace + 1 h`.

## High

### H1. Sweep order: DB expiry before Stripe expiry (3.6)
- Design returns session ids after `shop_checkout_expire_one`, then the TS handler expires at Stripe. Between the two a customer can still pay a session the DB already cancelled (same for the begin stale loop, which already returns `staleExternalIds`). Outcome: money taken, order `cancelled`, `late_payment`.
- Fix: for sweep, call Stripe `expire` first and treat "already complete/processing" as skip (leave DB untouched); only then expire in DB. For the begin stale loop keep one transaction but make the late path (H2) the safety net.

### H2. Late payment default must be refund-proposed, not keep (O2)
- The cancelled-order late path records payment plus receivable on a cancelled order. `receivable_create` (T5 answered) has no order-status check (`20270101000100:235-263`) and the cancel trigger only fires on transition, so it works, but pass `p_base` explicitly (never `order_totals` of a cancelled order). `payments` need a receivable, so keep the receivable. Revenue stays excluded because the order is `cancelled`, but cash received on a cancelled order must appear in a finance exception view. Recommend O2 = refund by default via Stripe API by an authorised person; reinstating is an explicit manual action. The design's "existing refund-orphans path" is not verified; confirm it exists.
- Existing `v_late` (`20270111000100:234`) only reads checkout and session state; the design's order-status check (3.4.4) must be added there too, since an order cancelled by the trigger while the checkout is still `paid`-able can occur only after `expired`, so confirm `v_late` and 3.4.4 cannot disagree.

## Medium

### M1. Delayed methods (MB Way, Multibanco, transfer)
- `completed` with `payment_status=unpaid` must keep checkout `processing` (not paid, not expirable by the new sweep). Only `payment_session_expire_stale` (24 h) then cancels the order. A Multibanco voucher may outlive 24 h (not verified), so the order would be cancelled and a later success becomes `late_payment` with real money. Require per-method TTL (O1) before enabling those methods with the flag; `async_payment_failed` must map to `failed` (trigger then cancels with `payment_failed`).

### M2. Number and Gelato reference
- `orderReferenceId` derives from `orders.number` (`20270129000100:219`). Number is assigned only at promotion (good: deterministic, no burn). F7 hardening (null number blocks `pod_orders`, `order_number_missing` blocker) is mandatory and must ship in T1, not "same change set later".

### M3. Duplicate sessions
- Sibling expiry and `duplicate_charge` are kept; the "pay again" session (step 4) must expire the old Stripe session first, then insert the new `payment_sessions` row. Add a test with both sessions paid: one promotion, one `duplicate_charge`, refund proposal for the second.

## Low
- Stripe metadata should carry `checkout_id` and `public_code` for support only; never read them as truth.
- Flag toggled off with open awaiting orders: tick and sweep must not be gated by the flag (design says so; add a test).
- Idempotent `shop.expire_orders` dedupe key per 10-min bucket is fine; ensure the handler tolerates Stripe 404/"already expired".

## Minimal changes required
1. B1 snapshot trigger fix plus test.
2. B2 scheduler and stale-order alert before prod flag.
3. H1 Stripe-expire-first in the sweep.
4. H2 refund-by-default decision and explicit `p_base`.
5. F7 inside T1; per-method TTL answer before enabling async methods.

## Tests to add
Begin (flag on): shipping snapshot and cost row present; settle promotion with duplicate webhook; `expired` after `paid`; paid after sweep-cancel gives one payment, order stays cancelled, exception, no email, no POD; `async_payment_failed` cancels with `payment_failed`; `completed`+unpaid does not promote; two sessions paid; sweep skips `processing`/`review`; flag off with open awaiting orders still swept.
