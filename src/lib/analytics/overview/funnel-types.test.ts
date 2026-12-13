import { describe, expect, it } from "vitest";
import {
  abandonedOf,
  funnelRangeOf,
  funnelRowsOf,
  funnelReportSchema,
  funnelTotalOf,
  gateDropOf,
  paidExceedsStartedOf,
  ratioBps,
} from "@/lib/analytics/overview/funnel-types";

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

describe("account gate", () => {
  it("pivots seen and done per country and totals them", () => {
    const rows = funnelRowsOf([
      { country_code: "PT", event: "account_gate_seen", total: 10 },
      { country_code: "PT", event: "account_gate_done", total: 6 },
      { country_code: "BR", event: "account_gate_seen", total: 5 },
    ]);
    expect(rows.map((row) => [row.countryCode, row.accountGateSeen, row.accountGateDone])).toEqual([
      ["BR", 5, 0],
      ["PT", 10, 6],
    ]);
    const total = funnelTotalOf(rows);
    expect([total.accountGateSeen, total.accountGateDone]).toEqual([15, 6]);
    expect(gateDropOf(total)).toBe(9);
    expect(ratioBps(gateDropOf(total), total.accountGateSeen)).toBe(6000);
  });

  it("never reports a negative drop when done is above seen", () => {
    expect(gateDropOf({ accountGateSeen: 3, accountGateDone: 4 })).toBe(0);
  });

  it("accepts the gate events in the report schema", () => {
    expect(
      funnelReportSchema.safeParse({
        counters_since: null,
        rows: [{ country_code: "PT", event: "account_gate_done", total: 1 }],
      }).success,
    ).toBe(true);
  });
});
