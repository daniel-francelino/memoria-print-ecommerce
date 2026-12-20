import { describe, expect, it } from "vitest";
import { RenderActor, RenderKind } from "@/lib/shared/analytics/render-constants";
import type { TrafficRow } from "@/lib/analytics/overview/traffic-types";
import {
  AlertSeverity,
  OverviewAlertKind,
  botPeakOf,
  botShareKpiOf,
  countryMissingOf,
  crawlerBotTotalOf,
  funnelBarItemsOf,
  humanSparkOf,
  overviewAlertsOf,
  paidHintOf,
  sparklinePointsOf,
  topCountryLinesOf,
} from "./overview-logic";

const row = (
  country: string,
  actor: RenderActor,
  total: number,
  kind: RenderKind = RenderKind.Home,
  day = "2026-12-01",
): TrafficRow => ({ day, country_code: country, kind, actor, total });

const human = RenderActor.LikelyHuman;

describe("countryMissingOf", () => {
  it("flags traffic that only arrives as unknown country", () => {
    expect(countryMissingOf([row("XX", human, 30)])).toBe(true);
  });
  it("stays quiet when a real country exists", () => {
    expect(countryMissingOf([row("XX", human, 30), row("PT", human, 1)])).toBe(false);
  });
  it("stays quiet on tiny samples", () => {
    expect(countryMissingOf([row("XX", human, 3)])).toBe(false);
  });
});

describe("overviewAlertsOf", () => {
  it("gives each alert a severity and a link", () => {
    const rows = [
      row("XX", human, 60, RenderKind.NotFound),
      row("XX", human, 20),
      row("XX", RenderActor.SearchBot, 200, RenderKind.Home, "2026-12-02"),
    ];
    const alerts = overviewAlertsOf(rows);
    expect(alerts.map((alert) => alert.kind)).toEqual([
      OverviewAlertKind.NotFound,
      OverviewAlertKind.BotDay,
      OverviewAlertKind.CountryMissing,
    ]);
    expect(alerts.map((alert) => alert.severity)).toEqual([
      AlertSeverity.Critical,
      AlertSeverity.Warning,
      AlertSeverity.Info,
    ]);
    expect(alerts[0]?.link.to).toBe("/admin/analytics/traffic");
    expect(alerts[1]?.link.to).toBe("/admin/analytics/crawlers");
    expect(alerts[2]?.link.to).toBe("/admin/analytics/countries");
  });
  it("shows counts only when the share is safe", () => {
    const alerts = overviewAlertsOf([
      row("XX", human, 60, RenderKind.NotFound),
      row("XX", human, 20),
    ]);
    expect(alerts[0]?.title).toBe("75% dos humanos caíram em páginas 404");
    expect(alerts[0]?.body).toContain("60 de 80 renderizações");
  });
  it("is empty without findings", () => {
    expect(overviewAlertsOf([row("PT", human, 40)])).toEqual([]);
  });
});

describe("botShareKpiOf", () => {
  it("shows share and counts when none is small", () => {
    const kpi = botShareKpiOf({ bots: 819, total: 3110 });
    expect(kpi.value).toBe("26,3%");
    expect(kpi.hint).toContain("819");
  });
  it("suppresses the ratio when a count is masked", () => {
    expect(botShareKpiOf({ bots: 3, total: 1000 })).toEqual({ value: "—", hint: null });
  });
});

describe("paidHintOf", () => {
  it("names the started count when both are visible", () => {
    expect(paidHintOf({ checkoutBegin: 10, paid: 6 })).toBe("de 10 checkouts iniciados");
    expect(paidHintOf({ checkoutBegin: 1200, paid: 60 })).toBe("de 1.200 checkouts iniciados");
  });
  it("returns null when a count is masked", () => {
    expect(paidHintOf({ checkoutBegin: 4, paid: 1 })).toBeNull();
    expect(paidHintOf({ checkoutBegin: 0, paid: 0 })).toBeNull();
  });
});

describe("botPeakOf", () => {
  it("labels the worst bot day with its share", () => {
    const rows = [
      row("PT", human, 40, RenderKind.Home, "2026-12-18"),
      row("PT", RenderActor.SearchBot, 30, RenderKind.Home, "2026-12-18"),
      row("PT", human, 20, RenderKind.Home, "2026-12-19"),
      row("PT", RenderActor.SearchBot, 80, RenderKind.Home, "2026-12-19"),
    ];
    expect(botPeakOf(rows)).toEqual({ day: "2026-12-19", text: "19/12 · 80% robôs" });
  });
  it("is null when no day qualifies", () => {
    expect(botPeakOf([row("PT", human, 40)])).toBeNull();
  });
});

describe("humanSparkOf", () => {
  it("fills missing days with zero and hides small days", () => {
    const rows = [
      row("PT", human, 10, RenderKind.Home, "2026-12-01"),
      row("PT", human, 3, RenderKind.Home, "2026-12-03"),
      row("PT", human, 20, RenderKind.Home, "2026-12-04"),
    ];
    expect(humanSparkOf(rows)).toEqual({ values: [10, 0, 0, 20], first: "01/12", last: "04/12" });
  });
  it("is null without rows", () => {
    expect(humanSparkOf([])).toBeNull();
  });
});

describe("sparklinePointsOf", () => {
  it("scales values into the box with padding", () => {
    expect(sparklinePointsOf([0, 10], 120, 40, 4)).toBe("4.0,36.0 116.0,4.0");
  });
  it("is empty without values", () => {
    expect(sparklinePointsOf([], 120, 40, 4)).toBe("");
  });
});

describe("funnelBarItemsOf", () => {
  it("orders bag, checkout, paid", () => {
    const items = funnelBarItemsOf(
      { addToBag: 13, checkoutBegin: 4, paid: 1 },
      { bag: "a", started: "b", paid: "c" },
    );
    expect(items.map((item) => item.value)).toEqual([13, 4, 1]);
  });
});

describe("crawlerBotTotalOf", () => {
  it("ignores humans", () => {
    expect(crawlerBotTotalOf([row("PT", human, 50), row("PT", RenderActor.SearchBot, 7)])).toBe(7);
  });
});

describe("topCountryLinesOf", () => {
  it("shows a single visit with the geographic minimum", () => {
    const lines = topCountryLinesOf([row("PT", human, 1)]);
    expect(lines).toHaveLength(1);
    expect(lines[0]?.text).toBe("1");
  });
  it("is empty when only buckets exist", () => {
    expect(topCountryLinesOf([row("XX", human, 40)])).toEqual([]);
  });
});
