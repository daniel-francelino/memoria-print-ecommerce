import { Archive, CircleCheck, PencilLine } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { productStatusLabels, type ProductStatus } from "@/lib/catalog/types";

const icons = { draft: PencilLine, active: CircleCheck, archived: Archive } as const;

/** Product status label with an icon sized to the text, like `ActiveStatusBadge`. */
export function ProductStatusBadge({ status }: { status: ProductStatus }) {
  const Icon = icons[status];
  return (
    <Badge variant="outline" className="gap-1.5">
      <Icon className="size-3" aria-hidden="true" />
      {productStatusLabels[status]}
    </Badge>
  );
}
