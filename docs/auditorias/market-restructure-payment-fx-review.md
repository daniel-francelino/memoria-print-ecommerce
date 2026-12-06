# Payment FX records review (Phase C step 12, sections 7.6 / 7.6b)

Scope: read-only static review of the staged diff. Nothing executed (no DB, no network, no tests). L82.sql was not read line by line (only sized); its assertions are unverified here.

**Verdict: Ready with adjustments.** No blocker. No section 4 guarantee is touched.

## 1. Section 4 guarantees and the `request()` move
- Webhook path (signature on raw body, event stored before processing, fast 2xx) is not in the diff. Payments, refunds and disputes are only read by the new code, never edited. New reads are GET only, so there is no new charge or refund path and no idempotency key is needed.
- `stripe/http.ts:42-91` is a verbatim move of the old `request()`/`readErrorType`/`unexpected` from `stripe-gateway.ts`. I compared the removed lines with the new file and found the same:
  - headers: Bearer, `Stripe-Version`, `Idempotency-Key`, and `Content-Type` on POST only;
  - `redirect: "error"`, the abort timer, and the timeout default;
  - error mapping through `paymentErrorFromStatus` with `idempotencyError` and `write`;
  - `outcomeUnknown = write`, and `clearTimeout` in `finally`.
- Nothing logs the key, the headers or the body. `StripeFetch` is re-exported, so the public type is unchanged. Behavior is preserved.

## 2. SQL (`20270203000800_payment_fx_records.sql`)
Confirmed:
- Append-only: update and delete are blocked (:49-50), truncate is blocked (:51-52), and the `payments`, `payment_refunds` and `payment_disputes` FKs use `on delete restrict`.
- Uniqueness is `(provider, balance_transaction_id)` (:35).
- Constraints cover `net = gross - fee`, the payment sign, and the kind/link combinations. The function repeats these checks.
- Ownership is checked: the payment must be a receipt from the same provider. A refund must be `succeeded` and match `original_payment_id`. A dispute must match `payment_id`. The currency and amount of the charge must equal the stored row.
- Grants: `revoke all` from public, anon, authenticated and service_role on the table, then `select` to authenticated only. Read is gated by the `payments.view` policy. Both functions are `security definer` with a pinned `search_path` and `execute` for service_role only. No new Action is added.
- Replay: `on conflict do nothing`, then an equality check. A BT replayed for a different payment, kind, link, gross or currency raises `gateway_record_invalid`.

Findings:

**M1. Pending-query starvation.** :175-214 take the newest 20 per kind in a 14-day window, ordered by `desc`. Items that stay unrecorded keep occupying those 20 slots. This happens when the BT is not available yet (readers return null), when a candidate keeps mismatching (`fx-record.ts:64-68`), or when a refund stays pending. 20 such items block every older one, and the older ones fall out of the window silently. Fix, any of these:
  - order the oldest first;
  - or rotate, using an attempt counter or `last_attempt_at` kept on a side table (the records table is append-only);
  - or exclude items younger than 1 minute and raise an alert (`payment_exceptions`) when an item exits the window unrecorded.

**M2. Silent expiry.** Anything unrecorded after 14 days is dropped without a trace, so settlement and fee data are lost for margin reporting. Fix: log or raise an exception row when an item exits the window, and give the window a backfill path.

**M3. Rate direction mismatch.** Stripe's `exchange_rate` (BT) multiplies the source amount to get the target amount. That is the direction presentment to settled, per my recollection of the Stripe docs, which I did not re-verify. `reference_rate_micro` is settled to presentment (:7-8, :136-139). When calibrating `fx_buffer_bps`, the two must be compared as inverses. Fix: document the convention next to both columns, or store the inverse. Verify against a test-mode charge. Keep `[confirmar]`.

**L1. Replay does not compare fee, net, presentment amount or `fx_rate`.** A replay with a different fee is accepted and returns the old id. This is acceptable, because the existing row is immutable and never overwritten, but a drift would go unnoticed. Optional: raise an exception on a fee mismatch.

**L2. `v_checkout` can be null and is not filtered by checkout.** The receivable-to-order join takes `limit 1` without an order. This is acceptable if one checkout per order is guaranteed. Confirm that the guarantee exists.

**L3. pg_cron block.** :225-239 catch only the listed SQLSTATEs. Other failures abort the migration, which is the safe direction. The dedupe key `floor(epoch/600)` gives at most one job per 10-minute window. A job that crashes mid-window is not retried until the next window, which is fine.

**L4. `payment_fx_pending` accepts `p_window` from the caller.** Only service_role can call it, so the risk is low. Consider a cap.

## 3. Fail-closed, logs, PII
- Every Stripe response goes through zod, and a failed parse throws `unexpected`. Unexpanded BTs and mismatched ids or sign throw rather than guess (`stripe/settlement.ts:128-130`, :92-94). Bad rates throw (:74-83). IDs are validated by pattern before use in a path (:136, :156, :170).
- The handler logs only the tag, the payment UUID, the kind or `errorLabel` (name and code). No secrets, no amounts, no PII, no card data. The table holds no card data.
- The handler makes the job fail when any candidate errors. The batch keeps going and the job is retried. Good.
- **L5.** The key goes through `resolveStripeSecretKey` on each run. This is fine, but the new reader does not enforce the livemode-versus-key check that the gateway has (`livemodeOfKey`). The reads are GET-only, so the risk is low. A live key against test rows would return 404s, and those would fail the job repeatedly. Suggest reusing the key check.

## 4. Money math
- Cents are integers. The currency is explicit on every amount. The presentment amount is checked against the DB twice (handler :42-44 and SQL :125).
- Signs: payment gross > 0, and refund and dispute gross < 0 (`Direction.Out`). `net = amount - fee` is enforced in the adapter and in SQL.
- **L6.** A dispute uses only the earliest BT (`stripe/settlement.ts:176-184`). A later reversal when the dispute is won, and a later fee refund, are not recorded as separate rows. The dispute row is correct for the initial withdrawal only. Document it, since reversals must reach margin reporting some other way (7.6b follow-up).
- **L7.** A dispute for the full amount is assumed to be `presentment_amount_cents > 0`. Partial disputes are fine because the check is against `payment_disputes.amount_cents`.
- **L8.** `numberRateText` uses `toFixed(12)`, which is acceptable given the pattern limits. The SQL pattern is a 6-digit integer part, so rates above 999999 are rejected, which is fine.

## 5. `[confirmar]` isolation
The field names (`latest_charge.balance_transaction`, `exchange_rate`, `balance_transactions`, `fee`, `net`) live only in `stripe/settlement.ts` and `endpoints.ts`. The SQL function takes provider-neutral parameters. The isolation is clean. Keep the `[confirmar]` markers until a test-mode run confirms the field names, especially the refund BT and the dispute `balance_transactions` ordering. The test file uses mocked payloads, so it proves mapping only, not the real Stripe shape.

## 6. Doc and owner decisions
- No contradiction found. Stripe stays on TEST keys and Adaptive Pricing stays off. Presentment is the platform's own currency, so `presentment_currency` should equal `shop_checkouts.currency`. This is not asserted in the SQL, only in the existing webhook-time check, which the migration header states.
- Nothing here has been applied. The migration touches production only when applied, so it should be run after review in the usual order, and pg_cron availability should be confirmed on the target project.

## Recommended tests
- A replay with the same BT returns the same id. A BT replayed for a different payment is rejected.
- A refund in `pending` state is not recorded. A payment with no BT yet stays pending and is retried.
- Starvation: 25 stuck candidates plus 1 recordable older one. The older one must still be recorded (M1).
- A wrong sign, a wrong net, and a presentment amount or currency mismatch each fail closed.
- Same-currency payment: `fx_rate` is null and the reference columns are null. Converted payment with no reference rate: both columns null.
- A grant check: authenticated cannot execute the functions, and update, delete and truncate all fail.
