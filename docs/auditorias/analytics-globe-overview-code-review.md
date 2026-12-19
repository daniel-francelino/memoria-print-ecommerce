# Code review: analytics globe (WP5/WP6) and Visão geral (WP3), commits 9626e79 and 0dcba0b

Scope: the two commits only. Validation on the working tree (WP4 edits may be present, none broke it): `npm run typecheck` clean, `npm run lint` clean (max-warnings 0), `npx vitest run src/lib/analytics src/components/shared/admin/nav-config.test.ts` 9 files / 103 tests pass. No build run.

## Verdict

Approve with required follow-ups (no High findings). Two Medium items to fix before merge or track explicitly: lockfile out of sync, and the consent title decision.

## Findings

### Medium

M1. `bun.lock` not updated for `cobe` (`package.json:90` has `"cobe": "^2.2.1"`, `bun.lock` has no entry). A frozen-lockfile install (CI, Lovable, Cloudflare build) fails or resolves differently. Fix: run `bun install` and commit the lockfile (needs owner OK for the install; not done here).

M2. Consent title mismatch contradicts plan D8. Plan section 5 D8: keep `TAB_CLIENT` ("Visitantes com consentimento") as page title and sidebar label until the owner/legal answers. `nav-config.ts:293` uses "Com consentimento" and `nav-config.test.ts:114` asserts `TAB_CLIENT` is not equal to it, which pins the divergence. Visão geral card and page header say the long text, sidebar the short one. Also legal wording. Decide one; if the short one is chosen, change `TAB_CLIENT` and the test; otherwise align the sidebar.

M3. Globe colours are read once at creation (`globe-canvas.tsx:165-168`) and never refreshed. The theme is light only today (`src/styles.css` has no dark block), so no visible bug, but a future theme switch leaves a stale globe (plan WP5 asked for no problems on theme switch). Hex parse is fine: custom properties resolve `var()` at computed-value time, and fallbacks equal the token hexes. Track as debt, or call `update({ baseColor, ... })` on a theme signal.

### Low

L1. Crawlers card label/value mismatch: `overview-page.tsx:342` labels the KPI `OVERVIEW_TOP_CRAWLED` "Página mais lida por robôs" but the value is `KIND_LABEL[top.kind]`, a page type ("Produto", "Coleção"), not a page. Suggest "Tipo de página mais lido por robôs".

L2. `globe-texts.ts` duplicates the role of `analytics-texts.ts` (plan said texts go in `analytics-texts.ts`); it exists because of `FUNNEL_DAYS`/`SMALL_CELL_LIMIT` imports, which `analytics-texts.ts` already does too (`FUNNEL_FIXED_CHIP` uses `FUNNEL_DAYS`). `GLOBE_EMPTY_PAID` re-states the 30-day wording instead of reusing the chip. Consolidate for consistency; not blocking.

L3. Unused-exports hygiene: `ScreenPath` and `FixedPeriodChip` (`overview-cards.tsx:13,22`), `CountryCentroid` and `GlobePaidRow`/`GlobeVisitRow` are exported but only used in their own file or file pair; `GlobeMarker.value` is never rendered (fine, it is only a test/derive field and is not displayed). Drop `export` where not needed.

L4. Funnel KPI errors on Visão geral show the error text as a hint with no retry (`overview-page.tsx:119-125,149`). Retry exists on the funnel card below (`CardBody` to `ReportBody`), so recovery is possible; acceptable.

L5. `globe-canvas.tsx:84` probes `getContext("webgl2") ?? getContext("webgl")` with default attributes before cobe; cobe then reuses that context and its own `context` options (alpha, depth false, etc.) are ignored (`cobe` source: `getContext("webgl2",a)` returns the existing one). Harmless (small extra depth buffer). `prefers-reduced-motion` is read once, not subscribed to changes. A lost context (`globe-canvas.tsx:134-138`) permanently switches the card to the unavailable state until reload; no `webglcontextrestored` handling. Acceptable for v1.

L6. `countries-tab.tsx` GlobeSection and Visão geral both mount the funnel query with the same key `[QueryKey.ShopFunnel]` and same queryFn as `shop-funnel-panel.tsx:167-168`: cache shared, fine. Toggling to a metric with zero markers unmounts and re-creates the WebGL context on return (`country-globe-card.tsx:117,121`); cobe `destroy` does not call `loseContext`, so rapid toggling relies on GC. Minor.

L7. Centroid tests check ranges and coverage only, not sign/order per country (`country-centroids.test.ts`). Spot check below passed. A small pinned sample (PT, BR, AU, US) would catch a swapped tuple.

## Checks by focus area

1. Privacy and masking: PASS.
   - `globe-markers.ts:41-70`: entries are summed per code first (so masking applies to the real total, test `sums repeated codes before masking`), buckets dropped (`isCountryBucket`), missing centroid dropped, then `value > 0 && !isSmallCell(value)` for both visits and paid. Visits use `person` only (`entriesOf`, `GlobeVisitRow.person`; `countryRowsOf` split by actor).
   - No masked value leaks: markers carry only code, location, size, value; the canvas is `aria-hidden` (`globe-canvas.tsx:192`), there is no tooltip, the text is only `globeSummaryOf(markers.length)` (visible count), a static mask note and legend (`country-globe-card.tsx:131-141`). Size is normalized to the visible maximum, and masked entries are excluded before the maximum is computed. The count of visible countries is the only aggregate and reveals nothing about masked cells.
   - Paid per country now on the globe: the query is `enabled: can(auth, Action.Shop.View)` (`countries-tab.tsx:219-224`) and the whole analytics area already requires `Shop.View` at the route. The funnel screen shows the same per-country paid counts raw (`shop-funnel-panel.tsx:53,75`), so the globe is stricter, not looser; a country with 1-4 paid is visible in the funnel table and absent on the globe (consistent with the plan, noted in the mask note). No new exposure beyond what `Shop.View` already sees.
2. Access: PASS. `paidEnabled=false` forces `metric` to Visits and hides the Compras toggle (`country-globe-card.tsx:69,96`); the funnel query is disabled so no request is made. In Visão geral `FunnelKpis`/`FunnelCard` return null when not allowed after the hook call (hook order stable), same key and gate as `ShopFunnelPanel`. Disabled queries stay `isPending`, but `paidBlocked` cannot be reached when `paidEnabled` is false.
3. cobe, SSR, Workers: PASS. `globe-canvas.tsx` only has `import type` from cobe (erased); cobe is loaded by `import("cobe")` inside `useEffect` (`:149`); the component is `React.lazy` + `Suspense` and rendered only after `mounted` (effect-set) in `country-globe-card.tsx:30,79,120`, and the card is not used on the index. Cleanup (`:180-187`) sets `disposed`, disconnects both observers, removes both listeners, cancels rAF and calls `destroy()`; the late-resolving import checks `disposed`. rAF is paused when hidden/offscreen, and no loop at all under reduced motion. cobe 2.2.1 API verified against `node_modules/cobe/dist/index.d.ts`: default export `createGlobe(canvas, opts)`, `Globe { update, destroy }`, `Marker { location: [lat, lng], size }` (lat first, matches `CENTROID_LAT_INDEX=0`), and every used option (`mapFade`, `shading`, `mapColor`, `markerElevation`) exists in 2.2.1. Lockfile gap: M1.
4. Visão geral: PASS with notes. Each card owns its query through `CardBody`/`ReportBody` with its own skeleton, error (with retry via `refetch`) and `EmptyState`, so one failure does not blank the others. Query keys and queryFns match the screens exactly: traffic `[ShopTraffic, days]` (traffic, countries, crawlers tabs), sources `[ShopSources, days]`, items `[ShopItems, days]`, client events `[ShopClientEvents, days]`, funnel `[ShopFunnel]`; duplicates (traffic used 4 times) deduplicate. `days` is passed to every `Link` (`overview-cards.tsx:54`). The funnel KPIs and card carry `FUNNEL_FIXED_CHIP`; period KPIs carry the rules label. Values reuse the screens' derive functions and `cellOf`, so they cannot contradict (funnel totals are raw on both). No new server function or query. Note L1 for one wording error.
5. Centroids: PASS. Spot check (lat, lng): US 37.09,-95.71; BR -14.24,-51.93; PT 39.40,-8.22; JP 36.20,138.25; AU -25.27,133.78; ZA -30.56,22.94; AR -38.42,-63.62; CA 56.13,-106.35; MX 23.63,-102.55; NZ -40.90,174.89; DE 51.17,10.45; IN 20.59,78.96; CN 35.86,104.20; RU 61.52,105.32; EG 26.82,30.80. All correct for sign and order. `centroidOf` uses `Object.hasOwn`, safe against prototype keys (tested). Tests cover full `libphonenumber-js` coverage, ranges, key shape.
6. Hygiene: PASS except L2, L3, M2. No code comments, English identifiers, UI strings in constants (the `GLOBE_*` texts, `OVERVIEW_*`), ESLint boundaries pass. H1 fix verified below.

## H1 from the earlier review: fixed and complete

`use-analytics-days.ts:8-12` now uses the router-level `useNavigate()` (no `from`) with `to: "."` and `search: (prev) => ({ ...prev, days })`, `replace: true`. `to: "."` therefore resolves against the current location (the active leaf), so changing the period on `/countries` etc. stays on that screen and preserves other search keys; the earlier bug came from `RouteApi.useNavigate()` setting `from` to the layout. The setter is called with `parsePeriodSearch({ days: value }).days` (`analytics-layout.tsx:76`), so values stay in the allowlist. Residual: there is still no router-level test asserting the pathname is unchanged after the setter; recommended as a small follow-up (runtime/browser check was not performed in this review).

## Summary

No blocking defects. Fix M1 (`bun install`) and decide M2 (consent title) before merge; the rest is polish. Privacy of the globe is correct and stricter than the funnel table; SSR/Workers handling of cobe is sound.
