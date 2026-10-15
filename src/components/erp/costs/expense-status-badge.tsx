import {
  Ban,
  CircleCheck,
  CircleDollarSign,
  CircleDashed,
  PencilLine,
  type LucideIcon,
} from "lucide-react";

import { Badge } from "@/components/shared/ui/badge";
import {
  expenseStatusLabels,
  settlementLabels,
  ExpenseStatus,
  Settlement,
} from "@/lib/erp/costs/types";
import { StatusBadge, type StatusTone } from "@/components/shared/admin/status-badge";

const statusStyles: Record<ExpenseStatus, { icon: LucideIcon; tone: StatusTone }> = {
  [ExpenseStatus.Draft]: {
    icon: PencilLine,
    tone: "neutral",
  },
  [ExpenseStatus.Confirmed]: {
    icon: CircleCheck,
    tone: "success",
  },
  [ExpenseStatus.Voided]: {
    icon: Ban,
    tone: "negative",
  },
};

/** The state of an expense: draft, confirmed or voided. */
export function ExpenseStatusBadge({ status }: { status: ExpenseStatus }) {
  const { icon: Icon, tone } = statusStyles[status];
  return (
    <StatusBadge tone={tone} icon={Icon}>
      {expenseStatusLabels[status]}
    </StatusBadge>
  );
}

const settlementStyles: Record<Settlement, { icon: LucideIcon; tone: StatusTone }> = {
  [Settlement.Unpaid]: {
    icon: CircleDashed,
    tone: "warning",
  },
  [Settlement.Partial]: {
    icon: CircleDollarSign,
    tone: "info",
  },
  [Settlement.Paid]: { icon: CircleCheck, tone: "success" },
};

/** Whether the supplier was paid: not yet, in part or in full. */
export function SettlementBadge({ settlement }: { settlement: Settlement }) {
  const { icon: Icon, tone } = settlementStyles[settlement];
  return (
    <StatusBadge tone={tone} icon={Icon}>
      {settlementLabels[settlement]}
    </StatusBadge>
  );
}
