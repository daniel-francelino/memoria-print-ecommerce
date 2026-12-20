import { describe, expect, it } from "vitest";
import { RenderActor, RenderKind } from "@/lib/shared/analytics/render-constants";
import type { TrafficRow } from "@/lib/analytics/overview/traffic-types";
import {
  OverviewAlertKind,
  botShareKpiOf,
  countryMissingOf,
  crawlerBotTotalOf,
  funnelBarItemsOf,
  overviewAlertsOf,
  paidHintOf,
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
  it("omits the 404 link and links the others", () => {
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
    expect(alerts[0]?.link).toBeNull();
    expect(alerts[1]?.link?.to).toBe("/admin/analytics/crawlers");
    expect(alerts[2]?.link?.to).toBe("/admin/analytics/countries");
  });
  it("is empty without findings", () => {
    expect(overviewAlertsOf([row("PT", human, 40)])).toEqual([]);
  });
});

describe("botShareKpiOf", () => {
  it("shows share and counts when none is small", () => {
    const kpi = botShareKpiOf({ bots: 819, total: 3110 });
    expect(kpi.value).toBe("26.3%");
    expect(kpi.hint).toContain("819");
  });
  it("suppresses the ratio when a count is masked", () => {
    expect(botShareKpiOf({ bots: 3, total: 1000 })).toEqual({ value: "—", hint: null });
  });
});

describe("paidHintOf", () => {
  it("adds the started count when both are visible", () => {
    expect(paidHintOf("chip", { checkoutBegin: 10, paid: 6 })).toBe(
      "chip · 6 de 10 checkouts iniciados",
    );
  });
  it("keeps only the chip when a count is masked", () => {
    expect(paidHintOf("chip", { checkoutBegin: 4, paid: 1 })).toBe("chip");
    expect(paidHintOf("chip", { checkoutBegin: 0, paid: 0 })).toBe("chip");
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
