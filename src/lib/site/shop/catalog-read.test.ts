import { beforeEach, describe, expect, it, vi } from "vitest";

const MARKET_ID = "11111111-1111-4111-8111-111111111111";
const PRODUCT_ID = "22222222-2222-4222-8222-222222222222";
const UNAVAILABLE = "Indisponível de momento. Tente novamente mais tarde.";

const state = vi.hoisted(() => ({
  rpcCalls: [] as string[],
  rpcError: null as { message: string } | null,
  site: null as unknown,
}));

vi.mock("@tanstack/react-start", () => {
  const chain: Record<string, unknown> = {};
  chain["validator"] = () => chain;
  chain["handler"] = (fn: unknown) => fn;
  return { createServerFn: () => chain };
});

vi.mock("@/lib/shared/supabase/anon", () => ({
  getSupabaseAnonClient: () => ({
    rpc: async (name: string) => {
      state.rpcCalls.push(name);
      if (state.rpcError) return { data: null, error: state.rpcError };
      if (name === "shop_product") {
        return {
          data: {
            status: "ok",
            currency: "EUR",
            product: {
              id: PRODUCT_ID,
              name: "Praia",
              slug: "praia",
              slugs: { pt: "praia" },
              description: null,
              images: [],
              variants: [
                {
                  id: PRODUCT_ID,
                  sku: "sku",
                  priceCents: 1500,
                  leadTimeDays: null,
                  options: [],
                },
              ],
            },
          },
          error: null,
        };
      }
      return {
        data: [{ product_id: PRODUCT_ID, locale: "pt", slug: "praia" }],
        error: null,
      };
    },
  }),
}));

vi.mock("@/lib/site/public/published-read", () => ({
  readCached: async () =>
    state.site ? { kind: "ok", site: state.site } : { kind: "error" as const },
}));

vi.mock("@/lib/site/shop/rate-limit", () => ({ allowed: async () => true }));
vi.mock("@/lib/site/shop/ip-hash", () => ({ hashIp: async () => null }));
vi.mock("@/lib/site/shop/cart-cookie", () => ({ clientIp: () => null }));

const healthySite = { media: {}, showcase: { collections: [], products: [] } };

const call = <T>(fn: unknown, data: unknown) =>
  (fn as (input: { data: unknown }) => Promise<T>)({ data });

const loadModule = async () => {
  vi.resetModules();
  return import("@/lib/site/shop/catalog.functions");
};

const countOf = (name: string) => state.rpcCalls.filter((entry) => entry === name).length;

beforeEach(() => {
  state.rpcCalls = [];
  state.rpcError = null;
  state.site = healthySite;
});

describe("getShopProduct cacheable predicate", () => {
  const request = { marketId: MARKET_ID, productId: PRODUCT_ID, locale: "pt" };

  it("caches a result read with the published site available", async () => {
    const { getShopProduct } = await loadModule();
    await call(getShopProduct, request);
    await call(getShopProduct, request);
    expect(countOf("shop_product")).toBe(1);
  });

  it("does not cache a result read while the published site is degraded", async () => {
    state.site = null;
    const { getShopProduct } = await loadModule();
    const first = await call<{ ok: boolean }>(getShopProduct, request);
    await call(getShopProduct, request);
    expect(first.ok).toBe(true);
    expect(countOf("shop_product")).toBe(2);
  });

  it("recovers and caches once the published site is back", async () => {
    state.site = null;
    const { getShopProduct } = await loadModule();
    await call(getShopProduct, request);
    state.site = healthySite;
    await call(getShopProduct, request);
    await call(getShopProduct, request);
    expect(countOf("shop_product")).toBe(2);
  });

  it("does not cache failures", async () => {
    state.rpcError = { message: "boom" };
    const { getShopProduct } = await loadModule();
    const first = await call<{ ok: boolean }>(getShopProduct, request);
    await call(getShopProduct, request);
    expect(first.ok).toBe(false);
    expect(countOf("shop_product")).toBe(2);
  });
});

describe("getShopProductSlugs failure", () => {
  const request = { marketId: MARKET_ID };

  it("returns ok false when the slug rpc errors", async () => {
    state.rpcError = { message: "boom" };
    const { getShopProductSlugs } = await loadModule();
    const result = await call<{ ok: boolean; message?: string }>(getShopProductSlugs, request);
    expect(result).toMatchObject({ ok: false, message: UNAVAILABLE });
  });

  it("returns ok false when the published site is unavailable", async () => {
    state.site = null;
    const { getShopProductSlugs } = await loadModule();
    const result = await call<{ ok: boolean; message?: string }>(getShopProductSlugs, request);
    expect(result).toMatchObject({ ok: false, message: UNAVAILABLE });
  });

  it("does not cache the failure", async () => {
    state.site = null;
    const { getShopProductSlugs } = await loadModule();
    await call(getShopProductSlugs, request);
    state.site = healthySite;
    const result = await call<{ ok: boolean; products?: Record<string, unknown> }>(
      getShopProductSlugs,
      request,
    );
    expect(result.ok).toBe(true);
    expect(Object.keys(result.products ?? {})).toEqual([PRODUCT_ID]);
    expect(countOf("shop_product_slugs")).toBe(2);
  });
});
