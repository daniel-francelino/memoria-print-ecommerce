import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { QueryKey } from "@/lib/shared/query-keys";
import {
  shippingStateOf,
  ShippingOptionsKind,
  type ShippingAddress,
  type ShippingOptionsState,
} from "@/lib/site/shop/checkout-shipping";
import { getShippingQuote } from "@/lib/site/shop/shipping-quote.functions";

const SHIPPING_STALE_MS = 30_000;
const ADDRESS_DEBOUNCE_MS = 600;

const useDebounced = <T>(value: T, delay: number): T => {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
};

export function useShippingOptions({
  address,
  enabled = true,
}: {
  address: ShippingAddress | null;
  enabled?: boolean;
}) {
  const key = address ? JSON.stringify(address) : null;
  const settled = useDebounced(key, ADDRESS_DEBOUNCE_MS);
  const target: ShippingAddress | null = settled ? JSON.parse(settled) : null;
  const query = useQuery({
    queryKey: [QueryKey.ShopShippingQuote, settled],
    enabled: enabled && target !== null,
    staleTime: SHIPPING_STALE_MS,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      if (!target) throw new Error("address_required");
      const result = await getShippingQuote({ data: target });
      if (!result.ok) throw new Error(result.message);
      return result.quote;
    },
  });
  const waiting = key !== null && key !== settled;
  const quoted = shippingStateOf({ enabled, hasAddress: key !== null && target !== null }, query);
  const state: ShippingOptionsState =
    waiting && quoted.kind !== ShippingOptionsKind.Off
      ? { kind: ShippingOptionsKind.Loading }
      : quoted;
  return { state, refetch: () => void query.refetch() };
}
