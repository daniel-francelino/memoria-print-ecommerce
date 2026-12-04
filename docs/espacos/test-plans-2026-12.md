# Test plans, 2026-12 (S2, S3, S5/P8)

Status: plan only, no tests written. Sources: `implementation-plan-2026-12.md` (S2, S3, S5, A1-A14, Q3), `gelato-integration-review.md` (B1, H1, H2, H4), `email-delivery.md` 4, `.claude/CLAUDE.md` 2.

## 0. Layers and reuse

- **V** = pure vitest now (fakes, injected `rpc`/`readEnv`/`now`). **DB** = needs a local Supabase later (no DB harness exists; S12 / `supabase/tests`). **BR** = browser pass.
- Fixtures to reuse: `createFakePodProvider()` with spread overrides (`cancel.test.ts`, `resend.test.ts`); `harness({...})` recording `rpc` calls as `{name, args}`; `claimed` payload (`resend.test.ts`); `createEmailSendHandler({sender, readEnv, now})` + `createFakeEmailSender` + `job()` builder + `JobDeferred` (`email-send.test.ts`); refund fakes in `payments/gateway/refunds/execute.test.ts`.
- Rule: no live call anywhere; a test that needs a real Gelato/Stripe/mail endpoint is out of scope. Report only what ran; never "tests passed" otherwise.
- Contract tests: one shared suite run against both the fake and the Gelato adapter (the Gelato one with an injected `fetch` returning recorded-style JSON fixtures).

## 1. S2 Gelato adapter hardening (critical: Gelato send)

Priority: P0 = blocks done, P1 = required, P2 = nice.

| ID | Layer | Input | Expected | Risk |
|---|---|---|---|---|
| S2-01 | V | Search returns 20 unrelated orders (filter ignored), none with our reference | Tri-state `inconclusive`, never `none_confirmed`; resend/resume stay blocked | P0 duplicate paid order (B1) |
| S2-02 | V | Search returns exactly one order with exact `referenceId` match | `found` with that order | P0 |
| S2-03 | V | Reference unknown but `getOrder(knownExternalId)` returns 404 | `none_confirmed` (only path allowed) | P0 |
| S2-04 | V | `createOrder` times out, then reference lookup finds order | One external id stored, no second `createOrder` call (spy count = 1) | P0 duplicate |
| S2-05 | V | Two orders share one reference (split, H4) | Typed `multiple_orders`, attempt goes to exception, no throw loop, no auto-pick | P0 stuck/dup |
| S2-06 | V | Resend / `pod.resume` / `send-sweep` receive `inconclusive` | Treated as unknown: blocked, manual, miss counter not incremented as "none" | P0 |
| S2-07 | V | `GELATO_API_KEY` unset (and each other required env) | Provider resolution fails closed (`NotConfigured`), zero network calls | P0 |
| S2-08 | V | Same payment/order built twice, plus resend `-R2` | `orderReferenceId` identical and deterministic; resend suffix deterministic; regex ok; never random/time based | P0 |
| S2-09 | V | Quote request build | Path equals v4 constant; body uses `files` not `fileUrl`; constant tagged `[confirmar]` | P1 (H1) |
| S2-10 | V | Quote with full recipient vs partial | Full recipient builder emits name, address, city, postCode, country, email; missing mandatory field = typed validation error before any request | P1 (H2) |
| S2-11 | V | 429 in a quote batch | Batch stops, remaining items untouched, retry-after respected | P1 |
| S2-12 | V | Create returns 5xx / network error / malformed JSON | `unknown_outcome`, never retried inline | P0 |
| S2-13 | V | Search includes draft/canceled entries for our reference | Canceled/draft returned as found with status; not treated as "none" | P1 |
| S2-14 | V | Fake vs Gelato adapter on same contract suite | Same tri-state, errors, status mapping | P1 parity |
| S2-15 | DB | Two sessions claim same `pod_orders` row; `pod_resend_prepare` with `inconclusive` | One claim wins; prepare refuses | P1 |

Edge cases: unicode/long names and addresses in recipient; currency mismatch in shipment method; missing `shipmentMethodUid`; empty search result with `limit` hit; reference with whitespace/case differences (exact match only); `externalId` present but `getOrder` 5xx (inconclusive, not none); status unknown to map during lookup.

Regression guards: existing `send.test.ts`, `resend.test.ts`, `submit.test.ts`, `send-sweep.test.ts`, `cancel.test.ts`, `quote-refresh.test.ts` unchanged and green; pay-first gate (no `createOrder` before confirmed payment, refund between claim and call) still enforced; `createOrder` is never retried.

Security cases: API key never in error messages, logs or thrown `PodError` details; recipient PII not logged; signed file URLs not logged; response bodies truncated in errors.

Acceptance gate (S2 done): all P0 and P1 V cases green; contract suite runs on fake and Gelato adapter; grep shows no path from `null`/`none` lookup to resend; no `/v3/orders:quote` left; typecheck, lint, check:consistency, format:check run and reported; DB cases S2-15 listed as pending-DB (not claimed); `code-reviewer` + INT + DIA sign-off.

## 2. S3 E-mail adapter core (customer data)

| ID | Layer | Input | Expected | Risk |
|---|---|---|---|---|
| S3-01 | V | `EMAIL_PROVIDER` unset or `none`, code mail job | `JobDeferred` 1 h, payload kept, nothing sent (A1) | P0 |
| S3-02 | V | `EMAIL_PROVIDER=log` with `APP_ENV=live` | Factory refuses (throws/NotConfigured), no log line, job deferred, not "done" | P0 |
| S3-03 | V | `log` in dev | Logs template + masked domain only; asserted: no local-part, code, token, subject, body in any log arg | P0 PII |
| S3-04 | V | `EmailPermanentError` (invalid recipient, 4xx not 429) | Handler marks non-retryable, job dead at once, payload scrubbed | P0 |
| S3-05 | V | 429, 5xx, network error, timeout | Retryable; backoff; dead only at `EMAIL_MAX_ATTEMPTS` | P0 |
| S3-06 | V | Retry of same job after "crash after provider accept" | Same `idempotencyKey = job.id` forwarded in header on every attempt | P0 double send |
| S3-07 | V | Expired code (`expiresAt` past, `now` injected) | Not sent, scrubbed, done | P0 |
| S3-08 | V | `http` adapter request builder | Correct URL/method/auth header from env, JSON body with `kind`, `html?`, `headers?`, `replyTo?`; List-Unsubscribe + `-Post` only for marketing; none on code mails | P1 |
| S3-09 | V | Header injection: `\r\n` in subject, `to`, `replyTo`, header values | Rejected/sanitized before request | P0 security |
| S3-10 | V | Missing from-address for `kind` | Defer (today's behavior), not error-dead | P1 |
| S3-11 | V | Provider success response | Returns `{providerMessageId}`; missing id = still success, id undefined, not retried | P1 |
| S3-12 | V | Provider error body contains recipient/key | Error message and logs redact them | P0 PII/secret |
| S3-13 | V | Fetch hangs | Aborted by timeout/`signal`; classified retryable | P1 |
| S3-14 | V | `createEmailSender(readEnv)` with each value incl. unknown (`resend`) | Unknown = fail closed like `none`; api key missing with `http` = defer | P1 |
| S3-15 | V | Existing templates (pt-PT, pt-BR, en), tracking, account code, newsletter flows | Unchanged output and behavior | P1 regression |
| S3-16 | BR/manual | Real provider send | Out of scope now (no provider); pending owner | info |

Edge cases: locale fallback (pt-BR only for pt-BR customers, Q6); very long subject; non-ASCII names; two jobs same recipient; `maxAttempts` override; claim-token mismatch on complete; replyTo env empty = omitted, not empty header.

Regression guards: `email-send.test.ts`, `templates.test.ts`, `runner.test.ts`, `support-purge.test.ts` green; `handlers.ts` change is a single hunk; `createNotConfiguredEmailSender` semantics preserved; scrub of payload after send/skip unchanged.

Security cases: no secret (API key) in logs or errors; no recipient or code in any logged object (spy on `console.*` and the injected logger); no `VITE_` env read; `log` provider unreachable in live; headers cannot be influenced by user-controlled text; HTTPS-only endpoint (reject `http://` URL in config).

Acceptance gate (S3 done): all P0/P1 V cases green; log-capture assertion suite for PII passes; unconfigured path proven to defer without loss; live refusal proven; typecheck/lint/check:consistency/format:check run; `.env.example` names only; SEC + CR sign-off; real-provider send listed as not executed.

## 3. S5 / P8 customer cancellation (critical: refund + Gelato send)

Defaults: `customer_cancel_enabled=false` (A3, A4); Q3: paid, not sent, no production, not custom, full refund only, notification e-mail.

| ID | Layer | Input | Expected | Risk |
|---|---|---|---|---|
| P8-01 | V | Setting OFF (server re-check), valid eligible order | Neutral `not_found`-style result; no prepare RPC, no gateway call | P0 |
| P8-02 | V | Setting ON, order paid, no `pod_orders` or only `pending`, not custom, owner | Prepare ok then full-amount refund via gateway (fake), amount = paid total, currency explicit, integer cents | P0 money |
| P8-03 | V | Double click / two concurrent calls, same order+version | Exactly one refund call; second returns replay/idempotent result; same gateway idempotency key | P0 |
| P8-04 | V | Order not paid (pending/failed/refunded) | Rejected neutral, no refund | P0 |
| P8-05 | V | Order with `pod_orders` past `pending` (calling, sent, in production, shipped) | Rejected neutral; no refund | P0 |
| P8-06 | V | Custom/personalized order | Rejected neutral (support ticket path) | P0 |
| P8-07 | V | Foreign order id / different verified e-mail / unauthenticated | Same neutral result as non-existent; no enumeration difference | P0 security |
| P8-08 | V | Dispute open or refund already pending/partial | Rejected neutral, no second refund | P0 |
| P8-09 | V | Gateway refund fails (timeout, 5xx, declined) | Order not marked cancelled; refund row stays `requested`; orphan sweep (`sweepRefundOrphans`) can reconcile; user sees neutral retry text | P0 |
| P8-10 | V | Prepare succeeds, refund succeeds, notification enqueue fails | Cancel stands; e-mail retried by job; failure not surfaced as refund failure | P1 |
| P8-11 | DB | Cancel vs Gelato send race: `pod_send_gate`/`pod.submit` claim and customer prepare run concurrently (two psql sessions) | Exactly one wins: either cancelled and never sent, or sent and cancel rejected; never both | P0 critical |
| P8-12 | DB | After cancel, `pod.submit` runs | Gate blocks (refunded/cancelled), `createOrder` never called | P0 |
| P8-13 | DB | `payments` table after cancel | No UPDATE/DELETE on `payments`; refund recorded in refund table and order log | P0 immutability |
| P8-14 | DB | Prepare idempotency by order+version; version bump between read and prepare | Optimistic lock rejects stale; repeat same version = replay | P0 |
| P8-15 | DB | `shop_settings_set` redefinition (from `20270202000250`) | Existing keys unchanged, two new keys allowlisted default false; non-authorized caller rejected | P1 |
| P8-16 | BR | Setting OFF: no button; ON + not eligible: no button; ON + eligible: button, confirm step, neutral result text, 360/768/1280 px | UI never the only guard | P1 |
| P8-17 | V | Notification e-mail payload | Template pt-PT/en/es by customer language; no card data, no internal ids, no amounts beyond order summary; scrub after send | P1 |

Edge cases: partial earlier refund (reject, full refund only); zero-value order; refund between gateway success and DB record (reconcile job); order already cancelled by staff via `runPodCancelRefund` (idempotent no-op); currency other than EUR; version `null`/stale from client (server ignores client-supplied amount/status); order log event written once.

Regression guards: `refunds/execute.test.ts`, `payments/gateway/webhook/handler.test.ts`, `jobs/handlers.test.ts`, `disputes.test.ts`, `pod/cancel.test.ts`, `send.test.ts`, `guards.test.ts` green; staff cancel path unchanged; refund webhook (Stripe is truth) still sets final state, browser return never does; check:consistency green for new settings keys and permissions (none new).

Security cases: server re-checks setting and ownership on every call (client flag ignored); amount/currency never from client; neutral and timing-similar responses for foreign/ineligible/OFF; rate limit or idempotency against mass cancel; no PII in logs; test-mode gateway only; feature stays OFF in seed/default migration.

Acceptance gate (S5 done): V cases P8-01..10 and P8-17 green with fake gateway and fake POD; DB cases P8-11..15 written as scenarios and explicitly reported "not executed" until local DB exists (S12) — feature must remain OFF and cannot be enabled before they run; BR P8-16 pending browser pass; FIN + INT + DIA + SEC (customer data) + CR sign-off; A4 conditions (Gelato send live, refund drill, DI-31, who lowers due) listed as enablement blockers, not code blockers; typecheck/lint/check:consistency/format:check run and reported.

## 4. What needs a local DB later

S2-15; P8-11..15. Everything else above is pure vitest now. Browser: P8-16 only.
