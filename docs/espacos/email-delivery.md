# E-mail delivery: current state and provider options

Checked 2026-12-02. Numbers come from the cited pages on that date; `[confirmar]` = not verified. Providers change plans often: re-check before signing up.

## 1. Current state [code]

**No provider is wired.** `createEmailHandlers({ sender: createNotConfiguredEmailSender(), readEnv })` is the only wiring (`src/lib/erp/payments/gateway/jobs/handlers.ts:125`). Every send throws `EmailNotConfiguredError`, and the handler turns that into `JobDeferred(3600)` (`src/lib/shared/jobs/email-send.ts:133`), so jobs wait one hour and retry without spending an attempt (`jobs_defer`, migration `20270111000200`). Nothing is lost, nothing is sent.

| Aspect | Today |
|---|---|
| Enqueue | SQL only. `shop_email_enqueue(dedupe, payload)` calls `jobs_enqueue('email.send', 'email.send:'||dedupe, payload, null, 5)`; internal (no grant); swallows all errors so money/code writes never roll back. Callers: `shop_checkout_settle` (order confirmation, also on replay), `shop_tracking_request` (code), `shop_waitlist_join` (confirmation link). Shipping and delivery notices: enqueued by `pod_shipment_email` / `pod_milestone_email` (migrations `20270117000100`, `20270126000100`). |
| Delivery | `POST /api/jobs/tick` (`src/routes/api/jobs/tick.ts`), header `x-jobs-tick-secret` vs `JOBS_TICK_SECRET` (min 32 chars) runs `runJobs`. What calls the tick and how often is not in the repo [confirmar]; it sets the latency of login codes. |
| Transport | `EmailSender.send(message, signal)` returns `void`. `EmailMessage` (`email/types.ts`) supports `html`, `headers`, `replyTo`, `kind`, `tags`; senders forward them (`text` stays as the plain alternative). `idempotencyKey = job.id`. The handler (`email-send.ts`) always sends `text`; `html` only for templates in `HTML_TEMPLATES` (account_code, tracking_code, account_security_notice, newsletter_confirm, waitlist_confirmation, support_received, support_reply). Order, shipping, delivery and cancelled mails stay text-only until phase 4 of `email-templates-redesign.md`. |
| Retries | `max_attempts` 5; `jobs_fail` backoff 30 s doubling, cap 1 h. Any error except not-configured is rethrown; the runner decides retryable vs dead [confirmar permanent-error classification: a hard bounce or 4xx should go dead at once]. |
| Dedupe | Unique `dedupe_key` per logical e-mail: `order_confirmation:<order>`, `tracking_code:<code id>`, `waitlist_confirmation:<row>:<token prefix>`. Protects against double enqueue, not against "provider accepted, worker died before `done`" (needs provider idempotency, see 4.3). |
| Scrubbing | `jobs_scrub_payload` empties the payload after send or on the last attempt; `jobs_claim` (lease expiry) and `jobs_fail` (dead) scrub `email.%` jobs too. Plain code never outlives the job. Tracking code is voided unsent if expired or already used (`shop_tracking_code_live`). |
| Throttling | Tracking: 60 s cooldown, 5 codes/24 h. Waitlist: one mail per 24 h, max 5. Cap on waitlist rows per day. |
| Bounce / complaint | **Absent.** No webhook route, no suppression table, no event table. |
| Sender domain | **Absent.** No from-address constant or env var; only `SITE_URL` (links) is read. No SPF/DKIM/DMARC in repo (DNS, outside code). |
| Locales | `pt-PT`, `pt-BR`, `en` in `templates.ts`; unknown locale falls back to `en`; `pt-*` other than `pt-BR` maps to pt-PT. |
| Unsubscribe | `newsletter_confirm` sends the `List-Unsubscribe` header (https URL only, when `SITE_URL` is https). No `List-Unsubscribe-Post` one-click: `/newsletter/unsubscribe` is a page route with no POST handler (RFC 8058 needs one). Waitlist template carries a forget link in the body. |
| Supabase Auth mail | `supabase/config.toml`: `[auth.email.smtp]` is commented out, so back-office Auth e-mails (invite, reset) would use the built-in sender [confirmar for the hosted project]. |
| Docs | `newsletter.md` (double opt-in needs a transactional sender; provider "not chosen"; list lives in our DB, must be exportable); `customer-account-architecture.md` 3.2 (login code via `JobsEnqueue`, dedupe `account_code:<id>`) and 4 (new templates `account_code`, `account_security_notice`, `account_email_change_notice`). |

**Gaps by type**

- Transactional (codes, security notices, order/shipping): needs a real sender, a from-address on its own subdomain, a provider message id for correlation, hard-bounce suppression, and fast tick cadence for codes (a code that arrives after its TTL is useless).
- Marketing (newsletter): needs everything above plus unsubscribe (link and RFC 8058 one-click headers), consent proof in our DB (exists in the plan), complaint suppression, HTML templates, and a send loop that respects the provider's daily cap.

## 2. Providers

Volumes: "day" = daily cap, "month" = monthly cap, as published.

| Provider | Free volume | Key limits | Workers fit | EU / DPA | Bounce/complaint webhooks | Verdict |
|---|---|---|---|---|---|---|
| **Resend** | 100/day, 3,000/month | 3 domains, 30-day retention, 1 webhook endpoint, 1,000 marketing contacts (3 segments); Pro $20/mo = 50k | HTTP API over `fetch`; SMTP also [confirmar] | `eu-west-1` region sends from Ireland, but account data is stored in the US; DPA with SCCs, DPF member; no country-specific DPAs | Yes (bounce events listed; complaint event [confirmar]); replay supported; signature method [confirmar] | Best DX; 100/day is the binding limit |
| **Brevo** | 300/day (resets daily, no rollover); monthly = 9,000 derived, not official | Up to 100,000 contacts; "Sent with Brevo" sticker on free; 1 user; campaign over 300 recipients sends only 300 that day; whether the 300 is shared between transactional and marketing is not stated explicitly [confirmar]; paid Starter from 20k/month, no daily limit | REST API + SMTP; `fetch` fine [confirmar docs] | EU hosting and DPA [confirmar] (privacy page fetch returned no content) | Yes [confirmar details] | Highest free daily volume with contacts + campaigns + templates in one |
| **MailerSend** | 500/month | 1 domain, 1 webhook, 1 API token, 1-day retention, 100 API requests/day, bulk not included, card + account approval required; Hobby $7/mo | REST + SMTP | EU hosting stated in security statement; storage location sources conflict [confirmar]; DPA published | Yes | Too small |
| **Amazon SES** | No monthly free allowance listed; new accounts get up to $200 credits for 6 months. Sandbox: verified recipients only, 200/day | Pricing page shows plan tiers; à la carte $0.10 per 1,000 [confirmar which plan applies]; dedicated IP $24.95/mo (not needed); sandbox is per region, production access request needed | HTTP API with SigV4 via `fetch` (e.g. aws4fetch) [confirmar]; no SDK needed | `eu-west-1` etc. [confirmar]; AWS DPA [confirmar] | Via SNS/EventBridge to a webhook [confirmar]; more setup | Cheapest at scale; most setup |
| **Mailgun** | 100/day | 1 domain, 1-day log retention; webhooks included | REST + SMTP | EU region exists (German data center per Mailgun); on Free plan [confirmar] | Yes | Small |
| **SendGrid** | None: free plan retired May 2025; trial 100/day for 60 days, then sending stops; Essentials from $19.95/mo | One-time trial | REST | EU data residency exists, needs EU subuser/endpoint | Yes | Exclude |
| **Postmark** | 100/month, no expiry | 45-day activity; paid from $15/mo for 10k; separate message streams | REST | [confirmar] | Yes | Great deliverability, not free-volume |
| **Mailjet** | 200/day, 6,000/month | 1,000 contacts; Mailjet logo and no custom unsubscribe page on free; SMTP relay, API, webhooks; Starter $8.10/mo (annual) for 8k | REST + SMTP | Data center in Belgium per a competitor page [confirmar] | Yes | Viable; branding |
| **Cloudflare Email Service** (Email Sending, public beta since 2026-04-16) | Workers Free: only verified destination addresses (useless for customers). Workers Paid: 3,000/month included, then $0.35/1,000 | New accounts start with a conservative daily quota that grows; 50 recipients per message; 25 MiB; per-zone rate limits; suppression list exists; unsubscribe required | Native `send_email` binding (`env.EMAIL.send()`), REST and SMTP | [confirmar] | **No webhooks documented**; activity log and analytics only | Best fit for Workers, but beta and no event feed |
| **Supabase built-in SMTP** | 2 messages/hour, recipients limited to team members | Best effort, no SLA; custom SMTP starts at 30/hour | n/a | n/a | n/a | Not for production; only Supabase Auth |
| **Gmail / Workspace SMTP** | `smtp.gmail.com`: 2,000/day; relay: 10,000 recipients/day per user; paid accounts 2,000/day, trial 500/day | Needs mailbox + app password; personal-mailbox reputation; daily limits may change; no bounce feed | SMTP needs TCP sockets [confirmar] | Google | None | Not recommended |

Sources
- Resend: https://resend.com/pricing, https://resend.com/security/gdpr, https://www.resend.com/docs/dashboard/domains/regions.md, https://resend.com/docs/dashboard/webhooks/introduction
- Brevo: https://help.brevo.com/hc/en-us/articles/208580669 (search summary only; page fetch returned 403), https://www.brevo.com/pricing/ (fetch gave no figures)
- MailerSend: https://www.mailersend.com/pricing, https://www.mailersend.com/legal/how-mailersend-stays-gdpr-compliant, https://mailersend.com/legal/security-statement
- SES: https://aws.amazon.com/ses/pricing/, https://docs.aws.amazon.com/ses/latest/dg/request-production-access.html (sandbox 200/day per search summary)
- Mailgun: https://www.mailgun.com/pricing/, https://mailgun.com/resources/learn/gdpr
- SendGrid: https://www.twilio.com/en-us/changelog/changes-coming-to-sendgrid-s-free-plans, https://support.sendgrid.com/hc/en-us/articles/35270136965403, https://www.twilio.com/docs/sendgrid/data-residency/locations-eu
- Postmark: https://postmarkapp.com/pricing
- Mailjet: https://www.mailjet.com/pricing/
- Cloudflare: https://developers.cloudflare.com/email-service/platform/pricing/, https://developers.cloudflare.com/email-service/platform/limits/, https://developers.cloudflare.com/changelog/post/2026-04-16-email-sending-public-beta/
- Supabase: https://supabase.com/docs/guides/auth/auth-smtp
- Google: https://knowledge.workspace.google.com/admin/gmail/send-email-from-a-printer-scanner-or-app, https://knowledge.workspace.google.com/admin/gmail/gmail-sending-limits-in-google-workspace

Not verified for any provider: acceptance of commercial use on the free tier (none of the fetched pages restricts it; Mailgun, MailerSend and Brevo may review accounts), exact API rate limits, and webhook signature schemes. Check in each provider's terms before sign-up.

## 3. Recommendation

**Assumptions (volume unknown, owner to confirm).** Transactional per customer: login code(s), order confirmation, shipping, delivery, tracking code, security notices, roughly 3 to 8 e-mails per order plus 1 to 3 codes per login. Free tiers break at:

| Provider | Breaks at |
|---|---|
| Resend | 100 e-mails in a day (about 15 to 30 orders/day with codes) or 3,000 in a month (about 400 to 1,000 orders/month) |
| Brevo | 300/day (about 50 to 100 orders/day) |
| Cloudflare | 3,000/month on Workers Paid, then $0.35 per 1,000 (cheap); a new-account daily quota is not published [confirmar] |
| SES | Does not break; about $0.10 per 1,000 after credits |

**Transactional (codes, security, order, tracking): Resend**, free to start, upgrade to Pro ($20/mo, 50k) when the 100/day cap is near. Reasons: `fetch` HTTP API (no SDK, no sockets), bounce webhooks, per-message idempotency [confirmar], EU sending region. Caveat: account data in the US (SCCs and DPF); if the owner requires EU-only processing, use Brevo (EU hosting [confirmar]) or SES in an EU region. Keep Cloudflare Email Service as a watch item: ideal binding, but beta and no webhook feed, so no bounce handling today.

**Newsletter / marketing: do not share the transactional free quota.** Options, owner to choose:
1. **Brevo free**: 300/day, 100k contacts, campaigns UI; list of 1,000 needs 4 days per send; sticker present. Keep the list in our DB (decided in `newsletter.md`) and treat Brevo as transport only (no contact sync), or sync if the owner prefers its UI.
2. **SES** (sandbox exit required) once the list passes a few thousand: cheapest, our own send loop.
3. Resend Broadcasts: 1,000 contacts on free, but the 100/day cap likely applies [confirmar].

Do not send marketing from a transactional domain or stream.

**Deliverability setup**
- Own domain, two subdomains: `mail.<domain>` transactional, `news.<domain>` marketing. Reputation is isolated; a marketing complaint spike cannot block login codes.
- SPF include of the provider, DKIM (provider-generated keys, CNAME/TXT), DMARC starting `p=none` with `rua` reports, move to `quarantine`/`reject` after reports are clean; aligned From domain. Marketing follows bulk-sender rules (one-click unsubscribe, low complaint rate) [confirmar current Google/Yahoo thresholds].
- Warm-up: no dedicated IP needed at this volume; ramp marketing gradually (start with the confirmed, most engaged subscribers; increase daily), and send transactional only to real customers from day one.
- Reply-To a monitored mailbox; plain-text and HTML parts; no tracking pixels on code and security mails.

## 4. Adapter design (consistent with CLAUDE.md section 4)

1. **Interface stays.** Provider code lives behind `EmailSender` in `src/lib/shared/email/` (one file per provider, e.g. `resend.ts`, selected at the single wiring point `handlers.ts:125` by env). Extend the contract, do not break it:
   - `EmailMessage` add: `kind: 'transactional' | 'marketing'`, `html?`, `headers?` (List-Unsubscribe, List-Unsubscribe-Post), optional `replyTo`; from-address resolved per `kind` from config.
   - `send` returns `{ providerMessageId }` and throws typed errors: `EmailPermanentError` (invalid recipient, 4xx other than 429) vs retryable (429, 5xx, network). Handler maps permanent to `p_retryable=false`.
   - Pass `idempotencyKey = job.id` as the provider's idempotency header so a crash after provider accept never double-sends [confirmar support per provider]. Keep dedupe in SQL as is.
2. **Secrets server-only**: API key, webhook secret, from-addresses via `readEnv`, no `VITE_` prefix. Names to be decided by the developer (existing: `SITE_URL`, `JOBS_TICK_SECRET`). Missing key keeps today's safe behavior (defer, no loss).
3. **Webhook route** (`/api/email/webhook`): verify the provider signature on the raw body before parsing; reject on mismatch; store the event with the provider event id in a table with a unique constraint **before** processing; duplicates return 2xx without effect; answer 2xx fast; tolerate out-of-order events. Write only through SQL functions (service role), no direct table writes.
4. **Suppression**: table keyed by normalized e-mail (`reason`: hard_bounce, complaint, unsubscribe; source event id; timestamps), idempotent upsert. Hard bounce and complaint suppress marketing; hard bounce also suppresses order e-mails; security and code e-mails to a suppressed address are skipped with a logged reason, not retried. Handler checks suppression before sending (skip, scrub, mark done). Soft bounces: no suppression, count only.
5. **Queue**: reuse `jobs`; marketing sends as a separate kind (e.g. `email.broadcast`) with its own per-run cap so a campaign never starves codes; codes keep priority and a short TTL check (already present).
6. **Privacy**: payload scrub stays; logs never contain codes, tokens or full addresses; retention for events/suppression defined with the owner (RGPD/LGPD, DPA signed with the provider).
7. **Tests to propose** (`test-designer`): duplicate webhook, out-of-order bounce after delivered, bad signature, retry after crash (same idempotency key), permanent vs retryable error, suppressed recipient, expired code not sent, unconfigured sender defers.
8. **Supabase Auth** (admin invites/resets): configure custom SMTP in `[auth.email.smtp]` with the same provider's SMTP credentials before relying on those e-mails; built-in is 2/hour and team-only.

## 4b. Implemented (S6, migration 20270202002300, not applied)

- Route `/api/email/webhook` (`shared/jobs/email-webhook.ts`): no verifier for `EMAIL_PROVIDER` means 503 and nothing stored. Verifiers live in `EMAIL_WEBHOOK_VERIFIERS` (empty until a vendor is chosen; signature scheme and event field names are `[confirmar]` per vendor). Order: size cap, signature on the raw body, parse, store (unique provider + event id), process. A storage or processing failure answers 500 so the provider redelivers; an already processed duplicate answers 200 with no effect.
- Tables `email_events` (hash and masked domain only, 90 days) and `email_suppressions` (kept until the person asks to be forgotten; `email_suppression_forget`). Recipient hash = HMAC-SHA256 of the normalized address with `IP_HASH_SECRET`, prefix `email-recipient:`. Rotating that secret orphans existing suppressions.
- Rule: marketing is blocked by hard_bounce, complaint and manual; transactional (codes, security, order, support) only by hard_bounce. Suppressed job: scrubbed, completed, not retried, logged with template and reason only. Check failure or secret missing: job retries, nothing sent.
- Complaint and hard bounce do not touch `newsletter_subscribers`.

## 4e. Decisions and status (2026-12-05)

- **Decided:** Resend for transactional (`EMAIL_PROVIDER=http`, endpoint `https://api.resend.com/emails`); Brevo free as newsletter transport only, list stays in our DB. Both are the recommended options in section 3.
- **Implemented:** Resend webhook verifier (`shared/jobs/email-webhook-resend.ts`, registered under `http`). Svix scheme: headers `svix-id`, `svix-timestamp`, `svix-signature`; HMAC-SHA256 of `id.timestamp.body` with the base64 key from `EMAIL_WEBHOOK_SECRET` (`whsec_...`); 5 min tolerance; constant-time check. `parse` now receives the headers; event id = `svix-id:<recipient index>`. Mapping: `bounced` + `Permanent` = hard_bounce; other bounces = soft_bounce (never suppress); `complained` = complaint; `delivered`; the rest = other. The HTTP sender already matches Resend (body fields, `Idempotency-Key`, response `id`).
- **Implemented (two vendors):** `factory.ts` routes by `kind`. Transactional uses `EMAIL_HTTP_*` (Resend); marketing uses `EMAIL_MARKETING_ENDPOINT`, `EMAIL_MARKETING_API_KEY` and `EMAIL_FROM_MARKETING` (Brevo, `shared/email/brevo-sender.ts`: `api-key` header, `sender`/`to[]`/`textContent`/`htmlContent`, id from `messageId`). Marketing never falls back to the transactional provider: missing or non-https config refuses the send (`email_marketing_incomplete`). Brevo has no idempotency header, so a crash after provider accept can double-send a campaign mail. Brevo webhook: `POST /api/email/webhook?provider=brevo`, `Authorization: Bearer <EMAIL_MARKETING_WEBHOOK_SECRET>` (min 32 chars), constant-time compare; `hard_bounce`/`invalid_email` = hard_bounce, `soft_bounce`/`blocked`/`deferred` = soft_bounce, `spam` = complaint. Event id = `message-id|event|timestamp`. Brevo auth scheme, event names, `messageId`, custom headers and whether a transactional-API send counts against the 300/day free cap are `[confirmar]` in the Brevo dashboard.
- **Pending, owner:** a small separate API will call `POST /api/jobs/tick` (header `x-jobs-tick-secret`); cadence to define (login code latency). Add `EMAIL_WEBHOOK_SECRET=` to `.env.example` (write was blocked). Domain/DNS, API key, webhook registration in Resend, DPA, lawyer review, migrations 20270202001600 and 20270202002300 applied before the code that needs them.
- **Pending, code:** Brevo campaign transport (`email.broadcast`) is not built; until then send campaigns from the Brevo UI with the exported CSV. Supabase Auth custom SMTP (Resend SMTP) is not configured.
- Resend event names and `bounce.type` values come from memory of its docs: confirm with a test event from the dashboard before go-live `[confirmar]`.

## 5. Open owner decisions (none assumed)

1. Expected volume: orders/month, subscribers, logins/day.
2. Processing region: is US-stored provider account data (SCCs/DPF) acceptable, or EU-only required?
3. Newsletter transport: Brevo free, SES later, or other; who writes campaigns (Brevo UI vs ERP).
4. Brand: accept the "Sent with Brevo" or Mailjet logo on free plans, or pay.
5. Sending domain and subdomain names; who controls DNS.
6. Budget ceiling per month and the volume at which to upgrade.
7. Who triggers `/api/jobs/tick` and its cadence (login code latency target).
8. Retention for e-mail events and suppression records; consent text and unsubscribe wording (lawyer).
9. Security notices and codes to suppressed addresses: skip silently, or alert staff?

## 4c. Environment variable names (S3b)

Server-only, no values here. The write to `.env.example` was denied, so add these names there:

`EMAIL_PROVIDER`, `EMAIL_HTTP_ENABLED`, `EMAIL_HTTP_ENDPOINT`, `EMAIL_HTTP_API_KEY`, `EMAIL_FROM_TRANSACTIONAL`, `EMAIL_FROM_MARKETING`, `EMAIL_REPLY_TO` (plus `APP_ENV`, `SITE_URL`, `IP_HASH_SECRET` already used).

Provider status mapping:

| Status | Class | Effect |
|---|---|---|
| 408, 425, 429, 5xx, network, timeout | retryable | retry with backoff; payload scrubbed on the last attempt |
| 400, 413 | permanent | payload scrubbed, job dead |
| 422 and every other 4xx (401, 402, 403, 404...) | `EmailProviderConfigError`, deferred | deferred 1 h, payload kept; scrubbed only when the code or notice would expire within the deferral |

422 is deferred because some providers answer it for an invalid or unverified sender domain, which is a configuration problem and not a bad recipient.

## 4d. Operational runbook (S3c)

- Dead jobs: the SQL trigger `jobs_dead_notify_trg` (migration 20261209000100) raises a `job.dead` notification for every job kind, including `email.send`, to users holding `payments.gateway` (link `/admin/payments`). Text is the constant "A tarefa email.send esgotou as tentativas."; the job id is the notification ref. No recipient, subject or body is stored (the payload is scrubbed before the job dies).
- When `job.dead` for `email.send` appears: a customer did not get a code or notice. Check `jobs.last_error` and the `email_provider_config` or `email_scrub_failed` logs, fix the cause, then requeue only if the payload still exists (scrubbed jobs cannot be replayed; the customer asks for a new code).
- When `email_provider_config` logs appear (reason `email_http_status:<n>`): jobs are deferred, not lost. Check, in order: the API key (401/403), the sender domain verified at the provider and DNS (SPF, DKIM) (422/403), account quota or billing (402/429), the endpoint URL (404/405/410). Codes and notices that would expire during the deferral are dropped, so fix this quickly.
- `email_scrub_failed` logs: the payload may remain in a dead job; the jobs purge removes dead jobs after 90 days, check the database if it repeats.
