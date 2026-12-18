# Product reviews: security review

Scope: migrations `20270223002000`, `002100`, `002200`, `002300`, `002400`, `002800`, `003000`; `src/lib/shared/reviews/*`; public review route, server functions and components; review e-mail template, `email-send.ts` and `review-dispatch.ts`; ERP moderation. Local only, nothing in production. Static review only. No tests or DB were run.

**Verdict: BLOCK** until H1 is fixed. After that, approve with changes (M1 to M3).

Counts: High 1, Medium 3, Low 6, Info 4.

## Findings

### H1. Dispatch hash and lookup hash differ, so every emailed link is invalid (High, functional, blocks release)
- `supabase/migrations/20270223003000_review_request_dispatch_schedule.sql:37` (and `002200:124`) store `sha256(convert_to(v_token, 'utf8'))`, the hash of the 64-char hex string.
- `supabase/migrations/20270223002300_product_reviews_token_functions.sql:13` (`review_token_hash`) looks up `sha256(decode(p_token, 'hex'))`, the hash of the 32 raw bytes.
- The two never match, so peek, submit and delete always return `review_token_invalid`. This fails closed and nothing leaks, but the feature cannot work. The DB tests hide it: `supabase/tests/L119.sql:66` checks the utf8 form and `L120.sql:64` seeds the decoded form.
- Fix: in a new migration, have `review_request_dispatch` store `public.review_token_hash(v_token)`. Add a DB test that goes from dispatch to `review_peek` using the token from the job payload.

### M1. Account erasure leaves reviews and pending review e-mails behind (Medium, RGPD)
- `customer_account_erase` (`20270223000700_order_awaiting_payment_erasure.sql:49-130`) does not touch `product_reviews`. A published review keeps the first name (`display_name`) and its free text, and it stays linked to the order line. The design doc (`docs/design/product-reviews.md:14`) says "erasure removes text".
- The job scrub (`:117-121`) only covers `account_code`, `account_security_notice` and `tracking_code`. A queued `review_request` job keeps the e-mail address and raw token, and it is still sent.
- Fix: during erasure, turn the customer's reviews into tombstones (same update as `review_delete_own`), void their `review_requests`, and add `review_request` to the job-scrub list.

### M2. No re-check at send time (Medium)
- `src/lib/shared/jobs/email-send.ts:347` (`isSendable`) returns true for `review_request`. If the request was voided (refund or cancel), the consent was withdrawn, or the newsletter subscription was deleted between dispatch and send, the marketing e-mail still goes out. The window gets long on retries and on `EmailNotConfiguredError`, which defers without limit (`:335`). The design doc (§3, line 50) requires this re-check.
- Fix: add a `review_request_live(order_item_id)` RPC that checks the request status is `sent`, there is no block reason, and the subscriber is still active. Call it in `isSendable`. Include `orderItemId` in the payload.

### M3. A marketing e-mail can go out without List-Unsubscribe (Medium, compliance)
- `email-send.ts:258-262`: when `subscriberId` is missing, the review e-mail is sent without an unsubscribe link or headers, but it is still kind Marketing. Dispatch (`003000:43`) can produce a null `subscriberId` if the subscriber row disappears.
- Fix: make `subscriberId` required for `review_request` in the payload schema, or skip and scrub the job when it is missing.

### L1. The token is in the URL query string (Low)
- The e-mail link is `/{lang}/review?token=…` (`email-send.ts:259`). The first SSR GET puts the token in edge/worker request logs, and Brevo click tracking (if enabled) rewrites and stores the URL. These are mitigated: `Referrer-Policy: no-referrer` (`account-headers.ts:3`, route meta `review.tsx:30`), `no-store`, `stripQuery` after peek (`review-page.tsx:31-34`), single use, and a 60-day expiry.
- Fix: disable Brevo click tracking for this template, or move the token to the URL fragment (`#token=`) so it never reaches the server.

### L2. Edge cases in deriving the first name (Low, privacy)
- `20270223002300:43-51` takes the first token of the text before whitespace from the checkout `customer_name`. Input such as "Silva, Maria", an e-mail address typed as the name, or a name separated by NBSP or another non-ASCII space would publish a surname, an e-mail address or the full name.
- Fix: strip trailing punctuation, refuse values containing `@` or digits (fall back to anonymous), and treat Unicode spaces as separators. Anonymous is already the default in both DB and UI, which is good.

### L3. In practice, customers can only delete their review right after submitting it (Low, privacy UX)
- `review_delete_own` accepts a used token, but `review_peek` (`002300:35`) rejects used tokens, so reopening the link shows "invalid" and there is no delete button. Deletion is only possible on the Thanks screen.
- Fix: have `review_peek` return a `submitted` state for used, unexpired tokens and offer delete there, or document deletion through support.

### L4. A partial refund at order level does not void the refunded line (Low, business rule)
- `20270223002800:7-15, 60-64`: only a full refund voids requests. A line refunded through `payment_refunds` without a return can still be reviewed. Reviews already approved stay public after a full refund. This needs an owner decision.

### L5. Execute grants on helper functions are inconsistent (Low, least privilege)
- `review_token_hash` and `review_first_name` (`002300:16, 53`) are revoked from public/anon/authenticated but not from `service_role`. Other helpers revoke `service_role` too. `review_first_name(order_id)` returns customer first names for any order id.
- Fix: also revoke from `service_role`.

### L6. The rejection-reason error leaks whether a token is valid (Low/Info)
- `review_submit` validates rating and body only after the token is accepted, and `review.ts:147-149` maps that to `Rejected`, which differs from `Invalid`. This only matters to someone who already has a valid token (256-bit). It is accepted.

### Info
- I1: Public list responses are cached for up to 5 min at the edge and in-isolate (`review-public.ts:277, 329-333`), so a deleted or rejected review can stay visible that long. This is acceptable, but should be documented.
- I2: Moderation keeps only the last `moderated_by` and `moderated_at`. There is no history.
- I3: Review text can contain PII the customer typed themselves. Pre-publication moderation is the control.
- I4: The newsletter's `account` source (`newsletter` migration line ~186) activates without the e-mail confirm step, but the address was already proven by the account login code.

## Verified OK
- Token: 32 random bytes via `gen_random_bytes`, 64 hex characters, stored only as a hash. It is looked up through a unique index on the hash, with no timing oracle on secret material. Format is checked in both zod and SQL.
- No enumeration: unknown, malformed, used, expired, void and reviewed tokens all raise `review_token_invalid` (`002300:24-40, 70-73`), and the app maps them to one `Invalid` state.
- Single use under concurrency: `select … for update` plus `unique(order_item_id)` and a `unique_violation` handler (`002300:70, 92-93`).
- Expiry is 60 days. Void clears the hash on order cancel, line cancel, return refund and full refund (triggers in `002200`, `002800`).
- `review_delete_own`: needs the hash, a used token and no expiry. It writes a tombstone that the check constraints enforce (`002000:45-48`), so the line can never be reviewed again.
- Rate limiting: per IP hash (30/10 min for peek, 10/10 min for submit and delete) plus per-token HMAC (30/h). In production the IP comes from the edge, and `x-forwarded-for` is used only in dev (`cart-cookie.ts:88-93`). A missing `IP_HASH_SECRET` fails closed. `isSameOrigin` gives CSRF protection.
- XSS: React text nodes only, no `dangerouslySetInnerHTML`, in both the public list and moderation. E-mail HTML is escaped (`layout.ts:167`), and the product name in the subject is checked with `isSafeHeaderValue`.
- Public JSON-LD exposes only the aggregate (count >= 5), with no names or text (`seo.ts`). The public list returns rating, body, `display_name` (null when anonymous) and date only, approved reviews of active products only.
- Security-definer functions all `set search_path = public, pg_temp`. Tables have RLS enabled with no policies, and all grants are revoked, including from `service_role`. Token functions run as service_role only. Admin wrappers are granted to `authenticated`, and every path goes through `has_action('orders.moderate_reviews')` (`002400:10, 42`). The server functions also call `requireActionServer`, and the route calls `requireAction`. The action is not assigned to any role.
- Logs: only error codes or sqlstate, no PII. The job payload is scrubbed after send, on permanent failure and on the last attempt.
- Consent: dispatch needs an `active` newsletter subscriber with the same normalised e-mail. `active` requires `confirmed_at` (constraint at `newsletter` migration line 52). The public form uses double opt-in, and the account source relies on an address already verified at login. Someone who subscribes another person's e-mail cannot make it active without that person confirming, so spoofing is mitigated. Marketing suppression is checked at send time. List-Unsubscribe and One-Click are set when `subscriberId` is present.

## Must fix before production
1. H1: make the dispatch hash match `review_token_hash`, and add an end-to-end DB test.
2. M1: erasure turns reviews into tombstones, voids requests and scrubs `review_request` jobs.
3. M2: re-check liveness and consent at send time.
4. M3: never send a review e-mail without unsubscribe.
5. L1: disable ESP click tracking for `review_request`, or use a URL fragment.
