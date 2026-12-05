import { useQuery } from "@tanstack/react-query";
import { shopMarketsQuery } from "@/lib/site/shop/catalog-queries";

export const useShopMarkets = () => useQuery(shopMarketsQuery);
