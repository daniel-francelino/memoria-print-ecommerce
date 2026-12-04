# Newsletter: security, privacy and data-integrity review

Scope: uncommitted newsletter (docs/espacos/newsletter.md, roadmap P6). Read-only; nothing was executed against a database, so SQL behavior is read from source. Date: 2026-12-03.

## Verdict

**No blocking findings for applying the migration and shipping the collection flow (join, confirm, unsubscribe, account opt-in, admin list/export).**
One finding blocks the first real send (F1). Six non-blocking findings (F2-F7) should be fixed or accepted by the owner.

Verified OK (evidence):
- Table closed: RLS on, all grants revoked, no policy (migration 48-49, 59-60). Public functions revoked from public/anon/authenticated and granted to service_role only (311-327). Admin functions revoked from public/anon, granted to `authenticated`, `has_action` is the first statement (251, 272, 291). `has_action` is bound to `auth.uid()` and approved profile (20261005000000_auth_profiles.sql:162), so it cannot be bypassed by a caller-supplied argument. service_role calling an admin function gets `forbidden` (no auth.uid()).
- `search_path = public, pg_temp` on every security definer function; no dynamic SQL.
- Neutral join: `{status:'sent'}` for new, pending, active and leftover rows (migration 77-114; newsletter.ts:105). The enqueue happens only when a row was written (109); the 400 ms floor (newsletter.ts:64-70, 77) covers the only timing difference (enqueue). Rate-limit answer depends on IP/e-mail HMAC buckets, not on row existence. Honeypot returns `sent` inside the floor (newsletter.ts:78).
- Tokens: 43-char url-safe, stored only as HMAC-SHA256 hex (migration 38-39 regex), plain token only in the job payload, scrubbed after send or on last attempt (email-send.ts:201,205). Confirm is one use (hash cleared, migration 127-128) and expires after 14 days. Unsubscribe is a hard `delete` (142). Pages set `noindex` and `referrer=no-referrer` (routes confirm/unsubscribe, head). The token is consumed by a client effect (POST server fn, `isSameOrigin` guard, newsletter.functions.ts:47-51), not by the GET, so non-JS scanners and prefetchers do not consume it.
- Purge is wired: `shop.purge` handler calls `newsletter_purge` (handlers.ts:86-91) and the hourly pg_cron job `shop-purge` exists (20270104000100_shop_cart.sql:235-241). Purge uses `updated_at`, consistent with the 14-day confirm window (128 vs 233).
- Account opt-in: e-mail comes from the verified session (`customer_session_account`, 149, 161), never from the client; consent version is a server constant (newsletter.ts:188); consented_at/source/version recorded (176); an already active row is untouched (187). Checkbox is unchecked by default and applied only after code verification (code-step.tsx:134).
- Consent proof: join stores version/consented_at/source at insert; active rows are never overwritten by join (101). Consent text per version is a code constant (newsletter-consent.ts).
- Audit log: actor, filter, count only, no e-mail (51-58); written in the same transaction as the export (301-302).
- CSV injection: `= + - @ TAB CR` prefixed with `'`, quotes doubled (newsletter-admin-csv.ts:17-20).
- XSS: home block and admin table render text nodes only; CMS texts are React children.
- Logs: only error codes (newsletter.ts:62,103,125,147). No IP, e-mail or token logged.
- Zod: admin schemas `.strict()` (types.ts:53-58 admin file); public schemas strip unknown keys (see F7).
- Locales: `es` e-mail falls back to `en` via `resolveEmailLocale` (templates.ts:300-303).

## Findings

### F1. No usable unsubscribe link for future campaigns (blocks first send; not the migration)
Only the SHA hash of the unsubscribe token is stored (migration 39) and the plain token exists only in the confirmation e-mail (migration 111-112). Account-source rows have no unsubscribe token at all (176). Consent text promises "um clique em qualquer mensagem" (newsletter-consent.ts:8). A campaign sender cannot rebuild a link or a `List-Unsubscribe` / one-click header (required by Gmail/Yahoo bulk-sender rules).
Fix before any send: derive the link from `HMAC(secret, subscriber id)` (lookup by recomputation) or store a send-time token; pick it when the send feature is specified.

### F2. Confirmation e-mail can be abused to bomb a third party (Medium, non-blocking)
Anyone can submit a victim address. A pending row is refreshed and mailed again after 5 minutes (migration 101-103), limited only by 3 per hour per address (newsletter.ts:85), 5/min/IP and 2000/day global. Worst case about 72 mails per day to one victim from a botnet; unlike the waitlist (cap 5 mails, 24 h gap, 20270111000100_email_jobs.sql:394-396) there is no per-address lifetime or daily cap. Each refresh also invalidates the previous link, so a victim clicking an older mail gets "invalid".
Fix: mail at most once per hour (or once per 24 h with a small cap) per pending address; keep the neutral answer.

### F3. Global join budget can be exhausted by one client (Medium, non-blocking, availability)
The global bucket (2000/day, newsletter.ts:37, 86) is consumed by every request that passes the IP bucket, including duplicates and active addresses. One IP at 5/min reaches 2000 in under 7 hours, then every real visitor gets `rate_limited`. Consider raising the limit, counting only requests that write, and alerting on `nl-join:global` saturation.

### F4. Export may be silently truncated by the API row cap (Medium, to verify)
`newsletter_admin_export` returns up to 100000 rows (migration 286, 308) and logs `row_count` from the count (298-302). Supabase/PostgREST `max-rows` defaults to 1000 for RPC set results, so the CSV could hold 1000 rows while the audit log claims more. The UI reports the returned count, so the operator would not notice a short list. Also, 100k rows is built as one string and sent through a server function (about 15 MB; Worker memory/CPU).
Action: confirm the project `max-rows` value; if limited, export in pages (keyset) or raise the cap deliberately; log the returned count.

### F5. Confirm is consumed by any JS-executing scanner (Low-Medium, non-blocking)
The effect-based POST (newsletter-token-page.tsx:30-36) is safe against plain link prefetch, but a scanner that executes JavaScript would confirm without human action, weakening the consent proof. A "Confirmar" button on the confirm page closes this; keep auto-run for unsubscribe.

### F6. Consent text immutability is only by convention (Low)
No test pins the text of `newsletter-v1`. A silent edit of a published version would falsify old consent records. Add a test with a hash/snapshot of each published version text, and a rule "new text = new version key".

### F7. Smaller items (Low / info)
- Public zod schemas (`joinNewsletterSchema`, `newsletterTokenSchema`, `setAccountNewsletterSchema`) are not `.strict()` (newsletter-types.ts:53,66,84); low impact, align with the admin ones.
- Admin copy mixes pt-PT into the admin surface: errors.ts `newsletter_consent_required` ("subscrever"), block description in blocks.ts ("subscrição"). Use pt-BR on admin.
- Users with `newsletter.view` see full e-mail addresses (list, 20 per page). Intended, but consider a counts-only permission; view-only users cannot export. "Export requires View" is enforced only by role closure (`check_role_actions`), not inside the function (migration 291); acceptable, same pattern as other modules.
- Hard delete means exported CSVs held outside the system are not updated after an unsubscribe: document "export right before each send, never reuse an old file".
- Deployment order: `shop.purge` now calls `newsletter_purge` before the cart purge (handlers.ts:86-91). If the code is deployed before the migration, the RPC throws and the cart purge stops. Apply the migration first.
- `IP_HASH_SECRET` doubles as token HMAC key; rotating it invalidates pending tokens and rate buckets, and a missing secret in prod makes every call return invalid (fail closed, silent). Document it.
- A second click on a used unsubscribe link shows the "invalid" page (row deleted); copy could say "already removed".
- Rate-limited and invalid answers are visible to the client; they do not depend on subscription state, so no enumeration.

## After-apply test checklist
1. As anon and as authenticated (non-admin) call every `newsletter_*` public function through PostgREST: expect permission denied. As anon call the three admin functions: denied.
2. As an approved user without `newsletter.view`: list/counts/export return `forbidden`; with only view: export `forbidden`; with view+export: works. Check an `newsletter_export_log` row appears (no e-mail).
3. Join a new address: one `email.send` job, payload scrubbed after send. Join again within 5 min: same `sent`, no new job. Join an active address: same `sent`, no job, row unchanged (consented_at, version).
4. Compare response time and body for new, pending, active addresses (expect equal within the floor).
5. Hit join 6x/min from one IP and 4x/hour for one address: `rate_limited`; confirm the global bucket key.
6. Open the confirm link: row becomes active, `confirm_token_hash` null, `confirmed_at` set; reuse the link: invalid; use a link older than 14 days: invalid.
7. Open the unsubscribe link: row gone (`select` as service role); reuse: invalid. Call the server function from another origin: invalid.
8. Check pages send `no-referrer`, `noindex`, and that request logs do not keep the token beyond the access log.
9. Account: sign up with the box ticked, verify the code: row active, source `account`, version `newsletter-v1`; toggle off in settings: row deleted. Not ticked: no row.
10. Make a pending row 15 days old, run the `shop.purge` job: row deleted; confirm the cron job `shop-purge` is active.
11. Export with more than 1000 rows (seed): count rows in the CSV against the log (F4). Open the CSV with an e-mail like `=cmd@x.com` and `+a@x.com`: shown as text.
12. Insert a subscriber with `es`: confirm e-mail arrives in English (documented fallback). Place the home block and check that the preview under `/admin` keeps the button disabled.
13. Look at application and Supabase logs for e-mail or token strings: none expected.
