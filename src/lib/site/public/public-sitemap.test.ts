import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  read: { kind: "ok" } as { kind: string; site?: unknown },
  shop: { throws: true } as { throws: boolean },
}));

vi.mock("@tanstack/react-start", () => {
  const chain: Record<string, unknown> = {};
  chain["validator"] = () => chain;
  chain["handler"] = (fn: unknown) => fn;
  return { createServerFn: () => chain };
});

vi.mock("@tanstack/react-start/server", () => ({
  getCookie: () => undefined,
  getRequestHeader: () => undefined,
  setResponseHeader: () => undefined,
  setResponseStatus: () => undefined,
}));

vi.mock("@/lib/shared/site-url.server", () => ({ getSiteBase: () => "https://memoriaprint.pt" }));
vi.mock("@/lib/shared/supabase/anon", () => ({ getSupabaseAnonClient: () => ({}) }));
vi.mock("@/lib/site/public/published-read", () => ({ readCached: async () => state.read }));
vi.mock("@/lib/site/shop/catalog.functions", () => ({
  getShopMarkets: async () => ({ ok: false }),
}));
vi.mock("@/lib/site/shop/client-analytics-flag.server", () => ({
  loadClientAnalyticsFlag: async () => false,
}));
vi.mock("@/lib/shared/content/sitemap", () => ({
  buildRobots: () => "robots",
  buildSitemap: () => "<urlset></urlset>",
}));
vi.mock("@/lib/site/shop/seo", () => ({
  mergeSitemapEntries: (xml: string) => xml,
}));
vi.mock("@/lib/site/shop/seo.functions", () => ({
  getShopSitemapEntries: async () => {
    if (state.shop.throws) throw new Error("shop sitemap source unavailable");
    return [];
  },
}));

const run = async () => {
  const { getPublishedSitemap } = await import("@/lib/site/public/public.functions");
  const invoke: () => Promise<{ kind: string; body?: string }> = getPublishedSitemap;
  return invoke();
};

beforeEach(() => {
  state.read = { kind: "ok", site: {} };
  state.shop.throws = true;
});

describe("getPublishedSitemap", () => {
  it("returns kind error when the shop slug lookup throws", async () => {
    expect(await run()).toEqual({ kind: "error" });
  });

  it("returns ok with the body when the shop entries resolve", async () => {
    state.shop.throws = false;
    expect(await run()).toEqual({ kind: "ok", body: "<urlset></urlset>" });
  });

  it("passes through none and error from the published read without the shop lookup", async () => {
    state.read = { kind: "none" };
    expect(await run()).toEqual({ kind: "none" });
    state.read = { kind: "error" };
    expect(await run()).toEqual({ kind: "error" });
  });
});
