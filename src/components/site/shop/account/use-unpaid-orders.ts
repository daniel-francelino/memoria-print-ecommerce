import { useQuery } from "@tanstack/react-query";
import { QueryKey } from "@/lib/shared/query-keys";
import { listUnpaidOrders } from "@/lib/site/shop/account/unpaid-orders.functions";
import { UNPAID_ORDERS_PAGE_MAX } from "@/lib/site/shop/account/unpaid-orders-types";

const LOAD_FAILED = "account_unpaid_orders_load_failed";

export const useUnpaidOrders = (enabled = true) =>
  useQuery({
    queryKey: [QueryKey.AccountUnpaidOrders],
    enabled,
    queryFn: async () => {
      const result = await listUnpaidOrders({ data: { limit: UNPAID_ORDERS_PAGE_MAX } });
      if (!result.ok) throw new Error(LOAD_FAILED);
      return result.items;
    },
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
