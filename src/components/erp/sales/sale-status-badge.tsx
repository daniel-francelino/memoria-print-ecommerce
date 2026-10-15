import { Ban, CircleCheck } from "lucide-react";

import { Badge } from "@/components/shared/ui/badge";
import { saleStatusLabels, SaleStatus } from "@/lib/erp/sales/types";

/** Confirmed sales get the green badge; voided ones the red one. */
export function SaleStatusBadge({ status }: { status: SaleStatus }) {
  const Icon = status === SaleStatus.Confirmed ? CircleCheck : Ban;
  return (
    <Badge
      variant="outline"
      className={
        status === SaleStatus.Confirmed
          ? "gap-1.5 border-cacto/40 bg-cacto/10 text-cacto"
          : "gap-1.5 border-terracota/40 bg-terracota/10 text-terracota-escura"
      }
    >
      <Icon className="size-3" aria-hidden="true" />
      {saleStatusLabels[status]}
    </Badge>
  );
}
