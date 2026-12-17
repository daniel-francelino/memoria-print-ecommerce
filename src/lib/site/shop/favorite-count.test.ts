import { describe, expect, it, vi } from "vitest";
import {
  FAVORITE_COUNT_CACHE_SECONDS,
  createFavoriteCountRunner,
  favoriteCountCacheControl,
  favoriteCountInputSchema,
  favoriteCountLabel,
  secondsToNextHour,
} from "@/lib/site/shop/favorite-count";

const PRODUCT = "00166ea6-7e25-4aaa-856b-dd8d009f5a35";
const HOUR_MS = FAVORITE_COUNT_CACHE_SECONDS * 1000;

const build = (answer: unknown = 12, permitted = true, start = 10 * HOUR_MS) => {
  let now = start;
  const rpc = vi.fn(async () => answer);
  const allowed = vi.fn(async () => permitted);
  const run = createFavoriteCountRunner({ rpc, allowed, now: () => now });
  return {
    run,
    rpc,
    allowed,
    advance: (ms: number) => {
      now += ms;
    },
  };
};

describe("favorite count runner", () => {
  it("returns the count and serves the same hour from memory", async () => {
    const t = build(12);
    expect(await t.run(PRODUCT, "ip")).toEqual({ count: 12, cacheable: true });
    expect(await t.run(PRODUCT, "other")).toEqual({ count: 12, cacheable: true });
    expect(t.rpc).toHaveBeenCalledTimes(1);
    expect(t.allowed).toHaveBeenCalledTimes(1);
  });

  it("refreshes on the next clock hour", async () => {
    const t = build(12);
    await t.run(PRODUCT, "ip");
    t.advance(HOUR_MS);
    await t.run(PRODUCT, "ip");
    expect(t.rpc).toHaveBeenCalledTimes(2);
  });

  it("keeps null below the threshold as null", async () => {
    const t = build(null);
    expect(await t.run(PRODUCT, "ip")).toEqual({ count: null, cacheable: true });
  });

  it("returns null and no error detail when rate limited", async () => {
    const t = build(12, false);
    expect(await t.run(PRODUCT, "ip")).toEqual({ count: null, cacheable: false });
    expect(t.rpc).not.toHaveBeenCalled();
  });

  it("returns null without an ip hash on a miss", async () => {
    const t = build(12);
    expect(await t.run(PRODUCT, null)).toEqual({ count: null, cacheable: false });
  });

  it("returns null when the rpc throws or answers garbage", async () => {
    const failing = createFavoriteCountRunner({
      rpc: async () => {
        throw new Error("secret detail");
      },
      allowed: async () => true,
      now: () => 0,
    });
    expect(await failing(PRODUCT, "ip")).toEqual({ count: null, cacheable: false });
    const garbage = build({ count: 3 });
    expect(await garbage.run(PRODUCT, "ip")).toEqual({ count: null, cacheable: false });
  });
});

describe("favorite count helpers", () => {
  it("aligns the cache to the clock hour", () => {
    expect(secondsToNextHour(10 * HOUR_MS)).toBe(FAVORITE_COUNT_CACHE_SECONDS);
    expect(secondsToNextHour(10 * HOUR_MS + 59 * 60 * 1000)).toBe(60);
    expect(favoriteCountCacheControl(10 * HOUR_MS + 1000)).toBe(
      "public, max-age=3599, s-maxage=3599",
    );
  });

  it("accepts only a uuid and no extra keys", () => {
    expect(favoriteCountInputSchema.safeParse({ productId: PRODUCT }).success).toBe(true);
    expect(favoriteCountInputSchema.safeParse({ productId: "x" }).success).toBe(false);
    expect(favoriteCountInputSchema.safeParse({ productId: PRODUCT, extra: 1 }).success).toBe(
      false,
    );
  });

  it("hides the label when the count is null or invalid", () => {
    const template = (formatted: string) => `${formatted} saved`;
    expect(favoriteCountLabel(null, "en-GB", template)).toBeNull();
    expect(favoriteCountLabel(undefined, "en-GB", template)).toBeNull();
    expect(favoriteCountLabel(-1, "en-GB", template)).toBeNull();
    expect(favoriteCountLabel(1.5, "en-GB", template)).toBeNull();
  });

  it("formats the number by locale", () => {
    const template = (formatted: string) => formatted;
    expect(favoriteCountLabel(1234, "en-GB", template)).toBe("1,234");
    expect(favoriteCountLabel(12, "pt-PT", template)).toBe("12");
  });
});
