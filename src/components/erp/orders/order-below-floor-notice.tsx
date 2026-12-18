import { useQuery } from "@tanstack/react-query";
import { TriangleAlert } from "lucide-react";
import { getOrderBelowFloor } from "@/lib/erp/orders/below-floor.functions";
import { Action, can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { QueryKey } from "@/lib/shared/query-keys";

const NOTICE =
  "Pedido vendido abaixo da margem mínima: o frete cotado deixou a margem por baixo do piso. Revise o custo antes de produzir.";

export function OrderBelowFloorNotice({ orderId }: { orderId: string }) {
  const auth = useAuth();
  const enabled = can(auth, Action.Costs.View);
  const flag = useQuery({
    queryKey: [QueryKey.OrderBelowFloor, orderId],
    queryFn: () => getOrderBelowFloor({ data: { orderId } }),
    enabled,
  });
  if (!flag.data?.ok || !flag.data.belowFloor) return null;
  return (
    <p role="status" className="flex items-start gap-2 text-sm text-destructive">
      <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      {NOTICE}
    </p>
  );
}
