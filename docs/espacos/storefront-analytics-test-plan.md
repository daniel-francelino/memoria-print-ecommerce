# Storefront analytics MVP: test plan

Source: `storefront-analytics.md` (A1-A10, sections 10, 17, 18). Date 2026-12-06. Design only; nothing here was executed.
Layers: **U** vitest unit (`src/**/*.test.ts`, node env) · **S** SQL (`docker exec -i supabase_db_memoria-print psql -U postgres -v ON_ERROR_STOP=1 < file`, LOCAL DB only) · **C** component (no runner today: vitest includes only `src/**/*.test.ts`, node, no jsdom; needs owner decision, or cover the pure part in U) · **M** manual on a preview deploy.
Status: `covered: <file>` only if the assertion was read in that file; otherwise **GAP**. SQL tests L84-L86 are marked "NOT executed yet" in their own headers, so SQL "covered" means written, not proven green.
Test files: R = `src/lib/shared/analytics/render-classify.test.ts`, RC = `src/lib/site/shop/render-count.server.test.ts`, BG = `src/lib/shared/jobs/background.server.test.ts`, D = `src/lib/erp/analytics/derive.test.ts`, FT = `src/lib/erp/analytics/funnel-types.test.ts`, MG = `src/lib/shared/analytics/analytics-migration.test.ts`, AS = `src/lib/site/shop/analytics.server.test.ts`.

## 1. Privacy (A7, A8; rules P1-P8)

| ID | Layer | Pre / steps | Expected | Proves | Status |
|---|---|---|---|---|---|
| PR-01 | U | `recordRender` with request carrying IP headers, cookie `mp_visitor`, UA, query with email/token, referer with query | RPC args keys are exactly the 11 contract keys; JSON has none of the leaked strings | A7, A8, P2 | covered: RC "sends exactly the egress keys" |
| PR-02 | U | `classifyRender` with hostile url/referer/UA | Event has only the 11 keys; no raw input substring | A8, P2 | covered: R "egress" |
| PR-03 | S | Read `information_schema` for `shop_render_daily` | Column list exact; no name matches forbidden pattern | A7, P3 | covered: L84, MG (migration text) |
| PR-04 | S | `ref_host` with `/ ? : @`, 61 chars, unlisted class, bot actor, uppercase | Stored `''` except listed human host, lower-cased | A8, P4 | covered: L84 |
| PR-05 | U+S | UTM `<script>`, 200 chars, campaign/term/content, bot actor | `other` or `''`; campaign never read; bots `''` | A8, P5 | covered: R "utm allowlist", L84 |
| PR-06 | S | Direct insert: bot with host; crawler with utm | Check constraints reject | A7 | covered: L84 |
| PR-07 | U | Referer `https://user:pw@WWW.GOOGLE.COM.:8443/x`, punycode host, 10k-char referer, `data:`/`ftp:` scheme | `refHost` is bare lower-case listed host or `''`; no credentials or port; no throw | A8 | GAP |
| PR-08 | U | Logger spy; RPC rejects with an Error whose message holds UA, URL, referer | `logError` receives only constant tags (`shop_analytics`, `count_failed`, `background_failed`) | A7, P6 | GAP |
| PR-09 | U | Extend static grep (`cf-connecting-ip`, `x-forwarded-for`, `IP_HASH_SECRET`, `mp_visitor`, `setCookie`, `getCookie`) to `start.ts`, `render-constants.ts`, `events.ts`, `analytics.server.ts`, `traffic.functions.ts` | No match | A7, P7 | GAP (RC covers only 4 files) |
| PR-10 | U | `recordRender` with a response; compare headers before/after | Headers unchanged, no `set-cookie` | P1, criterion 3 | covered: RC "does not touch response headers" |
| PR-11 | U | Middleware level: `next()` result returned as the same object even if classify throws | Same object, status/headers untouched | P1 | GAP (middleware in `start.ts` has no test) |
| PR-12 | U | Duplicate `utm_source`, slug of 81 chars, upper-case UUID, `%2e%2e` path, product path `/pt/print/` | Only validated slug/UUID leave; invalid become null | A8 | GAP (partial: R "nulls an invalid slug") |
| PR-13 | U | Matrix (UA x referer x utm): output satisfies SQL human-only constraints | `refHost` or utm non-empty implies human and listed class | A8 | GAP |

## 2. Kill switch

| ID | Layer | Pre / steps | Expected | Proves | Status |
|---|---|---|---|---|---|
| KS-01 | S | Fresh DB | `analytics_render_enabled` is `false`, not null | criterion 10 | covered: L84, MG |
| KS-02 | S | Switch off; count valid and invalid input | Zero rows, no error | A7 (zero writes) | covered: L84 |
| KS-03 | S | Switch off; viewer calls reports | Reports still work | criterion 10 | covered: L85 |
| KS-04 | S | Switch on, then off, then count | Takes effect at once, no deploy | criterion 10 | covered: L84 (on), L85 (off after on) |
| KS-05 | S | Switch off; call `shop_analytics_count('add_to_bag', ...)` | Counter still written (design 17.2) | scope | GAP |
| KS-06 | S | No `shop_settings` row | No write, no error (`coalesce`) | A7 | GAP |
| KS-07 | C/M | Switch off | Page shows "Contagem de renderizações desligada"; status-load failure shows the status error | A1 usability | GAP |

## 3. Bot and source classification (A1, A2, A7; criterion 5)

| ID | Layer | Pre / steps | Expected | Proves | Status |
|---|---|---|---|---|---|
| CL-01 | U | One UA per listed bot (3 user-fetch, 8 AI crawler, 6 search) | Class per 17.4 | A7, crit. 5 | covered: R "classifyActor" table |
| CL-02 | U | UA `""`, `"   "`, null | `automated_unknown` | crit. 5 | covered: R |
| CL-03 | U | Mixed-case UA | Matches | crit. 5 | covered: R ("GPTBOT") |
| CL-04 | U | Combined UAs: ChatGPT-User + GPTBot; GPTBot + Googlebot; Googlebot + "bot" generic | `ai_user_fetch` > `ai_crawler` > `search_bot` > `automated_unknown` | crit. 5 | GAP |
| CL-05 | U | Chrome, mobile Safari, Firefox | `likely_human` | crit. 5 | covered: R |
| CL-06 | U | Human UAs: Edge, Samsung, Android WebView, Instagram/FB in-app, Cubot phone ("bot" substring), UA with "curl" inside a product name | Pin current behaviour; decide if false positives are accepted | A1 (share is an estimate) | GAP |
| CL-07 | U | Preview/audit tools: facebookexternalhit, WhatsApp/2, Slurp, Google-InspectionTool, Lighthouse, Slackbot | Pin result (some match only the generic "bot"); document as known limit | A1, A7 | GAP |
| CL-08 | U | 10k-char UA, control characters, non-ASCII | A class is returned, no throw | A7 | GAP |
| CL-09 | U | Spoofed browser UA from a bot | `likely_human` (documented limit, estimate label) | A1 | GAP (doc test) |
| CL-10 | U | Referer null, `not a url`, `javascript:` | `direct`, host `''` | A2 | covered: R "source classes" |
| CL-11 | U | Same host, `www.` variant | `internal` | A2 | covered: R. GAP for port, upper-case, request host with `www`, subdomain referer (`blog.<site>` is `referral`) |
| CL-12 | U | Google (www), Bing, `m.facebook.com`, chatgpt.com, claude.ai, gemini.google.com, mail.google.com | Class and bare host | A2 | covered: R |
| CL-13 | U | Data-driven over every host constant in `render-rules.ts` (and one subdomain each) | Each host maps to its own group (no shadowing, e.g. `gemini.google.com` vs `google.com`, `t.co` vs `x.com`) | A2 | GAP |
| CL-14 | U | `facebook.com.evil.test`, `notfacebook.com` | `referral`, host dropped | A2 | covered: R "does not match a spoofed suffix" |
| CL-15 | U | More spoofs: `https://facebook.com@evil.test/`, `https://evil.test/#facebook.com`, `?r=https://facebook.com`, `facebook.com.` trailing dot, `gemini.google.com.evil.test`, `https://FACEBOOK.COM:443/` | Only true listed hosts match; others `referral` | A2 | GAP |
| CL-16 | U | Unknown host | `referral`, host `''` | A2 | covered: R |
| CL-17 | U | UTM medium cpc/paid; email; source whatsapp/newsletter; ai source without referer | `paid`, `messaging`, `messaging`, `ai_assistant` (host `''`) | A2 | covered: R |
| CL-18 | U | Conflicts: ai UTM + google referer; whatsapp UTM + facebook referer; cpc + AI referer | Precedence per 17.4; host kept only when class equals host class | A2 | GAP |
| CL-19 | U | Bot with referer and UTM | `refHost` and UTM empty | A8 | covered: R "bots never keep a host", "is empty for bots" |
| CL-20 | U | Templates: home, collection index, collection, product, bag, checkout, account, cms, 404, 500 | Kinds per 17.2 | A5, A6, A7 | covered: R "maps templates" |
| CL-21 | U | Real public URLs from the route tree (thanks, track, newsletter, waitlist pages, trailing slash, unsupported language, `/pt/print/`) | Correct kind, `noindex` for transactional | A7 (noindex hits) | GAP |
| CL-22 | U | Rule lists snapshot + `RENDER_RULE_VERSION` | Test fails if a list changes without a version bump | A1 (rule v1) | GAP |

## 4. Funnel arithmetic and data-quality flag (A3, A5, A8, A10)

| ID | Layer | Pre / steps | Expected | Proves | Status |
|---|---|---|---|---|---|
| FA-01 | S | Checkouts: created, paid, review, unknown variant, two variants of one product | Per product paid <= started; review not paid; once per checkout; unknown ignored | A3, A5 | covered: L85 |
| FA-02 | S | `shop_analytics_report` per market: paid <= started | Holds | A3, A10 | GAP (no SQL test found for it in L80-L86; `L53.sql` references analytics functions, not read; confirm) |
| FA-03 | U | `flagsOf`: bag > renders, started > bag, paid > started | `quick_add`, `bag_below_started`, `paid_above_started`; ratio not clamped (15000 bps) | A3, A8 | covered: D "items arithmetic" |
| FA-04 | U | `exitStepOf`: 19 renders, 20 with no loss, growing step | Null below 20 or without loss; largest proportional loss; growth skipped | A4, X4 | covered: D |
| FA-05 | U | `rankingsOf`: below 20 not ranked | `hasEligible` false, lists empty | A8 | covered: D "ranks only items above the minimum volume" |
| FA-06 | U | `rankingsOf`: ties, limit 5, works needs paid or bag > 0, weak needs paid = 0, exactly 20 renders eligible | Deterministic order and membership | A8 | GAP |
| FA-07 | U | Human + bots = total; empty period share null | Holds | A1 | covered: D "traffic" |
| FA-08 | S | Traffic report sum equals counted renders | Holds | A1 | covered: L85 |
| FA-09 | U | `percentOfBps` (null, 15000, 3333), `cellOf` (0, 1, 4, 5) in `format.ts` | `-`, `150.0%`, `33.3%`; `< 5` only for 1-4 | crit. 12 | GAP (`isSmallCell` covered in D; formatting not) |
| FA-10 | C/M | Items data with paid > started | Red alert with data-quality text; funnel panel shows its flag | A3 | GAP (logic covered: D, FT; rendering not) |
| FA-11 | C/M | Small-cell rule on every number | `items-tab.tsx:172` (ranking line) and `traffic-tab.tsx:117-125` (summary) print raw counts, other tables use `cellOf`; check against "cells below 5 show < 5" | crit. 12, X4 | GAP, possible defect |
| FA-12 | U | `sourceClassRowsOf` internal excluded, shares | Shares over non-internal | A2 | covered: D "sources"; GAP for rounding (sum 10001 bps) |

## 5. Retention purge (A9)

| ID | Layer | Pre / steps | Expected | Proves | Status |
|---|---|---|---|---|---|
| RT-01 | S | Rows at cutoff-3..today in both tables | Older than 13 months gone, cutoff day and newer kept | A9 | covered: L86 |
| RT-02 | S | `purge(2)` with 1 old counter + 3 old render rows | Returns 2, counter first, render takes the rest | A9 | covered: L86 |
| RT-03 | S | Limit 0, 5001, null | `analytics_purge_invalid` | A9 | covered: L86 |
| RT-04 | S | Run again | Returns 0 | A9 | covered: L86 |
| RT-05 | U | Job step `analytics` loops while result >= limit and before deadline | Terminates, drains | A9 | GAP (`handlers.test.ts` not read; confirm) |
| RT-06 | S | Today on the 31st / 29 Feb (interval clamp) | Cutoff consistent with window rule | A9 | GAP (needs time injection or manual date) |
| RT-07 | S | Purge never touches `shop_checkouts` | Row count unchanged | A9, DI-14 | GAP |

## 6. Permission gates (criterion 9, Q5)

| ID | Layer | Pre / steps | Expected | Proves | Status |
|---|---|---|---|---|---|
| PG-01 | S | Authenticated user without `shop.view` calls 3 reports | `forbidden` | crit. 9 | covered: L85 |
| PG-02 | S | Role with `shop.view` calls reports | Allowed | crit. 9 | covered: L85 |
| PG-03 | S | `service_role`, `anon` call reports; anyone calls `shop_analytics_window` | `permission denied` | crit. 9 | covered: L85, L86 |
| PG-04 | S | `anon`/`authenticated` execute `shop_render_count`, `shop_analytics_purge` | Denied; `service_role` allowed | A7 | covered: L84, L86 |
| PG-05 | S | Direct table access, RLS | No privileges, RLS on, no policy | A7 | covered: L84, L86 |
| PG-06 | S | Role with other actions (e.g. `pod.view`) but no `shop.view`; pending/suspended profile with `shop.view` | Denied | crit. 9 | GAP |
| PG-07 | U | Migration text grants | As designed | crit. 9 | covered: MG |
| PG-08 | U | Route `beforeLoad` and 4 server fns use `Action.Shop.View`; nav entry gated; no new `Action` in catalog | Static assertions | crit. 9 | GAP |

## 7. Non-blocking behavior (criterion 1, X1)

| ID | Layer | Pre / steps | Expected | Proves | Status |
|---|---|---|---|---|---|
| NB-01 | U | RPC never resolves | `recordRender` returns undefined in < 50 ms; `waitUntil` called once with a Promise | crit. 1 | covered: RC |
| NB-02 | U | RPC rejects | No throw, no unhandled rejection | crit. 1 | covered: RC "swallows a failing rpc", BG |
| NB-03 | U | `waitUntil` missing, null host, `{}` | Task still runs detached | crit. 1 | covered: BG "detached fallback" |
| NB-04 | U | `waitUntil` throws; task throws synchronously | Swallowed | crit. 1 | covered: BG |
| NB-05 | U | Hung task | Handed promise settles at the budget | crit. 1 | covered: BG "settles within the budget" |
| NB-06 | U | Static: `addToCart` has `runInBackground(` and no `await countAddToBag` | Not awaited | crit. 1, X1 | GAP |
| NB-07 | U | `requestOrNull` when `getRequest` throws | Host null, detached path | crit. 1 | GAP |
| NB-08 | U | Middleware wiring (`start.ts`): early exit before any await for POST/serverFn; `recordRender` not awaited; response returned | Unchanged | crit. 1 | GAP (needs extraction or Start harness) |
| NB-09 | M | Preview: RPC forced to hang 10 s (bad key or blocked) | Storefront TTFB/status unchanged; add-to-bag latency unchanged | crit. 1 | GAP |

## 8. Zone rule: webhook and checkout (criterion 2, X1)

| ID | Layer | Pre / steps | Expected | Proves | Status |
|---|---|---|---|---|---|
| ZN-01 | U | Static: `stripe.ts`, `gelato.ts`, `checkout.tsx`, `__root.tsx` | No reference to analytics modules | crit. 2 | covered: RC "static privacy and zone checks" |
| ZN-02 | U | Extend static scan to `checkout.functions.ts`, `checkout.ts`, `src/lib/erp/payments/gateway/webhook/*`, `src/lib/erp/pod/webhook/*`, `src/components/site/**`, `src/routes/(site)/**`; allowlist importers of `analytics.server`/`render-count.server` (`cart.functions.ts`, `start.ts`) | Only allowed importers | crit. 2 | GAP |
| ZN-03 | U | POST `/api/webhooks/stripe`, serverFn GET/POST, HEAD, `/admin`, `/s`, `/o`, `/api` | `isCountableRequest` false | crit. 2 | covered: RC |

## 9. Report window (A9 window, 17.3)

| ID | Layer | Pre / steps | Expected | Proves | Status |
|---|---|---|---|---|---|
| WN-01 | S | from > to, null, to = today+2, from older than 13 months, 400 days | `analytics_invalid` | window rule | covered: L85 (to = today+1 accepted, covered) |
| WN-02 | S | from = cutoff exactly; span 396 vs 397 days | Accepted; accepted / rejected | window rule | GAP |
| WN-03 | U | `analyticsPeriodInput` 7/30/90/365 only, 400 rejected | Holds | window rule | covered: D |
| WN-04 | U | `analyticsRangeOf` at 23:59 and 00:00 UTC; run under `TZ` other than UTC | Whole UTC days, from = today-(n-1) | window rule | covered: D (23:59, 00:00); GAP for non-UTC `TZ` |
| WN-05 | S | Checkout at exactly 00:00:00 UTC of `from` and of `to+1`, via trigger-disabled insert in the test transaction | Start inclusive, end exclusive | A3 | GAP (L85 states created_at cannot be back-dated) |
| WN-06 | U+S | UI 365-day range accepted by SQL on any date | No `analytics_invalid` | window rule | GAP |

## 10. Cohort semantics (A3, A10)

| ID | Layer | Pre / steps | Expected | Proves | Status |
|---|---|---|---|---|---|
| CH-01 | S | Checkout created in window, paid after window end | Counted as paid | A3, crit. 7 | GAP |
| CH-02 | S | Checkout created before window, paid inside | Not counted | A3 | GAP |
| CH-03 | S | `review` state | Not paid | A3, crit. 7 | covered: L85 (per product) |
| CH-04 | S | Checkout with 2 lines of one product | Counted once for that product | A5 | covered: L85 |
| CH-05 | S | Per-market started >= per-product started for same window | Consistent | A3 | GAP |
| CH-06 | S | Paid number equals payment ledger (state only, never browser) | Equal | A10 | GAP |

## 11. ERP page states (crit. 12)

| ID | Layer | Pre / steps | Expected | Proves | Status |
|---|---|---|---|---|---|
| UI-01 | C | Empty traffic report | Empty text, no NaN | crit. 12 | GAP (derive covered: D) |
| UI-02 | C | Items with none eligible; eligible but none ranked | `RANKING_EMPTY`; `EMPTY` | A8 | GAP |
| UI-03 | C | RPC error; zod parse failure | `ReportBody` shows alert and Retry, no crash | crit. 12 | GAP (schema parse covered: D) |
| UI-04 | U | `rulesLabelOf([])`, `[1]`, `[1,2]`; `countersSinceOf(null/date)` | "estimativa, regras vN"; mixed-version note shown when > 1 | A1 | GAP |
| UI-05 | C | Lower-bound note always visible; off notice only when disabled | Present | crit. 13 | GAP |
| UI-06 | U | Static: `order-ops-panels.tsx` has no visitors/consent column | Absent | A10 | GAP (grep found none; no test) |
| UI-07 | U | Texts are pt-BR constants, no inline strings in components | Static | crit. 12 | GAP |
| UI-08 | decision | Add jsdom + testing library and allow `.tsx` tests, or keep C items as manual | Owner decides | - | open |

## 12. Concurrency (crit. 6)

| ID | Layer | Pre / steps | Expected | Proves | Status |
|---|---|---|---|---|---|
| CC-01 | S | 100 sequential calls, one key | Total 100, one row | crit. 6 | covered: L86 (sequential only) |
| CC-02 | S | 100 parallel sessions (pgbench with the same call), one key, switch on | Total 100, no deadlock; record p95 | crit. 6 | GAP |
| CC-03 | S | Parallel first insert of a new key plus mixed keys | Totals exact, no unique violation surfaced | crit. 6 | GAP |
| CC-04 | M | Hot row: p95 of `shop_render_count` > 50 ms triggers the shard fallback (not implemented; key has no shard column) | Decision recorded | 17.2 | GAP |
| CC-05 | S | Upsert while purge runs | No deadlock | A9 | GAP |

## 13. Manual preview deploy

| ID | Layer | Pre / steps | Expected | Proves | Status |
|---|---|---|---|---|---|
| MP-01 | M | Switch on; load a page; count after the response | Row increments; `request.waitUntil` is a function on the object seen by middleware (log a boolean only, no data) | 17.1 #1 | GAP |
| MP-02 | M | Same for `addToCart` via `getRequest()` | Counter moves after response | X1 | GAP |
| MP-03 | M | Load same page twice; read `cf-cache-status`, `Cache-Control` | If any HIT, counts are a lower bound; banner stays | crit. 13, risk table | GAP |
| MP-04 | M | Unknown URL | Counted as `not_found`; 404 runs in the Worker | A7 | GAP |
| MP-05 | M | Response headers with switch on vs off | Identical, no `set-cookie` | P1, crit. 3 | GAP |
| MP-06 | M | Maintenance mode on | 503 not counted | 17.5 | GAP |
| MP-07 | M | `next()` result exposes `.response` (installed Start version) | Counted rows appear | 17.5 [H] | GAP |
| MP-08 | M | Served HTML has no injected third-party script (Q14); Q3 jurist sign-off before flipping the switch | Release gate | Q3, Q14 | GAP |

## GAP work list (ranked by risk)

1. **FA-11** small-cell rule not applied to ranking line and traffic summary (possible defect; fix or document).
2. **CH-01, CH-02, FA-02, CH-06** money cohort SQL: no behavior test for `shop_analytics_report` (paid after window end, created before window, paid <= started per market, ledger equality). Highest money risk (A3, A10).
3. **NB-06, NB-08, MP-01, MP-02** add-to-bag not awaited and middleware wiring: static assertion plus preview check of `waitUntil` identity.
4. **ZN-02** widen the static "no analytics in webhook/checkout/client" scan (criterion 2, CLAUDE zone rule).
5. **PR-07, PR-08, PR-09, PR-11, PR-12, PR-13** privacy edge inputs: referer credentials/port/IDN, logger spy, wider static grep, middleware header integrity, TS/SQL constraint matrix.
6. **CL-13, CL-15, CL-04, CL-18** classification: every host constant, extra spoof shapes, precedence conflicts.
7. **KS-05, KS-06, PG-06, PG-08** kill switch scope and permission edge cases (other roles, pending profile, route/server-fn guards).
8. **CC-02, CC-03, MP-03, MP-04, MP-05, MP-06, MP-07, MP-08** concurrency under real parallelism and preview-only items (cache lower bound, 404, headers, maintenance, Q3/Q14 gate).
9. **WN-02, WN-05, WN-06, RT-05, RT-06, RT-07** window boundaries and purge job loop.
10. **CL-06, CL-07, CL-08, CL-09, CL-21, CL-22** odd UAs (pinned behavior), real route table, rule-version snapshot.
11. **FA-06, FA-09, FA-12 (rounding), UI-04, UI-06, UI-07** pure UI logic and static string checks (cheap, node-only).
12. **UI-01, UI-02, UI-03, UI-05, FA-10, KS-07, UI-08** component rendering: blocked on the runner decision; else manual.
13. **CC-04, CC-05, CH-05, WN-04 (non-UTC TZ), NB-07, NB-09** low risk or follow-ups.
