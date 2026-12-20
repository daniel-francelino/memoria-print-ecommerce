import {
  BASIS_POINTS,
  NO_VALUE,
  SMALL_CELL_TEXT,
  isSmallCell,
} from "@/lib/analytics/overview/cells";
import {
  CHART_NO_RECORD,
  dayChartSummary,
  rankedChartSummary,
  stackedChartSummary,
} from "@/lib/analytics/overview/chart-texts";
import { cellOf, formatDayOf, percentOfBps } from "./format";

export type StackMode = "absolute" | "percent";

export type StackSeries = { key: string; label: string };

export type StackInput = { day: string; values: Record<string, number> };

export type StackRow = {
  day: string;
  label: string;
  missing: boolean;
  plotted: Record<string, number>;
  masked: Record<string, boolean>;
  texts: Record<string, string>;
  totalText: string;
};

const DAY_MS = 86_400_000;
const MAX_FILLED_DAYS = 800;
const PERCENT_SCALE = 100;

const dayStampOf = (day: string) => {
  const [year, month, date] = day.split("-").map(Number);
  return Date.UTC(year ?? 0, (month ?? 1) - 1, date ?? 1);
};

const isoDayOf = (stamp: number) => new Date(stamp).toISOString().slice(0, 10);

export type DayCell = { day: string; values: Record<string, number> | null };

export const fillMissingDays = (inputs: readonly StackInput[]): DayCell[] => {
  if (inputs.length === 0) return [];
  const byDay = new Map(inputs.map((input) => [input.day, input.values]));
  const stamps = inputs.map((input) => dayStampOf(input.day));
  const first = Math.min(...stamps);
  const last = Math.max(...stamps);
  const cells: DayCell[] = [];
  for (let stamp = first, count = 0; stamp <= last && count < MAX_FILLED_DAYS; count += 1) {
    const day = isoDayOf(stamp);
    cells.push({ day, values: byDay.get(day) ?? null });
    stamp += DAY_MS;
  }
  return cells;
};

export const stackRowsOf = (
  cells: readonly DayCell[],
  series: readonly StackSeries[],
  mode: StackMode,
): StackRow[] =>
  cells.map((cell) => {
    const plotted: Record<string, number> = {};
    const masked: Record<string, boolean> = {};
    const texts: Record<string, string> = {};
    const values = cell.values;
    const total = values ? series.reduce((sum, item) => sum + (values[item.key] ?? 0), 0) : 0;
    const anySmall = values ? series.some((item) => isSmallCell(values[item.key] ?? 0)) : false;
    for (const item of series) {
      if (!values) {
        plotted[item.key] = 0;
        masked[item.key] = false;
        texts[item.key] = CHART_NO_RECORD;
        continue;
      }
      const value = values[item.key] ?? 0;
      const hidden = isSmallCell(value) || (mode === "percent" && (anySmall || isSmallCell(total)));
      masked[item.key] = hidden;
      if (hidden) {
        plotted[item.key] = 0;
        texts[item.key] = SMALL_CELL_TEXT;
      } else if (mode === "percent") {
        plotted[item.key] = total === 0 ? 0 : (value / total) * PERCENT_SCALE;
        texts[item.key] =
          total === 0 ? NO_VALUE : percentOfBps(Math.round((value / total) * BASIS_POINTS));
      } else {
        plotted[item.key] = value;
        texts[item.key] = cellOf(value);
      }
    }
    return {
      day: cell.day,
      label: formatDayOf(cell.day),
      missing: values === null,
      plotted,
      masked,
      texts,
      totalText: !values ? CHART_NO_RECORD : anySmall ? NO_VALUE : cellOf(total),
    };
  });

export const dayChartLabelOf = (rows: readonly StackRow[], cells: readonly DayCell[]) => {
  const totals = cells.map((cell) =>
    cell.values ? Object.values(cell.values).reduce((sum, value) => sum + value, 0) : null,
  );
  let peakIndex = -1;
  totals.forEach((total, index) => {
    if (total === null || total === 0 || isSmallCell(total)) return;
    if (Object.values(rows[index]?.masked ?? {}).some(Boolean)) return;
    if (peakIndex === -1 || total > (totals[peakIndex] ?? 0)) peakIndex = index;
  });
  const peak = peakIndex === -1 ? null : rows[peakIndex];
  const gaps = rows.filter((row) => row.missing).length;
  return dayChartSummary(rows.length, peak ? `${peak.label}, ${peak.totalText}` : null, gaps);
};

export type RankedInput = { key: string; label: string; value: number };

export type RankedRow = {
  key: string;
  label: string;
  masked: boolean;
  widthPercent: number;
  text: string;
};

export const rankedRowsOf = (items: readonly RankedInput[], limit?: number): RankedRow[] => {
  const sorted = [...items].sort((a, b) => b.value - a.value);
  const visible = limit === undefined ? sorted : sorted.slice(0, limit);
  const scale = Math.max(
    0,
    ...visible.filter((item) => !isSmallCell(item.value)).map((i) => i.value),
  );
  return visible.map((item) => {
    const masked = isSmallCell(item.value);
    return {
      key: item.key,
      label: item.label,
      masked,
      widthPercent: masked || scale === 0 ? 0 : (item.value / scale) * PERCENT_SCALE,
      text: cellOf(item.value),
    };
  });
};

export const rankedLabelOf = (rows: readonly RankedRow[]) => {
  const top = rows.find((row) => !row.masked && row.widthPercent > 0);
  return rankedChartSummary(rows.length, top ? `${top.label}, ${top.text}` : null);
};

export const maskedTotalText = (parts: readonly number[], total: number) =>
  parts.some(isSmallCell) || isSmallCell(total) ? NO_VALUE : cellOf(total);

export type SegmentInput = { key: string; label: string; value: number };

export type SegmentRow = {
  key: string;
  label: string;
  masked: boolean;
  widthPercent: number;
  text: string;
  shareText: string | null;
};

export const segmentsOf = (items: readonly SegmentInput[]): SegmentRow[] => {
  const total = items.reduce((sum, item) => sum + item.value, 0);
  const visibleTotal = items.reduce(
    (sum, item) => (isSmallCell(item.value) ? sum : sum + item.value),
    0,
  );
  const anySmall = items.some((item) => isSmallCell(item.value));
  return items.map((item) => {
    const masked = isSmallCell(item.value);
    const hideShare = anySmall || isSmallCell(total) || total === 0;
    return {
      key: item.key,
      label: item.label,
      masked,
      widthPercent: masked || visibleTotal === 0 ? 0 : (item.value / visibleTotal) * PERCENT_SCALE,
      text: cellOf(item.value),
      shareText: hideShare ? null : percentOfBps(Math.round((item.value / total) * BASIS_POINTS)),
    };
  });
};

export const segmentsLabelOf = (rows: readonly SegmentRow[]) =>
  stackedChartSummary(rows.map((row) => `${row.label} ${row.text}`));
