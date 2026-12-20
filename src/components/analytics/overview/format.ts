import {
  BASIS_POINTS,
  NO_VALUE,
  SMALL_CELL_TEXT,
  GEO_SMALL_CELL_TEXT,
  isGeoSmallCell,
  isSmallCell,
} from "@/lib/analytics/overview/cells";

const PERCENT_DIGITS = 1;
const PERCENT_FACTOR = BASIS_POINTS / 100;

export const percentOfBps = (bps: number | null) =>
  bps === null ? NO_VALUE : ptDecimalOf(`${(bps / PERCENT_FACTOR).toFixed(PERCENT_DIGITS)}%`);

export const cellOf = (value: number) => (isSmallCell(value) ? SMALL_CELL_TEXT : decimalOf(value));

export const geoCellOf = (value: number) =>
  isGeoSmallCell(value) ? GEO_SMALL_CELL_TEXT : String(value);

const DAY_SEPARATOR = "-";
const DAY_DISPLAY_SEPARATOR = "/";
const YEAR_DIGITS = 2;
const NUMBER_LOCALE = "pt-BR";

export const formatDayOf = (day: string) => {
  const [year, month, date] = day.split(DAY_SEPARATOR);
  return year && month && date
    ? [date, month, year.slice(-YEAR_DIGITS)].join(DAY_DISPLAY_SEPARATOR)
    : day;
};

export const fullDateOf = (day: string) => {
  const [year, month, date] = day.split(DAY_SEPARATOR);
  return year && month && date ? [date, month, year].join(DAY_DISPLAY_SEPARATOR) : day;
};

export const decimalOf = (value: number) => value.toLocaleString(NUMBER_LOCALE);

export const ptDecimalOf = (text: string) => text.replace(".", ",");

export const groupedCellOf = (value: number) =>
  isSmallCell(value) ? SMALL_CELL_TEXT : decimalOf(value);

export const dayMonthOf = (day: string) => {
  const [, month, date] = day.split(DAY_SEPARATOR);
  return month && date ? [date, month].join(DAY_DISPLAY_SEPARATOR) : day;
};
