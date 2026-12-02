# Customer account slice 1: independent code review

Scope: PR1+PR2+PR3 of `docs/espacos/customer-account-architecture.md` (uncommitted). Static review only; nothing executed (SQL never run, vitest unavailable).

## Verdict

APPROVE WITH CONDITIONS. No blocking defect found. Conditions: apply both migrations to a local DB and run the new tests before merge (neither has ever run), and decide findings F1 and F2 explicitly.

## Findings (ranked)

### F1 Medium: third party can lock a victim out of e-mail-code sign-in
- `supabase/migrations/20270202000200_customer_account_code_auth.sql:47-51` (request) and `:94-96` (verify): an anonymous attacker who knows an e-mail can (a) request a code every 60 s, which voids the victim's live code (`:56-57`), (b) burn attempts to reach `account_max_failures_per_day` (15), after which both request and verify return skipped/invalid for 24 h.
- `src/lib/site/shop/account/account.ts:20-21,126-134`: per-e-mail hourly budgets (5 requests, 20 verifies) are shared with the victim, so the attacker can exhaust them.
- It matches doc §3.7 and tracking behaviour, but here e-mail code is the only credential, so it is a full account-access DoS. Not a takeover. Record as an accepted owner decision or mitigate (Turnstile, per-IP failure attribution).

### F2 Medium: silent loss of delivery when `CUSTOMER_CODE_SECRET` is missing
- `src/lib/site/shop/account/account.functions.ts:35-38`: without the secret the user always sees the normal "sent" answer and gets nothing. Only `logError` signals it. The secret is not in any env template (grep finds it only in the doc, `account.functions.ts` and SQL headers). Add it to the env docs and the deploy checklist.

### F3 Low: success without cookie
- `account-cookie.ts:20-21`: `writeAccountToken` returns silently when `seconds <= 0`, but `verifyAccountCode` (`account.functions.ts:84-85`) still answers `ok: true`. Session row exists, user is not signed in. Unlikely (the TTL is days), but a guard would be cheap.

### F4 Low: purge not scheduled
- `customer_auth_purge` exists but is not called from `src/lib/erp/payments/gateway/jobs/handlers.ts:75` (where the tracking purge runs). Doc §3.6 says "hooked to the same job". Tables grow until wired. Acceptable for PR1; track it for a later slice.

### F5 Low: new limits are not editable
- `20270202000100...sql:11-21` adds `shop_settings` columns, but `shop_settings_set` was not extended (tracking did this in `20270108000200`). Values are fixed at defaults until a follow-up. Also `REQUEST_PER_IP` and the other rate constants in `account.ts:23-26` are hard-coded (doc says owner decision; fine for now).

### F6 Low: repo-rule nits
- SQL headers are comment blocks (`...000100.sql:1-9`, `...000200.sql:1-19`). This follows migration precedent but conflicts with the "no comments" rule in AGENTS.md. The TS files have no comments.
- Inline literals: `"acct-req"`, `"acct-ver"` (`account.ts:152,175`), `"user-agent"` (`account.functions.ts:55`). Promote them to constants.
- `account-types.ts:24-28`: messages are pt only, with pt-PT ("enviámos") mixed with pt-BR ("Confira"). The store is multilingual; acceptable as in tracking, but flag it for the UI slice.
- `database.types.ts` was not regenerated (expected, since no migration was applied). Run `db:types` after applying.

### F7 Info: timing
- The 400 ms floor (`account.ts:132-137`) equalises known/unknown. A stored request (extra enqueue RPC) can exceed the floor, which leaks only cooldown/cap state, not account existence.

## Verified OK (evidence)

- Doc conformance: server fns, zod inputs, messages as constants, HMAC-SHA256 over `email:purpose:code` (`account.ts:79-92`), unbiased 6-digit generator (`:60-67`), dedupe `email.send:account_code:<id>` (matches `shop_email_enqueue` format), scrub and liveness in `email-send.ts:122-137`, cookie `__Host-` prefix in prod with httpOnly/lax/secure (`account-cookie.ts`).
- Enumeration safety: request SQL never reads `customer_accounts` (`...000200.sql:28-61`). Verify answers the same `next` for new and existing accounts. All failures collapse to one message (`account.ts:206-231`).
- Fail-closed rate limit: `rate-limit.ts` returns false on error. `hashIp` returns null in prod without a secret, which gives `""` and denies (`account.ts:140-143`). Denied requests still give the normal answer and send nothing.
- SQL review (static): syntax, `RETURNING INTO` with the `ON CONFLICT DO NOTHING` fallback (`:106-113`), and `FOR UPDATE` on the code row all look right. A concurrent double verify is serialised and the second sees `used_at` set. The wrong-code path returns normally, so the attempt increment commits. The partial unique index plus the advisory lock plus void-then-insert is consistent. The purge keeps codes inside the 24 h failure window. The shape CHECKs are coherent. All tables have RLS on and every privilege revoked (service_role included). Functions are security definer with a pinned `search_path`. Public, anon and authenticated are revoked, and service_role is granted only the 7 intended functions. `customer_login_failures` is not exposed.
- Regressions: the tracking branches in `email-send.ts` and `ServiceRpc` are unchanged in behaviour. The allowlist test is sorted correctly. The new email tests use existing fixtures (`NOW` 12:00, expiry 11:59 means expired). No cart, checkout or price files touched. No `profiles` or `auth.users` use. Imports respect the space boundary (site imports only shared and site).
- Secrets: the code is stored only as an HMAC. It is plaintext only in the transient job payload, which is scrubbed after send (the same pattern as tracking). Nothing is logged with a code, token or e-mail. The token is stored only as a SHA-256 hash.

## Not verified

SQL execution, vitest (environment crash), lint of new files beyond the developer's claim, and the real Cloudflare `cf-ipcountry` and `cf-connecting-ip` behaviour.
