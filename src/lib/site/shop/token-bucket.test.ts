import { describe, expect, it } from "vitest";
import { createTokenBucket } from "@/lib/site/shop/token-bucket";

describe("createTokenBucket", () => {
  it("allows a burst up to capacity then refuses", () => {
    const clock = { at: 0 };
    const bucket = createTokenBucket(3, 1, () => clock.at);
    expect([bucket.take(), bucket.take(), bucket.take(), bucket.take()]).toEqual([
      true,
      true,
      true,
      false,
    ]);
  });

  it("refills over time without exceeding capacity", () => {
    const clock = { at: 0 };
    const bucket = createTokenBucket(2, 1, () => clock.at);
    bucket.take();
    bucket.take();
    expect(bucket.take()).toBe(false);
    clock.at = 1000;
    expect(bucket.take()).toBe(true);
    expect(bucket.take()).toBe(false);
    clock.at = 1_000_000;
    expect([bucket.take(), bucket.take(), bucket.take()]).toEqual([true, true, false]);
  });
});
