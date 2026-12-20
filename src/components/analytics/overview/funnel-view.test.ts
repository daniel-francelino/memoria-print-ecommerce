import { describe, expect, it } from "vitest";
import type { FunnelRow } from "@/lib/analytics/overview/funnel-types";
import {
  funnelStepsOf,
  maskedAbandonedText,
  maskedGateDropText,
  maskedGateRateText,
  maskedRatioBps,
  rateKpisOf,
} from "./funnel-view";

const rowOf = (partial: Partial<FunnelRow>): FunnelRow => ({
  countryCode: "PT",
  productViews: 0,
  addToBag: 0,
  checkoutBegin: 0,
  paid: 0,
  accountGateSeen: 0,
  accountGateDone: 0,
  ...partial,
});

describe("maskedRatioBps", () => {
  it("returns null for a zero denominator", () => {
    expect(maskedRatioBps(0, 0)).toBeNull();
  });

  it("returns null when numerator or denominator is a small cell", () => {
    expect(maskedRatioBps(3, 20)).toBeNull();
    expect(maskedRatioBps(10, 3)).toBeNull();
  });

  it("computes basis points for visible values", () => {
    expect(maskedRatioBps(10, 40)).toBe(2500);
    expect(maskedRatioBps(0, 40)).toBe(0);
  });
});

describe("rateKpisOf", () => {
  it("shows rate and hint when counts are visible", () => {
    const [first] = rateKpisOf(rowOf({ addToBag: 20, checkoutBegin: 10, paid: 5 }));
    expect(first).toMatchObject({ value: "50,0%", hint: "10 de 20" });
  });

  it("suppresses value and counts when a count is masked", () => {
    const kpis = rateKpisOf(rowOf({ addToBag: 13, checkoutBegin: 4, paid: 1 }));
    for (const kpi of kpis) {
      expect(kpi.value).toBe("—");
      expect(kpi.hint ?? "").not.toMatch(/\d+ de \d+/);
    }
  });

  it("has no hint without a base", () => {
    expect(rateKpisOf(rowOf({}))[0]).toMatchObject({ value: "—", hint: null });
  });
});

describe("funnelStepsOf", () => {
  it("scales bars to the largest visible step and shows drops", () => {
    const steps = funnelStepsOf(rowOf({ addToBag: 20, checkoutBegin: 10, paid: 5 }));
    expect(steps.map((step) => step.widthPercent)).toEqual([100, 50, 25]);
    expect(steps[0]?.dropText).toBe("↓ 50,0% não iniciaram checkout");
    expect(steps[1]?.dropText).toBe("↓ 50,0% não concluíram o pagamento");
    expect(steps[2]?.dropText).toBeNull();
  });

  it("masks small steps and drops tied to them", () => {
    const steps = funnelStepsOf(rowOf({ addToBag: 13, checkoutBegin: 4, paid: 1 }));
    expect(steps.map((step) => step.text)).toEqual(["13", "< 5", "< 5"]);
    expect(steps.map((step) => step.widthPercent)).toEqual([100, 0, 0]);
    expect(steps.every((step) => step.dropText === null)).toBe(true);
  });

  it("omits the drop when the next step exceeds the previous one", () => {
    const steps = funnelStepsOf(rowOf({ addToBag: 20, checkoutBegin: 10, paid: 12 }));
    expect(steps[1]?.dropText).toBeNull();
  });

  it("renders all-zero funnels without widths", () => {
    const steps = funnelStepsOf(rowOf({}));
    expect(steps.map((step) => step.widthPercent)).toEqual([0, 0, 0]);
  });
});

describe("maskedAbandonedText", () => {
  it("hides the value when it could reveal a masked count", () => {
    expect(maskedAbandonedText(rowOf({ checkoutBegin: 10, paid: 2 }))).toBe("—");
    expect(maskedAbandonedText(rowOf({ checkoutBegin: 4, paid: 0 }))).toBe("—");
  });

  it("shows the value for visible counts", () => {
    expect(maskedAbandonedText(rowOf({ checkoutBegin: 10, paid: 5 }))).toBe("5");
  });
});

describe("gate masking", () => {
  it("suppresses drop and rate when a count is small", () => {
    const row = rowOf({ accountGateSeen: 3, accountGateDone: 1 });
    expect(maskedGateDropText(row)).toBe("—");
    expect(maskedGateRateText(row)).toBe("—");
  });

  it("shows drop and rate for visible counts", () => {
    const row = rowOf({ accountGateSeen: 20, accountGateDone: 10 });
    expect(maskedGateDropText(row)).toBe("10");
    expect(maskedGateRateText(row)).toBe("50,0%");
  });
});
