import { useQuery } from "@tanstack/react-query";
import { useSelectedCurrency } from "@/components/site/shop/use-selected-currency";
import { useSelectedMarket } from "@/components/site/shop/use-selected-market";
import { shopListingQuery } from "@/lib/site/shop/catalog-queries";
import type { ListingRequest, ShopListing } from "@/lib/site/shop/catalog-types";

export type OpenListing = {
  listing: ShopListing;
  marketId: string;
  country: string;
  currency: string;
};

export type OpenListingState = {
  open: OpenListing | null;
  pending: boolean;
  failed: boolean;
  retry: () => void;
};

export const useOpenListingState = (
  request: Omit<ListingRequest, "marketId">,
): OpenListingState => {
  const { markets, market } = useSelectedMarket();
  const { requestCurrency } = useSelectedCurrency();
  const query = useQuery({
    ...shopListingQuery({
      ...request,
      marketId: market?.id ?? "",
      ...(requestCurrency ? { currency: requestCurrency } : {}),
    }),
    enabled: Boolean(market),
  });
  const retry = () => {
    if (markets.isError) void markets.refetch();
    if (query.isError) void query.refetch();
  };
  if (!market || !query.data)
    return {
      open: null,
      pending: markets.isPending || (Boolean(market) && query.isPending),
      failed: markets.isError || query.isError || Boolean(markets.data && !market),
      retry,
    };
  return {
    open: {
      listing: query.data,
      marketId: market.id,
      country: market.countryCode,
      currency: query.data.currency ?? market.currency,
    },
    pending: false,
    failed: false,
    retry,
  };
};

export const useOpenListing = (request: Omit<ListingRequest, "marketId">): OpenListing | null =>
  useOpenListingState(request).open;
