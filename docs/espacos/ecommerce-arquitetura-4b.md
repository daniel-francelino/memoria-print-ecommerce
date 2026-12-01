# E-commerce 4B: Gelato webhook and automation (L55 detail)

Status: design for L56 to L58. Implemented **off** (DI-16): no lot enables 4B. Parent: `ecommerce-arquitetura.md` (T4B.x, §4.3), facts `ecommerce-fatos-tecnicos.md` (G10, G11, G12, G17, G18). Every Gelato fact is `[confirmar]` until verified in the sandbox (T0.2). Names below are proposals.

## Shared rules (all tasks)

- **Authenticity [confirmar G11]:** mechanism (secret header? signature? IP allowlist?) is unknown. Rule: **reject (4xx) any request that cannot be verified**. No parsing, no inbox write, no processing before the sandbox confirms the mechanism. L56 ships the route behind a verifier interface; with no configured/confirmed verifier the route answers 4xx.
- **Inbox before processing:** store the event under a unique key, then process (same discipline as Stripe, `payment_gateway_events` + `unique (provider, event_id)`).
- **2xx fast:** after the inbox write, answer 2xx even if processing fails (state stays retryable); 5xx only if the inbox write fails (provider retries). Body size cap like `WEBHOOK_MAX_BODY_BYTES`.
- **Truth:** pod state comes from the webhook (or a provider status query), never from the browser.
- **Env separation:** the route resolves expected environment from `APP_ENV` (`AppEnv`, L52). The event is accepted only if its environment matches. `[confirmar]` whether Gelato marks sandbox vs live per event or per credential/webhook URL; if per credential, use one secret per env and store `livemode` from the matched secret. Mismatch: no processing, alert.
- **Critical zone:** CR + EI + SA + DI on every lot. Secrets server-only, never logged; payload stored minimized (no ship_to PII beyond what is needed).

## T4B.1 Route `webhooks/gelato` and inbox `pod_events` (L56)

- **Contract:** `POST /api/webhooks/gelato` (sibling of `src/routes/api/webhooks/stripe.ts`). Steps: size cap, read raw body, verify (above), normalize to `{eventId, type, livemode, orderReference, externalId, status, tracking?, occurredAt?}`, `pod_event_ingest`, call processor, answer 2xx. Zod schema for the normalized shape; unknown fields ignored, unknown event type stored as `ignored`.
- **Reuse:** `readLimitedBody`, `IngestResult/IngestStatus` pattern from `src/lib/erp/payments/gateway/webhook/ingest.ts`, `resolveExpectedLivemode`-style env check (new `gelato` resolver; do not couple to Stripe key prefixes), `ServiceRpc` catalog in `service.server.ts`.
- **Add:** table `pod_events` (`id`, `provider`, `event_id`, `type`, `livemode`, `payload jsonb` capped, `state received|processing|processed|ignored|failed`, `attempts`, `next_attempt_at`, `last_error`, `received_at`, `processed_at`, `pod_order_id null`), `unique (provider, event_id)`, RLS read for ERP only, writes by service_role functions. Functions: `pod_event_ingest` (insert on conflict do nothing, returns state + duplicate flag), `pod_event_process` (T4B.2).
- **Idempotency:** `event_id` = Gelato event id `[confirmar G18]`. If Gelato sends **no** event id, fallback key = hash of (externalId, status, occurredAt) `[confirmar]`; open question Q2. Duplicate already `processed/ignored` returns 2xx without work.
- **Fast 2xx:** processing is one RPC; on failure the event stays `failed/retry` and is picked up by T4B.5, response still 2xx.
- **Deployment:** route disabled unless config flag on (DI-16) and verifier confirmed.

## T4B.2 `pod_status_map` and monotonic processor (L56)

- **Contract:** `pod_event_process(event, expected_livemode)` locks order (`order_lock`) then the `pod_orders` row (same lock order as `pod_shipment_record`), resolves the attempt by `external_id` (`pod_orders_external_uniq`) with fallback `reference_id` (deterministic reference from 4A), maps provider state to internal via `pod_status_map`, applies it.
- **Add:** `pod_status_map (provider, provider_state, internal_state, rank_note)` seeded from T0.2/G10 (proposed: passed to `accepted`, printed to `printed`, shipped to `shipped`, delivered to `delivered`, failed to `failed`, canceled to `canceled`; all `[confirmar]`; status per item vs per order is G17). Data, not code.
- **Transitions (existing `pod_orders_guard`, §4.3 rank):** `submitted 10 < accepted 20 < printed 30 < shipped 40 < delivered 50`.
  - Forward only: event with rank <= current is `ignored` (late/out-of-order/duplicate-by-content); skipping ranks is allowed (a `shipped` after `submitted` is valid; do not require intermediates).
  - `failed`: only from pre-shipped states; `failed` after `shipped`/`delivered` opens `pod_exceptions` (`provider_failed`), state unchanged.
  - `canceled` from `cancel_requested`/live attempt per guard; event for `superseded`/`canceled` attempt: ignored + logged (no revival).
  - Unknown provider state: event `ignored` + alert (T4B.4), never an error to Gelato.
  - `submitting` attempt receiving an event: external id may be unknown yet; park as `failed/retry` until `pod_send_record` lands, never guess by reference alone without matching `order_id`.
- **Tracking in the same event:** call `pod_shipment_record(source='webhook', p_version null)` (L47: replay-safe, one row per attempt/carrier/tracking, pending row completed, fulfillment + `shipping_notice` e-mail dedupe by shipment id). Tracking arriving on a late (rank <= current) event is still recorded. Delivered updates `pod_shipments.state`. Fields/timing `[confirmar G12]`.
- **Tests (L56):** SQL tests in `supabase/tests` (next free `L*.sql`): duplicate event, out-of-order (delivered then printed), skip-rank, failed-after-shipped to exception, unknown state, unknown external id, wrong env, replayed tracking. TS (Vitest, existing runner): verifier rejects unverifiable/missing config, size cap, 2xx on process failure, 5xx on inbox failure, env mismatch.

## T4B.3 Job `pod.submit` after `settle` (L57)

- **Contract:** after payment `settle` (existing job chain), enqueue `pod.submit(order_id)` with dedupe key `pod.submit:<order_id>`. Handler calls `pod_send_gate(order, p_manual=false)`; **the gate stays the only door** (paid, print file valid, destination, cost quote, store pause from L50/L51, `pod_send_hard_blockers`). Blockers: no send, record `blocked_reason`, no retry storm (retry only when a blocker clears, e.g. approval event). Then existing `pod_send` flow (claim, deterministic `reference_id`, `submitting` lease, `pod_send_record`).
- **Reuse:** job queue used by `email.send`, `pod_send_*`, `reference_id` rule, resend L50 (`pod_resend`) for failures; lease-expired `submitting` resolved by querying the provider by reference before any resend (§4.3 inv. 4).
- **Add:** job type + handler, config flag `pod_auto_submit` default **off** (DI-16), per-order manual path unchanged. Personalized orders (T5.2) stay blocked until art approved.
- **Tests (L57):** gate blocks unpaid/refunded/paused; one job per order (double settle); crash between claim and record resolves by provider lookup; flag off enqueues nothing; no second live attempt (partial unique index).

## T4B.4 Milestone e-mail and alerts (L58)

- **Contract:** milestones accepted/shipped/delivered (shipped e-mail already exists via `pod_shipment_email`; add delivered, optional printed per owner Q4). Dedupe key `pod_milestone:<pod_order_id>:<state>`, sent only when the transition really applied (not on ignored events). Alerts to ERP (order ops panel, L53): provider `failed`, attempt stuck (no event past threshold after `submitted`), unknown provider state, env mismatch, repeated verification rejections.
- **Reuse:** `email.send` job, template registry, `pod_exceptions` + `ops-panels` queries (`20270123000100_ops_panels.sql`), `logError`.
- **Add:** templates (pt-BR, brand tone), stuck-detector query (threshold in config, `[confirmar]` typical Gelato lead times), alert kinds in ops panel. No customer e-mail for `failed`/exceptions without staff review (Q5).
- **Tests (L58):** one e-mail per milestone under replay/out-of-order; no e-mail on ignored event; stuck detector boundaries; alert for unknown state.

## T4B.5 Reprocessing and history (L58)

- **Contract:** ERP action (`has_action`, new action `Action.Pods.Reprocess` or reuse `pod.send` per owner; not auto-assigned to roles) re-runs `pod_event_process` for `failed/received` events, with version check; bounded backoff via `next_attempt_at` and a scheduled sweep. History: read model of `pod_events` per pod order (type, state, received/processed, error) in the order detail; payload redacted after retention (`payload_redacted_at`, mirror Stripe).
- **Reuse:** gateway event retry/backoff pattern, `payment_gateway_events` redaction job, order log.
- **Add:** `pod_event_retry` function, sweep job, history panel in `order-ops-panels.tsx`. `ignored` events are never reprocessed automatically; manual reprocess of a rank-regressing event stays a no-op by the guard.
- **Tests (L58):** reprocess is idempotent; stale version rejected; permission denied without action; redaction keeps ids/state.

## Open questions for the owner / sandbox

1. Q1 `[confirmar G11]` Gelato webhook authentication: header secret, signature, other? Until answered the route rejects everything.
2. Q2 `[confirmar G18]` Event id present? Retries and ordering guaranteed? Sandbox vs live marker per event?
3. Q3 `[confirmar G10, G17]` Full list of order/item statuses and the level (item vs order) for `pod_status_map`.
4. Q4 Which customer e-mails: shipped only, or also printed/delivered? (owner)
5. Q5 Who is told when Gelato reports `failed` or a stuck order, and does the customer get a message? (owner)
6. Q6 Stuck threshold per country/product (`[confirmar]` from Gelato lead times).
7. Q7 Activation criteria for 4B in production (separate owner decision, DI-16).
