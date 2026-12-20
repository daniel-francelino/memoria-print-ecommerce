import { describe, expect, it } from "vitest";
import {
  actorSegmentsOf,
  crawlerAlertsOf,
  itemCountsOf,
  itemRowsOfKind,
} from "@/lib/analytics/overview/crawlers-logic";
import { crawlerRowsOf, type BotItemRow } from "@/lib/analytics/overview/derive";
import type { TrafficRow } from "@/lib/analytics/overview/traffic-types";

const row = (actor: TrafficRow["actor"], total: number, kind: TrafficRow["kind"]): TrafficRow => ({
  day: "2027-02-01",
  country_code: "PT",
  kind,
  actor,
  total,
});

const item = (id: string, kind: BotItemRow["kind"]): BotItemRow => ({
  id,
  name: id,
  kind,
  total: 1,
  byActor: {
    likely_human: 0,
    search_bot: 1,
    ai_crawler: 0,
    ai_user_fetch: 0,
    automated_unknown: 0,
  },
});

describe("crawler alerts", () => {
  it("returns an alert only for kinds with robot hits", () => {
    const alerts = crawlerAlertsOf([
      row("search_bot", 3, "not_found"),
      row("ai_crawler", 2, "not_found"),
      row("search_bot", 9, "product"),
      row("likely_human", 50, "noindex"),
    ]);
    expect(alerts).toEqual([{ kind: "not_found", hits: 5 }]);
  });

  it("returns both alerts and none when empty", () => {
    expect(
      crawlerAlertsOf([row("search_bot", 1, "noindex"), row("search_bot", 1, "not_found")]),
    ).toHaveLength(2);
    expect(crawlerAlertsOf([])).toEqual([]);
  });
});

describe("actor segments", () => {
  it("lists only robot actors with hits", () => {
    const crawler = crawlerRowsOf([
      row("search_bot", 7, "product"),
      row("automated_unknown", 2, "product"),
      row("likely_human", 40, "product"),
    ])[0];
    if (!crawler) throw new Error("missing");
    const segments = actorSegmentsOf(crawler);
    expect(segments.map((segment) => segment.key)).toEqual(["search_bot", "automated_unknown"]);
    expect(segments.map((segment) => segment.value)).toEqual([7, 2]);
  });
});

describe("item rows", () => {
  it("splits and counts by kind", () => {
    const rows = [item("a", "product"), item("b", "collection"), item("c", "product")];
    expect(itemRowsOfKind(rows, "product")).toHaveLength(2);
    expect(itemCountsOf(rows)).toEqual({ product: 2, collection: 1 });
  });
});
