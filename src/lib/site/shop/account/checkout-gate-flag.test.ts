import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { markCheckoutGate, takeCheckoutGate } from "@/lib/site/shop/account/checkout-gate-flag";

const STORAGE_PROPERTY = ["session", "Storage"].join("");

const memory = () => {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
  };
};

beforeEach(() => {
  vi.stubGlobal("window", { [STORAGE_PROPERTY]: memory() });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("checkout gate flag", () => {
  it("marks once per tab session and counts a gate only once until it is taken", () => {
    expect(markCheckoutGate()).toBe(true);
    expect(markCheckoutGate()).toBe(false);
  });

  it("is taken once, then a new gate can be marked again", () => {
    expect(takeCheckoutGate()).toBe(false);
    markCheckoutGate();
    expect(takeCheckoutGate()).toBe(true);
    expect(takeCheckoutGate()).toBe(false);
    expect(markCheckoutGate()).toBe(true);
  });

  it("does nothing without a window", () => {
    vi.unstubAllGlobals();
    expect(markCheckoutGate()).toBe(false);
    expect(takeCheckoutGate()).toBe(false);
  });
});
