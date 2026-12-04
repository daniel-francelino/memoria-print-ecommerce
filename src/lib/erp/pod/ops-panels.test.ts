import { describe, expect, it } from "vitest";
import {
  conversionBpsOf,
  conversionInconsistentOf,
  divergenceAlertDestinationsOf,
  divergenceSchema,
  marginBpsOf,
  marginRowsSchema,
  pluralOf,
  problemsPer100Of,
  qualityAlertOf,
} from "@/lib/erp/pod/ops-panels-types";

describe("conversion", () => {
  it("is paid over started checkouts in basis points, uncapped and null without checkouts", () => {
    expect(conversionBpsOf({ checkouts: 200, paid_counted: 5 })).toBe(250);
    expect(conversionBpsOf({ checkouts: 2, paid_counted: 5 })).toBe(25_000);
    expect(conversionBpsOf({ checkouts: 0, paid_counted: 3 })).toBeNull();
  });

  it("flags paid above started as inconsistent", () => {
    expect(conversionInconsistentOf({ checkouts: 2, paid_counted: 5 })).toBe(true);
    expect(conversionInconsistentOf({ checkouts: 5, paid_counted: 5 })).toBe(false);
  });
});

describe("quality alert", () => {
  it("alerts only above 2 problems per 100 orders", () => {
    expect(problemsPer100Of({ orders: 50, problem_orders: 1 })).toBe(2);
    expect(qualityAlertOf({ orders: 50, problem_orders: 1 })).toBe(false);
    expect(qualityAlertOf({ orders: 50, problem_orders: 2 })).toBe(true);
    expect(qualityAlertOf({ orders: 0, problem_orders: 0 })).toBe(false);
  });
});

describe("margin", () => {
  const row = {
    country_code: "PT",
    order_currency: "EUR",
    cost_currency: "USD",
    delivered_orders: 1,
    in_production: 2,
    revenue_cents: 1000,
    refunded_cents: 0,
    lost_dispute_cents: 0,
    billed_cents: 400,
    expected_cents: 0,
    reprint_cost_cents: 250,
    reprint_attempts: 1,
    estimated_orders: 0,
    unknown_cost_orders: 0,
    margin_cents: null,
  };

  it("keeps a null margin when the currencies differ", () => {
    expect(marginRowsSchema.parse([row])[0]?.margin_cents).toBeNull();
    expect(marginBpsOf(row)).toBeNull();
    expect(marginBpsOf({ margin_cents: 250, revenue_cents: 1000 })).toBe(2500);
  });

  it("rejects non integer cents", () => {
    expect(marginRowsSchema.safeParse([{ ...row, billed_cents: 0.5 }]).success).toBe(false);
  });
});

describe("cost divergence", () => {
  const attempt = (country: string, diff: number) => ({
    order_number: "OS-1",
    attempt_no: 1,
    country_code: country,
    currency: "EUR",
    expected_cents: 1000,
    billed_cents: 1000 + diff,
    diff_cents: diff,
  });
  const destination = (country: string, diff: number, alert: boolean) => ({
    country_code: country,
    currency: "EUR",
    attempts: 3,
    expected_cents: 1000,
    billed_cents: 1000 + diff,
    diff_cents: diff,
    alert,
  });

  it("parses the payload and rejects non integer cents", () => {
    const payload = {
      rows: [attempt("PT", 50)],
      destinations: [destination("PT", 50, false)],
      without_actual: 2,
      without_quote: 0,
    };
    expect(divergenceSchema.safeParse(payload).success).toBe(true);
    const bad = { ...payload, rows: [{ ...attempt("PT", 50), diff_cents: 0.5 }] };
    expect(divergenceSchema.safeParse(bad).success).toBe(false);
  });

  it("lists only the destinations the server flagged", () => {
    const flagged = divergenceAlertDestinationsOf([
      destination("PT", 200, true),
      destination("ES", -20, false),
      destination("FR", 10, false),
    ]);
    expect(flagged.map((item) => item.country_code)).toEqual(["PT"]);
  });
});

describe("plural", () => {
  it("uses the singular only for one", () => {
    expect(pluralOf(1, "pedido", "pedidos")).toBe("pedido");
    expect(pluralOf(0, "pedido", "pedidos")).toBe("pedidos");
    expect(pluralOf(2, "pedido", "pedidos")).toBe("pedidos");
  });
});
