# Code review: analytics routes PR1 (WP1 + WP2)

Scope: uncommitted tree vs HEAD. Validation run: `npm run typecheck` OK, `npm run lint` OK (0 warnings), `vitest run src/lib/analytics src/components/shared/admin/nav-config.test.ts` 7 files / 77 tests passed. No build run. No browser run, so UI behaviour is from code reading only.

Verdict: **CHANGES REQUESTED** (1 high functional bug; everything else passes).

## Findings

### H1 (high) Period setter navigates to the layout route, not the current screen
`src/components/analytics/overview/use-analytics-days.ts:5,9-11`

`analyticsRoute` is `getRouteApi("/admin/_app/(analytics)/analytics")`. In `@tanstack/react-router` 1.170.41, `RouteApi.useNavigate()` is `useNavigate({ from: this.fullPath })` (`route.js:131-132`), so `from` is `/admin/analytics`. `to: "."` resolves against `from`, not the current location. Changing the period on `/admin/analytics/countries`, `/sources`, `/items`, `/crawlers`, `/consent` or `/traffic` therefore navigates to `/admin/analytics?days=N` (the index placeholder). It does not stay on the screen. The index and traffic screens do not show this, but the other five do. This contradicts the stated requirement and WP2's acceptance. It is not caught by tests (no navigation test).

Fix (Developer): use the router-level `useNavigate()` with no `from`, so `.` resolves from the current location: `navigate({ to: ".", search: (prev) => ({ ...prev, days }), replace: true })`. Keep `useSearch` via `getRouteApi`; `RouteApi.useSearch` is fine.

### M1 (medium) Each period change pushes a history entry
Same file, line 11. The review focus asked for "no history spam". There is no `replace: true`, so each Select change adds a back-button step. Add `replace: true`.

### L1 (low) `TAB_OVERVIEW` is an unused export
`src/lib/analytics/overview/analytics-texts.ts` (`TAB_OVERVIEW`). Grep shows zero consumers. The nav title `"Visão geral"` is a literal in `nav-config.ts`. Remove it, or consider it only if WP3 uses it. Under the "no unused constants" rule, remove it now.

### L2 (low) `PERIOD_SEARCH_PARAM` exported but only used inside `period-search.ts`
`src/lib/analytics/overview/period-search.ts:7`. Drop `export`.

### L3 (info) Every analytics URL is rewritten with `?days=30`
`validateSearch` always returns `days`, so sidebar links without search land on `?days=30`. This is consistent with the "reset to 30 on sidebar click" decision. The default is canonical in the URL, not omitted. Acceptable. Note `days` is required in the output type, and typecheck passes.

## Checks requested

1. **Access control: PASS.** The `Action.Shop.View` gate is in `analytics/route.tsx:8` as `beforeLoad` on the pathless-free layout route `/admin/_app/(analytics)/analytics`. `routeTree.gen.ts` makes all 8 children (`/`, consent, countries, crawlers, funnel, items, sources, traffic) children of that route (`getParentRoute: () => AdminAppanalyticsAnalyticsRouteRoute`). A parent `beforeLoad` runs before child loading on both initial load and client navigation, and a throw prevents any child match. Children have no `beforeLoad` and no weaker or duplicate gate (grep shows only `route.tsx`). The old `index.tsx` gate was removed correctly (it is covered by the parent). Same `requireAction(context, ...)` call shape as the CMS routes. All 8 nav items carry `Action.Shop.View`. `ShopFunnelPanel` still does `can(auth, Action.Shop.View)` and `enabled` (`shop-funnel-panel.tsx:165-172`).
2. **period-search.ts: PASS on parsing, FAIL on setter (H1).** Never throws. `7|30|90|365` as number or numeric string pass. `""`, whitespace, `NaN`, arrays, `null`, `undefined`, objects, `"abc"`, `"31"` fall back to 30. Accepts odd-but-harmless numerics such as `"30.0"` and `"0x1E"`; this is ignorable. It is unit-tested. `setDays` goes through `parsePeriodSearch`, so values stay in the allowlist. Setter: see H1/M1.
3. **Behaviour preserved: PASS.** `Notices` is copied verbatim (off, error, lower-bound, same `QueryKey.ShopRenderStatus` and queryFn). Disclosure (Collapsible, `forceMount`, ids), `PERIOD_NOTE` and the funnel chip and note are preserved. The chip is correctly kept while the period select and period note are hidden on the funnel screen. Tabs receive `days` as a number, so queries keyed by `days` (including the city drilldown) are unchanged. Old default state 30 equals the new default. The old tab-strip scroll effect is gone together with the strip, as decided. Minor: the funnel screen's `AnalyticsScreen` is the only caller with `showPeriod={false}`; the disclosure trigger still renders. Fine.
4. **`client` renamed `consent`: correct.** `analytics-zone.test.ts:58-62` matches `(^|/)(client|entry-client|router)\.tsx?$` over all of `src` and asserts no analytics references. `analytics/client.tsx` would match and trip ZN-02. That is a false positive for the intent (a bundle entry point), but the guard intent (analytics never in client entry or root) is respected by the rename, and the test file was not touched. The `/consent` URL and the title `TAB_CLIENT` match the owner decision. Optional follow-up: scope the test regex to `src/` root entries. Not required here.
5. **nav-config: PASS.** Exact match only on Visão geral (`exact: true`); others use prefix match via `isActive`. Titles equal the text constants ("Países e cidades" = `TAB_COUNTRIES`, "Com consentimento" is a nav-only shorter title, which differs from `TAB_CLIENT`; this matches the owner's TAB_CLIENT-unchanged decision and is pinned by the test). `shared` does not import analytics; titles are literals pinned by `nav-config.test.ts`. New icons (`Activity`, `Bot`, plus existing `Globe`, `Link2`, `Package`, `ShieldCheck`, `LayoutDashboard`, `Funnel`) compile. The import order in `nav-config.ts` is not alphabetical (`Bot` before `Blocks`), cosmetic; prettier/lint pass.
6. **Hygiene: PASS except L1/L2.** No comments, English identifiers, pt-BR UI strings from constants. `SECTION_LABEL` removed, no leftover references, `AnalyticsPage` has no references. `routeTree.gen.ts` diff contains only the layout route plus 7 new children and the index re-parenting (id `/`, path `/`), consistent with generator output. No signs of hand editing. Note: `routeTree.gen.ts` appears as modified, not staged, which is fine.
7. **Mobile sheet and breadcrumbs: no regression found.** The sidebar space is chosen by `inAnalyticsSpace(pathname)` (prefix `/admin/analytics/`), so the sub-routes stay in the analytics space. `AnalyticsScreen` sets `PageHeader` breadcrumbs `[Analytics, title]` per screen. Not verified in a browser.

## Recommended before merge
Fix H1 and M1 (one-line change in `use-analytics-days.ts`), remove L1/L2, and ideally add a small router-level test for the setter (memory history, navigate on `/countries`, assert pathname unchanged).
