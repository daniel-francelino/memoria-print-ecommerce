import { beforeEach, describe, expect, it, vi } from "vitest";

const MARKET_ID = "11111111-1111-4111-8111-111111111111";
const PRODUCT_ID = "22222222-2222-4222-8222-222222222222";
const BASE = "https://memoriaprint.pt";
const SLUG = "praia-azul";

const state = vi.hoisted(() => ({
  markets: { ok: true, markets: [] } as unknown,
  product: { ok: false } as unknown,
  slugs: { ok: false } as unknown,
}));

vi.mock("@tanstack/react-start", () => {
  const chain: Record<string, unknown> = {};
  chain["validator"] = () => chain;
  chain["handler"] = (fn: unknown) => fn;
  return { createServerFn: () => chain };
});

vi.mock("@/lib/shared/site-url.server", () => ({ getSiteBase: () => BASE }));
vi.mock("@/lib/shared/logger", () => ({ logError: () => undefined, errorLabel: () => "error" }));
vi.mock("@/lib/site/shop/review-public.functions", () => ({
  readReviewAggregate: async () => null,
}));
vi.mock("@/lib/site/shop/catalog.functions", () => ({
  getShopMarkets: async () => state.markets,
  getShopProduct: async () => state.product,
  getShopProductSlugs: async () => state.slugs,
  getShopListing: async () => ({ ok: false }),
}));

const market = {
  id: MARKET_ID,
  countryCode: "PT",
  name: "Portugal",
  currency: "EUR",
  defaultLocale: "pt-PT",
  locales: ["pt-PT"],
  urlPrefix: null,
};

const call = <T>(fn: unknown, data?: unknown) =>
  (fn as (input: { data: unknown }) => Promise<T>)({ data });

const seoInput = { language: "pt", product: { id: PRODUCT_ID, slug: SLUG } };

beforeEach(() => {
  state.markets = { ok: true, markets: [market] };
  state.product = { ok: false };
  state.slugs = { ok: false };
});

describe("getShopSeo product lookup", () => {
  it("returns the minimal indexable seo when the product lookup failed", async () => {
    const { getShopSeo } = await import("@/lib/site/shop/seo.functions");
    const seo = await call<Record<string, unknown>>(getShopSeo, seoInput);
    expect(seo).toMatchObject({
      canonical: `${BASE}/pt/print/${SLUG}`,
      noindex: false,
      title: null,
      description: null,
      jsonLd: null,
      language: "pt",
    });
  });

  it("returns noindex seo when the product is unsellable, not a lookup failure", async () => {
    state.product = {
      ok: true,
      detail: { status: "item_unavailable", currency: null, product: null },
    };
    const { getShopSeo } = await import("@/lib/site/shop/seo.functions");
    const seo = await call<Record<string, unknown>>(getShopSeo, seoInput);
    expect(seo).toMatchObject({ canonical: `${BASE}/pt/print/${SLUG}`, noindex: true });
  });

  it("returns the minimal seo when markets are unavailable", async () => {
    state.markets = { ok: false };
    const { getShopSeo } = await import("@/lib/site/shop/seo.functions");
    const seo = await call<Record<string, unknown>>(getShopSeo, seoInput);
    expect(seo).toMatchObject({ noindex: false, title: null });
  });
});

describe("getShopSitemapEntries", () => {
  it("rejects when the product slugs lookup returns ok false", async () => {
    const { getShopSitemapEntries } = await import("@/lib/site/shop/seo.functions");
    await expect(getShopSitemapEntries()).rejects.toThrow("shop sitemap source unavailable");
  });

  it("rejects when markets are unavailable", async () => {
    state.markets = { ok: false };
    const { getShopSitemapEntries } = await import("@/lib/site/shop/seo.functions");
    await expect(getShopSitemapEntries()).rejects.toThrow("shop sitemap source unavailable");
  });

  it("resolves when every market slug lookup succeeds", async () => {
    state.slugs = { ok: true, products: {} };
    const { getShopSitemapEntries } = await import("@/lib/site/shop/seo.functions");
    await expect(getShopSitemapEntries()).resolves.toBeInstanceOf(Array);
  });
});
