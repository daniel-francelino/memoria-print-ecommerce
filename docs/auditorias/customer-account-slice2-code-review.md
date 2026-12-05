# Customer account slice 2: independent code review

Scope: PR4 (password credential, reset by code, step-up) of `docs/espacos/customer-account-architecture.md`, uncommitted working tree. Reviewed: migrations `20270202000300` and `...350`, `supabase/tests/L65.sql` and `L66.sql`, `account-password.ts`, `account-credentials.ts`, `account.ts`, `account-types.ts`, `account.functions.ts`, their tests, the `account_security_notice` e-mail template, `email-send.ts` and the `ServiceRpc` additions.

## Verdict

APPROVE WITH CONDITIONS. No blocking defect. Fix finding F1 (wrong text in the lock e-mail) and F2 (pepper missing from env docs) before merge. The rest can follow or be recorded as accepted.

## Validation actually run

- `npx vitest run` on account, email, email-send and service tests: 6 files, 90 tests passed.
- `eslint --max-warnings 0` on `src/lib/site/shop/account`, `src/lib/shared/email`, `email-send.ts`: clean. `prettier --check` on the touched dirs: clean. `npm run check:consistency`: consistent (CHECK lists not compared, no local DB).
- `tsc --noEmit`: one error, `src/lib/erp/payments/disputes/disputes.test.ts(56,32)`. The file is not in the working-tree changes, so it is pre-existing and unrelated.
- `npm run test:db` on the isolated test stack (ports 54721/54722, started and removed by me; the dev stack was never touched): 9/46 pass (L21, L23, L24, L34, L35, L48, L60, L65, L66), 37 fail. L65 and L66 pass.

## Findings (ranked)

### F1 Medium: the `locked` notice says other sessions were ended
`src/lib/shared/email/templates.ts`, `accountSecurityNotice` in all three locales: the second sentence ("Terminámos as outras sessões abertas ..." / "We signed out your other sessions ...") is appended to every event. A password lock (`customer_password_attempt`) revokes nothing, so the e-mail states something false and may alarm or mislead the owner. The test (`templates.test.ts`) only asserts that subject and text are non-empty, so it cannot catch it. Fix: make the sentence per event (or only for the three events that revoke) and assert the exact copy per event.

### F2 Medium: `CUSTOMER_PASSWORD_PEPPER` is not in `.env.example`
`git diff .env.example` adds only `CUSTOMER_CODE_SECRET`. Without the pepper every password sign-in, set and step-up fails with the generic answer and only a log line (`account_password_pepper_missing`), the same silent mode as slice 1 F2. Doc §5 lists the secret. Add it to `.env.example` and the deploy checklist (>= 32 chars). Also record that losing or changing the pepper invalidates every stored password (no versioned prefix yet; the doc marks it as a hypothesis).

### F3 Low: denylist is much smaller than §3.3
`account-password.ts` embeds about 150 passwords plus 8 fragments; §3.3 says "a few thousand". The substring rule also rejects any passphrase containing `123456` or `password`. Behaviour is safe, the gap is coverage. Record as an accepted deviation or extend the list.

### F4 Low: step-up codes share the global request bucket with anonymous traffic
`runRequestStepUp` uses `GLOBAL_REQUEST_KEY` (600/h). Anonymous login/reset requests can exhaust it, after which step-up e-mails are silently not sent ("sent" answer). A signed-in user without a password then cannot step up and cannot add a password until the bucket clears. Same residual DoS family as slice 1; accept or use a separate bucket for authenticated actions.

### F5 Low: password lock can be held by a remote attacker
Per-credential lock follows the owner's direction (e-mail code never blocked). Note the costs: 10 attempts/h per e-mail is enough to keep re-locking, `lock_streak` only resets on success or password set, so the lock reaches 24 h and stays; step-up by password is blocked too (code remains). The once-a-day notice limits mail volume. `customer_security_events` has no purge, so `locked` rows grow without bound (small, but unbounded). Acceptable; add event retention to `customer_auth_purge` later.

### F6 Low: length rules differ between zod and the policy
zod `max(128)` counts UTF-16 units, the policy counts code points after NFKC. A passphrase with many astral characters is rejected by the validator with a thrown error instead of the `TooLong` message. Cosmetic.

### F7 Info: cookie write failure after server-side rotation
`password_set` and `credential_remove` rotate the token in SQL before the cookie is written. If the write (or the response) fails, the change is committed, the old cookie is dead and the user sees a failure. `finishRotation` clears the cookie and logs. Acceptable and consistent with §3.6 (failure answered, logged).

### F8 Info: reset path
`password_reset` is never written (the CHECK keeps it); a reset followed by set writes `password_changed` or `credential_added`. Reset verify does not revoke other sessions, only the later set does (matches §3.3). Reset for an unknown e-mail creates the account at verify and offers set-password (matches the developer note and §3.2). A reset code gives the same mailbox proof as a login code, so granting `step_up_at` only for reset is a UX choice, not extra trust.

## Conformance checked

- §3.1: step-up required for set/change/remove (`customer_session_guard(..., true)` runs before any bcrypt). Other sessions revoked and current token rotated on set and remove. Event row plus notice per change. `email_code` cannot be removed (trigger and explicit check). Absent credential removal answers `invalid`.
- §3.3: bcrypt cost 12 in Postgres over an HMAC pre-hash (NFKC, pepper >= 32 chars, 44 chars), pre-hash shape validated in SQL, hash upgrade from lower cost on success, dummy `crypt` for unknown account, no password credential, or locked state (equal CPU class, plus a 1000 ms floor in TS), lock doubling 15 min to 1440 cap with overflow-safe shift, success resets state, notice once per day computed before the event insert under the account and credential locks, password sign-in never creates an account.
- §3.6/3.7: step-up success does not rotate; sign-in revokes `p_prev_token_hash`; limits run before any hash (20/h IP, 10/h e-mail for sign-in; 10/h IP and per session for sensitive actions; step-up request 10/5; verify 30/20); fail closed through `withinLimits`.
- §3.8: sign-in failure, rate limit, missing pepper, RPC error and malformed answer all produce one message and the same floor. Reset request does not read `customer_accounts`.
- §4: server fns, zod inputs and union for `verifyStepUp` match the table; outputs are zod-parsed; messages are constants; secrets are not logged (tests assert it).
- SQL: lock order is always account advisory lock, then session row, then credential row (sign-in, set, remove, guard, step-up, `customer_login_verify`, `customer_step_up_verify_code`). `customer_login_request` takes a different advisory lock and never the account lock, so no cycle. The partial unique index keeps one live code per (e-mail, purpose). Internal helpers have all API roles revoked and the six entry points are granted to `service_role` only (L66 asserts it). `create or replace` keeps the slice 1 signatures and re-issues the grants.
- Slice 1 fix-pass items still hold: guarded/capped logic and failure log are preserved in `customer_code_check` (same order as before); previous-session revoke on login; cookie-write failure answered as failure; `CUSTOMER_CODE_SECRET` in `.env.example`; purge wired in `handlers.ts:76` with a test; `shop_settings_set` extended; new migrations carry no SQL comments; constants for scopes and limits.
- `email-send.ts`: tracking branches unchanged except `deferOrScrub`, which now scrubs instead of deferring when a code would die before the next run (tested, safe). `AccountCode` shares the live check through `customer_login_code_live`. No cart, checkout, price or order files touched (L66 asserts the orders count is unchanged).
- Repo rules: no comments in TS or the new SQL, no loose literals found, ESLint boundaries respected (site imports only shared and site).

## Test quality

Strong: L66 covers privilege matrix, step-up refusal and staleness, rotation, revoke-others, bcrypt format, unknown e-mail equal to wrong password with no account created, lock at the 5th failure, doubling, once-a-day notice count, success reset, cost 10 to 12 upgrade, reset session `step_up_at`, purpose isolation, `email_code` protection. TS tests assert exact RPC arguments, no plain password in calls or logs, uniform failures and the floor.

Gaps that would let regressions through:
- Template test is non-empty only (F1).
- SQL: notice rows are asserted for `credential_added` and `locked` only, not `password_changed` or `credential_removed`; the 1440 cap, the reset then set flow (other sessions revoked, lock cleared by set) and the `locked_until`/`lock_streak` clearing by `password_set` are not asserted; no concurrency test (declared in the file header).
- TS: `runRemoveCredential` has no failure-path test (rate limit, throw, no session); rate-limit key arguments are asserted only for sign-in; `runRequestStepUp` global-cap branch and its log are not asserted.
- The dummy bcrypt equalisation cannot be verified by tests; confirm cost-12 latency on the real DB (§3.3 `[confirmar]`) because a hash slower than the 1000 ms floor makes the floor ineffective.

## The failing SQL test files in `npm run test:db`

Result on the isolated test stack: 37 failures in this run (the developer counted 38), all in files unrelated to accounts. Conclusion: pre-existing, not caused by slice 2. Evidence:
- `git status` shows no changes to `supabase/seeders`, to `supabase/stack` or to any test other than L65/L66. The slice 2 migrations only create or replace `customer_*` objects and add `customer_credentials.lock_streak`; none touches orders, markets, pod or attachments.
- Causes seen in the output: `scripts/stack/stack.mjs` `testDb` runs `seed(false)` before the tests, which loads `supabase/seeders/dev/002_prod_snapshot.sql`. Tests written for an empty database then fail on seeded data: `orders_number_key` (`OS-2026-0001..0005` exist in the snapshot), `market_payment_methods_pkey` for the seeded market (L31-33, L51), "no price may be seeded", "every seeded market is closed", "gelato seed must be inactive" (L05, L06, L10, L29, L30), plus `pod_shipment_method_missing` (L63, L64) and `return_window_unset` (L61).
- The `storage_key ... already exists` failures (L45, L47, L50, L53, L56-58, L62) are not explained by the snapshot (it does not contain `l45/a.png`). L45 inserts the same key into `order_attachments` and a second table with a `unique` `storage_key` (`...000300_order_attachments.sql:25,52`), so they look like a test or schema interaction that predates this work (L45 last changed 2026-11-30). I did not prove this on HEAD because that would need a checkout or stash, which was out of bounds.
- No failing file references a customer table or a function changed here; L65 and L66 pass in the same run.

Recommendation: fix `test-db` separately (skip the dev seed or make the files seed-independent) and track the `storage_key` group as its own defect. The test stack was removed after the run.

## Not verified

Concurrent execution (two sessions), real bcrypt latency, Cloudflare header behaviour, and the SQL tests against HEAD without the slice 2 migrations.
