import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { INSTAGRAM_URL, SITE_URL } from "@/lib/shared/contact";
import type { Language } from "@/lib/shared/content/types";
import { isSupportedLanguage } from "@/lib/shared/language";
import { errorLabel, logError } from "@/lib/shared/logger";
import { readProcessEnv } from "@/lib/shared/supabase/service.server";
import {
  CATALOG_MAX_PAGE,
  catalogEntryOf,
  clampPage,
  pageEntries,
} from "@/lib/site/shop/catalog-search";
import { CatalogStatus, type PublicMarket, type ShopProduct } from "@/lib/site/shop/catalog-types";
import { shopTexts } from "@/lib/site/shop/shop-texts";
import { defaultOpenMarket } from "@/lib/site/shop/open-market";
import {
  getShopCatalog,
  getShopListing,
  getShopMarkets,
  getShopProduct,
} from "@/lib/site/shop/catalog.functions";
import {
  buildBreadcrumbJsonLd,
  buildCatalogAlternates,
  buildHreflangLinks,
  BRAND_NAME,
  buildItemListJsonLd,
  buildOrganizationJsonLd,
  buildProductJsonLd,
  buildWebSiteJsonLd,
  buildShopSitemapEntries,
  resolveBaseUrl,
  serializeJsonLd,
  shopUrl,
  type ShopSeo,
} from "@/lib/site/shop/seo";

const SITE_URL_ENV = "SITE_URL";
const IS_PROD = import.meta.env.PROD;
const SITEMAP_PAGE_SIZE = 48;
const HOME_ITEM_LIST_MAX = 8;
const SEO_NAME_LANGUAGE = "pt";
const SITEMAP_MAX_PRODUCTS = 480;
const COUNTRY_PATTERN = /^[A-Z]{2}$/;
const MAX_PAGE = 500;
const CATALOG_SLUG_MAX = 120;
const INDEX_TITLE_PREFIX = "Prints em";
const PRODUCT_DESCRIPTION_SUFFIX =
  "Print autoral da Memoria Print. Escolha o formato e leve para casa.";

export type CatalogSeo = ShopSeo & { collectionMissing: boolean };

type OwnedProduct = NonNullable<ShopProduct["product"]>;
type Owner = { market: PublicMarket; product: OwnedProduct; currency: string };

export const getSiteBase = (fallback: string = SITE_URL): string =>
  resolveBaseUrl(readProcessEnv(SITE_URL_ENV), IS_PROD, fallback);

const blank = (canonical: string, noindex: boolean): ShopSeo => ({
  canonical,
  alternates: [],
  title: null,
  description: null,
  jsonLd: null,
  noindex,
});

const loadOwner = async (market: PublicMarket, productId: string): Promise<Owner | null> => {
  const result = await getShopProduct({ data: { marketId: market.id, productId } });
  if (!result.ok) return null;
  const { status, product, currency } = result.detail;
  if (status !== CatalogStatus.Ok || !product || !currency) return null;
  return { market, product, currency };
};

const productSeo = async (
  base: string,
  markets: PublicMarket[],
  country: string | undefined,
  productId: string,
): Promise<ShopSeo> => {
  const canonical = shopUrl(base, { productId });
  const loaded = await Promise.all(markets.map((market) => loadOwner(market, productId)));
  const owners = loaded.filter((owner): owner is Owner => owner !== null);
  const chosen = country ? owners.find((owner) => owner.market.countryCode === country) : owners[0];
  if (!chosen) return blank(canonical, true);
  const { product, currency } = chosen;
  const jsonLd = buildProductJsonLd({ base, currency, product });
  return {
    canonical,
    alternates: buildHreflangLinks(
      base,
      owners.map((owner) => owner.market),
      productId,
    ),
    title: product.name,
    description: product.description || `${product.name}. ${PRODUCT_DESCRIPTION_SUFFIX}`,
    jsonLd: jsonLd ? serializeJsonLd(jsonLd) : null,
    noindex: false,
  };
};

export const getShopSeo = createServerFn({ method: "GET" })
  .validator(
    z.object({
      country: z.string().regex(COUNTRY_PATTERN).optional(),
      productId: z.string().uuid().optional(),
      page: z.number().int().min(1).max(MAX_PAGE).optional(),
    }),
  )
  .handler(async ({ data }): Promise<ShopSeo> => {
    const base = getSiteBase();
    const own = shopUrl(base, { productId: data.productId });
    const marketsResult = await getShopMarkets();
    if (!marketsResult.ok) {
      logError("shop seo: markets unavailable");
      return blank(own, true);
    }
    const markets = marketsResult.markets;
    if (data.productId) return productSeo(base, markets, data.country, data.productId);
    const market = markets.find((item) => item.countryCode === data.country) ?? null;
    if (data.country && !market) return blank(own, true);
    return {
      ...blank(shopUrl(base, { country: market?.countryCode, page: data.page }), false),
      alternates: buildHreflangLinks(base, markets),
      title: market ? `${INDEX_TITLE_PREFIX} ${market.name}` : null,
    };
  });

export const getCatalogSeo = createServerFn({ method: "GET" })
  .validator(
    z.object({
      language: z.custom<Language>(
        (value) => typeof value === "string" && isSupportedLanguage(value),
      ),
      slug: z.string().min(1).max(CATALOG_SLUG_MAX).optional(),
      page: z.number().int().min(1).max(CATALOG_MAX_PAGE).optional(),
      refined: z.boolean(),
    }),
  )
  .handler(async ({ data }): Promise<CatalogSeo> => {
    const { language, slug, page, refined } = data;
    const base = getSiteBase();
    const own = shopUrl(base, { language, collectionSlug: slug, page });
    const canonical = refined ? shopUrl(base, { language, collectionSlug: slug }) : own;
    const alternates = buildCatalogAlternates(base, slug, page);
    const unlisted = { ...blank(canonical, true), alternates, collectionMissing: false };
    const marketsResult = await getShopMarkets();
    const market = marketsResult.ok ? defaultOpenMarket(marketsResult.markets) : null;
    if (!market) return unlisted;
    const listingResult = await getShopListing({ data: { marketId: market.id } });
    if (!listingResult.ok) return unlisted;
    const { collections, items } = listingResult.listing;
    const collection = slug ? collections.find((item) => item.slug === slug) : undefined;
    if (slug && !collection) return { ...unlisted, collectionMissing: true };
    const entries = items
      .filter((item) => !collection || item.collectionId === collection.id)
      .map((item) => catalogEntryOf(item, language));
    const visible = pageEntries(entries, clampPage(page, entries.length));
    const itemList = buildItemListJsonLd({
      base,
      language,
      items: visible.filter((entry) => entry.buyable).map(({ id, name }) => ({ id, name })),
    });
    const nav = shopTexts[language].nav;
    const breadcrumb = buildBreadcrumbJsonLd({
      base,
      language,
      labels: { home: nav.home, collections: nav.collections },
      collection: collection && { name: collection.name, slug: collection.slug },
    });
    const documents = refined ? [] : [breadcrumb, ...(itemList ? [itemList] : [])];
    const description = collection
      ? collection.description[language].trim() || collection.description.pt.trim()
      : "";
    return {
      canonical,
      alternates,
      title: collection?.name ?? null,
      description: description || null,
      jsonLd: documents.length > 0 ? serializeJsonLd(documents) : null,
      noindex: refined,
      collectionMissing: false,
    };
  });

const marketProductIds = async (marketId: string): Promise<string[]> => {
  const ids: string[] = [];
  let total = 0;
  do {
    const result = await getShopCatalog({
      data: { marketId, limit: SITEMAP_PAGE_SIZE, offset: ids.length },
    });
    if (!result.ok || result.catalog.status !== CatalogStatus.Ok) return ids;
    total = result.catalog.total;
    const page = result.catalog.items.map((item) => item.id);
    if (page.length === 0) break;
    ids.push(...page);
  } while (ids.length < total && ids.length < SITEMAP_MAX_PRODUCTS);
  if (ids.length < total) logError("shop sitemap truncated", marketId, ids.length, total);
  return ids;
};

const marketCollectionSlugs = async (markets: PublicMarket[]): Promise<string[]> => {
  const market = defaultOpenMarket(markets);
  if (!market) return [];
  const result = await getShopListing({ data: { marketId: market.id } });
  if (!result.ok) return [];
  const { collections, items } = result.listing;
  return collections
    .filter((collection) => items.some((item) => item.collectionId === collection.id))
    .map((collection) => collection.slug);
};

export const getShopSitemapEntries = async (fallbackBase: string): Promise<string[]> => {
  try {
    const marketsResult = await getShopMarkets();
    if (!marketsResult.ok) return [];
    const markets = marketsResult.markets;
    const [lists, collectionSlugs] = await Promise.all([
      Promise.all(markets.map((market) => marketProductIds(market.id))),
      marketCollectionSlugs(markets),
    ]);
    const productIdsByMarket = Object.fromEntries(
      markets.map((market, index) => [market.id, lists[index] ?? []]),
    );
    return buildShopSitemapEntries({
      base: getSiteBase(fallbackBase),
      markets,
      productIdsByMarket,
      collectionSlugs,
    });
  } catch (error) {
    logError("shop sitemap failed", errorLabel(error));
    return [];
  }
};

const homeItemList = async (base: string): Promise<Record<string, unknown> | null> => {
  const marketsResult = await getShopMarkets();
  const market = marketsResult.ok ? defaultOpenMarket(marketsResult.markets) : null;
  if (!market) return null;
  const listingResult = await getShopListing({
    data: { marketId: market.id, featuredOnly: true },
  });
  if (!listingResult.ok) return null;
  const items = listingResult.listing.items
    .filter((item) => item.buyable)
    .slice(0, HOME_ITEM_LIST_MAX)
    .map((item) => ({ id: item.productId, name: item.title[SEO_NAME_LANGUAGE] }));
  return buildItemListJsonLd({ base, items });
};

export const getHomeJsonLd = createServerFn({ method: "GET" }).handler(
  async (): Promise<string[]> => {
    const base = getSiteBase();
    const documents: (Record<string, unknown> | null)[] = [
      buildOrganizationJsonLd({ name: BRAND_NAME, url: base, sameAs: [INSTAGRAM_URL] }),
      buildWebSiteJsonLd({ name: BRAND_NAME, url: base }),
    ];
    try {
      documents.push(await homeItemList(base));
    } catch (error) {
      logError("home json-ld failed", errorLabel(error));
    }
    return documents.flatMap((document) => (document ? [serializeJsonLd(document)] : []));
  },
);
