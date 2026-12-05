# Customer account slice 2: security review

Scope: uncommitted slice 2 (password credential, reset by code, step-up). Files: `supabase/migrations/20270202000300_customer_account_password.sql`, `supabase/migrations/20270202000350_customer_account_code_purposes.sql`, `src/lib/site/shop/account/{account-password,account-credentials,account.functions,account,account-types}.ts`, `src/lib/shared/email/{types,templates}.ts`, `src/lib/shared/jobs/email-send.ts`, `src/lib/shared/supabase/service.server.ts`. Spec: `docs/espacos/customer-account-architecture.md` §3-§4.

Method: static review only. No SQL executed, no tests run. `.env*` values not read (key-name counts only on `.env.example`).

## Verdict

**Pass with conditions.** No account-takeover, step-up bypass, enumeration or grant defect found. One high availability finding (H1: unbounded bcrypt in Postgres) must be fixed before merge; M1 needs an owner decision (Turnstile). Slice 1 fix-pass mitigations still hold.

| ID | Severity | Title |
|---|---|---|
| H1 | High | Password paths have no global cap: bcrypt-12 inside Postgres is a DB-wide DoS lever |
| M1 | Medium | Distributed credential stuffing is bounded only per IP / per e-mail |
| L1 | Low | `locked` notice falsely says other sessions were signed out |
| L2 | Low | `CUSTOMER_PASSWORD_PEPPER` missing from `.env.example`; no distinctness or versioning |
| L3 | Low | Password lock state never decays; attacker can keep the password path locked |
| L4 | Low | Small static denylist, no breached-password check |
| I1 | Info | Reset sign-in and password sign-in emit no event/notice; `password_reset` kind unused |
| I2 | Info | Step-up does not rotate the token (spec-accepted) |
| I3 | Info | Fail log is shared across code purposes |
| I4 | Info | `customer_security_events` has no retention purge |

### H1. No global cap before hashing (DB CPU and connection DoS)
Evidence: `account-credentials.ts:70-77,139-150` (only per-IP 20/h and per-e-mail 10/h on sign-in; 10/h per IP/session on set and step-up). `20270202000300_customer_account_password.sql:84-88` runs `crypt(..., gen_salt('bf', 12))` for every attempt, including unknown e-mails (dummy hash, correct for timing), inside Postgres while holding the per-e-mail advisory lock (`:137`) and a pooled connection. IPv6 is bucketed per /64 (`cart-cookie.ts:84`), so one /48 gives 65,536 buckets; random unknown e-mails defeat the per-e-mail key.
Impact: each call costs roughly 200-300 ms of DB CPU and holds a PostgREST connection. A modest botnet or one IPv6 /48 can saturate the shared Supabase instance, taking down checkout, ERP and POS, not just sign-in. The 1000 ms floor does not limit concurrency.
Remediation: add a global hourly budget via `allowed()` (for example `acct-pw:all`, fail closed to the generic answer) checked after the per-IP/e-mail limits and before `hashPassword`, covering sign-in, set and step-up-by-password. Add an IPv6 /48 bucket in addition to /64. Consider a per-request concurrency cap and a short `statement_timeout` on these RPCs. Alert on cap trips.

### M1. Distributed credential stuffing
Evidence: same limits as H1; the per-credential lock (`...password.sql:97-106`) only triggers after 5 consecutive failures on one account, which stuffing (one guess per account) never reaches. Spec §3 line 118 makes Turnstile an owner decision; not implemented.
Impact: 1,000 IPv4 addresses give about 20,000 credential pairs per hour with no global signal. Leaked-password reuse is the main risk for customer accounts (order history, addresses).
Remediation: global failed-password counter (log and alert; switch to challenge-required above a threshold), Turnstile after N failures per IP or when the global rate trips. Owner decision.

### L1. Misleading `locked` notice
Evidence: `templates.ts` (diff, `accountSecurityNotice`, all three locales): the second line "We signed out your other sessions" is appended for every event, but `customer_password_attempt` (`...password.sql:97-106`) revokes nothing on lock.
Impact: a user under attack is told sessions were ended when they were not, and may skip action.
Remediation: make the second line event-specific; for `locked`, say only that the password is temporarily blocked and how to recover with an e-mail code.

### L2. Pepper hygiene
Evidence: `.env.example` contains no `CUSTOMER_PASSWORD_PEPPER` line (count 0; also `IP_HASH_SECRET` 0), while `docs/espacos/ecommerce-entrega-final.md:17` says to set secrets "from `.env.example`". `account-password.ts:5` and `account-credentials.ts:61-64` check only length >= 32, not entropy or distinctness from `CUSTOMER_CODE_SECRET`. No pepper version on `secret_hash` (spec line 112 marks it as hypothesis). Pepper is server-only (`account.functions.ts:61,69`), and failures log reason codes only (`account-credentials.ts:107-116`), so no leak found.
Impact: deploy may miss the secret (fails closed: password sign-in disabled) or reuse another secret. Rotation invalidates all passwords (recoverable via code reset).
Remediation: add both key names to `.env.example`; document "random 32+ bytes, unique"; plan a `v1$` prefix before the first rotation.

### L3. Lock state never decays
Evidence: `...password.sql:97-108`: `failed_count` and `lock_streak` reset only on success (`:91`) or password set (`:178`). Lock duration doubles to 24 h.
Impact: an attacker can keep the owner's password path locked indefinitely with about 5 attempts per day (within the 10/h per-e-mail limit). Code sign-in, reset and step-up by code are unaffected (`customer_login_verify` never reads the credential lock), so this is degradation, not lock-out. Stale failures from weeks ago also count toward the next lock.
Remediation: accept, or decay `failed_count` after a window (for example 24 h) and decay `lock_streak` after a lock-free period.

### L4. Password policy
Evidence: `account-password.ts:25-205` (about 170 entries plus 8 fragments). Minimum 10, maximum 128, NFKC, local-part check (`:226-247`). Policy runs only on set (`account-credentials.ts:199`), which is correct.
Impact: common 10+ character passwords outside the list are accepted (for example `Benfica2024!`).
Remediation: add a larger list (top 10k-100k) or an HIBP k-anonymity range check on set, failing open on outage.

### I1-I4
- I1: reset sign-in (`...code_purposes.sql:157-159`) and password sign-in write no `customer_security_events` row; spec line 85 lists `password_reset`. The reset then sends `password_changed` or `credential_added` on save, which is enough for detection. Optional: notify on reset completion with `password_reset`.
- I2: step-up raises privilege without rotating the token (`...password.sql:236`, `...code_purposes.sql:189`). Spec line 139 accepts this; the cookie is `__Host-`, HttpOnly, so fixation is not practical.
- I3: `customer_code_check` logs failures without purpose (`...code_purposes.sql:100`), so login-code guessing against an e-mail can put step-up and reset into guarded mode. A fresh code still verifies on first try, so owner access remains.
- I4: `customer_auth_purge` (`20270202000200_...code_auth.sql:214-256`) does not purge security events; they live until account deletion. Set a retention period for RGPD.

## Controls verified (no finding)

- **Hashing:** app sends `base64(HMAC-SHA256(pepper, NFKC(pw)))` (`account-password.ts:249-263`); SQL accepts only `^[A-Za-z0-9+/]{43}=$` (`...password.sql:128,163,226`). The plain password never reaches SQL params or logs, there are no NUL bytes, and input stays under bcrypt's 72-byte limit. bcrypt cost 12 with upgrade on login (`:89-94`). zod caps input at 128 before HMAC (`account-types.ts:96,101,109`). Limits run before hashing on every path.
- **Enumeration:** unknown e-mail, account without password, locked credential and wrong password all run exactly one bcrypt and return `invalid` (`...password.sql:84-87,139-141`), with the same body (`ACCOUNT_PASSWORD_INVALID_MESSAGE`) and a 1000 ms floor (`account-credentials.ts:54,134-173`). Reset uses the same request and verify path as login (`...code_purposes.sql:39-47`), and `newAccount` is not exposed. A correct password on a locked credential is never compared (no oracle).
- **Reset / pre-hijack:** an account is created only after proving mailbox ownership (code verify, `...code_purposes.sql:144-153`), so no password can be planted on someone else's e-mail. The reset session gets `step_up_at = now()`, which is equivalent proof to a step-up code. Codes are bound to purpose by HMAC input (`account.ts:114`) and by the SQL lookup (`...code_purposes.sql:80`), so a login code cannot satisfy step-up and vice versa.
- **Step-up:** `customer_session_guard(..., true)` gates set and remove (`...password.sql:44-47,167,199`) under the per-e-mail advisory lock, with the session row `FOR UPDATE` and account and e-mail re-checked. Step-up by code needs a live session plus a code sent to the session's e-mail (`...code_purposes.sql:49-66`). Password sign-in does not grant step-up.
- **Sessions:** password sign-in issues a new token and revokes the cookie's previous token (`...password.sql:145-150`). Set and remove revoke all other sessions and rotate the current token in the same transaction (`:179-181,213-215`). If the cookie write fails, the cookie is cleared (`account.functions.ts:174-182`). `email_code` cannot be removed (delete guard trigger), so remove never leaves an account without a sign-in path.
- **Notices:** the payload is built in SQL from a fixed `kind` (check constraint) and `a.email_norm`. The job schema validates `event` with `nativeEnum` (`email-send.ts` diff). Templates are plain text with fixed copy and no user-controlled content, so there is no injection. The dedupe key is per event uuid, so there is no accidental suppression. `locked` mail is limited to 1 per day per account (`...password.sql:103-106`). Enqueue errors are swallowed as warnings (`20270111000100_email_jobs.sql:30-31`), so the security action still commits.
- **Grants / definer:** all new functions are `security definer` with `search_path = public, pg_temp` and use qualified `extensions.crypt/gen_salt`. Helpers (`customer_account_lock`, `customer_session_guard`, `customer_security_notice`, `customer_password_attempt`, `customer_code_issue`, `customer_code_check`) are revoked from `public, anon, authenticated, service_role`. Entry points are revoked from `public, anon, authenticated` and granted to `service_role` only (`...password.sql:240-251`, `...code_purposes.sql:193-202`). `create or replace` keeps slice 1 signatures, so no stray overloads remain. The ServiceRpc allowlist matches the entry points (`service.server.ts:73-85`). `supabase/tests/L66.sql:86-104` asserts these privileges (not run here).
- **Slice 1 fix-pass, still holds:** M1 (per (e-mail, IP) caps plus guarded mode, `...code_purposes.sql:21-28,87-101`); M2 (global 600/h request and 300/h verify-fail caps, `account.ts:38-41,239-242,325-328`, also applied to step-up request and verify, `account-credentials.ts:268-271,357-359`); L1 (`p_prev_token_hash` revoke; sign-out returns `ok:false`, `account.ts:362-376`); L4 (`CUSTOMER_CODE_SECRET` length check, key in `.env.example`); same-origin check on all new mutating server functions via `callerOf` (`account.functions.ts:99-100`).

## Required before merge

1. Fix H1 (global hash budget plus IPv6 /48 bucket).
2. Owner decision on M1 (Turnstile or challenge after failures).
3. Fix L1 copy and L2 `.env.example`.
4. Run `supabase/tests/L65.sql` and `L66.sql` against a local database, including the privilege block and a concurrent set/remove race.
