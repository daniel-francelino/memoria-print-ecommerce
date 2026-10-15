import {
  CircleCheck,
  CircleDashed,
  CircleDollarSign,
  Clock,
  Undo2,
  type LucideIcon,
} from "lucide-react";

import { Badge } from "@/components/shared/ui/badge";
import { receivableStatusLabels, ReceivableStatus } from "@/lib/erp/payments/types";

const styles: Record<ReceivableStatus, { icon: LucideIcon; className: string }> = {
  [ReceivableStatus.Pending]: {
    icon: Clock,
    className: "border-amarelo/50 bg-amarelo/10 text-foreground",
  },
  [ReceivableStatus.Partial]: {
    icon: CircleDollarSign,
    className: "border-azul/40 bg-azul/10 text-azul",
  },
  [ReceivableStatus.Paid]: {
    icon: CircleCheck,
    className: "border-cacto/40 bg-cacto/10 text-cacto",
  },
  [ReceivableStatus.NoAmount]: {
    icon: CircleDashed,
    className: "border-border bg-muted text-muted-foreground",
  },
  [ReceivableStatus.RefundPending]: {
    icon: Undo2,
    className: "border-terracota/40 bg-terracota/10 text-terracota-escura",
  },
};

/** Where an account stands: pending, partly paid, paid or waiting for a refund. */
export function ReceivableStatusBadge({ status }: { status: ReceivableStatus }) {
  const { icon: Icon, className } = styles[status];
  return (
    <Badge variant="outline" className={`gap-1.5 ${className}`}>
      <Icon className="size-3" aria-hidden="true" />
      {receivableStatusLabels[status]}
    </Badge>
  );
}
