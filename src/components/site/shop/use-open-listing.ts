import { useQuery } from "@tanstack/react-query";
import { useShopMarkets } from "@/components/site/shop/use-shop-markets";
import { shopListingQuery } from "@/lib/site/shop/catalog-queries";
import type { ListingRequest, ShopListing } from "@/lib/site/shop/catalog-types";

export type OpenListing = {
  listing: ShopListing;
  marketId: string;
  country: string;
  currency: string;
};

export const useOpenListing = (request: Omit<ListingRequest, "marketId">): OpenListing | null => {
  const market = useShopMarkets().data?.[0] ?? null;
  const query = useQuery({
    ...shopListingQuery({ ...request, marketId: market?.id ?? "" }),
    enabled: Boolean(market),
  });
  if (!market || !query.data) return null;
  return {
    listing: query.data,
    marketId: market.id,
    country: market.countryCode,
    currency: query.data.currency ?? market.currency,
  };
};
