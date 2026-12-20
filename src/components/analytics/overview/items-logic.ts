import { NO_VALUE, SMALL_CELL_TEXT, isSmallCell } from "@/lib/analytics/overview/cells";
import { MIN_HUMAN_RENDERS, type ItemRow } from "@/lib/analytics/overview/derive";
import { itemsProgressText } from "@/lib/analytics/overview/items-texts";
import { percentOfBps } from "./format";

const BOT_DOMINANCE_SHARE = 0.9;
const MIN_BOT_ALERT_TOTAL = 20;

export const bagRateTextOf = (item: ItemRow) =>
  isSmallCell(item.humanRenders) || isSmallCell(item.addToBag)
    ? NO_VALUE
    : percentOfBps(item.bagBps);

export const botDominatesOf = (items: readonly ItemRow[]) => {
  const human = items.reduce((sum, item) => sum + item.humanRenders, 0);
  const bots = items.reduce((sum, item) => sum + item.botRenders, 0);
  const total = human + bots;
  return total >= MIN_BOT_ALERT_TOTAL && bots / total >= BOT_DOMINANCE_SHARE;
};

export type RankingProgress = { value: number; max: number; masked: boolean };

export const rankingProgressOf = (items: readonly ItemRow[]): RankingProgress => {
  const top = items.reduce((best, item) => Math.max(best, item.humanRenders), 0);
  return {
    value: Math.min(top, MIN_HUMAN_RENDERS),
    max: MIN_HUMAN_RENDERS,
    masked: isSmallCell(top),
  };
};

export const progressTextOf = (progress: RankingProgress) =>
  progress.masked
    ? `${SMALL_CELL_TEXT} de ${progress.max}`
    : itemsProgressText(progress.value, progress.max);
