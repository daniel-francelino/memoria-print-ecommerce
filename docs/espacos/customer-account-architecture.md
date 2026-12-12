# Customer account: architecture and implementation plan

> Status: server side implemented and reviewed (PR1-PR5, PR7-PR9); PR6 UI in progress; PR10 docs. Owner decisions in section 1 are settled. Implements `customer-account-analysis.md`. Sections 2, 9 and 10 reflect what exists; the rest is the original design.
> Labels: **[code]** verified in the repository; **[hypothesis]** reasoned, not verified; **[confirmar]** check in the target environment; **[owner decision]** ask, never assume.
> Graphify graph not present; evidence from targeted reads.
> Story IDs: CA-1..CA-9 keep the analysis meaning (CA-9 = purge, added here); CA-10..CA-16 are new (section 9).

## 1. Decisions

Settled by the owner:
- Same Supabase project and same Worker. No second project.
- **Option (c):** customer identity in dedicated tables outside `auth.users` (no `profiles` row, no approval queue, no team surface).
- **Multi-credential login**, not only e-mail code: `customer_accounts` (identity) + `customer_credentials` (`email_code`, `password`, `oauth_google`; extensible) + one shared session mechanism.
- All customer auth screens and flows are specified here (section 6).
- Guest checkout stays untouched; checkout/price critical zone unaffected.

### Evidence
- **[code]** `handle_new_user` inserts a pending `profiles` row for every `auth.users` row (`20261005000000_auth_profiles.sql:215-259`); `email_for_username` is granted to `anon` (`:244-255`). Customers in Auth would mix with the team: reason for (c).
- **[code]** The shop already has the needed pattern: tables with RLS on and no policy/grants; `security definer` functions for `service_role` only; `isSameOrigin`, `clientIp`, `hashIp`, `allowed` (`rate_limit_hit`) before the RPC (`tracking.functions.ts`, `20270108000100_shop_tracking.sql`); opaque cookie with only SHA-256 stored (`cart-cookie.ts`: `newCartToken`, `sha256Hex`, `byteaOf`, `__Host-` in prod).
- **[code]** `src/lib/site/shop/**` is already in the ESLint `serviceRoleAllowed` list for `site`.
- **[code]** Orders link to buyers by e-mail: `shop_checkouts.customer_email` (index on `lower(customer_email)`), `customers.email_norm`; `orders.customer_id` is `on delete restrict`.
- **[code]** pgcrypto is installed (`extensions.crypt`, `gen_salt('bf', 10)` in `20261005001700_media_sharing.sql`; order portal password in `20261012001300_order_portal_password.sql`).
- **[code]** `package.json` has `"test": "vitest run"` (vitest 5.1.2); no argon2/bcrypt/jose package; `vite.config.ts` uses Nitro with Cloudflare default target. **[confirmar]** `nodejs_compat` and the Worker CPU limit of the target plan (no `wrangler` file found).
- **[code]** Tracking e-mail is wired at SQL level (`20270111000100_email_jobs.sql`, `EmailTemplate.TrackingCode`, `email-send.ts`); the analysis gap is outdated.

### Trade-offs of (c)
Cost accepted: session, code, password and OAuth logic is security-sensitive custom code, mitigated by copying repository patterns and mandatory `security-analyst` review. Benefits: no team/customer mixing, same DB and Worker, high reuse (`jobs`, `rate_limit_hit`, cart cookie).

## 2. Data model

Migrations in `supabase/migrations/` (never edit existing; fixes go in new files). Actual files, all `20270202......_customer_account_*`:
- `000100_tables`: tables, indexes, settings columns, RLS lockdown.
- `000200_code_auth`: code request/verify, session get/revoke/list, purge.
- `000250_settings_set`: `shop_settings_set` accepts the new account settings.
- `000300_password`: set/verify/change/remove password, lockout.
- `000350_code_purposes`: extra code purposes (reset, step-up).
- `000400_hardening`: slice 1 and 2 review fixes (session rotation grace, guarded mode).
- `000500_orders`: order list/detail, preferences.
- `000600_google`: OAuth flow start/complete, link, unlink.
- `000700_security`: step-up, change e-mail, credential list, revoke others, security events.
- `000800_erasure`: erase, retention hook (off).
- `000900_slice3_fixes`: slice 3 review fixes (locks, erase signature, locale allowlist `pt`, `en`, `es`).

Then `npm run db:types` and `npm run check:consistency`.

### 2.1 Tables
All: RLS enabled, no policy, `revoke all ... from public, anon, authenticated, service_role` (as `shop_tracking_codes`); access only through `security definer` functions callable by `service_role`.

`customer_accounts`
- `id uuid pk`, `email_norm text not null unique` (check `<= 254`, `= lower(btrim(..))`, pattern as `shop_checkouts_email_check`), `locale text` (check as `shop_checkouts.locale`), `status text not null default 'active'` check in (`active`), `version int not null default 1`, `created_at`, `last_login_at`.
- Profile (migration `20270214000100`): `display_name`, `phone_e164`, `phone_country`, all nullable; see `customer-profile.md`.
- Accounts exist only with a verified e-mail: created on first successful code verification or verified Google login, never on request. This removes pre-hijacking (an attacker registering a victim's e-mail with a password).
- No address on the account row (addresses live in their own table). Name and main phone are optional profile fields, never required at sign-up (minimisation).

`customer_credentials`
- `id uuid pk`, `account_id uuid not null references customer_accounts on delete cascade`, `kind text not null` check in (`email_code`, `password`, `oauth_google`) (extend by new migration), `identifier text null` (Google `sub`), `secret_hash text null` (bcrypt string for `password`), `created_at`, `last_used_at`, `failed_count int not null default 0`, `locked_until timestamptz null`.
- `unique (account_id, kind)`; `unique (kind, identifier) where identifier is not null`; check: `kind = 'password'` requires `secret_hash`, `kind = 'oauth_google'` requires `identifier`, `email_code` has neither.
- Every account gets an `email_code` row at creation: it is the recovery/fallback credential and is **not removable** (guarantees "never remove the last one"; the SQL function also counts remaining credentials under `for update` on the account row).

`customer_login_codes`
- `id uuid pk`, `email_norm text not null`, `purpose text not null` check in (`login`, `reset`, `step_up`, `change_email`, `link_google`), `new_email_norm text null` (only `change_email`), `flow_id uuid null` (only `link_google`), `code_hash bytea not null` (32 bytes), `expires_at`, `attempts int not null default 0`, `used_at`, `created_at`.
- Indexes: `(email_norm, purpose, created_at desc)`; partial unique `(email_norm, purpose) where used_at is null`; `(expires_at)`. Same shape as `shop_tracking_codes`.

`customer_sessions`
- `id uuid pk`, `public_id uuid not null unique default gen_random_uuid()` (shown in the sessions list, never the token), `account_id` (FK cascade), `token_hash bytea not null unique` (32 bytes), `method text` (credential kind used), `ua_label text` (coarse, e.g. "Chrome on Windows", max 80), `country text null` **[confirmar `cf-ipcountry` header]**, `created_at`, `last_seen_at`, `idle_expires_at`, `expires_at`, `revoked_at`, `step_up_at timestamptz null`.
- No plain IP stored.

`customer_oauth_flows`
- `id uuid pk`, `state_hash bytea unique`, `intent text` check in (`signin`, `link`), `account_id uuid null` (set for `link`), `expires_at` (10 min), `used_at`, plus pending-link fields filled by the callback: `google_sub text`, `google_email_norm text`. PKCE verifier and nonce live in a signed, short-lived httpOnly cookie, never in the DB.

`customer_security_events`: `id`, `account_id` (FK cascade), `kind` (`password_changed`, `password_reset`, `credential_added`, `credential_removed`, `email_changed`, `sessions_revoked`, `locked`, `google_linked`), `created_at`. No IP, no secrets. Feeds the security notification e-mails and the settings "recent activity" list.

`customer_account_erasures`: `id`, `email_hmac bytea`, `erased_at`. No plain e-mail, never updated.

`shop_settings` new columns (checked, same style as tracking): `account_code_ttl_minutes` (10, 1..1440), `account_code_max_attempts` (5), `account_max_failures_per_day` (15), `account_session_idle_days` (7), `account_session_max_days` (30), `account_password_max_failures` (5), `account_password_lock_minutes` (15), `account_step_up_minutes` (10), `pii_retention_months null` (null = hook off). All values **[owner decision]**; defaults are proposals.

### 2.2 Link to orders, money, permissions
- No FK to `customers` or `orders`. An order belongs to the account when `lower(shop_checkouts.customer_email) = customer_accounts.email_norm` and `order_id is not null`, via `shop_checkouts_email_idx`. Same trust level as guest tracking **[code]**. Known weakness **[hypothesis]**: an order typed with someone else's e-mail is visible to that mailbox owner after login; equal to tracking today, the view has no address.
- **Consequence of change e-mail:** orders follow the e-mail, so after a change the old orders are no longer listed (they stay reachable by guest tracking with the old e-mail). Stated in the UI copy; alternative (keep an e-mail history) is an **[owner decision]**.
- ERP-created and custom orders are not shown in MVP **[owner decision]**.
- Money: cents integers from server snapshots. List summary: `number`, `status`, `createdAt`, `currency`, `totalCents`, `itemCount`. Detail reuses `public.shop_tracking_view(order_id)` **[code]** and `trackingOrderSchema`; do not fork it.
- No new `Action`. No customer role touches Postgres through `anon` or `authenticated`; every function takes `p_token_hash` and resolves the account in SQL (the app never passes an account id). Staff tooling would need one `Action.Módulo.Verbo` plus SQL, not auto-assigned **[owner decision]**.
- CA-6/CA-7 hold by construction (no `auth.users`, no `profiles`, cookie is not a Supabase session); verified in PR10.

## 3. Credential model

### 3.1 Shared rules
- One account per `email_norm`. One credential per kind per account. All kinds end in the same `customer_sessions` row; `method` records which was used.
- **Step-up** = `step_up_at` within `account_step_up_minutes`, obtained by e-mail code (always possible) or by password re-entry (if the account has one). Required for: set/change/remove password, link/unlink Google, change e-mail, erase account, revoke all sessions.
- **Revoke other sessions** (keep the current one, fresh token rotated) on: password set/change/reset/remove, credential removal, e-mail change. Revoking all (including current) on erasure. Each also writes a `customer_security_events` row and sends a notification e-mail to the account e-mail (template `account_security_notice`).
- **Add/remove rules:** adding needs step-up; removing needs step-up and at least one other credential remaining; `email_code` is never removable. Removing the only login method other than `email_code` is allowed because `email_code` remains.
- Same answer for any failure on public endpoints; details only in server logs without secrets.

### 3.2 E-mail code (login, sign-up, recovery)
- Sign-up and sign-in by code are the same endpoint (`requestAccountCode`, `purpose: login`): new e-mail creates the account on successful verify; existing e-mail signs in. Same answer in both cases.
- **Changed from the earlier draft:** codes are now sent to any e-mail (sign-up must work for non-buyers). Abuse (mail bombing strangers) is bounded by limits in 3.7 plus optional Cloudflare Turnstile on the request form **[owner decision; confirmar Turnstile keys, server-only secret]**. "Buyers only" stays an owner option (question 2).
- Code: 6 digits, `crypto.getRandomValues` without modulo bias; stored as `HMAC-SHA256(CUSTOMER_CODE_SECRET, email_norm:purpose:code)` (tracking uses plain SHA-256 and defers a pepper, migration header lines 16-17). TTL, 5 attempts per code, one live code per (e-mail, purpose) (advisory lock). Caps are keyed by requester, not by e-mail alone (see "Lockout and guessing bound").
- E-mail sent through `ServiceRpc.JobsEnqueue` (dedupe `account_code:<id>`), payload scrubbed after send or on last attempt, liveness check before sending (copy `TrackingCode` branches, `email-send.ts:90,115-117`). Enqueue failure swallowed and logged without the code. Equalised response time via `deps.sleep` as `runTrackingRequest` **[confirmar in `tracking.ts`]**.
- **Lockout and guessing bound (slice 1 review, owner direction).** A third party who knows an e-mail must not be able to lock its owner out.
  - Per (e-mail, IP hash): 60 s cooldown is global per e-mail (protects a fresh code for 60 s); 5 codes/24 h (`account_max_codes_per_ip_day`); 15 failed verifies/24 h (`account_max_failures_per_day`, logged in `customer_login_fail_log`). An IP over its failure cap can neither verify nor request, so one attacker IP is stopped at 15 guesses/day without touching anyone else.
  - Global per e-mail, much higher: 30 codes/24 h (`account_max_codes_per_email_day`) and 60 failures/24 h from all IPs (`account_max_failures_per_email_day`). Global per site: 300 failures/hour (`account_max_failures_global_hour`).
  - When a global failure ceiling trips, verification enters guarded mode instead of locking: a freshly issued, unexpired code (no attempt yet) is still verifiable, but any wrong guess burns it at once and a code with an attempt is never compared. Failures from other IPs therefore never block the owner's fresh code.
  - Bound: per e-mail per day at most 15 guesses per IP; across all IPs at most 60 failures before guarded mode plus 1 guess per code, with at most 30 codes, so about 90 guesses/day, 9e-5 success chance per day (about 3% per year of sustained targeting, which also needs many IPs and sends the victim up to 30 e-mails/day). Per-code burn (5) and per-IP limits (10 requests, 30 verifies per hour) are unchanged. A distributed attacker with enough IPs can still exhaust the 30 codes/day ceiling or burn the live code with wrong guesses: accepted, residual DoS only; Turnstile on the request form remains the owner decision that would close it.
  - App level (via `allowed()`, fail closed, constants in `account.ts`): global 600 code requests/hour (over it: normal answer, nothing sent, log `account_request_global_cap`), and each failed verify hits a global 300/hour counter (log `account_verify_global_cap`; enforcement is the SQL guarded mode because `allowed()` cannot peek). SQL guarded or per-IP-capped answers log `account_verify_guarded`. No log line carries an e-mail or a code.
  - `CUSTOMER_CODE_SECRET` must be at least 32 characters. Missing: `account_code_secret_missing`; short: `account_code_secret_too_short`. The visitor still gets the generic answer (enumeration safety), so watch these two log lines after deploy.
- Verify: increments attempts on mismatch, burns at max; success marks `used_at`, creates/loads the account, inserts a fresh session token (rotation, no fixation), sets `last_login_at`.

### 3.3 Password
**Hashing: where it runs [confirmar]**

| Option | Verdict |
|---|---|
| Postgres `pgcrypto` bcrypt (`extensions.crypt`, `gen_salt('bf', 12)`) | **Chosen.** Precedent in repo (cost 10). CPU is on the DB, not the Worker, so the Worker CPU limit is not hit. Hash string carries its cost, so later rehash on login is possible |
| Worker WebCrypto PBKDF2-SHA256 | Native and fast, but Cloudflare caps iterations (about 100k **[confirmar]**), below current OWASP guidance (600k). Fallback only |
| argon2id/scrypt in WASM on the Worker | Not in the repo; CPU limit and Nitro WASM bundling risk **[confirmar]**. Rejected for MVP |

- Pre-hash in the app: `pre = base64(HMAC-SHA256(CUSTOMER_PASSWORD_PEPPER, NFKC(password)))`, sent to SQL, which stores `crypt(pre, gen_salt('bf', 12))`. Effects: the plain password never reaches Postgres or its logs; bcrypt's 72-byte limit disappears (44 chars); a DB-only leak is not crackable without the pepper. Pepper rotation = versioned prefix on `secret_hash` **[hypothesis, design when needed]**.
- Cost 12 timing on the project's DB size **[confirmar]**; if too slow, 10 (the repository value). Hashing is DB CPU: rate limits run before any hash (a DoS vector otherwise).
- Unknown e-mail on password sign-in runs a dummy `crypt` against a constant hash to equalise time.
- **Policy:** 10 to 128 characters; no composition rules, no periodic expiry; reject common passwords (embedded denylist of a few thousand; HIBP k-anonymity range check is optional **[owner decision]**) and passwords containing the e-mail local part; paste and password managers allowed; client meter is advisory, the server enforces.
- **Set/change:** requires step-up (current password or fresh code); revokes other sessions.
- **Lockout (per credential, not per account):** `account_password_max_failures` consecutive failures set `locked_until` (15 min, doubling per repeated lockout up to 24 h); success resets. A locked password never blocks e-mail-code or Google sign-in, so an attacker cannot lock the owner out of the account. Locked answers are identical to wrong-password answers for the unknown/known e-mail (the lock is only revealed as generic "try again later or use an e-mail code"). Locks emit `locked` event and, once per day, a notice e-mail.
- **Credential stuffing:** per-IP and per-e-mail limits (3.7) before hashing, Turnstile required after N failures from an IP **[owner decision]**, uniform answers, no login hint by response size or time.
- **Reset:** forgot password = e-mail code with `purpose: reset`; verifying creates a normal session with `step_up_at = now` and redirects to the forced "set new password" screen; on save, other sessions are revoked and a security e-mail is sent. If the account has no password the same screen simply adds one.

### 3.4 Google OAuth (authorization code + PKCE)
1. `startGoogleAuth {intent, returnTo}`: server creates `customer_oauth_flows` (state hash), generates `state`, `nonce`, `code_verifier` (S256 challenge); verifier + nonce go into a signed httpOnly cookie (`__Host-mp_oauth`, 10 min, `sameSite: lax`); redirect to Google with `scope=openid email` only (no profile), `response_type=code`, `prompt=select_account`.
2. Callback `GET /account/google/callback` (server route): reject unless state matches an unused unexpired flow and the cookie, consume the flow (one-time), exchange the code server-side with the verifier and `GOOGLE_OAUTH_CLIENT_SECRET`, take the ID token from the token endpoint over TLS and validate `iss`, `aud`, `exp`, `nonce`, `sub`, `email`, `email_verified === true` (spec allows skipping signature checks for a token received directly from the token endpoint; no `jose` dependency needed **[confirmar]**).
3. Decide:
   - `sub` already linked: sign in (session `method = oauth_google`). The link is by `sub`, never by e-mail, so a later Google e-mail change does not matter.
   - No credential, no account with that e-mail, `email_verified`: create account and credential, sign in.
   - No credential, **account with that e-mail exists**: do not link silently. Store the pending link on the flow, send an e-mail code (`purpose: link_google`) to the account e-mail and show the code-entry screen; the link is created only after the correct code (proves mailbox ownership). If the user started from settings with a current step-up, link directly.
   - `email_verified` false or missing: refuse with the generic error.
4. Errors (user denied, state mismatch, token failure, expired flow) go to `/account/sign-in?error=oauth` with a generic message; nothing from Google is shown unescaped.
5. Provider credentials are server env only (`GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, redirect URI derived from the site origin), no `VITE_` prefix. Default to a Google OAuth client in testing mode with test users and a localhost redirect; separate production client **[confirmar redirect URIs per environment]**. Consent screen and privacy text are legal/owner items.
6. Unlink: needs step-up, `email_code` remains by construction.

### 3.5 Change e-mail
Needs step-up. User enters the new e-mail; a code goes to the **new** address (`purpose: change_email`, `new_email_norm` stored). If the new address already has an account, no code is sent; that address receives an informational e-mail instead; the UI answer is identical. On the correct code: update `email_norm` under lock, keep `version`+1, revoke other sessions, send notice to the **old** address, write event. Orders follow the new e-mail (2.2).

### 3.6 Sessions
- Opaque 32-byte token from `newCartToken`, SHA-256 at rest, cookie `__Host-mp_account` (prod) / `mp_account` (dev), `httpOnly`, `secure` in prod, `sameSite: lax`, `path: /`, `maxAge` = absolute lifetime; helpers as `cart-cookie.ts` in `account-cookie.ts`. `Cache-Control: no-store` on account responses **[confirmar header mechanics]**.
- Valid if not revoked and before `idle_expires_at` and `expires_at`; idle extended at most once per hour.
- New token on every login; the session presented by the cookie (if any) is revoked in the same transaction (`p_prev_token_hash`). Sign-out revokes server-side; if the revoke fails the cookie is still cleared, the failure is logged and the answer is `ok: false`. A success whose cookie cannot be written (expiry already passed) answers failure. Step-up success does not rotate; password/e-mail change rotates the current token.
- Users list (`public_id`, label, country, created, last seen, current flag) and revoke one / all others. Purge: `customer_auth_purge(limit)` deletes used/expired codes (1 day), expired flows, expired/revoked sessions (7 days); hooked to the same job as `shop_tracking_codes_purge` **[confirmar `shop.purge`]**.

### 3.7 Rate limits (via `allowed()`; fail closed **[code]**; keys are hashed IP and e-mail HMAC; all values [owner decision])

| Action | Per IP-hash | Per e-mail-HMAC |
|---|---|---|
| request code (login/reset/step-up/change e-mail) | 10/h; 5 codes/24 h per (e-mail, IP) | 5/h, 60 s cooldown, 30 codes/24 h; global 600/h |
| verify code | 30/h; 15 failures/day per (e-mail, IP) | 20/h, 5 attempts/code, 60 failures/day (guarded mode); global 300 failures/h |
| password sign in | 20/h | 10/h before any hash; credential lock after 5 consecutive |
| set/change password, step-up by password | 10/h | per session 10/h |
| Google start / callback | 20/h | none |
| change e-mail request | 5/h | per account 3/day |
| erase | 3/h | per account 3/day |

Rate-limited code requests return the normal "sent" answer; rate-limited password attempts return the generic failure.

### 3.8 Enumeration safety
Identical body and status for known/unknown e-mail on: request code, password sign-in, forgot password, change e-mail, sign-up. No account row or e-mail for abuse paths; equalised time; timing of dummy hash. Google callback reveals nothing about other e-mails.

## 4. Server functions

All `createServerFn({ method: "POST" })` (callback is a GET server route), zod `validator`, in `src/lib/site/shop/account/account.functions.ts`; pure logic with injected deps in `account.ts` (as `tracking.ts` + `TrackingDeps`). Each applies `isSameOrigin()`, `clientIp()` -> `hashIp`, rate limits, then the RPC. Outputs are zod-parsed before returning. Failure reasons never distinguish known/unknown.

Add to `ServiceRpc` (`src/lib/shared/supabase/service.server.ts`): `CustomerLoginRequest`, `CustomerLoginVerify`, `CustomerPasswordSignIn`, `CustomerPasswordSet`, `CustomerPasswordRemove`, `CustomerOauthStart`, `CustomerOauthConsume`, `CustomerCredentialUnlink`, `CustomerStepUp`, `CustomerEmailChangeRequest`, `CustomerEmailChangeConfirm`, `CustomerCredentialsList`, `CustomerSessionGet`, `CustomerSessionsList`, `CustomerSessionRevoke`, `CustomerOrdersList`, `CustomerOrderGet`, `CustomerAccountUpdate`, `CustomerAccountErase`, `CustomerAuthPurge`, `CustomerLoginCodeLive`.

| Server fn | Input (zod) | Output |
|---|---|---|
| `requestAccountCode` | `{ email: email.max(254), purpose: 'login'\|'reset' }` | `{ ok:true, message }` always |
| `verifyAccountCode` | `{ email, code: /^[0-9]{6}$/, purpose: 'login'\|'reset'\|'link_google' }` | `{ ok:true, next }` + cookie; `next` in (`orders`, `set_password`, `done`); generic `{ ok:false }` |
| `signInWithPassword` | `{ email, password: string 1..128 }` | `{ ok:true }` + cookie, or generic `{ ok:false }` |
| `startGoogleAuth` | `{ intent:'signin'\|'link', returnTo?: allowlisted path }` | `{ url }` (redirect) |
| `getAccountSession` | none | `{ signedIn:false }` or `{ signedIn:true, email, locale, version, credentials:['email_code','password'?,'oauth_google'?], stepUpActive }` |
| `requestStepUp` / `verifyStepUp` | `{}` / `{ code } \| { password }` | `{ ok }` ; sets `step_up_at` |
| `setAccountPassword` | `{ newPassword }` (step-up required) | `{ ok }`, others revoked |
| `removeCredential` | `{ kind: 'password'\|'oauth_google' }` (step-up) | `{ ok }`; `last_credential` impossible |
| `requestEmailChange` / `confirmEmailChange` | `{ newEmail }` / `{ code }` | `{ ok:true, message }` identical |
| `listAccountSessions` / `revokeAccountSession` / `revokeOtherSessions` | `{}` / `{ id: uuid }` / `{}` | list / `{ ok }` |
| `signOutAccount` | none | `{ ok }`, idempotent, clears cookie |
| `listAccountOrders` | `{ cursor: string\|null, limit: 1..20 }` | `{ items: OrderSummary[], next }` |
| `getAccountOrder` | `{ number: 1..40 }` | `{ ok, order: TrackingOrder }`; foreign = unknown = `not_found` |
| `updateAccountPreferences` | `{ locale, version }` | `{ ok, version }` / `conflict` |
| `eraseAccount` | `{ confirm: literal true }` (step-up) | `{ ok }`, cookie cleared |

Messages are constants in `account-types.ts` (like `TRACKING_*_MESSAGE`); the "15 minutos" hard-coded in `TRACKING_REQUEST_MESSAGE` is a known defect **[code]**: account messages take minutes from settings. New e-mail templates in `src/lib/shared/email/{types,templates}.ts` and `email-send.ts`: `account_code`, `account_security_notice`, `account_email_change_notice`, locales pt-PT / pt-BR / en as existing. Codes and passwords are never logged.

## 5. Code placement

- `src/lib/site/shop/account/`: `account-types.ts`, `account.ts`, `account.functions.ts`, `account-cookie.ts`, `account-password.ts` (policy, pre-hash), `account-google.ts` (PKCE, state, ID token checks), `account-errors.ts`. Do not create `src/lib/site/account/` (needs an ESLint change).
- `src/components/site/shop/account/`: `account-shell.tsx`, `sign-in-chooser.tsx`, `code-entry.tsx` (extract the input shared with `track-form.tsx` without changing its behavior), `password-sign-in.tsx`, `password-fields.tsx`, `account-orders.tsx`, `account-order-detail.tsx`, `security-settings.tsx`, `sessions-list.tsx`, `erase-account.tsx`, `claim-account-cta.tsx`.
- Reuse `src/components/shared/ui`, `checkout-field.tsx`, `shop-states.tsx`, `order-timeline.tsx`, `order-summary.tsx`, design tokens (no raw colours; ESLint enforces). Site never imports from `erp`, `pdv`, `cms`.
- All account routes `robots: noindex` (as `track.tsx`) and excluded from `sitemap[.]xml.ts`. Guards are server-verified (`beforeLoad` + `getAccountSession`), never only client state. `returnTo` is allowlisted to `/account/**` (no open redirect). Router generation command **[confirmar]**.
- Secrets: `CUSTOMER_CODE_SECRET`, `CUSTOMER_PASSWORD_PEPPER`, `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, optional `TURNSTILE_SECRET`; plus existing IP-hash secret. Server only, no `VITE_` prefix, never printed **[confirmar where Worker env vars are documented]**.

## 6. Screens and flows

### 6.0 Common rules (apply to every screen)
- **Copy:** every string in `src/lib/site/shop/shop-texts.ts` under `account.<screen>.<key>` with `pt` (pt-PT per store direction), `en`, `es`; server messages as constants. No loose text. Language register is an **[owner decision]** (analysis says pt-BR). Keys listed per screen are the minimum.
- **States:** `loading` (skeleton from `shop-states.tsx`), `empty`, `error` (generic, retry), `locked` (generic "too many attempts"), `expired` (code/link expired: offer resend). Buttons disabled while pending; no double submit.
- **a11y:** labelled inputs (`<label>`), errors in `aria-live="polite"` and linked with `aria-describedby`, focus moves to the first error or the new heading on route change, visible focus, tap targets 44 px, no colour-only state, `autocomplete` attributes (`email`, `current-password`, `new-password`, `one-time-code`), code field `inputmode="numeric"`, show-password toggle with accessible name, no auto-redirect timers without notice.
- **zod:** `email = z.string().trim().email().max(254)`; `code = /^[0-9]{6}$/`; `password = string().min(10).max(128)`; the server revalidates everything.
- **Layout:** handoff to `ux-ui-designer` (`/design-plan`) before UI work; this doc defines behavior, not layout.
- **Acceptance (all):** works in pt/en/es; keyboard only; no enumeration; no secret in URL, log or analytics (do not attach account id or e-mail to visitor events; reconcile with `storefront-analytics.md` **[hypothesis]**).

### 6.1 Flow overview
```mermaid
flowchart LR
  A[/account/sign-in/] -->|e-mail| B[/account/sign-in/code/]
  A -->|password| C[/account/sign-in/password/]
  A -->|Google| G[Google] --> H[/google/callback/]
  A -->|forgot| F[/account/forgot-password/]
  A -->|new| S[/account/sign-up/] --> B
  B --> O[/account/ orders/]
  C --> O
  H -->|linked or new| O
  H -->|e-mail exists| L[/account/link/ code/] --> O
  F --> R[/account/reset-password/] --> O
  O --> D[/account/orders/:number/] & T[/account/settings/]
```

### 6.2 Public screens

**S1 Sign in (method chooser)** `/account/sign-in`
- Purpose: choose method. Fields: `email` (shared by the code and password paths); buttons "Continue with e-mail code", "Use password", "Continue with Google"; links to sign up and forgot password. Server fns: `requestAccountCode`, `startGoogleAuth`. States: loading on submit; error (generic); `?error=oauth` banner; `locked` generic message; already signed in redirects to `/account`.
- Keys: `signIn.title, email.label, email.error, method.code, method.password, method.google, link.forgot, link.signUp, error.generic, error.oauth, error.rateLimited`.
- Accept: code path never reveals if the e-mail exists; Google button leaves the site only after the click.

**S2 Sign up** `/account/sign-up`
- Purpose: create account. Fields: `email`; optional checkbox accepting terms/privacy link (text legal-owned **[owner decision]**). Action: same as S1 code path (account is created on verify); Google alternative. After verify, optional screen "add a password" (S8 variant, skippable). Keys: `signUp.title, signUp.terms, signUp.submit, signUp.hasAccount, signUp.skipPassword`.
- Accept: existing e-mail behaves as sign-in with the same message; no account exists before the code is verified.

**S3 Code entry** `/account/sign-in/code?purpose=login|reset`
- Fields: `code` (6 digits, one-time-code). Server fns: `verifyAccountCode`, `requestAccountCode` (resend, shows cooldown). States: loading; `invalid` (generic, remaining attempts not revealed); `expired` (resend); `locked` (daily cap, generic). E-mail comes from the previous step (kept in memory/session storage, not URL).
- Keys: `code.title, code.help (minutes from settings), code.label, code.resend, code.cooldown, code.invalid, code.expired, code.back`.
- Accept: success sets cookie and goes to `returnTo` or `/account`; `reset` goes to S7; wrong code burns after max attempts.

**S4 Password sign in** `/account/sign-in/password`
- Fields: `email`, `password` (show/hide). Server fn: `signInWithPassword`. States: loading; `error` single generic message "e-mail or password incorrect"; `locked` generic "too many attempts, try later or use an e-mail code" with button to code path; Turnstile after N failures if adopted.
- Keys: `password.title, password.label, password.show, password.hide, password.invalid, password.locked, password.useCode, password.forgot`.
- Accept: unknown e-mail and wrong password are indistinguishable (body, status, time); password lock does not stop code sign-in.

**S5 Forgot password** `/account/forgot-password`
- Fields: `email`. Fn: `requestAccountCode(purpose: reset)`. Always shows "if the e-mail can be used, we sent a code", then S3 (`reset`). Keys: `forgot.title, forgot.help, forgot.submit, forgot.sent`.
- Accept: same answer for any e-mail; works even if the account has no password.

**S6 Google callback and link** `GET /account/google/callback` (server route, no UI) and `/account/link`
- Callback outcomes: signed in -> `/account`; pending link -> `/account/link` (code entry for `link_google`, shows the masked account e-mail, text "confirm it is your account"); failure -> S1 with `error=oauth`. Fns: `verifyAccountCode(purpose: link_google)`. States: loading, expired flow (restart), invalid code. Keys: `google.linking.title, google.linking.help, google.error, google.cancelled`.
- Accept: no silent link to an existing e-mail; unverified Google e-mail refused; state/PKCE failure refused; flow one-time.

**S7 Reset / set password** `/account/reset-password` (session with step-up required; also used by S2 skippable variant and settings)
- Fields: `newPassword`, `confirmPassword` (match). Fn: `setAccountPassword`. States: loading; `weak`/`common`/`too short` messages from the policy; expired step-up (redirect to S3 `reset`). On success: other sessions revoked, notice e-mail, redirect to `/account`.
- Keys: `resetPassword.title, newPassword.label, confirmPassword.label, policy.hint, policy.weak, policy.common, policy.mismatch, resetPassword.done`.
- Accept: the policy is server-enforced; success invalidates other devices.

**S8 Verify e-mail** (not a separate route)
- Verification is always code entry (S3 `login`, `link_google`, `change_email`), since an account only exists after its e-mail is proven. A "verify" screen for pending accounts is therefore not needed; the owner asked for it explicitly, so it is the S3 variants with their own headings (`code.title.login`, `code.title.changeEmail`, `code.title.link`).

### 6.3 Signed-in screens (guard layout `account/_auth`)

**S9 Account home / orders list** `/account`
- Content: greeting with e-mail, list of orders (number, status, date, total, items), "load more" cursor, link to settings. Fn: `listAccountOrders`. States: loading skeleton; `empty` ("no orders for this e-mail yet", with link to shop and note that orders placed with another e-mail are not shown); error retry.
- Keys: `orders.title, orders.empty, orders.emptyHint, orders.status.*` (reuse tracking status texts), `orders.total, orders.items, orders.loadMore, orders.error`.
- Accept: only the verified e-mail's orders; cents formatted with the order currency; no internal fields.

**S10 Order detail** `/account/orders/$number`
- Content: `TrackingOrder` via `order-timeline.tsx` and `order-summary.tsx`. Fn: `getAccountOrder`. States: loading; `not_found` (identical for foreign and unknown). Keys: reuse tracking keys plus `orderDetail.back`.
- Accept: identical wording and fields to `/track`.

**S11 Profile and security settings** `/account/settings`
- Sections: (a) e-mail (current, "change"), preferences (language; `version` optimistic lock); (b) sign-in methods: list of credentials with add/remove (password, Google; e-mail code shown as "always available"); (c) change password; (d) active sessions (S12); (e) recent security activity; (f) sign out; (g) erase account link. Fns: `getAccountSession`, `updateAccountPreferences`, `setAccountPassword`, `removeCredential`, `startGoogleAuth(link)`, `requestStepUp`/`verifyStepUp`, `signOutAccount`.
- Step-up dialog (shared component): choose "send me a code" or "use my password" (if set). States: step-up expired -> dialog reopens; `conflict` on stale version -> reload prompt; removal blocked messages.
- Keys: `settings.title, settings.email, settings.language, settings.methods.*, settings.password.*, settings.activity.*, settings.signOut, stepUp.title, stepUp.code, stepUp.password, stepUp.expired, credential.remove.confirm, credential.remove.last (defensive; unreachable), settings.conflict`.
- Accept: every sensitive action needs step-up within the window; removing a credential keeps `email_code`.

**S12 Active sessions** (section of S11)
- List with label, country, created, last seen, "this device"; actions "sign out" and "sign out all other devices". Fns: `listAccountSessions`, `revokeAccountSession`, `revokeOtherSessions` (step-up). Empty state not possible (current session exists). Keys: `sessions.title, sessions.current, sessions.lastSeen, sessions.revoke, sessions.revokeOthers, sessions.confirm`.
- Accept: revoked device is signed out on its next request; current session cannot be revoked by id (use sign out).

**S13 Change e-mail** `/account/settings/email`
- Fields: `newEmail`, then `code` (S3 `change_email`). Fns: `requestEmailChange`, `confirmEmailChange`. Always "if the address can be used, we sent a code". Copy states that orders follow the e-mail. Keys: `changeEmail.title, changeEmail.warning, changeEmail.sent, changeEmail.done`.
- Accept: identical answer when the target belongs to another account; old address notified; other sessions revoked.

**S14 Erase account** `/account/settings/erase`
- Content: what is deleted (identity, sessions, credentials, newsletter/waitlist of this e-mail **[confirmar tables]**) and what stays (orders, payments, invoices for the legal period, **[owner decision]**); checkbox confirm; step-up; button. Fn: `eraseAccount`. After success: cookie cleared, confirmation screen `/account/erased`. Keys: `erase.title, erase.deletes, erase.keeps, erase.confirm, erase.submit, erase.done`.
- Accept: account gone, orders and payments intact, tombstone holds HMAC only; signing in later creates a new empty account (history still derives from orders).

**S15 Error, expired and locked states** (shared component)
- Generic error page for expired flow, expired session (redirect to S1 with `returnTo`), rate limited, and server error. Keys: `state.expired, state.locked, state.rateLimited, state.generic, state.retry, state.backToSignIn`. Accept: never shows internals, e-mail existence, or remaining time of a lock.

**S16 Guest checkout to account ("claim")** `claim-account-cta.tsx` on `/shop/thanks` and in the tracking order view
- Behavior: a CTA "create an account to see your orders" linking to S2 with the buyer's e-mail prefilled only if the thanks view model already carries it **[confirmar]**; otherwise the buyer types it. No order token, no claim endpoint: after S2 verifies the e-mail, the orders appear because they are linked by e-mail (2.2). Keys: `claim.title, claim.body, claim.cta`.
- Constraint (CA-8): this is the only change outside `account/` and touches the thanks UI, not checkout, cart, price or payment code; PR10 diff check lists exactly that file. If the owner prefers zero touch, drop S16 and rely on header/bag entry points.
- Accept: checkout input/server recalculation unchanged; CTA never trusts the browser to grant access to any order.

**S17 Header and bag entry points**
- `shop-header-links.tsx`: account icon -> `/account` when signed in, `/account/sign-in` otherwise (state from `getAccountSession`, cached, never blocks render). Bag/checkout page: optional text link "have an account? sign in" that does not prefill or alter checkout (separate feature if prefill is wanted; critical-zone change). Keys: `header.account, header.signIn, bag.signInHint`.
- Accept: bag and checkout behave identically signed in or out.

### 6.4 Flow diagrams

Sign-in/up by e-mail code:
```mermaid
sequenceDiagram
  participant U as Browser
  participant S as Server fn
  participant D as Postgres
  U->>S: requestAccountCode(email)
  S->>D: rate limit, login_request (HMAC code hash)
  S-->>U: "sent" (always)
  S->>D: enqueue email.send
  U->>S: verifyAccountCode(email, code)
  S->>D: verify, upsert account + email_code credential, insert session
  S-->>U: Set-Cookie + next
```

Password sign-in and lockout:
```mermaid
flowchart TD
  A[submit email+password] --> B{rate limit ok?}
  B -- no --> X[generic failure]
  B -- yes --> C[HMAC pre-hash, SQL crypt compare, dummy if unknown]
  C -- match --> D{credential locked?}
  D -- no --> S[new session]
  D -- yes --> X
  C -- no match --> E[failed_count+1, lock at max] --> X
```

Forgot/reset:
```mermaid
flowchart LR
  F[forgot e-mail] --> C[code purpose reset] --> V[verify: session + step_up] --> P[set new password] --> R[revoke other sessions + notice]
```

Google with linking:
```mermaid
flowchart TD
  S[start: state, nonce, PKCE] --> G[Google consent] --> CB[callback: validate state, exchange, ID token]
  CB --> Q{sub linked?}
  Q -- yes --> SES[session]
  Q -- no --> E{account with e-mail?}
  E -- no --> NEW[verified e-mail? create account + credential] --> SES
  E -- yes --> CODE[e-mail code to account address] --> LINK[create credential] --> SES
```

Change e-mail and erase (step-up pattern):
```mermaid
flowchart LR
  A[sensitive action] --> B{step_up recent?}
  B -- no --> C[code or password] --> D[step_up_at=now]
  B -- yes --> D
  D --> E[change e-mail: code to new address | erase | credential change] --> F[revoke others, notice, event]
```

Claim after purchase:
```mermaid
flowchart LR
  T[thanks page CTA] --> U[sign-up with e-mail] --> V[code] --> W[account] --> X[orders listed by e-mail]
```

## 7. Erasure and retention (CA-5)
1. Step-up in the current session, then `customer_account_erase(p_token_hash)`: one transaction deletes credentials, sessions, codes, flows, events, the account; inserts `customer_account_erasures(email_hmac)`; deletes `shop_waitlist` and newsletter rows for the e-mail **[confirmar tables; `docs/espacos/newsletter.md`]**; voids live tracking codes. Cookie cleared.
2. Kept: `orders`, `order_items`, `payments` (immutable), refunds/disputes, `shop_checkouts` snapshots **[code, CLAUDE.md section 4]**. Their personal data is a retention question for the owner, accountant and `business-analyst`, not hard-coded; Gelato processor erasure included.
3. Retention hook built but off: `customer_pii_anonymise_due(p_limit)` acts only if `shop_settings.pii_retention_months` is set, on orders without open return/dispute/refund, anonymising `shop_checkouts` personal fields and the `customers` fiche; payments untouched; reviewed by `data-integrity-auditor` before enabling; document in `docs/modulos/clientes.md` (replaces "procedimento a definir", line 111). Inactive-account purge waits for the owner's period.
4. Data export is not in MVP **[owner decision]**.

## 8. Risks

| Risk | Handling |
|---|---|
| Account takeover through mailbox | Short TTL, attempt caps, step-up for sensitive actions, notices on changes, no stored payment data |
| Pre-hijack by registering a victim e-mail | Accounts exist only after e-mail proof; no password before verification |
| Takeover through Google linking | Link by `sub`; `email_verified` required; existing e-mail needs mailbox code; one-time state, PKCE, nonce |
| Credential stuffing | Limits before hashing, per-credential lock that never blocks code login, optional Turnstile, common-password denylist |
| Lockout abuse (DoS of the owner) | Lock only the password; code and Google remain |
| Enumeration (body, status, time) | Uniform answers, dummy hash, equalised latency, no rows for abuse paths |
| E-mail bombing (now open sign-up) | Cooldown, per-IP/e-mail limits, optional Turnstile |
| DB CPU exhaustion by bcrypt | Rate limits first; cost configurable **[confirmar]** |
| Offline attack on leaked hashes | HMAC pepper (server only) plus bcrypt; code hash HMAC |
| Session theft | httpOnly, `__Host-`, hash at rest, idle/absolute expiry, rotation, same-origin check, revoke on credential change |
| Open redirect via `returnTo` | Allowlist `/account/**` |
| Orders hidden after e-mail change | Copy warning; guest tracking still works; history option is owner decision |
| Order shown to typo e-mail mailbox | Same as tracking today; no address in the view |
| Custom security code drift | Reuse patterns; mandatory review |
| Rate-limit table failure | Fails closed; sign-in unavailable rather than open |
| Checkout regression | Not touched except S16 thanks CTA (isolated); PR10 diff check |

Critical zone: customer data (CLAUDE.md section 4). Flow: plan -> `developer` -> `code-reviewer` + `security-analyst` + `data-integrity-auditor` (erasure, linkage, retention) -> validate. `ecommerce-integrations` and `financial-auditor` only if checkout/payment code is touched (not planned). `business-analyst` + accountant for section 7.2. **Handoff to `ux-ui-designer`** (`/design-plan`) for all screens in section 6 before PR6.

## 9. Stories and PR slices

New stories (CA-1..CA-9 as in the analysis; CA-9 = scheduled purge):

| ID | Story | Acceptance |
|---|---|---|
| CA-10 | Sign in and sign up with password | Policy enforced server side; uniform failure; per-credential lock; no hash leaves DB |
| CA-11 | Reset password by e-mail code | Works without existing password; other sessions revoked; notice sent |
| CA-12 | Sign in with Google | State, PKCE, nonce validated; `email_verified` required; link by `sub` |
| CA-13 | Link/unlink credentials safely | Existing e-mail needs mailbox code; step-up; never remove the last (e-mail code stays) |
| CA-14 | See and revoke sessions | List shows own sessions only; revoke works on next request |
| CA-15 | Change e-mail | Code to new address; old notified; identical answers; orders follow new e-mail |
| CA-16 | Claim account after guest purchase | Only a CTA; no checkout change; orders appear via verified e-mail |

Each slice runs the cheapest validation that covers it (`npm run typecheck`, `lint`, `format:check`; `check:consistency` for SQL/enums; `db:types` after migrations applied locally); report what was actually run.

| PR | Status | Stories | Content | Acceptance |
|---|---|---|---|---|
| 0 | Open (owner) | gate | Owner answers section 10; tracking e-mail delivered end to end (sender, SPF/DKIM/DMARC, `20270111000100` applied) **[confirmar]** | Decisions recorded |
| 1 | Done | CA-6, CA-7, CA-9 | Migrations 000100-000200; `ServiceRpc` additions; purge function | `anon`/`authenticated` cannot execute or read any new object; no `profiles` rows |
| 2 | Done | CA-1 | `account_code` and notice templates, enqueue, scrub/liveness | Renders pt-PT/en; no code in logs |
| 3 | Done | CA-1, CA-4 | Cookie, code request/verify, session get, sign out | Same answer known/unknown; limits; cookie flags |
| 4 | Done | CA-10, CA-11 | Migrations 000300, 000350; password policy, pre-hash, set/sign-in/reset/lockout | Timing and answer uniform; lock does not block code login |
| 5 | Done (server) | CA-2, CA-3 | Migration 000500; orders list/detail/preferences | Only own orders; detail equals `/track` view |
| 6 | In progress | CA-1..4, CA-10, CA-11 UI | Routes S1-S5, S7, S9, S10, S15, S17, `shop-texts.ts` account section | pt/en/es; guarded routes redirect; keyboard/a11y checks |
| 7 | Done (server) | CA-12, CA-13 | Migration 000600; Google start/callback/link/unlink; S6 | Linking rules verified; test-mode client only |
| 8 | Done (server) | CA-13..16 | Migration 000700; step-up, change e-mail, sessions, security events; S11-S13, S16 | Step-up enforced; revocation works |
| 9 | Done (server) | CA-5 | Migration 000800; erase, retention hook (off); S14 | Account gone, orders intact, tombstone HMAC only |
| 10 | This doc | CA-6..8 | Verification and docs (`clientes.md`, `docs/fundacoes/authentication.md`, analysis status) | Approver sees no customer; customer cookie gets nothing from ERP; diff shows only the S16 thanks CTA outside `account/` |

PR numbering vs files: PR1 = 000100/000200, PR4 = 000300/000350, PR5 = 000500, PR7 = 000600, PR8 = 000700, PR9 = 000800; 000400 and 000900 are review fix passes. "Done (server)" means SQL and server functions exist and passed the review in `docs/auditorias/customer-account-slice{1,2,3}-*.md`; UI for S6, S11-S14 and S16 depends on PR6. Review findings are tracked in those reports, not repeated here. SQL tests are `supabase/tests/L65..L72`.

### 9.1 Scenarios for `test-designer` (vitest exists; adding tests is for `test-engineer`)
- Code: known/unknown/malformed/rate-limited same body; cooldown, 24 h cap, concurrent requests (one live code); wrong code burns; expired; reused; other e-mail or purpose; HMAC differs by e-mail; session only on success; token differs per login.
- Password: policy (length, common, e-mail part, NFKC); bcrypt hash only stored; plain never in SQL params or logs; wrong/unknown indistinguishable in body, status and time; lock after 5, reset on success, doubling; lock never blocks code/Google; rate limit before hash; rehash path.
- Reset: works with and without password; other sessions revoked; notice enqueued.
- Google: state mismatch, replayed state, missing/invalid nonce, PKCE failure, `email_verified` false, same `sub` new e-mail, existing e-mail requires code, cancelled consent, expired flow, secret absent from client bundle.
- Credentials: add/remove need step-up; step-up expiry; cannot remove `email_code`; removal revokes other sessions; concurrent removals keep one credential.
- Change e-mail: target exists answers the same, no code to it; code to new address; old notified; orders follow.
- Sessions: idle/absolute expiry; revoked; tampered cookie; list shows own only; revoke other account's id fails; flags prod vs dev.
- Orders: two accounts isolated; e-mail case; cents integers; no id/e-mail/address/cost/notes; unknown equals foreign.
- Erasure: needs step-up; orders and payments intact; tombstone has HMAC only; re-login creates new account.
- Boundaries: `anon` key and ERP `authenticated` user cannot call new functions; customer cookie yields nothing from ERP functions; approval queue and pending counter unchanged; `returnTo` allowlist; checkout files unchanged.
- E-mail job: payload scrubbed after send and on last attempt; expired code not sent.

## 10. Open decisions [owner decision] (ask, never assume)

Still open as of PR10: Turnstile (1, 2); retention (5, section 7.2); locale list `pt`/`en`/`es` (6; code allows exactly these); newsletter erase failure behaviour (erase raises if `newsletter_subscribers` exists without `email_norm`; confirm that is wanted); order mails to erased addresses (order confirmation and shipping notices are kept because orders are kept); `pii_retention_days` (older, unused) vs `pii_retention_months` (used by the hook): pick one; support owner (7); legal texts and Google consent screen (9).

Settled and removed: one Supabase project; option (c); multi-credential login incl. password and Google.

1. Sign-up open to anyone (proposed, needs Turnstile?) or only for e-mails that bought something.
2. Code TTL, attempts, session durations, lock times and all limits in 3.7 and 2.1 (defaults are proposals); HIBP check yes/no; Turnstile yes/no.
3. Keep an e-mail history so orders survive an e-mail change, or accept the 2.2 behavior.
4. Include ERP-created/custom orders and `/o/$token` links in the account.
5. Retention: period and fields for order PII, inactive-account period, Gelato data; RGPD only or also LGPD.
6. Copy language (pt-PT per store direction vs pt-BR in the analysis); code-owned or CMS-managed (`shop-content-i18n.md` decision 4).
7. Support owner for wrong e-mail, recovery and erasure on behalf; whether staff tooling needs a new action.
8. Data export in MVP or later.
9. Privacy policy, terms and Google consent screen text published before launch.
10. S16 (thanks CTA) accepted as the single touch outside the account folder, or dropped.

**[confirmar] list:** tracking e-mail delivered end to end and `20270111000100` applied; Worker CPU limit, `nodejs_compat` and PBKDF2 iteration cap (fallback only); bcrypt cost 12 timing on the DB; `jose` not needed for ID token (token endpoint direct); Google OAuth client, test users and redirect URIs per environment; Turnstile keys; `cf-ipcountry` availability; `no-store` header mechanics; latency equalisation in `tracking.ts`; purge job location (`shop.purge`); router generation command; thanks view model carrying the e-mail; waitlist/newsletter table names; where Worker env vars are documented.

## 11. Configuration (PR10)

Server env only, no `VITE_` prefix, never printed. Not all are in `.env.example` yet (only `CUSTOMER_CODE_SECRET`); add the rest to the deploy checklist.

| Variable | Use |
|---|---|
| `CUSTOMER_CODE_SECRET` | HMAC of login codes; at least 32 characters |
| `CUSTOMER_PASSWORD_PEPPER` | HMAC pre-hash of passwords; keep distinct from the code secret |
| `IP_HASH_SECRET` | Hashed IP for rate limits (shared with the shop) |
| `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET` | Google OAuth client |
| `SITE_URL` | Origin used to build the Google redirect URI |

Google Cloud setup:
1. Create two OAuth clients (web application): one for test (testing mode, test users), one for production. Never share secrets between them.
2. Scopes: `openid email` only.
3. Authorized redirect URI per client: `<origin>/account/google/callback` (test: local origin; prod: the public origin equal to `SITE_URL`).
4. Configure the consent screen with the privacy and terms links (owner legal texts) before publishing the production client.
