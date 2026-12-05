# Customer account slice 3 (PR5, PR7, PR8, PR9) security review

Scope: migrations `20270202000500..000800`, `src/lib/site/shop/account/{account-orders*,account-google*,account-sessions,account-email-change,account-security.functions,account-erase*}.ts`, `account.functions.ts`, `service.server.ts`, `src/lib/shared/email/*`, plus `src/lib/shared/jobs/email-send.ts` for job payload handling. Static review only. Nothing was run against a database.

Already known and not repeated here: the callback route file does not exist yet, there is no UI, and `returnTo` is not implemented.

## Findings (by severity)

### H1. The Google callback always fails because of the same-origin gate (functional; blocks CA-12)
- Evidence: `account-google.functions.ts:136,142` calls `callerOf()`. That calls `isSameOrigin()` (`account.functions.ts:101`). `cart-cookie.ts:95-97` returns false when `Sec-Fetch-Site` is anything other than `same-origin` or `none`. The callback is a top-level navigation redirected from `accounts.google.com`, so browsers send `Sec-Fetch-Site: cross-site`. `fail()` therefore always runs.
- Impact: Google sign-in cannot work in a real browser. Unit tests mock the caller, so they do not catch this. It is not a vulnerability, but it creates pressure to loosen the check.
- Fix: give the callback its own caller builder that skips `isSameOrigin()` and keeps the IP/hash fail-closed checks. The CSRF control for the callback is the binding between the one-time `state` hash and the signed `__Host-` cookie (already in place at `account-google.ts:385`). Do not relax `isSameOrigin()` globally.

### M1. The erasure notice keeps the plain e-mail in the jobs table, possibly for a long time
- Evidence: `20270202000800...sql:49-53` queues `account_erased` with `to = v_email` after the account is deleted. In `email-send.ts:131-146`, `deferOrScrub` scrubs only code templates. Every other template, `account_security_notice` included, is deferred every hour (`JobDeferred(3600)`) for as long as e-mail is not configured. Any already queued jobs for that address (security notices, `email_change_blocked`) are not cancelled either.
- Impact: after an erasure the plain e-mail stays in `jobs.payload` until the send succeeds or the job goes dead. The dedupe key `email.send:account_erased:<tombstone id>` also ties the e-mail to the tombstone row while the payload exists. This works against the "HMAC only" promise (spec section 7, acceptance line 283).
- Fix: cap the lifetime of `account_erased` (and other notice) jobs, for example scrub after N hours, or drop the job at enqueue time when e-mail is not configured. Inside the erase transaction, scrub or cancel pending `email.send` jobs whose payload `to` is the erased address. Use a random id in the dedupe key instead of the tombstone id.

### M2. Free and taken targets in change e-mail take different amounts of time (enumeration by timing)
- Evidence: when the target is taken, the notice is queued inside the SQL transaction (`000700...sql:133-140`). When it is free, SQL returns `stored` and the server code then makes an extra `jobs_enqueue` round trip (`account-email-change.ts:152-154`). The response body is the same (`sent()`). The time floor is 400 ms (`account.ts:27`, `withFloor` at `account.ts:146-156`). Before the SQL call, the path already makes 3 rate-limit round trips plus the RPC from Workers to Supabase, so total time can go over 400 ms. Once it does, the extra round trip on the free path can be measured.
- Mitigating factors: the caller needs a signed-in session with a fresh step-up. Limits are 5 requests/h per session and per IP (`account-email-change.ts:45-46`) and 3/day per account in SQL (`000700...sql:122-123`). The taken path also e-mails the target's owner.
- Fix (pick one): queue both e-mails from the same layer, or make one extra round trip on both paths (for example, send the taken-path notice from the server code too). Also raise the floor for this action (for example 1,200 ms) or add jitter. Add a test that counts RPCs on both paths.

### L1. Unsalted `md5(e-mail)` in a dedupe key that outlives the payload scrub
- Evidence: `000700...sql:137` uses `'email_change_blocked:' || md5(v_new) || ':' || date`. Scrubbing clears the payload but keeps the dedupe key. An unsalted MD5 of an e-mail can be reversed with a dictionary, and it shows that someone tried to move an account onto that address.
- Fix: put a random UUID (as with the `v_id` code row) in the key, and enforce the once-per-day limit through a separate HMAC-keyed check, or drop the daily dedupe.

### L2. The tombstone HMAC can come from a different e-mail than the one erased
- Evidence: `account-erase.ts:86,107` takes the HMAC input from `runAccountSession` (one RPC). SQL then erases the account resolved by `customer_session_guard` in a second RPC (`000800...sql:30-35`). If a confirmed e-mail change lands between the two calls, the tombstone records the old address.
- Fix: pass `p_email` alongside `p_email_hmac`, and have SQL return `invalid` unless `p_email = g->>'email'`. The HMAC cannot be computed in SQL.

### L3. One secret is used for three purposes (`CUSTOMER_CODE_SECRET`)
- Evidence: the same key is used for code HMACs (`account.functions.ts:86-90`, message `email:purpose:code`), the OAuth cookie MAC (`account-google.functions.ts:72-75`, prefix `mp-oauth-cookie:`), and the erasure tombstone (`account-erase.functions.ts:24-28`, prefix `erase:`). The prefixes separate the uses and no output is ever revealed, so there is no forgery oracle. However, `erase:` is not strictly prefix-free against `email:...` (the SQL e-mail regex accepts `:`). More importantly, rotating the code secret silently makes every tombstone impossible to match.
- Fix: derive a subkey per purpose with HKDF, or use separate secrets. Document that the tombstone key must never be rotated without re-keying.

### L4. ID token claim checks are incomplete
- Evidence: `account-google.ts:188-207` checks `iss`, `aud`, `exp`, `nonce` (constant-time) and `email_verified`. It does not check `azp` when `aud` is an array, and it does not check `iat`. Skipping the signature check is acceptable: the token comes over TLS directly from the hard-coded token endpoint, with client authentication and PKCE (OIDC Core 3.1.3.7).
- Fix: when `aud` is an array, require `azp === clientId`. Optionally reject `iat` values in the future.

### L5. The Google-link code e-mail does not say what it is for
- Evidence: `enqueueAccountCode` (`account.ts:186-206`) sends `account_code` without a purpose field. `email-send.ts:50-57` has no purpose, so the `link_google` code e-mail looks the same as a sign-in code e-mail.
- Fix: add `purpose` to the payload and template text, for example "a Google account asked to be linked to your account; if this was not you, ignore this e-mail".

### L6. Pending OAuth cookie: plain e-mail inside, and a shorter lifetime than the flow
- Evidence: `account-google.ts:134-139` stores the account e-mail as base64url in the cookie. The cookie is HMAC-signed but not encrypted, and is httpOnly and `__Host-` in production. The cookie lives 600 s (`account-google-cookie.ts:5`). The pending flow lives `account_code_ttl_minutes`, which can be set up to 1440 (`000600...sql:187-191`).
- Fix: keep only the state in the cookie and read the e-mail from the flow row (`google_email_norm`) in SQL. Set the cookie max-age from the TTL.

### L7. The callback redirect origin can fall back to the request host
- Evidence: `account-google.functions.ts:133-134` uses `originOf() ?? own`. In production without `SITE_URL`, the error redirect uses the host from the request URL. Cloudflare routing limits this, so the risk is low.
- Fix: in production, use a relative `Location` (`/account/...`) or a fixed configured origin.

### Info
- **I1, orders:** orders are matched to an account by checkout e-mail (`000500...sql:53-54`). A guest who mistyped their e-mail exposes order lines and totals (no address) to whoever owns that address. This is the same exposure as `/track`, by design. Record it in the privacy notice.
- **I2, sessions:** revoking one session by id does not need step-up (`000700...sql:50`), as the spec specifies. A stolen session can sign other devices out one at a time. This is acceptable because it is noticeable and recoverable.
- **I3, tests:** only `L69.sql` asserts privileges (`has_function_privilege`). L68, L70 and L71 do not test that anon and authenticated cannot execute the new functions.

## Verified as sound
- **Grants:** every new function is `security definer` with `search_path = public, pg_temp`. `revoke all` covers public, anon and authenticated. Only service_role gets `execute` on entry points. The internal helpers (`customer_session_account`, `customer_session_open`, `customer_google_linked_notice`, `customer_session_email`, `customer_session_keep_one`) are also revoked from service_role. The tables have RLS on with no policies and all privileges revoked (`000100...sql`). The dynamic delete on newsletter rows binds the value as a parameter (`000800...sql:44`).
- **IDOR:** order, preference, session and security-event functions resolve the account from the session token hash inside SQL. No id or e-mail comes from the client. Foreign and unknown order numbers both return `not_found`. Revoke-by-id is scoped by `account_id` and excludes the current session.
- **OAuth:**
  - `state` is single-use: the hash is stored, then `used_at` is set under `FOR UPDATE`.
  - PKCE uses S256. `nonce` is compared in constant time. The cookie MAC is constant-time and its two shapes (started, pending) cannot be confused.
  - A link-intent flow is bound to `account_id`, and the callback requires a fresh step-up.
  - A Google sign-in on an existing e-mail without a Google link needs a mailbox code, with cooldown, per-IP/per-e-mail/failure caps and 5 attempts. A `sub` cannot be linked twice.
  - An invalid input consumes the flow.
- **Locks:** `customer_session_guard` takes the per-e-mail advisory lock (`000300...sql:33`), so erase, link and email-change run under it. Email change takes both locks in a fixed order.
- **Rate limits fail closed:** `rate-limit.ts:3-13` returns false on error.
- **Logging:** logs contain failure codes only. No codes, tokens or e-mails were seen in `logError` calls.
- **Email change:** the code is sent to the new address, so ownership is proven before orders follow the new e-mail. The notice goes to the old address because it is sent before the update (`000700...sql:197-198`). Other sessions are revoked and the current token is rotated.

## Not reviewed (out of time)
- Contents of `supabase/tests/L68-L71.sql` beyond the privilege grep, and the `*.test.ts` files.
- `account-orders-types.ts` schemas, `customer_sessions_list`, `customer_auth_purge` handling of pending OAuth flows.
- Retention hook semantics (`customer_pii_anonymise_due`): left to `data-integrity-auditor`. Note that it updates `customers` without a version bump or audit.
- Templates for header/subject injection.

## Verdict
No Critical findings, and no exploitable High-severity security vulnerability. **Not ready to ship Google sign-in** because of H1 (functional). Fix M1 before PR9 (erasure) is enabled in production. Fix M2 or formally accept it. L1-L7 are hardening steps for the next pass. A re-review is needed once the callback route and UI exist.
