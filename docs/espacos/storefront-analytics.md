# Storefront analytics

Status (2026-12-10): aggregate funnel (S9/S9b), render counters (section 17), visitor country (section 20) and city with drill-down (section 21) are applied in production (migrations `20270202002800`, `20270204000100/200`, `20270205000100/200/300/400/500`). In production `analytics_render_enabled` and `analytics_city_enabled` are both TRUE (verified read-only 2026-12-10). The jurist answers (Q3, 21.9) are still pending, so counting is live ahead of the legal gate: see section 22. Account gate counters (section 22) are implemented locally, not applied in production. Consent banner and browser events are planned in `storefront-consent-banner.md`. MVP scope and decisions (sections 10, 11, 15) decided by the product owner under owner delegation; owner to confirm · Owner: product owner · Date: 2026-12-06 (updated 2026-12-10)
Labels: **[E]** evidence in repo (file path), **[H]** hypothesis to verify, **[D]** owner/legal decision.

## Implemented: aggregate funnel (S9/S9b)

Migration `20270202002800_shop_analytics.sql` (applied in production; its header saying "not executed" is stale), ERP panel `ShopFunnelPanel` and `ops_panel_conversion`. Since then, also applied in production and live: server render counters and the Analytics ERP page (section 17, `20270204000100/200`), visitor country and add-to-bag by country (section 20, `20270205000100/200`), city with country drill-down (section 21, `20270205000300` to `500`, hardening in 21.12). Both switches (`analytics_render_enabled`, `analytics_city_enabled`) are TRUE in production.

| Step | Source | How |
|---|---|---|
| Add to bag | Counter `shop_analytics_daily` | Server, after a successful cart add, product id from the server cart. Written through `runInBackground` (`cart.functions.ts`, `addToCart`), never awaited, so the response is not delayed (the old 300 ms await is gone; the 300 ms is now only the write budget inside the background task). Failure swallowed. Counts events (repeat adds count again). Counts exist only from the first day the counter ran; the panel shows "Contagem de adições à sacola desde <data>" |
| Checkout started | Derived from `shop_checkouts` | Checkouts created in the window, by market country |
| Paid | Derived from `shop_checkouts` | The same checkouts whose state is `paid` now (a cohort: numerator is a subset of the denominator, so paid is never above started). A checkout paid after the window end still counts; `review` is not counted as paid |
| Abandoned | Derived | Started minus paid. Includes checkouts still awaiting payment (until the session expires) |
| Account gate | Counters `account_gate_seen` and `account_gate_done` in `shop_analytics_daily` | Guest sent from checkout to sign-in, and sign-in from that gate reaching checkout. Background, aggregate, no consent (section 22). Local only until applied |
| Product view | Not counted from the client | Client event needs consent (D21). MVP counts product renders on the server instead (section 10, A5). The `product_view` counter stays 0 and is not used |

- No analytics call runs on the Stripe webhook or on the checkout path. Payment truth is untouched.
- Window: whole UTC days, today included, for every number (funnel: last 30 days; conversion panel: p_days). Same boundary for numerator and denominator.
- Paid uses the checkout creation date (cohort), not the payment date. `shop_checkouts.paid_at` exists but a payment date cohort would mix populations.
- A started checkout is an attempt, not a person: one visitor can start several.
- History: `shop_checkouts` are never deleted (delete trigger; `checkout_retention_days` is a setting with no job using it today), so started and paid have the full history. If a retention job is added later, it limits this range. Counters keep 13 months and the report range is limited to the same 13 months.
- Data quality: if paid is above started the panels show a visible flag (it cannot happen with the cohort query, so it signals a bug).
- Not done: consent banner, client events and visitor counts (planned in `storefront-consent-banner.md`). Sources, product and collection renders, country and city are done (sections 17, 20, 21).

## 1. Problem and value

The owner cannot see who visits the store, where they come from, where they leave the funnel, or how much traffic is bots. Value: decide on pages, markets, prints and SEO/GEO work with data, without tracking people who did not consent.

## 2. Current state

| Item | State | Evidence |
|---|---|---|
| Third-party analytics, pixels, tag manager | None in root shell | [E] `src/routes/__root.tsx` (only fonts, CSS, meta) |
| Cookie / consent banner | None | [E] no component found; D21 pending |
| Visitor cookie `mp_visitor` | First-party, 180 days, written only after waitlist consent | [E] `src/lib/site/shop/cart-cookie.ts:51-68`, `waitlist.ts` (`runGiveConsent`) |
| Funnel table `shop_funnel_events` | 3 events (`market_selected`, `closed_country_seen`, `waitlist_joined`), hashed visitor id, no IP, stored only with consent, 180 days | [E] migration `20270109000100_shop_waitlist_funnel.sql` |
| Funnel recording server fn | `recordFunnelEvent` exists; no client caller found | [E] `src/lib/site/shop/waitlist.functions.ts:90` |
| ERP conversion panel | `ops_panel_conversion`, needs `shop.view` and `pod.view` | [E] migration `20270123000100_ops_panels.sql`, `src/lib/erp/pod/ops-panels.functions.ts` |
| Client IP | `cf-connecting-ip`, HMAC-hashed; null in prod without secret (fail closed) | [E] `cart-cookie.ts:82`, `src/lib/site/shop/ip-hash.ts` |
| Quick add on cards | Exists | [E] `src/components/site/shop/product-card.tsx` |
| Sort / filter | Not in store UI (collection pages, S9, Phase 2) | [E] `docs/design/ecommerce-flow-refactor.md` |
| WhatsApp support links | Exist in header, blocks and contact block | [E] `src/components/site/render/blocks.tsx`, `layouts.tsx` |
| SEO head | Product JSON-LD, hreflang, `noindex` on transactional routes; sitemap and robots builders | [E] `src/lib/site/shop/seo.ts`, `src/lib/shared/content/sitemap.ts` |
| Bot / AI-crawler handling | None found | [E] grep of `src` |
| Shop SQL | Only `20270202002800` is verified applied (Supabase CLI). Other shop migrations: status per `ecommerce-gate-lancamento.md`; re-check with the CLI list | [E] owner CLI check; migration headers |

Hypotheses to verify before anyone trusts numbers:

| # | Hypothesis | Why it matters |
|---|---|---|
| H1 | `ops_panel_conversion` counts visitors only with consent but all paid orders, so conversion is overstated when consent is below 100 % | Fixed in S9/S9b: conversion is now paid over started checkouts, both from `shop_checkouts` (see "Implemented" below) |
| H2 | Funnel visitors are likely zero today (no client calls `recordFunnelEvent`), so conversion shows empty | Confirms no real data flows yet |
| H3 | Edge (Cloudflare) data can show bots and AI crawlers without app code | Not used in MVP: agents cannot reach the dashboard; bots are classified by user-agent in server code |
| H4 | AI assistants often strip the referrer, so "direct" traffic is inflated | UTM only in MVP; edge signal not used (see H3). Report "direct" with this caveat |

## 3. Users and stakeholders

| Who | Need | Notes |
|---|---|---|
| Owner | Visits, sources, funnel, drop-off, bot share | Final decision on consent and retention [D] |
| Product owner | Prioritise pages, prints, markets | Owns event contract |
| `seo-specialist` | Crawls, landing pages, AI referrers, structured-data coverage | Main consumer of SEO/GEO data (section 13) |
| `ux-ui-designer` | Drop-off reasons per step | Field names and error codes only |
| Tech lead / developer | Stable event names, low write cost | Contract in SQL and TS (`check:consistency`) |
| `security-analyst`, jurist | Privacy, minimisation, retention | Section 7 |
| `financial-auditor` | Revenue from payments, not from analytics | Money truth is the webhook |
| Visitor | No tracking without consent; no card data ever | Hard rule |

## 4. Funnel and event taxonomy

Funnel steps and current routes:

| Step | Route | Source of truth |
|---|---|---|
| 1 Home | `/` | Edge request |
| 2 Collection | `/<lang>/colecao` | Edge / client |
| 3 Product | `/<lang>/print/<productId>` | Edge / client |
| 4 Add to bag | Cart server fn | Server |
| 5 Bag | `/<lang>/sacola` (`bag`, `bolsa`) | Server (cart read) |
| 6 Checkout | `/<lang>/pagamento` (`checkout`, `pago`) | Server (checkout created) |
| 7 Payment | Stripe hosted page, then webhook | Server (webhook) |
| 8 Thanks / track | `/<lang>/obrigado`, `/<lang>/acompanhar` | Order status, not browser visit |

Events (source: **S** server, **C** client, **E** edge log, **D** derived from DB):

| Event | Src | Properties (no PII) | Step | Phase |
|---|---|---|---|---|
| `document_render` (replaces `page_view` and `landing`) | S | kind (home, collection, product, other, not_found), product or collection id, market, actor class, source class, UTM source and medium (allowlisted) | 1-3 | MVP |
| `add_to_bag` | S | product id (counter) | 4 | MVP |
| `checkout_start` | D | checkouts created in window, by market | 6 | MVP |
| `paid` | D | checkouts whose state is `paid` now (cohort) | 7 | MVP |
| `expired`, `failed`, `awaiting_payment` | D | checkout state now; cancel vs expired split needs S3 | 7 | MVP (derived) |
| `bag_abandon` | D | cart idle time | 5 | Deferred (abandon = started minus paid is enough) |
| `thanks_view` | - | Not tracked; order status only | 8 | Deferred |
| `payment_*` webhook writes | - | No analytics write on the webhook path (CLAUDE section 4); outcomes come from checkout state | 7 | Not planned |
| `collection_view`, `product_view` (client) | C | ids | 2-3 | B |
| `variant_select`, `whatsapp_click`, `quick_add` origin, `checkout_field_error` | C | ids, field name, error code (never values) | any | B |
| `search`, `filter_apply`, `sort_change` | C | query length, result count | 2 | C |
| `track_request`, `track_verified` | S | outcome `sent` / `ok` / `invalid` | 8 | B |
| `market_selected`, `closed_country_seen`, `waitlist_joined` | S | country, locale | market | Existing table |

Rules:
- Money steps (4, 6, 7) use server or webhook facts only. Browser events can be blocked and are never the payment truth.
- Properties: path templates and ids only. No e-mail, name, address, IP, cookie value, full URL or query string. UTM values trimmed.
- One event name, one meaning. Names are constants shared by SQL and TS.

## 5. Bot vs human classification (heuristic, not certainty)

| Class | Signal | Where | Confidence |
|---|---|---|---|
| `search_bot` | User-agent of search crawlers (e.g. Googlebot, Bingbot, Applebot) | S | High for declared bots; user-agent can be spoofed |
| `ai_crawler` | User-agent of AI training or index crawlers (e.g. GPTBot, ClaudeBot, PerplexityBot, CCBot) | S | High for declared; list to verify with vendor docs |
| `ai_user_fetch` | User-agent of assistants fetching on a user's request (e.g. ChatGPT-User, Claude-User, Perplexity-User) | S | Same; reported separately from crawlers |
| `verified_bot` | Reverse DNS or vendor IP ranges | Not in MVP | Needs IP handling; deferred |
| `automated_unknown` | Empty or unrecognised user-agent on a storefront document request | S | Low; MVP rule |
| `likely_human` | None of the above | S | Estimate only; not verified |

Rules:
- Classify on the server (MVP). Client flags are B only and only add signal.
- Empty user-agent counts as `automated_unknown`, never as human.
- Bot lists are a versioned constant, not text in code.
- Show bot share as an estimate with the rule version.
- Analytics never blocks traffic. Blocking is a separate decision [D].
- Bots are excluded from the funnel and from conversion.

## 6. Traffic sources (attribution)

| Class | Detection | Notes |
|---|---|---|
| Direct | No referrer and no UTM | Inflated by H4 |
| Search | Referrer host in search list (Google, Bing, DuckDuckGo) | Search keywords are not in our data; use Search Console [H] |
| Social | Referrer host list (Facebook, Instagram, Pinterest, TikTok, etc.) | Constant list |
| AI assistant | Referrer host list (chatgpt.com, perplexity.ai, claude.ai, gemini.google.com, copilot.microsoft.com) and known UTM values | Hosts from general knowledge, verify [H] |
| Messaging / e-mail | UTM medium `email`, or shared link with UTM | WhatsApp often has no referrer |
| Paid | UTM medium `cpc` / `paid` | No paid media today |
| Referral | Any other host | Counted, host not stored (MVP) |
| Internal | Same host | Excluded |

Rules:
- MVP attributes each storefront document request by referrer class and allowlisted UTM, with no cookie. An order cannot be linked to a source in MVP (needs a visitor token and consent, Phase B).
- Store the referrer host only for listed classes (search, social, AI, messaging). Other referrals count as `referral` with no host. UTM: `utm_source` and `utm_medium` only, allowlisted, else `other`. Never store the full referrer URL, path, query or campaign.

## 7. Privacy and legal (open for jurist; provisional decisions in section 15)

| Topic | Current state | Question |
|---|---|---|
| Consent before measuring | No banner; D21 says no analytics until consent | Is cookieless, aggregated measurement allowed without consent in each market (PT/EU, BR)? [D] |
| Legal basis | None written | Which basis for edge logs, landing attribution and server events? [D] |
| Visitor cookie `mp_visitor` | 180 days, set only after waitlist consent | Reuse for analytics or keep separate? [D] |
| IP | HMAC hash with secret; null in prod without secret | Rotate salt? Keep hash how long? [D] |
| Retention | Funnel 180 days (seed); checkout 30 days (seed); PII setting exists | Retention per event class and per log source [D] |
| Edge logs | Retention set by hosting plan | How long, who can access? [H] |
| Third-party tool | None | DPA, transfer outside EU, subprocessor in privacy notice [D] |
| Erasure requests | None for analytics | Needed if no visitor identifier is stored? [D] |
| Card data | Never in server or database | Rule; never in analytics |
| Ads / retargeting pixels | Out of scope | Add only by owner decision [D] |

## 8. Build vs buy

| Option | What | Pros | Cons |
|---|---|---|---|
| A. First-party in Supabase | Server events and visit aggregates in own tables (extend `shop_funnel_events` or new table) | Own data, joins to orders and payments, no subprocessor, consent in our hands | Build dashboards; write load; no bot lists built in |
| B. Hosted cookieless tool | Privacy-first SaaS or self-hosted | Quick dashboards, bot filter included | DPA and subprocessor; cost; cannot see order truth; client-side loss |
| C. Edge analytics or logs (Cloudflare) | Web analytics and/or request logs | No app code; sees bots and AI crawlers; no cookie | Plan, retention and cookie claims to verify [H] |
| D. GA4 or ad pixel | Common tooling | Familiar | Consent heavy, US transfer, cookies, ad profiles. Not recommended |

Decision (section 15, Q4): **A only** for MVP. Edge (C) is deferred: agents cannot check the Cloudflare plan, retention or cookies, and the MVP needs no Cloudflare data. Hold B until the owner accepts a subprocessor. Reject D unless ads are decided.

Note: the store is closed in production (markets closed). Render, bot and source counts start with the MVP release on the public site; funnel data starts when the first market opens.

## 9. Reports for the owner (ERP, proposed)

- Location: ERP shop area, next to the existing ops panels (`/admin`).
- Gate: reuse `shop.view` (defined in `docs/espacos/ecommerce-arquitetura.md`, "ver pedidos e funil da loja"). No new `Action` proposed. Any new one needs owner approval, catalog and SQL, and is not auto-assigned.
- UI strings in pt-BR (ERP rule); see question 12.

| Report | Content | Users | MVP |
|---|---|---|---|
| Traffic | Renders per day, human vs bot share (estimate, rule version), per market | Owner | MVP |
| Sources | Source class counts for human renders; host only for listed classes; allowlisted UTM | Owner, SEO | MVP (no conversion by source) |
| Funnel | Bag, checkout started, paid, abandoned per market and period | Owner | MVP |
| Drop-off | Exit step per market; checkouts expired, failed, awaiting payment | Owner, UX | MVP (no field errors) |
| Landing pages | Top templates and products by human renders | SEO | MVP |
| Crawlers and AI | Bot class per template, product and collection; 404s and noindex hits by bots | SEO | MVP |
| Product and collection | Renders (human, bot), add-to-bag and paid per product | Owner, UX | MVP for products; collection add-to-bag and quick add B |
| What works / weak points | Per product and collection: renders, add-to-bag, checkout, paid, exit step; ranked above minimum volume | Owner | MVP |
| Support | WhatsApp clicks by location | Owner | B |
| Search, filter, sort | Use and results | Owner, UX | C |

Before the MVP release: H1 fix is in the applied SQL and must be verified in a test environment (A10); H2 stays true (no client caller), so the panel's visitors column is hidden in the UI.

## 10. MVP scope and acceptance

Owner goal (2026-12-06): see storefront navigation, tell humans from robots, find weak points (where buyers leave, which products and collections do not convert) and what works (pages, products, sources, markets), step by step.

MVP rule: server-side, cookie-free, aggregated first-party counts. No client code. No raw event rows. No visitor identifier. Money numbers come from `shop_checkouts` and the webhook only. New tables or columns need a new migration (never edit `20270202002800`).

Signals by consent need:

| Signal | MVP, no consent (server) | Phase B, consent needed |
|---|---|---|
| Document renders per kind, product, collection, market, actor class, source class | Yes (render counter, background write) | Repeat visits per person |
| Add to bag per product | Yes (server cart add) | Quick-add origin (card vs collection) |
| Checkout started, paid, expired, failed per market | Yes (from `shop_checkouts`) | Field errors |
| Checkout started, paid per product | Yes if variant-to-product mapping is verified (architect), else deferred | Collection paid |
| Variant select, scroll, WhatsApp click, search, filter, sort | No | Yes (B; search C) |

Stories (A1-A10 rewritten for the owner goal; old A4 field errors and old A7 client consent move to deferred and acceptance):

| ID | Story | MVP / deferred | Acceptance criteria |
|---|---|---|---|
| A1 | As owner, I see renders per day, per visitor country, and person vs robot share (section 19) | MVP | Human and bot classes sum to counted renders in the window; share labelled "estimate, rule v1" |
| A2 | As owner, I see entries by source class | MVP | Classes from constant lists; host kept only for listed classes; UTM source and medium only if allowlisted; no path, query or campaign |
| A3 | As owner, I see the funnel per market: bag, checkout, paid, abandoned | MVP | From `add_to_bag` counter and `shop_checkouts` cohort; paid at most checkouts (else flagged); `review` not paid |
| A4 | As owner, I see where buyers leave (exit step) per market | MVP | Exit step = largest step-to-step drop with at least 20 human renders in the window (proposal); labelled aggregate, not cohort |
| A5 | As owner, I see renders, add-to-bag and paid per product | MVP (renders, add-to-bag); paid per product conditional on mapping | Render counter by product id, counted only when the product exists; add-to-bag from server cart |
| A6 | As owner, I see renders and bot share per collection | MVP (renders); deferred (collection add-to-bag, paid) | Collection id from route; collection conversion needs quick-add origin (B) or a membership snapshot |
| A7 | As SEO, I see bot class per template, product and collection, plus 404s and noindex hits | MVP | Template keys; class only, no IP, no user-agent string stored |
| A8 | As owner, I see what works and weak points | MVP | Products and collections ranked by add-to-bag ratio and paid, only above minimum volume; no source-to-order rate |
| A9 | As owner, old counters are deleted on schedule | MVP | `shop.purge` deletes counter rows older than 13 months in batches; checkouts not purged here (DI-14) |
| A10 | As owner, paid numbers equal the payment ledger, and the conversion panel is correct | MVP | Paid from `shop_checkouts` state only, never from the thanks page or browser; panel denominator is checkouts; visitors column hidden; SQL test in isolated DB |

Deferred with reason: field error reasons (B, needs consent); source-to-order conversion (B, needs visitor token); search, filter, sort (C, needs S9); WhatsApp clicks (B); bag abandon event (not needed); cancel vs expired split (S3).

What the owner will NOT know in MVP, and why:
- Unique visitors, return visits, visit length: no identifier without consent (Q10).
- Pages a buyer saw before adding to bag or paying: needs a per-person link (B). Product and collection ratios are aggregates, not cohorts; add-to-bag can come from pages the counter does not split (e.g. quick add on cards).
- Conversion rate by source: MVP shows source share of renders and funnel totals only. Source-to-order needs a visitor token (B).
- Variant or size interest, scroll depth, WhatsApp clicks, checkout field errors: client events need consent (B).
- Search terms: not stored (Q7).
- Real bot share: user-agent can be spoofed and IPs are not verified. Estimate only.
- Full render counts if the CDN serves cached HTML: the Worker does not run on cache hits. Treat as lower bound until verified.
- Cancelled vs expired payments: needs S3.
- Campaign performance: no campaign data (Q8); no pixels (Q11).
- Anything from Cloudflare logs: plan and retention unknown to agents.
- Funnel values in markets not yet open: zero until opened.
- Where visitors really are, who buys by visitor country, whether a "person" is a person, and visitor city: see section 19.3 and 19.8.

Reporting rules: breakdown cells below 5 show "< 5"; bot share always labelled estimate with rule version; exit step and ranking need the minimum volume above.

Acceptance criteria for the test phase:
1. Analytics writes are background. With the analytics RPC forced to fail or hang 10 s, cart add, checkout and webhook keep status and timing.
2. Static check: no analytics call in webhook or checkout modules; no analytics code in client bundle or root shell.
3. Analytics sets no cookie and reads or writes no `mp_visitor` value.
4. No IP, full user-agent, full referrer, referrer path or query, UTM campaign, term or content is stored (SQL column check and mapper unit test).
5. Bot classifier fixtures: known crawler strings map to their class; empty user-agent maps to `automated_unknown`; human only when no bot rule matches.
6. Concurrency: 100 parallel increments on one key give total 100 (isolated DB).
7. Report: paid at most checkouts per market; paid after window end counted; `review` not counted.
8. Purge: rows 13 months or older removed, newer kept, batch limit enforced.
9. Permission: without `shop.view` the report and panel are denied; no new `Action` in the catalog.
10. Kill switch stops writes without deploy; reads keep working.
11. `check:consistency` passes for event names, kinds and allowlists in SQL and TS; typecheck and lint pass.
12. UI strings pt-BR; bot share labelled estimate; "< 5" rule applied.
13. If cache verification fails, the render report states "lower bound".

## 11. Phasing (MVP approved)

| Phase | Scope | Gate |
|---|---|---|
| M0 Decide | Owner confirms section 15; jurist reviews provisional items; architect verifies the list in section 15 | Before any MVP write goes live |
| M1 Fix and verify | Conversion panel (A10): hide visitors; add-to-bag count moved to background; SQL verified in a test environment | Test environment run; `check:consistency` |
| M2 Server counters | Document render counter (kind, product, collection, market, actor, source); bot classifier constant; kill switch; purge inside `shop.purge` | M1 done; cache check done; Q3 accepted by jurist, or counters off |
| M3 ERP reports | Traffic, sources, funnel, drop-off, landing, crawlers, product, what works view (section 9) | M2 data present; typecheck and lint |
| B Consent | Banner (D21); client events (variant, scroll, WhatsApp, field errors, quick-add origin); consented visitor token; source-to-order | Owner and jurist decision; CMS and site order (CLAUDE section 1) |
| C Later | Search, filter, sort; Cloudflare edge only if plan is checked; hosted tool; per-country consent rules; S8 route mapping; robots policy | S9; S8; owner decision |

## 12. Dependencies

| Dependency | Why | Status |
|---|---|---|
| Consent banner and D21 | Client events | Not started; owner and jurist |
| S8 URL move | Paths change; events must use templates and ids, with a mapping | Phase 2 in design doc |
| S3 payment return (cancel vs expired) | Payment steps | Phase 2 |
| S9 collection pages with sort and filter | Filter events | Phase 2 |
| S1 and S6 product data | Product view properties | Phase 2 |
| Webhook and settle SQL | Server funnel truth | Verify applied state with CLI before relying on paid numbers |
| `IP_HASH_SECRET` in production | Not used by analytics (MVP) | Ops check for rate limits only |
| Cloudflare plan and log retention | Not needed in MVP | Deferred |
| SEO and GEO work (`seo-specialist`) | Consumes section 13 | Pending |
| CMS before public site integration | Client events on public pages | Agreed order (CLAUDE §1) |
| `check:consistency` | Event names in SQL and TS | Required |

## 13. SEO and GEO feed

| Need | Data | Source | Consumer |
|---|---|---|---|
| Pages that people land on | Landing template, human visits | Server render counter (MVP) | SEO content priorities |
| Pages crawled by search bots | Bot class per template, per day | Server, render counter (MVP) | SEO crawl coverage, sitemap gaps |
| Pages crawled by AI | `ai_crawler` and `ai_user_fetch` per template | Server, render counter (MVP) | GEO: which content AI reads |
| AI referrals | Referrer host, landing template | Server render counter (MVP) | GEO: which pages AI sends to |
| Indexing mistakes | Bots hitting `noindex` pages (bag, checkout, track) or 404s | Server, render counter (MVP) | SEO fixes |
| Product pages that convert | Views and add-to-bag per indexed product | Client (B) and server | SEO prioritisation |
| Structured-data coverage | Whether each product page has JSON-LD | Crawl audit, not visitor analytics | `seo-specialist` |
| Search queries | Keywords and impressions | Search Console (outside this product, owner account) | SEO |
| Robots policy for AI bots | Allow or block by bot class | Owner decision [D] | GEO |

What `seo-specialist` needs from this feature: per-template counts by day and bot class; referrer host; no personal data; a template key that joins to the sitemap; a read-only ERP view or CSV export (export is a proposal).

## 14. Risks

| Risk | Impact | Mitigation |
|---|---|---|
| Bot inflation | Wrong demand reading | Class labels, estimate, exclude bots from funnel |
| Ad blockers and no consent | Client undercount | Server truth for money steps |
| Refresh or double visit on thanks page | Inflated paid count | Count from orders |
| Consent gap | Legal exposure | No client events before consent; jurist review |
| PII in URLs, UTM or search | Privacy breach | Path templates, strip query, test |
| Misleading conversion (H1, H2) | Wrong decisions | Fix before showing |
| AI referrers stripped | Missed GEO signal | Label as unknown; no edge second source in MVP |
| Scope creep to ad pixels | Consent and cost | Out of scope unless decided |
| Write load in Supabase | Cost and performance | Server events only at key steps; batch; purge |
| Cached HTML hides renders | Undercount of product and collection renders | Verify cache headers; label counts as lower bound |
| Render writes slow pages | Slower storefront | Background write, kill switch, no await on response |
| SQL and TS drift | Broken reports | `check:consistency` |
| Unverified SQL | False numbers | Run and verify in a test environment before reliance |

## 15. Decisions (product owner, under owner delegation; owner to confirm)

Provisional = legal or owner confirmation pending. No legal opinion is given here.

| # | Question | Decision | Rationale | Provisional |
|---|---|---|---|---|
| Q1 | Measure before a banner? | Yes, only server-side, cookie-free, aggregated counts (section 10). No client code before the banner (D21). | Server counts hold no identifier, IP or cookie; the client is where consent risk sits | Yes, jurist review pending |
| Q2 | Which markets need consent? | Treat every market as consent-required for client events and any visitor-level data (PT/EU and BR alike). Server counts use one rule for all markets. | Only PT is open (EUR pilot); one strict rule avoids a per-country legal split now | Yes, jurist review pending (BR unclear) |
| Q3 | Cookieless aggregated measurement without consent? | Provisionally yes for MVP counts, with: no cookie, no IP, no user-agent or referrer path stored, no visitor id, no link to orders, cells below 5 shown as "< 5". If the jurist says no: switch render counters off (kill switch); the funnel from checkouts stays. | Most conservative option that still gives product, source and bot insight | Yes, jurist review pending (highest legal risk) |
| Q4 | Build vs buy? | A only (first-party Supabase and server counters). C deferred. B and D rejected. No budget. | Agents cannot check the Cloudflare plan, retention or cookies; B adds a subprocessor; D needs consent and ads | No, owner to confirm |
| Q5 | Who sees analytics? | Existing `shop.view` only. No new `Action`. | Catalog already defines it; new permissions need owner approval and are not auto-assigned | No |
| Q6 | Retention? | Counters: 13 months, purged by `shop.purge` (owner may shorten to 12 at no MVP cost). Funnel visitor table: 180 days (existing setting). Checkouts and orders: not an analytics decision (DI-14, owner). | Aggregates with no personal data; 13 months keeps year-on-year view | Yes, jurist review pending |
| Q7 | Raw search text? | No. Length and result count only (phase C). | Free text can carry personal data; not needed for MVP | No |
| Q8 | UTM campaign names? | No. Keep `utm_source` and `utm_medium`, allowlisted, else `other`. Drop campaign, term, content. | Campaign strings can carry names; source class answers the need | No |
| Q9 | AI crawler policy? | No change now. Analytics splits bot classes and never blocks. Robots or blocking is a separate owner decision. | Measure first; blocking changes SEO and GEO reach | Yes, owner decision pending |
| Q10 | Individuals or aggregates? | Aggregates only in MVP. No visitor id. Analytics never reads or writes `mp_visitor`. Individuals only in B, with consent and jurist review. | Privacy first; the cart and waitlist cookie is not an analytics identifier | Yes (B needs jurist) |
| Q11 | Ads or retargeting pixels? | No. | Out of scope; needs consent and a separate decision | No |
| Q12 | Report language? | ERP reports in pt-BR; store copy stays pt-PT. Basis: project memory (ERP UI in pt-BR) and audit reviews (admin copy pt-BR). `AGENTS.md`, cited as the rule source, does not exist at the repo root, and the `.claude/CLAUDE.md` import of it is broken. | Rule text not found in repo | Yes, owner or architect to confirm rule source |
| Q13 | Priority: funnel or traffic first? | Funnel truth first (M1), then renders and sources (M2). Both in MVP. | Money numbers need no new write; traffic needs a new counter | No |
| Q14 | Any injected scripts? | Unknown; agents cannot check. Owner or Ops checks the served HTML of the public site and Cloudflare and Lovable settings for auto-injected analytics before M2. Any third-party script goes to owner decision. | "No third-party analytics" is only true if the served HTML says so | Yes, blocking for M2 |

Additional decisions:

| # | Topic | Decision | Rationale | Provisional |
|---|---|---|---|---|
| X1 | Write path | All analytics writes run in the background (not awaited on cart add, render or webhook). Kill switch without deploy. Never in webhook or checkout modules. | CLAUDE section 4 zone rule | No |
| X2 | Payment drop-off | From `shop_checkouts` state only (expired, failed, awaiting_payment). No webhook write. | Money truth stays with webhook and checkout | No |
| X3 | Bots | Bot-class renders are counted in bot classes only; never in funnel or conversion. | Bots do not buy; keeps conversion honest | No |
| X4 | Minimum volume | Cells below 5 shown "< 5"; exit step and ranking need at least 20 human renders in window. | Avoids noise and small-cell re-identification (s9 review L4) | Proposal, owner to confirm |

Architect must verify in code before M2 (results in section 17.1):
- Background hook for SSR and server functions on Workers (`waitUntil` or equivalent). If absent, drop the write on a budget; never await it.
- Which storefront document routes are CDN-cacheable; cache hits do not reach the Worker.
- Variant-to-product mapping for checkout lines (`lines` jsonb carries `variantId`, not `productId`).
- The not-found route runs in the Worker, so 404 counts are possible.
- No caller writes `paid` or `checkout_begin` counters. The s9 review F1 describes counters not in the migration; re-check against current code.
- Checkout states used by drop-off match the SQL check constraint.
- Analytics never reads `IP_HASH_SECRET` or stores IP.

## 16. Limits of this analysis

- No runtime data, no database queries, no edge or hosting plan check.
- Only `20270202002800` is verified as applied (CLI). Other shop SQL is not verified.
- Bot and AI referrer lists are from general knowledge; verify before implementing.
- No code, schema or migration was changed. Cloudflare dashboard and served HTML not checked (Q14).

## 17. Technical design (architect)

Builds on the applied `20270202002800` (`shop_analytics_daily`, `shop_analytics_count/report/purge`, `ops_panel_conversion`), `ShopFunnelPanel`, `countSafely` (`src/lib/shared/jobs/analytics-count.ts`) and `ServiceRpc`. Nothing there is duplicated or edited. New migrations start at `20270204000100` (after the pending market restructure, up to `0900`).

### 17.1 Verification results

| # | Finding | Evidence | Consequence |
|---|---|---|---|
| 1 | Start exposes no `waitUntil`. Nitro `cloudflare-module` sets `req.waitUntil` on the request; h3 `H3Event.waitUntil` exists. [H] the request seen by middleware is that same object | `node_modules/nitro/dist/presets/cloudflare/runtime/_module-handler.mjs:86`; `h3.d.mts:891`; `start-server-core request-response.d.ts` (no waitUntil) | `runInBackground`: use `request.waitUntil` if it is a function, else detached promise (never awaited, write may be lost). Confirm once in a preview deploy (counter moves after the response). Not blocking |
| 1b | Add-to-bag count is awaited (300 ms budget), contrary to the "Implemented" table | `cart.functions.ts:47`, `analytics-count.ts:4` | Obsolete: fixed, add-to-bag now uses `runInBackground` |
| 2 | The app sets no `Cache-Control` on storefront HTML. Only account routes, `/o`, `/s` send `no-store`; robots and sitemap `max-age=300`. Cloudflare does not cache HTML by default, but Cache Rules or Lovable settings are not visible to agents | grep `Cache-Control` in `src`; `start.ts` | Treat render counts as a lower bound until Ops confirms no HTML cache rule (with Q14). No header change in MVP |
| 3 | Stored checkout `lines` carry `variantId` (plus sku, name, cents); `product_variants.product_id` maps it. Same shape in the pending `20270203000300` | `20270105000100_shop_checkout.sql:249-260`, `0300:203` | Per-product started and paid are feasible in SQL; count distinct checkouts containing the product |
| 4 | Unknown paths run in the Worker: root `notFoundComponent` and splat route `(site)/$.tsx` (`throw notFound()`) are SSR | `__root.tsx:122`, `(site)/$.tsx` | 404 renders countable (kind `not_found`, from response status) |
| 5 | No caller writes `paid` or `checkout_begin`. `ServiceRpc` has only `ShopAnalyticsCount` and `ShopAnalyticsPurge`; SQL accepts only `product_view`, `add_to_bag`. S9 review F1 is stale | `service.server.ts:56-57`, migration check constraint | Close F1 in the S9 review (separate task) |
| 6 | `shop_checkouts.state` in SQL: `created, awaiting_payment, processing, paid, expired, failed, review` | `20270102000100_shop_tables.sql:240` | Drop-off uses these names; no TS constant exists yet: WP1 adds `CheckoutState` and a `check:consistency` row |
| 7 | Middleware receives `request` (headers `user-agent`, `referer`, URL, `cf-ipcountry`; the last is already used in `account-server.server.ts:39`). Request middleware runs for every request, including webhook | `start.ts` | Classify in one pure function; only its output leaves it (17.4) |

### 17.2 Data model (new migration `20270204000100_shop_render_counters.sql`)

Table `shop_render_daily` (rollup counter, one upsert per document render, same pattern as `shop_analytics_daily`; RLS on, no policy, all grants revoked):

| Column | Rule |
|---|---|
| `day date` | UTC |
| `kind text` | check in `home, collection_index, collection, product, cms_page, noindex, not_found, other` |
| `country_code char(2)` | Visitor country from `cf-ipcountry` only (never market, IP, city or region). ISO alpha-2 or bucket `XX` (Cloudflare unknown), `T1` (Tor), `ZZ` (header missing or invalid). Rules in 19.1 |
| `language text` | `^([a-z]{2}\|und)$` |
| `product_id uuid`, `collection_id uuid` | null unless the id exists (looked up in the function; collection resolved from slug) |
| `actor text` | check in `likely_human, search_bot, ai_crawler, ai_user_fetch, automated_unknown` |
| `source_class text` | check in `direct, search, social, ai_assistant, messaging, paid, referral, internal` |
| `ref_host text not null default ''` | `''` or `^[a-z0-9.-]{1,60}$`; non-empty only for human renders of search, social, ai_assistant, messaging |
| `utm_source`, `utm_medium text not null default ''` | check in allowlist constants (17.4), `other` for anything else; bots always `''` |
| `rule_version smallint` | classifier version that produced the row |
| `total bigint check (>= 0)` | |

Unique key: all columns above except `total`, with `coalesce` on the two uuids. Index on `day`. No ip, user-agent, visitor, session, cookie, url, path, query, order or customer column exists and none may be added (test P3). Cardinality is bounded: unknown ids, slugs and UTM values collapse to null or `other`; hosts come from a constant list; bots carry no host or UTM.

Write load: one indexed upsert per HTML document render, one subrequest, in the background. Hot-row contention (home, bots) is accepted at pilot volume; revisit with a `shard` column in the key only if the p95 of `shop_render_count` exceeds 50 ms. No per-request batching (isolates are short-lived).

Retention: `create or replace shop_analytics_purge(int)` (same signature, grants kept) also deletes `shop_render_daily` rows older than 13 months, sharing the batch limit. The existing job step `analytics` in `handlers.ts` needs no change.

Kill switch: `alter table shop_settings add analytics_render_enabled boolean not null default false`. `shop_render_count` returns without writing when false. Off by default so nothing is written before Q3 (jurist) and Q14 are cleared; the owner or Ops turns it on with SQL (an ERP toggle is out of MVP). The add-to-bag counter is not affected.

### 17.3 SQL functions, RLS, grants

| Function | Who | Behaviour |
|---|---|---|
| `shop_render_count(p_kind, p_country, p_language, p_product, p_collection_slug, p_actor, p_source, p_ref_host, p_utm_source, p_utm_medium, p_rule_version)` | `service_role` only; definer; revoke from public, anon, authenticated | Kill switch; reject kind, actor, source outside the lists with `analytics_invalid` (existing code, no `errors.ts` change); normalise country, language, ids, host, UTM as in 17.2; one upsert |
| `shop_analytics_window(p_from, p_to)` (internal helper) | not granted | Same window rule as `shop_analytics_report`: whole UTC days, from not older than 13 months, to not after tomorrow, max 396 days |
| `shop_traffic_report(p_from, p_to)` | `authenticated`; `has_action('shop.view')` else `forbidden`; stable definer | `{rule_versions:[int], rows:[{day,country_code,kind,actor,total}]}` |
| `shop_sources_report(p_from, p_to)` | same | Human renders only, `source_class <> 'internal'`: `{rule_versions, rows:[{country_code,source_class,ref_host,utm_source,utm_medium,total}]}` |
| `shop_items_report(p_from, p_to)` | same | `{rule_versions, counters_since, products:[{id,name}], collections:[{id,slug,name}], renders:[{product_id,collection_id,actor,total}], add_to_bag:[{product_id,total}], checkouts:[{product_id,started,paid}]}`. `checkouts`: cohort of `shop_checkouts` created in the window, `jsonb_array_elements(lines)` joined to `product_variants` by `variantId`, `count(distinct k.id)`, paid = `state = 'paid'`; `review` not paid. Same cohort for both, so paid is at most started |

Funnel per market keeps `shop_analytics_report`. Ratios, exit step, ranking, "< 5" and minimum volume are computed in TS (pure, testable), not in SQL. No new `Action`.

### 17.4 Classification constants (TS single source)

- `src/lib/shared/analytics/render-constants.ts`: `RENDER_RULE_VERSION = 1`, and `as const` objects `RenderKind`, `RenderActor`, `RenderSource`, `UtmSource` (`google, bing, duckduckgo, facebook, instagram, pinterest, tiktok, chatgpt, perplexity, claude, gemini, newsletter, whatsapp, other`), `UtmMedium` (`cpc, paid, email, social, referral, organic, other`), `CheckoutState`, `AnalyticsCounterEvent` (`product_view`, `add_to_bag`; `AnalyticsEvent` has report-only values so it cannot be checked against the table).
- `src/lib/shared/analytics/render-rules.ts`: UA patterns and host lists, versioned by `RENDER_RULE_VERSION`. Changing a pattern or host list requires bumping the version.
- Actor precedence: `ai_user_fetch` (ChatGPT-User, Claude-User, Perplexity-User), `ai_crawler` (GPTBot, OAI-SearchBot, ClaudeBot, anthropic-ai, PerplexityBot, CCBot, Bytespider, Amazonbot), `search_bot` (Googlebot, bingbot, Applebot, DuckDuckBot, YandexBot, Baiduspider), `automated_unknown` (empty UA, or generic `bot|crawler|spider|headless|curl|wget|python-requests|go-http-client|node-fetch|axios`), else `likely_human`. Lists from general knowledge: verify with vendor docs before release [H].
- Source precedence: same host `internal`; UTM medium `cpc|paid` `paid`; UTM medium `email` or UTM source `whatsapp|newsletter` `messaging`; referrer host in list (suffix match, `www.` stripped) gives search, social, ai_assistant or messaging; UTM source `chatgpt|perplexity|claude|gemini` `ai_assistant`; other referrer host `referral` (host dropped); none `direct`.
- Egress rule: the classifier takes (UA, referer, URL) and returns only `{kind, country, language, productId, collectionSlug, actor, source, refHost, utmSource, utmMedium, ruleVersion}`. Raw UA, referer, URL and query never leave it and are never logged (log tags are constants).
- `check:consistency`: add rows to `CHECKED_COLUMNS` in `scripts/check-consistency.mjs`: `shop_render_daily` `kind`, `actor`, `source_class`, `utm_source`, `utm_medium`; `shop_analytics_daily.event` against `AnalyticsCounterEvent`; `shop_checkouts.state` against `CheckoutState`. The new `ServiceRpc.ShopRenderCount` is checked automatically for revoke and grant. Constants must be `export const X = {...} as const`.

### 17.5 Recording path

1. `src/start.ts`: new `renderCountMiddleware`, order `[maintenance, renderCount, error, formSize, csrf]` (maintenance 503 is not counted).
2. Early exit before any await: `handlerType !== "router"`, method not `GET`, path under `/admin`, `/s`, `/o`. The Stripe webhook (POST) and server functions (checkout) exit here, so analytics never touches them.
3. After `next()`: count only if the response `content-type` starts with `text/html` (excludes robots, sitemap, redirects, assets). `kind` from the internal path (`toInternalPath`) and response status (404 gives `not_found`; transactional and account paths give `noindex`). Verify the shape of the `next()` result against the installed Start types [H].
4. Build the event with the pure classifier, then `runInBackground(() => countSafely(rpc, ServiceRpc.ShopRenderCount, args))` from new `src/lib/shared/jobs/background.server.ts`. Whole write budget `ANALYTICS_BUDGET_MS` (300 ms); every failure swallowed with a constant log tag; the response is never awaited on it.
5. Add-to-bag: replace `await countAddToBag(...)` with `runInBackground(...)`.
6. Never read `mp_visitor`, never set a cookie, never read `cf-connecting-ip`, `x-forwarded-for` or `IP_HASH_SECRET`.

### 17.6 ERP screens (pt-BR, gate `shop.view`)

New page `/admin/analytics` ("Análise da loja"), period 7, 30 or 90 days (whole UTC days), tabs; strings in `src/lib/erp/analytics/analytics-texts.ts`:

| Tab | Content | Labels and rules |
|---|---|---|
| Tráfego | Renders per day, human vs bot share, per country and template | "estimativa, regras v1"; "limite inferior" until cache check is done; human + bots = counted renders |
| Origens | Human renders by source class, ref host (listed classes), UTM source and medium; share of renders only | No conversion by source (needs visitor token, B); `internal` excluded from shares |
| Funil | Existing `ShopFunnelPanel` embedded as is (30 days) | No change to its SQL or types |
| Produtos e coleções | Per product: human and bot renders, add-to-bag, started, paid; per collection: renders. "O que funciona" and "Pontos fracos": ranked only with at least 20 human renders; exit step = largest drop between steps | add-to-bag over renders above 100 % is shown flagged ("adição rápida"), never clamped; started and paid per product are a cohort; cells below 5 show "< 5" |
| Rastreadores | Bot class per template, product and collection; `not_found` and `noindex` hits by bots | Class only |

Conversion panel fix (A10): remove the "Visitantes (consentimento)" column in `order-ops-panels.tsx:~150-165`; `ops_panel_conversion` SQL stays as applied.

### 17.7 Privacy invariants (testable)

| ID | Rule | Test |
|---|---|---|
| P1 | No cookie set or read; response headers identical with and without analytics | middleware unit test |
| P2 | RPC args keys equal the 17.4 egress list exactly | mapper unit test |
| P3 | `shop_render_daily` columns equal the 17.2 list; no column name matches `ip\|agent\|visitor\|session\|cookie\|url\|query\|path\|order\|customer` | SQL test on `information_schema` |
| P4 | `ref_host` empty unless human and listed class; never contains `/ ? : @` | mapper test and SQL test |
| P5 | UTM values from allowlist else `other`; campaign, term, content never read | mapper test with hostile URLs |
| P6 | UA, referer, URL never logged; log tags are constants | logger spy |
| P7 | New files do not reference `cf-connecting-ip`, `x-forwarded-for`, `IP_HASH_SECRET`, `mp_visitor`, `setCookie` | static grep test |
| P8 | No analytics import in webhook or checkout modules or client bundle or root shell | static grep test |

### 17.8 Work packages

Order: WP1 (contract, migrations, types) first; WP2 and WP3 in parallel once WP1 has merged `render-constants.ts` (constants contract in 17.4 allows coding earlier) and, for typecheck only, regenerated `database.types.ts`. Each package owns its files exclusively; no one else edits them.

| WP | Owner files | Acceptance |
|---|---|---|
| WP1 Data and contract | `supabase/migrations/20270204000100_shop_render_counters.sql` (17.2, `shop_render_count`, purge replace, kill switch); `20270204000200_shop_render_reports.sql` (helper and three reports, grants); `supabase/tests/L84.sql`, `L85.sql`, `L86.sql`; `src/lib/shared/analytics/render-constants.ts`; `src/lib/shared/analytics/events.ts`; `src/lib/shared/supabase/service.server.ts` (add `ShopRenderCount` only); `scripts/check-consistency.mjs`; `src/lib/shared/supabase/database.types.ts` (via `db:types` after local apply); `src/lib/shared/analytics/analytics-migration.test.ts` | Migrations apply on a clean isolated DB after `0900`; no existing migration edited; L84-L86 pass; `check:consistency`, typecheck and lint pass; default kill switch off |
| WP2 Recording | `src/lib/shared/analytics/render-rules.ts`, `render-classify.ts` (+ tests); `src/lib/shared/jobs/background.server.ts` (+ test); `src/lib/site/shop/render-count.server.ts` (+ test); `src/start.ts`; `src/lib/site/shop/analytics.server.ts` and `.test.ts`; `src/lib/site/shop/cart.functions.ts` | Classifier table (18) passes; P1, P2, P4-P8; with the RPC hanging 10 s, response timing and status unchanged; webhook and server functions exit before any await; add-to-bag no longer awaited; typecheck and lint pass |
| WP3 ERP reports | `src/lib/erp/analytics/traffic-types.ts`, `traffic.functions.ts`, `derive.ts`, `analytics-texts.ts` (+ tests); `src/components/erp/analytics/*`; `src/routes/admin/_app/(erp)/analytics/index.tsx` and generated `routeTree.gen.ts`; ERP nav entry file; `src/components/erp/orders/order-ops-panels.tsx` | Without `shop.view` denied; zod parse failure shows the load error, not a crash; derived numbers per 18 (arithmetic, "< 5", minimum volume, exit step); visitors column gone; all strings pt-BR; no edit to `funnel-*` files |

Release gates (not code): Q3 jurist, Q14 served-HTML check, Ops cache check, preview check of `waitUntil`; then flip `analytics_render_enabled`. Status 2026-12-10: the flag was flipped while Q3 is still pending (section 22).

## 18. Test plan (for `test-designer` to expand)

| Area | Scenarios |
|---|---|
| Bot table (unit) | One fixture per class in 17.4 incl. each listed UA; empty UA and missing header give `automated_unknown`; mixed-case and a UA containing both "Mozilla" and "bot"; precedence `ai_user_fetch` over `ai_crawler`; real browser UAs give `likely_human` |
| Source table (unit) | Direct; same host; Google, Bing, Facebook, chatgpt.com, claude.ai, unknown host (host dropped); suffix match (`m.facebook.com`), spoof `facebook.com.evil.test` is `referral`; invalid referer string; UTM medium cpc; UTM source `whatsapp`; hostile UTM (`utm_source=<script>`, 200 chars, campaign, term) gives `other` or nothing |
| Privacy | P1-P8; SQL test that sending an IP-like or URL-like value in `p_ref_host`, `p_utm_source` is rejected or normalised; hosts with path or port rejected |
| Funnel arithmetic | Per market and per product `paid <= started`; paid after window end counted; `review` not paid; add-to-bag above renders is flagged, not clamped; human + bot renders = total; windows validated (from older than 13 months, from > to, to > tomorrow, > 396 days all `analytics_invalid`) |
| Per-product mapping | Checkout with two variants of one product counts once; two products count each once; checkout line with unknown `variantId` is ignored |
| Retention | Rows at 13 months minus one day kept, older removed in both tables; batch limit enforced; `analytics_purge_invalid` on bad limit; existing job step still green |
| Non-blocking | RPC hangs 10 s or throws: response unchanged, no unhandled rejection; no `waitUntil`: detached path used; webhook POST and checkout server function never enter the classifier; kill switch off: zero rows, reports still work |
| Concurrency | 100 parallel `shop_render_count` on one key give total 100 (isolated DB) |
| Permissions | `anon` and `authenticated` cannot execute count or purge; `service_role` cannot execute reports; reports need `shop.view`; direct table select denied for all roles |
| UI | Labels (estimativa, regras v1, limite inferior, "< 5"), pt-BR strings, empty and error states, visitors column absent |
| Numbering | SQL tests `supabase/tests/L84.sql` (count, privacy, kill switch, caps), `L85.sql` (reports, arithmetic, permissions), `L86.sql` (purge, concurrency, grants) |

## 19. Visitor country and visitor type (product owner, 2026-12-06)

Status: decided by the product owner under owner delegation; owner to confirm. Items marked provisional need jurist review. No legal opinion is given here. Facts: `cf-ipcountry` is already read in `src/lib/site/shop/account/account-server.server.ts:39` [E]. `cf-connecting-ip` is read in `cart-cookie.ts` and is not used by this feature. The repo reads no Cloudflare geo object (`request.cf`) and no city header [E, grep]. Cloudflare value semantics (`XX`, `T1`, header presence on each route, client-sent values overwritten) are [H]: verify in preview (C7).

### 19.1 Visitor country

| # | Decision |
|---|---|
| D1 | Yes. Visitor country is a dimension of the render counter (17.2) and of a new add-to-bag count by country (D3). Source: `cf-ipcountry` only. Not `cf-connecting-ip`, not a geo object, not the market |
| D2 | A stored row never combines country with `product_id` or `collection_id`. Item reports (products, collections) are not split by country. Architect chooses the storage shape (separate key or table). Reason: country + product + day + UTM is close to one visit |
| D3 | Yes, add-to-bag by visitor country: key `(day, country_code)` only, no product, written in the same background path as add-to-bag. Needs a new migration |
| D4 | Checkout started, paid, expired and abandoned never get a visitor country. They keep the market country (`shop_checkouts`), labelled "mercado" in the UI |

Rules:
- ISO 3166-1 alpha-2 codes only, plus three buckets: `XX` Cloudflare unknown, `T1` Tor, `ZZ` header missing or not valid. Anything else becomes `ZZ`.
- Changes against applied migrations (not edited; new migration instead): missing header becomes `ZZ` (today `XX`); `T1` gets its own bucket (today it fails the pattern and becomes `XX`). Also update the zod country schema in `src/lib/erp/analytics/traffic-types.ts` (today it accepts only `^[A-Z]{2}$`, so `T1` would break the load) and `render-classify.ts`.
- No city, region, postcode, ASN, timezone or IP. Retention 13 months, same purge.
- Bot rows: country is where the crawler's network sits, not the audience. Show it labelled as such.
- Every country cell below 5 shows "< 5". A country appears in a ranking only with at least 20 human renders in the window (X4).
- `RENDER_RULE_VERSION` stays 1 while no rows exist (switch is off). Bump it on the first country mapping change after rows exist.

### 19.2 Visitor type and combined views

| # | Decision |
|---|---|
| D5 | Three headline groups: "Pessoa provável" (`likely_human`); "Robô" (`search_bot`, `ai_crawler`, `automated_unknown`); "IA a pedido" (`ai_user_fetch`), shown separately and added to neither group. Reason: an assistant fetch is made for a person but is not a visit by a person |
| D6 | Every share carries "estimativa, regras v1" and the caveat that classification uses the user-agent only. "Pessoa provável" is an upper bound, because robots that send a browser user-agent count as people |

Views (ERP, pt-BR):
- Traffic by country split by group (country x group; cells below 5 masked).
- Top countries of people (ranked by human renders, with minimum volume).
- Countries of robots, labelled "origem da rede do robô".
- Interest by country: add-to-bag per 100 human renders, only for countries with at least 20 human renders, labelled "interesse", never "conversão".
- Conversion by country: not offered. Paid cannot be linked to a visitor country (no visit-to-order link without a visitor token, phase B). Paid stays in the funnel panel by market.

### 19.3 What the owner will not know

- Real location of a visitor: country is an IP-based estimate. VPN, roaming, travel and corporate proxies distort it. It is not nationality, language or residence.
- Who buys by visitor country: not known. Order country is the shipping market, not where the visit came from.
- Number of people: counts are renders, not people. One person with five pages counts five.
- The crawler's audience: a bot's country is its server location.
- Whether a "person" is a person: user-agent only; spoofed robots count as people.
- Market-level traffic: the render counter has no market dimension. Not decided here; it would need reading the market selection.
- City of visitors: not stored (19.8).

### 19.4 Acceptance criteria (test phase, section 10)

| ID | Criterion |
|---|---|
| C1 | Country comes from the `cf-ipcountry` header; only when the header is absent, from `x-vercel-ip-country` (production is served by Vercel) and then `request.cf.country`. City comes from `cf.city` or the URL-encoded `x-vercel-ip-city`. Static test: no `cf-connecting-ip`, other geo field or market read in the country path (extends P7) |
| C2 | Fixtures: `PT`, `BR`, `XX`, `T1`, `ZZ`, missing header, `pt`, `PTT`, `P1`, empty. Expected: ISO kept, buckets kept, rest `ZZ` |
| C3 | SQL: check rejects other values; no city, region or IP column; insert with country and non-null product or collection is rejected |
| C4 | Sum of country rows equals total renders per group; zod accepts `ZZ` and `T1`; cells below 5 show "< 5" |
| C5 | Interest by country shown only with 20 or more human renders; label "interesse" |
| C6 | No "conversão" label for visitor country; checkout panels say "mercado" (static text test) |
| C7 | Preview check before the switch: header present on the public domain; `T1` and `XX` observed or documented; a client-sent country header is overwritten or ignored [H] |

### 19.5 Legal risk flag (provisional, jurist review pending)

- Country is derived from the IP address by Cloudflare. The IP is personal data at source. Whether aggregated country counts, without consent, are lawful in PT/EU (GDPR; ePrivacy, since the header is not stored on the device) and BR (LGPD) is for the jurist. This adds to Q3, the highest legal risk.
- Small cells can single out a person. Hence masking, D2 (no product cross) and no raw read access.
- Cloudflare's role as processor is a hosting matter; the jurist confirms the existing terms cover this use.
- If the jurist says no: keep the switch off. Country is off with the counter.

### 19.6 Allowed values

| Field | Values (SQL CHECK and TS constant) |
|---|---|
| `kind` | home, collection_index, collection, product, cms_page, noindex, not_found, other (unchanged) |
| `actor` | likely_human, search_bot, ai_crawler, ai_user_fetch, automated_unknown (unchanged) |
| `source_class` | direct, search, social, ai_assistant, messaging, paid, referral, internal (unchanged) |
| `utm_source` | 13 allowlisted values and `other` (17.4, unchanged) |
| `utm_medium` | cpc, paid, email, social, referral, organic, other (unchanged) |
| `country_code` | SQL: `^[A-Z]{2}$` or `T1`. TS: assigned ISO alpha-2 codes, plus `XX`, `T1`, `ZZ`. Change needs a new migration (CHECK) |
| add-to-bag by country | key `(day, country_code)`, same country rule |
| city | not in MVP (19.8) |

### 19.7 Missing from the MVP versus the owner goal, ranked

1. Background write and HTML cache check (17.1 #1, #2, gates). Without them human counts may be zero or low; nothing else is trustworthy until these pass.
2. Bot signal is user-agent only, so "person" is an upper bound. Check in preview whether Cloudflare offers a bot signal without storing IP (not verified [H]). ASN is not decided (it can single out a home network).
3. Owner cannot switch counting on or check it: the switch is SQL only. Give Ops or the owner a runbook with a "since" date and last-written day. Needed for trust, not a new screen.
4. Behaviour (pages before the bag, return visits, time, exit page per person): not measurable without consent. Stays phase B. See 19.3.
5. Search keywords: Search Console (owner account, outside the product). Cheap, external, no code.
6. Day boundary: UTC days versus Portugal local day. Show the rule in the UI footer. Low.

### 19.8 City of the visitor (separate option): deferred, not in MVP (superseded by section 21, implemented)

Decision D7 (superseded by section 21, owner decision 2026-12-06): no city now. Phase B or later, only after a jurist decision (provisional) and a volume threshold. Reasons:
- Availability: Cloudflare can give city on the Worker request geo object, or as a header only if a managed transform is enabled (dashboard, not visible to agents: [confirmar]). Not used in the repo today [E].
- Accuracy is low on mobile and VPN; city is finer than country, so the estimate is weaker and more often wrong.
- Re-identification: city plus day plus a small store can point to a person. Legal risk is higher than country.
- Small cells: at pilot volume almost every city cell is "< 5"; the rule would hide most of it.
- Cardinality: city is free text with variants (accents, spelling, districts). It needs normalisation and a top-N bucket with `other`, or rows explode and hot-row contention grows.

Minimal safe design, kept for the architect when phase B opens:
- Source: the city value from Cloudflare only (same rule as country). Never postcode, region, latitude, longitude or timezone.
- Normalise: trim, lower-case, remove accents; allowlist letters, space, hyphen and apostrophe; length 2 to 60; anything else `other`.
- Store only with its country code, as `(day, country_code, city)`, in a separate key, never with product or collection (D2).
- Top-N per day and country (proposal N = 20); the rest into `other`; no city shown below 5 renders or below a minimum visits threshold (owner to set).
- Same 13-month retention and purge; same report rules; labelled "estimativa por cidade".
- Gate: jurist accepts; C7 checks Cloudflare value and accuracy on a sample; owner sees the threshold.

Open items for the owner: confirm D1-D7, the 19.7 order, and whether D3 (add-to-bag by country) stays in scope.


## 20. Technical design: visitor country (architect, 2026-12-06)

Implements section 19 (D1-D5, C1-C7). Builds on applied `20270204000100` and `0200` (never edited, switch `analytics_render_enabled` OFF, so `shop_render_daily` should be empty; verify with the Ops CLI list and a count before release). New migrations start at `20270205000100`. [E] checked: `render-classify.ts:52,224` (pattern and `XX` fallback), `render-count.server.ts` (only caller of `shop_render_count`), `traffic-types.ts:29` (zod `^[A-Z]{2}$`), `shop_analytics_daily.country_code` is the MARKET country (unchanged, D4), existing `TrafficTab` already shows an unmasked country table, highest SQL test is `L88`.

### 20.1 Data model (WP1)

D2 forbids country with product or collection, but the applied key has both. Decision: split the storage by purpose.

| Table | Key and rules |
|---|---|
| `shop_render_daily` (altered) | Country table. Columns `product_id`, `collection_id` are DROPPED (no rows carry them while the switch is off). Key: `(day, kind, country_code, language, actor, source_class, ref_host, utm_source, utm_medium, rule_version)`, rebuilt without the two `coalesce` expressions. One row set per document render. `country_code` CHECK replaced by `^[A-Z]{2}$ or = 'T1'` (`char(2)` already fits `T1`). Existing constraints on host and UTM stay |
| `shop_render_item_daily` (new) | Item table, no country. `(day, kind in product|collection, product_id, collection_id, actor, rule_version, total)`; CHECK exactly one id set and it matches `kind`; unique on the same columns (`coalesce` on the two ids); index on `day`; RLS on, all grants revoked. Source of `shop_items_report` renders |
| `shop_bag_country_daily` (new) | Add-to-bag by visitor country: `(day, country_code, total)`, primary key `(day, country_code)`, same country CHECK, index on `day`, RLS on, grants revoked. Written only when `analytics_render_enabled` (country is off with the counter, 19.5). The existing add-to-bag counter by product and market is untouched |

Migration `20270205000100_shop_country_dimension.sql`, in order, one transaction:
1. `do $$` guard: raise `analytics_country_not_empty` if any `shop_render_daily` row has `product_id` or `collection_id` not null (stops the deploy; a human decides; nothing is deleted).
2. Drop `shop_render_daily_key_uniq` and the old country CHECK (look up the constraint name locally, do not guess; use `drop constraint if exists`).
3. Drop the two id columns; add the new CHECK; recreate the unique index. Rows with `XX` (if any) stay valid; no rewrite. Table is empty or tiny, so the locks are short.
4. Create the two new tables.
5. `create or replace function shop_render_count(...)` with the SAME 11-argument signature (no new argument, no drop, grants unchanged, so no caller changes). Body: kill switch as today; country normalised as `p_country ~ '^([A-Z]{2}|T1)$'` else `ZZ` (no case folding, null gives `ZZ`); upsert one country row (no ids); if the product exists or the collection slug resolves, also upsert one item row (same function, same RPC call, one subrequest). Unknown ids write only the country row.
6. `create function shop_bag_country_count(p_country text) returns void`: definer, kill switch, same normalisation, one upsert; `revoke` from public, anon, authenticated; `grant` to `service_role` only.
7. `create or replace shop_analytics_purge(int)` (same signature): also deletes `shop_render_item_daily` and `shop_bag_country_daily` older than 13 months, sharing the batch limit as today.

Migration `20270205000200_shop_country_reports.sql`:
- `create or replace shop_items_report(date, date)`: same signature and JSON shape; `renders` now reads `shop_render_item_daily`; products and collections lists read it too. Everything else stays.
- New `shop_bag_country_report(p_from, p_to)`: `shop_analytics_window`, `has_action('shop.view')`, returns `{counters_since, rows:[{country_code,total}]}`; grant to `authenticated`, revoke from public, anon, service_role.
- Unchanged, still correct: `shop_traffic_report` and `shop_sources_report` (they read only the country columns; total renders now equals the sum of country rows exactly because every render writes one country row). `shop_analytics_window`, `shop_analytics_report`, `ops_panel_conversion` unchanged.

Callers: `shop_render_count` is called only by `render-count.server.ts` (arguments unchanged). New `ServiceRpc.ShopBagCountryCount` is called only by the add-to-bag path (20.2).

Rollback: stop writes first (`analytics_render_enabled = false`). Migrations are forward-only; to revert, a new migration restores the old function bodies and, if wanted, the two columns; item rows are rebuilt from nothing (no history is lost while the switch was off). Do not edit `20270204000100` or `0200`.

Privacy: no new column except constants-validated `country_code`; no IP, city, region, ASN, timezone. Country never shares a row with product or collection (CHECK by construction: columns do not exist). `RENDER_RULE_VERSION` stays 1 only if the country table is empty at release; if rows exist, bump to 2 in the same release.

### 20.2 Classification and recording (WP2)

- `render-constants.ts` (WP1 adds first): `RenderCountryBucket = { Unknown: "XX", Tor: "T1", Missing: "ZZ" } as const`; replaces `RENDER_UNKNOWN_COUNTRY` (only `render-classify.ts` uses it); `RENDER_COUNTRY_HEADER = "cf-ipcountry"`.
- New `src/lib/shared/analytics/country-codes.ts` (WP2): `ISO_COUNTRY_CODES` constant, assigned ISO 3166-1 alpha-2 codes (list from the standard, verify before release [H]).
- `render-classify.ts`: export pure `classifyCountry(raw: string | null): string`: trim; exact match, no case folding; in `ISO_COUNTRY_CODES` or `XX` or `T1` keeps; null, empty, `pt`, `PTT`, `P1`, unassigned pairs give `ZZ`. `classifyRender` uses it. Source is `cf-ipcountry` only; the function takes the raw string, never the request.
- `render-count.server.ts`: header name from the constant; arguments unchanged.
- Add-to-bag: `analytics.server.ts` gets `countAddToBagCountry(rawCountry, result, rpc)` (new export; `countAddToBag` keeps its signature), calls `ShopBagCountryCount` with `p_country = classifyCountry(raw)` only when the add succeeded. `cart.functions.ts` runs both in ONE `runInBackground`, reading the header from `requestOrNull()`. `ServiceRpc.ShopBagCountryCount` and its allowlist test are WP1's.
- Tests (WP2): C1 static, C2 fixtures (`PT`, `BR`, `XX`, `T1`, `ZZ`, missing, `pt`, `PTT`, `P1`, empty, whitespace-padded `PT`), RPC args keys unchanged (P2), bag count not made on failed add, P7, P8, non-blocking (RPC hang 10 s).

### 20.3 Reports and ERP (WP3)

New tab "Países" in `analytics-page.tsx`. The country table in `TrafficTab` moves here (removed from Tráfego). Data: existing traffic report (country x actor, per day) plus `shop_bag_country_report`. All derivation is pure TS in a new `country-derive.ts`, reusing `SMALL_CELL_LIMIT` (5) and `MIN_HUMAN_RENDERS` (20) from `derive.ts`. No conversion by visitor country anywhere.

| Block | Rule |
|---|---|
| Groups | "Pessoa provável" = `likely_human`; "Robô" = `search_bot`, `ai_crawler`, `automated_unknown`; "IA a pedido" = `ai_user_fetch`, shown separately, in neither group |
| Table country x group | One row per country (name via `Intl.DisplayNames` pt-BR, buckets labelled "Desconhecido" XX, "Rede Tor" T1, "Sem dado" ZZ); every cell and the row total below 5 show "< 5"; zero stays "0" |
| Top countries of people | Human renders, descending, only countries with at least 20; limit 10; buckets excluded from the ranking, shown in the table |
| Countries of robots | Robot group, caption "origem da rede do robô" |
| Per-day series | Days x three groups, all countries, with an optional country filter; masked cells as above |
| Interest | Add-to-bag per 100 human renders, only countries with at least 20 human renders and an unmasked add-to-bag count; label "interesse"; never "conversão" |

Notices (constants in `analytics-texts.ts`): country is an IP-based estimate, VPN, roaming and proxies distort it; "pessoa provável" is an upper bound (user-agent only, robots with browser UAs count); counts are renders, not people; bot country is where the network is; estimativa, regras v1; limite inferior until the cache check; UTC days; no purchases by visitor country, checkout panels say "mercado".

Zod (`traffic-types.ts`): country becomes `^([A-Z]{2}|T1)$` (accepts `XX`, `T1`, `ZZ`); new schema for `shop_bag_country_report`; new server function `bag-country.functions.ts`. `shop.view` gate only; no new `Action`. Row-total disclosure by subtraction is accepted (internal, permission-gated); no raw export.

### 20.4 Deferred and checks

- City: deferred, see 19.8; no work now.
- `check-consistency.mjs` (WP1): add `["shop_render_item_daily","actor","RenderActor"]` and `["shop_render_item_daily","kind","RenderKind"]` only if the script accepts a subset (else skip kind and note it); add a note-level check that `RenderCountryBucket` values appear in the new SQL CHECK; keep existing `shop_render_daily` rows. `ShopBagCountryCount` is covered by the automatic revoke and grant check. Verify the script reads the latest constraint after the drop (it queries `pg_constraint` of the migrated DB, so it should).
- `analytics-migration.test.ts` P3 column list: update to the new tables (country table has no id columns; item table has no country column).

### 20.5 Work packages

Order: WP1 first, but a small contract commit (`render-constants.ts` buckets and header, `service.server.ts` entry) merges before WP2 and WP3 start; WP2 and WP3 then run in parallel (WP3 needs regenerated `database.types.ts` only for typecheck).

| WP | Owns (exclusive) | Acceptance |
|---|---|---|
| WP1 Data and contract | `supabase/migrations/20270205000100_shop_country_dimension.sql`, `20270205000200_shop_country_reports.sql`; `supabase/tests/L89.sql` (country, buckets, split rule, kill switch, guard), `L90.sql` (reports, arithmetic, permissions, bag report), `L91.sql` (purge of 3 tables, concurrency, grants); edits to `L84`-`L86` only where they reference dropped columns; `render-constants.ts`; `src/lib/shared/supabase/service.server.ts` and `service.server.test.ts`; `scripts/check-consistency.mjs`; `database.types.ts` (via `db:types`); `analytics-migration.test.ts` | Applies on a clean isolated DB after `0900` and on a copy with the applied analytics migrations; guard raises on a seeded product row; old 11-arg call still works; `ZZ`/`T1`/`XX` accepted, `zz`, `PTT` stored as `ZZ`; no row has country with an id; sum of country rows equals renders; items report unchanged shape; `check:consistency`, typecheck, lint pass |
| WP2 Classification and recording | `country-codes.ts`, `render-classify.ts` (+ test), `render-edge.test.ts`, `render-rules.ts` only if needed; `render-count.server.ts` (+ test); `analytics.server.ts` (+ test); `cart.functions.ts` | C1, C2, P2, P7, P8; bag country write is background and only on success; response status and timing unchanged with RPC hanging; typecheck and lint pass |
| WP3 ERP | `src/lib/erp/analytics/*` (incl. `traffic-types.ts`, `derive.ts`, `analytics-texts.ts`, new `country-derive.ts`, `bag-country.functions.ts`, tests); `src/components/erp/analytics/*` (new `countries-tab.tsx`, edits `analytics-page.tsx`, `traffic-tab.tsx`); no `funnel-*` edits | C4, C5, C6; groups, masking, minimum volume, "interesse" label, pt-BR strings, notices present, zod accepts `ZZ`/`T1`; denied without `shop.view`; typecheck and lint pass |

### 20.6 Test plan (test engineer; IDs from `storefront-analytics-test-plan.md` reused where they apply)

- Classification: bot and source tables unchanged; add `classifyCountry` fixtures (C2); P2, P7, P8 (static grep includes `analytics.server.ts`).
- SQL: privacy P3 and C3 (CHECK rejects `zz`, `1A`; no id with country); kill switch zero rows for all three tables; migration guard; old signature call; concurrency 100 on one country key; purge 13 months on three tables with batch limit; permissions (`anon`/`authenticated` no count, `service_role` no reports, reports need `shop.view`).
- Arithmetic: human + robot + AI on request = total renders per country; items report totals equal item rows; "< 5" and 20-render rule; interest never above shown unmasked data.
- Non-blocking: RPC hang or throw on render and on add-to-bag: response unchanged.
- UI: labels (Pessoa provável, Robô, IA a pedido, "origem da rede do robô", "interesse", "< 5"), absence of "conversão" near country, notices, empty and error states.
- Release gates (not code): C7 preview check of `cf-ipcountry` on the public domain (`XX`, `T1`, spoofed header), jurist on Q3 plus 19.5, Ops cache check, preview `waitUntil` check; then the switch.

## 21. Design: visitor city with country drill-down (architect, 2026-12-06)

Status: owner decided "store country and city; report by country with drill-down into its cities". PO defaults accepted. This supersedes D7 and 19.8 ("not in MVP") for storage. Implemented and applied in production (`20270205000300` to `500`); `analytics_city_enabled` is TRUE in production (verified 2026-12-10) although 21.9 is unanswered. Builds on `20270205000100/0200` (never edited). Text below is the original design; 21.12 wins where they differ.

### 21.1 Source of the city [E] / [confirmar]

| Option | Evidence | Verdict |
|---|---|---|
| `request.cf.city` | [E] Nitro `cloudflare-module` `augmentReq` mutates the original Cloudflare `Request` (keeps `.cf`, adds `waitUntil`) in `node_modules/nitro/dist/presets/cloudflare/runtime/_module-handler.mjs`; dev plugin sets `request.cf = proxy.cf` (`plugin.dev.mjs:18`). Needs no dashboard change | Preferred |
| `cf-ipcity` header | Exists only if the Managed Transform "Add visitor location headers" is on. That transform also adds region, postal code, latitude, longitude, timezone headers to every request. Dashboard setting, not visible to agents | Not used (removed in 21.12): a client can send it when the transform is off |
| Neither | Local dev without Cloudflare | City is `~unknown` |

[confirmar] (preview deploy, same check family as C7): (a) the `request` seen by Start middleware is the same object that carries `.cf` (h3/srvx may wrap it); if not, the header is the only path and the transform must be enabled; (b) `cf.city` is present on the plan in use, and how often it is empty (mobile, VPN); (c) encoding: `cf.city` is UTF-8, the header variant may be ASCII-transliterated, so the two sources can give different spellings for one city (do not mix them in one release; pick one); (d) no client-sent `cf-ipcity` is trusted: a client header is overwritten by Cloudflare only when the transform is on [H]. Prefer `request.cf`, which a client cannot send.

Repo facts [E]: no city read exists; `analytics-zone.test.ts` (C1) bans `request.cf` and `cf-ipcity` anywhere in analytics files, so that test is updated in WP-B (21.7) to allow them in exactly one new file.

### 21.2 Data model (jsonb, chosen; comparison in 21.11)

New kill switch and table, two new migrations (forward-only, no edit of applied ones):

| Migration | Content |
|---|---|
| `20270205000300_shop_city_dimension.sql` | (1) `alter table shop_settings add column analytics_city_enabled boolean not null default false`. (2) `shop_render_city_daily` (below). (3) `shop_city_count` (21.3). (4) `create or replace shop_analytics_purge(int)`: copy the body from `20270205000100`, add the city table as a fifth batch step, same signature and grants. (5) revoke/grant for the new function |
| `20270205000400_shop_city_report.sql` | `shop_city_report` (21.4) and its grants |

`shop_render_city_daily` (RLS on, no policy, all grants revoked, written only by the definer function). One row per `(day, country, actor, rule_version)`:

| Column | Rule |
|---|---|
| `day date` | UTC |
| `country_code char(2)` | `^[A-Z]{2}$` and not `XX`, `ZZ` (`T1` fails the pattern). Country buckets never get a city row |
| `actor text` | same check as the render tables. Keeps bot cities apart from people (a bot city is a datacenter) |
| `rule_version smallint` | same meaning as in the render tables |
| `cities jsonb not null default '{}'` | object `{ "<city>": <count> }`. Keys: NFC, 1..60 chars, no control chars, digits or `/ \ < > @ ? : #`, or the sentinels `~unknown` (missing, empty or invalid) and `~other` (cap overflow). `~` cannot come out of normalisation. Values: positive integers. CHECK: `jsonb_typeof(cities) = 'object'` (key and count rules are enforced in the function and tested; a CHECK cannot call the key-count function) |

Primary key `(day, country_code, actor, rule_version)`; index on `day`. No ip, user-agent, region, postcode, latitude, longitude, timezone, ASN, product, collection, source, UTM, language or kind column (extend P3 to list these). City never shares a row with an item (D2). No separate `total` column: the sum of values is the total (one source, no drift).

Rows per day are bounded by `countries x 5 actors`; keys per row by the cap.

### 21.3 Functions (writes)

`shop_city_count(p_country text, p_city text, p_actor text, p_rule_version smallint) returns void`. Definer, `service_role` only (revoke from public, anon, authenticated). No `has_action`: it is a service-side counter like `shop_render_count`. Behaviour, in order:

1. Return without writing unless `analytics_render_enabled` AND `analytics_city_enabled` are both true (city is a no-op when the render switch is off; country counting is unaffected by the city switch).
2. Raise `analytics_invalid` for actor outside the list or rule_version < 1 (same as `shop_render_count`).
3. Country not `^[A-Z]{2}$` or in (`XX`, `ZZ`): return (no row, no bucket). `T1` also returns.
4. Normalise city in SQL (never trust TS): `normalize(btrim(regexp_replace(coalesce(p_city,''), '\s+', ' ', 'g')), NFC)`; if length is not 1..60 or it matches the forbidden set, use `~unknown`. Case is kept as received (the source is consistent); no lower-casing so accents and display survive.
5. Cap and increment in ONE statement, no job and no rollup table:
   ```
   insert into shop_render_city_daily as d (day, country_code, actor, rule_version, cities)
   values (v_day, v_country, p_actor, p_rule_version, jsonb_build_object(v_city, 1))
   on conflict (day, country_code, actor, rule_version) do update set cities =
     case
       when d.cities ? v_city or v_city like '~%' or (select count(*) from jsonb_object_keys(d.cities) k where k not like '~%') < 25
         then d.cities || jsonb_build_object(v_city, coalesce((d.cities ->> v_city)::bigint, 0) + 1)
       else d.cities || jsonb_build_object('~other', coalesce((d.cities ->> '~other')::bigint, 0) + 1)
     end;
   ```
   (`v_city` is first replaced by `~other` on the insert path when needed; the first insert of a row has one key, so it never exceeds the cap.) The row lock taken by `ON CONFLICT DO UPDATE` makes read, cap check and write one atomic step.
6. `cap = 25` non-sentinel keys per `(day, country, actor)`. Constant in the function body, mirrored by TS `CITY_CAP_PER_COUNTRY_DAY` and checked by a SQL test.

Trade-off, stated: this is first-N-seen per day, not true top-N. Big cities appear early every day, so the bias is small, and it costs one update. A true top-N needs a nightly compaction job (read, rank, rewrite): not worth it at pilot volume; revisit only if `~other` exceeds, say, 20 % of human city renders. The cap is exact (no overshoot) because the check and write share the row lock. Hot-row contention: see 21.11.

Service RPC (WP-A contract commit): `ServiceRpc.ShopCityCount: "shop_city_count"` in `src/lib/shared/supabase/service.server.ts` (alphabetical, after `ShopBagCountryCount`) and the name `"shop_city_count"` in the sorted expected list of `src/lib/shared/supabase/service.server.test.ts` ("lists exactly the expected names"). The automatic revoke/grant check in `check:consistency` then covers it.

Why a second RPC and not a 12th argument on `shop_render_count`: adding an argument creates an overload that makes named-argument calls ambiguous (PostgREST), so the old function would have to be dropped and recreated, touching the working country path. A separate function keeps country counting untouched and lets the city switch fail independently. Cost: one extra subrequest per human or bot render, in the same background task. If load matters later, fold it in with drop and recreate.

### 21.4 Report function

`shop_city_report(p_from date, p_to date, p_country text) returns jsonb`: authenticated, `has_action('shop.view')` else `forbidden`, stable definer; `perform shop_analytics_window(...)`; `p_country` must match `^[A-Z]{2}$` and not be `XX`/`ZZ`, else `analytics_invalid`; revoke from public, anon, service_role. Returns:

`{ enabled: bool, cities_since: date|null, rule_versions: [int], rows: [{city, actor, total}] }`

`rows` is, for that country, `select key, actor, sum(value::bigint)` over `shop_render_city_daily d, jsonb_each_text(d.cities)` in the window, grouped by `(key as city, actor)`, including the two sentinels. `enabled` mirrors the city switch so the UI can say "contagem de cidade desligada". `cities_since` = min day in the table. Superseded by 21.12: the report masks in SQL (the shape of `rows` is `{city, column, total|null}`); ranking and display stay in TS.

### 21.5 Masking, totals and subtraction (TS, pure, `city-derive.ts`)

Per country drill-down, two columns: people (`likely_human`) and robots and AI (every other actor, AI on request included). Unlike the country tab, AI on request is not a separate column here. Masking runs in SQL since 21.12; the TS rules below stay as a defensive second layer:

- A cell below 5 is shown "< 5" (`SMALL_CELL_LIMIT`).
- Complementary suppression: all cities (and sentinels) whose displayed count is below 5 in a column are folded into one row "Outras cidades". If that folded row sums to 1..4, also fold the smallest remaining city into it until the row is 0 or at least 5; then it is shown exactly. This prevents `total - sum(shown)` from revealing a hidden cell under 5.
- A row total is shown only when none of its cells is masked; otherwise the total shows "< 5" if it is below 5, else "-".
- The drill-down header uses the city table's own total ("desde `cities_since`"), never the country table total, and states that the two tables can differ (city switch on later, bucketed rows). Since the two sources are shown side by side, the same folding rule is applied to the drill-down so a reader subtracting country total minus shown cities gets at least 5 or zero.
- `~unknown` is shown as "Cidade desconhecida" only if it passes the same rules, else folded. `~other` is always folded into "Outras cidades".
- A city is ranked only with at least 5 people renders (owner may raise to the 20-render rule X4 later). No interest or conversion by city. No add-to-bag by city (not in scope).
- Bots: caption "origem da rede do robô"; city of a bot is its datacenter.

### 21.6 UI (pt-BR, `shop.view`, in the "Países" tab)

- In the country table, each row of a real country (not `XX`, `T1`, `ZZ`) with an unmasked people count gets a button "Ver cidades" (aria-expanded). It sets a selected-country state in `countries-tab.tsx`.
- New component `city-drilldown.tsx` renders under the table: `SectionCard` titled "Cidades de <país>", note, table (Cidade, Pessoa provável, Robô e IA, Total), empty state "Sem dados de cidade" / "Contagem de cidade desligada" (from `enabled`), error state via the existing `ReportBody`.
- Notices (constants in `analytics-texts.ts`): city is an IP-based estimate and often wrong on mobile and VPN; counts are renders, not people; "estimativa por cidade"; counts since `cities_since`; "< 5" and "Outras cidades" rules; UTC days.
- Query: server fn `getCityReport({ days, country })`, key from `QueryKey` plus country; `enabled` only when a country is selected. Country label via existing `countryLabelOf`.

### 21.7 TypeScript changes per file

| File | Change | Owner |
|---|---|---|
| `src/lib/shared/analytics/render-constants.ts` | add `RenderCityBucket = { Unknown: "~unknown", Other: "~other" } as const`, `CITY_MAX_LENGTH = 60`, `CITY_CAP_PER_COUNTRY_DAY = 25`, `RENDER_CITY_HEADER = "cf-ipcity"` | A |
| `src/lib/shared/supabase/service.server.ts`, `.test.ts` | `ShopCityCount` (21.3) | A |
| `scripts/check-consistency.mjs` | add `["shop_render_city_daily","actor","RenderActor"]`; check that the sentinel values appear in the new SQL (note-level, like the buckets) | A |
| `src/lib/shared/supabase/database.types.ts` | regenerate with `db:types` after local apply | A |
| `src/lib/shared/analytics/analytics-migration.test.ts` | P3 column list for the new table; forbidden-name regex extended with `region\|postal\|lat\|lon\|timezone\|asn` | A |
| `src/lib/shared/analytics/render-city.ts` (new) | pure `classifyCity(raw: unknown): string` (trim, collapse spaces, NFC, cap 60, allowlist letters incl. accents, space, hyphen, apostrophe, period; else `~unknown`) and `cityOfRequest(request): unknown` reading only `request.cf?.city` (type-guarded, no `any`) then the `cf-ipcity` header. The only file allowed to name `cf` or `cf-ipcity` | B |
| `src/lib/shared/analytics/render-classify.ts` | `classifyRender` input gets optional `city`; `RenderEvent` gets `city`; country path and egress list of `renderRpcArgs` unchanged | B |
| `src/lib/site/shop/render-count.server.ts` | read city via `cityOfRequest`; in the same `runInBackground`, after the render call, call `ShopCityCount` with `{p_country, p_city, p_actor, p_rule_version}` only when country is an assigned ISO code (not a bucket); `cityRpcArgs(event)` exported and unit-tested; failures swallowed by `countSafely` | B |
| `src/lib/site/shop/analytics-zone.test.ts` | C1 keeps banning `cf-connecting-ip`, `x-forwarded-for`, region, postal, lat/long, timezone everywhere; `request.cf` and `cf-ipcity` allowed only in `render-city.ts`; add C8 (21.8) | B |
| `src/lib/erp/analytics/traffic-types.ts` | zod `cityReportSchema` (sentinels allowed in `city`), `cityPeriodInput` (days, country `^[A-Z]{2}$`) | C |
| `src/lib/erp/analytics/city.functions.ts` (new) | `getCityReport`, same pattern as `bag-country.functions.ts` (`requireActionServer(Action.Shop.View)`, zod parse, constant error message) | C |
| `src/lib/erp/analytics/city-derive.ts` (new) + test | folding, complementary suppression, labels, ranking (21.5) | C |
| `src/lib/erp/analytics/analytics-texts.ts` | all new pt-BR strings | C |
| `src/components/erp/analytics/city-drilldown.tsx` (new), `countries-tab.tsx` | drill-down (21.6) | C |
| `src/lib/shared/query-keys.ts` | one new key | C |

Switch runbook (no UI in this scope): `update shop_settings set analytics_city_enabled = true`; off the same way. Turning `analytics_render_enabled` off stops city too.

### 21.8 Test plan

SQL (`L92.sql` count and privacy, `L93.sql` report and permissions, `L94.sql` purge and concurrency):
- Both switches: city off or render off gives zero city rows while country rows still count; both on writes.
- Country `XX`, `ZZ`, `T1`, `zz`, null: no city row. Valid ISO: row written.
- Normalisation: padded, double spaces, accents kept, decomposed accents become NFC (one key), 61 chars, empty, digits, `a/b`, `<script>`, URL-like value give `~unknown`.
- Cap: 25 distinct cities fill, the 26th and later land in `~other`, existing cities keep incrementing past the cap; per actor and per country independent; sentinels never count toward the cap.
- Concurrency: 100 parallel calls on one key total 100; 30 parallel distinct new cities never exceed 25 keys (exact cap).
- Shape: every key passes the key rule and every value is a positive integer after random-input calls; `cities` stays an object.
- No column outside the 21.2 list; no row combines city with an item; one row per (day, country, actor, rule).
- Report: `forbidden` without `shop.view`; `anon`/`authenticated` cannot call the count; `service_role` cannot call the report; bucket or malformed country gives `analytics_invalid`; window rules as `shop_analytics_window`; `enabled` flag reflects the switch.
- Purge: city rows older than 13 months removed, newer kept, batch limit shared by five tables; `analytics_purge_invalid` unchanged.
- `check:consistency` and `service.server.test.ts` allowlist.

TS: `classifyCity` fixtures (the SQL cases plus non-string, object, very long, emoji, RTL, `São Paulo`, `Saint-Denis`, `L'Aquila`); `cityOfRequest` prefers `cf.city`, falls back to header, never reads other `cf` fields (spy on a proxy); `cityRpcArgs` keys equal exactly the four names; no city RPC for bucket countries; non-blocking (city RPC hangs 10 s or throws: response unchanged, country call still made first); static tests C1 (updated), C8: only `render-city.ts` names `cf`/`cf-ipcity`, no region, postal, lat/long, timezone, `cf-connecting-ip` anywhere, P7 and P8 still pass.
`city-derive`: masking at 4/5, folding and complementary suppression (one masked cell, several, all masked, none), totals hidden when a cell is masked, `~unknown`/`~other` handling, "Outras cidades" is 0 or at least 5 in every generated case (property test), empty and disabled states.
UI: "Ver cidades" absent for buckets and masked countries, aria state, pt-BR strings and notices present, no "conversão" and no add-to-bag by city, empty/error states.
Release gates (not code): C8 preview check (21.1 a to d), jurist (21.9), then the city switch. Not run today: nothing was executed for this design.

### 21.9 Legal points for the jurist (flag stays off until answered)

- City is a finer geolocation of an IP address than country. Whether aggregated, daily, cookieless city counts need consent or another basis in PT/EU (GDPR, ePrivacy) and BR (LGPD). Adds to Q3 and 19.5.
- Re-identification in a small store: a city with one or two visits per day. Mitigations: mask below 5, complementary suppression, cap, 13 months, no product or time of day, no raw export.
- Whether country plus city requires a privacy-notice update and a record of processing entry; Cloudflare's role in deriving the city.
- Whether bot city rows (datacenters) are out of scope.
- If the jurist says no: leave `analytics_city_enabled` false; the table can stay empty or be dropped in a later migration.

### 21.10 Implementation plan

Step 0 (sequential, small, WP-A, merge first): contract commit with `render-constants.ts` additions, `ServiceRpc.ShopCityCount` and its allowlist test entry. Then three developers in parallel; each owns its files exclusively.

| WP | Owns | Acceptance |
|---|---|---|
| A Data | `supabase/migrations/20270205000300_shop_city_dimension.sql`, `20270205000400_shop_city_report.sql`; `supabase/tests/L92.sql`, `L93.sql`, `L94.sql`; `scripts/check-consistency.mjs`; `analytics-migration.test.ts`; `database.types.ts` via `db:types` | Applies on a clean DB after `20270205000200` and on a copy with the country migrations; no applied migration edited; switch default false; SQL cases in 21.8 pass; `check:consistency`, typecheck, lint pass |
| B Recording | `render-city.ts` (+ test), `render-classify.ts` (+ `render-classify.test.ts`, `render-edge.test.ts`), `render-count.server.ts` (+ test), `analytics-zone.test.ts` | Fixtures and static tests pass; country call and its args unchanged; city call only for ISO countries; non-blocking proven; typecheck and lint pass |
| C ERP | `traffic-types.ts`, `city.functions.ts`, `city-derive.ts` (+ test), `analytics-texts.ts`, `city-drilldown.tsx`, `countries-tab.tsx`, `query-keys.ts` | Masking property holds; drill-down per 21.6; pt-BR; denied without `shop.view`; typecheck and lint pass |

Dependencies: B and C need the Step 0 constants; C needs regenerated `database.types.ts` from A only for typecheck of the rpc name (C can use the typed-cast pattern of `bag-country.functions.ts` until A lands). No shared files between A, B and C. After all three: run `npm run typecheck`, `lint`, `check:consistency`, `format:check`, unit tests and the SQL tests in an isolated DB; then `code-reviewer` plus `security-analyst` and `data-integrity-auditor` (critical zone: customer data). Update `RENDER_RULE_VERSION` only if rows exist at release (city rows follow the same rule as 20.1). Update this doc status line and mark D7 and 19.8 as superseded once implemented.

### 21.11 Evaluation: jsonb row per (day, country, actor) versus row per city (owner request)

Both were weighed for the same behaviour (cap 25, "< 5", 13 months). Verdict: jsonb is viable at current traffic and is chosen (21.2).

| Criterion | jsonb per (day, country, actor) | Row per (day, country, actor, city) |
|---|---|---|
| Write contention | Every render of one country and actor on one day updates the same row, so writes to it serialise on its row lock (for PT people, all city renders of the day). Each lock is held for one short statement, roughly 1 ms; a sustained rate near several hundred writes per second to one row would queue. The pilot is far below that. Existing render tables spread load over kind, source and UTM; this concentrates it | Contention only per city row; big cities (Lisboa) still hot, others free |
| Rewrite cost of growing jsonb | Each update rewrites the whole value (Postgres MVCC writes a new row version anyway for a counter). Bounded by the cap: 25 keys of up to 60 chars plus counts is bounded: the worst case (25 keys of 60 two-byte characters plus a maximal `~other`) measures 3640 bytes with `pg_column_size`, real city names are far shorter, and TOAST compression only matters near the worst case, so cost is about that of a normal row update; no index on the jsonb column keeps updates HOT-eligible. Without a cap it would grow without limit, so the cap is a requirement, not an option | Constant small row |
| Cap on distinct keys | Exact and trivial: count the keys of the row you already hold under lock, in the same statement. No overshoot | Needs a second count query on first sight of a city, and can overshoot under concurrency |
| "< 5" and subtraction protection | Identical: masking, folding and complementary suppression are pure TS on the report output (21.5); SQL returns raw counts either way | Identical |
| 13-month purge | Same `day`-based delete, far fewer rows (countries x actors per day instead of x cities) | Same delete, more rows |
| Drill-down query | `jsonb_each_text` lateral join, sum and group; one short query, as in 21.4. Slightly less obvious than a plain group by, and no index help on a single city (not needed: the filter is by country and day) | Plain `group by city` |
| Consistency with country tables | Same key style and RLS, but the first counter table with a free-form value column. Column-level checks and `information_schema` privacy tests (P3) see only the column name, so key content is guarded by the function and its SQL tests, not by schema. `check:consistency` cannot compare keys with a constant | Fully column-checkable, same shape as `shop_render_daily` |

Real flaws found: none that block. Costs accepted: (1) hot-row serialisation per (day, country, actor); (2) key and value validity live only in the function and tests; (3) no per-city index or plain column queries. Revisit triggers: p95 of `shop_city_count` above 50 ms, or lock waits on this table in the Supabase logs; the fallback is the row-per-city design (a new migration; history converts with `jsonb_each`) or adding a small shard column to the key. Any later feature that must join a city to anything else also points back to rows (not planned: D2).

### 21.12 Hardening after review (`20270205000500_shop_city_hardening.sql`, reviews `city-dimension-*`)

- Source: only `request.cf.city`; the `cf-ipcity` header and `RENDER_CITY_HEADER` are gone (a client can send the header when the Managed Transform is off). No city gives `~unknown`. 21.1 (c) and (d) no longer apply.
- Constraints on `cities`: values are positive integers, only `~unknown` and `~other` start with `~`, at most 25 non-sentinel keys (jsonpath CHECKs). The 21.2 remark that a CHECK cannot enforce this is obsolete.
- Key rule in `shop_city_count`: allowlist (letters, marks, space, apostrophe, period, hyphen; first character a letter or mark), equal to `classifyCity`; the mark ranges are listed in the SQL because `[[:alpha:]]` does not match marks under `en_US.UTF-8`. Length counts code points in SQL, TS and zod. Resolved 2026-12-10 (read-only): production `datcollate` and `datctype` are `en_US.UTF-8`, and the exact city-key regex of `20270205000500` gave identical results locally and in production on 25 samples (accents, non-Latin scripts, combining marks, rejects).
- Report masking in SQL: window of at least 7 days (`analytics_invalid` below). Counts are per `(city, column)`, `column` is `person` or `bots`. A cell below 5 is never returned: small cells and `~other` fold into the `~other` row of their column; a remainder of 1 to 4 is topped up with the smallest visible city of the column; a remainder that still cannot reach 5 is dropped. A withheld cell next to a visible cell of the other column has `total: null` (shown "—"); a city with no visible cell is not named. Overlapping windows (7, 30, 90, 365 days) can still be differenced; tell the jurist (21.9).
- The extra `shop_city_count` call per render stays: no settings read exists in the render path, and the flag is read inside the SQL function. A read in the path would cost the same round trip.
- The redundant `day` index is dropped (the primary key starts with `day`).
- Concurrency: `supabase/tests/pgbench/city-concurrency.sh` (local stack only) runs 100 parallel calls on one key and 30 parallel new cities and checks the totals and the cap.

## 22. Account gate counters, status and pending (2026-12-10)

### 22.1 Account gate counters (implemented locally, not applied in production)

Context: checkout needs an account (`shop-account-required-checkout.md`), so "checkout started" now counts signed-in shoppers only. Two aggregate counters make the drop at the gate visible.

- Migration `20270212000400_account_gate_counters.sql`: `shop_analytics_daily.event` and `shop_analytics_count` accept `account_gate_seen` and `account_gate_done`. Same table, same market country, product null, language `und`, no identifier. `shop_analytics_report` already returns every event by country, and purge is by day, so neither changed. SQL test `L100`.
- Same rules as add-to-bag: server write in `runInBackground` (300 ms budget, failure swallowed), no consent, not on `startCheckout` or the webhooks.
- Recording points (simplest correct, and why):
  - Seen: when the sign-in page shows the checkout gate banner (`CheckoutGateBanner`), once per tab session, through `noteCheckoutGate`. Not in `guardCheckout`: a route guard also runs on link preload and on SSR retries, which would inflate the count. Needs a cart (market comes from the server cart read by cookie); an empty bag is not counted.
  - Done: the claim on checkout mount (`claimCart`) when the tab session flag set by the banner is present. The flag lives in `sessionStorage` (never sent to the server, no cookie), is consumed once, and the server counts only after a successful claim with a cart. So done is never above seen from one tab.
- Limits: sign-in finished in another tab or device (mail app, new tab) is not counted as done, so the drop is an upper bound; a shopper who returns later in the same tab session without completing counts seen once until done; the request is client-triggered, so it is rate limited (30 per minute per IP hash) and the counters are aggregate best effort, not audit data.
- ERP: `ShopFunnelPanel` shows "Conta obrigatória no checkout" per country: enviados ao login, login concluído, saíram no login and queda. Cells below 5 show "< 5" and the drop is shown only when both cells are visible.

### 22.2 Pending

- Consent banner and browser events: being planned in `storefront-consent-banner.md`.
- Risk: `analytics_render_enabled` and `analytics_city_enabled` are TRUE in production while jurist Q3 and the city questions in 21.9 are unanswered. If the jurist says no, switch both off (kill switches; funnel from checkouts stays) and review what is stored.
- Remaining release gates: Q3 and 21.9 (jurist), Q14 served-HTML check, Ops cache check, preview check of `waitUntil`, preview check of `request.cf.city` presence.
- Apply `20270212000400` in production only after the account-required checkout is released.
