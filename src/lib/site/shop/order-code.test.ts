import { describe, expect, it } from "vitest";
import { isOrderCode, normalizeOrderCode } from "./order-code";

describe("isOrderCode", () => {
  it("accepts the canonical format only", () => {
    expect(isOrderCode("MP-7K2Q-9XM4")).toBe(true);
    expect(isOrderCode("mp-7k2q-9xm4")).toBe(false);
    expect(isOrderCode("OS-2026-0006")).toBe(false);
    expect(isOrderCode("MP-7K2Q-9XM0")).toBe(false);
    expect(isOrderCode("MP-7K2Q-9XMI")).toBe(false);
    expect(isOrderCode(undefined)).toBe(false);
  });
});

describe("normalizeOrderCode", () => {
  it("formats loose input", () => {
    expect(normalizeOrderCode(" mp 7k2q 9xm4 ")).toBe("MP-7K2Q-9XM4");
    expect(normalizeOrderCode("MP7K2Q9XM4")).toBe("MP-7K2Q-9XM4");
  });

  it("rejects the internal number and ambiguous characters", () => {
    expect(normalizeOrderCode("OS-2026-0006")).toBeNull();
    expect(normalizeOrderCode("MP-7K2Q-9XMO")).toBeNull();
    expect(normalizeOrderCode("")).toBeNull();
  });
});
