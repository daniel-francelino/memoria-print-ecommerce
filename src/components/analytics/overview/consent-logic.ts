import { isSmallCell } from "@/lib/analytics/overview/cells";
import {
  CONSENT_APPROX_PREFIX,
  CONSENT_ROUND_STEP,
  CONSENT_SERIES_KEYS,
  CONSENT_CHART_LABEL_ADD,
  CONSENT_CHART_LABEL_COLLECTIONS,
  CONSENT_CHART_LABEL_PRODUCTS,
} from "@/lib/analytics/overview/consent-texts";
import {
  ClientCellKind,
  type ClientCell,
  type ClientDayRow,
  type ClientEventsView,
} from "@/lib/analytics/overview/client-derive";
import type { ClientEventsReport } from "@/lib/analytics/overview/client-types";
import { fillMissingDays, type DayCell, type StackSeries } from "./chart-data";
import { cellOf, decimalOf } from "./format";

export const MASKED_COUNT = 1;
const DATE_SEPARATOR = "-";
const DISPLAY_SEPARATOR = "/";

export const CONSENT_SERIES: readonly StackSeries[] = [
  { key: CONSENT_SERIES_KEYS.products, label: CONSENT_CHART_LABEL_PRODUCTS },
  { key: CONSENT_SERIES_KEYS.collections, label: CONSENT_CHART_LABEL_COLLECTIONS },
  { key: CONSENT_SERIES_KEYS.add, label: CONSENT_CHART_LABEL_ADD },
];

export const clientCountOf = (cell: ClientCell) =>
  cell.kind === ClientCellKind.Small ? MASKED_COUNT : cell.value;

export const isZeroCell = (cell: ClientCell) =>
  cell.kind === ClientCellKind.Value && cell.value === 0;

export const dayCellsOf = (days: readonly ClientDayRow[]): DayCell[] =>
  fillMissingDays(
    days.map((entry) => ({
      day: entry.day,
      values: {
        [CONSENT_SERIES_KEYS.products]: clientCountOf(entry.productViews),
        [CONSENT_SERIES_KEYS.collections]: clientCountOf(entry.collectionViews),
        [CONSENT_SERIES_KEYS.add]: clientCountOf(entry.addToBag),
      },
    })),
  ).map((cell) => ({
    day: cell.day,
    values: cell.values ?? {
      [CONSENT_SERIES_KEYS.products]: 0,
      [CONSENT_SERIES_KEYS.collections]: 0,
      [CONSENT_SERIES_KEYS.add]: 0,
    },
  }));

export const eventsTotalOf = (rows: ClientEventsReport["rows"]) =>
  rows.reduce((sum, row) => sum + row.total, 0);

export const eventsTotalTextOf = (rows: ClientEventsReport["rows"]) => cellOf(eventsTotalOf(rows));

export const sinceDateOf = (since: string | null) => {
  if (since === null) return null;
  const [year, month, date] = since.split(DATE_SEPARATOR);
  return year && month && date ? [date, month, year].join(DISPLAY_SEPARATOR) : since;
};

const cellsOfView = (view: ClientEventsView): ClientCell[] => [
  ...view.days.flatMap((day) => [
    day.productViews,
    day.collectionViews,
    day.addToBag,
    day.bagViews,
  ]),
  ...view.products.flatMap((item) => [item.views, item.clicksProductPage, item.clicksCard]),
  ...view.collections.map((item) => item.views),
];

export const hasSmallCellIn = (view: ClientEventsView) =>
  cellsOfView(view).some((cell) => cell.kind === ClientCellKind.Small);

export const hasLargeDayValue = (days: readonly ClientDayRow[]) =>
  days.some((day) =>
    [day.productViews, day.collectionViews, day.addToBag].some(
      (cell) => cell.kind === ClientCellKind.Value && !isSmallCell(cell.value) && cell.value > 0,
    ),
  );

export const eventsTotalDisplayOf = (rows: ClientEventsReport["rows"], anySmall: boolean) => {
  const total = eventsTotalOf(rows);
  if (!anySmall || isSmallCell(total) || total === 0) return cellOf(total);
  const rounded = Math.round(total / CONSENT_ROUND_STEP) * CONSENT_ROUND_STEP;
  return `${CONSENT_APPROX_PREFIX} ${decimalOf(rounded)}`;
};
