import { describe, expect, it } from "vitest";
import { UnpaidPhase, type UnpaidOrderItem } from "@/lib/site/shop/account/unpaid-orders-types";
import {
  CHECKOUT_POLL_WINDOW_MS,
  ReturnView,
  findByCheckout,
  isWaitingPhase,
  returnViewOf,
  shouldKeepPolling,
} from "@/lib/site/shop/checkout-return";

describe("returnViewOf", () => {
  it("never reports paid before the server says paid", () => {
    expect(returnViewOf(UnpaidPhase.Awaiting, 0, false)).toBe(ReturnView.Checking);
    expect(returnViewOf(UnpaidPhase.Processing, 0, false)).toBe(ReturnView.Checking);
    expect(returnViewOf(null, 0, false)).toBe(ReturnView.Checking);
    expect(returnViewOf(UnpaidPhase.Paid, 0, false)).toBe(ReturnView.Paid);
  });

  it("moves to the slow state after the window while still waiting", () => {
    expect(returnViewOf(UnpaidPhase.Processing, CHECKOUT_POLL_WINDOW_MS, false)).toBe(
      ReturnView.Slow,
    );
    expect(returnViewOf(null, CHECKOUT_POLL_WINDOW_MS, false)).toBe(ReturnView.Slow);
  });

  it("maps terminal phases regardless of elapsed time", () => {
    expect(returnViewOf(UnpaidPhase.Paid, CHECKOUT_POLL_WINDOW_MS, false)).toBe(ReturnView.Paid);
    expect(returnViewOf(UnpaidPhase.Review, 0, false)).toBe(ReturnView.Review);
    expect(returnViewOf(UnpaidPhase.Failed, 0, false)).toBe(ReturnView.Failed);
    expect(returnViewOf(UnpaidPhase.Expired, 0, false)).toBe(ReturnView.Expired);
  });

  it("falls back when the status is unavailable", () => {
    expect(returnViewOf(null, 0, true)).toBe(ReturnView.Unavailable);
  });
});

describe("polling", () => {
  it("keeps polling only while waiting and inside the window", () => {
    expect(shouldKeepPolling(UnpaidPhase.Awaiting, 1000)).toBe(true);
    expect(shouldKeepPolling(null, 1000)).toBe(true);
    expect(shouldKeepPolling(UnpaidPhase.Awaiting, CHECKOUT_POLL_WINDOW_MS)).toBe(false);
    expect(shouldKeepPolling(UnpaidPhase.Paid, 1000)).toBe(false);
    expect(shouldKeepPolling(UnpaidPhase.Review, 1000)).toBe(false);
  });

  it("treats awaiting and processing as waiting", () => {
    expect(isWaitingPhase(UnpaidPhase.Awaiting)).toBe(true);
    expect(isWaitingPhase(UnpaidPhase.Processing)).toBe(true);
    expect(isWaitingPhase(UnpaidPhase.Failed)).toBe(false);
    expect(isWaitingPhase(null)).toBe(false);
  });
});

describe("findByCheckout", () => {
  const item = { checkoutId: "11111111-1111-4111-8111-111111111111" } as UnpaidOrderItem;
  it("matches by checkout id only", () => {
    expect(findByCheckout([item], item.checkoutId)).toBe(item);
    expect(findByCheckout([item], "other")).toBeNull();
    expect(findByCheckout([item], null)).toBeNull();
  });
});
