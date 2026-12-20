# Analytics layout refactor: code review

Scope: uncommitted diff plus untracked files against `docs/design/analytics-layout-refactor-plan.md`. Skeleton and empty-state work is excluded.

Executed: `vitest run` on `src/lib/analytics`, `src/components/analytics`, `nav-config.test.ts`, `src/lib/shared/analytics` (28 files, 484 tests passed); `eslint --max-warnings 0` on `src/components/analytics`, `src/lib/analytics`, `nav-config.ts` (clean); `tsc --noEmit` (only the last 15 lines were captured; those show 2 errors, both in `chart-skeleton.tsx`, so more may exist above them). Not executed: browser, `check:consistency`, `format:check`.

## Verdict: APPROVE WITH CONDITIONS

There is no blocking defect. The geo exception is contained. The funnel and purchases stay fixed at 30 days. The SQL is correct. Fix the Medium findings (M1, M2) or get an explicit owner waiver before merge. M3 and the Lows can follow.

## Medium

**M1. Chart masking is defeated by the adjacent data table (subtraction).**
- `traffic-tab.tsx:84-90` shows Humans, Bots and Total per day with `cellOf` on each. If bots is below 5 and the total is 5 or more, bots = total minus humans, exactly.
- The day chart deliberately hides this (`chart-data.ts:100`, `totalText` is "—" when any series is small). The collapsed table, which is the chart's text alternative, reveals it.
- The same pattern applies to:
  - `traffic-tab.tsx:233-250`, the KPI trio Renderizações, Humanos and Robôs.
  - `crawlers-tab.tsx:84` and `:173`, the Total column next to the per-actor columns.
  - `crawlers-tab.tsx:129`, the row total next to `StackedBar`. `chart-data.ts:164-178` bases width on the full total, so the unfilled gap also equals the masked amount.
- It is pre-existing at table level (the baseline `traffic-tab.tsx` and `crawlers-tab.tsx` already used `cellOf` on every column). The refactor adds more surfaces, and the plan (§4.4, §6) requires "no unmasked number below 5 in text, tooltip, aria-label, chart or ratio".
- Fix: mask the total (use "—") when any component is small. Compute the segment width over the visible sum only.

**M2. Geo exception reaches the Overview "Países" card, the interest chart and purchases.**
- `country-derive.ts:75` changes `topPeopleCountriesOf` from `MIN_HUMAN_RENDERS` (20) to `GEO_MIN_CELL` (1).
- That helper is also used by `overview-logic.ts:153` (`topCountryLinesOf`), so the Overview card now lists countries with 1 visit.
- This is consistent with the owner's intent, since the card is geographic. It is not listed in `analytics-space.md` "Geographic minimum", which names only countries, cities and the globe.
- `interestRowsOf` (`country-derive.ts:120`) drops the bag-count mask. `isGeoSmallCell` is always false for integers, so it is a no-op. A country with person at least 20 and bag 1 now shows "1 added to bag" and a per-100 rate.
- `visibleCountryTotalsOf` (`globe-markers.ts:43`) also applies the exception to the Compras (purchases) mode of the tile map and globe. `docs/espacos/analytics-space.md` says purchases are included. Confirm that the owner meant purchases and bag adds, not only visits. The Funil screen still masks per-country paid below 5, so the same data is masked on one screen and exact on another.
- No bleed was found into Traffic, Sources, Funnel, Items, Crawlers or Consent. These use `cellOf`/`isSmallCell`, and `globe-markers`, `city-derive` and `country-derive` are the only consumers of the GEO helpers.
- Recommended: list Overview, interest and purchases in the doc as covered by the exception, or restore the 20 and 5 floors for those. Note the re-identification risk of 1 visit plus city plus day, and the 7-day minimum city window that remains.

**M3. Four crawler actors but three chart styles.**
- `chart-colors.ts:12-16` defines 3 styles and `seriesStyleOf` wraps with `index % 3`.
- `crawlers-logic.ts:27-33` yields up to 4 bot actors, so the 4th gets the same terracota solid style as the 1st in `StackedBar`.
- The legend text still distinguishes them, but the plan requires "pattern/label" per series.
- Add a 4th style, or reuse a style only with a distinct outline.

## Low

- **L1.** `city-derive.ts:39` and `:67` are now dead branches, because `value > 0 && value < 1` is never true for integers. `city-drilldown.tsx:46` still maps `CityCellKind.Small` to `SMALL_CELL_TEXT` ("< 5"), which is wrong if it is ever reached. The old server nulls no longer exist. Remove the branch or use `GEO_SMALL_CELL_TEXT`.
- **L2.** `consent-logic.ts:20-21` uses the stand-in `SMALL_CELL_LIMIT - 1` so the chart masks it. That works, but it is coupled to `isSmallCell` and is fragile. Days with no record are filled with zeros (`consent-logic.ts:41-47`) instead of "no record", unlike the Traffic chart.
- **L3.** `analytics-layout.tsx:150` keeps the breadcrumb that the plan said to drop (WP-S). Confirm this is intended.
- **L4.** `session-dismiss.ts:33` uses a server snapshot of `true` (dismissed). There is no hydration mismatch, but the Traffic alerts and the lower-bound banner mount after hydration, which causes layout shift. The dismiss is per session with no reset key, so a new, different alert of the same kind stays hidden. This is acceptable under D2(a).
- **L5.** `hidden-columns.tsx:24` has a hard-coded sr-only " coluna " literal. The project convention is to put text in constants.
- **L6.** The tile map uses `text-[0.65rem]` in 2.25rem tiles (`country-tile-map.tsx:22,30`). Verify contrast (areia-clara on terracota, and the level-2 `color-mix` tile) and the 360 px width in `design-review`.
- **L7.** Hover or title-only tooltips on non-interactive tiles (`country-tile-map.tsx:131`, Compras mode) are backed by sr-only text. This is acceptable, but those tiles are not focusable. The scroll region is focusable (`tabIndex=0`).
- **L8.** `tsc` reports 2 errors in `chart-skeleton.tsx:43,45` (`exactOptionalPropertyTypes`). This is the in-progress states work, so it is not assessed here, but it will fail the push hook.

## Checked, no issue

- **Privacy primitives.**
  - `rankedRowsOf` draws masked rows as zero-width bars (D7 option a).
  - Percent mode hides every series when any series or the total is small (`chart-data.ts:79`).
  - The peak label and the tooltip use masked text.
  - `safeShareBps` also checks `total - part`.
  - `directBannerOf` hides the total when any class is small.
  - `bagRateTextOf` and `maskedRatioBps` suppress ratios (D9). `paidHintOf` and `rankingProgressOf` omit `aria-valuenow` when masked.
  - Alerts show counts only through `safeShareBps` or `cellOf`.
- **Funnel and purchases.** `ShopFunnelPanel` and the Overview funnel query use `[QueryKey.ShopFunnel]` with no days. The funnel route keeps `showPeriod={false}` and the `FUNNEL_FIXED_CHIP`. `OverviewCard fixedPeriod` and the Overview KPI hints carry the chip. The `?days=` handling is untouched (no route files changed). The tile map Compras mode shows the chip. The `Action.Shop.View` gate is preserved in `ShopFunnelPanel`, `FunnelKpis`, `FunnelCard` and `GlobeSection`. All hooks run before the early returns.
- **SQL `20270225000100_shop_city_report_geo_minimum.sql`.**
  - It has the same signature and return type, with `security definer`, `search_path` pinned and a single `has_action('shop.view')` check.
  - Revoke and grant match the previous migration.
  - The 7-day window, country regex and XX/ZZ guards are kept.
  - It uses `create or replace` as a new file and does not edit `20270205000500`.
  - It returns raw `(city, column)` cells with total at least 1, and the `~other` overflow flows through as an ordinary row. This is no wider than the intent.
  - `analytics-migration.test.ts` covers it and passes. Not applied to any remote database, per the doc.
- **Navigation.** There are three labelled groups, and every item keeps `Action.Shop.View`. "Visitantes" is kept (D6). `app-sidebar.tsx:85` sets `aria-current`. The nav test passes.
- **SSR and motion.** `use-reduced-motion.ts` uses `useSyncExternalStore` with a server snapshot. The globe is lazy-loaded behind a `mounted` flag with a `Suspense` fallback. Chart animation is disabled under reduced motion, and the `CollapsibleData` chevron uses `motion-reduce`.
- **Brand tokens.** Charts and tiles use only terracota, cacto, areia and tinta variables. There is no mockup blue or grey. `bg-muted` on the consent "< 5" pill is an existing design-system token.
- **Cross-space imports.** ESLint passes. `analytics` imports only from `shared`.
- **Toolbar and keyboard.** The table toolbar search is labelled, tabs show counts, and hidden columns are announced via `aria-live` and are restorable.
- **Not reviewed.** `analytics-states-audit.md` and skeleton work (out of scope, as requested).
