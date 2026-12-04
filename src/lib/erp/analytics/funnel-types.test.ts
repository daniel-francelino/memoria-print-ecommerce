import { describe, expect, it } from "vitest";
import {
  abandonedOf,
  funnelRangeOf,
  funnelRowsOf,
  funnelReportSchema,
  funnelTotalOf,
  paidExceedsStartedOf,
  ratioBps,
} from "@/lib/erp/analytics/funnel-types";

describe("funnel", () => {
  it("never divides by zero and does not hide a rate above 100%", () => {
    expect(ratioBps(5, 0)).toBeNull();
    expect(ratioBps(1, 4)).toBe(2500);
    expect(ratioBps(9, 3)).toBe(30_000);
  });

  it("derives step rates from the pivoted counts", () => {
    const [row] = funnelRowsOf([
      { country_code: "PT", event: "add_to_bag", total: 20 },
      { country_code: "PT", event: "checkout_begin", total: 8 },
      { country_code: "PT", event: "paid", total: 2 },
    ]);
    expect(row).toBeDefined();
    if (!row) return;
    expect(ratioBps(row.checkoutBegin, row.addToBag)).toBe(4000);
    expect(ratioBps(row.paid, row.checkoutBegin)).toBe(2500);
    expect(abandonedOf(row)).toBe(6);
    expect(paidExceedsStartedOf(row)).toBe(false);
  });

  it("flags paid above started as a data-quality problem", () => {
    expect(paidExceedsStartedOf({ checkoutBegin: 2, paid: 3 })).toBe(true);
    expect(paidExceedsStartedOf({ checkoutBegin: 3, paid: 3 })).toBe(false);
  });

  it("parses the report with the first counter date", () => {
    const parsed = funnelReportSchema.safeParse({
      counters_since: "2027-02-01",
      rows: [{ country_code: "PT", event: "paid", total: 1 }],
    });
    expect(parsed.success).toBe(true);
    expect(funnelReportSchema.safeParse({ counters_since: null, rows: [] }).success).toBe(true);
    expect(funnelReportSchema.safeParse([]).success).toBe(false);
  });

  it("derives abandoned and pivots rows per country", () => {
    const rows = funnelRowsOf([
      { country_code: "PT", event: "checkout_begin", total: 10 },
      { country_code: "PT", event: "paid", total: 4 },
      { country_code: "BR", event: "add_to_bag", total: 7 },
    ]);
    expect(rows.map((row) => row.countryCode)).toEqual(["BR", "PT"]);
    expect(
      abandonedOf(
        rows.find((row) => row.countryCode === "PT") ?? rows[0] ?? { checkoutBegin: 0, paid: 0 },
      ),
    ).toBe(6);
    expect(funnelTotalOf(rows).addToBag).toBe(7);
    expect(abandonedOf({ checkoutBegin: 1, paid: 3 })).toBe(0);
  });

  it("builds a UTC day range", () => {
    expect(funnelRangeOf(new Date("2027-02-10T12:00:00Z"))).toEqual({
      from: "2027-01-12",
      to: "2027-02-10",
    });
  });
});
