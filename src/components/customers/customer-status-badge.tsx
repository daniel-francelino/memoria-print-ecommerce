import { ActiveStatusBadge } from "@/components/admin/active-status-badge";
import { customerStatusLabels, type CustomerStatus } from "@/lib/customers/types";

/** Active customers get the green badge; archived ones the red one, like inactive catalog records. */
export function CustomerStatusBadge({ status }: { status: CustomerStatus }) {
  return (
    <ActiveStatusBadge
      status={status === "active" ? "active" : "inactive"}
      label={customerStatusLabels[status]}
    />
  );
}
