import { queryOptions, type QueryClient } from "@tanstack/react-query";
import type { ComponentType } from "@/lib/shared/content/blocks";
import { errorLabel, logError } from "@/lib/shared/logger";
import { QueryKey } from "@/lib/shared/query-keys";
import { CATALOG_DEFAULT_LIMIT, type ListingRequest } from "@/lib/site/shop/catalog-types";
import {
  getShopCatalog,
  getShopListing,
  getShopMarkets,
  getShopProduct,
} from "@/lib/site/shop/catalog.functions";

export const shopMarketsQuery = queryOptions({
  queryKey: [QueryKey.ShopMarkets],
  queryFn: async () => {
    const result = await getShopMarkets();
    if (!result.ok) throw new Error(result.message);
    return result.markets;
  },
});

export const shopCatalogQuery = (marketId: string, page: number) =>
  queryOptions({
    queryKey: [QueryKey.ShopCatalog, marketId, page],
    queryFn: async () => {
      const result = await getShopCatalog({
        data: {
          marketId,
          limit: CATALOG_DEFAULT_LIMIT,
          offset: (page - 1) * CATALOG_DEFAULT_LIMIT,
        },
      });
      if (!result.ok) throw new Error(result.message);
      return result.catalog;
    },
  });

export const shopProductQuery = (marketId: string, productId: string) =>
  queryOptions({
    queryKey: [QueryKey.ShopProduct, marketId, productId],
    queryFn: async () => {
      const result = await getShopProduct({ data: { marketId, productId } });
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
  if (!country) return null;
  const markets = await queryClient.ensureQueryData(shopMarketsQuery);
  return markets.find((item) => item.countryCode === country) ?? null;
};

export const prefetchCatalog = async (
  queryClient: QueryClient,
  country: string | undefined,
  page: number,
): Promise<void> => {
  try {
    const market = await marketOf(queryClient, country);
    if (market) await queryClient.ensureQueryData(shopCatalogQuery(market.id, page));
  } catch (error) {
    logError("shop catalog prefetch failed", errorLabel(error));
  }
};

export const prefetchProduct = async (
  queryClient: QueryClient,
  country: string | undefined,
  productId: string,
): Promise<void> => {
  try {
    const market = await marketOf(queryClient, country);
    if (market) await queryClient.ensureQueryData(shopProductQuery(market.id, productId));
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
} as const satisfies Record<string, ComponentType>;

const requestOf = (block: {
  component: string;
  content: Record<string, unknown>;
}): Omit<ListingRequest, "marketId"> | null => {
  if (block.component === StorefrontBlock.CollectionGrid) return {};
  if (block.component !== StorefrontBlock.ProductRow) return null;
  const ids = block.content["products"];
  const productIds = Array.isArray(ids)
    ? ids.filter((id): id is string => typeof id === "string")
    : [];
  return productIds.length > 0 ? { productIds } : { featuredOnly: true };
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
    const market = (await queryClient.ensureQueryData(shopMarketsQuery))[0];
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
