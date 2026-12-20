import { describe, expect, it } from "vitest";
import type { ItemRow } from "@/lib/analytics/overview/derive";
import { bagRateTextOf, botDominatesOf, progressTextOf, rankingProgressOf } from "./items-logic";

const row = (over: Partial<ItemRow>): ItemRow => ({
  kind: "product",
  id: "a",
  name: "A",
  humanRenders: 0,
  botRenders: 0,
  addToBag: 0,
  started: 0,
  paid: 0,
  bagBps: null,
  startedBps: null,
  paidBps: null,
  flags: [],
  eligible: false,
  exitStep: null,
  ...over,
});

describe("bagRateTextOf", () => {
  it("suppresses the rate when the bag count is masked", () => {
    expect(bagRateTextOf(row({ humanRenders: 14, addToBag: 4, bagBps: 2857 }))).toBe("—");
  });
  it("suppresses the rate when the views count is masked", () => {
    expect(bagRateTextOf(row({ humanRenders: 2, addToBag: 0, bagBps: 0 }))).toBe("—");
  });
  it("shows the rate when both counts are visible", () => {
    expect(bagRateTextOf(row({ humanRenders: 20, addToBag: 5, bagBps: 2500 }))).toBe("25.0%");
  });
  it("shows a dash when there are no views", () => {
    expect(bagRateTextOf(row({}))).toBe("—");
  });
});

describe("botDominatesOf", () => {
  it("fires when robots are at least 90 percent of enough views", () => {
    expect(botDominatesOf([row({ humanRenders: 5, botRenders: 95 })])).toBe(true);
  });
  it("does not fire with low volume or balanced traffic", () => {
    expect(botDominatesOf([row({ humanRenders: 0, botRenders: 10 })])).toBe(false);
    expect(botDominatesOf([row({ humanRenders: 50, botRenders: 50 })])).toBe(false);
  });
});

describe("ranking progress", () => {
  it("caps at the minimum and reports 14 of 20", () => {
    const progress = rankingProgressOf([row({ humanRenders: 14 }), row({ id: "b" })]);
    expect(progress).toEqual({ value: 14, max: 20, masked: false });
    expect(progressTextOf(progress)).toBe("14 de 20");
  });
  it("masks a small top value", () => {
    const progress = rankingProgressOf([row({ humanRenders: 3 })]);
    expect(progress.masked).toBe(true);
    expect(progressTextOf(progress)).toBe("< 5 de 20");
  });
  it("handles no items", () => {
    expect(rankingProgressOf([])).toEqual({ value: 0, max: 20, masked: false });
  });
});
