# Scheduled jobs and cron API

Status: proposal. Evidence is cited by path; anything not in the repo is marked `[open]`.

## 1. What exists today

The runtime is already built. Only the *caller* of the tick and the quote-refresh job are missing.

| Piece | Path | Fact |
|---|---|---|
| Queue + leases | `supabase/migrations/20261206000100_jobs_runtime.sql` | table `jobs`, `jobs_enqueue(kind, dedupe_key, ...)`, `jobs_requeue` (dead only), `jobs_guard` trigger; `service_role` only |
| Runner | `src/lib/shared/jobs/runner.ts` | claim with lease, per-handler timeout, backoff, `dead` after max attempts. `RUNNER_DEFAULTS`: 10 jobs, 20 s budget, 15 s handler timeout, 120 s lease, backoff 30 s..1 h |
| Tick auth | `src/lib/shared/jobs/tick.ts` | POST only (405 otherwise); header `x-jobs-tick-secret` vs env `JOBS_TICK_SECRET` (min 32 chars); SHA-256 digest + constant-time compare; missing/short secret answers 401 (fail closed); no secret in URL |
| Route | `src/routes/api/jobs/tick.ts` | wires runner + `createGatewayHandlers`; service-role RPC (no user session); returns the run summary |
| Handlers | `src/lib/erp/payments/gateway/jobs/handlers.ts` | kinds below |
| Alerts | `20261209000100_payment_jobs_notifications.sql`, `job-dead-notify-migration.test.ts` | a `dead` job raises a notification |

Registered kinds and their pg_cron enqueue (every cron only `jobs_enqueue`s with a time-bucket dedupe key; it never runs work):

| Kind | Cadence | Migration |
|---|---|---|
| `gateway.sweep` (Stripe events) | 5 min | `20261206000100` |
| `payments.refund_orphans` | 15 min | `20261208000100` |
| `payment.expire`, `payment.reconcile` | 10 / 30 min | `20261209000100` |
| `shop.purge` (rate limit, checkouts, tracking codes, customer auth, waitlist, newsletter, email events, jobs, analytics, carts, support attachments/orphans) | hourly | `20270104000100` |
| `pod.resume`, `pod.events` | 10 / 2 min | `20270116000100`, `20270124000100` |
| `fx.refresh`, `payment.fx_record` | 6 h / 10 min | `20270203000510`, `20270203000800` |
| `email.send`, `pod.submit` | on demand (enqueued by SQL/webhooks) | `20270111000100` |
| `generate_due_notifications()` | daily 07:00, runs in SQL, no tick needed | `20261005000200` |

Key finding: pg_cron fills the queue, but **nothing in the repo calls `/api/jobs/tick`**. `.env.example` and `ecommerce-variaveis.md` only say "the scheduler". Until a caller exists, every job above stays `queued` (webhook `waitUntil` may drain some). This is the first blocker, before any new job.

## 2. Hosting and cron mechanism

Evidence:
- Build target is Cloudflare Workers: `vite.config.ts` (`defaultPreset: "cloudflare-module"`), generated `.output/server/wrangler.json`, `README.md` ("Cloudflare Workers (Nitro)").
- No `vercel.json`, no `wrangler.toml`/cron triggers in the repo, no `.github/workflows`, and no Vercel reference in docs or code. The owner says the public site is on Vercel: the repo does not confirm it. **[open] which host serves `/api/*` in production** (also the Lovable publish target).

Options:

| Option | Pros | Cons |
|---|---|---|
| A. Supabase `pg_cron` + `pg_net` POST to the tick | Host-independent; pg_cron already used; no new account; schedule lives in forward-only migrations | Needs `pg_net` and the secret stored in Supabase Vault (never in the migration); public URL must be a stable env-specific setting; 5 s default pg_net timeout is fine (fire and forget) |
| B. Vercel Cron (`vercel.json`) | Native if Vercel really serves `/api/*` | Cron sends GET with `Authorization: Bearer $CRON_SECRET`, not our header; the tick accepts POST only; Hobby plan allows only daily crons, minute-level needs Pro `[confirm on vercel.com]` |
| C. Cloudflare Cron Trigger | Native if Workers serves the app | Calls a `scheduled` handler, not HTTP; Nitro wiring and the Lovable deploy path unconfirmed `[open]` |
| D. External pinger (GitHub Actions, cron-job.org) | Works anywhere, easy to swap | Another system and secret; GitHub schedules can lag/drop; 5 min minimum |

Recommendation: **A**, calling the existing `POST /api/jobs/tick` every minute (tick every 1-2 min is the documented target, `implementation-plan-2026-12.md`). It keeps one scheduler for enqueue and drain, and survives a host change. Use D as a free fallback/heartbeat if `pg_net` is unavailable on the plan. If the owner confirms Vercel Pro and prefers it, B needs a small adapter (see 4). Safe to call repeatedly: leases and dedupe keys make overlapping ticks harmless; a tick never exceeds ~20 s budget, which fits Workers and Vercel limits `[confirm per plan]`.

## 3. Jobs that are missing

Actor for all: system (service role, no user). Alert for all: a `dead` job raises the existing notification; add a stale-heartbeat alert (section 4).

| Job (kind) | Purpose and source | Frequency | Idempotency | Priority |
|---|---|---|---|---|
| **`pod.quote_refresh`** | Gelato quotes expire (`pod_cost_quotes`, view `pod_cost_quotes_current` filters `valid_until > now()`); expired -> `shop_variant_public_price` -> `market_unit_economics_calc` -> `cost_unknown` -> variant leaves the catalog. TTL 30 days: `GELATO_QUOTE_TTL_MS` in `src/lib/shared/pod/gelato/endpoints.ts` | enqueue every 6 h; renew when `valid_until` < 7 days (or missing) | dedupe key per time bucket; `pod_record_quote` appends a new quote, a repeat is harmless; skip targets quoted in the last `POD_QUOTE_FRESH_MINUTES` (`splitFreshTargets`) | **High**, first |
| `pod.store_reconcile` | Pending/failed store-product operations (`DeletePending`, `UnknownOutcome`, `LinksPending` in `src/lib/erp/pod/store-lifecycle.ts`) have no sweeper; only `pod.events` handles webhooks (`src/lib/erp/pod/webhook/sweep.ts`) | 30 min | state machine only moves forward; reads provider before acting | Medium; confirm gap first `[open]` |
| `pod.events` alert/retry | exists (`PodEventsAlertSweep`) | done | - | - |
| Stripe sweep, expire, reconcile, refund orphans | exist | done | - | - |
| PII/analytics/waitlist/cart/checkout retention | exist inside `shop.purge`; retention values from `shop_settings.*_retention_days`, `cart_ttl_days` | done | batched, deadline-bounded | - |
| FX refresh | exists (`fx.refresh`) | done | - | - |
| Heartbeat/stale-queue monitor | detect "tick not called" (oldest `queued` job older than N min) | 5 min, pg_cron SQL | read-only | High, with the tick caller |
| Shipping/delivery e-mails | template and handler exist, nothing enqueues (`email-delivery.md`) | event-driven, not cron | dedupe key per order/event | Low, product decision |

Notes on `pod.quote_refresh`:
- Targets: `pod_variant_links` (not retired) x `pod_variant_destinations` (not unavailable) x markets with an **active variant price** in a pilot/open market `[open: exact market status column; `markets.offers`/gates in `20261105000100_markets.sql` and `20261108000300_pricing_gates.sql`]`.
- Reuse `refreshCountryQuotes` (pure, already halts on the first 429). Do **not** reuse `refreshVariantPodQuotes` (needs a user `Caller` and `Action.Pod.Link`). Needs a service-role selector and recorder RPC (new forward-only migration; check whether `pod_record_quote` is callable by `service_role`).
- Bound per run: few variants/countries so one handler finishes inside 15 s; leftovers are picked up by the next enqueue. On rate limit, finish the job as success with `rate_limited` in the result and retry next bucket; do not burn attempts toward `dead`.
- Key source of truth: provider API key from `pod_providers`/env via `podProviderFor` in `src/lib/erp/pod/provider-factory.server.ts`.

## 4. Endpoint design

Recommendation: **keep one `POST /api/jobs/tick`**, no per-job endpoints.
- Jobs are typed by `kind` and registered in one handler map; the scheduler only enqueues (SQL) and pings. A per-job endpoint would duplicate auth, budgets and leases, and add public attack surface.
- Already provided: secret header + constant-time compare, fail closed, leases, per-job timeout, backoff, `dead` state, dedupe keys, service-role access.
- To add:
  - Kill switch: env `JOBS_TICK_ENABLED` (off -> 200 `{skipped:true}`) plus per-kind disable list (`jobs_disabled_kinds` setting) read by the runner. Needed because dead-letter retries on a billable API (Gelato) must be stoppable without a deploy.
  - Observability: last-success per kind (a small `job_runs`/last-run table written by the runner, or a view over `jobs`), and the heartbeat alert from section 3. Summary already returned by the tick.
  - Optional Vercel adapter: accept `Authorization: Bearer` only on a separate thin route that forwards to the same function; keep the main route header-only.
  - Rotation: secret rotated on both sides at once (`ecommerce-variaveis.md`); consider accepting two values during rotation.
- Tests (Vitest, fakes, no network): extend `runner.test.ts` for kill switch and rate-limited result; new `quote-refresh-job.test.ts` (selection threshold, 429 halt, no write on provider failure, bounded batch, idempotent rerun); tick auth tests exist (`runner.test.ts`, `webhook.test.ts` reference the route); migration test like `jobs-purge-migration.test.ts` for the new SQL.
- Repo is Lovable-connected: only new forward migrations, never edit existing ones; pg_cron statements stay in the tolerant `do $$ ... exception` form used today. The `pg_net` URL and secret are environment settings (Vault), not committed.

## 5. Rollout

1. Pick host/scheduler (decision 1); set `JOBS_TICK_SECRET` (>= 32 chars) on host and scheduler; schedule the tick every minute. Verify the already-enqueued kinds drain in dev (observe `jobs` rows, no code change).
2. Add heartbeat alert and kill switch.
3. Add `pod.quote_refresh` (selector RPC + handler + tests) behind the kill switch; run in Gelato sandbox/test key only first.
4. Decide and add `pod.store_reconcile` if the gap is confirmed.
5. Document the final cadence table here and update `ecommerce-variaveis.md`.

## 6. Open owner decisions

| # | Decision | Recommendation |
|---|---|---|
| 1 | Which host serves production `/api/*` (Vercel vs Cloudflare Workers) and which plan | Confirm; scheduler should not depend on the answer (option A) |
| 2 | Who calls the tick | **Decided by the owner:** a Node service (`memoria-print-api`, sibling repo) pings `POST /api/jobs/tick` every 1 min (login codes expire in 10-15 min, so 5 min is too slow); it exposes `/health` for monitoring |
| 3 | Tick cadence | 1 min (2 min acceptable) |
| 4 | Quote refresh threshold and cadence | Renew at < 7 days left (of 30), enqueue every 6 h |
| 5 | Which variants/markets are refreshed | Only variants with an active price in pilot/open markets |
| 6 | Alert channel for `dead` jobs and stale queue | In-app notification now; add e-mail to the owner once the mail provider is live |
| 7 | Gelato rate limit and sandbox | Owner confirms limits in the Gelato portal (`gelato-integration.md` section 14) |
| 8 | Is `pod.store_reconcile` needed | Decide after reviewing real failed store operations |
