import { describe, expect, it } from "vitest";
import {
  ItemFlag,
  ItemStep,
  botHitsOf,
  botItemRowsOf,
  crawlerRowsOf,
  dayRowsOf,
  exitStepOf,
  flagsOf,
  hasDataQualityFlag,
  itemsViewOf,
  landingRowsOf,
  rankingsOf,
  ratioBps,
  sourceClassRowsOf,
  sourceHostRowsOf,
  sourceUtmRowsOf,
  trafficSummaryOf,
} from "@/lib/analytics/overview/derive";
import { SMALL_CELL_TEXT, isSmallCell } from "@/lib/analytics/overview/cells";
import {
  analyticsPeriodInput,
  analyticsRangeOf,
  itemsReportSchema,
  trafficReportSchema,
  type ItemsReport,
  type SourcesRow,
  type TrafficRow,
} from "@/lib/analytics/overview/traffic-types";

const row = (
  actor: TrafficRow["actor"],
  total: number,
  kind: TrafficRow["kind"] = "home",
  day = "2027-02-01",
): TrafficRow => ({ day, country_code: "PT", kind, actor, total });

const P1 = "00000000-0000-4000-8000-000000000001";
const P2 = "00000000-0000-4000-8000-000000000002";
const C1 = "00000000-0000-4000-8000-0000000000c1";

describe("traffic", () => {
  it("human plus bots equals the counted renders and the share is a ratio", () => {
    const summary = trafficSummaryOf([
      row("likely_human", 70),
      row("search_bot", 10),
      row("ai_crawler", 10),
      row("ai_user_fetch", 5),
      row("automated_unknown", 5),
    ]);
    expect(summary.total).toBe(100);
    expect(summary.human + summary.bots).toBe(summary.total);
    expect(summary.botShareBps).toBe(3000);
  });

  it("returns a null share and zero totals for an empty period", () => {
    const summary = trafficSummaryOf([]);
    expect(summary.total).toBe(0);
    expect(summary.botShareBps).toBeNull();
    expect(dayRowsOf([])).toEqual([]);
    expect(crawlerRowsOf([])).toEqual([]);
  });

  it("groups by day in order and separates humans from bots", () => {
    const days = dayRowsOf([
      row("likely_human", 3, "home", "2027-02-02"),
      row("search_bot", 2, "home", "2027-02-01"),
      row("likely_human", 4, "product", "2027-02-02"),
    ]);
    expect(days.map((entry) => entry.day)).toEqual(["2027-02-01", "2027-02-02"]);
    expect(days[1]).toMatchObject({ human: 7, bots: 0, total: 7 });
  });

  it("lists landing pages for humans only and crawlers for bots only", () => {
    const rows = [
      row("likely_human", 9, "product"),
      row("search_bot", 4, "product"),
      row("ai_crawler", 3, "not_found"),
      row("automated_unknown", 2, "noindex"),
    ];
    expect(landingRowsOf(rows)).toEqual([{ key: "product", human: 9, bots: 0, total: 9 }]);
    expect(crawlerRowsOf(rows).map((entry) => entry.kind)).toEqual([
      "product",
      "not_found",
      "noindex",
    ]);
    expect(botHitsOf(rows, "not_found")).toBe(3);
    expect(botHitsOf(rows, "home")).toBe(0);
  });

  it("masks only counts between 1 and 4", () => {
    expect(isSmallCell(0)).toBe(false);
    expect(isSmallCell(1)).toBe(true);
    expect(isSmallCell(4)).toBe(true);
    expect(isSmallCell(5)).toBe(false);
    expect(SMALL_CELL_TEXT).toBe("< 5");
  });
});

describe("sources", () => {
  const source = (
    source_class: SourcesRow["source_class"],
    total: number,
    extra: Partial<SourcesRow> = {},
  ): SourcesRow => ({
    country_code: "PT",
    source_class,
    ref_host: "",
    utm_source: "",
    utm_medium: "",
    total,
    ...extra,
  });

  it("computes shares without the internal class", () => {
    const rows = sourceClassRowsOf([
      source("direct", 60),
      source("search", 30, { ref_host: "google.com" }),
      source("ai_assistant", 10, { ref_host: "chatgpt.com" }),
      source("internal", 500),
    ]);
    expect(rows.map((entry) => entry.source)).toEqual(["direct", "search", "ai_assistant"]);
    expect(rows.map((entry) => entry.shareBps)).toEqual([6000, 3000, 1000]);
  });

  it("returns nothing for an empty period", () => {
    expect(sourceClassRowsOf([])).toEqual([]);
    expect(sourceHostRowsOf([])).toEqual([]);
  });

  it("groups hosts and utm values and skips empty ones", () => {
    const rows = [
      source("search", 5, { ref_host: "google.com", country_code: "PT" }),
      source("search", 7, { ref_host: "google.com", country_code: "BR" }),
      source("messaging", 3, { utm_source: "whatsapp", utm_medium: "" }),
      source("direct", 9),
    ];
    expect(sourceHostRowsOf(rows)).toEqual([{ label: "google.com", source: "search", total: 12 }]);
    expect(sourceUtmRowsOf(rows, " / ", "-")).toEqual([
      { label: "whatsapp / -", source: "messaging", total: 3 },
    ]);
  });
});

describe("items arithmetic", () => {
  it("flags add to bag above views without clamping the ratio", () => {
    const counts = { humanRenders: 10, addToBag: 15, started: 3, paid: 1 };
    expect(flagsOf(counts)).toEqual([ItemFlag.QuickAdd]);
    expect(ratioBps(counts.addToBag, counts.humanRenders)).toBe(15_000);
  });

  it("flags paid above started and started above bag", () => {
    expect(flagsOf({ humanRenders: 50, addToBag: 2, started: 3, paid: 4 })).toEqual([
      ItemFlag.BagBelowStarted,
      ItemFlag.PaidAboveStarted,
    ]);
    expect(flagsOf({ humanRenders: 50, addToBag: 5, started: 3, paid: 3 })).toEqual([]);
  });

  it("finds the exit step by the largest proportional loss with enough volume", () => {
    expect(exitStepOf({ humanRenders: 100, addToBag: 50, started: 40, paid: 10 })).toBe(
      ItemStep.Started,
    );
    expect(exitStepOf({ humanRenders: 100, addToBag: 5, started: 4, paid: 4 })).toBe(
      ItemStep.Render,
    );
  });

  it("gives no exit step below the minimum volume or without any loss", () => {
    expect(exitStepOf({ humanRenders: 19, addToBag: 1, started: 0, paid: 0 })).toBeNull();
    expect(exitStepOf({ humanRenders: 20, addToBag: 20, started: 20, paid: 20 })).toBeNull();
    expect(exitStepOf({ humanRenders: 0, addToBag: 0, started: 0, paid: 0 })).toBeNull();
  });

  it("skips steps that grow instead of reporting a negative loss", () => {
    expect(exitStepOf({ humanRenders: 20, addToBag: 30, started: 10, paid: 9 })).toBe(
      ItemStep.AddToBag,
    );
  });
});

describe("items view and ranking", () => {
  const report: ItemsReport = {
    rule_versions: [1],
    counters_since: "2027-02-01",
    products: [
      { id: P1, name: "Alfa" },
      { id: P2, name: "Beta" },
    ],
    collections: [{ id: C1, slug: "c", name: "Colecao" }],
    renders: [
      { product_id: P1, collection_id: null, actor: "likely_human", total: 100 },
      { product_id: P1, collection_id: null, actor: "ai_crawler", total: 7 },
      { product_id: P2, collection_id: null, actor: "likely_human", total: 40 },
      { product_id: null, collection_id: C1, actor: "likely_human", total: 25 },
      { product_id: null, collection_id: C1, actor: "search_bot", total: 2 },
    ],
    add_to_bag: [{ product_id: P1, total: 30 }],
    checkouts: [{ product_id: P1, started: 10, paid: 4 }],
  };

  it("joins renders, bag and checkouts per product and renders per collection", () => {
    const view = itemsViewOf(report, "x");
    const alfa = view.products.find((item) => item.id === P1);
    expect(alfa).toMatchObject({
      humanRenders: 100,
      botRenders: 7,
      addToBag: 30,
      started: 10,
      paid: 4,
      bagBps: 3000,
      paidBps: 4000,
      eligible: true,
      flags: [],
    });
    expect(view.collections[0]).toMatchObject({ humanRenders: 25, botRenders: 2, paid: 0 });
    expect(view.collections[0]?.exitStep).toBeNull();
  });

  it("names unknown products with the removed label", () => {
    const view = itemsViewOf(
      { ...report, products: [], add_to_bag: [{ product_id: P2, total: 1 }] },
      "Removido",
    );
    expect(view.products.find((item) => item.id === P2)?.name).toBe("Removido");
  });

  it("ranks only items above the minimum volume", () => {
    const { products } = itemsViewOf(report, "x");
    const rankings = rankingsOf(products);
    expect(rankings.works.map((item) => item.id)).toEqual([P1]);
    expect(rankings.weak.map((item) => item.id)).toEqual([P2]);
    const low = rankingsOf(
      itemsViewOf(
        {
          ...report,
          renders: [{ product_id: P1, collection_id: null, actor: "likely_human", total: 19 }],
        },
        "x",
      ).products,
    );
    expect(low.hasEligible).toBe(false);
    expect(low.works).toEqual([]);
    expect(low.weak).toEqual([]);
  });

  it("raises the data-quality flag only when paid exceeds started", () => {
    const bad = itemsViewOf(
      { ...report, checkouts: [{ product_id: P1, started: 1, paid: 2 }] },
      "x",
    ).products;
    expect(hasDataQualityFlag(bad)).toBe(true);
    expect(hasDataQualityFlag(itemsViewOf(report, "x").products)).toBe(false);
  });

  it("lists bot renders per product and collection without humans", () => {
    const rows = botItemRowsOf(report, "x");
    expect(rows.map((entry) => [entry.kind, entry.total])).toEqual([
      ["product", 7],
      ["collection", 2],
    ]);
  });
});

describe("report parsing and period", () => {
  it("parses reports and rejects malformed ones", () => {
    expect(
      trafficReportSchema.safeParse({
        rule_versions: [1],
        rows: [
          { day: "2027-02-01", country_code: "PT", kind: "home", actor: "likely_human", total: 1 },
        ],
      }).success,
    ).toBe(true);
    expect(trafficReportSchema.safeParse({ rows: [] }).success).toBe(false);
    expect(trafficReportSchema.safeParse([]).success).toBe(false);
    expect(itemsReportSchema.safeParse({}).success).toBe(false);
  });

  it("accepts only the offered periods and builds whole UTC day ranges", () => {
    expect(analyticsPeriodInput.safeParse({ days: 30 }).success).toBe(true);
    expect(analyticsPeriodInput.safeParse({ days: 400 }).success).toBe(false);
    expect(analyticsRangeOf(new Date("2027-02-10T23:59:00Z"), 7)).toEqual({
      from: "2027-02-04",
      to: "2027-02-10",
    });
    expect(analyticsRangeOf(new Date("2027-02-10T00:00:00Z"), 365).from >= "2026-02-10").toBe(true);
  });
});
