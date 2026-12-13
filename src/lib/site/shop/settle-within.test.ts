import { afterEach, describe, expect, it, vi } from "vitest";
import { settleWithin } from "@/lib/site/shop/settle-within";

afterEach(() => vi.useRealTimers());

describe("settleWithin", () => {
  it("returns the value when the promise settles first and clears the timer", async () => {
    vi.useFakeTimers();
    const result = await settleWithin(Promise.resolve(false), 1500, true);
    expect(result).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("returns the fallback when the promise is slower than the limit", async () => {
    vi.useFakeTimers();
    const slow = new Promise<boolean>(() => undefined);
    const pending = settleWithin(slow, 1500, true);
    await vi.advanceTimersByTimeAsync(1500);
    await expect(pending).resolves.toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("never rejects", async () => {
    vi.useFakeTimers();
    await expect(settleWithin(Promise.reject(new Error("x")), 1500, true)).resolves.toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });
});
