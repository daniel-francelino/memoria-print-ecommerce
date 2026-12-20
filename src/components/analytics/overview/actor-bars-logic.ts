import { BASIS_POINTS, isSmallCell } from "@/lib/analytics/overview/cells";
import { ACTOR_LABEL } from "@/lib/analytics/overview/analytics-texts";
import { BOT_ACTORS, type CrawlerRow } from "@/lib/analytics/overview/derive";
import { cellOf, percentOfBps } from "./format";
import { ACTOR_COLOR } from "./overview-colors";

export type ActorSegment = {
  key: string;
  label: string;
  color: string;
  masked: boolean;
  widthPercent: number;
  text: string;
  share: string | null;
};

const visibleSumOf = (row: CrawlerRow) =>
  BOT_ACTORS.reduce(
    (sum, actor) => (isSmallCell(row.byActor[actor]) ? sum : sum + row.byActor[actor]),
    0,
  );

export const actorScaleOf = (rows: readonly CrawlerRow[]) =>
  rows.reduce((best, row) => Math.max(best, visibleSumOf(row)), 0);

export const segmentsOfRow = (row: CrawlerRow, scale: number): ActorSegment[] => {
  const present = BOT_ACTORS.filter((actor) => row.byActor[actor] > 0);
  const anySmall = present.some((actor) => isSmallCell(row.byActor[actor]));
  const hideShare = anySmall || row.total === 0;
  return present.map((actor) => {
    const value = row.byActor[actor];
    const masked = isSmallCell(value);
    return {
      key: actor,
      label: ACTOR_LABEL[actor],
      color: ACTOR_COLOR[actor],
      masked,
      widthPercent: masked || scale === 0 ? 0 : (value / scale) * 100,
      text: cellOf(value),
      share: hideShare ? null : percentOfBps(Math.round((value / row.total) * BASIS_POINTS)),
    };
  });
};
