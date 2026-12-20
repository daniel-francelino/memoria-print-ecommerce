# Analytics layout refactor: code review, second pass

Scope: fixes made after `analytics-layout-refactor-code-review.md` (M1, M3, L1, L2, L7) and the skeleton / empty-state work (`docs/design/analytics-states-audit.md`). Reviewed at HEAD `7fd1cc5`, with a clean working tree.

Executed: `tsc --noEmit` (exit 0, no output). A static unused-export scan (script in the scratchpad) over `src`. Not executed: `eslint`, `vitest`, `check:consistency`, browser. My eslint and orphan-file scan hit the shell timeout, so lint and the orphan check are unverified. Claims below come from reading the code.

## Verdict: APPROVE

No blocking or Medium defect. M1 and M3 are fixed. One residual Low on cross-aggregate masking and a few Lows or nits remain. M2 is awaiting an owner decision and is not re-reported. The affected files are listed in the last section.

## Findings (severity-ranked)

**Low-1. Cross-aggregate subtraction between a KPI and its breakdown (residual, not covered by M1).**
- `traffic-tab.tsx:284` shows the Humans KPI exactly when it is 5 or more. `PagesCard` (`traffic-tab.tsx:177-183`) breaks the same Humans total down by kind with `rankedRowsOf`, which masks values below 5.
- With exactly one masked kind, that kind = Humans KPI minus the visible kinds. The day table (`traffic-tab.tsx:92-93`) against the period KPI has the same shape.
- This is complementary suppression, one level above the row-level M1 fix. The plan's "recoverable by subtraction" rule arguably covers it.
- The data is aggregate counts with no identifiers. Accept it with a note in `analytics-space.md`, or mask the KPI when any breakdown cell is small.

**Low-2. `DayBarsChart` `Patterns()` has no `grid` branch (`day-bars-chart.tsx:24-59`).**
- Series index 3 would draw as solid `terracota-escura`.
- It is unreachable today: the day charts have at most 3 series (Traffic 2, Consent 3). `StackedBar` and the legend use `patternCssOf`, which does handle `grid`.
- Add the branch before a 4-series day chart exists.

**Low-3. The Consent day chart still fills days with no record with zeros (`consent-logic.ts:44-49`).**
- This is old L2, still open. It means "no record" renders as 0, unlike Traffic ("sem registro"). It is not a privacy issue.
- The stand-in `MASKED_COUNT = 1` (`consent-logic.ts:16,27`) still depends on `isSmallCell(1)` being true. The coupling is covered by `consent-logic.test.ts`.

**Low-4. Dead exports and constants with no non-test reference** (a static scan of `src` finds only the definition):
- `chart-texts.ts:31` `TOOLBAR_NO_MATCH`.
- `client-types.ts:24` `ClientEventsRow`.
- `countries-texts.ts:31` `COUNTRIES_SERIES_TOGGLE`, and `:37` `INTEREST_ELIGIBLE_NOTE`.
- `crawlers-texts.ts` `CRAWLERS_KIND_EMPTY`.
- `derive.ts` `kindRowsOf`.
- `globe-texts.ts` `GLOBE_TITLE`, `GLOBE_TABLE_HINT`, `GLOBE_MASK_NOTE`. These were left behind by the L1/L2 cleanup.
- `overview-texts.ts` `OVERVIEW_TRAFFIC_EMPTY`, `OVERVIEW_FUNNEL_EMPTY`, `OVERVIEW_COUNTRIES_EMPTY`, `OVERVIEW_CONSENT_EMPTY`, `OVERVIEW_CONSENT_OFF`.
- `traffic-texts.ts` `TRAFFIC_ALERT_REGION`, `TRAFFIC_MODE_BOTS_LABEL`.
- Whether any is used only by a test was not checked (some greps timed out). Remove them or wire them in.

**Low-5. Multiple `role="status"` on the Overview, and none on the paid-map skeleton.**
- Each Overview card has its own `StatusSkeleton` (`overview-skeleton.tsx`). That is acceptable because the cards load independently, but a screen reader may announce several "loading" messages.
- `TileMapBodySkeleton` used as `paidStatus` (`countries-tab.tsx:343`) has no status role of its own. `ReportBody` renders it bare, so the Compras load is silent.
- The other screens (traffic, funnel, sources, crawlers, items, client-events, countries) each render exactly one status, and no nested status was found.

**Low-6. Carried over from the first review.**
- L3: the breadcrumb is kept (`analytics-layout.tsx:150`). Confirm it is intended.
- L4: `useSessionDismiss` uses a server snapshot of `true` (`session-dismiss.ts:29`). There is layout shift after hydration, which is acceptable.
- L6: the `text-[0.65rem]` tiles still need a contrast check in `design-review`.
- L5 is fixed (no hard-coded " coluna " literal in `hidden-columns.tsx`). L8 is fixed (`tsc` is clean).

## Verification by item

**(1) M1 and M3: fixed.**
- `maskedTotalText` (`chart-data.ts:153`) is used for:
  - the day table total (`traffic-tab.tsx:97`);
  - the Renderizações KPI (`traffic-tab.tsx:278`);
  - the crawler kind row total (`crawlers-tab.tsx:88-92,171`), the kind table and the items table (`crawlers-tab.tsx:100,215`);
  - the crawler alert title (`crawlers-tab.tsx:117`).
- Bot share goes through `safeShareBps`, which also checks `total - part` (`traffic-rules.ts:14-18`).
  - The 404 alert title shows counts only when `notFound`, `humans` and `humans - notFound` are all 5 or more. Otherwise it uses count-free copy (`traffic-texts.ts:8-13`).
  - The bot-day alert shows only a percentage, and only when it is safe.
- `segmentsOf` (`chart-data.ts:167-186`) sizes widths over the visible sum, so the gap no longer equals the masked amount. It hides shares when any item or the total is small. Masked segments get width 0.
- The day chart masks `plotted`, `texts` and `totalText`. The percent mode hides all series when any is small. The peak label skips masked days. Tooltip, sr-only suffix and `LabelList` use masked text only. The axis auto-domain uses plotted values only.
- M3: `chart-colors.ts:13-18` has 4 distinct styles (solid, stripes, dots, grid) for the 4 bot actors. See Low-2 for the one gap.
- Ranked bars (`RatioBars`) draw masked rows at width 0 with masked text. See Low-1 for the one remaining subtraction path.

**(2) L1, L2, L7: no reachable behaviour change.**
- `city-derive.ts`: the `Small` kind and the dead branches are gone, and only `Value` and `Hidden` remain. `Hidden` is reachable only when the server returns `total === null` (`:66-69`). `city-drilldown.tsx:51-52` renders it as "—". The `GEO_MIN_CELL = 1` path is unchanged.
- Compras tiles (`country-tile-map.tsx:144-154`): `role="img"` with `tabIndex=0`, `aria-label` and a focus outline. The inner face is `aria-hidden`, and a sr-only summary is present. In Visitas mode they are buttons with labels. The scroll region is labelled and focusable.

**(3) Deletions: clean.**
- `report-skeletons.tsx` has no importers. All 33 constants removed from `analytics-texts.ts` in `7fd1cc5` (listed in the commit diff) have zero references in `src`. `tsc` passes, so there are no dangling references.
- Remaining dead constants are listed in Low-4. They predate or sit outside that deletion.

**(4) Skeletons and empty states.**
- Skeletons exist for traffic, funnel, sources, crawlers, items, client-events, overview (per card), countries (map, tables, ranked, interest, series, city) and the city drilldown. Their layouts match the final screens:
  - Traffic: 4 KPIs, chart card, pages card.
  - Funnel: KPIs, funnel card.
  - Sources: class bars, 2 detail tables.
  - Crawlers: kind rows with a legend, items table.
  - Countries: map, table, 2 rankings, interest, series.
- Each is wrapped in one `StatusSkeleton` (`role="status"`, `aria-label`, `aria-busy`). Every block uses `BlockSkeleton` (`motion-reduce:animate-none`). The tile skeleton uses `Skeleton` with `motion-reduce:animate-none`.
- `ReportBody` takes `fetching`. All 12 call sites pass it, including the crawlers items part, and the error state sets `aria-busy={fetching}`.
- In the crawlers items part, `pending={false}` is deliberate because the outer body handles the load.
- Empty states are per cause (`ReportEmptyCause`: empty, tracking-off, no-consent, filtered), with extra copy for tracking-off, no humans and no geo.
  - `states-texts.test.ts`, `geo-states-texts.test.ts`, `items-consent-states.test.ts` and `sources-crawlers-states.test.ts` assert no digits or percent signs. `traffic-funnel-states.test.ts` asserts no `%` or `< 5`.
  - No count or percentage is rendered in any empty state.

**(5) Hooks and SSR: no issue.**
- `use-tracking-off.ts` is a single `useQuery`, with no conditional hooks.
- `session-dismiss.ts` uses `useSyncExternalStore` with a server snapshot and guards `window`.
- The globe is `lazy()` behind `mounted` and `Suspense`, and `onUnavailable` falls back to the tile map. In `CountryGlobeCard` all hooks run before the render branches. Paid status shows only while the funnel query is not ready.

**(6) Geo exception confinement.**
- It is confined to geo views. Non-geo screens (Traffic, Sources, Funnel, Items, Crawlers, Consent) use `cellOf` and `isSmallCell`. The Funil screen still masks per-country paid at 5.
- This does not re-report M2.

## Files for the M2 owner decision

Definitions:
- `src/lib/analytics/overview/cells.ts:6-10` defines `GEO_MIN_CELL`, `GEO_SMALL_CELL_TEXT` and `isGeoSmallCell`.

`GEO_MIN_CELL`:
- `src/components/analytics/overview/countries-tab.tsx:83,376`
- `src/lib/analytics/overview/country-derive.ts:12,75`
- Copy only: `analytics-texts.ts:8,197,245`, `countries-texts.ts:1,13`, `globe-texts.ts:1,12`. `GLOBE_MASK_NOTE` is unused.

`isGeoSmallCell`:
- `src/components/analytics/overview/format.ts:6,18-19` (`geoCellOf`).
- `src/lib/analytics/overview/country-derive.ts:12,120` (interest: a no-op for integers).
- `src/lib/analytics/overview/globe-markers.ts:1,56`. This is `visibleCountryTotalsOf`, which feeds the tile map and globe for both Visitas and Compras.

`geoCellOf`:
- `src/components/analytics/overview/countries-tab.tsx:93,117-120,133-134,162,184`
- `src/components/analytics/overview/overview-logic.ts:35,158` (Overview "Países" card)

Indirect consumers:
- `topPeopleCountriesOf` (`country-derive.ts:75`) feeds both `countries-tab.tsx:436` and `overview-logic.ts:153`.
- `city-derive.ts` and the SQL migration `20270225000100_shop_city_report_geo_minimum.sql` carry the city side.
- Doc: `docs/espacos/analytics-space.md:128-129`.
