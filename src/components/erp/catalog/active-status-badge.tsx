import { CircleCheck, CircleOff } from "lucide-react";

import { Badge } from "@/components/shared/ui/badge";
import { ActiveStatus } from "@/lib/erp/catalog/types";

/** Compact status label used for active/inactive records across the backoffice. */
export function ActiveStatusBadge({ status, label }: { status: ActiveStatus; label: string }) {
  const Icon = status === ActiveStatus.Active ? CircleCheck : CircleOff;
  return (
    <Badge
      variant="outline"
      className={
        status === ActiveStatus.Active
          ? "gap-1.5 border-cacto/40 bg-cacto/10 text-cacto"
          : "gap-1.5 border-terracota/40 bg-terracota/10 text-terracota-escura"
      }
    >
      <Icon className="size-3" aria-hidden="true" />
      {label}
    </Badge>
  );
}
