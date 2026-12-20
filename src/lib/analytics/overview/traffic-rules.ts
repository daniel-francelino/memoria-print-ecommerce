import { BASIS_POINTS, NO_VALUE, isSmallCell } from "@/lib/analytics/overview/cells";
import { MIN_HUMAN_RENDERS, dayRowsOf, ratioBps } from "./derive";
import { RenderActor, RenderKind } from "@/lib/shared/analytics/render-constants";
import type { TrafficRow } from "./traffic-types";

export const NOT_FOUND_ALERT_MIN_BPS = 5_000;
export const BOT_DAY_ALERT_MIN_BPS = 6_000;
export const BOT_DAY_ALERT_MIN_RENDERS = MIN_HUMAN_RENDERS;

const PERCENT_DIVISOR = BASIS_POINTS / 100;

export const wholePercentOf = (bps: number) => `${Math.round(bps / PERCENT_DIVISOR)}%`;

export const safeShareBps = (part: number, total: number): number | null => {
  if (total <= 0) return null;
  if (isSmallCell(part) || isSmallCell(total) || isSmallCell(total - part)) return null;
  return ratioBps(part, total);
};

export type NotFoundAlert = { humans: number; notFound: number; shareBps: number };

export const notFoundAlertOf = (rows: readonly TrafficRow[]): NotFoundAlert | null => {
  let humans = 0;
  let notFound = 0;
  for (const row of rows) {
    if (row.actor !== RenderActor.LikelyHuman) continue;
    humans += row.total;
    if (row.kind === RenderKind.NotFound) notFound += row.total;
  }
  if (humans < MIN_HUMAN_RENDERS) return null;
  const shareBps = ratioBps(notFound, humans);
  if (shareBps === null || shareBps < NOT_FOUND_ALERT_MIN_BPS) return null;
  return { humans, notFound, shareBps };
};

export type BotDayAlert = { day: string; bots: number; total: number; shareBps: number };

export const botDayAlertOf = (rows: readonly TrafficRow[]): BotDayAlert | null => {
  let worst: BotDayAlert | null = null;
  for (const entry of dayRowsOf(rows)) {
    if (entry.total < BOT_DAY_ALERT_MIN_RENDERS) continue;
    const shareBps = ratioBps(entry.bots, entry.total);
    if (shareBps === null || shareBps < BOT_DAY_ALERT_MIN_BPS) continue;
    if (worst === null || shareBps > worst.shareBps) {
      worst = { day: entry.day, bots: entry.bots, total: entry.total, shareBps };
    }
  }
  return worst;
};

export const shareTextOf = (part: number, total: number) => {
  const bps = safeShareBps(part, total);
  return bps === null ? NO_VALUE : `${(bps / PERCENT_DIVISOR).toFixed(1)}%`.replace(".", ",");
};

export const withoutNotFound = <T extends { key: string }>(items: readonly T[], hide: boolean) =>
  hide ? items.filter((item) => item.key !== RenderKind.NotFound) : items;
