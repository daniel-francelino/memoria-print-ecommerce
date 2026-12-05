# Security review: S3 e-mail adapter core and S1 legal/waitlist

Scope: read-only static review of the working tree. Tests were not executed by this review.

## Verdict

- Deploy with defaults (EMAIL_PROVIDER unset): **no blocking findings**. Fail-closed behavior verified.
- Enabling the `http` provider: **blocked until F1 is fixed** (silent loss of security e-mails on provider misconfiguration).

## Verified OK (S3)

- Default is not-configured: unset, empty, `none` and unknown values fail closed (`config.ts:45-52`, `factory.ts:126-127`). S3-01, S3-14.
- `log` is refused when `import.meta.env.PROD` or `APP_ENV` is live/production/prod, case/space-insensitive (`factory.ts:129-131`, `config.ts:36-40`). S3-02.
- `http` needs, in order: `EMAIL_HTTP_ENABLED` exactly `true`, a known `APP_ENV` (live/test) in production builds, endpoint, API key and transactional from-address, then an https endpoint with no userinfo (`factory.ts:133-147`). Marketing without a marketing from-address is refused (`factory.ts:159-167`).
- Redirects refused with `redirect: "error"` (`http-sender.ts:431`). Timeout 10 s plus caller signal (`http-sender.ts:447-461`). S3-13.
- Error text carries only a status code or a fixed token, never the body, recipient or key (`http-sender.ts:442-445,462-466`). The runner logs only `failure` and `job.kind` (`runner.ts:201-203`). S3-12.
- Log sender writes template (whitelisted), kind and masked domain only (`log-sender.ts:15-22`, `config.ts:54-61`). S3-03.
- Idempotency: `Idempotency-Key = job.id` on every attempt (`email-send.ts:240`, `http-sender.ts:435`). S3-06.
- `headers` are sanitized: strict name pattern, reserved names dropped, control characters (CR, LF, TAB, DEL) rejected, length capped (`headers.ts:316-325`). List-Unsubscribe accepts https/mailto only, with no `<>`, whitespace or comma. `-Post` is added only with an https URL and `oneClick` (`headers.ts:345-358`).
- `JobPermanentFailure` makes `settle(..., retryable=false)` (`runner.ts:204`). The SQL `jobs_fail` goes dead when `p_retryable` is false (`20270111000200_email_jobs_dead_paths.sql:105`). The handler scrubs the payload before throwing (`email-send.ts:251-253`). S3-04.
- The wiring hunk in `handlers.ts` is the only change and uses the factory (default not-configured).

## Findings

### F1 (High, blocks enabling http): every non-retryable 4xx is permanent, scrubbed and dropped

`classifyHttpStatus` (`http-sender.ts:442-445`) maps 400/401/402/403/404/413/422 to `EmailPermanentError`. The handler then scrubs and kills the job (`email-send.ts:251-253`). A wrong, revoked or unverified API key (401/403), a quota or billing error (402), a wrong endpoint (404) or an unverified sender domain (403/422) would silently destroy login codes, tracking codes and account-security notices. The payload is gone and cannot be replayed. The contract names only 408/425/429/5xx as retryable, but account-level provider errors are configuration problems, not bad recipients.
Status (S3c): 401/402/403/404 and 422 now defer; only 400/413 stay permanent. Dead `email.send` jobs raise the existing `job.dead` notification (see email-delivery.md 4d). F8 needs no change. F9 (consent wording, pt-PT version) stays open for the owner or legal.

Fix: treat 401/402/403/404 as config errors that defer (like `EmailNotConfiguredError`) or retry and alert. Keep permanent only for recipient or payload errors (400/422, with a distinguishable reason).

### F2 (Low): CRLF is not validated for subject, to, replyTo and from (S3-09 gap)

`buildHttpEmailRequest` puts `subject`, `to`, `reply_to` and `from` into the JSON body unchecked (`http-sender.ts:417-426`). Only `headers` are sanitized. Today this is mitigated: the body is JSON, so CR/LF is escaped. `to` goes through zod `.email()` (`email-send.ts:41`). Subjects are static except `orderNumber`, which is only `min(1).max(40)` (`email-send.ts:44`). `replyTo` and `from` come from env. The risk is moving to the vendor's own header handling. The test plan expects rejection before the request.
Fix: reject control characters in `to/subject/replyTo/from` with `isSafeHeaderValue`, as a permanent error for `to/subject`, and a refusal in the factory for env addresses.

### F3 (Low): scrub failures are swallowed

`scrub(...).catch(() => undefined)` (`email-send.ts:252,256`) leaves the PII payload in the dead job if the RPC fails. This is a trade-off against masking the real error. Make sure the dead-job purge cron covers it.

### F4 (Low): exhausted retries drop the mail

On the last attempt a retryable error scrubs the payload (`email-send.ts:255-256`). This is by design, but combined with F1 there is no replay path. Alert on dead `email.send` jobs.

### F5 (Info): environment rules

- `APP_ENV=test` in a production build can send real mail with a real key. This is acceptable because everything else is still required.
- Non-production builds do not require `APP_ENV` for `http`. Do not put a real key in dev env files.
- The endpoint has no host allowlist (https, no credentials, env-controlled only). Acceptable, because env is operator-controlled.

### F6 (Info): header hygiene

`RESERVED_HEADERS` omits `in-reply-to`, `references`, `dkim-signature`, `return-receipt-to` and `content-disposition` (`headers.ts:284-303`). Names that differ only in case can coexist. Headers are code-supplied, not user-supplied, so this is low risk.

### F7 (Low): waitlist token page

OK: the token is consumed only by an explicit button, with a single-run guard (`waitlist-token-page.tsx:56-63,91`). The routes set `robots noindex` and `referrer no-referrer` (`shop.waitlist.confirm.tsx:166-172`). A server function (POST) does the work. All failures give one neutral "invalid" copy (`waitlist-page.ts:139-141`), and malformed tokens never reach the server. There are no external links on the page, and the token is not logged in the reviewed files.
Gap: the token stays in the URL and browser history after use. Optionally `navigate({ replace: true })` with the search params removed after Done/Invalid. The `<meta name=referrer>` is weaker than a `Referrer-Policy` response header, so add the header at the edge for these two paths.

### F8 (Low): legal paths and links

`legal-paths.ts` and `legal-link.tsx` use constants only. The splat comes from the `LegalPage` enum, with no user input, so there is no open-redirect or injection vector. `LegalLink` is an internal `<Link>` with no `target` or `rel` needed. The sign-in terms links are the same.

### F9 (Low, compliance): consent text evidence

`waitlist-types.ts:15-23`: only accents were restored, but the text of `waitlist-v1` and `waitlist-v2` changed bytes under unchanged version ids. The DB stores only `consent_text_version` (`20270109000100_shop_waitlist_funnel.sql:32`), with no text hash. Records made against the previously garbled text now map to the corrected text. Document this, or bump to `waitlist-v3` for new sign-ups and keep v1/v2 as historical. Also, the register is **pt-BR** ("meu e-mail", "ser avisada", "pedir a remoção") in a store that is now pt-PT. The consent wording should be reviewed by the owner or legal, and a pt-PT version added with a new version id. This is not a security defect.

## After-deploy checklist

Safe default (do now): leave unset in production `EMAIL_PROVIDER`, `EMAIL_HTTP_ENABLED`, `EMAIL_HTTP_ENDPOINT`, `EMAIL_HTTP_API_KEY`, `EMAIL_FROM_TRANSACTIONAL`, `EMAIL_FROM_MARKETING` and `EMAIL_REPLY_TO`. Never set `EMAIL_PROVIDER=log` in production (it is refused anyway). Expected result: `email.send` jobs defer 1 h with payload kept.

Required to run now: `SITE_URL` (no trailing path) and `IP_HASH_SECRET` (no dev fallback in production builds). They are used by the waitlist and newsletter links.

When a vendor is chosen, after fixing F1 and F2:
1. Set `APP_ENV` to `live` or `test`. Production builds refuse http without it.
2. Set `EMAIL_PROVIDER=http`, `EMAIL_HTTP_ENABLED=true`, an https `EMAIL_HTTP_ENDPOINT` without credentials, `EMAIL_HTTP_API_KEY` (secret, never `VITE_`), `EMAIL_FROM_TRANSACTIONAL` on an SPF/DKIM/DMARC-verified domain, and optionally `EMAIL_REPLY_TO`. Set `EMAIL_FROM_MARKETING` only when marketing mail is wired.
3. Verify the vendor honors `Idempotency-Key`, and confirm the response shape (`{id}`) and the header contract.
4. Send one test message in a test environment. Confirm that no log line contains an address, code or token.
5. Alert on dead `email.send` jobs and on `email_config` log lines.
