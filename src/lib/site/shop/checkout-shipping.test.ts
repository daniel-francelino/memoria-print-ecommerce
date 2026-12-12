import { describe, expect, it } from "vitest";
import {
  ShippingOptionsKind,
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
