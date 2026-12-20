import { describe, expect, it } from "vitest";
import {
  dayChartLabelOf,
  fillMissingDays,
  maskedTotalText,
  rankedRowsOf,
  segmentsOf,
  stackRowsOf,
} from "./chart-data";

const SERIES = [
  { key: "humans", label: "Humanos" },
  { key: "bots", label: "Robôs" },
];

describe("fillMissingDays", () => {
  it("inserts gap days between first and last", () => {
    const cells = fillMissingDays([
      { day: "2026-12-01", values: { humans: 10, bots: 0 } },
      { day: "2026-12-04", values: { humans: 12, bots: 3 } },
    ]);
    expect(cells.map((c) => c.day)).toEqual([
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
      "2026-12-04",
    ]);
    expect(cells[1]?.values).toBeNull();
  });

  it("returns empty for no input", () => {
    expect(fillMissingDays([])).toEqual([]);
  });
});

describe("stackRowsOf masking", () => {
  const cells = fillMissingDays([
    { day: "2026-12-01", values: { humans: 40, bots: 3 } },
    { day: "2026-12-03", values: { humans: 30, bots: 10 } },
  ]);

  it("draws small cells as zero height with a masked label in absolute mode", () => {
    const [first] = stackRowsOf(cells, SERIES, "absolute");
    expect(first?.plotted["bots"]).toBe(0);
    expect(first?.texts["bots"]).toBe("< 5");
    expect(first?.masked["bots"]).toBe(true);
    expect(first?.plotted["humans"]).toBe(40);
    expect(first?.totalText).toBe("—");
  });

  it("never exposes a small value in any text", () => {
    const [first] = stackRowsOf(cells, SERIES, "absolute");
    const all = [...Object.values(first?.texts ?? {}), first?.totalText];
    expect(all).toEqual(["40", "< 5", "—"]);
  });

  it("masks whole day in percent mode when any series is small", () => {
    const [first, , third] = stackRowsOf(cells, SERIES, "percent");
    expect(first?.plotted).toEqual({ humans: 0, bots: 0 });
    expect(first?.texts["humans"]).toBe("< 5");
    expect(third?.texts["bots"]).toBe("25.0%");
  });

  it("marks missing days", () => {
    const [, gap] = stackRowsOf(cells, SERIES, "absolute");
    expect(gap?.missing).toBe(true);
    expect(gap?.plotted["humans"]).toBe(0);
  });
});

describe("dayChartLabelOf", () => {
  it("mentions peak and gaps without masked days", () => {
    const cells = fillMissingDays([
      { day: "2026-12-01", values: { humans: 40, bots: 3 } },
      { day: "2026-12-03", values: { humans: 30, bots: 10 } },
    ]);
    const label = dayChartLabelOf(stackRowsOf(cells, SERIES, "absolute"), cells);
    expect(label).toContain("03/12/26, 40");
    expect(label).toContain("1 dia sem registro");
    expect(label).not.toContain("43");
  });
});

describe("rankedRowsOf", () => {
  it("sorts, scales by unmasked max and zeroes masked rows", () => {
    const rows = rankedRowsOf([
      { key: "a", label: "A", value: 2 },
      { key: "b", label: "B", value: 50 },
      { key: "c", label: "C", value: 25 },
    ]);
    expect(rows.map((r) => r.key)).toEqual(["b", "c", "a"]);
    expect(rows[1]?.widthPercent).toBe(50);
    expect(rows[2]).toMatchObject({ masked: true, widthPercent: 0, text: "< 5" });
  });

  it("applies the limit", () => {
    const items = [1, 2, 3, 4].map((n) => ({ key: String(n), label: String(n), value: n * 10 }));
    expect(rankedRowsOf(items, 2)).toHaveLength(2);
  });
});

describe("segmentsOf", () => {
  it("hides shares when any segment is small", () => {
    const rows = segmentsOf([
      { key: "a", label: "A", value: 100 },
      { key: "b", label: "B", value: 2 },
    ]);
    expect(rows.every((r) => r.shareText === null)).toBe(true);
    expect(rows[1]).toMatchObject({ widthPercent: 0, text: "< 5" });
  });

  it("shows shares when all are large", () => {
    const rows = segmentsOf([
      { key: "a", label: "A", value: 75 },
      { key: "b", label: "B", value: 25 },
    ]);
    expect(rows[0]?.shareText).toBe("75.0%");
  });
});

describe("maskedTotalText", () => {
  it("hides the total when any part is small so the part cannot be recovered", () => {
    const humans = 40;
    const bots = 3;
    expect(maskedTotalText([humans, bots], humans + bots)).toBe("—");
  });

  it("hides the total when the total is small", () => {
    expect(maskedTotalText([0, 0], 3)).toBe("—");
  });

  it("shows the total when every part is zero or large", () => {
    expect(maskedTotalText([40, 0], 40)).toBe("40");
    expect(maskedTotalText([40, 12], 52)).toBe("52");
  });
});

describe("segmentsOf visible sum", () => {
  it("fills the bar with visible segments so the gap never equals a masked amount", () => {
    const rows = segmentsOf([
      { key: "a", label: "A", value: 60 },
      { key: "b", label: "B", value: 40 },
      { key: "c", label: "C", value: 3 },
    ]);
    const filled = rows.reduce((sum, row) => sum + row.widthPercent, 0);
    expect(filled).toBeCloseTo(100);
    expect(rows[2]?.widthPercent).toBe(0);
  });

  it("draws nothing when every segment is masked", () => {
    const rows = segmentsOf([
      { key: "a", label: "A", value: 2 },
      { key: "b", label: "B", value: 4 },
    ]);
    expect(rows.every((row) => row.widthPercent === 0)).toBe(true);
  });
});
