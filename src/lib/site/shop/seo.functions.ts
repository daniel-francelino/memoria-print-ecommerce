import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { INSTAGRAM_URL, SITE_URL } from "@/lib/shared/contact";
import type { Language } from "@/lib/shared/content/types";
import {
  DEFAULT_LANGUAGE_CODE,
  SUPPORTED_LANGUAGES,
  isSupportedLanguage,
} from "@/lib/shared/language";
import { errorLabel, logError } from "@/lib/shared/logger";
import { readProcessEnv } from "@/lib/shared/supabase/service.server";
import {
  batchEntries,
  catalogEntryOf,
  refineEntries,
  type CatalogSearch,
} from "@/lib/site/shop/catalog-search";
import {
  CatalogStatus,
  type PublicMarket,
  type ShopProduct,
  type SitemapProductSlugs,
} from "@/lib/site/shop/catalog-types";
import { readReviewAggregate } from "@/lib/site/shop/review-public.functions";
import { PRODUCT_REF_MAX } from "@/lib/site/shop/product-ref";
import { shopTexts } from "@/lib/site/shop/shop-texts";
import { defaultOpenMarket } from "@/lib/site/shop/open-market";
import {
  getShopListing,
  getShopMarkets,
  getShopProduct,
  getShopProductSlugs,
} from "@/lib/site/shop/catalog.functions";
import {
  catalogJsonLdDocuments,
  collectionCoverUrl,
  firstImageUrl,
  buildBreadcrumbJsonLd,
  buildCatalogAlternates,
  buildCollectionPageJsonLd,
  buildProductAlternates,
  BRAND_NAME,
  buildItemListJsonLd,
  buildOrganizationJsonLd,
  buildProductJsonLd,
  buildWebSiteJsonLd,
  buildShopSitemapEntries,
  isProductNoindex,
  pickProductOwner,
  OgType,
  minimalProductSeo,
  resolveBaseUrl,
  serializeJsonLd,
  shopUrl,
  type ShopSeo,
} from "@/lib/site/shop/seo";

const SITE_URL_ENV = "SITE_URL";
const IS_PROD = import.meta.env.PROD;
const HOME_ITEM_LIST_MAX = 8;
const SEO_NAME_LANGUAGE = "pt";
const SITEMAP_MAX_PRODUCTS = 5000;
const COUNTRY_PATTERN = /^[A-Z]{2}$/;
const CATALOG_SLUG_MAX = 120;
const FIRST_BATCH = 1;
const FEATURED_SEARCH: CatalogSearch = {};
const PRODUCT_DESCRIPTION_SUFFIX =
  "Print autoral da Memoria Print. Escolha o formato e leve para casa.";

const resolvedProductSchema = z.object({
  id: z.string().uuid(),
  slug: z.string().min(1).max(PRODUCT_REF_MAX),
});
type ResolvedProduct = z.infer<typeof resolvedProductSchema>;

export type CatalogSeo = ShopSeo & { collectionMissing: boolean };

type OwnedProduct = NonNullable<ShopProduct["product"]>;
type Owner = { market: PublicMarket; product: OwnedProduct; currency: string };

export const getSiteBase = (fallback: string = SITE_URL): string =>
  resolveBaseUrl(readProcessEnv(SITE_URL_ENV), IS_PROD, fallback);

const blank = (canonical: string, noindex: boolean, language: Language | null): ShopSeo => ({
  canonical,
  alternates: [],
  title: null,
  description: null,
  jsonLd: null,
  noindex,
  image: null,
  ogType: OgType.Website,
  language,
});

const OwnerLookup = { Unsellable: "unsellable", Failed: "failed" } as const;
type OwnerLookup = Owner | (typeof OwnerLookup)[keyof typeof OwnerLookup];

const loadOwner = async (
  market: PublicMarket,
  productId: string,
  locale: Language,
): Promise<OwnerLookup> => {
  const result = await getShopProduct({ data: { marketId: market.id, productId, locale } });
  if (!result.ok) return OwnerLookup.Failed;
  const { status, product, currency } = result.detail;
  if (status !== CatalogStatus.Ok || !product || !currency) return OwnerLookup.Unsellable;
  return { market, product, currency };
};

const isOwner = (lookup: OwnerLookup): lookup is Owner => typeof lookup !== "string";

const productCollection = async (
  marketId: string,
  productId: string,
): Promise<{ name: string; slug: string } | undefined> => {
  try {
    const result = await getShopListing({ data: { marketId } });
    if (!result.ok) return undefined;
    const { collections, items } = result.listing;
    const collectionId = items.find((item) => item.productId === productId)?.collectionId;
    const collection = collectionId ? collections.find((item) => item.id === collectionId) : null;
    return collection ? { name: collection.name, slug: collection.slug } : undefined;
  } catch {
    return undefined;
  }
};

const productSeo = async (
  base: string,
  markets: PublicMarket[],
  country: string | undefined,
  language: Language,
  resolved: ResolvedProduct,
): Promise<ShopSeo> => {
  const { id, slug } = resolved;
  const canonical = shopUrl(base, { language, productSlug: slug });
  const loaded = await Promise.all(markets.map((market) => loadOwner(market, id, language)));
  const owners = loaded.filter(isOwner);
  const chosen = pickProductOwner(owners, defaultOpenMarket(markets)?.id ?? null, country);
  if (!chosen) {
    const failed = loaded.includes(OwnerLookup.Failed);
    return failed ? minimalProductSeo(base, language, slug) : blank(canonical, true, language);
  }
  const { product, currency } = chosen;
  const slugs = { ...product.slugs, pt: product.slugs.pt ?? product.slug };
  const rating = await readReviewAggregate(id);
  const productDocument = buildProductJsonLd({
    base,
    language,
    currency,
    rating,
    product: { ...product, slugs },
  });
  const nav = shopTexts[language].nav;
  const breadcrumb = buildBreadcrumbJsonLd({
    base,
    language,
    labels: { home: nav.home, collections: nav.collections },
    collection: await productCollection(chosen.market.id, id),
    product: { name: product.name, slug },
  });
  const jsonLd = productDocument ? [productDocument, breadcrumb] : null;
  return {
    canonical,
    alternates: buildProductAlternates(base, slugs),
    title: product.name,
    description: product.description || `${product.name}. ${PRODUCT_DESCRIPTION_SUFFIX}`,
    jsonLd: jsonLd ? serializeJsonLd(jsonLd) : null,
    noindex: isProductNoindex(language),
    image: firstImageUrl(base, product.images),
    ogType: OgType.Product,
    language,
  };
};

export const getShopSeo = createServerFn({ method: "GET" })
  .validator(
    z.object({
      country: z.string().regex(COUNTRY_PATTERN).optional(),
      language: z.enum(SUPPORTED_LANGUAGES).default(DEFAULT_LANGUAGE_CODE),
      product: resolvedProductSchema,
    }),
  )
  .handler(async ({ data }): Promise<ShopSeo> => {
    const base = getSiteBase();
    const marketsResult = await getShopMarkets();
    if (!marketsResult.ok) {
      logError("shop seo: markets unavailable");
      return minimalProductSeo(base, data.language, data.product.slug);
    }
    return productSeo(base, marketsResult.markets, data.country, data.language, data.product);
  });

export const getCatalogSeo = createServerFn({ method: "GET" })
  .validator(
    z.object({
      language: z.custom<Language>(
        (value) => typeof value === "string" && isSupportedLanguage(value),
      ),
      slug: z.string().min(1).max(CATALOG_SLUG_MAX).optional(),
      refined: z.boolean(),
    }),
  )
  .handler(async ({ data }): Promise<CatalogSeo> => {
    const { language, slug, refined } = data;
    const base = getSiteBase();
    const canonical = shopUrl(base, { language, collectionSlug: slug });
    const alternates = buildCatalogAlternates(base, slug);
    const unlisted = { ...blank(canonical, true, language), alternates, collectionMissing: false };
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
    const visible = batchEntries(refineEntries(entries, FEATURED_SEARCH), FIRST_BATCH);
    const slugs = await slugsOf(market.id);
    const listedItems = visible.flatMap((entry) => {
      const entrySlugs = entry.buyable ? slugs[entry.id] : undefined;
      return entrySlugs ? [{ slugs: entrySlugs, name: entry.name }] : [];
    });
    const nav = shopTexts[language].nav;
    const breadcrumb = buildBreadcrumbJsonLd({
      base,
      language,
      labels: { home: nav.home, collections: nav.collections },
      collection: collection && { name: collection.name, slug: collection.slug },
    });
    const collectionPage = buildCollectionPageJsonLd({
      base,
      language,
      collectionSlug: collection?.slug,
      name: collection?.name ?? nav.collections,
      items: listedItems,
    });
    const documents = catalogJsonLdDocuments(refined, breadcrumb, collectionPage);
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
      image: collectionCoverUrl(base, items, collection?.id),
      ogType: OgType.Website,
      language,
      collectionMissing: false,
    };
  });

const slugsOf = async (marketId: string): Promise<Record<string, SitemapProductSlugs>> => {
  const result = await getShopProductSlugs({ data: { marketId } });
  return result.ok ? result.products : {};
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
      Promise.all(markets.map((market) => slugsOf(market.id))),
      marketCollectionSlugs(markets),
    ]);
    const productsByMarket = Object.fromEntries(
      markets.map((market, index) => {
        const sellable = Object.values(lists[index] ?? {}).filter(
          (slugs) => slugs.sellable !== false,
        );
        if (sellable.length > SITEMAP_MAX_PRODUCTS) {
          logError("shop sitemap truncated", `${market.id}:${sellable.length}`);
        }
        return [market.id, sellable.slice(0, SITEMAP_MAX_PRODUCTS)];
      }),
    );
    return buildShopSitemapEntries({
      base: getSiteBase(fallbackBase),
      markets,
      productsByMarket,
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
  const slugs = await slugsOf(market.id);
  const items = listingResult.listing.items
    .filter((item) => item.buyable)
    .slice(0, HOME_ITEM_LIST_MAX)
    .flatMap((item) => {
      const itemSlugs = slugs[item.productId];
      return itemSlugs ? [{ slugs: itemSlugs, name: item.title[SEO_NAME_LANGUAGE] }] : [];
    });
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
