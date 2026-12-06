import { BASIS_POINTS, isSmallCell } from "@/lib/erp/analytics/derive";
import { NO_VALUE, SMALL_CELL_TEXT } from "@/lib/erp/analytics/analytics-texts";

const PERCENT_DIGITS = 1;
const PERCENT_FACTOR = BASIS_POINTS / 100;

export const percentOfBps = (bps: number | null) =>
  bps === null ? NO_VALUE : `${(bps / PERCENT_FACTOR).toFixed(PERCENT_DIGITS)}%`;

export const cellOf = (value: number) => (isSmallCell(value) ? SMALL_CELL_TEXT : String(value));
