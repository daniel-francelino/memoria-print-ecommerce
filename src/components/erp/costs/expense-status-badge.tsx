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

const statusStyles: Record<ExpenseStatus, { icon: LucideIcon; className: string }> = {
  [ExpenseStatus.Draft]: {
    icon: PencilLine,
    className: "border-border bg-muted text-muted-foreground",
  },
  [ExpenseStatus.Confirmed]: {
    icon: CircleCheck,
    className: "border-cacto/40 bg-cacto/10 text-cacto",
  },
  [ExpenseStatus.Voided]: {
    icon: Ban,
    className: "border-terracota/40 bg-terracota/10 text-terracota-escura",
  },
};

/** The state of an expense: draft, confirmed or voided. */
export function ExpenseStatusBadge({ status }: { status: ExpenseStatus }) {
  const { icon: Icon, className } = statusStyles[status];
  return (
    <Badge variant="outline" className={`gap-1.5 ${className}`}>
      <Icon className="size-3" aria-hidden="true" />
      {expenseStatusLabels[status]}
    </Badge>
  );
}

const settlementStyles: Record<Settlement, { icon: LucideIcon; className: string }> = {
  [Settlement.Unpaid]: {
    icon: CircleDashed,
    className: "border-amarelo/50 bg-amarelo/10 text-foreground",
  },
  [Settlement.Partial]: {
    icon: CircleDollarSign,
    className: "border-azul/40 bg-azul/10 text-azul",
  },
  [Settlement.Paid]: { icon: CircleCheck, className: "border-cacto/40 bg-cacto/10 text-cacto" },
};

/** Whether the supplier was paid: not yet, in part or in full. */
export function SettlementBadge({ settlement }: { settlement: Settlement }) {
  const { icon: Icon, className } = settlementStyles[settlement];
  return (
    <Badge variant="outline" className={`gap-1.5 ${className}`}>
      <Icon className="size-3" aria-hidden="true" />
      {settlementLabels[settlement]}
    </Badge>
  );
}
