import { useQueries, useQuery } from "@tanstack/react-query";
import { useSelectedMarket } from "@/components/site/shop/use-selected-market";
import { useSelectedCurrency } from "@/components/site/shop/use-selected-currency";
import { useShopMarkets } from "@/components/site/shop/use-shop-markets";
import { shopCatalogQuery } from "@/lib/site/shop/catalog-queries";
import { CATALOG_DEFAULT_LIMIT, CatalogStatus } from "@/lib/site/shop/catalog-types";

export type ShopOffer = { country: string; productIds: ReadonlySet<string> };

export const useShopOpen = (): boolean => (useShopMarkets().data?.length ?? 0) > 0;

export const useShopOffer = (): ShopOffer | null => {
  const { market } = useSelectedMarket();
  const { requestCurrency } = useSelectedCurrency();
  const marketId = market?.id ?? "";
  const first = useQuery({
    ...shopCatalogQuery(marketId, 1, requestCurrency),
    enabled: Boolean(market),
  });
  const extraPages = Math.max(Math.ceil((first.data?.total ?? 0) / CATALOG_DEFAULT_LIMIT) - 1, 0);
  const rest = useQueries({
    queries: Array.from({ length: extraPages }, (_, index) => ({
      ...shopCatalogQuery(marketId, index + 2, requestCurrency),
      enabled: Boolean(market),
    })),
  });
  if (!market || first.data?.status !== CatalogStatus.Ok) return null;
  const productIds = new Set(
    [first.data, ...rest.map((page) => page.data)].flatMap(
      (page) => page?.items.map((item) => item.id) ?? [],
    ),
  );
  return productIds.size > 0 ? { country: market.countryCode, productIds } : null;
};
