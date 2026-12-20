# Analytics space

Status: implemented (space, sub-routes, globe) · Owner: product owner · Date: 2026-12-13 · Updated 2026-12-20. Sections below keep the original proposal; the URL and sidebar sections are current.

## Problem

- Store analytics lives inside the ERP: nav item «Análise da loja» in group «Operação» (`src/components/shared/admin/nav-config.ts`), route `/admin/analytics` (`src/routes/admin/_app/(erp)/analytics/index.tsx`). [E]
- The owner wants analytics as its own top-level space, like Site (`/admin/site`), switchable from the space switcher, holding all analyses. [D]

## Goal

- One space «Análises» that holds every analysis of the store, with its own sidebar.
- No broken links: `/admin/analytics` keeps its URL.
- No new permission and no change in who can see the data.

## Scope

### In scope (now)

- Store analytics tabs: Tráfego, Países, Origens, Funil, Produtos, Robôs, Eventos do cliente (`src/components/erp/analytics/analytics-page.tsx`). [E]
- Space shell: sidebar, space-switcher tile, route group, `match` rule so the ERP tile is not highlighted here.
- Remove `ShopFunnelPanel` from `/admin/orders`: no analytics in the ERP (owner decision).

### Out of scope (later or other owner)

- Reports (`/admin/reports`, «Relatórios», group «Finanças»). Recommendation: **keep in Finanças now, move later**. Reasons: it is a financial report (sales, profit, cash), gated by `reports.view`, `reports.view_profit` and `payments.view` (cash tab), and the owner's request is about store analytics. Moving it now would mix finance and traffic in one space. Decide with the owner after the space exists.
- Orders funnel panel on `/admin/orders`: it stays on the orders page too (same component, shared).
- New analyses, new data, new counters. No change to `shop_analytics_daily` or to the storefront events (`docs/espacos/storefront-analytics.md`).
- Legal gate for visitor counting (storefront analytics Q3/21.9): not part of this space change.

## URL

- Keep `/admin/analytics`. Route groups do not change URLs (`project-structure.md`, §6). Moving the route file to an `(analytics)` group is allowed; the URL stays the same.
- Sub-routes exist, one per analysis (tabs and section select were removed):
  - `/admin/analytics` (Visão geral), `/traffic`, `/countries` (with globe), `/sources`, `/funnel`, `/items`, `/crawlers`, `/consent`.
  - The last one is `consent`, not `client`: `analytics-zone.test.ts` flags files named `client.tsx`.
- Shared layout route: gate `Action.Shop.View` (children inherit), render-status notices, period select, disclosure.
- Period is the search param `?days=` (7/30/90/365, default 30; an invalid value falls back to 30). Sidebar clicks drop it, so the period resets to 30.
- Funil is fixed at 30 days and shows a chip instead of the period select; the globe «Compras» and the Visão geral paid KPI are labelled 30 days for the same reason.

## Permission

- Existing `Action.Shop.View` (`shop.view`, `src/lib/shared/auth/actions.ts`). It already gates the route (`requireAction`) and the nav item today.
- No new action. No automatic assignment to any role. Roles that have `shop.view` see the tile; others do not.

## Sidebar of the space

- 8 items, each `action: Action.Shop.View`: Visão geral (`exact`), Tráfego, Países e cidades, Origens, Funil, Produtos e coleções, Rastreadores, Visitantes (route `consent`; the page title is «Visitantes com consentimento»).
- Remove «Análise da loja» from `navigation` (Operação).
- `visibleNavigation` needs a third branch (today: site vs. ERP). `AppSidebar` home link also needs the new space.

## Space-switcher tile

- Name: «Análises» (proposal; owner may prefer «Analytics» in the UI, see open questions).
- Icon: `Funnel` or a chart icon (already imported in `nav-config.ts`; owner/designer to pick).
- Tone: the switcher type has four tones, all used (terracota ERP, azul PDV, cacto Site, argila CRM «soon»). A fifth tone needs a palette decision (`ux-ui-designer`).
- Action: `Action.Shop.View`. Match: `/admin/analytics` only.
- The ERP `match` (`space-switcher.tsx`) must exclude the new path, or both tiles light up.

## User stories

- As a store manager with `shop.view`, I open the space switcher and see «Análises», so I can reach store analytics without going through the ERP.
- As a store manager, I see only «Visão geral» in the new sidebar and can switch back to «Gestão» in one click.
- As a user without `shop.view`, I do not see the tile and get the existing redirect if I type the URL.
- As a user of the orders page, I still see the funnel panel where I work today.
- As a user with a bookmark to `/admin/analytics`, the link still opens.

## Acceptance criteria

- [ ] `/admin/analytics` returns the same page; URL unchanged.
- [ ] The tile «Análises» appears only for users with `shop.view`; the switcher still hides when fewer than two spaces are visible.
- [ ] On `/admin/analytics` only the «Análises» tile is current (`aria-current`); the ERP tile is not.
- [ ] The ERP sidebar (Operação) no longer lists «Análise da loja».
- [ ] The new space sidebar shows its items only with `shop.view`; no empty group.
- [ ] `ShopFunnelPanel` renders on `/admin/analytics` (Funil tab) and no longer on `/admin/orders`.
- [ ] No new permission key; no change to `actions.ts` SQL or roles.
- [ ] No space imports another space's module (ESLint, if a new space folder is created).
- [ ] Reports (`/admin/reports`) unchanged: still in Finanças, same permissions.
- [ ] Docs updated: `docs/padroes/project-structure.md` (space list) if a new space folder is created.

## Open questions for the owner

1. Tile name: «Análises» (pt-BR, proposed) or «Analytics» (your wording)?
2. Do we create a real sixth space folder in code (`analytics`), or keep the code in `erp/analytics` and only move the navigation? Recommendation: new folder, since the structure doc says each space owns its folder. Needs `software-architect` input.
3. Reports: confirm it stays in Finanças for now (recommended), or move it into this space now?
4. Funnel panel: decided, analytics only.
5. Sidebar: one item «Visão geral», or one item per analysis (needs URLs per tab)?
6. Tile tone: pick a fifth colour token, or reuse one of the four?
7. Client events tab: show it now while the legal answer on visitor counting is pending (storefront analytics doc, §22)?
8. Should a future Analytics-specific permission be planned, or is `shop.view` the permanent gate?

## Technical design

Decisions fixed by the owner: tile «Analytics», URL `/admin/analytics`, `Action.Shop.View`, Reports stays in Finanças, funnel only in the analytics space (removed from orders), client-events analysis stays (sidebar item superseded: now 8 items, see Sidebar).

### 1. Code space: new `analytics` folder (decided)
- Why: each space owns its folder and ESLint `boundary()` is per space.
- ESLint: add `...boundary("analytics", ["erp","pdv","cms","site"])`; append `"analytics"` to the forbidden list of `erp`, `pdv`, `cms`, `site` and `shared`.
- Move `src/components/erp/analytics/*` to `src/components/analytics/overview/` and `src/lib/erp/analytics/*` to `src/lib/analytics/overview/`.
- Owner update (supersedes "funnel stays on orders"): no analytics in the ERP. `ShopFunnelPanel` is removed from `/admin/orders`; nothing outside the space uses the funnel code, so there is no `shared/analytics` split. `ShopFunnelPanel`, `format.ts`, `funnel.functions/types` and `cells.ts` (small-cell and basis-point helpers) live in `analytics/overview`. The Funil tab already shows the panel.
- `src/lib/site/shop/analytics-zone.test.ts` paths point to `src/lib/analytics/overview/{traffic,funnel}.functions.ts` and `analyticsDirs` includes `src/lib/analytics/overview`.

### 2. Route group
- Move `src/routes/admin/_app/(erp)/analytics/index.tsx` to `.../_app/(analytics)/analytics/index.tsx`; change `createFileRoute` to `"/admin/_app/(analytics)/analytics/"` and imports to the new paths. URL unchanged. `routeTree.gen.ts` is regenerated by the plugin (dev server or `vite` plugin run), never hand-edited.

### 3. Navigation
- `nav-config.ts`: add `export const inAnalyticsSpace = (p) => p === "/admin/analytics" || p.startsWith("/admin/analytics/")`; add `analyticsNavigation` (one section, item «Visão geral», `Funnel`, `to: "/admin/analytics"`, `exact`, `action: Action.Shop.View`); delete «Análise da loja» from `navigation`; `visibleNavigation` picks site, analytics or ERP (replace the ternary with a small lookup, no nesting).
- `space-switcher.tsx`: new space `{ key: "analytics", title: "Analytics", icon: Funnel, to: "/admin/analytics", action: Action.Shop.View, match: inAnalyticsSpace }`, placed after Site; ERP `match` adds `&& !inAnalyticsSpace(pathname)`.
- `app-sidebar.tsx`: `home` becomes `/admin/site` | `/admin/analytics` | `/admin`; the `aria-label` ternary needs a third text (use a constant map).
- `_app.tsx`: no change needed (full screen and `data-space` only concern POS/preview/site). Do not add `data-space` unless a style needs it.

### 4. Tone
- Available tokens (`styles.css`): terracota, azul, cacto, amarelo, argila (+ areia/tinta). `amarelo` is not used by a space tile. Recommendation: `bg-amarelo` needs a contrast check against `text-primary-foreground` (likely poor); if it fails, use `bg-amarelo text-tinta` and widen `SpaceTone`. Do not reuse a tone: two equal tiles hurt recognition. Final colour: `ux-ui-designer`.

### 5. Tests and validation
- `src/components/shared/admin/nav-config.test.ts` exists (vitest) and covers: `inAnalyticsSpace` matches `/admin/analytics` and children only (not `/admin/analytics-x`); `visibleNavigation` with and without `shop.view` (no empty section); ERP navigation no longer has `/admin/analytics`; `inSiteSpace` and `inAnalyticsSpace` never both true.
- `maintenance.test.ts` only uses `/admin` and `/admin/site` as prefixes: no change.
- Update existing moved tests (derive, country-derive, funnel-types, analytics-zone). 
- Run: `npm run typecheck`, `npm run lint`, `npx vitest run`, `npm run format:check`. `check:consistency` only if the script references the paths. No build.

### Risks
- Moving `derive`/texts cell helpers touches many files: do it in one commit, mechanical, typecheck as the oracle.
- ESLint boundary lists are manual: forgetting `analytics` in one list leaves a hole (add a lint-config check by importing across spaces locally).
- `analytics-zone.test.ts` silently stops scanning if paths are not updated (it reads files by path): confirm it still fails on a seeded violation.
- Route id change: any `routeId.startsWith("/admin/_app/(erp)/analytics")` or `Route.id` reference must be searched (none found now).
- Amarelo contrast is unverified.

### Geographic minimum
- Geographic views (countries, cities, globe markers for visits and purchases) use `GEO_MIN_CELL = 1` (`src/lib/analytics/overview/cells.ts`): every country and city with at least 1 visit shows its real count. Owner decision: the business is just starting.
- `SMALL_CELL_LIMIT = 5` masking is unchanged for every other view (Traffic, Sources, Funnel, Products, Crawlers, Visitors, chart primitives).
- Server side: migration `20270225000100_shop_city_report_geo_minimum.sql` replaces `shop_city_report` so cells below 5 are no longer folded or nulled. Not applied to any remote database yet.
