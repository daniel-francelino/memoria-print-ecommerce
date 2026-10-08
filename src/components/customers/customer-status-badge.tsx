import { ActiveStatusBadge } from "@/components/admin/active-status-badge";
import { customerStatusLabels, type CustomerStatus } from "@/lib/customers/types";
import { ActiveStatus } from "@/lib/catalog/types";

/** Active customers get the green badge; archived ones the red one, like inactive catalog records. */
export function CustomerStatusBadge({ status }: { status: CustomerStatus }) {
  return (
    <ActiveStatusBadge
      status={status === "active" ? ActiveStatus.Active : ActiveStatus.Inactive}
      label={customerStatusLabels[status]}
    />
  );
}
