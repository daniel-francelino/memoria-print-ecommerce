# Analytics: one screen per analysis, plus country globe

Audience: owner (decisions), developer (implementing). Status: implemented (see Status block). Scope: navigation, layout, states, one new visual. No change to server functions, derive logic, SQL or permissions.

Builds on `analytics-layout-refactor.md` (done 2026-12-13: `AlertBanner`, `ReportBody` skeleton, `ReportTable`, `KpiRow`, disclosure) and answers the open point in `../espacos/analytics-space.md` ("tabs must become routes first").

## Status (2026-12-20)

Shipped: 8 routes and sidebar items, shared layout (`?days=`), Visão geral summary, skeletons and icons, country globe (`cobe`). Commits 9626e79, 0dcba0b, 166b8c3 plus small follow-ups.

Pending:
- `bun.lock` sync for `cobe` (`bun install`).
- Browser verification with `design-review`.
- Test of the period hook: needs `@testing-library/react` + `jsdom`, separate task.
- Dark-theme recolour of the globe.

Owner decisions:
- D1: `cobe`, country level only.
- D2: funnel fixed at 30 days, labelled with a chip (globe «Compras», Visão geral paid KPI).
- D3: tab strip and section select removed.
- D4: period resets to 30 on sidebar click.
- Consent: sidebar «Visitantes», page and Visão geral card «Visitantes com consentimento».
- D5-D7: plan defaults.

## Problem

- `/admin/analytics` is a single page with 7 tabs (`analytics-page.tsx`); the sidebar has one item, "Visão geral".
- Everything loads and renders inside one page; no per-analysis navigation, deep link or icon.
- Only 4 analytics files import `lucide-react`; tabs have no icons.

## 1. One route per analysis

| Sidebar item | Route | Icon | Source tab |
|---|---|---|---|
| Visão geral | `/admin/analytics` | `LayoutDashboard` | new summary |
| Tráfego | `/admin/analytics/traffic` | `Activity` | Tráfego |
| Países e cidades | `/admin/analytics/countries` | `Globe` | Países |
| Origens | `/admin/analytics/sources` | `Link2` | Sources |
| Funil | `/admin/analytics/funnel` | `Funnel` | Funil |
| Produtos e coleções | `/admin/analytics/items` | `Package` | Produtos e coleções |
| Rastreadores | `/admin/analytics/crawlers` | `Bot` | Rastreadores |
| Visitantes | `/admin/analytics/consent` | `ShieldCheck` | Visitantes com consentimento |

- Layout route `(analytics)/analytics/route.tsx`: gate `Action.Shop.View` (children inherit), render-status notices, period `Select`, "Sobre estes números" disclosure.
- Period lives in the search param `?days=` (values from `ANALYTICS_PERIOD_DAYS`), shared by all screens and linkable. Funil stays fixed at 30 days with its chip.
- `/admin/analytics` URL is unchanged. `analyticsNavigation` in `nav-config.ts` gets the items above, each with `action: Action.Shop.View`.
- Tab components are reused as page bodies; they are moved, not rewritten.

## 2. Visão geral (summary)

- `KpiRow`: visits, people vs robots, bag, paid (estimates labelled with `ESTIMATE_LABEL`).
- One shortcut card per analysis (icon, title, one-line description, link).
- Each card loads its own query with its own skeleton and error; one failure never blanks the page.

## 3. States and icons

- Skeleton shaped like the final blocks (KPI row plus card), per card, not per page. No bare "Carregando…".
- Empty and error states with icon plus text (`EmptyState`, `AlertBanner`); never colour alone.
- Icons on sidebar items, page headers, KPI items and shortcut cards. All strings stay in `analytics-texts.ts`.

## 4. Country globe

Card "Mapa" at the top of Países e cidades, above the table.

- Library: `cobe` (about 5 kB, WebGL, no dependencies, markers, MIT; no React component, so a small `canvas` wrapper). Alternatives: `react-globe.gl` (country polygons, heatmap; pulls Three.js, heavy) or a flat `d3-geo` map (light, accessible, not a globe). Verify bundle size and Cloudflare Workers SSR before installing.
- Client only: `React.lazy` plus render after mount, skeleton while loading.
- Data, no new query: visits per country from `getTrafficReport` (people group); purchases per country from the funnel (`paid` per country). Needs a static ISO-code to centroid table.
- Toggle "Visitas / Compras"; marker size proportional to the value, one colour per metric. Robots and AI excluded by default.
- Privacy: geographic views (countries, cities, globe markers, both metrics) use `GEO_MIN_CELL = 1`: every place with at least 1 visit is shown with its real count. `SMALL_CELL_LIMIT = 5` masking still applies to every other view.
- Accessibility: the globe is decorative; the country table stays next to it as the text alternative. Auto-rotation stops with `prefers-reduced-motion`. Marker colours must pass contrast on both themes.
- Cities are out of the first version: no coordinates are stored and city is an IP estimate with legal caveats (`city-dimension-*` audits).

## 4b. Map views (WP-G)

The country card has a view toggle: **Blocos** (default; tile map, one keyboard-focusable tile per country, brand ramp areia-escura to terracota-escura, text name and value on each tile) and **Globo** (the lazy `cobe` globe). Layout table: `tile-map-layout.ts`; countries without a tile are listed in text. If the globe cannot draw, the card falls back to tiles. Minimum is 1 occurrence (`GEO_MIN_CELL`). "Compras" stays fixed at 30 days. City bars and the city table need migration `20270225000100`; before it is applied, small cities show only in the table.

## Steps

1. Layout route and per-analysis routes; move tabs into pages; period as search param.
2. Sidebar items and icons in `nav-config.ts`.
3. Visão geral summary with per-card states.
4. State polish (skeletons shaped per screen, empty/error icons).
5. Globe card (separate step; can ship after 1 to 4).

Steps 1 and 2 go together; 3 needs 1; 5 needs 1.

## Preserved behaviour

- Gate `Action.Shop.View` on route, nav and `ShopFunnelPanel`; no new `Action`.
- Query keys, server functions, derive modules, SQL, small-cell masking, "estimativa, regras vN" labels, `NOTICE_OFF_*` and `CLIENT_OFF_*` conditions.
- No comments in code; code in English, UI in pt-BR.

## Verification

- `npm run typecheck`, `npm run lint`, `npm run format:check`; derive tests unchanged and green. No `npm run build`.
- `design-review` at 360, 768, 1366, 1920 on each screen in loading, empty, error and populated states; keyboard pass of sidebar, period select and globe toggle; user without `Shop.View` cannot reach any route.
- Globe: low-end device and reduced-motion check; confirm it renders only on the client.

## Decisions pending (owner)

- Q1. Visão geral as a summary (recommended) or a redirect to Tráfego?
- Q2. May the "Limite inferior" note move from always visible to the disclosure on every screen? (Q1 of the previous refactor, still open.)
- Q3. Globe at country level only, with `cobe`, as a separate step? Cities only if a coordinate source is approved.
- Q4. Tab "Visitantes com consentimento" renamed "Com consentimento"? (legal wording)
