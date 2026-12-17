# Order awaiting payment: T2 (begin) independent review

Scope: `supabase/migrations/20270223000300_order_awaiting_payment_begin.sql`, `supabase/tests/L107.sql`. Read-only review; nothing executed (no db reset, no local db access).
Design refs: `docs/design/order-awaiting-payment-step2.md` 3.2, 3.3, 4, 6.

Verdict: APPROVE WITH MINOR CHANGES. No blocker. One medium finding (M1) should be fixed or explicitly accepted before the flag is enabled.

## Evidence of equivalence (mechanical diff)

`diff` of `20270219000100:6-339` against `20270223000300:107-486` shows only these differences:
- new constants/vars (`:121-122`, `:162-167`);
- `select * into s from public.shop_settings for share` (`:194`, was no lock);
- stale loop now also expires the awaiting order (`:416-422`), not flag gated;
- per-account limit block (`:429-443`);
- `least(ttl, 1435)` when flag on (`:452-454`);
- order creation + agreed check (`:472-483`).

Everything else (validation, request hash, idempotency, live/choice shipping, price rows, reuse rule `31 minutes`, cap) is byte-identical to the latest prior definition. No earlier fix regressed. `create or replace` keeps signature and ACLs (service_role revoked at `20270212000300:249`, begin only reachable through `shop_checkout_begin_account`).

## Findings

### M1 (Medium) cap_reached early return commits the supersede and drops the stale Stripe ids
`:445-450`: after the stale loop has expired the old checkout/session/order (`:396-424`), `if shop_cap_reached() then return jsonb_build_object('status','cap_reached')` returns normally, so the expiry commits, and `v_stale` (Stripe ids to expire) is not returned. Result: the customer's previous live awaiting order is expired in the DB while its Stripe session stays open and payable; a payment then lands on a terminal `expired` order (late_payment, review, refund). Pre-existing for checkouts, but with a 24 h lifetime and a persistent order the impact is larger. Note also that with 24 h checkouts, abandoned carts hold cap slots (design 4(a), O-cap).
Fix: do the cap check before the stale loop (or raise instead of return so the loop rolls back), or return `staleExternalIds` in the `cap_reached` payload and make the TS caller expire them. Add an L107 case with `weekly_order_cap_active = true`.

### M2 (Medium, accepted by design, needs T6/T3 coverage) supersede vs in-flight payment
Loop (`:396-424`) locks checkouts `for update` (settle in progress blocks begin; once settle commits the row is `paid` and re-filtered out, correct) and raises `checkout_in_progress` only for session state `processing` (`:404-406`). A session still `open` whose payment completed at Stripe but whose webhook is delayed is expired in the DB and its order moved to terminal `expired`. The later settle takes the late path (review, refund proposed, D-R4). Not a double-spend or lost money, but a real customer who paid in another tab ends in manual refund. Mitigation: caller must always expire `staleExternalIds` at Stripe and treat "already complete" as a skip (design 3.6 handler), and T3 late path must be tested. No change needed in SQL.

### L1 (Low) `for share` on `shop_settings` changes flag-off behaviour (`:194`)
Contract says flag off behaves as before; it now takes a row lock. No deadlock found: settings writers (`20270121000100:52,168`, `20270223000200:577`, others) lock only `shop_settings`; begin order is cart row (`shop_cart_load`), idem advisory, settings share, checkouts, account advisory, cap advisory, and no other path takes these in reverse (account lock only in begin; cap lock only in begin). It does make every begin wait for a concurrent settings save (short). Acceptable; document, or drop the lock if exact flag-off parity is wanted (the flag read is then racy by one transaction, harmless).

### L2 (Low) per-account limit fails open without account (`:433`)
If `app.checkout_account` is empty the limit is skipped. Currently unreachable (begin only called via `shop_checkout_begin_account`, trigger `shop_checkouts_a_account_trg` requires the account), but a future caller would bypass it silently. Suggest `raise exception 'account_required'` when flag on and `v_account is null`.
Race check: advisory lock `shop_awaiting:<account>` then count (READ COMMITTED, new snapshot per statement) serialises begins per account, 6th begin raises; lock taken after per-cart row lock, so two carts of one account cannot deadlock. Count excludes own superseded pair (loop runs first) and rows past `expires_at`; sweep-delayed rows past expiry are not counted, so the real number of unswept orders can briefly exceed 5 (negligible).

### L3 (Low) redundant `orders_shipping_snapshot` redefinition (`:27-60`)
Identical to `20270223000200:363-396` (already adds `'created'`). Harmless but duplicate; remove from T2 or note it. Snapshot fields and `orders_live_shipping_cost` (after insert, `20270216000100:1244`) then copy shipping and the `order_shipping_costs` row from the `created` checkout; verified by reading, but live-quote path is untested (see T1 below).

### L4 (Low) `shop_checkout_view`
Adds only `orderState` (`:80`); `orders.checkout_id` has a partial unique index (`20270223000200:2`) so the scalar subquery cannot return two rows. No `public_code`, no order id, no number. Still returns `customerEmail` (pre-existing). OK.

### L5 (Low) payload helper
`shop_checkout_order_payload` (`:1-25`): server-side from the checkout row, security definer, pinned search_path, revoked from every role. Tax charge only when `tax_cents > 0 and not tax_included` (begin always inserts tax 0, so branch dormant). Charge labels hard-coded in pt-BR in SQL; fine. `agreed_cents = total_cents` check (`:479-482`) raises `checkout_blocked` and rolls back everything. No client value reaches price/shipping/tax: `p_expected_shipping_cents` is only compared (`:392`), method is validated against the quote/snapshot.

### Idempotency
Same idem returns `prior` view (`:273-282`), order not recreated (`shop_order_create` also idempotent on `checkout:<id>`; unique violation handled). Reuse of a live equal checkout keeps its order; checkouts predating the flag stay legacy (covered by L107). `v_order` reset per iteration is safe (non-strict `into` sets null on no row).

## Test gaps (L107, `supabase/tests/L107.sql`)
Add before declaring T2 done (rows for tests doc T2):
1. `weekly_order_cap_active = true` with an existing awaiting pair (M1).
2. Live-quote market (`shipping_live_quote = true`): order has `shipment_live_quote_id` and an `order_shipping_costs` row equal to the quote; currently only `shipping_live_quote = false` is used.
3. Open checkout with session `processing`: begin raises `checkout_in_progress`, order stays `awaiting_payment` (not touched by the loop).
4. `shipping_cents > 0` case so the `shipping charge equals checkout shipping` assertion is not satisfied by `coalesce(...,0) = 0` (line 216-217 passes trivially when shipping is 0).
5. Forced `agreed_cents` mismatch raising `checkout_blocked`.
6. Flag turned off after pairs exist: begin still expires old awaiting orders; reuse of awaiting pair when flag is off.
7. ACL assertions for `shop_checkout_view` and `orders_shipping_snapshot` (only begin and payload are checked, `:291-293`).
8. Concurrency (limit race, same-idem race) is not tested; needs a two-session script (outside the rollback harness).

No claim of execution: L107 was not run by this review.
