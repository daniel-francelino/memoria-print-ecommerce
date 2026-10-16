import { useQuery } from "@tanstack/react-query";
import { listMovements } from "@/lib/erp/stock/stock.functions";
import { ALL } from "@/lib/shared/enums";
import { QueryKey } from "@/lib/shared/query-keys";

export function useStockHasMovements(itemId: string) {
  const { data } = useQuery({
    queryKey: [QueryKey.Stock, "has-movements", itemId],
    queryFn: () => listMovements({ data: { itemId, page: 1, pageSize: 1, kind: ALL } }),
  });
  return data?.ok ? data.total > 0 : true;
}
