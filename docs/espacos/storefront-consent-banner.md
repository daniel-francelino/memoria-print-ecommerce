# Storefront consent banner and browser events

Status: plan (architect, 2026-12-10). Owner decision: implement now. Extends `storefront-analytics.md` (sections 4, 7, 10, 11, 15: D21, Q1-Q3) without editing it. Not legal advice: jurist review is still pending and gates the kill switch (section 8). Labels: **[E]** evidence in repo, **[H]** to verify, **[D]** owner decision.

## 1. Starting point [E]

- Server aggregate counters are live (`shop_render_daily`, city, bag country; `analytics_render_enabled` and `analytics_city_enabled` ON). No cookie, no identifier, no client code. Unchanged by this plan.
- No banner, no client analytics. `src/lib/site/shop/analytics-zone.test.ts` (ZN-02, PR-09) forbids analytics imports in client entries and cookie/IP APIs in analytics files. This plan needs a documented carve-out (WP3).
- Existing patterns reused: `market-store.ts` (client cookie + localStorage), `rate-limit.ts` (`allowed`), `countSafely` + `runInBackground`, `classifyRender`/`classifyCountry`, `ServiceRpc`, `ShopTexts` (pt/en/es), `check:consistency`, `/admin/analytics` (`shop.view`).
- Footer is CMS-rendered (`FooterColumns` in `src/components/site/render/layouts.tsx`) plus `UnavailableFrame` in `shop-shell.tsx`.

## 2. Legal posture to apply (provisional, jurist pending)

- EU/PT (ePrivacy art. 5(3) + GDPR) and BR (LGPD): one strict rule for every market (Q2). Browser events are optional, so they need prior opt-in.
- Accept and reject: same component, size, weight, colour contrast, one click each, same level (no "settings" detour to reject).
- Nothing pre-ticked; no default consent; closing the banner without choosing means "not granted" and it asks again next visit.
- Before consent: no analytics code loaded (dynamic import after grant only), no analytics request, no analytics storage. Only the consent cookie is written, and only after the visitor chooses.
- Withdrawal as easy as giving: persistent footer link "Cookie preferences" reopens the choice; one click to reject; effect is immediate.
- No cookie wall: the store, cart and checkout work identically with reject.
- The privacy policy page (CMS content) must describe the browser events, the consent cookie and withdrawal before the flag goes on [D, jurist].
- Proof of consent: no identifier means no per-person log. The cookie is the only record. Jurist to confirm this is acceptable.

## 3. What is stored

| Item | Decision |
|---|---|
| Record | Cookie `mp_consent`, value `v<policyVersion>.<granted\|denied>` (example `v1.granted`) |
| Why a cookie, not localStorage | The browser sends it on same-origin requests, so the event endpoint can verify consent server side (defence in depth). localStorage is invisible to the server |
| Attributes | First-party, `Path=/`, `SameSite=Lax`, `Secure` in prod, not HttpOnly (client writes it), no `Domain`. Max-Age 180 days (same as `mp_visitor`) |
| Versioning | `CONSENT_POLICY_VERSION` constant. A different version, a malformed value or an expired cookie means "ask again". Bump it when events or purposes change |
| Strictly necessary cookies | Cart (`mp_cart`) and account/session cookies, `mp_visitor` (waitlist) are untouched; the banner never reads, writes or lists them as optional. Market and currency preference cookies stay as they are (functional, chosen by the visitor); jurist to confirm [D] |
| Server reads it | Only in the event endpoint, never for rendering HTML (section 7) |

## 4. Browser events in scope (minimal)

Server renders already count document loads without consent. Client events add what the server cannot see: in-app navigations (client-side routing never reaches the Worker) and click origin. They are a consented subset and are never merged with server counts.

| Event | When | Properties | Why |
|---|---|---|---|
| `product_view` | Product route shown (per navigation) | product id | SPA navigations missing from server renders |
| `collection_view` | Collection route shown | collection id | Same; feeds A6 |
| `add_to_bag_click` | Add-to-bag pressed | product id, `origin` = `product_page` or `card` | Quick-add origin unblocks collection conversion (storefront-analytics 4, 10). The server `add_to_bag` stays the truth for success |
| `bag_view` | Bag drawer or page opened | none | Funnel step 5 |

Deferred (not MVP): variant select, WhatsApp click, field errors, search/filter/sort, scroll, any visitor token, source-to-order. Never sent: URL, query, referrer, UTM, cookie value, IP, user agent, email, any form value.

## 5. How events are sent

- Client: after grant, `import()` of a small tracker module (code-split; the shell never statically imports it). One dedupe set per page load (event + id), so StrictMode and re-renders do not double count. Fire-and-forget `fetch`; errors swallowed; never awaited by UI; skipped when consent is not granted at call time.
- Server: TanStack `createServerFn({method:"POST"})` `recordClientEvent`, same-origin (existing `isSameOrigin` and CSRF middleware), zod `.strict()` schema: `event` enum, `origin` enum, `id` uuid, `language` enum. Unknown keys rejected.
- Handler order: verify `mp_consent` equals the current version and `granted` (else 204, no write); classify actor with the existing bot rules and write only `likely_human`; country from `cf-ipcountry` through `classifyCountry`; respond 204 immediately; then `runInBackground(countSafely(...))`. Nothing here touches checkout, cart, Stripe or Gelato webhooks.
- Rate limit: `allowed()` with a global key per minute and per event (no IP, to respect PR-09). Per-IP-hash limit is an owner/jurist option (section 9). Edge rate limiting (Cloudflare) is outside what agents can verify [H].
- The consent read lives in a non-analytics file (`consent.server.ts`), so the PR-09 grep rule still holds for analytics files.

## 6. Data model (new migrations; applied ones are not edited)

Next free timestamps after `20270212000300`: check `ls supabase/migrations` again at implementation time.

- `20270213000100_shop_client_events.sql`
  - Table `shop_client_event_daily(day, event, origin, product_id, collection_id, language, country_code, rule_version, total)`; unique over the dimensions (coalesce on nullable ids); RLS on, all grants revoked; check constraints from the TS constants. No ip, agent, visitor, session, cookie, url, path, order or customer column (same P3 test pattern).
  - `shop_settings.analytics_client_enabled boolean not null default false` (kill switch, off by default).
  - `shop_client_event_count(...)`: `service_role` only, definer, no-op when the switch is off, rejects values outside the lists with `analytics_invalid`, one upsert; id existence checked like `shop_render_count`.
  - `create or replace shop_analytics_purge(int)` adding this table to the 13-month purge. Start from the latest definition (`20270205000500`), keep signature and grants.
- `20270213000200_shop_client_events_report.sql`: `shop_client_events_report(p_from,p_to)`, `authenticated`, `has_action('shop.view')`, same window rule as the other reports.
- Old counter `shop_analytics_daily.product_view` stays unused (decision in storefront-analytics 10). No new `Action`.
- `scripts/check-consistency.mjs`: add rows for `event` and `origin`.

## 7. Kill switch, SSR and caching

- Switch: `analytics_client_enabled` stops writes without deploy. When off, the banner and footer link are not shown (nothing to consent to), via a boolean on `ShopChrome` [H: confirm the chrome loader may read this setting with the public client].
- SSR output is identical for every visitor: server and first client render both use state `unknown`; the banner mounts after hydration from the cookie. No server cookie read for HTML, so no `Vary: Cookie` issue if HTML is ever edge cached (storefront-analytics 17.1 item 2). Fixed-position banner, so no layout shift.
- The footer link is plain SSR markup (a button) that works after hydration.

## 8. ERP reporting (pt-BR, `shop.view`)

New tab "Visitantes com consentimento" in `/admin/analytics`: views per day by event, per product and collection views vs `add_to_bag_click` (split by origem), with the label "apenas visitantes que aceitaram; não é o total" and the "< 5" rule. No consent rate is shown (counting rejections would run client code before consent). It is not combined with server render counts.

## 9. Texts, accessibility

- `ShopTexts.consent` in pt (pt-PT), en, es: one short purpose sentence (no visible title; the region is named by `footerLink` via aria-label), "Accept", "Reject", footer link, privacy link, status line. Buttons carry identical wording weight; no dark patterns, no "Accept all" vs "Manage". The short wording replaces the former long description (what is counted, not linked to the user, store works if declined); that detail now lives only in the privacy policy. Legal review of the short wording is pending.
- Non-modal `region` with a heading (`aria-labelledby`), placed early in DOM order so keyboard users reach it; no autofocus on first load. Opened from the footer link it moves focus to the heading, Esc closes, focus returns to the link. Buttons `min-h-11`, visible focus ring, text contrast per design system, `prefers-reduced-motion` respected, status announced via a polite live region.
- 360 px: buttons stacked full width, panel scrolls when taller than about 40 % of the viewport, safe-area padding, no overlap of the bag drawer or checkout actions (z-index checked).

## 10. Tests

| Layer | Cases |
|---|---|
| Vitest, pure | Cookie parse/serialize (version mismatch, garbage, expired, attributes); consent state machine; zod schema (strict, hostile values); mapper egress keys equal the RPC list; dedupe; bot gets no write; no consent no write |
| Static | Tracker only reached by dynamic `import()` after grant; no cookie/IP/UA in analytics files (PR-09 kept); ZN-02 carve-out limited to the consent files; no import in checkout, webhook or root |
| SQL (next free `supabase/tests/L*.sql`) | Kill switch no-op; check constraints; column privacy list; grants (anon, authenticated cannot execute count; service_role cannot execute report); report needs `shop.view`; purge at 13 months; 100 parallel upserts |
| Browser (preview, test mode) | Reject: zero analytics requests; accept: events fire once per navigation; withdraw via footer: events stop; reload keeps choice; version bump re-asks; keyboard only; screen reader name; 360 px; pt/en/es; endpoint hang 10 s does not slow add to bag or checkout |
| Validation reported | Only what is really run: typecheck, lint, check:consistency, vitest, browser steps. No build (project rule) |

## 11. Work packages (exclusive file ownership)

Order: WP1 first (contract); WP2 and WP3 in parallel after WP1; WP4 last.

| WP | Owns | Done when |
|---|---|---|
| WP1 Contract and data | The two migrations; new SQL test; `src/lib/shared/consent/consent-constants.ts` (cookie name, version, max-age, events, origins, consent status type); `src/lib/shared/supabase/service.server.ts` (add `ShopClientEventCount` only); `scripts/check-consistency.mjs`; `database.types.ts` via `db:types` | Applies on clean DB; no applied migration edited; switch off by default; consistency, typecheck, lint pass |
| WP2 Consent UI | `src/lib/shared/consent/consent-cookie.ts` (+test); `src/components/site/consent/*` (provider, banner, footer button); `consent` block in `shop-texts.ts` (single block, shared file); edits in `shop-shell.tsx`, `render/layouts.tsx` footer, `ShopChrome` flag in `public.functions.ts` | Accept/reject equal; no pre-tick; footer withdrawal; 3 languages; a11y and 360 px checks; hydration identical |
| WP3 Events | `src/lib/site/shop/client-event.functions.ts`, `client-event-schema.ts`, `consent.server.ts`, `client-event.server.ts` (+tests); `src/components/site/consent/use-client-event.ts` and tracker module; one-line hooks in product, collection, add-to-bag and bag components (names found by grep at start); carve-out edit in `analytics-zone.test.ts` | Section 5 and 10 satisfied; checkout/webhook untouched |
| WP4 ERP | `src/lib/erp/analytics/client-*.ts` (+tests), `src/components/erp/analytics/client-*`, one registration line in the existing tab list (coordinate with the owner of `/admin/analytics`) | Denied without `shop.view`; pt-BR; "< 5" rule; label present |

Critical-zone note: customer data and analytics adjacency. Run `code-reviewer` plus `security-analyst` (privacy invariants) before release; `test-designer` expands section 10.

## 12. Risks and decisions for the owner (recommendation first)

| # | Item | Recommendation |
|---|---|---|
| R1 | Release gate: jurist review, privacy policy text, kill switch stays off until both are done | Keep `analytics_client_enabled` false until then |
| R2 | Cookie lifetime | 180 days; shorter is safer, longer is not advised |
| R3 | Event set | The four above only; add the rest later with a policy version bump |
| R4 | Rate limit without IP is coarse | Accept global limit now; add per-IP-hash only if abuse appears and jurist agrees |
| R5 | Count consent rate | No (would run client code before consent) |
| R6 | Honour Global Privacy Control / DNT as "denied" | Optional; recommend yes if cheap, never required for MVP |
| R7 | Market/currency cookies as "strictly necessary" | Jurist to confirm; they are visitor-chosen preferences |
| R8 | Ad blockers and rejection lower the numbers | Label as consented sample; money truth stays server side |
| R9 | ZN-02/PR-09 tests need a narrow carve-out | Limit it to the named consent files; do not loosen the checkout/webhook guards |
| R10 | BR visitors see pt-PT text | Acceptable at pilot (PT only market); revisit when BR opens |

## 13. Review follow-ups

Fixed:

- M1: `recordClientEvent` checks the cached kill switch first (silent when off), then a per-isolate token bucket, then the DB rate limit; always returns `{ ok: true }`.
- M2: browser hooks require the kill switch (`ConsentContext.enabled`) plus consent; with the switch off no tracker import and no request.
- L2: `account_gate_done` counts once per cart (`gate:done:<cart token hash>`, 1 per day) and only when a cart token exists.
- R6 done: Global Privacy Control (`navigator.globalPrivacyControl === true`, `Sec-GPC: 1`) is treated as denied on client and server; silent, no extra banner text.
- Bag drawer: a deliberate open while auto-opened counts as user-initiated.
- Local migration drift for `shop_client_analytics_enabled()` repaired (local DB only); SQL tests L100/L101 extended.

Deliberately not done (owner decision):

- L1: the `rate_limit` key IP hash is unsalted SHA-256 (pre-existing); fix needs an `IP_HASH_SECRET` env var in production.
- L3: ERP masking `< 5` is cosmetic, consistent with other reports.
- L4: consent cookie has no `__Host-` prefix (cookie tossing; dev needs an http fallback).
- I1: counts include unpublished product ids.
- The kill-switch flag is cached up to 30 s per isolate.
- The gate flag lives in `sessionStorage`; worth one line in the privacy policy.
- Edge/WAF rate limit is unverified.
- `X-Forwarded-Host` trust is unverified.
