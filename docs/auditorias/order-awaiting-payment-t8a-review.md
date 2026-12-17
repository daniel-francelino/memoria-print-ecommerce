# T8a security review: shop readers, resume and renew

Scope: `supabase/migrations/20270223000800_order_awaiting_payment_shop_readers.sql`, `supabase/tests/L111.sql`, `src/lib/site/shop/checkout-resume.ts`, `checkout-resume.functions.ts`, `checkout-env.server.ts`, `src/lib/site/shop/account/unpaid-orders*.ts`, `ServiceRpc` allowlist (`src/lib/shared/supabase/service.server.ts:76-84`).
Method: static read only. No DB reset, no tests run, no external calls.

**Verdict: approve with changes.** Fix M1 before resume is reachable from the UI (T10). Fix M2 before the return page (T11).

## What holds (evidence)

- Account binding: all six RPCs derive the account with `customer_session_account(p_session_hash)` (`0800:53,79,97,161,192,230`). The hash comes from the HttpOnly cookie on the server (`checkout-resume.functions.ts:34,38`, `unpaid-orders.functions.ts:45,54,63`). No client account id is accepted. Every lookup filters on `k.account_id = v_account` (`0800:67,87,111,178,207,238`).
- IDOR: a checkout id or public code from another account returns `not_found`, the same as a missing one. An invalid session returns `none`. L111 covers this for every RPC (`L111.sql:284-302,367,377,388`). There is no code-only or email-only path.
- ACL: every function is `security definer` with `search_path = public, pg_temp`. The callable RPCs are revoked from `public, anon, authenticated` and granted only to `service_role` (`0800:254-265`). The helpers are also revoked from `service_role` (`0800:251-253`). `shop_unpaid_phase` is invoker, but it only runs inside definer functions.
- Stripe amounts: `openCheckoutSession` builds lines, shipping, currency and expiry from the DB snapshot (`checkout.ts:209-232`). The client sends only `checkoutId` (uuid) and `language` (enum) (`checkout-resume.functions.ts:23-26`).
- Refuse rules in renew: the order must be awaiting payment and the checkout created or awaiting (`0800:122`). It refuses expired (`:125`), under 31 minutes left (`:128`), and a processing session (`:131`). It reuses an unattached created session, which makes double-clicks idempotent (`:134`). The TS mirrors these rules (`checkout-resume.ts:57-67`). A Stripe session already marked `complete` is never renewed (`:115`).
- Renew vs expire sweep: renew needs more than 31 minutes left, and the sweep needs `expires_at <= now() - grace` (`0500:40`). They cannot overlap. Both lock the checkout row.
- Renew vs settle: both lock the checkout first. A settle on a superseded session takes the late or duplicate path (`0400:245-254,256-270`), so money is never silently lost.
- Snapshot equality: `sameCheckout` compares currency, subtotal, shipping, tax, `taxIncluded`, total and each line (`checkout-resume.ts:82-97`).
- Rate limits: resume allows 10 per IP and 8 per session per minute (`checkout-resume.functions.ts:20-21,39-42`). Reads allow 240 per IP per hour and the poll 90 per IP per minute (`unpaid-orders.ts:26-27`). Same-origin is enforced.
- PII: the summary and poll return no email or address (`0800:33-45,245-248`, tested at `L111.sql:282,366,376,386`). The detail returns `shipToName` only to the owner (`0800:221`). Log tags are constants.
- 30-day window: a list or detail entry shows while it is awaiting and live, or for up to 30 days after `coalesce(cancelled_at, expires_at)` (`0800:180,217`). This matches step2 §5 and the owner decision. It is tested at `L111.sql:361,379-380`.

## Findings

### M1 (Medium): stale renew can leave two payable Stripe sessions

Evidence: `shop_checkout_session_renew` supersedes whatever session is the latest live one (`0800:115-117,138-152`). It does not check that this is the session the caller checked and expired at Stripe (`checkout-resume.ts:69-79`).

Race:
1. Request A sees Stripe session X1 expired, renews to S2, opens X2 and attaches it.
2. Request B loaded its snapshot before A's renew and also saw X1. It expires X1 at Stripe, then calls renew.
3. Renew now finds S2 (`open`, X2). It marks S2 expired in the DB only and creates S3/X3.

X2 stays payable at Stripe until the checkout expires. If the customer pays X2 and X3, settle records two receipts with `late_payment` / `duplicate_charge` exceptions. The money is tracked, but the customer is double charged and needs a refund.

Fix: add `p_expected_session uuid` to renew. Supersede only if the latest live session id equals it, or if no live session exists. Otherwise return the current view without inserting, and the TS reuses that session. Also require `renewed.sessionId !== snapshot.sessionId` or `renewed.sessionState === 'created'` in `sameCheckout`.

Regression test (L111): renew with an expected session id that is no longer the latest gives no new row and returns the latest session. Vitest: a stale snapshot never calls `renewSession` with a mismatched id.

### M2 (Medium, correctness): poll without `checkoutId` can report the wrong checkout

Evidence: `shop_checkout_status` falls back to the newest checkout of the account (`0800:237-240`). `runCheckoutStatus` omits the id when it is absent (`unpaid-orders.ts:122`). The `successUrl` carries no checkout id (`checkout-resume.functions.ts:59`, and the same in `checkout.functions.ts`).

Impact: suppose the account pays an older checkout A while a newer checkout B is awaiting (five are allowed per account). The return page polls B and shows "awaiting", which invites a second payment. This is not a security hole, because only the account's own checkouts are reachable and only `checkoutId` and phase are returned.

Fix: put the checkout uuid in `successUrl`. This is allowed by step2 §6, which forbids only `public_code`. The uuid is owner-bound and useless to anyone else. Then make `checkoutId` required in `checkoutStatusInputSchema`, or keep the fallback only when the account has exactly one checkout in `created/awaiting_payment/processing`.

Test: with two checkouts, the poll for A returns A's phase. Without an id and with two live checkouts, it returns `not_found` or `ambiguous`.

### L1 (Low): renew and resume ignore an open review exception and a paused store or closed market

Evidence: `0800:122-136` and `checkout-resume.ts:57-63` check only `state` and `orderState`. The summary does use `shop_checkout_review_open` (`0800:28,31`). Settle normally moves the checkout to `review`, but that update is inside an exception-swallowing block (`0400:296-302`). Begin also gates on `shop_catalog_gate` and `store_paused`, but renew does not, so a payment taken while paused goes to `late_payment` review and needs a refund.

Fix: in renew, return `unavailable/closed` when `shop_checkout_review_open(c.id)` is true. Return `unavailable/store_paused` when `shop_catalog_gate(c.market_id)` is not null.

Test: L111 with an open `settle_failed` exception on an awaiting checkout, and with the store paused. Both expect `unavailable`.

### L2 (Low): reused open session is re-created through the idempotency key

Evidence: when the Stripe session is open, `resumeCheckout` calls `createCheckoutSession` again with the stored key (`checkout-resume.ts:71`, `checkout.ts:215-231`). A different `language` changes `successUrl` and `cancelUrl`, so Stripe returns an idempotency conflict and the customer gets "unavailable". Safety is kept: the key's age is at most about 1404 minutes, under Stripe's 24 h retention, because of the 31-minute rule.

Fix: build the URLs from the checkout's stored locale, not from the request. Alternatively, return the URL of the session retrieved from Stripe.

Test: Vitest resuming with a different language reuses the session.

### L3 (Low): `shop_checkout_owned_get` is allowlisted but unused

Evidence: `service.server.ts:79`. No TS caller was found. It returns any checkout of the owner (including paid ones) with no 30-day window.

Fix: remove it from the allowlist until T10 uses it, or apply the window.

### Info

- Window bases differ. The poll uses `created_at` (`0800:238`), while the list and detail use the close or expiry time (`0800:180,217`). This is harmless, but the doc should say which applies.
- `renew` uses `customer_session_account`, which accepts the previous token for 10 s, rather than the strict `customer_session_guard`. This is the same as `shop_checkout_begin_account` (`20270212000200:696`), so it is acceptable.
- L111 hygiene: the header line 6 mentions `shop_checkouts_guard`, which the file does not cover. Fixtures and keys are copied from L110 (`l110-`, `L111.sql:254,349-358`), and refund assertions appear at `L111.sql:128-140`. Align the header with the actual coverage.
- Resume diagnostics expose gateway config issue names to the client (`checkout-env.server.ts:21-25`). This behaviour existed before and was only moved here. Consider logging it server-side only in production.

## Required before approval as final

M1 fixed with a regression test. M2 fixed before T11. L1 is recommended in the same migration fix, as a new migration because `0800` is uncommitted and may still be edited by the author. L111 coverage must be run on the local database.
