import { describe, expect, it } from "vitest";
import {
  ShippingOptionsKind,
  addBusinessDays,
  deliveryDateOf,
  isShippingBlocking,
  type ShippingOptionsState,
} from "@/lib/site/shop/checkout-shipping";

const ready: ShippingOptionsState = {
  kind: ShippingOptionsKind.Ready,
  currency: "EUR",
  options: [],
};

describe("isShippingBlocking", () => {
  it("never blocks when the quote is off or an address is still needed", () => {
    expect(isShippingBlocking({ kind: ShippingOptionsKind.Off }, null)).toBe(false);
    expect(isShippingBlocking({ kind: ShippingOptionsKind.NeedsAddress }, null)).toBe(false);
  });

  it("does not block when the quote request failed", () => {
    expect(isShippingBlocking({ kind: ShippingOptionsKind.Error }, null)).toBe(false);
  });

  it("blocks while loading or unavailable", () => {
    expect(isShippingBlocking({ kind: ShippingOptionsKind.Loading }, null)).toBe(true);
    expect(
      isShippingBlocking({ kind: ShippingOptionsKind.Unavailable, reason: "no_options" }, null),
    ).toBe(true);
  });

  it("blocks a ready quote only while a price change awaits confirmation", () => {
    expect(isShippingBlocking(ready, null)).toBe(false);
    expect(isShippingBlocking(ready, { previousCents: 400, currentCents: 500 })).toBe(true);
  });
});

const ymd = (date: Date) => [date.getFullYear(), date.getMonth() + 1, date.getDate()];

describe("addBusinessDays", () => {
  it("returns the same day for zero", () => {
    expect(ymd(addBusinessDays(new Date(2026, 11, 12), 0))).toEqual([2026, 12, 12]);
  });

  it("skips weekends", () => {
    expect(ymd(addBusinessDays(new Date(2026, 11, 11), 1))).toEqual([2026, 12, 14]);
    expect(ymd(addBusinessDays(new Date(2026, 11, 12), 1))).toEqual([2026, 12, 14]);
    expect(ymd(addBusinessDays(new Date(2026, 11, 14), 5))).toEqual([2026, 12, 21]);
  });

  it("crosses month and year boundaries", () => {
    expect(ymd(addBusinessDays(new Date(2026, 0, 29), 2))).toEqual([2026, 2, 2]);
    expect(ymd(addBusinessDays(new Date(2026, 11, 30), 3))).toEqual([2027, 1, 4]);
  });

  it("handles large values", () => {
    expect(ymd(addBusinessDays(new Date(2026, 0, 5), 260))).toEqual([2027, 1, 4]);
  });

  it("does not mutate the input", () => {
    const today = new Date(2026, 11, 12);
    addBusinessDays(today, 5);
    expect(ymd(today)).toEqual([2026, 12, 12]);
  });
});

describe("deliveryDateOf", () => {
  const today = new Date(2026, 11, 14);

  it("uses the maximum of the range", () => {
    const text = deliveryDateOf({ etaMin: 2, etaMax: 5 }, today, "en");
    expect(text).toBe("Monday, 21 December");
  });

  it("falls back to the minimum when the maximum is missing", () => {
    expect(deliveryDateOf({ etaMin: 1, etaMax: null }, today, "en")).toBe("Tuesday, 15 December");
  });

  it("returns null without an estimate", () => {
    expect(deliveryDateOf({ etaMin: null, etaMax: null }, today, "pt")).toBeNull();
  });
});
