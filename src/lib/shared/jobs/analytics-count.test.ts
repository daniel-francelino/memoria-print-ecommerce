import { describe, expect, it, vi } from "vitest";
import { ANALYTICS_BUDGET_MS, countSafely } from "@/lib/shared/jobs/analytics-count";

describe("analytics counting", () => {
  it("keeps a short budget", () => {
    expect(ANALYTICS_BUDGET_MS).toBe(300);
  });

  it("never throws when the rpc fails", async () => {
    const rpc = vi.fn(async () => {
      throw new Error("boom");
    });
    await expect(countSafely(rpc, "shop_analytics_count", {})).resolves.toBeUndefined();
  });

  it("never waits longer than the budget", async () => {
    const rpc = vi.fn(() => new Promise<never>(() => undefined));
    await expect(countSafely(rpc, "shop_analytics_count", {}, 5)).resolves.toBeUndefined();
  });

  it("swallows a rejection that arrives after the budget", async () => {
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    const rpc = vi.fn(
      () => new Promise<never>((_, reject) => setTimeout(() => reject(new Error("late")), 20)),
    );
    await expect(countSafely(rpc, "shop_analytics_count", {}, 5)).resolves.toBeUndefined();
    await new Promise((resolve) => setTimeout(resolve, 40));
    process.off("unhandledRejection", unhandled);
    expect(unhandled).not.toHaveBeenCalled();
  });
});
