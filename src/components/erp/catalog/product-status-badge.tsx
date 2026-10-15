import { Archive, CircleCheck, PencilLine } from "lucide-react";

import { StatusBadge, type StatusTone } from "@/components/shared/admin/status-badge";
import { productStatusLabels, ProductStatus } from "@/lib/erp/catalog/types";

const tones: Record<ProductStatus, StatusTone> = {
  [ProductStatus.Draft]: "draft",
  [ProductStatus.Active]: "success",
  [ProductStatus.Archived]: "negative",
};

const icons = { draft: PencilLine, active: CircleCheck, archived: Archive } as const;

/** Product status label with an icon sized to the text, like `ActiveStatusBadge`. */
export function ProductStatusBadge({ status }: { status: ProductStatus }) {
  return (
    <StatusBadge tone={tones[status]} icon={icons[status]}>
      {productStatusLabels[status]}
    </StatusBadge>
  );
}
