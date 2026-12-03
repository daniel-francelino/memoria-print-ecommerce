# Customer area P3 (CAP-16) data export: security review

Scope: uncommitted `supabase/migrations/20270202001400_customer_data_export.sql`, `account-data-export{,-types,.functions}.ts`, `data-export-panel.tsx`, `settings-more-links.tsx`, event-kind additions. Read-only review; nothing executed against a database. Compared with erase (`20270202000900...sql:317`), `customer_session_guard` (`...000300...sql:9`), `customer_security_notice` (`:52`).

## Verdict

**Non-blocking. No blocking findings.** Safe to apply after the findings below are triaged; M1 is the one worth a decision before release.

## Findings (ranked)

### M1 (medium, non-blocking): no owner notification on export
`20270202001400_customer_data_export.sql:63` calls `customer_security_notice(..., 'data_exported', false)`. The event is logged but no e-mail is queued, while other sensitive events (`sessions_revoked`, `email_changed`, `credential_removed`) notify (`notify = true`). A stolen session that completes a fresh step-up can pull the whole account export and the owner learns only if they open the security page. Recommend `true` (needs the `account_security_notice` template to know `data_exported`) or record an explicit decision to accept it.

### L1: schema caps can exceed DB caps, failing closed after the event is logged
`account-data-export-types.ts:16` caps sessions at 200; no DB cap for active sessions was found in the reviewed migrations. Favorites (DB 50, schema 200), addresses (DB 5, schema 20), product name (DB 120, schema 500) are safe. If a schema check fails, `account-data-export.ts:63-66` returns the generic error while the `data_exported` event is already committed, and the user retries against the rate limit. Fix: confirm a session cap in SQL, or `limit` the sessions subquery.

### L2: object URL revoked synchronously
`data-export-panel.tsx:23-24` revokes right after `click()`. Some browsers (Safari, older Firefox) can cancel the download. Defer the revoke (`setTimeout`). No leak risk.

### L3: rate-limit quota spent on step-up redirects
`account-data-export.ts:46-58` counts the request before the SQL step-up check, so a `step_up_required` answer uses 1 of 5 hourly slots (per IP and per account). Minor; shared NAT IPs make the per-IP limit of 5 tight.

### L4: step-up window allows repeat exports
Within `account_step_up_minutes` the same session can export up to 5 times per hour. Acceptable; combine with M1.

### Info
- Completeness: orders carry summary only (no shipping address, payments). This is a data-minimisation choice that is consistent with the `dataRequest` mailto fallback; confirm with the product owner that it meets the LGPD/RGPD portability promise in the copy.
- `runAccountSession` (`account-data-export.ts:44`) may report a rotated token as signed out; export then refuses (fail closed, strict guard does not accept the grace token). Acceptable.

## Checked and passing

| Item | Evidence |
|---|---|
| Strict step-up enforced in SQL, not only UI | `customer_data_export` calls `customer_session_guard(hash, true)` (`...001400.sql:37`); guard checks `step_up_at` against `account_step_up_minutes` and active account, takes the account advisory lock (`...000300.sql:44-47`). `step_up_required` returned as-is. Function is `service_role` only (`:117-118`). Same pattern as erase (`...000900.sql:331`). |
| Account from token hash only | `v_account` comes from the guard result; the only argument is `p_token_hash`. No e-mail or id parameter; hash length 32 enforced by the guard. |
| Field-by-field JSON, no secrets | `jsonb_build_object` per field (`:65-114`). Excludes hashes, token, session public id, IP, Google subject, ids, versions. Credentials: `kind` only. Sessions: label, country, dates, `current`. Events: kind and time. |
| Zod strict output | Every object `.strict()` (`types.ts:36-106`), so an unexpected key fails the parse; only `parsed.data.export` is serialised. Filename is built from the date only (`types.ts:115`). |
| Orders owner check | Reuses `customer_orders_list` (same token hash; owner = `shop_checkouts.customer_email` equals the account e-mail, `...000500.sql:53-54`; index `shop_checkouts_email_idx` exists). Summary fields only. `status <> 'ok'` returns invalid. |
| Loop 25x20 | Cursor from `next`; exits when `next` is null (`:56`); after page 25 with a remaining cursor sets `truncated` (`:57-60`). Always terminates (max 25 iterations); 500 cap equals `DATA_EXPORT_ORDERS_MAX`. |
| Event in same transaction | `customer_security_notice` runs in the same function call (`:63`), no IP, no payload. |
| Check-list migration | Constraint name `customer_security_events_kind_check` is the one declared in `...000100.sql:123`; no later migration changes it. New list is a superset, so existing rows validate. Brief lock on a small table. |
| Retention and erase | Pruning is by age only (`...000400.sql:355-359`), so `data_exported` is pruned like other kinds. Events FK is `on delete cascade` (`...000100.sql:122`), so erase removes them. |
| Rate limits | Per IP and per account (HMAC of e-mail) 5/h via `withinLimits` (`account-data-export.ts:46-58`); `withFloor` constant-time floor. |
| Same origin, no-store | Server fn uses `callerOf()` (same-origin check, `account-server.server.ts:63-66`) and `markNoStore()` -> `private, no-store` (`account-cookie.ts:11`). POST responses are not cached by browsers or Cloudflare by default. |
| No file stored, no PII in logs | Nothing persisted. `deps.fail` logs a constant reason string only (`account-data-export.ts:56,64,81`). |
| Client download | `Blob` + object URL + `download` attribute; nothing in URLs, storage or router state; redirect uses constant `stepUpHref(ACCOUNT_SETTINGS_PATH)`. |
| Stolen session | Without a fresh step-up the SQL returns `step_up_required` and no data. Only with a valid step-up (needs a login code, password or Google) can it export (see M1, L4). |

Residual platform risk: the document travels in the server-function response body; if the host logs response bodies this would capture PII. No evidence of that in the repo; confirm in Cloudflare/Worker log settings.

## After-apply test checklist

1. Apply migration on a dev DB; `select conname from pg_constraint where conrelid = 'public.customer_security_events'::regclass` shows the new check; existing rows intact; insert of `data_exported` works, an unknown kind fails.
2. `anon`/`authenticated` cannot execute `customer_data_export` (permission denied); `service_role` can.
3. Invalid/short/null hash -> `invalid`; revoked or expired session -> `invalid`; suspended account -> `invalid`.
4. Session with no step-up or an expired step-up -> `step_up_required` and no `data_exported` row; after step-up -> `ok` and exactly one new event.
5. Previous (grace-period) token after rotation -> not accepted.
6. Account A export contains none of account B's orders, addresses, favorites, sessions or events; an order placed with another e-mail is absent.
7. Inspect the JSON keys against the allow-list (no `id`, `token*`, `*hash*`, `ip*`, `googleSub`, `version`).
8. Account with 0 orders, 20, 21, 500 and 501 orders: counts and `truncated` correct (false at 500, true at 501); time is acceptable.
9. Account with the maximum favorites (50), addresses (5) and many sessions: export still passes the zod schema.
10. Sixth export in an hour (same account, then same IP) is refused; `step_up_required` consumes quota (L3).
11. Cross-origin POST is refused; response carries `Cache-Control: private, no-store`.
12. Trigger the retention job with an old `data_exported` row: pruned. Erase an account: its events are gone.
13. Security page shows "Dados descarregados" / "Data downloaded"; the account-security-view test passes with the new kind.
14. Browser: file downloads as `memoria-print-data-YYYY-MM-DD.json` (Chrome, Firefox, Safari), no export content in the URL, history or storage; logs show no PII.
15. `npm run typecheck`, `npm run lint`, `npm run check:consistency`, and the vitest file for the export.
