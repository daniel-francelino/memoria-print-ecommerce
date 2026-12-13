# E-commerce launch gate (EUR pilot) and load test plan

Status: **unsigned checklist**. Nothing below was executed. Every item is `open`. Sources: `ecommerce-progresso.md` (rows L11-L53), `ecommerce-decisoes-implementacao.md`. Owner column = who must act (Owner = product owner, Dev, Acct = accountant, Ops).

Owner handover and step-by-step roteiro: `ecommerce-entrega-final.md`.

## A. Launch gate checklist

### Payments / Stripe

| Item | Owner | Status | Blocking |
|---|---|---|---|
| Live Stripe restricted key (`rk_`) in prod and `APP_ENV=live` (key vs env check, L52; `livemode_mismatch` events are stored and ignored) | Owner/Ops | open | yes |
| Confirm Stripe contract in a test account: API version `2026-11-18.endive`, `checkout.session`/`refund`/`dispute` fields, `mb_way` type id (L17, L33) | Dev | open | yes |
| Refund drill (test mode): request, confirm, `charge.refunded` below ledger, refund failing after success (L20, DI-34) | Dev/Acct | open | yes |
| Dispute drill: `dispute_open`/`dispute_lost` exceptions, refund blocked per receivable; accountant decides ledger treatment (DI-32) | Acct | open | yes |
| Real gateway fee table per method/country (`fee_unknown` blocks activation, DI-23) | Owner/Acct | open | yes |
| Orphan `requested` refunds sweep not built (L22/L24 gap) | Dev | open | no |

### Webhooks and jobs

| Item | Owner | Status | Blocking |
|---|---|---|---|
| Stripe webhook endpoint `/api/webhooks/stripe`: do not enable before `gateway.sweep` runs (L21/L22) | Ops | open | yes |
| Schedule the jobs tick (`/api/jobs/tick`, header `x-jobs-tick-secret`, `JOBS_TICK_SECRET` >= 32 chars) | Ops | open | yes |
| Schedule `pod.resume` (cron `pod-resume` 10 min from L46; confirm it runs, L45) | Ops | open | yes |
| Gelato webhook authenticity mechanism `[confirmar]` and handler (not built; L51+ of the plan) | Dev | open | yes |
| Job retention/purge for `done` jobs: owner decision (L22) | Owner | open | no |

### Gelato

| Item | Owner | Status | Blocking |
|---|---|---|---|
| Sandbox pass with real keys before enabling send and webhooks (L44: paths/fields `[confirmar]`, search must include canceled orders) | Dev | open | yes |
| E1: Gelato coverage for Portugal confirmed; E1-E11 criteria met and registered (DI-1) | Owner | open | yes |
| Signed print-file URL timing (6 h) `[confirmar]` (L45) | Dev | open | no |
| Gelato invoice ingestion: nothing records `billed_cents` (L53 gap) | Dev/Owner | open | no |
| Shipment method is provisional (G8/DI-11) (L45) | Owner | open | no |

### Database and build

| Item | Owner | Status | Blocking |
|---|---|---|---|
| Apply all new migrations (through `20270123000100_ops_panels.sql`); run pre-check query in L18 header first | Dev | open | yes |
| Run `supabase/tests/L18` to `L53` on an isolated DB (none executed so far) | Dev | open | yes |
| Two-session concurrency tests: two simultaneous `pod_send_claim`, claim vs `pod_send_record`, shipment record (L45, L47) | Dev | open | yes |
| `npm run db:types` after migrations (types are manual today) | Dev | open | yes |
| Regenerate `routeTree.gen.ts` (run `npm run dev` once) (L12, L21, L36, L37) | Dev | open | yes |
| `bun install` / lockfile sync | Dev | open | no |
| `alter role anon/authenticated set statement_timeout` and test with `pg_sleep` (L11, L29) | Dev | open | yes |
| Edge/Workers rate limit per IP on quote and catalog routes (L11, L29) | Ops | open | yes |

### Environment secrets (prod, never `VITE_`)

| Item | Owner | Status | Blocking |
|---|---|---|---|
| `SUPABASE_SERVICE_ROLE_KEY`, Stripe key and webhook secret, Gelato key, `JOBS_TICK_SECRET`, `SITE_URL`, `IP_HASH_SECRET`, `CUSTOMER_CODE_SECRET` (>= 32 chars, customer account), `CUSTOMER_PASSWORD_PEPPER` (>= 32 chars, customer account passwords; missing or short disables password sign-in and set), `APP_ENV`, `GELATO_WEBHOOK_SECRET` (4B; route answers 401 without it; MUST differ per environment, because events without a livemode marker are stored as the expected environment and noted `env_unverified`) | Ops | open | yes |

### E-mail, anti-abuse, legal

| Item | Owner | Status | Blocking |
|---|---|---|---|
| Choose e-mail provider and sender domain; SPF/DKIM/DMARC; real `EmailSender` (today `email.send` fails closed, so no tracking code, waitlist confirmation or order e-mail is delivered) (L39) | Owner/Ops | open | yes |
| Turnstile/CAPTCHA on waitlist join (L35) | Owner/Dev | open | yes |
| Pages `/privacidade` (placeholder URL) and `/termos` (needs CMS page) published; legal texts reviewed by a lawyer (L35, L37, DI-5) | Owner | open | yes |
| Waitlist routes `/shop/waitlist/confirm` and `/forget` not built (L39) | Dev | open | yes |
| Personal-data retention periods per country (DI-14, L31) | Owner | open | no |
| CMS gate G1-G7 not closed; L40 skipped (DI-15) | Owner | open | no |

### Tax, invoice, finance decisions

| Item | Owner | Status | Blocking |
|---|---|---|---|
| Tax/VAT/OSS rule and DAP/DDP per market, with accountant (DI-2); whether tax/duty counts as revenue (L27) | Acct | open | yes |
| Invoice rule: manual certified issue, `invoice_required_to_release`, paid-then-cancelled order (DI-3, L41, L43) | Acct/Owner | open | yes |
| Minimum margin: global floor per currency, EUR 10.00 (`shop_margin_floors`, supersedes DI-6 25% seed; see `market-restructure.md`), rounding (DI-4) | Owner/Acct | open | yes |
| DI-7 formal approval (Sales/Payments rule changes) | Owner | open | yes |
| DI-31 formal approval (gateway refund limit "to refund"); real refunds blocked until approved | Owner | open | yes |
| D-FX (cross-currency margin) and F1 decided before `multi_currency_ready`; stays off for the EUR pilot | Owner/Acct | open | no |
| Revenue at delivery, COGS from catalog cost, refunds after delivery (L47 decisions 1-5) | Owner/Acct | open | no |
| Paid order in a market later closed: refund vs manual exception (L43) | Owner | open | no |

### Cap, pause, monitoring

| Item | Owner | Status | Blocking |
|---|---|---|---|
| Phase A migrations `20270203000100`-`400` (`shop_margin_floors`, `shop_economics_log`, `shop_margin_floor_set`, global `shop_cap_reached`, `shop_cap_usage`) are written but **not applied or executed**; apply, run SQL tests and `db:types` before any market opens | Dev/Owner | open | yes |
| Set `shop_settings`: order cap is optional, global and OFF by default (never required to open a market; 3 orders/day is a goal, not a cap; supersedes DI-12 seed 10/market/week), max per item, checkout expiry 31 min (DI-12, DI-29, DI-33); confirm values | Owner | open | yes |
| Test store pause and market pause in UI (L51); `shop.manage` / `markets.switch` assigned to roles (DI-10) | Owner | open | yes |
| Monitoring panels M3 (margin), M4 (conversion), M5 (quality, alert > 2 per 100), cost divergence (5% and 100 cents) checked with real data (L53) | Ops/Acct | open | no |
| Alert when `pod_not_found:N` attempt past 60 min needs human reconciliation (L45/L46) | Ops | open | no |
| Auto-send (L57): keep `shop_settings.pod_auto_send` OFF until a sandbox run passes; turning it on also sends paid-unsent orders of the last 14 days that pass `pod_send_gate` | Owner | open | yes |

## B. Light load test plan (NOT executed)

Rules: Stripe test mode keys and Gelato sandbox only; isolated DB or staging; never production; no real customer data.

| Scenario | Load | Target |
|---|---|---|
| Quote (`shop_quote` via server function) | 20 rps for 2 min, mixed carts of 1-20 lines | p95 < 500 ms, 0 errors; anonymous response has no internal reason codes (DI-30) |
| Begin checkout at cap (only if the optional global cap is turned on, e.g. 3) | 30 parallel begins across two markets | Never more than the cap accepted (global advisory lock `shop_cap:global`, L31); rest get `cap_reached`; no duplicate checkouts per attempt id |
| Webhook burst with duplicate events | 200 events, 50% repeated ids, signed with test secret | Each event stored once; 2xx fast (p95 < 1 s); one payment per `external_ref`; no double settle |
| `pod.resume` sweep | 100 stuck attempts, tick every 5-10 min | No createOrder before `findOrderByReference`; no duplicate Gelato order; lists capped, notification deduped |

Tooling suggestion (no dependency added to the project): k6 or autocannon run from outside the repo; Stripe CLI `stripe trigger` / `stripe events resend` for signed test events; psql with two sessions for lock tests.

Exit: results recorded in this doc; any failed target blocks the gate item "Webhooks and jobs".
