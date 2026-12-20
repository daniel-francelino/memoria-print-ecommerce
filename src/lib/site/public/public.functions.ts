import { createServerFn } from "@tanstack/react-start";
import {
  getCookie,
  getRequestHeader,
  setResponseHeader,
  setResponseStatus,
} from "@tanstack/react-start/server";
import { z } from "zod";
import { LANGUAGE_COOKIE, isSupportedLanguage, languageFromHeader } from "@/lib/shared/language";
import { getSiteBase } from "@/lib/shared/site-url.server";
import { fail, type Result } from "@/lib/shared/server-utils";
import { getSupabaseAnonClient } from "@/lib/shared/supabase/anon";
import { readCached } from "@/lib/site/public/published-read";
import { resolvePublicPath, type PublicPageResult } from "@/lib/shared/content/public-page";
import { renderModelFromPublished, type RenderModel } from "@/lib/shared/content/render-model";
import { submitCustomRequestSchema } from "@/lib/shared/content/schemas";
import { buildRobots, buildSitemap } from "@/lib/shared/content/sitemap";
import type { ProductSlugs } from "@/lib/shared/content/link";
import type { Language } from "@/lib/shared/content/types";
import { getShopMarkets } from "@/lib/site/shop/catalog.functions";
import { marketLanguage } from "@/lib/site/shop/market-language";
import { MARKET_COOKIE } from "@/lib/site/shop/market-store";
import { selectOpenMarket } from "@/lib/site/shop/open-market";
import { getShopSitemapEntries } from "@/lib/site/shop/seo.functions";
import { loadClientAnalyticsFlag } from "@/lib/site/shop/client-analytics-flag.server";
import { mergeSitemapEntries } from "@/lib/site/shop/seo";

const visitorLanguage = (): Language | null => {
  const chosen = getCookie(LANGUAGE_COOKIE);
  if (chosen && isSupportedLanguage(chosen)) return chosen;
  return languageFromHeader(getRequestHeader("accept-language"));
};

const SLUGS_TTL_MS = 30_000;
const SLUGS_FAILURE_TTL_MS = 5_000;
const SLUGS_CACHE_MAX_ENTRIES = 50;
const slugsCache = new Map<
  string,
  { at: number; ttl: number; value: Record<string, ProductSlugs> }
>();

const cacheSlugs = (
  marketId: string,
  value: Record<string, ProductSlugs>,
  ttl: number,
): Record<string, ProductSlugs> => {
  if (slugsCache.size >= SLUGS_CACHE_MAX_ENTRIES && !slugsCache.has(marketId)) {
    slugsCache.delete(slugsCache.keys().next().value as string);
  }
  slugsCache.set(marketId, { at: Date.now(), ttl, value });
  return value;
};

const loadProductSlugs = async (): Promise<Record<string, ProductSlugs>> => {
  try {
    const markets = await getShopMarkets();
    if (!markets.ok) return {};
    const market = selectOpenMarket(markets.markets, getCookie(MARKET_COOKIE));
    if (!market) return {};
    const hit = slugsCache.get(market.id);
    if (hit && Date.now() - hit.at < hit.ttl) return hit.value;
    try {
      const { data, error } = await getSupabaseAnonClient().rpc("shop_product_slugs", {
        p_market: market.id,
      });
      if (error) return cacheSlugs(market.id, hit?.value ?? {}, SLUGS_FAILURE_TTL_MS);
      const value: Record<string, ProductSlugs> = {};
      for (const row of data ?? []) {
        if (!isSupportedLanguage(row.locale)) continue;
        value[row.product_id] = { ...value[row.product_id], [row.locale]: row.slug };
      }
      return cacheSlugs(market.id, value, SLUGS_TTL_MS);
    } catch {
      return cacheSlugs(market.id, hit?.value ?? {}, SLUGS_FAILURE_TTL_MS);
    }
  } catch {
    return {};
  }
};

const withSlugs = (
  model: RenderModel,
  productSlugs: Record<string, ProductSlugs>,
): RenderModel => ({
  ...model,
  site: { ...model.site, links: { ...model.site.links, productSlugs } },
});

const withPageSlugs = async (result: PublicPageResult): Promise<PublicPageResult> =>
  result.status === "page"
    ? { ...result, model: withSlugs(result.model, await loadProductSlugs()) }
    : result;

export const getPublicPage = createServerFn({ method: "GET" })
  .validator(z.object({ pathname: z.string().max(500) }))
  .handler(async ({ data }): Promise<PublicPageResult> => {
    const read = await readCached();
    if (read.kind === "ok")
      return withPageSlugs(
        resolvePublicPath(read.site, data.pathname, visitorLanguage(), getSiteBase()),
      );
    setResponseStatus(503);
    setResponseHeader("Retry-After", "300");
    return { status: "unavailable", reason: read.kind };
  });

export type ShopChrome =
  | {
      status: "ready";
      model: RenderModel;
      language: Language;
      clientAnalytics: boolean;
      year: number;
    }
  | { status: "unavailable"; language: Language; year: number };

const CHROME_DEFAULT_LANGUAGE: Language = "pt";
const marketCookieLanguage = async (): Promise<Language | null> => {
  try {
    const result = await getShopMarkets();
    if (!result.ok) return null;
    return marketLanguage(selectOpenMarket(result.markets, getCookie(MARKET_COOKIE)));
  } catch {
    return null;
  }
};

export const getShopChrome = createServerFn({ method: "GET" }).handler(
  async (): Promise<ShopChrome> => {
    setResponseHeader("Cache-Control", "private, no-store");
    setResponseHeader("Vary", "Cookie, Accept-Language");
    const year = new Date().getUTCFullYear();
    const preferred = visitorLanguage() ?? (await marketCookieLanguage());
    const read = await readCached();
    if (read.kind !== "ok") {
      return { status: "unavailable", language: preferred ?? CHROME_DEFAULT_LANGUAGE, year };
    }
    const { languages } = read.site.settings;
    const active = languages.active.length > 0 ? languages.active : [languages.fallback];
    const language = preferred && active.includes(preferred) ? preferred : languages.fallback;
    const home = read.site.pages.find((page) => page.systemKey === "home");
    const base = home ? renderModelFromPublished(read.site, { pageId: home.id }) : null;
    if (!base) return { status: "unavailable", language, year };
    const [slugs, clientAnalytics] = await Promise.all([
      loadProductSlugs(),
      loadClientAnalyticsFlag(),
    ]);
    const model = withSlugs(base, slugs);
    return {
      status: "ready",
      language,
      clientAnalytics,
      year,
      model: {
        page: { ...model.page, blocks: [] },
        site: {
          ...model.site,
          pictures: {},
          fairs: [],
          showcase: { collections: [] },
        },
      },
    };
  },
);

export type SeoFile = { kind: "ok"; body: string } | { kind: "none" } | { kind: "error" };

const CLOSED_ROBOTS = "User-agent: *\nDisallow: /\n";

export const getPublishedSitemap = createServerFn({ method: "GET" }).handler(
  async (): Promise<SeoFile> => {
    const read = await readCached();
    if (read.kind !== "ok") return { kind: read.kind };
    const shopEntries = await getShopSitemapEntries().catch(() => null);
    if (!shopEntries) return { kind: "error" };
    return {
      kind: "ok",
      body: mergeSitemapEntries(buildSitemap(read.site, getSiteBase()), shopEntries),
    };
  },
);

export const getPublishedRobots = createServerFn({ method: "GET" }).handler(
  async (): Promise<SeoFile> => {
    const read = await readCached();
    if (read.kind === "ok") return { kind: "ok", body: buildRobots(getSiteBase()) };
    if (read.kind === "none") return { kind: "ok", body: CLOSED_ROBOTS };
    return { kind: "error" };
  },
);

export const submitCustomRequest = createServerFn({ method: "POST" })
  .validator(submitCustomRequestSchema)
  .handler(async ({ data }): Promise<Result<{ number: number }>> => {
    const { data: number, error } = await getSupabaseAnonClient().rpc(
      "site_submit_custom_request",
      {
        p_name: data.name,
        p_email: data.email,
        p_phone: data.phone,
        p_language: data.language,
        p_message: data.message,
        p_print: data.print,
        p_consent: data.consent,
        p_website: data.website,
      },
    );
    if (error) return fail(error, "Não foi possível enviar o pedido. Tente de novo.");
    return { ok: true, number: Number(number) };
  });
