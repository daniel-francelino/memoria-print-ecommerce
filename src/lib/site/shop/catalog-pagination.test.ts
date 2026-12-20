import { describe, expect, it } from "vitest";
import {
  decidePage,
  PAGE_INVALID,
  pageCount,
  pageLinks,
  pageSearch,
  pageSlice,
  PageDecisionKind,
  parsePageParam,
} from "@/lib/site/shop/catalog-pagination";

const SIZE = 36;
const numbers = (count: number): number[] => Array.from({ length: count }, (_, index) => index);

describe("pageCount", () => {
  it("is at least one page and rounds up", () => {
    expect(pageCount(0, SIZE)).toBe(1);
    expect(pageCount(1, SIZE)).toBe(1);
    expect(pageCount(36, SIZE)).toBe(1);
    expect(pageCount(37, SIZE)).toBe(2);
    expect(pageCount(70, SIZE)).toBe(2);
    expect(pageCount(73, SIZE)).toBe(3);
  });
});

describe("pageSlice", () => {
  it("slices full and partial pages", () => {
    expect(pageSlice(numbers(0), 1, SIZE)).toEqual([]);
    expect(pageSlice(numbers(1), 1, SIZE)).toHaveLength(1);
    expect(pageSlice(numbers(37), 1, SIZE)).toHaveLength(36);
    expect(pageSlice(numbers(37), 2, SIZE)).toEqual([36]);
    expect(pageSlice(numbers(70), 2, SIZE)).toHaveLength(34);
    expect(pageSlice(numbers(70), 2, SIZE)[0]).toBe(36);
    expect(pageSlice(numbers(70), 3, SIZE)).toEqual([]);
  });
});

describe("parsePageParam", () => {
  it("keeps absent and accepts positive integers", () => {
    expect(parsePageParam(undefined)).toBeUndefined();
    expect(parsePageParam(2)).toBe(2);
    expect(parsePageParam("3")).toBe(3);
    expect(parsePageParam(1)).toBe(1);
  });

  it("marks everything else as invalid", () => {
    for (const value of [0, -1, 1.5, "0", "-2", "abc", "", "007", "1.5", NaN, null, [], {}, true]) {
      expect(parsePageParam(value)).toBe(PAGE_INVALID);
    }
  });
});

describe("decidePage", () => {
  it("renders absent as the first page", () => {
    expect(decidePage(undefined, 3)).toEqual({ kind: PageDecisionKind.Render, page: 1 });
  });

  it("redirects invalid and explicit page one to the clean url", () => {
    expect(decidePage(PAGE_INVALID, 3)).toEqual({ kind: PageDecisionKind.Redirect, page: 1 });
    expect(decidePage(1, 3)).toEqual({ kind: PageDecisionKind.Redirect, page: 1 });
  });

  it("renders in range and redirects over range to the last page", () => {
    expect(decidePage(3, 3)).toEqual({ kind: PageDecisionKind.Render, page: 3 });
    expect(decidePage(99, 3)).toEqual({ kind: PageDecisionKind.Redirect, page: 3 });
    expect(decidePage(2, 1)).toEqual({ kind: PageDecisionKind.Redirect, page: 1 });
  });
});

describe("pageSearch", () => {
  type Search = { q?: string; page?: number };
  const withPage: Search = { q: "mar", page: 4 };
  const withoutPage: Search = { q: "mar" };

  it("omits page one and sets page above one without touching filters", () => {
    expect(pageSearch(withPage, 1)).toEqual({ q: "mar" });
    expect(pageSearch(withoutPage, 2)).toEqual({ q: "mar", page: 2 });
    expect(pageSearch({ page: 2 }, 3)).toEqual({ page: 3 });
  });
});

describe("pageLinks", () => {
  const shown = (current: number, last: number): string[] =>
    pageLinks(current, last).map((link) => (link.kind === "gap" ? "…" : String(link.page)));

  it("lists every page when few", () => {
    expect(shown(1, 1)).toEqual(["1"]);
    expect(shown(1, 2)).toEqual(["1", "2"]);
    expect(shown(2, 5)).toEqual(["1", "2", "3", "4", "5"]);
  });

  it("collapses long ranges around the current page", () => {
    expect(shown(1, 10)).toEqual(["1", "2", "…", "10"]);
    expect(shown(5, 10)).toEqual(["1", "…", "4", "5", "6", "…", "10"]);
    expect(shown(10, 10)).toEqual(["1", "…", "9", "10"]);
  });

  it("fills a single hidden page instead of a gap", () => {
    expect(shown(4, 8)).toEqual(["1", "2", "3", "4", "5", "…", "8"]);
  });
});
