import { RenderKind } from "@/lib/shared/analytics/render-constants";
import { ACTOR_LABEL } from "@/lib/analytics/overview/analytics-texts";
import {
  BOT_ACTORS,
  botHitsOf,
  type BotItemRow,
  type CrawlerRow,
  type ItemKind,
} from "@/lib/analytics/overview/derive";
import type { TrafficRow } from "@/lib/analytics/overview/traffic-types";

export const CRAWLER_ITEMS_LIMIT = 10;

export type CrawlerAlertKind = typeof RenderKind.NotFound | typeof RenderKind.Noindex;

export type CrawlerAlert = { kind: CrawlerAlertKind; hits: number };

const ALERT_KINDS: readonly CrawlerAlertKind[] = [RenderKind.NotFound, RenderKind.Noindex];

export const crawlerAlertsOf = (rows: readonly TrafficRow[]): CrawlerAlert[] =>
  ALERT_KINDS.map((kind) => ({ kind, hits: botHitsOf(rows, kind) })).filter(
    (alert) => alert.hits > 0,
  );

export const actorSegmentsOf = (row: CrawlerRow) =>
  BOT_ACTORS.filter((actor) => row.byActor[actor] > 0).map((actor) => ({
    key: actor,
    label: ACTOR_LABEL[actor],
    value: row.byActor[actor],
  }));

export const itemRowsOfKind = (rows: readonly BotItemRow[], kind: ItemKind) =>
  rows.filter((row) => row.kind === kind);

export const itemCountsOf = (rows: readonly BotItemRow[]): Record<ItemKind, number> => ({
  product: itemRowsOfKind(rows, "product").length,
  collection: itemRowsOfKind(rows, "collection").length,
});
