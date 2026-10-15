import { useQuery } from "@tanstack/react-query";

import { listMovements } from "@/lib/erp/stock/stock.functions";
import { ALL } from "@/lib/shared/enums";

/**
 * Whether an item ever had a movement: the unit is locked after the first one and the item can
 * no longer be deleted. Assumed `true` until known (the safe answer).
 */
export function useStockHasMovements(itemId: string) {
  const { data } = useQuery({
    queryKey: ["stock", "has-movements", itemId],
    queryFn: () => listMovements({ data: { itemId, page: 1, pageSize: 1, kind: ALL } }),
  });
  return data?.ok ? data.total > 0 : true;
}
