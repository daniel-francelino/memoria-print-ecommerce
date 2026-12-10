import { describe, expect, it, vi } from "vitest";
import { ANALYTICS_BUDGET_MS } from "@/lib/shared/jobs/analytics-count";
import {
  countAccountGate,
  countAccountGateDone,
  countAddToBag,
  countAddToBagCountry,
} from "@/lib/site/shop/analytics.server";
import type { CartResult } from "@/lib/site/shop/cart-core.server";

const MARKET = "11111111-1111-4111-8111-111111111111";
const VARIANT = "22222222-2222-4222-8222-222222222222";
const PRODUCT = "33333333-3333-4333-8333-333333333333";

const cartWith = (variantId: string): CartResult => ({
  ok: true,
  cart: {
    marketId: MARKET,
    countryCode: "PT",
    currency: "EUR",
    revision: 1,
    expiresAt: "2027-02-10T12:00:00Z",
    items: [
      {
        variantId,
        productId: PRODUCT,
        productName: "Print",
        sku: "SKU",
        quantity: 1,
        available: true,
        unitPriceCents: 1000,
        lineCents: 1000,
        leadTimeDays: null,
        options: [],
        image: null,
      },
    ],
  },
});

describe("countAddToBagCountry", () => {
  it("sends only the classified country, never product, market or ids", async () => {
    const rpc = vi.fn(async () => undefined);
    await countAddToBagCountry("PT", cartWith(VARIANT), rpc);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("shop_bag_country_count", { p_country: "PT" });
    const text = JSON.stringify(rpc.mock.calls);
    for (const leak of [PRODUCT, MARKET, VARIANT]) expect(text).not.toContain(leak);
  });

  it.each([
    [null, "ZZ"],
    ["pt", "ZZ"],
    ["T1", "T1"],
    ["XX", "XX"],
    ["PT, FR", "ZZ"],
  ])("classifies the raw header %j as %s", async (raw, expected) => {
    const rpc = vi.fn(async () => undefined);
    await countAddToBagCountry(raw, cartWith(VARIANT), rpc);
    expect(rpc).toHaveBeenCalledWith("shop_bag_country_count", { p_country: expected });
  });

  it("does not count a failed add or an empty cart", async () => {
    const rpc = vi.fn(async () => undefined);
    await countAddToBagCountry("PT", { ok: false, code: "unavailable", message: "x" }, rpc);
    await countAddToBagCountry("PT", { ok: true, cart: null }, rpc);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("never throws when the rpc rejects", async () => {
    const rpc = vi.fn(async () => {
      throw new Error("boom");
    });
    await expect(countAddToBagCountry("PT", cartWith(VARIANT), rpc)).resolves.toBeUndefined();
  });

  it("stops waiting after the budget when the rpc hangs", async () => {
    vi.useFakeTimers();
    const rpc = vi.fn(() => new Promise<never>(() => undefined));
    let settled = false;
    const pending = countAddToBagCountry("PT", cartWith(VARIANT), rpc).then(() => {
      settled = true;
    });
    await vi.advanceTimersByTimeAsync(ANALYTICS_BUDGET_MS - 1);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await pending;
    vi.useRealTimers();
    expect(settled).toBe(true);
  });
});

describe("countAddToBag", () => {
  it("has a 300 ms budget", () => {
    expect(ANALYTICS_BUDGET_MS).toBe(300);
  });

  it("counts the server product id of the added variant", async () => {
    const rpc = vi.fn(async () => undefined);
    await countAddToBag(MARKET, VARIANT, cartWith(VARIANT), rpc);
    expect(rpc).toHaveBeenCalledWith("shop_analytics_count", {
      p_event: "add_to_bag",
      p_market: MARKET,
      p_product: PRODUCT,
      p_language: null,
    });
  });

  it("does not count a failed result, an empty cart or a variant missing from the cart", async () => {
    const rpc = vi.fn(async () => undefined);
    await countAddToBag(MARKET, VARIANT, { ok: false, code: "unavailable", message: "x" }, rpc);
    await countAddToBag(MARKET, VARIANT, { ok: true, cart: null }, rpc);
    await countAddToBag(MARKET, VARIANT, cartWith("44444444-4444-4444-8444-444444444444"), rpc);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("never throws when the rpc rejects", async () => {
    const rpc = vi.fn(async () => {
      throw new Error("boom");
    });
    await expect(countAddToBag(MARKET, VARIANT, cartWith(VARIANT), rpc)).resolves.toBeUndefined();
  });

  it("stops waiting after the budget and survives a late rejection", async () => {
    vi.useFakeTimers();
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    const rpc = vi.fn(
      () =>
        new Promise<never>((_, reject) => {
          setTimeout(() => reject(new Error("late")), ANALYTICS_BUDGET_MS * 3);
        }),
    );
    let settled = false;
    const pending = countAddToBag(MARKET, VARIANT, cartWith(VARIANT), rpc).then(() => {
      settled = true;
    });
    await vi.advanceTimersByTimeAsync(ANALYTICS_BUDGET_MS - 1);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await pending;
    expect(settled).toBe(true);
    await vi.advanceTimersByTimeAsync(ANALYTICS_BUDGET_MS * 3);
    vi.useRealTimers();
    process.off("unhandledRejection", unhandled);
    expect(unhandled).not.toHaveBeenCalled();
  });
});

describe("countAccountGate", () => {
  it.each(["account_gate_seen", "account_gate_done"] as const)(
    "counts %s by market only, no product, no language",
    async (event) => {
      const rpc = vi.fn(async () => undefined);
      await countAccountGate(event, MARKET, rpc);
      expect(rpc).toHaveBeenCalledWith("shop_analytics_count", {
        p_event: event,
        p_market: MARKET,
        p_product: null,
        p_language: null,
      });
    },
  );

  it("never throws when the rpc rejects", async () => {
    const rpc = vi.fn(async () => {
      throw new Error("boom");
    });
    await expect(countAccountGate("account_gate_seen", MARKET, rpc)).resolves.toBeUndefined();
  });
});

describe("countAccountGateDone", () => {
  const HASH = "\\xabc123";

  it("counts once per cart token hash using a one-per-day key", async () => {
    const rpc = vi.fn(async () => undefined);
    const hits = new Set<string>();
    const allow = vi.fn(async (key: string, limit: number, window: string) => {
      expect(limit).toBe(1);
      expect(window).toBe("1 day");
      if (hits.has(key)) return false;
      hits.add(key);
      return true;
    });
    await countAccountGateDone(HASH, MARKET, { allow, rpc });
    await countAccountGateDone(HASH, MARKET, { allow, rpc });
    expect(allow).toHaveBeenCalledWith(`gate:done:${HASH}`, 1, "1 day");
    expect(rpc).toHaveBeenCalledTimes(1);
    await countAccountGateDone("\\xdef456", MARKET, { allow, rpc });
    expect(rpc).toHaveBeenCalledTimes(2);
  });

  it("does not count without a cart token, so gate_seen was never possible", async () => {
    const rpc = vi.fn(async () => undefined);
    const allow = vi.fn(async () => true);
    await countAccountGateDone(null, MARKET, { allow, rpc });
    expect(allow).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("does not count when the limiter denies or fails", async () => {
    const rpc = vi.fn(async () => undefined);
    await countAccountGateDone(HASH, MARKET, { allow: async () => false, rpc });
    await countAccountGateDone(HASH, MARKET, {
      allow: async () => {
        throw new Error("boom");
      },
      rpc,
    });
    expect(rpc).not.toHaveBeenCalled();
  });
});
