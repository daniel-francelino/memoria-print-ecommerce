# Plan: Analytics screens and country globe

Audience: coordinator (delegation), developers, reviewers. Status: implemented, except the pending items listed in `analytics-screens-and-globe.md` (Status block). Design: `analytics-screens-and-globe.md`. Rules: `AGENTS.md`, `.claude/CLAUDE.md` (no code comments, code in English, UI pt-BR, texts in constants, no `npm run build`, never edit `src/routeTree.gen.ts`, no edits to existing migrations).

## 1. Verified current state (differences from the design doc)

- The layout refactor is already implemented: `AlertBanner`, `KpiRow`/`KpiItem` (`src/components/shared/admin/`), `ReportTable`, `ReportBody` with `skeleton` prop, `Collapsible` disclosure, and a section `Select` below `lg` are all in `analytics-page.tsx` and its tabs. The "Problem" section of the design doc is partly stale. Do not redo that work.
- Single route today: `src/routes/admin/_app/(analytics)/analytics/index.tsx` (gate `requireAction(context, Action.Shop.View)`, id `/admin/_app/(analytics)/analytics/`). There is no `route.tsx` layout anywhere under `admin`; other spaces (site) guard each route file on its own. The layout route is therefore new for this repo (`_app.tsx` is the only layout, it does auth).
- Tab bodies already take only `days` and own their queries: `TrafficTab`, `CountriesTab`, `SourcesTab`, `ItemsTab`, `CrawlersTab`, `ClientEventsTab`; `ShopFunnelPanel` takes no props.
- `analyticsNavigation` (`nav-config.ts:244`) has one item (`Funnel` icon). `NavItem.to` is typed `keyof FileRoutesByTo`, so new items only typecheck after the route tree is regenerated. The sidebar `Link` (`app-sidebar.tsx:83`) passes no `search`, so `?days=` is dropped on every sidebar click.
- `nav-config.test.ts` already exists (the design doc `analytics-space.md` says it does not).
- No `cobe` or `d3-geo` in `package.json`. npm lists `cobe@2.2.1` (about 26 kB unpacked). No centroid data exists in the repo (`src/lib/shared/countries.ts` has codes and names only).
- `analytics-space.md` still says "do not add `/admin/analytics/...` sub-routes" and "tabs stay local state". It must be updated in WP8.

### Contradictions and risks in the design doc

1. **Funnel is fixed at 30 days** (`FUNNEL_DAYS`, `getShopFunnel()` takes no period). The doc wants the globe "Compras" metric and the Visão geral "paid" KPI to share `?days=` with visits. They cannot, with existing data. See section 3 and decision D2.
2. **Small-cell masking is not applied to funnel country rows today** (`shop-funnel-panel.tsx` renders raw `paid`; only the gate table masks). The doc says masking "still applies" to the globe. For the globe it must be applied explicitly to both metrics (paid included), which is new behaviour for paid.
3. **Traffic country codes include buckets** `XX`, `T1`, `ZZ` (`CountryBucket`). They have no centroid and must be excluded (`isCountryBucket`).
4. **Period on `/funnel`**: the layout owns the period `Select`, but Funil ignores it. The select must be hidden or replaced by the existing `FUNNEL_FIXED_CHIP` on that route, otherwise it looks active but does nothing (this was M4 of the previous refactor).
5. **Sidebar active state**: only "Visão geral" has `exact: true`. Child items must not use `exact` unless needed; `Países e cidades` is `/countries`. Visão geral must stay `exact` or it lights up on every screen.
6. **`PAGE_TITLE` is "Análise da loja"** and the breadcrumb group "Analytics"; each page needs its own `PageHeader` title. Reuse the `TAB_*` constants as titles, do not invent new ones.
7. Doc table says the "Sources" tab; the UI label is already "Origens" (`TAB_SOURCES`). Use "Origens".
8. The layout-refactor doc's tab strip and section `Select` become redundant once the sidebar has one item per analysis. Recommendation: remove both (D3).

## 2. Work packages (dependency order)

Order: WP0 (decisions) then WP1+WP2 (together) then WP3, WP4, WP5 (parallel, after WP1) then WP6 (after WP1 and D1/D2) then WP7 (tests) and WP8 (docs). Review gates in section 6.

### WP1. Layout route, per-analysis routes, period search param
- Agent: developer. Blocks: D3 (tab strip), nothing else.
- Objective: one route per analysis, shared period via `?days=`, behaviour of each screen unchanged.
- Create:
  - `src/routes/admin/_app/(analytics)/analytics/route.tsx`: `createFileRoute("/admin/_app/(analytics)/analytics")` with `beforeLoad` gate `Action.Shop.View` (children inherit; remove duplicate gates from children), `validateSearch` returning `{ days }` (default `DEFAULT_ANALYTICS_DAYS`, accepts only values in `ANALYTICS_PERIOD_DAYS`, invalid value falls back to default, never throws), `component: AnalyticsLayout`. Follow the pure-parser pattern of `parseSettingsSearch` in `src/lib/site/shop/account/account-settings.ts`: put the parser in `src/lib/analytics/overview/period-search.ts` so it is unit-testable.
  - Child routes: `traffic.tsx`, `countries.tsx`, `sources.tsx`, `funnel.tsx`, `items.tsx`, `crawlers.tsx`, `client.tsx` in the same folder. Each: `head: adminHead(<title constant>)`, component rendering `PageHeader` (title, icon, breadcrumbs `[{label: BREADCRUMB_GROUP}, {label: title}]`) plus the existing tab component. Funnel renders `FUNNEL_FIXED_CHIP`/`FUNNEL_NOTE` plus `ShopFunnelPanel` (already inside the funnel tab block of `analytics-page.tsx`).
  - `src/components/analytics/overview/analytics-layout.tsx`: toolbar (period `Select` writing `?days=` through `navigate({ search })`, "Sobre estes números" `Collapsible`) and `Notices`, all moved from `analytics-page.tsx` lines 87-160, then `<Outlet />`. Hide the period select on the funnel route (use route match).
  - `src/components/analytics/overview/use-analytics-days.ts`: hook reading `days` via `getRouteApi("/admin/_app/(analytics)/analytics").useSearch()`.
- Modify: `index.tsx` (becomes the summary in WP3; in WP1 it renders a placeholder that keeps the old Traffic body to avoid a dead route), `analytics-page.tsx` (delete after contents are moved; `AnalyticsPage` is imported only by `index.tsx`), `analytics-texts.ts` (new constants: per-screen page descriptions, route titles; keep existing values).
- Route tree: `src/routeTree.gen.ts` is generated by the TanStack Start/router plugin (`@tanstack/router-plugin`, run by `vite dev`). Never hand-edit. The developer starts `npm run dev` once, waits for the regeneration, and stops that process (the tool must stop only what it started). If the environment denies this, hand back to the coordinator. The regenerated file is part of the diff and must be reviewed only for the new routes.
- Constraints: query keys, server functions, derive, SQL untouched. Cities drilldown state (`cityChoice` keyed by `days`) keeps working. No cross-space import. Period must survive within a screen, and must survive navigation between screens (see D4).
- Acceptance: all 8 URLs open for a user with `Shop.View`; a user without it is redirected on every URL (including typing `/admin/analytics/funnel`); `?days=7|30|90|365` selects the period, `?days=999` or `?days=abc` falls back to 30; changing the period updates the URL and every screen's queries; Funil shows the chip and no period select; deep link to `/admin/analytics/countries?days=90` works after reload.
- Validation: `npm run typecheck`, `npm run lint`, `npm run format:check`, `npx vitest run src/lib/analytics`. Not `check:consistency` (no SQL/enum change).

### WP2. Sidebar items and icons
- Agent: developer. Ship in the same PR as WP1 (typecheck needs the regenerated tree).
- Modify `src/components/shared/admin/nav-config.ts`: replace the single item in `analyticsNavigation` with 8 items, all `action: Action.Shop.View`: Visão geral (`LayoutDashboard`, `exact: true`, already imported), Tráfego (`Activity`), Países e cidades (`Globe`, imported), Origens (`Link2`, imported), Funil (`Funnel`, imported), Produtos e coleções (`Package`, imported), Rastreadores (`Bot`), Com consentimento (`ShieldCheck`, imported). Add `Activity` and `Bot` imports (verify they exist in `lucide-react@0.575`). Titles come from the same constants as the page titles; since `nav-config.ts` is in `shared`, it cannot import from `@/lib/analytics/...` (ESLint boundary `shared` forbids `analytics`). Keep the literals in `nav-config.ts`, as the other items do, and keep the page titles in `analytics-texts.ts` equal to them (covered by the test in WP7).
- Optional grouping (ux-ui-designer, D5): one unlabelled section with all items, or two sections ("Resumo", "Análises"). Default: one section.
- Constraints: no new `Action`; do not touch `space-switcher.tsx`/`app-sidebar.tsx` unless D4 needs a `search` pass-through.
- Acceptance: sidebar shows 8 items with icons for `Shop.View`; active item correct on each route and Visão geral inactive on children; none shown without the action; mobile sheet closes on navigation (existing behaviour).
- Validation: as WP1.

### WP3. Visão geral summary
- Agent: developer, with `ux-ui-designer` for the card layout (can run first as `/design-plan`, short). Depends on WP1. Blocks: D1, D2.
- Objective: `index.tsx` shows a KPI row and one shortcut card per analysis, each card with its own query, skeleton and error.
- Create: `src/components/analytics/overview/overview-page.tsx`, `overview-cards.tsx` (card shell: icon, title, one-line description, `Link` to the screen carrying the current `days`), and one small component per card that owns its query.
- Data (reuse query keys exactly so the cache is shared with the screens): visits and people vs robots from `getTrafficReport` key `[QueryKey.ShopTraffic, days]` via `trafficSummaryOf`/`countryRowsOf`; bag from `getBagCountryReport` key `[QueryKey.ShopTraffic, BAG_COUNTRY_KEY, days]` (period-aware sum) or the funnel (30 d); paid from `getShopFunnel` key `[QueryKey.ShopFunnel]` (30 d, see D2). Funnel gate: `can(auth, Action.Shop.View)` as in `ShopFunnelPanel`.
- Constraints: the KPI that mixes periods must be labelled with the period it covers (reuse `FUNNEL_FIXED_CHIP`); estimates carry `ESTIMATE_LABEL`; small-cell values go through `cellOf`; no new query or server function. One failing card must not blank the others (each uses `ReportBody` with its own `skeleton`).
- Acceptance: each card shows skeleton, then data, empty (`EmptyState` with icon) or error with retry, independently (verify by blocking one request); every card link opens its screen with the same `?days=`; no number in the KPI row contradicts the same number on its screen.
- Validation: as WP1.

### WP4. State polish across screens
- Agent: ux-ui-designer (spec, short) then developer. Depends on WP1. Parallel with WP3 and WP5.
- Objective: skeletons shaped like the final blocks (KPI row plus card) instead of the generic `ListSkeleton rows={3}`; icons on page headers, KPI items and empty states; empty states with icon plus text.
- Files: `src/components/shared/admin/skeletons.tsx` (check for a reusable block first), `report-body.tsx` (default `skeleton`), each tab file (pass a screen-shaped `skeleton` to `ReportBody`), `kpi-row.tsx` (optional `icon` prop, `aria-hidden`), `analytics-texts.ts`.
- Constraints: `KpiRow` is shared (`shared/admin`), so an `icon` prop must be optional and not change other callers; `role="status"` and an accessible label on skeletons; never colour alone for state; respect `prefers-reduced-motion` (the `Skeleton` primitive is shared, confirm, do not change globally).
- Acceptance: no layout jump between loading and loaded at 360 and 1366 widths; every empty and error state has icon plus text; no regression of the `NOTICE_OFF_*`/`CLIENT_OFF_*` conditions.
- Validation: as WP1.

### WP5. Country centroid table and globe component (isolated, no wiring)
- Agent: developer. Depends on D1 (library choice and install approval). Can start in parallel with WP3/WP4 since it does not touch routes.
- Create:
  - `src/lib/analytics/overview/country-centroids.ts`: `Record<string, readonly [lat, lng]>` keyed by ISO 3166-1 alpha-2, covering every code `libphonenumber-js` returns (reuse `getCountries()` from `src/lib/shared/countries.ts` to check completeness in the test). Static data, constants for the tuple indices, no network. It lives in the analytics space; promote to `shared` only if another space needs it.
  - `src/lib/analytics/overview/globe-markers.ts`: pure function `globeMarkersOf(visitRows, paidRows, metric)` returning `{ code, location, size, value }[]`. Rules: only `person` group for visits; drop buckets (`isCountryBucket`), drop codes without centroid, drop `isSmallCell` values and zero; size proportional to value (normalized to the maximum, clamped to min and max constants).
  - `src/components/analytics/overview/globe-canvas.tsx`: the `canvas` wrapper (client only, see section 4).
  - `src/components/analytics/overview/country-globe-card.tsx`: `SectionCard` "Mapa", `ToggleGroup` or radio (shared `toggle-group.tsx` exists) "Visitas / Compras", skeleton, text fallback.
  - Texts in `analytics-texts.ts`.
- Constraints: see section 4 for SSR; decorative canvas (`aria-hidden`), country table is the text alternative; auto-rotation off with `prefers-reduced-motion`; marker colours pass contrast in both themes (use theme tokens read at runtime, or a fixed pair verified by `design-review`); pause the render loop when the tab is hidden or the card is off screen; dispose the WebGL context on unmount.
- Acceptance: unit tests for markers (masking, buckets, missing centroid, sizing, empty); the component renders nothing heavy on the server; no console errors on theme switch or fast route change; the card never throws if WebGL is unavailable (shows `EmptyState` with the table message).
- Validation: typecheck, lint, format:check, `npx vitest run src/lib/analytics`.

### WP6. Wire the globe into Países e cidades
- Agent: developer. Depends on WP1 and WP5; blocked by D2 for the Compras metric.
- Modify `countries-tab.tsx` (`CountriesContent`): insert `CountryGlobeCard` above the table `SectionCard`. Visits come from the already loaded `report.rows` (no new request). Paid per country comes from a `useQuery({ queryKey: [QueryKey.ShopFunnel], queryFn: () => getShopFunnel(), enabled: can(auth, Action.Shop.View) })` inside the card, so the Compras toggle degrades independently (own `ReportBody`/error).
- Constraints: mixed periods must be explicit: with "Compras" selected show `FUNNEL_FIXED_CHIP` in the card (D2 option A). No new server function unless D2 option B is chosen.
- Acceptance: toggle works by keyboard; masked countries are absent from the globe but still listed (as `< 5`) in the table; selecting 7 vs 365 days changes Visitas markers; Compras markers do not change with the period and say so; with counting off or zero rows the card shows an empty state, not a blank canvas.
- Validation: as WP5.

### WP7. Tests
- Agent: test-engineer (`test-designer` first only if the coordinator wants a case list). After WP1, WP2 and WP5.
- Update `src/components/shared/admin/nav-config.test.ts`:
  - `shows the overview item with shop.view` currently asserts exactly `["Visão geral"]`: change to the 8 titles in order (use constants, no loose strings).
  - Add: every analytics item has `action === Action.Shop.View`; every `to` starts with `/admin/analytics`; no duplicate `to`; only Visão geral has `exact`; `inAnalyticsSpace` still matches children `/admin/analytics/funnel` and rejects `/admin/analytics-x` (existing test uses `/traffic`, keep); active state: `isActive` on `/admin/analytics/traffic` is true only for Tráfego.
  - Keep the ERP-exclusion test (add: ERP `navigation` contains no `/admin/analytics/*` target).
- Add `src/lib/analytics/overview/period-search.test.ts` (default, allowed values, invalid string, array, negative) and `globe-markers.test.ts`, `country-centroids.test.ts` (every `getCountries()` code has a centroid, latitude in -90..90, longitude in -180..180).
- Existing derive tests must remain unchanged and green. `src/lib/site/shop/analytics-zone.test.ts` scans paths; new files under `src/lib/analytics/` and `src/components/analytics/` are inside the scanned dirs, confirm it still passes.
- Validation: `npx vitest run`, typecheck, lint, format:check.

### WP8. Docs
- Agent: developer (or the coordinator). Last.
- Update `docs/espacos/analytics-space.md` (sub-routes now exist, sidebar has 8 items, `?days=`), mark `analytics-layout-refactor.md` as done if not already, add a short status line to `analytics-screens-and-globe.md`. English, minimal.

## 3. Globe data flow

| Metric | Existing source | Period | Notes |
|---|---|---|---|
| Visits per country | `getTrafficReport({days})`, key `[QueryKey.ShopTraffic, days]`; rows `{day, country_code, kind, actor, total}`; aggregate with `countryRowsOf` and use `.person` (already loaded by `CountriesTab`, same key so no extra request) | `?days=` | Exclude `XX`, `T1`, `ZZ`; apply `isSmallCell` |
| Paid per country | `getShopFunnel()`, key `[QueryKey.ShopFunnel]`; rows `{country_code (A-Z two letters), event, total}`; `funnelRowsOf(...).paid` per country | fixed 30 days, ignores `?days=` | Already available, no new query. Funnel country codes are two letters only (no buckets). Not masked today: mask in the globe |
| Bag per country (alternative) | `getBagCountryReport({days})`, key `[QueryKey.ShopTraffic, BAG_COUNTRY_KEY, days]` | `?days=` | Period-aware, but it is bag, not purchase |

D2 options for "Compras":
- A (recommended for v1): use the funnel `paid`, fixed 30 days, labelled in the card with `FUNNEL_FIXED_CHIP`. No SQL, no new server function.
- B: a period-aware paid-per-country query. It needs a new migration (new SQL function `shop_*_report` with `has_action`-style gate, or extending the funnel RPC), a new server function and zod schema, `npm run check:consistency`, `npm run db:types`, and reviews by `security-analyst` and `data-integrity-auditor`. Only if the owner insists on period parity. Do not edit existing migrations.
- C: offer "Sacola" (bag, period-aware, existing query) instead of "Compras" until B exists.

Centroid table: `src/lib/analytics/overview/country-centroids.ts` (static, analytics-local). Cities are out of scope, as in the design doc.

## 4. cobe, SSR and Cloudflare Workers

- Admin pages are server-rendered by TanStack Start on Cloudflare Workers (Nitro on build). WebGL, `canvas` and `window` do not exist on the server. Rule: no top-level `import "cobe"` in any file reachable from a route. Load it with a dynamic `import("cobe")` inside `useEffect`, after mount, so it is never evaluated on the Worker.
- Lazy loading: put the globe behind `React.lazy` + `Suspense` (fallback: skeleton shaped like the card) so the roughly 26 kB (unpacked, to be measured) chunk is only fetched on `/admin/analytics/countries`. Do not use it in Visão geral.
- Render the card shell and the table on the server; mount the canvas only after hydration (state `mounted` set in an effect) to avoid hydration mismatch.
- Check before install (D1): current `cobe` API (v2 differs from the 0.6 examples: marker format, `createGlobe` signature, `update`, `destroy`), license MIT, no Node-only dependencies, and that the Vite dev server and the Workers bundle do not pull it into the server graph. Verification is by `typecheck`, `lint` and the browser; no `npm run build`.
- Lifecycle: `destroy()` on unmount, handle `webglcontextlost`, `ResizeObserver` for width, `devicePixelRatio` capped, stop on `document.hidden`, no animation when `prefers-reduced-motion: reduce`.
- Fallback if D1 rejects `cobe`: flat `d3-geo` map (SVG, SSR-safe, accessible, needs a TopoJSON file, about 100 kB). Not recommended for the "globe" request; mention only as plan B.

## 5. Open decisions that block packages

| Id | Question | Blocks | Recommendation |
|---|---|---|---|
| D1 | Approve adding `cobe` (dependency install) and the globe in this scope (doc Q3) | WP5, WP6 | Yes, country level only, separate PR after WP1-WP4 |
| D2 | "Compras" on the globe and Visão geral "paid": fixed 30 days (A), new period-aware query (B) or "Sacola" (C) | WP3 (paid KPI wording), WP6 | A, labelled |
| D3 | Remove the tab strip and the section `Select` now that the sidebar lists every analysis | WP1 | Remove both; breadcrumbs plus sidebar are the navigation |
| D4 | Keep `?days=` when clicking sidebar items (needs a `search` pass-through in shared `app-sidebar.tsx`, typed against a union of routes, or a session-stored period) or accept a reset to 30 days on sidebar clicks | WP1/WP2 | Accept reset in v1 (default 30); in-page links (shortcut cards) carry `days`. Revisit if owners complain |
| D5 | Sidebar grouping (one section vs "Resumo / Análises") | WP2 | One section |
| D6 | Visão geral as summary (doc Q1) | WP3 | Summary |
| D7 | Move "Limite inferior" note into the disclosure on every screen (doc Q2) | WP1 (layout notices) | Open since the previous refactor; if unanswered keep it visible in the layout (current behaviour) |
| D8 | Rename tab "Visitantes com consentimento" to "Com consentimento" (doc Q4, legal wording) | WP1/WP2 titles | Needs owner/legal answer; until then keep the current `TAB_CLIENT` text as page title and sidebar label |

## 6. Review plan

- `code-reviewer`: after WP1+WP2 (routing, gate on layout, search parsing, no behaviour change, shared files touched), after WP3-WP4, after WP5-WP6.
- `design-review` (`/design-review`) at 360, 768, 1366, 1920 for each of the 8 screens in loading, empty, error and populated states; keyboard pass of sidebar, period select, globe toggle; light and dark theme contrast of globe markers; reduced-motion; low-end device check for the globe.
- Gate check by the reviewer (manual): a user without `Shop.View` is denied on each new URL (layout `beforeLoad` runs for children) and sees no nav items.
- `security-analyst` and `data-integrity-auditor`: not required for D2-A (no new query, no new data exposure, the funnel and traffic data are already shown to the same permission). Required if D2-B is chosen (new SQL function and RPC), or if masking rules change. Small-cell masking of paid in the globe is a privacy-adjacent change: `code-reviewer` must verify it explicitly.
- No payment, webhook or checkout zone is touched, so the e-commerce critical-zone flow is not triggered.

## 7. Suggested delivery

1. PR 1: WP1+WP2 (+WP7 nav tests, period-search test). 2. PR 2: WP3+WP4. 3. PR 3: WP5+WP6 (+WP7 globe tests) after D1/D2. 4. WP8 docs with PR 3.
