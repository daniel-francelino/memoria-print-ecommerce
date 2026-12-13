# E-commerce final handover (L64)

Owner handover. Launch checklist lives in `ecommerce-gate-lancamento.md` (not repeated here). Sources: `ecommerce-progresso.md` (L00-L63), `ecommerce-decisoes-implementacao.md`.

## 1. Status

- All lots are code/doc complete, but **no SQL was ever executed** (migrations, `supabase/tests/L18..L64.sql`).
- Actually run: full `vitest` suite (passes), eslint, prettier, `npm run check:consistency` (static SQL vs TS).
- Never run: `npm run build`, browser/E2E, SQL on a real DB, Stripe/Gelato calls, two-session concurrency tests.
- `database.types.ts` and `routeTree.gen.ts` are partly hand-edited.

## 2. Owner roteiro (in order)

| Step | Action |
|---|---|
| B-1 | `bun install` (`bun.lock` lacks `vitest`); commit the lockfile. |
| B-2 | Set secrets from `.env.example` (server only, never `VITE_`): `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `JOBS_TICK_SECRET`, `STRIPE_*` (restricted key, webhook secret), `APP_ENV` (`live` required in prod), `SITE_URL`, `IP_HASH_SECRET`, `TRACKING_CODE_SECRET`, `CUSTOMER_CODE_SECRET` (customer account codes; missing or shorter than 32 chars logs `account_code_secret_missing`/`account_code_secret_too_short` and no code is sent), `CUSTOMER_PASSWORD_PEPPER` (customer account passwords, >= 32 chars; missing or short logs `account_password_pepper_missing`/`account_password_pepper_too_short` and password sign-in/set fail generically), `GELATO_API_KEY`, `GELATO_WEBHOOK_SECRET`. All secrets >= 32 chars; `GELATO_WEBHOOK_SECRET` distinct from the others and per environment. |
| B-3 | Run `npm run dev` once to regenerate `src/routeTree.gen.ts`. Stale for: markets, `api/jobs/tick`, `api/webhooks/stripe`, `api/webhooks/gelato`, `shop/*`, nav-config, product-card. Then `npm run typecheck`. |
| B-4 | Create an **isolated** DB (`npx supabase start` / `db reset`). Never remote/prod. Run the L18 pre-check query first. Apply migrations in filename order. |
| B-5 | Run `supabase/tests/L18..L64.sql`. Many fixtures are unverified guesses: expect test fixes before real bugs. Two-session concurrency (parallel `pod_send_claim`, claim vs `pod_send_record`, shipment record, cap at begin) is **NOT covered**; do it manually with two psql sessions. |
| B-6 | `npm run db:types`. Diff generated vs manual additions, keep the generated file, re-run `npm run typecheck`, fix call sites. |
| B-7 | `npm run check:consistency` with the local DB up, to compare SQL CHECK lists against TS enums. |
| B-8 | `npm run lint`, `npm run build`, browser pass of `/shop`, checkout (Stripe test mode), `/admin` order and market screens. |
| B-9 | Gelato sandbox pass (paths/fields `[confirmar]`; search must include canceled orders) before enabling webhooks or `shop_settings.pod_auto_send`. Keep auto-send OFF until it passes. |
| B-10 | Scheduling: if `pg_cron` is available use the migration crons; else call the jobs tick (`/api/jobs/tick`, header `x-jobs-tick-secret`) every 5-10 min from an external scheduler. It must also drive the fallback sweeps `pod.resume`, `pod.events`, `pod.submit`, and `gateway.sweep`. Do not enable the Stripe webhook before `gateway.sweep` runs. |
| B-11 | Walk the launch gate checklist, then sign it. |

## 3. Decisions needed (owner / accountant / lawyer)

Block = blocks go-live.

### Payments, tax, invoice

| Decision | Lot | Block |
|---|---|---|
| Formal approval of DI-7 (Sales/Payments rule changes) | L00 | yes |
| Formal approval of DI-31 (gateway refund limit "to refund"); real refunds blocked until then | L20 | yes |
| VAT/OSS rule, DAP/DDP per market; does tax/duty count as revenue | L27 | yes |
| Invoice rule: manual certified issue, `invoice_required_to_release`, paid-then-cancelled order | L41/L43 | yes |
| Real gateway fee table per method/country (`fee_unknown` blocks activation) | L23 | yes |
| Minimum margin (25% is an inactive seed) and rounding | L27 | yes |
| Who lowers `due` on cancel (see section 4) | L43 | yes |
| Ledger treatment of lost disputes | L32 | yes |
| Revenue at delivery, COGS from catalog cost, refunds after delivery | L47 | no |

### POD / Gelato `[confirmar]`

| Decision | Lot | Block |
|---|---|---|
| Gelato coverage for Portugal and criteria E1-E11 registered | L02 | yes |
| Gelato webhook authenticity mechanism and API field/path confirmation | L56 | yes |
| Shipment method (provisional, G8/DI-11) | L45 | no |
| Print-file signed URL timing (6 h) | L45 | no |

### Returns, reprint, disputes

| Decision | Lot | Block |
|---|---|---|
| Return window per country (no default; none = no returns), who pays return shipping, reprint cost owner/cap | L61/L62 | yes |
| Dispute evidence submission (manual in Stripe dashboard today); pack PII retention/redaction | L63 | no |
| Paid order in a market later closed: refund vs manual exception | L43 | no |

### Retention LGPD/RGPD

| Decision | Lot | Block |
|---|---|---|
| Personal-data retention per country; purge job design | L31 | no |
| Job retention for `done` jobs | L22 | no |

### E-mail, anti-abuse, legal pages

| Decision | Lot | Block |
|---|---|---|
| E-mail provider, sender domain, SPF/DKIM/DMARC, real `EmailSender` (today fails closed: no tracking/order/waitlist e-mails) | L39 | yes |
| Turnstile/CAPTCHA provider for waitlist and quote | L35 | yes |
| `/privacidade` and `/termos` content, lawyer review | L35/L37 | yes |
| Edge rate limit on quote (catalog has an app-level limit since L64); `statement_timeout` for anon/authenticated | L64 | yes |

### Market and cap

| Decision | Lot | Block |
|---|---|---|
| Weekly cap (rolling 7 days, not calendar week; market-wide count), max per item, checkout expiry | L31/L51 | yes |
| Roles receiving `shop.manage` / `markets.switch` (not auto-assigned) | L51 | yes |
| Close CMS gate G1-G7 (L40) | L40 | no |

### Multi-currency

| Decision | Lot | Block |
|---|---|---|
| D-FX (cross-currency margin) and F1 before `multi_currency_ready`; stays OFF for the EUR pilot | L27/L53 | no |

## 4. Known gaps (not built)

| Gap | Impact |
|---|---|
| L40 skipped (CMS gate G1-G7 open) | Site not wired to CMS for shop |
| L53-b multi-currency screens | EUR pilot only |
| Gelato invoice ingestion | `billed_cents` never written; cost divergence panel uses catalog cost |
| `quantity_delivered` for external lines (DI-18 completion) | Delivery accounting incomplete |
| Stripe in-app dispute evidence submission | Manual in dashboard |
| Customer-opened returns | Staff-created only |
| Turnstile; waitlist `/confirm` and `/forget` routes | Abuse and consent gap |
| Retention/purge jobs; orphan `requested` refunds sweep | Data grows; manual cleanup |
| Margin excludes gateway fees and exception costs; refunded orders drop out of M3 (financial audit HIGH) | Margin overstated |
| Cancel -> refund path cannot pay out until "who lowers `due` on cancel" is decided | **Go-live blocker** |
| Return after completion can restore `due` via `orders_generate_sale` (financial audit HIGH) | Receivable may reappear; needs rule |

## 5. Transversal review summary

| Review | Result |
|---|---|
| Security | No critical findings. Open: edge rate limit on quote, Turnstile, catalog app-level rate limit and Gelato secret length (>= 32, distinct) are enforced in code since L64; real values are the owner's. Fixed: fail-closed webhooks, livemode/env check, service role isolation lint. |
| Financial | HIGH: margin excludes gateway fees/exception costs, refunded orders leave M3, due-on-cancel, restore-due after return. Payments immutable; refunds by API only. |
| Integrity | Lock-order fix in the `20270131` migration (deadlock risk); append-only triggers on events/logs (L64 added alert markers); deterministic `orderReferenceId`; idempotent webhooks. All unverified until B-5 runs. |
