import { describe, expect, it } from "vitest";
import { ClientCellKind, clientCellOf } from "@/lib/analytics/overview/client-derive";
import type { ClientDayRow } from "@/lib/analytics/overview/client-derive";
import { isSmallCell } from "@/lib/analytics/overview/cells";
import {
  MASKED_COUNT,
  clientCountOf,
  dayCellsOf,
  eventsTotalDisplayOf,
  eventsTotalTextOf,
  isZeroCell,
  sinceDateOf,
} from "./consent-logic";

const dayOf = (day: string, product: number, add: number): ClientDayRow => ({
  day,
  productViews: clientCellOf(product),
  collectionViews: clientCellOf(0),
  addToBag: clientCellOf(add),
  bagViews: clientCellOf(0),
});

describe("consent logic", () => {
  it("keeps small cells small without exposing the value", () => {
    expect(isSmallCell(clientCountOf(clientCellOf(2)))).toBe(true);
    expect(isSmallCell(clientCountOf(clientCellOf(4)))).toBe(true);
    expect(clientCountOf(clientCellOf(2))).toBe(clientCountOf(clientCellOf(4)));
    expect(isSmallCell(MASKED_COUNT)).toBe(true);
    expect(clientCountOf(clientCellOf(12))).toBe(12);
  });

  it("detects zero cells only", () => {
    expect(isZeroCell(clientCellOf(0))).toBe(true);
    expect(isZeroCell(clientCellOf(3))).toBe(false);
    expect(isZeroCell({ kind: ClientCellKind.Small })).toBe(false);
  });

  it("fills missing days with zeros", () => {
    const cells = dayCellsOf([dayOf("2026-12-11", 10, 0), dayOf("2026-12-13", 0, 6)]);
    expect(cells.map((cell) => cell.day)).toEqual(["2026-12-11", "2026-12-12", "2026-12-13"]);
    expect(cells[1]?.values).toEqual({ productViews: 0, collectionViews: 0, addToBag: 0 });
    expect(cells[2]?.values?.["addToBag"]).toBe(6);
  });

  it("returns no cells for no days", () => {
    expect(dayCellsOf([])).toEqual([]);
  });

  it("masks a small total", () => {
    const row = (total: number) => ({
      day: "2026-12-11",
      event: "product_view" as const,
      origin: "" as const,
      product_id: null,
      collection_id: null,
      total,
    });
    expect(eventsTotalTextOf([row(2), row(1)])).toBe("< 5");
    expect(eventsTotalTextOf([row(30), row(4)])).toBe("34");
    expect(eventsTotalTextOf([])).toBe("0");
  });

  it("formats the since date", () => {
    expect(sinceDateOf("2026-12-11")).toBe("11/12/2026");
    expect(sinceDateOf(null)).toBeNull();
  });

  it("rounds the headline total when a small cell is on screen", () => {
    const row = (total: number) => ({
      day: "2026-12-11",
      event: "product_view" as const,
      origin: "" as const,
      product_id: null,
      collection_id: null,
      total,
    });
    expect(eventsTotalDisplayOf([row(1234)], false)).toBe("1.234");
    expect(eventsTotalDisplayOf([row(1234)], true)).toBe("≈ 1.230");
    expect(eventsTotalDisplayOf([row(3)], true)).toBe("< 5");
  });
});
