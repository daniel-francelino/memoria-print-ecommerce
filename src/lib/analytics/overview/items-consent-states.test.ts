import { describe, expect, it } from "vitest";
import * as consent from "./consent-texts";
import * as items from "./items-texts";

const STATE_KEYS = /(EMPTY|NO_VOLUME)/;

function stateStringsOf(module: Record<string, unknown>) {
  return Object.entries(module)
    .filter(([key, value]) => STATE_KEYS.test(key) && typeof value === "string")
    .map(([, value]) => value as string);
}

describe("items and consent state texts", () => {
  const strings = [...stateStringsOf(items), ...stateStringsOf(consent)];

  it("covers the state strings", () => {
    expect(strings.length).toBeGreaterThan(8);
  });

  it("has no digits or percentages", () => {
    for (const text of strings) expect(text).not.toMatch(/[0-9%]/);
  });

  it("is non-empty", () => {
    for (const text of strings) expect(text.trim().length).toBeGreaterThan(0);
  });
});
