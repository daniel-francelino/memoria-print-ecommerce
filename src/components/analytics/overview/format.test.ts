import { describe, expect, it } from "vitest";
import { dayMonthOf, groupedCellOf, ptDecimalOf } from "./format";

describe("groupedCellOf", () => {
  it("groups thousands with a dot", () => {
    expect(groupedCellOf(2463)).toBe("2.463");
    expect(groupedCellOf(13)).toBe("13");
  });
  it("keeps the small-cell mask", () => {
    expect(groupedCellOf(3)).toBe("< 5");
    expect(groupedCellOf(0)).toBe("0");
  });
});

describe("dayMonthOf", () => {
  it("drops the year", () => {
    expect(dayMonthOf("2026-12-19")).toBe("19/12");
  });
  it("returns an unparsable value as is", () => {
    expect(dayMonthOf("x")).toBe("x");
  });
});

describe("ptDecimalOf", () => {
  it("swaps the decimal dot for a comma", () => {
    expect(ptDecimalOf("26.3%")).toBe("26,3%");
    expect(ptDecimalOf("—")).toBe("—");
  });
});
