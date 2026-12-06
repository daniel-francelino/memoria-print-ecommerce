import type { PublicMarket } from "@/lib/site/shop/catalog-types";

const DEFAULT_MARKET_POSITION = 0;

export const defaultOpenMarket = (markets: PublicMarket[]): PublicMarket | null =>
  markets[DEFAULT_MARKET_POSITION] ?? null;

export const selectOpenMarket = (
  markets: PublicMarket[],
  country: string | null | undefined,
): PublicMarket | null =>
  markets.find((market) => market.countryCode === country) ?? defaultOpenMarket(markets);
