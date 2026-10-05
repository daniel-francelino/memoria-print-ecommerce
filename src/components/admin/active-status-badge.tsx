import { CircleCheck, CircleOff } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import type { ActiveStatus } from "@/lib/catalog/types";

/** Compact status label used for active/inactive records across the backoffice. */
export function ActiveStatusBadge({ status, label }: { status: ActiveStatus; label: string }) {
  const Icon = status === "active" ? CircleCheck : CircleOff;
  return (
    <Badge variant="outline" className="gap-1.5">
      <Icon className="size-3" aria-hidden="true" />
      {label}
    </Badge>
  );
}
