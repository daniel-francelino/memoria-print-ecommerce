import { useQuery } from "@tanstack/react-query";
import { QueryKey } from "@/lib/shared/query-keys";
import { shippingStateOf } from "@/lib/site/shop/checkout-shipping";
import { getShippingQuote } from "@/lib/site/shop/shipping-quote.functions";

const SHIPPING_STALE_MS = 30_000;

export function useShippingOptions({
  country,
  postalCode,
  enabled = true,
}: {
  country: string;
  postalCode?: string | undefined;
  enabled?: boolean;
}) {
  const query = useQuery({
    queryKey: [QueryKey.ShopShippingQuote, country.toUpperCase(), postalCode ?? null],
    enabled,
    staleTime: SHIPPING_STALE_MS,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const result = await getShippingQuote({
        data: { country, ...(postalCode ? { postalCode } : {}) },
      });
      if (!result.ok) throw new Error(result.message);
      return result.quote;
    },
  });
  return { state: shippingStateOf(enabled, query), refetch: () => void query.refetch() };
}
