# Analytics layout refactor: mockup "Analytics · redesenho"

Audience: owner (decisions), developers (implementing). Status: proposta. Scope: layout, hierarchy, copy, states. No change to server functions, SQL, derive rules or `Action.Shop.View`.

Source: design canvas, 8 screens + sidebar (`Visao-geral`, `Trafego`, `Funil`, `Rastreadores`, `Origens`, `Paises`, `Paises-com-dados`, `Produtos`, `Consentimento`, `Sidebar`). Mockup HTML had its inline styles read only partly (grid column counts were not recoverable); exact columns/spacing must be taken from the canvas in a browser.

## 1. What the mockup changes (owner's own notes, `canvas.json`)

- Compact header; CDN notice becomes a dismissible banner.
- Alerts on top ("Merece atenção": 404, robot spike, missing country).
- Charts: bars per day, funnel, sources, page types.
- Empty states become one line, not a card.
- Long tables: tabs, search, empty columns hidden, "Ver todos".
- Sidebar grouped: Loja · Diagnóstico · Privacidade.
- Deltas vs previous period "when previous data exists"; "Ver URLs 404" is a new screen.

## 2. Current baseline (evidence)

- Routes: `src/routes/admin/_app/(analytics)/analytics/{route,index,traffic,countries,sources,funnel,items,crawlers,consent}.tsx`; layout route gates `Action.Shop.View` (route.tsx:8), `?days=` via `parsePeriodSearch`.
- Shell: `AnalyticsScreen` (`analytics-layout.tsx`): `PageHeader` with breadcrumb, period `Select` row + "Sobre estes números" collapsible, period note, 3 stacked `AlertBanner`s (status error, render-off, lower bound), then body.
- Bodies: `overview-page.tsx` (KPI row + 7 `OverviewCard`s, text KPIs only, no charts), `traffic-tab`, `countries-tab` + `country-globe-card` (cobe globe), `sources-tab`, `shop-funnel-panel`, `items-tab`, `crawlers-tab`, `client-events-tab`; all via `ReportBody` + `ReportTable` + `SectionCard`.
- Nav: `analyticsNavigation` in `nav-config.ts:246`, one section without label; `app-sidebar.tsx:274` already renders `section.label`.
- Charts: recharts 2 and `shared/ui/chart.tsx` exist (used in `components/erp/reports/charts.tsx`); no analytics chart yet.
- Masking: `cellOf` / `isSmallCell` (`SMALL_CELL_LIMIT = 5`), `MIN_HUMAN_RENDERS = 20`, funnel fixed 30 days (chip `FUNNEL_FIXED_CHIP`).

## 3. Gap analysis per screen

Legend: OK = already matches, GAP = work, FLAG = see section 4.

### Shell (all screens)
| Mockup | Current | Gap |
|---|---|---|
| Header: h1 + one-line description, period as compact trigger "Últimos 30 dias", "Sobre estes números" as ghost button, no breadcrumb | Breadcrumb + PageHeader + labelled `Select` + outline button + note | GAP: compact header, drop breadcrumb (group is in sidebar now). Keep a programmatic label on the period control (a11y) |
| Meta line "Dias UTC inteiros, hoje incluído · máximo 13 meses" always visible | `PERIOD_NOTE` | GAP minor (reposition). FLAG: "13 meses" vs options 7/30/90/365 |
| Lower-bound notice: one dismissible banner with "Saber mais" | Always-visible info banner | GAP. FLAG D2 (dismiss persistence) |
| Status/off notices | `Notices` | OK, keep above content |

### Visão geral
| Mockup | Current | Gap |
|---|---|---|
| "Merece atenção" alerts (404 share, robot spike, country missing) with link each | none | GAP, new derived alerts. FLAG thresholds (D3) |
| 4 KPIs: Humanos, Parcela de robôs, Na sacola, Pago ("1 de 4 checkouts iniciados") | 4 KPIs, hints differ | GAP copy/hints; funnel KPIs need the 30-day chip |
| Sections with charts: bars per day, funnel bars, sources bars, crawler page types, country empty line, items empty line + progress "14 de 20", consent single line | 7 text-KPI cards in 3-col grid | GAP: rebuild cards around mini-charts; one-line empties |
| Order: Traffic, Funnel, Sources, Crawlers, Countries, Items, Consent | Traffic, Countries, Sources, Funnel, Items, Crawlers, Consent | GAP order |

### Tráfego
| Mockup | Current | Gap |
|---|---|---|
| Alert "2.088 de 2.291 humanos (91%) caíram em 404" with "Ver URLs 404" + "Dispensar" | none | GAP. FLAG: 404 URL screen has no data (D4) |
| KPIs: Renderizações, Humanos, Robôs, Parcela de robôs | same 4 inside a `SectionCard` | GAP: lift KPIs out of card |
| Stacked bar chart per day, toggle "Absoluto / % de robôs", legend, gaps for days without records | table only (`TRAFFIC_DAYS_TITLE`) | GAP chart. FLAG masking in bars |
| "Páginas mais vistas por humanos": horizontal bars, "Ocultar 404" toggle | table by kind (humans/bots/total/share) | GAP |
| "Dados por dia · 15 linhas" collapsed table | table open, `max-h-96` | GAP: table becomes the collapsed text alternative of the chart |

### Funil
| Mockup | Current | Gap |
|---|---|---|
| KPIs: Sacola→checkout 30,8% (4 de 13), Checkout→pago 25,0%, Sacola→pago 7,7% | KPIs are counts + abandoned | GAP: rate KPIs |
| Funnel bars with drop-off text between steps (terracota) and "Portugal" chip; note "views not measured without consent" | table per country | GAP chart; per-country table collapsed when one market |
| "Abandonados 3" card | KPI in the panel | GAP minor |
| "Conta obrigatória no checkout" card, "< 5" text | `GateCard` table | GAP restyle; masking already exists |
| Period chip "Período fixo: 30 dias" in header | chip in route | OK, move into header |
| Footer note "Adições à sacola desde 09/12/2026" | `funnelCountersSinceOf` | OK |

### Rastreadores
| Mockup | Current | Gap |
|---|---|---|
| 2 alerts: robots on 404, robots on noindex pages | none | GAP (derivable from `crawlerRowsOf`, kinds `not_found`/`noindex`) |
| "Por tipo de página": stacked bars by actor (busca, IA, IA a pedido, automático) with legend | table by kind | GAP chart |
| "Por produto e coleção": tabs Produtos / Coleções (n), search "Buscar item", sort note, empty columns hidden with "Mostrar", "Ver todos" (top 10) | two plain tables | GAP: shared table toolbar (D5 pattern) |

### Origens
| Mockup | Current | Gap |
|---|---|---|
| Banner "Direto está inflado" with total 244 vs 2.291 in Tráfego | class table + note | GAP (sum is derivable) |
| Bars by source type with "< 5 · 0,4%" | class table with share | GAP chart. FLAG: share beside masked count |
| Sites de origem table; "UTM permitidos" with one-line empty | host/UTM tables | GAP minor |
| Note: no conversion by origin (needs visitor ID) | none | GAP copy |

### Países e cidades (two boards: "hoje" empty and "com dados")
| Mockup | Current | Gap |
|---|---|---|
| "Hoje": alert "Nenhuma visita chegou com país" + link "Ver como verificar" + link to example layout; table with "Sem dado"; map empty line; collapsed "Rankings por país · 3 painéis vazios", "Por dia", "Avisos (4)" | table first, globe card, ranked tables, series, notices expanded | GAP restructure to collapsed sections. FLAG: "Ver a tela com dados (exemplo)" link |
| "Com dados": square tile map "um bloco por país", gradient fill, grey tile = no visits | cobe globe (owner decision D1) | FLAG: replaces the globe; tile colours break design system |
| Ranking bars "Pessoas prováveis por país" (top 10 + Outros, min 20), "Interesse por país" (bag per 100, dashed store average, n=, masked rows with reason) | ranked tables, `InterestCard` | GAP charts; "Interesse" mostly OK |
| "Cidades": country picker + toggle "Renderizações / % do país", top-city bars, summary line "64,8% em Porto e Lisboa" | `city-drilldown` | GAP restyle; verify `CITY_*` gates (`cities_since`, `enabled`) |
| "Por dia, por país" stacked series, "Robôs por origem de rede" | `SeriesCard`, robots table | GAP |

### Produtos e coleções
| Mockup | Current | Gap |
|---|---|---|
| Alert "Quase só robôs leem os produtos" | none | GAP derived (thresholds D3) |
| "O que funciona" / "Pontos fracos" side by side, empty = one line + progress "14 de 20" | `Ranking` cards | GAP |
| Table: tabs Produtos/Coleções, columns incl. "Aviso" icon, "Saída principal" hidden until eligible, "Ver todos" | two tables with `Flags` | GAP. FLAG: hover-only warning tooltip; ratio vs masked cells |

### Consentimento
| Mockup | Current | Gap |
|---|---|---|
| Title "Consentimento", sidebar group "Privacidade" | title/nav "Visitantes", page "Visitantes com consentimento" (owner decision earlier, legal wording Q4) | FLAG D6 |
| Single info strip "34 eventos desde 11/12/2026 · não é o total, sem taxa de consentimento" | `AlertBanner` when off + tables | GAP copy/strip |
| Tables per day / product / collection; "·" = zero, "< 5" masked | same | GAP restyle. a11y: "·" needs sr-only "0" |

### Sidebar
Groups Loja (Visão geral, Funil, Tráfego, Origens, Países e cidades, Produtos e coleções) · Diagnóstico (Rastreadores) · Privacidade (Consentimento). Current: one unlabelled section, order Tráfego, Países, Origens, Funil, Produtos, Rastreadores. GAP small (section labels already supported). Mockup hex colours are inventions: map to tokens.

## 4. Conflicts and unsupported data (not silently included)

1. Tile map colours: mockup uses a blue (`#3E6FB6`) and cool greys (`#C8CCD0`, `#BCC3CE`...). Violates design-system guardrail (no greys, six brand colours only). Must be recoloured with brand tokens (areia/terracota ramp, "no visits" = `areia-escura` outline + text label, not colour alone).
2. Tile map vs globe: mockup drops the cobe globe (owner D1). Decision D1.
3. Percent beside masked counts (Origens "< 5 · 0,4%", Visão geral "< 5 · 0,8%", Produtos "28,6%" with views 14 and bag "< 5", "50,0%" with both "< 5"): the ratio re-discloses the masked value (0,4% of 244 is 1). Current code already does this (`sources-tab.tsx:41` share, `items-tab.tsx:69` `bagBps`). Plan: suppress the ratio when numerator or denominator is a small cell. This is a behaviour change to derive/display: separate item (WP-P), needs owner OK; pre-existing, not a mockup regression.
4. Charts reveal exact small values by bar height (per-day humans/robots, per-country tiles show "14"). Tooltips and labels must use `cellOf`; bars for masked cells drawn as zero-height with a "< 5" marker, never a scaled bar. Daily-total bars are aggregate; accepted if labels are masked (D7).
5. Funnel fixed 30 days: Visão geral KPIs "Na sacola" and "Pago" and the funnel card must keep the 30-day chip; they must not follow the period control. Countries "Compras" mode is also 30 days.
6. Consent: counts only from those who accepted; no rate, no totals comparison. Mockup respects it; keep copy. Do not add "taxa de consentimento" anywhere.
7. Deltas vs previous period: backend has no previous-period query; 365 days would need 730 days (> 13 months). Out of scope; the mockup itself defers it.
8. "Ver URLs 404": the renders store only `kind`, not URL (`render-constants`). No data exists. New screen implies capturing paths: new data, privacy review (URLs can carry personal data), new SQL. Out of this refactor.
9. "Ver como verificar" (Cloudflare country setting) target is undefined: needs a docs page or inline help text.
10. "Rankings by country min 20" vs "map needs at least 5" in the mockup: two thresholds. Use constants (`MIN_HUMAN_RENDERS` 20 for rankings, `SMALL_CELL_LIMIT` 5 for display) and say so in the copy.
11. Alert thresholds ("91%", "pico", "quase só robôs") are product rules not in code.
12. Map hover/tooltips and "Passe o mouse no ícone" are hover-only: must also work on focus and touch (use `WarningTip`/popover pattern).
13. Copy: brand-tone check ok; keep pt-BR strings in texts files. The mockup says "Renderizações"/"Humanos": keep as is.

## 5. Work packages (dependency order)

Texts note: `analytics-texts.ts` is shared and will conflict in parallel work. Each package adds its strings to a new per-screen file (precedent: `globe-texts.ts`), and only WP-N touches the title constants in `analytics-texts.ts`.

Parallel map: Wave 1 = WP-N, WP-S, WP-C (disjoint). Wave 2 = WP-T, WP-F, WP-O, WP-K, WP-I (disjoint tab files; all need WP-S and WP-C). Wave 3 = WP-V (needs WP-C and the chart/alerts it reuses), WP-G (country, largest, own files, can start with Wave 2). WP-P last or independent (touches derive/display).

### WP-N Navigation (Wave 1, dev A)
- Files: `src/components/shared/admin/nav-config.ts`, `nav-config.test.ts`, `src/lib/analytics/overview/nav-titles.test.ts`, title constants `TAB_*` in `analytics-texts.ts`.
- Target: three labelled sections Loja / Diagnóstico / Privacidade, order per mockup; item for `consent` titled per D6. Every item keeps `action: Action.Shop.View`.
- A11y: section labels are real group labels (already `SidebarGroupLabel`); targets >= 44 px (check existing).
- Accept: nav test updated and green; user without `shop.view` sees none; active highlight on every route.

### WP-S Shell (Wave 1, dev B)
- Files: `analytics-layout.tsx`, new `analytics-header.tsx`, `analytics-banner.tsx` (or inside layout), texts file `shell-texts.ts`; `route` files only if funnel chip moves (funnel.tsx).
- Target: compact header (title, description, period trigger, "Sobre estes números"), meta line, lower-bound `AlertBanner` info with "Saber mais" (opens existing disclosure) and "Dispensar" (D2). Period control: keep `Select` (id, visible or `sr-only` label); funnel route shows the 30-day chip in the same slot instead. Notices unchanged in logic. Reuse `PageHeader` without breadcrumbs if it supports it; otherwise extend with a prop (not a new header).
- States: dismissed vs shown; status error stays `role="alert"`; dismiss button `aria-label` "Dispensar aviso", 44 px.
- Accept: all 8 routes render the new header at 360/768/1366; period still `?days=`; funnel stays fixed; disclosure keyboard operable; dismissed notice does not hide the render-off or error notices.

### WP-C Chart and table primitives (Wave 1, dev A after WP-N, or dev C)
- Files (new): `src/components/analytics/overview/{day-bars-chart,ratio-bars,stacked-bar,collapsible-data,table-toolbar,hidden-columns}.tsx`, `chart-colors.ts`; reuse `shared/ui/chart.tsx` (recharts), `tabs`, `input`, `toggle-group`, `collapsible`, `WarningTip`, `EmptyState`, `InlineEmpty`.
- Targets: (a) day bars (stacked, absolute/percent toggle, gaps for missing days); (b) horizontal ranked bars with text value on each row (no colour-only); (c) stacked bar by category with legend; (d) `CollapsibleData` ("Dados por dia · N linhas") wrapping `ReportTable` as the chart text alternative; (e) `TableToolbar`: tabs with counts, search (labelled), "Ver todos" with row limit, "Coluna X oculta: 0 em todos os itens. Mostrar".
- Colours: brand tokens only (terracota, cacto, areia ramps); series also distinguished by pattern/label, 4.5:1 text, 3:1 graphics. Check which tokens exist in `src/styles.css` before choosing; do not add chart palettes without owner OK (D8).
- States: skeleton shaped like the chart; empty = one-line `InlineEmpty` with icon + text.
- A11y: chart wrapper `role="img"` with a generated summary label (mockup has one for the day chart: peaks and gaps), data table always reachable; tooltips on focus too; `prefers-reduced-motion` disables animation; small cells shown as "< 5" via `cellOf`.
- Accept: storybook-less; verified through WP-T. Typecheck, lint, format. Unit test for the label/mask helper.

### WP-T Tráfego (Wave 2)
- Files: `traffic-tab.tsx`, `traffic.tsx` route, `report-skeletons.tsx` (`TrafficSkeleton` only), `traffic-texts.ts`.
- Target: 404 alert (conditional, dismissible per D2; link per D4), KPI row, day chart with toggle, pages bars with "Ocultar 404", collapsed days table.
- Accept: numbers equal current derive output; the 404 alert shows only when share >= threshold (D3); no URL link unless D4 option chosen.

### WP-F Funil (Wave 2)
- Files: `shop-funnel-panel.tsx`, `funnel.tsx`, `FunnelSkeleton`, `funnel-texts.ts`.
- Target: 3 rate KPIs, funnel bars with drop text, "Abandonados", gate card, per-country table collapsed when a single market. Keep `Action.Shop.View` check in the panel (also used elsewhere: confirm no other importer before restructuring).
- Accept: chip "Período fixo: 30 dias" visible; paid-exceeds-started error banner preserved; drops text not colour-only.

### WP-O Origens (Wave 2)
- Files: `sources-tab.tsx`, `sources.tsx`, skeleton, `sources-texts.ts`.
- Target: "Direto inflado" banner with computed sum, bars, tables, UTM empty line, no-conversion note.
- Accept: small cells masked; shares per WP-P decision.

### WP-K Rastreadores (Wave 2)
- Files: `crawlers-tab.tsx`, `crawlers.tsx`, skeleton, `crawlers-texts.ts`.
- Target: two derived alerts, stacked-by-actor bars, items table with `TableToolbar`.
- Accept: hidden empty column is announced and restorable; search has a label.

### WP-I Produtos e coleções (Wave 2)
- Files: `items-tab.tsx`, `items.tsx`, skeleton, `items-texts.ts`.
- Target: alert, two ranking cards with progress (`role="progressbar"` values 14 of 20), table with `TableToolbar`, warning icon via focusable tip, "Saída principal" hidden until eligible.
- Accept: ranking eligibility unchanged (`MIN_HUMAN_RENDERS`); flags readable without hover.

### WP-V Visão geral (Wave 3, needs WP-S, WP-C)
- Files: `overview-page.tsx`, `overview-cards.tsx`, `index.tsx`, `overview-texts.ts`.
- Target: "Merece atenção" alert list (reusing derived data already fetched by the cards via shared query keys, no new queries), 4 KPIs, section cards in mockup order each with mini-chart, link "Ver análise →", one-line empties, per-card skeleton/error (keep `CardBody` pattern so one failure never blanks the page). Funnel KPIs and card carry the 30-day chip. Keep funnel query gated by `can(Action.Shop.View)`.
- Accept: 360 px single column; each card independent loading; counts equal the detail screens.

### WP-G Países e cidades (Wave 3, parallel to WP-V; needs WP-S, WP-C, D1)
- Files: `countries-tab.tsx`, `country-globe-card.tsx` (or new tile map), `city-drilldown.tsx`, `countries.tsx`, `globe-*` files, skeleton, `countries-texts.ts`.
- Target (if D1 = tile map): grid of tiles by country (a layout table of country coordinates, like `country-centroids.ts`), toggle Visitas/Compras, scale legend, list alternative; if D1 = keep globe: restyle only. Empty board = alert + table + one-line map empty + collapsed sections with counts. Cities as bars with country picker and toggle. Interest chart with dashed store average and masked-row reason text.
- Accept: same thresholds (20 for rankings/cities, `SMALL_CELL_LIMIT` for display); "Sem dado" row stays; map never the only way to read data; keyboard focus on tiles with country name in label; reduced motion; 360 px tiles scroll/wrap.

### WP-M Consentimento (Wave 2, small)
- Files: `client-events-tab.tsx`, `consent.tsx`, `consent-texts.ts`.
- Target: info strip, three tables with `CollapsibleData` where long, "·" with sr-only "0", footnote.
- Accept: no consent-rate wording; renamed titles per D6; off state keeps its warning banner.

### WP-P Masking of derived ratios (independent, after owner OK)
- Files: `derive.ts` (`bagBps`, `shareBps`), `sources-tab.tsx`, `items-tab.tsx`, tests.
- Target: ratio shown as "—" when numerator or denominator is a small cell. Behaviour change, separate PR, tests first (`derive.test.ts`).

## 6. Verification

- `npm run typecheck`, `lint`, `format:check`, derive/nav unit tests; no build.
- `design-review` at 360, 768, 1366, 1920: every screen in loading, empty, error, populated; light and dark; keyboard (sidebar, period, toggles, tabs, search, tooltips); reduced motion; user without `shop.view` blocked.
- Privacy check per package: no unmasked number below 5 in text, tooltip, aria-label, chart or ratio.

## 7. Open decisions for the owner

- D1 Country view: (a) keep globe, restyle only; (b) replace by tile map as in the mockup (recoloured, accessible); (c) both, tile map first, globe behind a toggle. Recommend (b) or (c).
- D2 Lower-bound notice dismiss: (a) per session; (b) remembered in the browser until the rule text changes; (c) not dismissible, but one line. Recommend (a).
- D3 Alert thresholds: (a) fixed rules I propose (404 share >= 50% of humans, robots day >= 60% of the day, ignoring days below 20 renders); (b) you define; (c) no auto alerts, only the banner.
- D4 "Ver URLs 404": (a) omit the link now; (b) link to Rastreadores; (c) separate task to capture 404 paths (new data, privacy review).
- D5 Table toolbar scope: (a) Rastreadores and Produtos only (mockup); (b) every long table.
- D6 Consent naming: (a) mockup "Consentimento"; (b) keep "Visitantes" (earlier owner decision, legal wording); (c) "Com consentimento".
- D7 Chart bars for small cells: (a) zero-height bar + "< 5" label; (b) hide the chart bars below 5 days entirely.
- D8 Chart palette: (a) terracota + cacto + areia-escura with patterns; (b) request new official tones.
- D9 Percent beside masked counts (WP-P): (a) suppress ratio (recommended); (b) keep as today.
- D10 "Ver como verificar": (a) inline help text; (b) docs page; (c) remove link.
- D11 Period options with "máximo 13 meses": keep 7/30/90/365 (a) or add 395 days (b, backend limit to confirm).
