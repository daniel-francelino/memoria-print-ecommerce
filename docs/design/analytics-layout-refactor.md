# Refactor: Analytics (`/admin/analytics`)

Audience: developer implementing; `design-review` verifying. Status: done (superseded by per-analysis routes; the tab strip and section select were removed, see `analytics-screens-and-globe.md`). Scope: layout, hierarchy, states, a11y only. No change to queries, server functions, derive logic, SQL or gates.

## Current state (evidence)

Route `src/routes/admin/_app/(analytics)/analytics/index.tsx:8-12`: gate `requireAction(context, Action.Shop.View)`; nav item gated by `Action.Shop.View` (`nav-config.ts:223-231`). Single page, `src/components/analytics/overview/`.

`analytics-page.tsx` stack, top to bottom:
1. `PageHeader` (title, description, breadcrumbs).
2. `Notices` (`:63-89`): status query `getRenderStatus`; error text, "counting off" box, permanent "Limite inferior" note.
3. Period `Select` (7/30/90/365 days) + note (`:101-116`).
4. 7 tabs (`:117-151`): Tráfego, Países, Sources, Funil, Produtos e coleções, Rastreadores, Visitantes com consentimento. Each tab = intro paragraph + `ReportBody` + `SectionCard`s with `Table`s.
5. "O que você não vai saber por aqui" card (`:152-158`), outside tabs.

Shared pieces already used: `PageHeader`, `SectionCard`, `Tabs`, `Select`, `Label`, `Table*` (with `TableCaption sr-only`, `scope`), `Button`. Texts centralised in `src/lib/analytics/overview/analytics-texts.ts`. Small-cell rule via `cellOf`/`percentOfBps` (`format.ts`).

Gates: route + nav `Action.Shop.View`; `ShopFunnelPanel` re-checks `can(auth, Action.Shop.View)` (`shop-funnel-panel.tsx:164-171`). Queries: `getRenderStatus`, `getTrafficReport` (shared by Traffic, Countries, Crawlers: same key, deduped), `getSourcesReport`, `getItemsReport` (Items, Crawlers, Client), `getBagCountryReport`, `getCityReport`, `getClientEventsReport`, `getShopFunnel` (fixed 30 days, ignores period).

## Problems (ranked)

Blocker (WCAG fail)
- B1. Funnel tables lack `scope`, `TableCaption` and row headers (`shop-funnel-panel.tsx:93-111, 139-155`); first column is `TableCell`, not `th scope=row`. All other tabs have them. WCAG 1.3.1.
- B2. Tab strip on 360 px: `TabsList` is `inline-flex` inside `overflow-x-auto` (`analytics-page.tsx:118-128`) with 7 triggers; no visible scroll cue, active tab can be off-screen after selection. Keyboard focus scrolls, but touch users cannot tell there are more tabs. WCAG 1.4.10 / 2.4.3 usability, guideline: navigation, `app-interface.csv`.

High
- H1. Loading is plain text "Carregando…" in every `ReportBody` (`report-body.tsx:21-27`), causing layout jump on 7 tabs; shared `ListSkeleton`/`PageSkeleton` exist (`skeletons.tsx`) and are unused. Funnel panel does the same (`:174`).
- H2. `ShopFunnelPanel` is inconsistent with the rest: own inline strings (`:30-55`, table headers `:96-102` hard-coded) against the "constants, not loose text" rule; raw country codes as labels (`:107, 151`) while Países uses `countryLabelOf`; no `ReportBody` (no retry on error, `:175-176`); `h3` inside card, `<p>` notes stacked 3 deep; own `percentOfBps` copy duplicating `format.ts`.
- H3. Hierarchy: five explanatory blocks before data on most tabs (page description, lower-bound note, off box, period note, tab intro `<strong>Title.</strong> note`, tab-specific notices). The first data appears below the fold at 1366x768. The permanent "Limite inferior" box competes with the real alert ("contagem desligada").
- H4. Error and alert signalling: errors are red text only, `role=alert` without icon (`report-body.tsx:30-37`, `analytics-page.tsx:72-75`); "off" boxes use only a red border (`:78`, `client-events-tab.tsx:161`). State by color alone (guardrail 5).
- H5. Wide tables overflow at 360 px with no cue: Items products table has 9 columns (`items-tab.tsx:69-95`), Countries 6, Crawlers 6+ (`BOT_ACTORS`). `Table` only provides `overflow-auto`; first column is not sticky, so row meaning is lost while scrolling.

Medium
- M1. Ranking rows (`items-tab.tsx:167-178`) pack four metrics in one run-on `span` with middots; hard to scan, wraps unpredictably.
- M2. KPI blocks (`traffic-tab.tsx:111-130`, `crawlers-tab.tsx:158-171`) are bare `dl`; repeated pattern with no shared component; `text-xs` labels at `muted-foreground` risk contrast below 4.5:1 on `bg-card` (verify token).
- M3. Day tables (Traffic, Países series, Client) render raw ISO dates and up to 365 rows (`SeriesCard`, `DaysTable`) with no cap, sticky header or chart. Long, hard to read.
- M4. Period and the country filter placement: period `Select` applies to all tabs except Funil (fixed 30 d), signalled only inside the Funil tab (`FUNNEL_NOTE`). The control stays visible and appears to apply.
- M5. "Unknown" card at page bottom is outside tabs; reads as footer, pushes below long tables, rarely seen.
- M6. Tab label "Visitantes com consentimento" is long (about 30 chars), widens the strip.
- M7. Empty state is a bare `<p>` "Sem dados no período." (`EMPTY`); shared `EmptyState` unused. Whole-tab empty vs. per-card empty look identical.
- M8. `COUNTRIES_NOTICES`/`CITY_NOTICES` shown as bordered bullet list permanently above data.

Low
- L1. `SectionCard` title level: tab intro uses `strong`, cards use `h2`; page has no landmark between. Heading outline: h1 (PageHeader), h2 cards, h3 only in funnel.
- L2. `per100` rendered raw (`countries-tab.tsx:255`), not via a formatter.
- L3. Duplicate `ProductsTable`/`CollectionsTable` names in `items-tab`, `client-events-tab`; duplicate `Head`/`Num` helpers. Candidate for one shared `MetricTable`.

Not broken (keep): `scope`/caption pattern on non-funnel tables, `role=status/alert`, `aria-expanded` on city button, `Label htmlFor` on selects, shared Select/Tabs 44 px coarse-pointer sizing, small-cell masking, ReportBody retry.

## Target layout

Principle: data first, caveats one disclosure away, same skeleton for every tab.

Page (`AnalyticsPage`), max width unchanged:
1. `PageHeader` unchanged (title, description shortened is out of scope).
2. Toolbar row (`flex flex-wrap items-end gap-3`): period `Select` (left), then an "Sobre estes números" disclosure button (right, see 4). Period note moves to `Select` helper under the toolbar only on `sm+`; on mobile it stays as `text-xs` below.
3. Status strip: only actionable alerts render open (`NOTICE_OFF_*`, `NOTICE_STATUS_ERROR`) via new `AlertBanner` (below). "Limite inferior" and per-tab notices go into the disclosure.
4. `Tabs` with a scroll-aware list: wrap in a container with `relative`; add edge fade via `bg-card` mask is a gradient, which is prohibited, so use instead a visible border-bottom plus `scroll-snap`, and `scrollIntoView({inline:"nearest"})` on value change. Also at `<sm` replace the strip with a `Select` bound to the same `TabValue` (label "Seção", id `analytics-section`), tabs shown from `sm`. Reuses existing `Select`; no new dependency.
5. Per-tab skeleton: `KpiRow` (if tab has KPIs) then `SectionCard`s.
6. "O que você não vai saber por aqui" becomes content of the disclosure in 2 (see below), no longer a footer card.

Disclosure "Sobre estes números": `Collapsible`/`details` using existing shared UI if present; otherwise a `SectionCard` with a `Button` toggle (`aria-expanded`, `aria-controls`). Contents in order: lower-bound note, `UNKNOWN_ITEMS`, rule version label. Closed by default; the lower-bound text stays one click away on every tab. Per-tab notices (`COUNTRIES_NOTICES`, `CITY_NOTICES`, `SOURCES_LIMIT_NOTE`, `EXIT_NOTE`) move into a small `InfoTip` (exists: `shared/admin/info-tip`) via `SectionCard tip` prop on the card they describe; where they are legal-critical (city IP estimate) keep visible as `text-xs` single line.

Tab skeleton (every tab): optional one-line intro (`text-sm`, no bold prefix; title is the tab), `KpiRow`, cards. Funil gets the same period-aware note: show the `Select` as `disabled` look is wrong; instead render an inline `text-xs` "Funil fixo em 30 dias" chip next to the tab title (keep `FUNNEL_NOTE` text).

New shared pieces (justified: each repeats at least twice)
- `src/components/shared/admin/kpi-row.tsx` `KpiRow` / `KpiItem` (label, value, hint): used in Traffic, Crawlers, and a funnel summary. `dl` semantics kept; value `text-2xl font-semibold`; grid `grid-cols-2 lg:grid-cols-4` (2 columns at 360 px, not 1).
- `src/components/shared/admin/alert-banner.tsx` `AlertBanner` (variant `warning|error|info`, icon + title + text + optional action): replaces the three hand-built boxes (`analytics-page.tsx:72-82`, `client-events-tab.tsx:161`, `report-body.tsx:30`). Icon + text carry state, not color. Uses `border-destructive` only as accent.
- `src/components/analytics/overview/report-table.tsx` (analytics-local, since only this space uses it): `ReportTable({caption, columns, rows, stickyFirst})` wrapping shared `Table` with `scope`, caption, right alignment, `sticky left-0 bg-card` first column and `min-w-max`. Replaces the repeated header/row markup in all 7 tabs and the funnel.
- `ReportBody` gets a `skeleton` prop default `ListSkeleton rows={3}`; error state uses `AlertBanner variant="error"` with the existing retry button; empty uses shared `EmptyState` (title `EMPTY`).

Per tab
- Tráfego: `KpiRow` (total, human, bots, bot share with `ESTIMATE_LABEL` in hint); day table inside a card with `max-h-96 overflow-y-auto` and sticky header; day labels formatted `dd/MM` via a `formatDayOf` in `format.ts` (display only; the key stays ISO); landing table via `ReportTable`.
- Países: main table card first (country, person, robot, AI, total, action). City button column stays last; button `min-h-11` on coarse pointers (check `Button size=sm` token). Drilldown card renders directly under the table (already does) and receives focus (`tabIndex=-1`, `ref.focus()`) when opened; close button returns focus to the row button. Ranked tables (people, robots) side by side `lg:grid-cols-2`. Series card: filter select + capped table.
- Origens: class table card first; host and UTM cards `lg:grid-cols-2`.
- Funil: `ShopFunnelPanel` refactored to read texts from `analytics-texts.ts`, use `ReportBody`, `ReportTable`, `countryLabelOf` (so `PT` shows the name; keep code in `title`/hidden text if the map misses), `percentOfBps` from `format.ts`. Gate table as a second `SectionCard` (`h2`), not `h3` inside a card. `KpiRow` totals (bag, started, paid, abandoned) above the table. Quality flag via `AlertBanner variant="error"`; the "(!)" mark stays.
- Produtos e coleções: rankings become two cards of `<ol>` where each item is a two-line row: name (`font-medium`) + metric chips as `dl` (Visualizações, Sacola, Pago, Saída). Products table: priority columns (item, views, bag, bag rate, paid) always visible; `bot views`, `started`, `exit`, `flags` remain but the table is horizontally scrollable with sticky first column and a visible "arraste para ver mais" `text-xs` hint at `<md`. Flags column: icon + text (not title-only; `title` is not reachable on touch).
- Rastreadores: `KpiRow` (404, noindex) then tables via `ReportTable`.
- Visitantes com consentimento: rename tab to "Com consentimento" (text constant only); `AlertBanner variant="warning"` when `!enabled`.

States (all tabs)
- Loading: skeleton matching final blocks (KPI row + card), `role=status` with `aria-label` from `LOADING`; no layout jump.
- Empty: `EmptyState` with `EMPTY`; per-card empties stay inline `text-sm` text.
- Error: `AlertBanner error` + retry; message from `result.message` preserved.
- Partial: Countries interest card and city drilldown fail independently without hiding the parent table (already true; keep).

Responsive
- 360: single column, toolbar stacks, section `Select` replaces tab strip, KPI 2 columns, tables scroll with sticky first column, targets 44 px (`pointer-coarse` tokens already in Tabs/Table/Select; verify `Button size=sm`).
- 768: tab strip returns (scrollable), toolbar single row, cards single column.
- 1024-1920: two-column card grids for Rankings, Ranked countries, Host/UTM; content capped at the admin shell width (no stretching beyond; tables keep natural width).

Accessibility
- Table: `caption` (sr-only), `scope=col/row` everywhere including funnel.
- Alerts: icon + text + `role=alert` (error) or `role=status` (info); never color only.
- Focus: visible ring (existing tokens); focus moves to drilldown heading on open, back to trigger on close.
- Disclosure and section `Select`: labels, `aria-expanded`, `aria-controls`.
- Reduced motion: no new animation; skeleton uses existing `Skeleton` (confirm it respects `prefers-reduced-motion`).
- Contrast: `text-xs text-muted-foreground` on `bg-card` must be at least 4.5:1; if token fails, use `text-foreground` for `text-xs` notes. Verify with design-review.

## Preserved behavior

- Route and nav gate `Action.Shop.View`; `ShopFunnelPanel` keeps `can(auth, Action.Shop.View)` and `enabled` on the query. No new `Action`, no UI exposure change. Disclosure and `AlertBanner` carry no actions.
- Query keys (`QueryKey.*`), `days` values (`ANALYTICS_PERIOD_DAYS`), server functions, `derive`/`country-derive`/`city-derive`/`client-derive`/`funnel-types` untouched; funnel stays fixed 30 days.
- Small-cell masking (`cellOf`, `SMALL_CELL_LIMIT`, hidden city cells), "estimativa, regras vN" labelling, `RULES_MIXED` notes, `QUALITY_FLAG` data-quality warning, `NOTICE_OFF_*` and `CLIENT_OFF_*` visibility conditions.
- All wording keeps current text; only moved. New strings (section selector label, disclosure title, "arraste para ver mais", renamed tab) go to `analytics-texts.ts`, pt-BR. Funnel inline strings move there verbatim.
- No comments in code; code in English.

## Steps

1. Funnel panel conformity (fixes B1, H2). Files: `shop-funnel-panel.tsx`, `analytics-texts.ts`. Move strings to texts, reuse `percentOfBps`, `scope`/caption, `ReportBody`, `countryLabelOf`. Risk low. Accept: same numbers rendered, retry on error, SR announces column and row headers, no inline strings left.
2. `AlertBanner` + `EmptyState` + skeleton in `ReportBody` (H1, H4, M7). Files: new `shared/admin/alert-banner.tsx`, `report-body.tsx`, `analytics-page.tsx` notices, `client-events-tab.tsx`. Risk low. Accept: every alert has icon plus text; loading shows skeleton with no jump; retry still works.
3. `ReportTable` with sticky first column (H5, L3). Files: new `report-table.tsx`, adopt tab by tab (items, countries, crawlers first). Risk low-medium (markup churn). Accept: no horizontal page scroll at 360 px; first column stays visible while scrolling; captions and scopes unchanged.
4. `KpiRow` (M2). Files: new `shared/admin/kpi-row.tsx`, `traffic-tab.tsx`, `crawlers-tab.tsx`, funnel totals. Risk low. Accept: 2 columns at 360 px; contrast verified.
5. Page chrome (B2, H3, M4, M5, M6, M8). Files: `analytics-page.tsx`, `analytics-texts.ts`. Disclosure "Sobre estes números", section `Select` below `sm`, funnel fixed-period chip, tab rename. Risk medium. Accept: first data row visible without scrolling at 1366x768; all caveat text still reachable in at most one click per page; tab change by touch or keyboard works; lower-bound text present.
6. Items tab ranking rows and flags (M1). Files: `items-tab.tsx`. Risk low. Accept: metrics scannable at 360 px; flags readable without hover.
7. Day tables (M3, L2). Files: `traffic-tab.tsx`, `countries-tab.tsx`, `client-events-tab.tsx`, `format.ts`. Capped height, sticky header, `dd/MM` display. Risk low. Accept: 365-day period remains navigable; ISO value kept as key.
8. Drilldown focus management (L1). Files: `countries-tab.tsx`, `city-drilldown.tsx`. Risk low. Accept: focus moves into card on open, returns on close.

Steps 1, 2, 4 independent; 3 depends on none; 5 after 2.

## Verification

- `design-review` at 360, 768, 1366, 1920: each of the 7 tabs in loading, empty, error, populated; period 7 and 365; counting-off and consent-off states; city drilldown open; keyboard-only pass of tabs, select, disclosure, city button; screen-reader pass of funnel and items tables; contrast of `text-xs muted-foreground`.
- Gate check: user without `Shop.View` cannot reach the route or nav item or funnel panel.
- Static: `npm run typecheck`, `npm run lint`, `npm run format:check`. Existing tests for derive logic (`derive.test.ts`, `country-derive.test.ts`, `city-derive.test.ts`, `client-derive.test.ts`, `funnel-types.test.ts`) must stay green and unchanged; no tests exist for the components. Do not run `npm run build`.

## Open questions

- Q1. May the "Limite inferior" caution leave the always-visible area for a disclosure? It is a data-honesty note the owner wrote as a permanent notice; product decision.
- Q2. Is "Com consentimento" an acceptable shorter tab name, or must the legal wording stay?
- Q3. Should the funnel follow the period selector (needs a server/SQL change, separate item) instead of showing the fixed-30-day chip?
- Q4. Are charts wanted for the daily series (needs a chart component decision; none exists in `shared/ui`)? The plan keeps tables.
