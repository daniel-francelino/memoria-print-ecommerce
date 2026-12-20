import { describe, expect, it } from "vitest";
import { RenderActor, RenderKind } from "@/lib/shared/analytics/render-constants";
import {
  botDayAlertOf,
  notFoundAlertOf,
  safeShareBps,
  shareTextOf,
  withoutNotFound,
  wholePercentOf,
} from "./traffic-rules";
import type { TrafficRow } from "./traffic-types";

const row = (day: string, kind: RenderKind, actor: RenderActor, total: number): TrafficRow => ({
  day,
  country_code: "PT",
  kind,
  actor,
  total,
});

const human = RenderActor.LikelyHuman;
const bot = RenderActor.SearchBot;

describe("notFoundAlertOf", () => {
  it("alerts at 50 percent of humans", () => {
    const rows = [
      row("2026-12-01", RenderKind.NotFound, human, 20),
      row("2026-12-01", RenderKind.Home, human, 20),
    ];
    expect(notFoundAlertOf(rows)).toEqual({ humans: 40, notFound: 20, shareBps: 5000 });
  });
  it("stays quiet below the threshold", () => {
    const rows = [
      row("2026-12-01", RenderKind.NotFound, human, 19),
      row("2026-12-01", RenderKind.Home, human, 21),
    ];
    expect(notFoundAlertOf(rows)).toBeNull();
  });
  it("ignores bots and tiny samples", () => {
    expect(notFoundAlertOf([row("2026-12-01", RenderKind.NotFound, bot, 100)])).toBeNull();
    expect(notFoundAlertOf([row("2026-12-01", RenderKind.NotFound, human, 10)])).toBeNull();
  });
});

describe("botDayAlertOf", () => {
  it("picks the worst day at or above 60 percent", () => {
    const rows = [
      row("2026-12-01", RenderKind.Home, human, 40),
      row("2026-12-01", RenderKind.Home, bot, 60),
      row("2026-12-02", RenderKind.Home, human, 20),
      row("2026-12-02", RenderKind.Home, bot, 80),
    ];
    expect(botDayAlertOf(rows)).toEqual({
      day: "2026-12-02",
      bots: 80,
      total: 100,
      shareBps: 8000,
    });
  });
  it("ignores days under 20 renders and days below the threshold", () => {
    const rows = [
      row("2026-12-01", RenderKind.Home, bot, 19),
      row("2026-12-02", RenderKind.Home, human, 50),
      row("2026-12-02", RenderKind.Home, bot, 20),
    ];
    expect(botDayAlertOf(rows)).toBeNull();
  });
});

describe("share masking", () => {
  it("suppresses the ratio when any side is a small cell", () => {
    expect(safeShareBps(3, 100)).toBeNull();
    expect(safeShareBps(98, 100)).toBeNull();
    expect(safeShareBps(10, 3)).toBeNull();
    expect(shareTextOf(3, 100)).toBe("—");
  });
  it("shows the ratio with large cells and zero part", () => {
    expect(safeShareBps(25, 100)).toBe(2500);
    expect(shareTextOf(0, 100)).toBe("0,0%");
    expect(safeShareBps(0, 0)).toBeNull();
  });
  it("rounds whole percentages", () => {
    expect(wholePercentOf(9115)).toBe("91%");
  });
});

describe("withoutNotFound", () => {
  const items = [{ key: RenderKind.NotFound }, { key: RenderKind.Home }];
  it("filters only when asked", () => {
    expect(withoutNotFound(items, true)).toEqual([{ key: RenderKind.Home }]);
    expect(withoutNotFound(items, false)).toHaveLength(2);
  });
});
