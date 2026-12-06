import { useSyncExternalStore } from "react";
import { useShopMarkets } from "@/components/site/shop/use-shop-markets";
import {
  readCountry,
  readServerCountry,
  rememberCountry,
  subscribeCountry,
} from "@/lib/site/shop/market-store";
import { selectOpenMarket } from "@/lib/site/shop/open-market";

export const useSelectedMarket = () => {
  const markets = useShopMarkets();
  const country = useSyncExternalStore(subscribeCountry, readCountry, readServerCountry);
  const market = markets.data ? selectOpenMarket(markets.data, country) : null;
  return { markets, market, select: rememberCountry } as const;
};
