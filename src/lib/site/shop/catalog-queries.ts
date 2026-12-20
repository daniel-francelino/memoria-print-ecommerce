import { queryOptions, type QueryClient } from "@tanstack/react-query";
import type { ComponentType } from "@/lib/shared/content/blocks";
import { DEFAULT_LANGUAGE_CODE, type Language } from "@/lib/shared/language";
import { errorLabel, logError } from "@/lib/shared/logger";
import { QueryKey } from "@/lib/shared/query-keys";
import {
  CATALOG_DEFAULT_LIMIT,
  type ListingRequest,
  type ShopListing,
} from "@/lib/site/shop/catalog-types";
import {
  getShopCatalog,
  getShopCurrencies,
  getShopListing,
  getShopMarkets,
  getShopProduct,
} from "@/lib/site/shop/catalog.functions";
import { defaultOpenMarket } from "@/lib/site/shop/open-market";

export const shopCurrenciesQuery = queryOptions({
  queryKey: [QueryKey.ShopCurrencies],
  queryFn: async () => {
    const result = await getShopCurrencies();
    if (!result.ok) throw new Error(result.message);
    return result.currencies;
  },
});

export const shopMarketsQuery = queryOptions({
  queryKey: [QueryKey.ShopMarkets],
  queryFn: async () => {
    const result = await getShopMarkets();
    if (!result.ok) throw new Error(result.message);
    return result.markets;
  },
});

export const shopCatalogQuery = (
  marketId: string,
  page: number,
  currency: string | null = null,
  locale: Language = DEFAULT_LANGUAGE_CODE,
) =>
  queryOptions({
    queryKey: [QueryKey.ShopCatalog, marketId, page, currency, locale],
    queryFn: async () => {
      const result = await getShopCatalog({
        data: {
          marketId,
          currency,
          limit: CATALOG_DEFAULT_LIMIT,
          offset: (page - 1) * CATALOG_DEFAULT_LIMIT,
          locale,
        },
      });
      if (!result.ok) throw new Error(result.message);
      return result.catalog;
    },
  });

export const shopProductQuery = (
  marketId: string,
  productId: string,
  currency: string | null = null,
  locale: Language = DEFAULT_LANGUAGE_CODE,
) =>
  queryOptions({
    queryKey: [QueryKey.ShopProduct, marketId, productId, currency, locale],
    queryFn: async () => {
      const result = await getShopProduct({ data: { marketId, productId, currency, locale } });
      if (!result.ok) throw new Error(result.message);
      return result.detail;
    },
  });

export const prefetchMarkets = async (queryClient: QueryClient): Promise<void> => {
  try {
    await queryClient.ensureQueryData(shopMarketsQuery);
  } catch (error) {
    logError("shop markets prefetch failed", errorLabel(error));
  }
};

const marketOf = async (queryClient: QueryClient, country: string | undefined) => {
  const markets = await queryClient.ensureQueryData(shopMarketsQuery);
  if (!country) return defaultOpenMarket(markets);
  return markets.find((item) => item.countryCode === country) ?? null;
};

export const prefetchProduct = async (
  queryClient: QueryClient,
  country: string | undefined,
  productId: string,
  locale: Language = DEFAULT_LANGUAGE_CODE,
): Promise<void> => {
  try {
    const market = await marketOf(queryClient, country);
    if (market) {
      await queryClient.ensureQueryData(shopProductQuery(market.id, productId, null, locale));
    }
  } catch (error) {
    logError("shop product prefetch failed", errorLabel(error));
  }
};

export const shopListingQuery = (request: ListingRequest) =>
  queryOptions({
    queryKey: [QueryKey.ShopListing, request],
    queryFn: async () => {
      const result = await getShopListing({ data: request });
      if (!result.ok) throw new Error(result.message);
      return result.listing;
    },
  });

const StorefrontBlock = {
  ProductRow: "productRow",
  CollectionGrid: "collectionGrid",
  Collections: "collections",
} as const satisfies Record<string, ComponentType>;

const requestOf = (block: {
  component: string;
  content: Record<string, unknown>;
}): Omit<ListingRequest, "marketId"> | null => {
  if (block.component === StorefrontBlock.CollectionGrid) return {};
  const isCollections = block.component === StorefrontBlock.Collections;
  if (block.component !== StorefrontBlock.ProductRow && !isCollections) return null;
  const ids = block.content[isCollections ? "featured" : "products"];
  const productIds = Array.isArray(ids)
    ? ids.filter((id): id is string => typeof id === "string")
    : [];
  if (productIds.length > 0) return { productIds };
  return isCollections ? {} : { featuredOnly: true };
};

export const prefetchStorefrontBlocks = async (
  queryClient: QueryClient,
  blocks: { component: string; content: Record<string, unknown> }[],
): Promise<void> => {
  const requests = blocks.flatMap((block) => {
    const request = requestOf(block);
    return request ? [request] : [];
  });
  if (requests.length === 0) return;
  try {
    const market = defaultOpenMarket(await queryClient.ensureQueryData(shopMarketsQuery));
    if (!market) return;
    await Promise.all(
      requests.map((request) =>
        queryClient.ensureQueryData(shopListingQuery({ ...request, marketId: market.id })),
      ),
    );
  } catch (error) {
    logError("storefront blocks prefetch failed", errorLabel(error));
  }
};

export const prefetchOpenListing = async (
  queryClient: QueryClient,
  request: Omit<ListingRequest, "marketId">,
): Promise<ShopListing | null> => {
  try {
    const market = defaultOpenMarket(await queryClient.ensureQueryData(shopMarketsQuery));
    if (!market) return null;
    return await queryClient.ensureQueryData(shopListingQuery({ ...request, marketId: market.id }));
  } catch (error) {
    logError("catalog listing prefetch failed", errorLabel(error));
    return null;
  }
};
