import { describe, expect, it, vi } from "vitest";
import {
  REVIEW_LIST_CACHE_SECONDS,
  aggregateOf,
  createReviewAggregateReader,
  createReviewListRunner,
  formatReviewDate,
  hasMoreReviews,
  reviewAuthorName,
  reviewListCacheControl,
  reviewListInputSchema,
} from "@/lib/site/shop/review-public";

const PRODUCT = "00166ea6-7e25-4aaa-856b-dd8d009f5a35";
const WINDOW_MS = REVIEW_LIST_CACHE_SECONDS * 1000;
const PAGE = {
  count: 6,
  average: 4.5,
  items: [{ rating: 5, body: "Great", displayName: "Ana", createdAt: "2027-01-02T10:00:00Z" }],
};

const build = (answer: unknown = PAGE, permitted = true) => {
  const rpc = vi.fn(async () => answer);
  const allowed = vi.fn(async () => permitted);
  const run = createReviewListRunner({ rpc, allowed, now: () => 10 * WINDOW_MS });
  return { run, rpc, allowed };
};

describe("review list input", () => {
  it("defaults the page and rejects bad values", () => {
    expect(reviewListInputSchema.parse({ productId: PRODUCT })).toEqual({
      productId: PRODUCT,
      page: 1,
    });
    expect(reviewListInputSchema.safeParse({ productId: "x" }).success).toBe(false);
    expect(reviewListInputSchema.safeParse({ productId: PRODUCT, page: 0 }).success).toBe(false);
    expect(reviewListInputSchema.safeParse({ productId: PRODUCT, extra: 1 }).success).toBe(false);
  });
});

describe("review list runner", () => {
  it("returns the page and serves repeats from memory", async () => {
    const t = build();
    expect(await t.run(PRODUCT, 1, "ip")).toEqual({ data: PAGE, cacheable: true });
    await t.run(PRODUCT, 1, "other");
    expect(t.rpc).toHaveBeenCalledTimes(1);
  });

  it("returns null without detail when rate limited or no ip", async () => {
    const limited = build(PAGE, false);
    expect(await limited.run(PRODUCT, 1, "ip")).toEqual({ data: null, cacheable: false });
    expect(limited.rpc).not.toHaveBeenCalled();
    expect(await build().run(PRODUCT, 1, null)).toEqual({ data: null, cacheable: false });
  });

  it("fails closed on malformed answers and rpc errors", async () => {
    expect(await build({ nope: true }).run(PRODUCT, 1, "ip")).toEqual({
      data: null,
      cacheable: false,
    });
    const failing = createReviewListRunner({
      rpc: async () => {
        throw new Error("boom");
      },
      allowed: async () => true,
      now: () => 0,
    });
    expect(await failing(PRODUCT, 1, "ip")).toEqual({ data: null, cacheable: false });
  });

  it("builds a public cache header", () => {
    expect(reviewListCacheControl(0)).toBe(
      `public, max-age=${REVIEW_LIST_CACHE_SECONDS}, s-maxage=${REVIEW_LIST_CACHE_SECONDS}`,
    );
  });
});

describe("review aggregate", () => {
  it("is null below the threshold or without an average", () => {
    expect(aggregateOf({ count: 4, average: 4.5 })).toBeNull();
    expect(aggregateOf({ count: 9, average: null })).toBeNull();
    expect(aggregateOf(null)).toBeNull();
  });

  it("is present at the threshold", () => {
    expect(aggregateOf({ count: 5, average: 4.2 })).toEqual({ ratingValue: 4.2, reviewCount: 5 });
  });

  it("reader fails closed", async () => {
    const reader = createReviewAggregateReader({
      rpc: async () => {
        throw new Error("down");
      },
      now: () => 0,
    });
    expect(await reader(PRODUCT)).toBeNull();
    const ok = createReviewAggregateReader({ rpc: async () => PAGE, now: () => 0 });
    expect(await ok(PRODUCT)).toEqual({ ratingValue: 4.5, reviewCount: 6 });
  });
});

describe("review display helpers", () => {
  it("names the author or falls back to anonymous", () => {
    expect(reviewAuthorName("Ana", "Anonymous")).toBe("Ana");
    expect(reviewAuthorName(null, "Anonymous")).toBe("Anonymous");
    expect(reviewAuthorName("  ", "Anonymous")).toBe("Anonymous");
  });

  it("formats dates per locale and tolerates bad input", () => {
    expect(formatReviewDate("2027-01-02T10:00:00Z", "en-GB")).toContain("2027");
    expect(formatReviewDate("nope", "en-GB")).toBe("");
  });

  it("knows when more pages exist", () => {
    expect(hasMoreReviews(10, 25)).toBe(true);
    expect(hasMoreReviews(25, 25)).toBe(false);
  });
});
