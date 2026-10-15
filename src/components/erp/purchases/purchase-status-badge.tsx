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
import { StatusBadge, type StatusTone } from "@/components/shared/admin/status-badge";

const styles: Record<PurchaseState, { icon: LucideIcon; tone: StatusTone }> = {
  [PurchaseState.Draft]: {
    icon: PencilLine,
    tone: "neutral",
  },
  [PurchaseState.Ordered]: { icon: Truck, tone: "info" },
  [PurchaseState.Partial]: {
    icon: PackageCheck,
    tone: "warning",
  },
  [PurchaseState.Received]: {
    icon: CircleCheck,
    tone: "success",
  },
  [PurchaseState.Cancelled]: {
    icon: Ban,
    tone: "negative",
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
  const { icon: Icon, tone } = styles[state];
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <StatusBadge tone={tone} icon={Icon}>
        {purchaseStateLabels[state]}
      </StatusBadge>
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
