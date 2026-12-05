# Customer account slice 1: security review

Scope: uncommitted slice 1 (e-mail code sign-in, sessions). Files reviewed:
`supabase/migrations/20270202000100_customer_account_tables.sql`, `supabase/migrations/20270202000200_customer_account_code_auth.sql`, `src/lib/site/shop/account/{account.ts,account.functions.ts,account-cookie.ts,account-types.ts}`, `src/lib/shared/jobs/email-send.ts`, `src/lib/shared/email/{types,templates}.ts`, `src/lib/shared/supabase/service.server.ts`, plus helpers `src/lib/site/shop/{cart-cookie,rate-limit,ip-hash}.ts`. Spec: `docs/espacos/customer-account-architecture.md` §2-§4.

Method: static review only. The SQL was never executed; no tests were run for this review.

## Verdict

**Pass with conditions.** No critical or high finding. Lockdown, hashing, session handling and enumeration resistance match the spec. Before merge: decide on M1 (targeted lockout) and M2 (open mail abuse), and verify grants on a real local database (see "Required verification").

## Findings (ranked)

| ID | Severity | Title |
|---|---|---|
| M1 | Medium | Anyone can block sign-in for any e-mail for 24 h |
| M2 | Medium | Open code sending has no global cap or challenge (mail abuse, spraying) |
| L1 | Low | Login does not revoke the session already in the cookie; sign-out can fail silently |
| L2 | Low | Plaintext code and e-mail stay in `jobs.payload` while the job is retried or deferred |
| L3 | Low | Fixed-window rate limiter allows twice the limit around window boundaries |
| L4 | Low | `CUSTOMER_CODE_SECRET` not documented or length-checked; when missing, the outage is silent |
| I1 | Info | Non-constant-time `bytea` compare is not exploitable |
| I2 | Info | `getAccountSession` has no same-origin check (accepted by design) |
| I3 | Info | Time floor can be exceeded on the `stored` path |

### M1. Anyone can block sign-in for any e-mail for 24 h
Evidence: `20270202000200_customer_account_code_auth.sql:47-53` (request skipped after 5 codes in 24 h, or when `customer_login_failures >= account_max_failures_per_day`); `:94-97` (verify rejects even a correct code once the daily failure cap is hit); `:21-26` (failures counted per e-mail only). App limits `account.ts:30-33` (5 requests/h, 20 verifies/h per e-mail) still allow both attacks.
Impact: sign-up is open, so an attacker can send 5 requests, one per 60 s, for a victim's e-mail. The victim then gets no new code for 24 h. Another route is about 15 wrong verifies, which also block correct codes. In slice 1, the e-mail code is the only way to sign in, so this fully denies access. Each attack also sends the victim up to 5 e-mails.
Remediation (owner decision): keep the caps, but when a per-e-mail cap is hit, require a challenge (Turnstile) instead of skipping silently. Alternatively, scope the failure cap per (e-mail, IP-hash) and keep a smaller global per-e-mail ceiling. Shorter windows would also help. Log a security event or alert when caps trip.

### M2. Open code sending has no global cap or challenge
Evidence: `account.ts:178-215` (only per-IP 10/h and per-e-mail limits); `account.functions.ts:61-73`; spec §3.2 marks Turnstile as an "owner decision". There is no global cap on `account_code` enqueues.
Impact: a botnet with many IPv4 addresses can send codes to any number of recipients. This harms sender reputation and provider quota. The e-mail content is fixed and carries no attacker text. The same lack of a global limit enables untargeted code spraying: success odds are 1e-6 per guess. One million distributed verify attempts across e-mails for which the attacker requested codes yields about one takeover. Per account, the bound is 15 guesses per day, about 0.5% per year of sustained targeting.
Remediation: add a global hourly cap on account-code requests and verify failures (fail closed to `skipped`/`invalid`), Turnstile on the request form, and monitoring of bounces and verify-failure rates.

### L1. Login does not revoke the prior session; sign-out can fail silently
Evidence: `account.functions.ts:84-94` writes a new cookie without revoking the token from the existing cookie. `account.ts:286-299` swallows the revoke RPC error, and `account.functions.ts:109-111` still clears the cookie, so the server session stays live until it expires.
Impact: on a shared device, the earlier account's session stays valid server-side, up to `account_session_max_days`. Only someone who already holds that token could use it, so the risk is limited.
Remediation: on verify success, revoke the token presented in the cookie (if any) before setting the new one. On sign-out failure, return `{ ok: false }` or retry, so the UI does not claim a confirmed sign-out.

### L2. Plaintext code in `jobs.payload` during retries
Evidence: `email-send.ts` handler: the payload is scrubbed only after a send or on the last attempt. The `EmailNotConfiguredError` path throws `JobDeferred` without scrubbing, so the code and the recipient e-mail persist until a later run finds the code dead (`isSendable`).
Impact: the code is readable by anyone with `service_role` or DB-admin access during its 10-minute life. The e-mail (PII) can persist longer if mail is unconfigured. This is the same accepted pattern as tracking codes.
Remediation: accept, or scrub when the job is deferred and the code has expired. Include stale `account_code` payloads in the purge job.

### L3. Fixed-window limiter allows double bursts
Evidence: `20270102000100_shop_tables.sql:475-479` (`rate_limit_hit` floors to the window). Hourly limits allow up to 2x around the hour boundary. The DB-side caps (5 codes/24 h, 15 failures/day) still bound the real damage.
Remediation: accept, or use a sliding window or two-bucket count later.

### L4. Secret hygiene for `CUSTOMER_CODE_SECRET`
Evidence: `account.functions.ts:40,49-52` reads it server-only (no `VITE_` prefix, good) and fails closed. However, `account.ts:183-185` then returns the normal "code sent" message, so a missing secret is invisible to users. The name is not in `.env.example` (key-name count 0; values not read), and there is no minimum length check.
Remediation: add the key name to `.env.example`, require at least 32 random bytes, and alert on `account_code_secret_missing`. Do not reuse `IP_HASH_SECRET` for it.

### I1. Non-constant-time code compare
Evidence: `20270202000200_customer_account_code_auth.sql:98` (`t.code_hash <> p_code_hash`).
Assessment: not exploitable. Both sides are HMAC-SHA256 outputs under a server secret, so the attacker cannot steer the bytes being compared. The attacker also faces network jitter, a 400 ms floor (`account.ts:124-130`) and a 5-attempt burn. No change needed.

### I2. `getAccountSession` without same-origin
Evidence: `account.functions.ts:96-103`. The cookie is `SameSite=Lax` and `__Host-` in production (`account-cookie.ts:9,21-27`), so cross-site POSTs do not carry it. Without CORS, the response is unreadable cross-site. The only side effects are idle extension and clearing stale cookies. Acceptable, provided server-function endpoints never send permissive CORS headers and no untrusted same-site subdomain exists.

### I3. Time floor exceeded on the `stored` path
Evidence: `account.ts:124-130,197-211` (the extra `JobsEnqueue` round-trip). Timing can show `stored` vs `skipped`, which is rate-limit state, not whether an account exists. The request never reads `customer_accounts` (`...code_auth.sql:28-61`). Optional: enqueue inside `customer_login_request`, or raise the floor.

## Controls verified (no finding)

- **Lockdown:** all seven tables have RLS enabled, no policy, and `revoke all ... from public, anon, authenticated, service_role` (`..._tables.sql:34-35,54-55,72-73,94-95,116-117,128-129,137-138`). Functions have execute revoked from `public, anon, authenticated` and granted to `service_role` only. `customer_login_failures` is revoked from `service_role` too (`..._code_auth.sql:246-260`). The ServiceRpc allowlist matches (`service.server.ts:73-79`).
- **Security definer:** every function sets `search_path = public, pg_temp` with `pg_temp` last, and all table references are schema-qualified.
- **Code generation:** `crypto.getRandomValues` with rejection sampling and no modulo bias (`account.ts:70-78`). HMAC-SHA256 over `email:purpose:code` with a server secret (`account.ts:80-96`). Only the hash goes to the DB, and the code is never logged (`deps.fail` logs reason codes only).
- **Concurrency:** verify locks the code row `FOR UPDATE` (`:89-93`). Under READ COMMITTED, the re-check of `used_at is null` makes the code single-use, and attempts cannot race past the maximum. Request is serialized per (e-mail, purpose) by an advisory lock, plus a partial unique index for one live code (`..._tables.sql:91`, `..._code_auth.sql:46`).
- **Enumeration:** identical request body and status for known and unknown e-mails. Verify returns one generic invalid message, and `newAccount` is not exposed to the client (`account.functions.ts:91-93`).
- **Sessions:** 256-bit random token (`cart-cookie.ts:13,25`), only SHA-256 stored (`..._tables.sql:101`), and a new token on each login (no fixation). The cookie is `__Host-`, HttpOnly, Secure (prod), `SameSite=Lax`, `Path=/`. Idle and absolute expiry are enforced in SQL, and the account status is checked on each lookup.
- **Same-origin and fail-closed:** request, verify and sign-out apply `isSameOrigin` (`account.functions.ts:62,108`). A missing IP, IP secret or e-mail HMAC denies the request, and `allowed()` returns `false` on error (`rate-limit.ts:12-14`).
- **Identity separation:** no `auth.users` or `profiles` rows are touched, and customer tables are separate from team RBAC.

## Required verification before merge

1. Apply both migrations to a local database. Then, for every new table and function, check that `has_table_privilege` and `has_function_privilege` return false for `anon` and `authenticated`, and true only for `service_role` on the granted functions.
2. Run a concurrency test: run two parallel verifies of the same correct code and confirm exactly one session is created. Then run N parallel wrong verifies and confirm `attempts` never exceeds the maximum.
3. Get the owner's decision on M1 and M2 (Turnstile, global caps).
