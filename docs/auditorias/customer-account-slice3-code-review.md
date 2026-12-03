# Customer account slice 3 code review (PR5 orders, PR7 Google, PR8 security, PR9 erase)

Scope: migrations 20270202000500..000800, tests L68-L71, `src/lib/site/shop/account/{account-orders*,account-google*,account-sessions,account-email-change,account-security.functions,account-erase*}.ts`, the edits in `account.functions.ts`, `service.server.ts`, `shared/email/{types,templates}.ts`. Spec: `docs/espacos/customer-account-architecture.md`.

Evidence of work: read all SQL and TS in scope plus 000100/000300/000400 and 000350 (`customer_code_check`); checked every column referenced by the erase and retention SQL against the schema; ran one ad-hoc rolled-back SQL scenario on the local test DB (retention hook, finding 2). Full suite not re-run.

## Verdict: CHANGES REQUESTED (1 blocking, rest non-blocking)

Regression check vs migrations 000100-000400: clean. The four new migrations contain only `create function`/`revoke`/`grant` (no `create or replace`, `alter`, `drop`), so nothing earlier is replaced. `customer_session_keep_one` (000700:10-21) reproduces the 000400 rotation exactly (10 s grace via `prev_token_hash`/`prev_token_until`, `via_reset = false`). Lockout decay, streaks and code budgets live in functions that are not touched. New functions that mutate use `customer_session_guard`, so the advisory lock and step-up rules are inherited.

## Findings (ranked)

### 1. BLOCKER: Google "pending link" answer is rejected by the TS layer
- SQL returns `{"status":"pending", ttlMinutes, codeId, expiresAt, locale}`: `supabase/migrations/20270202000600_customer_account_google.sql:195` (asserted by L69.sql:91).
- TS only accepts `stored`/`skipped` (`accountCodeAnswerSchema`, `account-types.ts:23,125-137`, used in `completeAnswerSchema` at `account-google.ts:259-268`) and branches on `AccountCodeStatus.Stored` at `account-google.ts:426`.
- Result: `safeParse` fails at `account-google.ts:420`, the callback returns `error`. For every existing e-mail account without a Google credential (the main spec 3.4 case) the user lands on `/account/sign-in?error=oauth`. The flow is already consumed and a live `link_google` code row exists, but no e-mail is enqueued (`enqueueAccountCode` at :427 is never reached).
- Why tests pass: `account-google.test.ts:278-287` mocks `status: "stored"`, a shape SQL never returns. Mock and SQL contract diverge and no test ties them together.
- Fix (smallest): accept `pending` in `completeAnswerSchema` (same fields as stored) and branch on it; update the mock to the real SQL shape. Alternative is returning `stored` from SQL (000600 is still untracked, so editing is possible before commit; otherwise a new migration). Add a TS test that feeds the exact JSON documented in L69.

### 2. MEDIUM: retention hook active path has no test; criteria are broad and incomplete
- `L71.sql:47-49` only asserts `status = off`. The anonymising body (000800:57-105) is never exercised by the suite.
- Ad-hoc check on the local test DB (inside `begin ... rollback`, nothing persisted): with `pii_retention_months = 1` the function runs without error and nulls the contact fields, but it anonymised 5 customers, including 4 pre-existing seed rows. It selects every customer with no recent order/sale, including prospects.
- Gaps: no check for an unpaid receivable balance on a completed order (collection impossible after anonymisation); address copies in `orders`/`shop_checkouts` are untouched (documented in header, so "retention" does not yet remove the address); not wired to any job; `pii_retention_days` vs `pii_retention_months` ambiguity is noted but unresolved.
- Recommendation: keep OFF (default) until a test seeds old/recent/open-refund/open-dispute/open-return customers and the owner/accountant decide the rules. Not blocking while off.

### 3. MEDIUM: erase test coverage and residual PII
- L71 asserts only account, credentials, sessions, events, tombstone and idempotence. Not asserted: deletion of login codes, OAuth flows, fail log, tracking codes, waitlist; the `account_erased` job; that `orders`/`shop_checkouts`/`customers` stay untouched (the central CA-5 promise); step-up expiry. Add these.
- `delete from newsletter_subscribers where email_norm = $1` (000800:43-45) is dynamic SQL behind `to_regclass`; the table does not exist yet, so the column name is unverified (docs/espacos/newsletter.md will decide). Add a test when that migration lands.
- Hypothesis (not verified): queued/pending `email.send` job payloads (account codes with plaintext code and recipient, the `account_erased` notice itself) keep the e-mail address in `jobs` until the job purge. Check the jobs retention before claiming erasure in the UI copy.

### 4. LOW-MEDIUM: Google sign-in by linked `sub` locks the Google e-mail, not the account e-mail
- `000600:135` takes `customer_account_lock(v_email)` with the Google e-mail; if the linked account's e-mail differs (the exact case the `sub` design allows) the session insert at :150 is not serialised with erase, change e-mail, password set or revoke-others, which lock the account's e-mail through `customer_session_guard`.
- Effects: (a) erase racing a sign-in may hit an FK error (benign 500 path, TS maps to error); (b) a session created concurrently can survive a "revoke other sessions"; (c) the 000800 header claim ("an in-flight sign-in either finishes first or runs after") is false for this path.
- Fix: resolve the account by `sub` first, then take both locks in the same sorted order used at 000700:107-113, or lock the account e-mail after finding `v_linked`. Needs a test with differing e-mails.

### 5. LOW: read functions refuse the grace-period token
- `customer_session_account` (000500:11-19), `customer_security_events_list` (000700:69-73) and `customer_sessions_list` match only `token_hash`; `customer_session_get` answers `rotated` for `prev_token_hash` within 10 s. Parallel requests carrying the old cookie right after a rotation get a generic failure (`account-orders.ts:80`) instead of a retryable signal. Cosmetic, but it was the point of the grace window.

### 6. LOW: other observations
- Erase HMAC is computed in TS from the e-mail returned by an earlier `customer_session_get` call (`account-erase.ts:87-94`), outside the SQL transaction. An e-mail change in between yields a tombstone for the stale address. Also it reuses `CUSTOMER_CODE_SECRET` (`account-erase.functions.ts:22-26`): rotating that secret silently breaks tombstone matching. Consider a dedicated secret or document it.
- `account-orders-types.ts:41` / `000500:114` accept any `xx` or `xx-XX` locale; e-mail rendering falls back to `en`, but a supported-locale allowlist is cleaner.
- `accountSecurityEventsSchema` (`account-sessions.ts:70-72`) uses `nativeEnum`; a new SQL event kind would blank the whole list (fail-safe but silent). Same pattern for `GoogleIntent`.
- `export` of helpers (`secretOf`, `buildDeps`, `callerOf`, `finishRotation`, `refused`) from `account.functions.ts` and a non-server-fn export (`handleGoogleCallback`) from `account-google.functions.ts`: works, but `.functions.ts` is meant to hold server-function stubs. Prefer a plain server module for shared helpers.
- Stale comments: "NOT executed/NOT RUN" in `000800:1`, `L68.sql:2`, `L71.sql:2` (tests now pass). 000600 and 000700 have no header documenting decisions, unlike 000500/000800. Spec section 2 migration list/numbering no longer matches the files (000500 orders, 000600 google, 000700 security, 000800 erasure).
- `email_change_blocked` notice (000700:136-139) lets an authenticated, stepped-up user cause one e-mail per day per registered target. Spec-mandated, bounded by dedupe key and 3/day/account; accepted risk, mention in the threat model.
- Order ownership by e-mail follows spec 2.2; after an e-mail change old orders disappear from the list (spec states it; UI copy must).

## Verified OK (no action)
- Orders: all functions resolve the account in SQL from the token hash; foreign and unknown numbers both answer `not_found`; detail reuses `shop_tracking_view`; keyset cursor is validated by regex and cast safely; exact-fit page yields no cursor; limits 1..20; L68 covers isolation, pagination edges, expired/revoked sessions, optimistic lock.
- Privileges: every new public function is revoked from `public, anon, authenticated` and granted to `service_role` only; internal helpers (`customer_session_account`, `customer_session_open`, `customer_google_linked_notice`, `customer_session_email`, `customer_session_keep_one`) revoked from all. L68/L69 assert it.
- Google: no silent link to an existing e-mail, `email_verified` required, state one-time, flow consumed before side effects, `sub` wins over e-mail, a `sub` bound elsewhere is never re-linked, `email_code` cannot be removed (L69).
- Change e-mail: code goes to the new address, target-exists is indistinguishable (dummy used code, same `skipped` answer), old address notified before the update, others revoked, deterministic lock order for two e-mails, unique-violation race handled (L70 covers race and replay).
- Erase: step-up enforced through `customer_session_guard(…, true)`, same advisory lock, tombstone stores HMAC only, repeated call is a no-op.
- Email templates: all four new events are in the enqueue-validating `nativeEnum` and in pt-PT/pt-BR/en; the "sessions ended" line is correctly suppressed for `EmailChangeBlocked` and `AccountErased`.
- Retention SQL compiles and runs; every referenced column and state value exists (`customers`, `orders`, `sales`, `return_requests`, `payment_refunds`, `payment_disputes`, `receivables`); `customers_guard` and audit triggers do not block a null-`auth.uid()` caller.

## Test quality summary
- SQL tests (L68-L70) are strong and assertion-based; L71 is thin (findings 2, 3).
- TS tests are mock-driven; the contract with SQL is not checked (finding 1 slipped through for this reason). Recommend one shared fixture of real SQL answers per RPC, reused by the L-tests' documented shapes.

## Required before merge
1. Fix finding 1 plus a contract test.
2. Extend L71 per finding 3 (cheap) and decide finding 4 (fix or document the limitation).
Findings 2, 5, 6 can follow in the next slice; keep `pii_retention_months` null.

## Not reviewed
- `account.ts`, `account-credentials.ts`, `account-password.ts`, `account-cookie.ts` internals (only read where called from the slice).
- L69/L70 test bodies read only partially (L70 section headers and L69 body skimmed; L68 and L71 read fully).
- `account-*.test.ts` files beyond grepping test names and the Google mock shape.
- Earlier migrations 000200 and 000350 beyond `customer_code_check`, `customer_sessions_list` and the verify functions.
- `jobs` retention/purge behaviour (finding 3 hypothesis), `shop_tracking_view` content, UI and routes (none exist yet), Google callback route wiring.
- No test suite was run; only one rolled-back ad-hoc SQL check on the local test DB.
