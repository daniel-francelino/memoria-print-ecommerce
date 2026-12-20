import { describe, expect, it } from "vitest";
import * as countries from "./countries-texts";
import * as overview from "./overview-texts";

const STATE_KEY = /(EMPTY|NO_GEO|NONE|_OFF|ONLY).*_(TITLE|BODY)$/;

const stateStringsOf = (module: Record<string, unknown>) =>
  Object.entries(module)
    .filter(([key, value]) => STATE_KEY.test(key) && typeof value === "string")
    .map(([, value]) => value as string);

describe("geo and overview state texts", () => {
  const all = [...stateStringsOf(countries), ...stateStringsOf(overview)];

  it("collects the state strings", () => {
    expect(all.length).toBeGreaterThan(20);
  });

  it("never contains digits or percent signs", () => {
    for (const text of all) {
      expect(text).not.toMatch(/[0-9%]/);
    }
  });

  it("pairs every title with a body", () => {
    for (const module of [countries, overview] as Record<string, unknown>[]) {
      for (const key of Object.keys(module)) {
        if (!key.endsWith("_TITLE") || !STATE_KEY.test(key)) continue;
        expect(typeof module[key.replace(/_TITLE$/, "_BODY")]).toBe("string");
      }
    }
  });

  it("builds a per-card loading label", () => {
    expect(overview.overviewCardLoadingOf("Tráfego")).toBe("Carregando Tráfego");
  });
});
