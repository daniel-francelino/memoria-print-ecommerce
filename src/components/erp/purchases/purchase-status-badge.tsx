import {
  Ban,
  CircleCheck,
  CircleDashed,
  PackageCheck,
  PencilLine,
  Truck,
  type LucideIcon,
} from "lucide-react";

import { Badge } from "@/components/shared/ui/badge";
import { purchaseStateLabels, PurchaseState } from "@/lib/erp/purchases/types";

const styles: Record<PurchaseState, { icon: LucideIcon; className: string }> = {
  [PurchaseState.Draft]: {
    icon: PencilLine,
    className: "border-border bg-muted text-muted-foreground",
  },
  [PurchaseState.Ordered]: { icon: Truck, className: "border-azul/40 bg-azul/10 text-azul" },
  [PurchaseState.Partial]: {
    icon: PackageCheck,
    className: "border-amarelo/50 bg-amarelo/10 text-foreground",
  },
  [PurchaseState.Received]: {
    icon: CircleCheck,
    className: "border-cacto/40 bg-cacto/10 text-cacto",
  },
  [PurchaseState.Cancelled]: {
    icon: Ban,
    className: "border-terracota/40 bg-terracota/10 text-terracota-escura",
  },
};

/** The state of a purchase, plus a late marker when the arrival date has passed. */
export function PurchaseStatusBadge({
  state,
  overdue = false,
}: {
  state: PurchaseState;
  overdue?: boolean;
}) {
  const { icon: Icon, className } = styles[state];
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <Badge variant="outline" className={`gap-1.5 ${className}`}>
        <Icon className="size-3" aria-hidden="true" />
        {purchaseStateLabels[state]}
      </Badge>
      {overdue ? (
        <Badge
          variant="outline"
          className="gap-1.5 border-terracota/40 bg-terracota/10 text-terracota-escura"
        >
          <CircleDashed className="size-3" aria-hidden="true" />
          Em atraso
        </Badge>
      ) : null}
    </span>
  );
}
