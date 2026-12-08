import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useRef } from "react";
import { storeViewRefetchInterval } from "@/lib/erp/catalog/gelato-store-view";
import { getStoreProductView } from "@/lib/erp/pod/store.functions";
import { QueryKey } from "@/lib/shared/query-keys";

export function useStoreProductView(productId: string, enabled: boolean) {
  const queryClient = useQueryClient();
  const pollStart = useRef<number | null>(null);

  const query = useQuery({
    queryKey: [QueryKey.PodStoreProduct, productId],
    queryFn: () => getStoreProductView({ data: { productId } }),
    enabled,
    refetchInterval: (current) => {
      const result = current.state.data;
      const rows = result?.ok ? result.products : [];
      const now = Date.now();
      if (storeViewRefetchInterval(rows, 0, now) === false) {
        pollStart.current = null;
        return false;
      }
      if (pollStart.current === null) pollStart.current = now;
      return storeViewRefetchInterval(rows, now - pollStart.current, now);
    },
  });

  const refresh = useCallback(async () => {
    pollStart.current = null;
    await queryClient.invalidateQueries({ queryKey: [QueryKey.PodStoreProduct, productId] });
    await queryClient.invalidateQueries({ queryKey: [QueryKey.PodLinks] });
  }, [productId, queryClient]);

  return { query, refresh };
}
