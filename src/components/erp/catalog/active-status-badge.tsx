import { CircleCheck, CircleOff } from "lucide-react";

import { StatusBadge } from "@/components/shared/admin/status-badge";
import { ActiveStatus } from "@/lib/erp/catalog/types";

/** Compact status label used for active/inactive records across the backoffice. */
export function ActiveStatusBadge({ status, label }: { status: ActiveStatus; label: string }) {
  const active = status === ActiveStatus.Active;
  return (
    <StatusBadge tone={active ? "success" : "negative"} icon={active ? CircleCheck : CircleOff}>
      {label}
    </StatusBadge>
  );
}
