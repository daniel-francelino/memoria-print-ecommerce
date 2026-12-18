# Product reviews: recheck after fixes

Date: 2026-12-18. Scope: `20270223003100_review_request_integrity.sql`, `20270223003200_review_erasure.sql`, `src/lib/shared/jobs/email-send.ts`, `review-dispatch.ts`, `handlers.ts`, `supabase/tests/L123.sql`. All probes ran on the LOCAL db inside `begin ... rollback`. Nothing touched the remote db.

Executed: L123 passes. I also ran my own probes (scripts in the session scratchpad):
- A, end to end: `review_request_dispatch` -> token from the job payload -> `review_peek` OK -> `review_submit` = `pending`. A second peek and a second submit both return `review_token_invalid`, and `review_request_live` = false after use.
- B, erasure: customer account + session (step-up) + approved review + queued review job, then `customer_account_erase` = `ok`. The review becomes a tombstone (rating, body and name null). Requests are `void` and their hash is gone. 0 review jobs keep a payload. The queued token is now refused by peek and is not live. `review_public_list` went from count 1 to 0. Re-scheduling returns false.
- C, poison row: a row that always fails moves through attempts 1 and 2, then is parked as `skipped/dispatch_error` on run 3. The newer row is sent on run 4.
- D, sweep with ineligible lines: not finished (pod fixture failed a check constraint). This one is checked by code reading only.

## Earlier findings

| Finding | Status | Evidence |
|---|---|---|
| Sec H1 / Int C1, hash mismatch | FIXED | `003100:126` uses `review_token_hash`, and old rows are reset at `:14-17`. Probe A. |
| Sec M1 / Int H2, erasure | FIXED | `003200:201-211, 244`. The rest of the function body is unchanged from `000700` (diffed). Probe B. |
| Sec M2 / Int H1, send-time recheck | FIXED | `003100:19-27` calls `block_reason`, which covers void, refund and `no_consent`. `email-send.ts:346-357`, and `:472` releases the request when the check fails. |
| Sec M3, missing unsubscribe | FIXED | `email-send.ts:261` throws a permanent error. `:350` treats a review without `subscriberId` as not live. The schema at `:168` is still `optional()`, but both lines above guard it. |
| Int M1, outcome feedback | FIXED, with a residual (N4) | `003100:29-56`, and `email-send.ts:408, 421, 448, 472`. |
| Int M2, poison rows | FIXED | `003100:139-145`. Probe C. |
| Int M3, sweep | PARTIAL (N2) | `003100:58-80`. Each line goes through `review_request_schedule`, which runs `block_reason`, so an ineligible line never gets a row. |
| Sec L1, token in the URL / click tracking (on the security must-fix list) | NOT FIXED | `email-send.ts:260` still puts the token in the query string. `brevo-sender.ts` does not turn off click tracking. |

## New problems

- N1 (Medium): a review e-mail can be sent twice. The send can time out after Brevo has already accepted it. On the job's last attempt the request is then released as `failed` (`email-send.ts:421`), dispatch mints a new token under a new dedupe key (`:1`, `:2`), and a second e-mail goes out. The first link is then dead. This can happen up to 3 times. `brevo-sender.ts` does not forward `idempotencyKey`.
- N2 (Low-Medium): sweep starvation. `review_request_sweep` has no `ORDER BY`, and lines that fail eligibility never get a row. Every run re-reads the same ineligible lines (most buyers are not subscribers). With more than 200 such lines in 14 days, eligible lines can be skipped indefinitely. The 14-day window is based on `pod_orders.updated_at`, not on the delivery time.
- N3 (Low): an erasure that races a concurrent submit can leave a review that is not a tombstone. Erasure turns reviews into tombstones before it voids requests (`003200:201` then `:207`). If a submit holds the request row lock, its new review is inserted after the tombstone pass has already run.
- N4 (Low): if the payload fails zod parsing, `releaseReview` gets no payload, so the request stays `sent` with a token that nobody holds.
- N5 (Low): the live check matches the subscriber by e-mail. If the customer unsubscribes and then subscribes again, `subscriberId` in the payload points to a row that was deleted, so the unsubscribe link is broken.
- Checked and OK: dedupe keys are never reused (`attempts` only goes up, and the old key format had no suffix). Dispatch uses `skip locked`, and a sweep failure is isolated in its own block (`:97-101`). After erasure the public list shows nothing beyond the 5-minute cache (earlier I1).

## Verdict

**Approve for production once Sec L1 is closed.** Closing it means turning off Brevo click tracking for transactional e-mail (an account setting) or moving the token to a fragment. N1 and N2 should be fixed soon after launch. N3 to N5 can be accepted.

## Follow-up (migration 20270223003300, test L124)

- N1 fixed: the e-mail idempotency key is stable per line, and an unclear send failure keeps the earlier token valid (`prev_token_hash`) until the new one is used. Rule in open question 12.
- N2 fixed: the sweep uses a persisted cursor, a bounded batch, and isolates failing lines (open question 13).
- Int M3 closed by L124: eligible lines get a request; refunded, cancelled, unsubscribed, reviewed and out-of-window lines do not. L124 also covers poison parking, resend with two valid tokens, and `customer_account_erase` with a review plus a queued review job.
