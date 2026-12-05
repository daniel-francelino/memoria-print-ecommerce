import { useQuery } from "@tanstack/react-query";
import { QueryKey } from "@/lib/shared/query-keys";
import { listAccountCustomOrders } from "@/lib/site/shop/account/account-custom-orders.functions";

const LOAD_FAILED = "account_custom_orders_load_failed";

export const useCustomOrders = () =>
  useQuery({
    queryKey: [QueryKey.AccountCustomOrders],
    queryFn: async () => {
      const result = await listAccountCustomOrders();
      if (!result.ok) throw new Error(LOAD_FAILED);
      return result.items;
    },
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
