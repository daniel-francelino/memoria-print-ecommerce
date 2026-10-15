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
import { StatusBadge, type StatusTone } from "@/components/shared/admin/status-badge";

const styles: Record<ReceivableStatus, { icon: LucideIcon; tone: StatusTone }> = {
  [ReceivableStatus.Pending]: {
    icon: Clock,
    tone: "warning",
  },
  [ReceivableStatus.Partial]: {
    icon: CircleDollarSign,
    tone: "info",
  },
  [ReceivableStatus.Paid]: {
    icon: CircleCheck,
    tone: "success",
  },
  [ReceivableStatus.NoAmount]: {
    icon: CircleDashed,
    tone: "neutral",
  },
  [ReceivableStatus.RefundPending]: {
    icon: Undo2,
    tone: "negative",
  },
};

/** Where an account stands: pending, partly paid, paid or waiting for a refund. */
export function ReceivableStatusBadge({ status }: { status: ReceivableStatus }) {
  const { icon: Icon, tone } = styles[status];
  return (
    <StatusBadge tone={tone} icon={Icon}>
      {receivableStatusLabels[status]}
    </StatusBadge>
  );
}
