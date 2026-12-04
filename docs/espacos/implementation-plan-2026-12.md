# Implementation plan, 2026-12 (autonomous window)

Status: plan, 2026-12-03. Code audited against the docs listed in section 1 (grep/read, not only docs). Nothing executed. Uncommitted work in the tree is counted as "implemented (uncommitted)".

## 0. Hard rules for every slice

- No live Stripe/Gelato call, no remote DB migration, no commit/push. Test-mode, fakes and adapters only; everything fail-closed.
- Never edit an existing migration. Redefined SQL functions start from the latest body. Next free migration after `20270202001800`: numbers reserved per slice below.
- Registries are targeted-Edit only (one hunk, no reformat): `shop-texts.ts`, `service.server.ts` (`ServiceRpc`), `query-keys.ts`, `actions.ts`, `errors.ts`, `database.types.ts`, `routeTree.gen.ts`.
- New permissions: catalog + SQL, never auto-assigned. UI: `src/components/shared/{ui,admin}` first. Code in English, store copy pt-PT (+ en, es), ERP copy pt-BR, no code comments.
- Done = `npm run typecheck`, `lint`, `check:consistency` (SQL/TS), `format:check`, vitest for touched modules. Report what actually ran. Known old tsc error: `disputes.test.ts:56`.
- Critical-zone slices (CLAUDE.md section 4) need `code-reviewer` plus the listed specialists before "done".

## 1. Status matrix

Legend: IMPL = implemented, PART = partial, NONE = not started, EXT = blocked by owner/external. "Unexecuted" = SQL/browser never run.

| Doc / feature | State | Evidence (verified in code) |
|---|---|---|
| gelato-integration: `PodProvider`, Gelato adapter, fake, link/files/readiness | IMPL (unexecuted) | `src/lib/shared/pod/{provider.ts,gelato,fake}`, `src/lib/erp/pod/*` |
| gelato: send, gate, state machine, resend, cancel, reprint, returns, resume job | IMPL (unexecuted) | `erp/pod/{send,resend,cancel,send-sweep,submit}.ts`, `reprint/`, `returns/` |
| gelato: webhook inbox, shared-secret verifier, status map, drain job | IMPL (unexecuted) | `src/routes/api/webhooks/gelato.ts`, `erp/pod/webhook/*` |
| gelato: draft lifecycle, `pod.confirm`, per-address shipping quotes, availability feed | NONE, EXT (open API facts) | no `pod_variant_availability`, `shop_shipping_quotes`, `pod_draft_confirm`, `region-availability` anywhere; `actions.ts` Pod has no Confirm |
| gelato: cost reconciliation / invoice ingestion (`billed_cents`) | EXT (no invoice API found) | review M6; never written |
| gelato review B1 (search filter may be ignored, false "none" -> duplicate order) | OPEN, fixable in code | `gelato-provider.server.ts:148` still sends `orderReferenceIds` |
| gelato review H1 (quote path v3) | OPEN, fixable in code (SPEC says v4) | `shared/pod/gelato/endpoints.ts:4` = `/v3/orders:quote` |
| gelato review H2 (quote recipient partial), H4 (split orders), M1 (status vocab), M4 (file type) | OPEN, EXT to confirm; defensive code possible | `mapping.ts`, `findOrderByReference` throws on >1 match |
| gelato review H3 (webhook body drives state/revenue, no `getOrder` confirm) | OPEN, fixable in code | no `getOrder` in `erp/pod/webhook/*` |
| email-delivery: `EmailSender` interface, templates (pt-PT, pt-BR, en), jobs, dedupe, scrub | IMPL | `shared/email/{types,sender,templates}.ts`, `shared/jobs/email-send.ts` |
| email: real provider sender, from-address, html/headers/kind, permanent vs retryable errors, `providerMessageId` | NONE (provider not chosen) | `handlers.ts:125` wires `createNotConfiguredEmailSender` only; `EmailMessage` = to/subject/text/idempotencyKey |
| email: bounce/complaint webhook, suppression table, List-Unsubscribe, Supabase Auth SMTP | NONE | `src/routes/api` has only `jobs/tick`, `webhooks/{gelato,stripe}` |
| shop-content-i18n (US-01..US-11) | NONE | no `p_language` in shop RPCs; query keys `[ShopCatalog, marketId, page]` carry no language; `endpoints` product name pt only |
| storefront-analytics | NONE | `recordFunnelEvent` defined (`waitlist.functions.ts:90`) with no caller; no consent banner; no aggregate table |
| gate-lancamento: orphan `requested` refund sweep | IMPL (doc stale) | `REFUND_ORPHANS_JOB_KIND`, `sweepRefundOrphans`, `handlers.ts:56,128` |
| gate: waitlist `/confirm` and `/forget` pages | NONE (server fns exist) | `confirmWaitlist`, `forgetWaitlist`, `ServiceRpc.ShopWaitlist{Confirm,Forget}`; no route under `src/routes/(site)` |
| gate: Turnstile/CAPTCHA | NONE, EXT (provider/keys) | no verifier code |
| gate: job retention purge for `done` jobs | NONE | no `jobs_purge`/`jobs_prune` in migrations or src |
| gate: SQL run, `db:types`, routeTree, Stripe/Gelato sandbox, secrets, cron, tax, margin, caps, roles | EXT (owner/ops) | `ecommerce-entrega-final.md` roteiro B-1..B-11 |
| ecommerce-roadmap / ecommerce-gelato-pagamentos | Historical proposals; delivered scope tracked in `ecommerce-entrega-final.md` | no new work beyond rows above |
| newsletter (P6) | IMPL (uncommitted, migration `20270202001600` unapplied) | `lib/site/newsletter/*`, routes `newsletter.confirm/unsubscribe`, admin `site/newsletter.tsx` |
| newsletter: home CMS block present on published sites | NONE for data | block type exists (`shared/content/blocks.ts:303`); only dev seed `002b_home_storefront.sql` mentions it |
| support-tickets (P10) | IMPL (uncommitted, migrations unapplied) | `routes/(site)/_store/account/_auth/support.*`, `site/support/*`, `20270202001700/1800` |
| support: assign select (SQL `support_admin_assignees`) | NONE | `support-ticket-panel.tsx` AssignBox only take/release self (`assignSupportTicket`) |
| support: sweeper for orphaned (never attached) uploads | NONE | `support_attachment_purge` + `purgeSupportAttachments` cover erase only; `support_admin_unattached_paths` is used for staff discard only |
| support: closed-ticket retention | EXT (lawyer) | `support-tickets.md` retention risk |
| customer-area P0-P6, P9 | IMPL (uncommitted, unapplied) | `customer-area-roadmap.md` section 5 |
| customer-area P5b (in-account art approval) | EXT (D9) | no code |
| customer-area P7 invoices | NONE | `shop_invoices` + `Action.Shop.Invoice` exist ERP side (`20270112000100`); no account function/UI |
| customer-area P8 customer cancellation | NONE | no customer cancel SQL/server action; staff path `erp/pod/cancel.ts` (`runPodCancelRefund`), `refunds/execute.ts` exist |
| customer-area-review S1-S11 | IMPL in working tree, no browser pass | sidebar badge label constant, `WRAP_CLASS` in `account-shell.tsx`, favorites remove, newsletter `newsletterSourceLabel`, Links; browser/360 px check pending |
| customer-area-review S12 terminology ("sacola", pedido/encomenda) | NONE, needs PO answer | `shop-texts.ts:719-726` still "sacola" |
| Quick win: `/privacidade` 404 (`NEWSLETTER_POLICY_URL`, `WAITLIST_POLICY_URL`) | OPEN | `newsletter-consent.ts:4`, `waitlist-types.ts:15`; no such route/page (catch-all `$.tsx` serves CMS pages only) |
| Quick win: terms/privacy links in sign-up notice | OPEN | not present in sign-up notice copy |

## 2. Work slices (buildable now)

Slice = about 35 developer tool turns. Effort S/M/L. "Own" = files only that slice edits. "Shared" = targeted Edit only. Reviewers: SEC security-analyst, FIN financial-auditor, INT ecommerce-integrations, DIA data-integrity-auditor, TD test-designer (plan before code). CR code-reviewer always.

### Wave 1

| ID | Slice | Scope | Own files | Shared | Migr. | Deps | Acceptance | Critical | Reviewers | Eff. |
|---|---|---|---|---|---|---|---|---|---|---|
| S1 | Legal links, waitlist pages, seeds | New `src/lib/shared/legal-paths.ts` (`/privacidade`, `/termos`); `NEWSLETTER_POLICY_URL`/`WAITLIST_POLICY_URL` derive from it; sign-up notice links to terms + privacy (`Link`); route pages for waitlist confirm/forget calling `confirmWaitlist`/`forgetWaitlist` (paths = `WAITLIST_CONFIRM_PATH`/`WAITLIST_FORGET_PATH`), neutral outcomes, noindex; dev seed: placeholder CMS pages `privacidade`/`termos` (clearly marked "draft, lawyer text pending") and newsletter block on home in `supabase/seeders/dev`; fix `disputes.test.ts:56` tsc error | `legal-paths.ts`, `newsletter-consent.ts`, `waitlist-types.ts`, `components/site/shop/account/newsletter-consent-field.tsx`, sign-up route, new `routes/(site)/_store/waitlist.*.tsx`, `supabase/seeders/dev/*`, `disputes.test.ts` | `shop-texts.ts` (pt/en/es), `routeTree.gen.ts` | none | none | Links resolve in dev seed; in prod stays owner CMS task; confirm/forget idempotent, no PII echoed; typecheck clean (old error gone) | Customer data (waitlist) | SEC | S |
| S2 | Gelato adapter hardening (no live calls) | B1: `findOrderByReference` returns tri-state (`found`, `none_confirmed`, `inconclusive`); only `getOrder` by known id or exact reference match with verified filter may yield `none_confirmed`; resend/resume/`pod_resend_prepare` treat `inconclusive` as unknown (stay blocked, manual). H1: v4 quote path + `files` mapping behind `[confirmar]` constant; H2: full recipient builder; H4: >1 match -> typed `multiple_orders` exception instead of throw loop; contract tests with recorded-style fixtures (filter ignored, two orders, canceled/draft) and fake provider parity | `shared/pod/{provider,types,errors}.ts`, `shared/pod/gelato/*`, `shared/pod/fake/*`, `erp/pod/{resend,send-sweep,submit,send}.ts` + their tests | none | none (status-map rows go to S4) | TD plan first | Tests: filter ignored never yields none; timeout then reference found = one order; 429 stops batch; fake and Gelato adapters satisfy same contract; no behavior change when `GELATO_API_KEY` unset (fails closed) | Gelato send (critical) | INT, DIA, TD, CR | L |
| S3 | Email adapter core | Extend contract: `kind`, `html?`, `headers?`, `replyTo?`; `send` returns `{providerMessageId}`; `EmailPermanentError` vs retryable; `createEmailSender(readEnv)` factory selecting by `EMAIL_PROVIDER` (`none` default, `log` dev-only, one generic HTTP adapter skeleton `http` with documented request builder and no credentials committed); `log` refuses when `APP_ENV=live`; log lines carry template + masked domain only; handler maps permanent errors to non-retryable; idempotency key forwarded; from-address per kind via env, missing = defer (today's behavior); wire single point `handlers.ts:125` | `shared/email/{types,sender,factory,http-sender}.ts`, `shared/jobs/email-send.ts` + tests | `handlers.ts` (1 hunk), `.env.example` (names only) | none | none | TD plan first | Unconfigured = defer 1 h, nothing lost; `log` never in live; permanent error goes dead at once; tests: unconfigured defers, expired code not sent, retry same key, no recipient/code in logs | Customer data | SEC, TD, CR | M |

TD (not a developer slot) runs in Wave 1 beside the above: test plans for S2, S3 and for P8 (S5) as `docs/auditorias/*-test-plan.md`.

### Wave 2

| ID | Slice | Scope | Own files | Shared | Migr. | Deps | Acceptance | Critical | Reviewers | Eff. |
|---|---|---|---|---|---|---|---|---|---|---|
| S4 | Gelato webhook confirm + status vocab | H3: for `shipped/delivered/canceled/failed` call `getOrder(external_id)` (via provider interface, fake in tests) before applying; mismatch or inconclusive -> event stays pending, alert, no state change; M1: add map rows `on_hold`, `in_production`, `draft`, `uploading` (`confirmed=false`), `on_hold` opens exception; keep secret header verifier; header name documented | `erp/pod/webhook/*`, `erp/pod/events*.ts`, `shared/pod/types.ts` (status enum) | `service.server.ts` only if a new RPC | `20270202002400` | S2 | Forged `delivered` with real order `printed` is not applied; duplicate/out-of-order/unknown status/unknown event safe; check:consistency green | Gelato webhook (critical) | INT, SEC, DIA, CR | M |
| S5 | Customer cancel P8 (safe boundary) + settings plumbing | Migration: `shop_settings.customer_cancel_enabled` and `customer_invoices_enabled` (both default false) and allowlist keys in `shop_settings_set` (redefine from `20270202000250`); function `shop_customer_cancel_prepare` (owner by verified e-mail, paid, no `pod_orders` row past `pending`, no dispute/refund pending, idempotent by order+version); server action `cancelAccountOrder`: re-checks setting server-side, calls prepare then existing refund flow (`executeGatewayRefund`/`runPodCancelRefund` via `PaymentGateway`, test-mode only), order log event; UI button on account order detail hidden unless setting on AND server says eligible; neutral text when not | `lib/site/shop/account/account-cancel*.ts`, `components/site/shop/account/order-cancel.tsx`, SQL | `order-detail.tsx` (1 hunk), `shop-texts.ts`, `service.server.ts`, `query-keys.ts`, `errors.ts` | `20270202001900` (settings), `20270202002000` (cancel) | TD plan (wave 1) | Setting OFF: no UI, action returns `not_found`-neutral; impossible after send; double click = one refund; payments untouched; foreign order not found; fake gateway tests for each case | Refund + Gelato send (critical) | FIN, INT, DIA, TD, CR | L |
| S6 | Email events, suppression, webhook route | Table `email_events` (unique provider event id, stored before processing), `email_suppressions` (normalized address, reason, source event), SQL functions via `ServiceRpc`; route `/api/email/webhook` with `EmailWebhookVerifier` interface selected by `EMAIL_PROVIDER` (no provider = 503/fail closed); handler checks suppression before send (skip + scrub + reason log; marketing and transactional rules from `email-delivery.md` 4.4); fake verifier tests | `src/routes/api/email/webhook.ts`, `shared/jobs/email-{webhook,suppression}.ts`, SQL | `service.server.ts`, `shared/jobs/email-send.ts` (1 hunk) | `20270202002300` | S3 | Bad signature rejected on raw body; duplicate = 2xx no effect; out-of-order safe; suppressed recipient skipped, code mails not retried | Customer data | SEC, DIA, TD, CR | L |

### Wave 3

| ID | Slice | Scope | Own files | Shared | Migr. | Deps | Acceptance | Critical | Reviewers | Eff. |
|---|---|---|---|---|---|---|---|---|---|---|
| S7 | Customer invoices P7 (plumbing, OFF) | Account-scoped SQL function listing active (non-void) `shop_invoices` for own order (credit notes labelled by kind), short-lived signed link to the attached PDF via existing storage provider; server fns + UI section on order detail rendered only when `customer_invoices_enabled`; no tax text, no invented document names | `lib/site/shop/account/account-invoices*.ts`, `components/site/shop/account/order-invoices.tsx`, SQL | `order-detail.tsx` (1 hunk, after S5), `shop-texts.ts`, `service.server.ts`, `query-keys.ts` | `20270202002100` | S5 (settings) | Setting OFF = nothing shown or returned; voided hidden; no internal attachments; link expires; foreign order not found | Tax + customer data | FIN, SEC, DIA, CR | M |
| S8 | Jobs retention + support loose ends | `jobs` purge handler (done > 30 d, dead > 90 d) wired in `shop.purge` path; `support_admin_assignees` SQL function (holders of `support.reply`, id + display name only) and assign select in AssignBox; sweeper for uploads never attached after 24 h (pending-upload registry or storage listing, dev decides from `support-storage.server.ts`), run in the same tick as `purgeSupportAttachments`; fail closed when storage unconfigured | `shared/jobs/*purge*`, `lib/site/support/support-admin*.ts`, `components/site/support/support-ticket-panel.tsx`, `lib/site/shop/support/support-storage*` | `handlers.ts` (1 hunk), `service.server.ts`, `support-texts.ts`, `query-keys.ts` | `20270202002200` (assignees + upload registry), `20270202003000` (jobs purge) | none | Purge never touches pending/running; assign list only for authorized staff, no e-mails; orphan delete only for objects older than 24 h and not attached; tests with fakes | Customer data | SEC, DIA, CR | M |
| S9 | Analytics MVP (aggregate only) | Per D8: daily aggregate counters (market, step, day, bot=false) written best-effort from server functions after success (add to bag, checkout begin, paid via existing settle outcome read, never from thanks page); fix `ops_panel_conversion` denominator (H1) by redefining from latest; ERP report page under shop area gated by `shop.view`; purge at 13 months in `shop.purge`; no cookie, IP, visitor id | `lib/erp/analytics/*`, ERP route + components, SQL | `cart.functions.ts`, `checkout.functions.ts` (1 hunk each, after-success only), `service.server.ts`, `query-keys.ts`, `ops-panels*` | `20270202002800` | none | Money truth unchanged (no write inside settle/checkout SQL); failures swallowed; no personal data columns; check:consistency green | Touches checkout call sites | INT, FIN, SEC, CR | M |

### Wave 4 (stretch; start only if waves 1-3 finished and reviewed)

| ID | Slice | Scope | Own files | Shared | Migr. | Deps | Acceptance | Critical | Reviewers | Eff. |
|---|---|---|---|---|---|---|---|---|---|---|
| S10 | i18n data and read path (US-01, 02, 04, 05, 06, 07) | Overrides: `collections.name` per language (80), product long description per language (2000), attribute/option labels table (RLS select `site.view`, writes by RPC `has_action('site.catalog')`, `version`); `shop_catalog`/`shop_product`/search take validated `p_language` (fallback language -> pt -> ERP); language in server cache keys and TanStack keys; order lines keep pt names | SQL, `catalog-queries.ts`, `catalog.functions.ts`, `catalog-types.ts`, `catalog-search.ts` | `query-keys.ts`, `service.server.ts` | `20270202002600` (data), `20270202002700` (RPC redefinitions) | none; must precede S12 | Two languages in sequence never leak; empty override renders ERP value; price/stock/currency output identical (regression test) | Checkout names (critical) | INT, DIA, CR | L |
| S11 | i18n CMS UI + copy (US-03, 08, 09) | `TranslatableField` on product/collection screens, labels screen under `routes/admin/_app/(cms)/site/catalog/`; checkout shipping label and header/footer aria from `shop-texts.ts` (not `"Frete"`); WhatsApp as support-only on public blocks; docs `AGENTS.md`/`.claude/CLAUDE.md` pt-PT store register | `routes/admin/_app/(cms)/site/catalog/*`, `components/site/render/{blocks,layouts}.tsx`, `lib/shared/content/blocks.ts` | `shop-texts.ts`, `checkout.ts` (label hunk only), `.claude/CLAUDE.md`, `AGENTS.md` | none | S10 | Editors save en/es with version lock; publish check lists untranslated; Stripe shipping label from checkout language | Checkout label (critical) | INT, CR | M |
| S12 | Local DB verification (conditional) | Only if local Supabase (Docker) runs and URL is localhost: apply all migrations to the isolated DB, run `supabase/tests/L18..`, `db:types`, `check:consistency` with DB up, record failures in a doc; never remote; if `supabase status` shows a remote project, stop | docs only + fixes by new migrations | `database.types.ts` (regenerated) | none | all earlier SQL | Failures listed with fixes proposed; no edit to old migrations | Data integrity | DIA, CR | M |
| S13 | Gelato availability (adapter-gated) | `checkAvailability` capability in interface, fake, Gelato (behind capability flag, `[confirmar]`); `pod_variant_availability`, job `pod.availability`, `item_unavailable` in catalog/quote with `availability_unknown_policy` default `allow`; no live call | `shared/pod/*`, `erp/pod/availability*`, SQL | `shop_catalog` redefinition (after S10) | `20270202002900` | S10, S2 | Unknown never blocks by default; fake tests; money logic unchanged | Quote/checkout (critical) | INT, DIA, FIN, CR | L |
| S14 | Terminology pass S12 (conditional) | Apply PO answer to Q5 across `shop-texts.ts` pt/en/es | `shop-texts.ts` only | n/a | none | PO answer | One term per concept in nav, headings, buttons | none | CR | S |

## 3. Waves and ownership

| Wave | Devs (parallel) | Conflict check | Exit |
|---|---|---|---|
| 1 | S1, S2, S3 (+ TD plans) | S1 site/legal+seeds; S2 `shared/pod`+`erp/pod`; S3 `shared/email`+jobs. Shared registries targeted only | review + validation per slice |
| 2 | S4, S5, S6 | S4 `erp/pod/webhook`; S5 account cancel + settings SQL; S6 email webhook/SQL. S5 owns `shop_settings_set` redefinition | critical reviews done |
| 3 | S7, S8, S9 | S7 account invoices; S8 jobs/support; S9 analytics. `order-detail.tsx` touched by S5 then S7 (serial, Wave 2 then 3) | reviews done |
| 4 | S10, S12, then S11, S13, S14 | S10 precedes S13 and S11 (both depend on shop RPC and catalog types) | stretch |

Next free migration numbers reserved (apply order = number): 001900 S5 settings, 002000 S5 cancel, 002100 S7, 002200 S8 support, 002300 S6, 002400 S4, 002600 S10 data, 002700 S10 RPC, 002800 S9, 002900 S13, 003000 S8 jobs. (Prefix all with `20270202`.) 002500 is spare. Unused numbers stay unused.

## 4. Decisions taken autonomously (to confirm)

| # | Decision | Basis |
|---|---|---|
| A1 | E-mail default stays defer/fail-closed (job waits, nothing lost). `EMAIL_PROVIDER=log` is dev-only and refused when `APP_ENV=live`. No silent no-op that marks jobs done | `email-delivery.md` 1, 4 |
| A2 | No provider chosen, no credentials: adapter interface and generic skeleton only. Recommended later: Resend for transactional (EU region caveat), separate marketing stream | `email-delivery.md` 3 |
| A3 | `customer_invoices_enabled` and `customer_cancel_enabled` default false; built as plumbing only | Owner acceptance, roadmap P7/P8 |
| A4 | P8 enabling needs: Gelato send live, refund drill passed, DI-31 and "who lowers due on cancel" decided. Until then button hidden | `ecommerce-entrega-final.md` 3-4 |
| A5 | Newsletter home block: dev seed and owner CMS checklist only; no production content migration | Avoids rewriting published sites |
| A6 | `/privacidade`, `/termos` are owner-authored CMS pages; devs centralize paths and write no legal text | DI-5 |
| A7 | shop-content-i18n decisions 1-7 as recommended: live reads; fallback language -> pt -> ERP; pt names in order lines; UI chrome stays in code; visitor picks among market locales; ERP is pt source with CMS pt override; en-GB and es-ES | `shop-content-i18n.md` 6 |
| A8 | Analytics: option C+A; aggregate server-side counters only, no cookie/IP/visitor id, reuse `shop.view`, ERP report in pt-BR, retention 13 months, consent banner and client events deferred | `storefront-analytics.md` 8, 11 |
| A9 | Job retention: `done` 30 days, `dead` 90 days | Gate item L22 |
| A10 | E-mail events retention 90 days; suppression kept until the person asks to be forgotten (lawyer to confirm) | `email-delivery.md` 5.8 |
| A11 | Orphan support upload threshold 24 h | support doc |
| A12 | Gelato: fix to SPEC (v4 quote, no "none" from an unverified search filter) under `[confirmar]` flags; draft lifecycle, per-address shipping and cost reconciliation not built until OPEN facts are answered | `gelato-integration-review.md` |
| A13 | Closed-ticket retention: keep owner's "no limit" in code; recommend 24 months, attachments 90 days, when lawyer answers | `support-tickets.md` |
| A14 | Role grants for `newsletter.*`, `support.*`, `shop.invoice`: not assigned by code | CLAUDE.md |

## 5. Blocked by owner or external (recommended decision)

| Item | Blocker | Recommended decision |
|---|---|---|
| Gelato API facts (search filter, quote tax/validity, statuses, webhook auth/event id, file type, draft billing) | Official docs 403 to automation; owner reads them | Owner ticks `gelato-integration.md` section 14; devs then flip `[confirmar]` constants |
| Gelato sandbox pass, send enable, `pod_auto_send` | No sandbox; real keys | Use draft/quote only; keep auto-send OFF until pass |
| Gelato coverage Portugal (E1-E11), shipment method | Owner | Pilot PT/EUR only |
| Real e-mail provider, domain, SPF/DKIM/DMARC, tick cadence | Owner/Ops | Resend transactional; `mail.` and `news.` subdomains; tick every 1-2 min |
| Turnstile on waitlist/quote | Provider keys | Cloudflare Turnstile; build verifier after keys exist |
| Live Stripe key, webhook secret, fee table, DI-7, DI-31 | Owner/Acct | Test mode only meanwhile |
| Tax/VAT/OSS, invoice rule, margin minimum, "who lowers due on cancel", revenue at delivery | Accountant | No rule invented; P7 and P8 stay OFF |
| Return window, reprint cost owner | Owner | None by default (no returns) |
| Retention (personal data, closed tickets, e-mail events), consent texts, lawyer review | Lawyer | 24 months tickets, 90 days attachments |
| P5b in-account art approval (D9) | Owner | Stay link-only to `/o/$token` |
| Gelato invoice ingestion, `quantity_delivered` external lines | No API / accountant | Defer |
| Apply migrations remote, `db:types`, routeTree regen, secrets, cron, rate limit at edge, statement_timeout | Owner/Ops | Roteiro B-1..B-11 |
| Consent banner, client analytics events (D21) | Owner/jurist | Phase B after decision |
| Role assignment for new actions | Owner | After first browser pass |

## 6. Questions for the product-owner agent

| # | Question | Needed by |
|---|---|---|
| Q1 | When `/privacidade` or `/termos` is not published, hide the consent link or show it? (dev seed shows placeholder) | S1 |
| Q2 | Waitlist confirm/forget pages: copy tone, where the CTA leads (home or catalog), what is shown for expired/used tokens | S1 |
| Q3 | P8: which order states are cancellable (paid, not yet sent only?), full refund only, custom/personalized orders excluded, customer notification e-mail wanted? | S5 |
| Q4 | P7: label wording for invoice and credit note (no tax terms), shown on detail only or list too | S7 |
| Q5 | Terminology: "encomenda" vs "pedido"; "Suporte" vs "Apoio"; "sacola" vs "cesto"/"saco" in pt-PT | S14 |
| Q6 | E-mail sender display name and reply-to; send pt-BR template only to pt-BR customers? | S3 |
| Q7 | Analytics: which steps count (add to bag, checkout begin, paid, abandoned) and report placement | S9 |
| Q8 | Admin assign list: all staff with `support.reply` or only a configured group; separate assign permission (design review Q8)? | S8 |
| Q9 | i18n: show "untranslated" badges in the CMS; do collection slugs stay language-independent | S10, S11 |
| Q10 | Newsletter block seed: position on home and default copy | S1 |
| Q11 | Account nav model, reorder per row vs detail, favorites unavailable items (design review Q1, Q4, Q5) now applied: confirm or revert | review follow-up |
| Q12 | Which market locales are active for en/es (EU only?) | S10 |

## 7. Quick wins (design reviews)

| Win | Slice | Note |
|---|---|---|
| `/privacidade` 404 via `NEWSLETTER_POLICY_URL` and `WAITLIST_POLICY_URL` | S1 | Single constant; page itself is an owner CMS task |
| Terms and privacy links in the sign-up notice | S1 | `Link`, pt/en/es texts |
| Waitlist confirm/forget routes | S1 | Server functions already exist |
| `disputes.test.ts:56` tsc error | S1 | Only remaining tsc error |
| Support assign select and orphan uploads | S8 | Listed in review open items |
| Design review S1-S11 are in the working tree | none | Needs a 360/768/1280 px browser pass (`design-review`), not code |

## 8. PO decisions (Q1-Q12)

Taken by the product-owner agent on 2026-12-03 while the owner is away. Implementable now; `CONFIRM` means the owner (or lawyer/accountant) must ratify later. No legal text, tax rule, price or credential is invented.

| # | Decision | Rationale | Confirm |
|---|---|---|---|
| Q1 | Always show the consent links, pointing to the single path constants. If the page is not published, the link still renders (404 is an owner CMS task, tracked in the launch checklist); never hide consent info. Dev seed placeholder stays dev-only. | Consent must be reachable; hiding it is worse than a temporary 404, and the launch gate blocks go-live until pages exist (A6). | CONFIRM (owner publishes pages before launch) |
| Q2 | Calm, brand tone (evoke, connect, invite): confirm = "Está na lista. Avisamos assim que estiver disponível." Forget = "Removemos o seu e-mail. A porta fica aberta." Primary CTA leads to the catalog; secondary link to home. Expired/used/invalid token: one neutral message ("Esta ligação já foi usada ou expirou.") with a way to sign up again; never reveal whether an e-mail exists. Texts in pt-PT, en, es. | Whole site is the store; the catalog is the natural next step; neutral token errors avoid enumeration. | CONFIRM (final wording) |
| Q3 | Cancellable only if: paid, not yet sent to the provider, no production started, not custom/personalized. Full refund only, via gateway, recorded, `payments` untouched. Custom orders excluded (handled by support ticket). Customer gets a notification e-mail (plain, neutral). Feature stays OFF (`customer_cancel_enabled=false`) until A4 conditions are met. | Matches P8 acceptance (impossible after send, idempotent); partial refunds and custom cases carry cost/margin risk. | CONFIRM (window, who lowers due on cancel, accountant) |
| Q4 | Labels: "Documento" for invoice and "Nota de crédito" for credit note; no tax terms (no "fatura certificada", no IVA wording). Shown on order detail only, not in the list. Section hidden until the accountant confirms which document the buyer receives. | P7 blocker (owner 6); detail-only keeps the list light and avoids implying fiscal validity. | CONFIRM (accountant: document name and legal status) |
| Q5 | Owner choices stand: "encomenda" for orders (not "pedido"), "Suporte" in nav (not "Apoio"), "Fale connosco" for the contact action, "Apagar conta" for erasure. "Sacola" stays unchanged (S14 is a no-op for it; do not mass-rename). | Explicit owner choices already made; bag term not yet decided. | CONFIRM ("sacola" vs "cesto"/"saco" is the owner's call; revisit only if the owner changes it) |
| Q6 | Display name "Memoria Print"; reply-to is the support mailbox (confirmed support address once the owner provides it, constant/env, no hard-coded address). Send each customer the template of their stored language; pt-BR is used only for customers whose language is pt-BR, otherwise pt-PT. Marketing on a separate sender/stream from transactional. | Brand consistency, replies reach the ticket system, language follows the customer. | CONFIRM (mailbox address, domain, provider) |
| Q7 | Count aggregate steps only: product view, add to bag, checkout begin, paid; "abandoned" is derived (checkout begin without paid) and not tracked separately. No cookie/IP/visitor id (A8). Report lives in the ERP (pt-BR) under the existing reports area, read-only. | Option C+A already chosen; derived metrics avoid extra tracking and consent needs. | CONFIRM (report location when ERP menu is reviewed) |
| Q8 | Assign list: all staff holding `support.reply`, via a SQL function (no direct profile reads). Keep assign and internal notes under `Support.Reply`, reopen under `Support.Close`; no new permissions now. Revisit if staff roles split. | Smallest change; the team is small; new actions would force role-grant decisions (A14). | No |
| Q9 | Show an "untranslated" badge in the CMS (informational, never blocking). Collection slugs stay language-independent (one slug, translated titles), so links and SEO stay stable. | Helps editors without forcing work; fallback chain (A7) keeps the site complete. | CONFIRM (SEO per-language slugs may be revisited with `seo-specialist`) |
| Q10 | Newsletter block on home: placed after the main collections/story sections, above the footer. Default copy (pt-PT, invite tone): title "Fique por perto", text "Novas séries e histórias, só quando houver algo a contar.", button "Subscrever". Double opt-in notice with links to privacy/terms. Dev seed and owner CMS checklist only (A5). | Evokes rather than sells, avoids "compre/promoção/exclusivo"; a footer-adjacent slot does not compete with add-to-bag. | CONFIRM (final copy) |
| Q11 | Confirm what was applied: Moradas as a Definições item (main nav is Encomendas, Favoritos, Suporte, Definições; Sair kept but separated from links); reorder on order detail and kept on rows only if it fits at 360 px, otherwise detail only; favorites page allows removal and shows unavailable items (marked, removable). Account home stays the order list. | Matches design review recommendations and the minimal-surface principle; guest checkout untouched. | CONFIRM (after the 360/768/1280 px browser pass) |
| Q12 | Active en/es locales: EU markets only for the pilot, en-GB and es-ES (A7), pt-PT as source; market is open only where Gelato coverage and the owner's market list allow (pilot PT/EUR). Locale picker lists only the active market locales. | Pilot is PT/EUR; en/es copy is owner decision 10 after first market opens. | CONFIRM (market list, tax/shipping per market) |
