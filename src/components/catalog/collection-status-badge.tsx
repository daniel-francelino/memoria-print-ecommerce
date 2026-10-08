import { ActiveStatusBadge } from "@/components/admin/active-status-badge";
import { Badge } from "@/components/ui/badge";
import { collectionStatusLabels, CollectionStatus, ActiveStatus } from "@/lib/catalog/types";

/** Active collections get the green badge; draft and archived ones a plain outline. */
export function CollectionStatusBadge({ status }: { status: CollectionStatus }) {
  return status === CollectionStatus.Active ? (
    <ActiveStatusBadge status={ActiveStatus.Active} label={collectionStatusLabels.active} />
  ) : (
    <Badge variant="outline">{collectionStatusLabels[status]}</Badge>
  );
}
