import {
  BASIS_POINTS,
  NO_VALUE,
  SMALL_CELL_TEXT,
  isSmallCell,
} from "@/lib/analytics/overview/cells";

const PERCENT_DIGITS = 1;
const PERCENT_FACTOR = BASIS_POINTS / 100;

export const percentOfBps = (bps: number | null) =>
  bps === null ? NO_VALUE : `${(bps / PERCENT_FACTOR).toFixed(PERCENT_DIGITS)}%`;

export const cellOf = (value: number) => (isSmallCell(value) ? SMALL_CELL_TEXT : String(value));
