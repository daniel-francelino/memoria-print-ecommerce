import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/shared/supabase/anon", () => ({ getSupabaseAnonClient: () => ({}) }));

import {
  CLIENT_FLAG_FAILURE_TTL_MS,
  CLIENT_FLAG_TTL_MS,
  createClientAnalyticsFlag,
} from "@/lib/site/shop/client-analytics-flag.server";

describe("createClientAnalyticsFlag", () => {
  it("caches the value until the ttl", async () => {
    const clock = { at: 0 };
    const read = vi.fn(async () => ({ data: true, error: null }));
    const flag = createClientAnalyticsFlag(read, () => clock.at);
    expect(await flag()).toBe(true);
    clock.at = CLIENT_FLAG_TTL_MS - 1;
    expect(await flag()).toBe(true);
    expect(read).toHaveBeenCalledTimes(1);
    clock.at = CLIENT_FLAG_TTL_MS;
    await flag();
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("fails closed with a short ttl on error or throw", async () => {
    const clock = { at: 0 };
    const read = vi.fn(async () => ({ data: true, error: new Error("x") }));
    const flag = createClientAnalyticsFlag(read, () => clock.at);
    expect(await flag()).toBe(false);
    clock.at = CLIENT_FLAG_FAILURE_TTL_MS;
    await flag();
    expect(read).toHaveBeenCalledTimes(2);
    const boom = createClientAnalyticsFlag(async () => {
      throw new Error("x");
    });
    expect(await boom()).toBe(false);
  });

  it("is false for any non-true value", async () => {
    for (const data of [false, null, "true", 1]) {
      const flag = createClientAnalyticsFlag(async () => ({ data, error: null }));
      expect(await flag()).toBe(false);
    }
  });
});
