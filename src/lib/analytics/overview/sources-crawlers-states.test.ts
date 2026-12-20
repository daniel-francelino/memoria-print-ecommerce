import { describe, expect, it } from "vitest";
import * as crawlers from "@/lib/analytics/overview/crawlers-texts";
import * as sources from "@/lib/analytics/overview/sources-texts";

const STATE_KEYS = /EMPTY|CLEAR_SEARCH/;

const stateStringsOf = (module: Record<string, unknown>) =>
  Object.entries(module)
    .filter(([key, value]) => STATE_KEYS.test(key) && typeof value === "string")
    .map(([, value]) => value as string);

describe("sources and crawlers state copy", () => {
  it("has state strings for both screens", () => {
    expect(stateStringsOf(sources).length).toBeGreaterThanOrEqual(8);
    expect(stateStringsOf(crawlers).length).toBeGreaterThanOrEqual(7);
  });

  it("never carries counts, percentages or masked-cell tokens", () => {
    for (const text of [...stateStringsOf(sources), ...stateStringsOf(crawlers)]) {
      expect(text).not.toMatch(/\d/);
      expect(text).not.toMatch(/%|</);
    }
  });

  it("keeps titles short and descriptions as a single sentence-level line", () => {
    for (const [key, value] of [...Object.entries(sources), ...Object.entries(crawlers)] as [
      string,
      unknown,
    ][]) {
      if (typeof value !== "string") continue;
      if (/EMPTY_TITLE$/.test(key)) expect(value.length).toBeLessThanOrEqual(40);
      if (/EMPTY_BODY$/.test(key)) expect(value.length).toBeLessThanOrEqual(110);
    }
  });
});
