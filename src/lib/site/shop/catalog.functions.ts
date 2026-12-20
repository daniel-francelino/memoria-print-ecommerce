import { createServerFn } from "@tanstack/react-start";
import { DEFAULT_LANGUAGE_CODE } from "@/lib/shared/language";
import { fail, parseOutput, type Result } from "@/lib/shared/server-utils";
import { getSupabaseAnonClient } from "@/lib/shared/supabase/anon";
import { clientIp } from "@/lib/site/shop/cart-cookie";
import {
  catalogPageSchema,
  CATALOG_MAX_LIMIT,
  CatalogStatus,
  catalogRequestSchema,
  listingRequestSchema,
  productRequestSchema,
  productSlugRowsSchema,
  productSlugsRequestSchema,
  publicCurrenciesSchema,
  publicMarketsSchema,
  shopProductSchema,
  type CatalogItem,
  type CatalogPage,
  type ProductSlugs,
  type PublicCurrency,
  type PublicMarket,
  type ShopListing,
  type ShopProduct,
  type SitemapProductSlugs,
} from "@/lib/site/shop/catalog-types";
import { readCached } from "@/lib/site/public/published-read";
import { gateCatalogPage, gateShopProduct } from "@/lib/site/shop/previous-price";
import { hashIp } from "@/lib/site/shop/ip-hash";
import { allowed } from "@/lib/site/shop/rate-limit";
import { translatedLanguagesOf } from "@/lib/site/shop/product-description";
import { buildListing, withCatalogImages, withProductImages } from "@/lib/site/shop/showcase-join";

export const UNAVAILABLE_MESSAGE = "Indisponível de momento. Tente novamente mais tarde.";
const CACHE_TTL_MS = 30_000;
const CACHE_MAX_ENTRIES = 200;

const TOO_MANY_MESSAGE = "Muitas tentativas. Aguarde um instante e tente de novo.";
const MINUTE = "1 minute";
const CATALOG_READ_PER_IP = 120;
const UNKNOWN_IP_BUCKET = "unknown";

const cache = new Map<string, { at: number; value: unknown }>();

const tooMany = { ok: false, code: "unavailable", message: TOO_MANY_MESSAGE } as const;

const publishedSite = async () => {
  const read = await readCached();
  return read.kind === "ok" ? read.site : null;
};

const withinLimit = async (): Promise<boolean> => {
  const ip = clientIp();
  const ipHash = (ip ? await hashIp(ip) : null) ?? UNKNOWN_IP_BUCKET;
  return allowed(`catalog:read:${ipHash}`, CATALOG_READ_PER_IP, MINUTE);
};

const readThrough = async <R extends { ok: boolean }>(
  key: string,
  load: () => Promise<R>,
): Promise<R | typeof tooMany> => {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.value as R;
  if (!(await withinLimit())) return tooMany;
  const value = await load();
  if (!value.ok) return value;
  if (cache.size >= CACHE_MAX_ENTRIES) cache.delete(cache.keys().next().value as string);
  cache.set(key, { at: Date.now(), value });
  return value;
};

export const getShopMarkets = createServerFn({ method: "GET" }).handler(
  (): Promise<Result<{ markets: PublicMarket[] }>> =>
    readThrough("markets", async () => {
      const { data, error } = await getSupabaseAnonClient().rpc("shop_markets_public");
      if (error) return fail(error, UNAVAILABLE_MESSAGE);
      const parsed = parseOutput(publicMarketsSchema, data, UNAVAILABLE_MESSAGE);
      return parsed.ok ? { ok: true, markets: parsed.value } : parsed;
    }),
);

export const getShopCurrencies = createServerFn({ method: "GET" }).handler(
  (): Promise<Result<{ currencies: PublicCurrency[] }>> =>
    readThrough("currencies", async () => {
      const { data, error } = await getSupabaseAnonClient().rpc("shop_currencies_public");
      if (error) return fail(error, UNAVAILABLE_MESSAGE);
      const parsed = parseOutput(publicCurrenciesSchema, data, UNAVAILABLE_MESSAGE);
      return parsed.ok ? { ok: true, currencies: parsed.value } : parsed;
    }),
);

export const getShopCatalog = createServerFn({ method: "GET" })
  .validator(catalogRequestSchema)
  .handler(({ data }): Promise<Result<{ catalog: CatalogPage }>> => {
    const search = data.search?.trim() || null;
    return readThrough(
      JSON.stringify([
        "catalog",
        data.marketId,
        data.currency ?? null,
        search?.toLowerCase(),
        data.limit,
        data.offset,
        data.locale,
      ]),
      async () => {
        const { data: raw, error } = await getSupabaseAnonClient().rpc("shop_catalog", {
          p_market: data.marketId,
          p_search: search,
          p_limit: data.limit,
          p_offset: data.offset,
          p_currency: data.currency ?? null,
          p_locale: data.locale,
        });
        if (error) return fail(error, UNAVAILABLE_MESSAGE);
        const parsed = parseOutput(catalogPageSchema, raw, UNAVAILABLE_MESSAGE);
        return parsed.ok
          ? {
              ok: true,
              catalog: withCatalogImages(gateCatalogPage(parsed.value), await publishedSite()),
            }
          : parsed;
      },
    );
  });

export const getShopProduct = createServerFn({ method: "GET" })
  .validator(productRequestSchema)
  .handler(({ data }): Promise<Result<{ detail: ShopProduct }>> =>
    readThrough(
      JSON.stringify([
        "product",
        data.marketId,
        data.currency ?? null,
        data.productId,
        data.locale,
      ]),
      async () => {
        const { data: raw, error } = await getSupabaseAnonClient().rpc("shop_product", {
          p_market: data.marketId,
          p_product: data.productId,
          p_currency: data.currency ?? null,
          p_locale: data.locale,
        });
        if (error) return fail(error, UNAVAILABLE_MESSAGE);
        const parsed = parseOutput(shopProductSchema, raw, UNAVAILABLE_MESSAGE);
        return parsed.ok
          ? {
              ok: true,
              detail: withProductImages(
                gateShopProduct(parsed.value),
                await publishedSite(),
                data.productId,
                data.locale,
              ),
            }
          : parsed;
      },
    ),
  );

export const getShopProductSlugs = createServerFn({ method: "GET" })
  .validator(productSlugsRequestSchema)
  .handler(({ data }): Promise<Result<{ products: Record<string, SitemapProductSlugs> }>> =>
    readThrough(JSON.stringify(["product-slugs", data.marketId]), async () => {
      const { data: raw, error } = await getSupabaseAnonClient().rpc("shop_product_slugs", {
        p_market: data.marketId,
      });
      if (error) return fail(error, UNAVAILABLE_MESSAGE);
      const parsed = parseOutput(productSlugRowsSchema, raw, UNAVAILABLE_MESSAGE);
      if (!parsed.ok) return parsed;
      const grouped = new Map<string, ProductSlugs>();
      const sellable = new Map<string, boolean>();
      for (const row of parsed.value) {
        grouped.set(row.product_id, { ...grouped.get(row.product_id), [row.locale]: row.slug });
        if (row.sellable !== undefined) {
          sellable.set(row.product_id, (sellable.get(row.product_id) ?? true) && row.sellable);
        }
      }
      const published = new Map(
        ((await publishedSite())?.showcase.products ?? []).map((product) => [product.id, product]),
      );
      const products: Record<string, SitemapProductSlugs> = {};
      for (const [id, slugs] of grouped) {
        if (!slugs.pt) continue;
        const flag = sellable.get(id);
        const item = published.get(id);
        const translated = item ? translatedLanguagesOf(item.title, item.description) : [];
        products[id] =
          flag === undefined
            ? { ...slugs, pt: slugs.pt, translated }
            : { ...slugs, pt: slugs.pt, sellable: flag, translated };
      }
      return { ok: true, products };
    }),
  );

const LISTING_MAX_PAGES = 10;

const openCatalog = async (
  marketId: string,
  requested: string | null,
): Promise<{ currency: string; items: CatalogItem[] } | null> => {
  const items: CatalogItem[] = [];
  let currency: string | null = null;
  for (let page = 0; page < LISTING_MAX_PAGES; page += 1) {
    const { data: raw, error } = await getSupabaseAnonClient().rpc("shop_catalog", {
      p_market: marketId,
      p_search: null,
      p_limit: CATALOG_MAX_LIMIT,
      p_offset: page * CATALOG_MAX_LIMIT,
      p_currency: requested,
      p_locale: DEFAULT_LANGUAGE_CODE,
    });
    if (error) return null;
    const parsed = parseOutput(catalogPageSchema, raw, UNAVAILABLE_MESSAGE);
    if (!parsed.ok || parsed.value.status !== CatalogStatus.Ok || !parsed.value.currency) {
      return null;
    }
    currency = parsed.value.currency;
    items.push(...gateCatalogPage(parsed.value).items);
    if (items.length >= parsed.value.total || parsed.value.items.length === 0) break;
  }
  return currency ? { currency, items } : null;
};

export const getShopListing = createServerFn({ method: "GET" })
  .validator(listingRequestSchema)
  .handler(async ({ data }): Promise<Result<{ listing: ShopListing }>> => {
    const site = await publishedSite();
    if (!site) return fail({ message: UNAVAILABLE_MESSAGE }, UNAVAILABLE_MESSAGE);
    const { marketId } = data;
    if (!marketId) return { ok: true, listing: buildListing(site, data, null) };
    const catalog = await readThrough(
      JSON.stringify(["open-catalog", marketId, data.currency ?? null]),
      async () => {
        const value = await openCatalog(marketId, data.currency ?? null);
        return value ? { ok: true as const, value } : fail({ message: UNAVAILABLE_MESSAGE });
      },
    );
    return {
      ok: true,
      listing: buildListing(site, data, catalog.ok ? catalog.value : null),
    };
  });
