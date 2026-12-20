import { describe, expect, it } from "vitest";
import { geoBarsOf } from "@/lib/analytics/overview/geo-bars-logic";

const item = (key: string, value: number) => ({ key, label: key, value, text: String(value) });

describe("geoBarsOf", () => {
  it("returns no rows for empty input", () => {
    expect(geoBarsOf([]).rows).toEqual([]);
  });

  it("shows a single occurrence", () => {
    const bars = geoBarsOf([item("Porto", 1)]);
    expect(bars.rows).toHaveLength(1);
    expect(bars.rows[0]?.widthPercent).toBe(100);
  });

  it("drops zero and sorts descending", () => {
    const bars = geoBarsOf([item("a", 2), item("b", 0), item("c", 4)]);
    expect(bars.rows.map((row) => row.key)).toEqual(["c", "a"]);
    expect(bars.rows[1]?.widthPercent).toBe(50);
  });

  it("places the reference on the same scale", () => {
    const bars = geoBarsOf([item("a", 2)], 4);
    expect(bars.referencePercent).toBe(100);
    expect(bars.rows[0]?.widthPercent).toBe(50);
  });

  it("omits the reference when absent or zero", () => {
    expect(geoBarsOf([item("a", 2)]).referencePercent).toBeNull();
    expect(geoBarsOf([item("a", 2)], 0).referencePercent).toBeNull();
  });
});
