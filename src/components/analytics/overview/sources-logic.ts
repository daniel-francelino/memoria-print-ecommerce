import { BASIS_POINTS, NO_VALUE, isSmallCell } from "@/lib/analytics/overview/cells";
import type { SourceClassRow } from "@/lib/analytics/overview/derive";
import { RenderSource } from "@/lib/shared/analytics/render-constants";
import { cellOf, decimalOf, percentOfBps } from "./format";

export const DIRECT_INFLATED_BPS = BASIS_POINTS / 2;

const hasSmallCell = (rows: readonly SourceClassRow[]) =>
  rows.some((row) => isSmallCell(row.total));

export const shareTextOf = (row: SourceClassRow, rows: readonly SourceClassRow[]) =>
  row.shareBps === null || isSmallCell(row.total) || hasSmallCell(rows)
    ? NO_VALUE
    : percentOfBps(row.shareBps);

export type DirectBanner = { totalText: string | null };

export const directBannerOf = (rows: readonly SourceClassRow[]): DirectBanner | null => {
  const direct = rows.find((row) => row.source === RenderSource.Direct);
  if (!direct || isSmallCell(direct.total)) return null;
  const total = rows.reduce((sum, row) => sum + row.total, 0);
  if (total === 0 || (direct.total / total) * BASIS_POINTS < DIRECT_INFLATED_BPS) return null;
  return { totalText: hasSmallCell(rows) ? null : decimalOf(total) };
};

export const classShareHiddenOf = (rows: readonly SourceClassRow[]) => hasSmallCell(rows);

export const classBarItemsOf = (
  rows: readonly SourceClassRow[],
  labelOf: (row: SourceClassRow) => string,
) => rows.map((row) => ({ key: row.source, label: labelOf(row), value: row.total }));

export const classValueTextOf = (row: SourceClassRow, rows: readonly SourceClassRow[]) => {
  const share = shareTextOf(row, rows);
  return share === NO_VALUE ? cellOf(row.total) : `${cellOf(row.total)} · ${share}`;
};
