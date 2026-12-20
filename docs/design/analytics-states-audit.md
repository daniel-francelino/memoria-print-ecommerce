# Audit: Analytics loading, empty and error states
Audience: developers implementing the states pass · Status: proposta (read-only audit)

Scope: Tráfego, Funil, Origens, Rastreadores, Produtos e coleções, Visitantes, plus `report-skeletons.tsx`, `chart-skeleton.tsx`, `funnel-skeleton.tsx`, `report-body.tsx`, `analytics-layout.tsx`. Out of scope (second pass): overview-page, countries-tab, country-globe-card, globe files, city-drilldown.
Mockup (`.dc.html`) has almost no empty-state design: only the UTM empty ("Quando houver visitas com UTM, elas aparecem aqui, por campanha.") and the products ranking empty (already implemented). Everything else below is a proposal, not a mockup requirement.

## 1. Cross-cutting findings

| # | Sev | Finding (evidence) |
|---|---|---|
| X1 | high | A shared `EmptyState` exists (`src/components/shared/admin/empty-state.tsx`: icon, title, description, action; dashed card, `py-10`). Analytics uses it only for "whole report empty" with title only (`traffic-tab.tsx` TrafficContent, `sources-tab.tsx` SourcesContent), never with a description or next step. All other empties use `InlineEmpty` (icon + one line, no title, no next step) or the ad-hoc `RankingEmpty` (`items-tab.tsx:182`, no icon). |
| X2 | high | One generic string, `EMPTY = "Sem dados no período."` (`analytics-texts.ts:42`), is used for every cause: no data ever, no data in period, tracking off, consent absent. It never says why or what to do. |
| X3 | high | Error state is a plain `AlertBanner` (`report-body.tsx`) with message + "Tentar de novo". It replaces the body, so the layout collapses from a full screen to one line (layout shift), has no title, and `LOAD_ERROR_FALLBACK` says nothing about what to do. Retry button is `size="sm"` (target below 44 px). While `query.refetch()` runs, `isPending` stays false, so there is no busy feedback and the retry button is not disabled. |
| X4 | medium | `ReportBody` default skeleton is `<ListSkeleton rows={3}/>` (generic cards, `role=status` but no `aria-busy`, label hard-coded "Carregando", not reduced-motion safe because `Skeleton` always has `animate-pulse`). Only used if a caller omits `skeleton`; all six screens pass their own. |
| X5 | medium | Reduced motion: `BlockSkeleton` adds `motion-reduce:animate-none`, but `ChartSkeleton` uses `Skeleton` directly (`chart-skeleton.tsx`), so its bars pulse under `prefers-reduced-motion`. |
| X6 | medium | `ChartSkeleton` has its own `role="status"` and no `aria-busy`; in `TrafficLoading` it is nested inside `StatusSkeleton` (also `role=status`), so screen readers get two status regions. It is also a bare `h-64` block with no card and no chart-card header. |
| X7 | medium | Tracking off (`render status enabled=false`) is announced only by the top-level `NOTICE_OFF` banner (`analytics-layout.tsx` Notices). Screens never use it to explain an empty body, so "tracking off" and "no visits yet" look identical. The banner data lives in `Notices`'s own query (`QueryKey.ShopRenderStatus`); tabs can reuse the same query key (cached) to pick the empty copy. Needs product confirmation of wording (see Open questions). |
| X8 | low | `AnalyticsScreen` header (title, period select, "Sobre os dados") is rendered outside `ReportBody`, so it never shifts. Good. The `Notices` block mounts after its own query resolves (up to 3 banners) and pushes content down: a small layout shift on every screen. Reserve nothing (banners are conditional) but note it; not gating. |
| X9 | low | Dead code: `ReportBody`'s `!result` branch only fires if `pending` false and `result` undefined (disabled query); acceptable. `TableBlockSkeleton` is used by crawlers items part and (out of scope) countries/city-drilldown; keep until second pass. |

## 2. Per screen

Legend: Match = skeleton vs final layout.

### Tráfego (`traffic-tab.tsx`)
- Final layout: intro note, optional alerts (0-2 banners), KpiRow (4), "Por dia" card (stacked bars chart with absolute/percent toggle + collapsible table), "Páginas" card (RatioBars + switch).
- Skeleton (`TrafficLoading`, local): KpiRow(4) + bare `ChartSkeleton`. Match: poor. Missing the day card wrapper and title/toggle, the collapsible-data bar, the whole Páginas card (4-6 bar rows). Large shift (final is about 2 cards taller). Stale: `TrafficSkeleton` in `report-skeletons.tsx` is unused (it models 3 cards with 2 tables, which is the old layout).
- Empty: whole-report empty = `EmptyState` with only "Sem dados no período." No description/action. Partial: bots only (human = 0) yields an empty Páginas card text via `TRAFFIC_PAGES_EMPTY` (InlineEmpty, acceptable) but nothing explains it. Tracking off: KPI shows old data plus banner (fine); with zero data, same generic empty.
- Error: shared (X3). Retry goes to the whole tab body; intro note stays.
- Small-cell: traffic uses `cellOf`; empty copy contains no values. OK.
- A11y: `StatusSkeleton` ok; chart double status (X6); chart pulse not reduced-motion safe (X5). Empty has no `role=status` (static content, fine).

### Funil (`shop-funnel-panel.tsx` + `funnel-skeleton.tsx`)
- Final layout: rates card (KpiRow of rateKpisOf, variable count), optional quality banner, chart card (note, `FunnelBars` ol with views row, N steps, abandoned row; collapsible country table), optional Gate card, "since" footnote.
- Skeleton (`FunnelBodySkeleton`): Card(KpiRow 3) + Card(1 line + 4 bars h-6) + Card(2 lines). Match: fair. Card count roughly right (rates, chart, gate). Issues: KPI count 3 vs real `rateKpisOf` count (check: should equal real count, no shift between 3 and 4 columns on lg); bars are `h-6` blocks while real rows are `py-1` + `h-3` bar (about 2.25rem each incl. drop-text line, so use h-9 rows with a label stub and bar stub, and the "views" row + abandoned row); no collapsible-table bar; footnote missing. Gate card is conditional (shown only if gate data), so the third skeleton card can cause a shrink; acceptable but prefer omitting it (shrink is less jarring than growth, and most stores will not have it) or keep and accept. Stale: `FunnelSkeleton` in `report-skeletons.tsx` is unused.
- Empty: `rows.length === 0` shows a SectionCard with `InlineEmpty "Sem dados no período."` and still renders the "since" footnote. Funnel window is fixed 30 days (not the period selector), so "no data in period" is misleading; copy should say 30 days. No next step (e.g. "A sacola aparece aqui quando alguém adicionar um print"). Partial: single market handled by title; one market with all small cells is masked by `maskedRatioText` (OK). Gate absent: card silently hidden, no state (fine, optional).
- Error: shared; the 30-day "since" footnote is lost (fine).
- A11y: skeleton ok (`StatusSkeleton`). Bars list has aria-label. Empty: no title/icon structure.

### Origens (`sources-tab.tsx`)
- Final layout: optional direct-traffic banner, ClassCard (scope note, RatioBars, collapsible table, 2 footnotes), optional rule-version note, 2-col grid (Hosts, UTM tables) at lg.
- Skeleton (`SourcesSkeleton`): TableCard(4x3) + 2-col grid of TableCards(5x3). Match: fair. Class card real content is bars, not a table (3-4 bar rows + collapsible bar + notes); the two lower cards are tables, so those match. Fix first card to bars-shaped skeleton.
- Empty: whole-report = `EmptyState` title only. Nested: hosts empty = InlineEmpty (ok), UTM empty = `UtmEmpty` (title + body, matches mockup copy, but is InlineEmpty-based, small). Partial case "all traffic is direct" is handled by DirectBanner (good, a model for state copy with a next step link).
- Error: shared.
- A11y: ok. Empty cards rely on text only.

### Rastreadores (`crawlers-tab.tsx`)
- Final layout: note, optional alert banners (0-2), card "Por tipo" (note, stacked bars per kind, small note, collapsible table), card "Itens" (note, `TableToolbar` with tabs and search, table, hidden-columns control).
- Skeleton (`CrawlersSkeleton`): Card(KpiRow 2 + table 4x5) + TableCard(4x6). Match: poor. First card has KPI row that does not exist; real content is per-kind stacked bars. The inner Itens part has its second skeleton (`TableBlockSkeleton 4x6`) when `ItemsPart`'s own query loads, which nests a second `role=status` inside a loaded card, and it is a second fetch after the first skeleton resolved: visible two-stage load (skeleton, then content with inner skeleton). Fix: either prefetch both queries in `CrawlersTab` and show one skeleton, or accept inner skeleton but shape it as toolbar + table.
- Empty: `ByKind` empty = InlineEmpty "Nenhum robô leu a loja no período." (no title, no next step; a good "why" is missing: crawlers appear after the store is public and indexed). Items empty = InlineEmpty; tab-empty and no-match distinct (good). Error of the items query is shown inside the card with its own AlertBanner (ok but nested alert in a card).
- Small-cell: bars/tables use `cellOf`; no leak in copy.
- A11y: `Alerts` section has aria-label (good). Nested statuses (above).

### Produtos e coleções (`items-tab.tsx`)
- Final layout: optional error + bot banners, 2-col grid of Ranking cards ("O que funciona", "O que não funciona": ol of items with metrics, or empty), ItemsTable card (title, subtitle, toolbar with tabs+search, table, hidden columns, note), footnote.
- Skeleton (`ItemsSkeleton`): 2-col grid of Card(4 lines) + TableCard(5x9) + TableCard(3x3). Match: fair for rankings; last TableCard(3x3) is stale (no such third card; real page has a footnote only). The table card lacks toolbar stub; 9 columns is wider than real (product columns are about 6; skeleton table can overflow/shrink to illegible on 360 px, since `TableSkeleton` is a fixed grid, `minmax(0,1fr)`, no horizontal scroll).
- Empty: best of the six. `RankingEmpty` has title "ITEMS_NO_VOLUME_TITLE", why (threshold, `MIN_HUMAN_RENDERS`), and a progress bar (masked when small). Gaps: no icon; it is a div, not `EmptyState`; no next step. Table empty = InlineEmpty "Sem dados no período."; no-match handled. Small-cell: progress is masked when needed (`progress.masked`) and bar hidden, good; verify `progressTextOf` never prints exact count below the small-cell limit (it is already handled by masked flag, test exists in items-logic).
- A11y: progressbar has aria-valuetext. Good.

### Visitantes (`client-events-tab.tsx`)
- Final layout: optional "off" banner, summary card (shield icon, total, rule text), days card (chart + collapsible table), 3-col grid (products table `col-span-2`, collections table), footnote.
- Skeleton (`ClientEventsSkeleton`): 3 stacked TableCards (6x5, 5x4, 3x2). Match: poor. No summary card, no chart (real days card is a chart + collapsible), and products/collections are side by side at lg (2/3 + 1/3) but skeleton stacks them. Big shift at desktop.
- Empty: when `events_since === null` the summary shows "Ainda não há eventos gravados." but the page still renders days card (`InlineEmpty "Sem dados no período."`), products and collections each with their own InlineEmpty: three identical generic lines under one "no events" summary. This is the main empty-state problem on the screen: consent not given / feature off / no traffic are the three causes and none is distinguished (the off banner only covers `enabled=false`). Proposal: when there are no events, collapse the three sections into one `EmptyState` (shield icon, title, why: only people who accept measurement are counted, what to do: nothing to configure; data appears as visitors accept). Keep the rule text.
- Small-cell: `CellText` renders "< n" token and sr text; zero glyph with sr-only. Empty copy has no values. D9 (suppress ratio next to masked counts) is not relevant to empty states, but never add "X de Y" progress next to masked values in new copy.
- A11y: good cell semantics. Chart empty not applicable.

## 3. Proposed EmptyState contract (reuse, minimal extension)

Reuse `src/components/shared/admin/empty-state.tsx` (admin shared, allowed). Do not create a second one. Needed changes (small, backward compatible, owned by WP0):
- add optional `variant="inline"` (compact: no dashed `py-10`, `py-6`, still icon + title + description) for use inside cards, replacing ad-hoc `InlineEmpty` blocks that need a next step; keep `InlineEmpty` only for one-liners like "no match".
- wrap the container with `role="status"` is NOT needed for static content; add `titleAs` only if heading level matters (not required).
- Analytics wrapper `ReportEmpty` in `src/components/analytics/overview/report-empty.tsx`: props `{ cause, icon?, title?, description?, action? }`, `cause` one of `none | period | tracking-off | no-consent`, mapping to default pt-BR copy in `src/lib/analytics/overview/states-texts.ts` (new, English identifiers, pt-BR strings).

Copy proposal (pt-BR, brand tone, no values; owner to confirm). Pattern: title (state) + why + next step.
- none (nothing ever recorded): "Ainda não há histórico" / "Assim que a loja receber as primeiras visitas, os números aparecem aqui." / action: none.
- period: "Nada neste período" / "Tente um período maior para ver mais movimento." / action: button to switch period to the next option (calls `useSetAnalyticsDays`; hide when already max).
- tracking-off: "A contagem está desligada" / "A loja não está gravando novas visitas. O que já foi gravado continua aqui." / action: none (settings location is an open question).
- no-consent: "Sem eventos do navegador ainda" / "Só contamos quem aceitou a medição. Quando houver aceites, os eventos aparecem aqui." / none.
- error: "Não foi possível carregar" / "Algo falhou ao buscar estes dados. Seus números continuam salvos." / action: "Tentar de novo" (min-h-11, disabled and aria-busy while refetching).
Avoid "compre/promoção/exclusivo". Never add counts or percentages to these strings.

Distinguishing causes needs data already in hand: tracking-off from the render-status query (`QueryKey.ShopRenderStatus`, same as `Notices`), no-consent from `events_since === null` / `report.enabled`, "period vs none" cannot be told apart from the current reports (no "ever had data" signal; funnel/traffic report carry `counters_since` only for some). Until a signal exists, `period` and `none` share one copy: "Sem dados neste período" / "Quando houver movimento na loja, ele aparece aqui. Se acabou de abrir, tente um período maior." Flag as open question.

## 4. Work packages (disjoint files; WP1-WP3 parallel after WP0)

### WP0 - Shared states primitives (land first, small)
Files: `src/components/shared/admin/empty-state.tsx` (compact variant), `src/components/analytics/overview/report-body.tsx`, `src/components/analytics/overview/chart-skeleton.tsx`, new `report-empty.tsx`, new `src/lib/analytics/overview/states-texts.ts`, `src/lib/analytics/overview/analytics-texts.ts` (retire or reword `EMPTY`/`LOAD_ERROR_FALLBACK`; keep exports used by out-of-scope files until second pass), `src/components/shared/admin/skeletons.tsx` (only if adding a `ChartCardSkeleton`/`BarsSkeleton`/`ToolbarSkeleton` primitive; check usage by `components/erp/reports/*` before changing signatures; add, never change).
Acceptance:
- `ReportBody` error state: `EmptyState` (error icon, title, why, "Tentar de novo" `min-h-11`), role stays `alert`; button disabled and `aria-busy` while `query.isFetching`; `ReportBody` takes an optional `fetching` prop or the retry callback returns a promise; error block height is not smaller than 8rem (limits shift).
- `ChartSkeleton`: no own `role=status` when nested (accept `standalone` prop, default false), uses `BlockSkeleton` (reduced motion), height matches `DayBarsChart` plot height (verify in `day-bars-chart.tsx`), optional card header stub.
- `ReportEmpty` renders title, one-line why, icon, optional action; no counts in any string; unit test for `states-texts` (no digits except via constants).
- Default `skeleton` in `ReportBody` removed or replaced by a `StatusSkeleton`-based one with `aria-busy`.
- typecheck, lint, format:check green. No existing consumer breaks (grep `ListSkeleton`, `EmptyState`, `ChartSkeleton` users incl. overview-page and erp reports).

### WP1 - Tráfego + Funil
Files: `traffic-tab.tsx`, `shop-funnel-panel.tsx`, `funnel-skeleton.tsx`, new `traffic-skeleton.tsx`, `traffic-texts.ts`, `funnel-texts.ts`.
Acceptance:
- Traffic skeleton = KPI row(4) + "Por dia" card (title stub, toggle stub, chart, data-bar stub) + "Páginas" card (switch stub + 5 bar rows). Remove local `TrafficLoading`; `TrafficSkeleton` in `report-skeletons.tsx` is removed in WP4.
- Funnel skeleton: KPI count equals `rateKpisOf(...).length`; bars rows match `FunnelBars` (views row, steps, abandoned row, row height about 2.25rem); collapsible-bar stub; footnote stub; gate card skeleton omitted.
- Traffic empty: `ReportEmpty` (cause chosen from render status: tracking-off vs period/none), icon + title + why + next step. Funnel empty: states the fixed 30-day window and what fills it ("Quando alguém colocar um print na sacola, as etapas aparecem aqui"); keep footnote.
- Resize 360/768/1280: skeleton vs content height delta under about 10 percent (measure with design-review); no horizontal overflow.

### WP2 - Origens + Rastreadores
Files: `sources-tab.tsx`, `crawlers-tab.tsx`, new `sources-skeleton.tsx`, new `crawlers-skeleton.tsx`, `sources-texts.ts`, `crawlers-texts.ts`.
Acceptance:
- Sources skeleton: class card with bar rows + collapsible stub + 2-col grid of table cards (stacked under lg).
- Crawlers: skeleton = "Por tipo" card with 3-4 stacked-bar rows + collapsible stub; "Itens" card with toolbar stub (tabs + search) + table 5 rows. Remove KPI row stub. Items query is prefetched or started in `CrawlersTab` so only one loading stage is visible (preserve query key `ShopItems`, same params; no API change); inner `role=status` not nested.
- Empty copy: crawlers kind-empty gets title + why ("Robôs de busca costumam chegar depois que a loja está pública e indexada") + no next step beyond waiting; sources whole-report empty uses `ReportEmpty`; UTM empty keeps mockup copy but promoted to compact `EmptyState` with icon and title.
- No values in copy; `TOOLBAR_NO_MATCH` untouched.

### WP3 - Produtos e coleções + Visitantes
Files: `items-tab.tsx`, `client-events-tab.tsx`, new `items-skeleton.tsx`, new `client-events-skeleton.tsx`, `items-texts.ts`, `consent-texts.ts`.
Acceptance:
- Items skeleton: 2-col ranking cards (4 list rows with metrics line each) + table card with toolbar stub and about 6 columns, no third card; mobile: table skeleton fits 360 px without overflow.
- `RankingEmpty` migrated to compact `EmptyState` (icon, existing title/why, progress as `action` slot); masked progress behaviour unchanged.
- Client events skeleton: summary card (icon + large number + rule text lines), days card (chart skeleton + collapsible stub), `lg:grid-cols-3` with 2/3 products table and 1/3 collections table, footnote stub.
- No-events state: when `events_since === null` render one `ReportEmpty` (cause no-consent, shield icon) instead of three identical `InlineEmpty`s; keep rule text and footnote; `report.enabled === false` keeps the existing warning banner and uses tracking-off copy. Small-cell display (`CellText`) unchanged.
- No new "n of m" or ratio near masked cells.

### WP4 - Cleanup (after WP1-3 merge)
Files: `report-skeletons.tsx`.
Acceptance: remove `TrafficSkeleton`, `FunnelSkeleton`, `SourcesSkeleton`, `ItemsSkeleton`, `CrawlersSkeleton`, `ClientEventsSkeleton` (grep for zero imports); keep `CountriesSkeleton` and `TableBlockSkeleton` until the countries/city-drilldown pass. `npm run lint` green with no unused exports.

## 5. Preserved behavior
Gates (`Action.Shop.View` in the funnel panel), query keys and server functions, period handling, small-cell masking (`cellOf`, `SMALL_CELL_*`, D9: no ratio beside masked counts), pt-BR texts for non-state copy. No API or permission change is needed for any package; the optional "ever had data" signal would be a separate item.

## 6. Verification
design-review at 360, 768, 1280: throttle network to see skeleton, compare heights to content (no layout shift); force error (offline) and click retry; emulate `prefers-reduced-motion` (no pulsing in any skeleton incl. chart); screen reader: one status region per skeleton, `aria-busy` present; empty states show icon + title + why. Static: `npm run typecheck`, `lint`, `format:check`; add unit tests for states-texts and for any new pure logic (cause selection). No build run.

## 7. Open questions (product)
1. Tracking-off empty copy: should it point to where the owner turns counting on (settings location) or stay informational?
2. Can we get an "ever had data" signal to separate "none yet" from "none in this period"? If not, ship one shared copy.
3. Period-switch action in the "period" empty state: wanted, or keep text only?
4. Funnel gate card: show an empty hint when no gate data, or stay hidden as today?
