import { CircleCheck, CircleOff } from "lucide-react";
import { StatusBadge } from "@/components/shared/admin/status-badge";
import { ActiveStatus } from "@/lib/erp/catalog/types";

export function ActiveStatusBadge({ status, label }: { status: ActiveStatus; label: string }) {
  const active = status === ActiveStatus.Active;
  return (
    <StatusBadge tone={active ? "success" : "negative"} icon={active ? CircleCheck : CircleOff}>
      {label}
    </StatusBadge>
  );
}
