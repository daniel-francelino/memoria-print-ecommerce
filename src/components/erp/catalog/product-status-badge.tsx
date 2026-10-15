import { Archive, CircleCheck, PencilLine } from "lucide-react";

import { Badge } from "@/components/shared/ui/badge";
import { productStatusLabels, ProductStatus } from "@/lib/erp/catalog/types";

const tones: Record<ProductStatus, string> = {
  [ProductStatus.Draft]: "border-argila/40 bg-argila/10 text-argila",
  [ProductStatus.Active]: "border-cacto/40 bg-cacto/10 text-cacto",
  [ProductStatus.Archived]: "border-terracota/40 bg-terracota/10 text-terracota-escura",
};

const icons = { draft: PencilLine, active: CircleCheck, archived: Archive } as const;

/** Product status label with an icon sized to the text, like `ActiveStatusBadge`. */
export function ProductStatusBadge({ status }: { status: ProductStatus }) {
  const Icon = icons[status];
  return (
    <Badge variant="outline" className={`gap-1.5 ${tones[status]}`}>
      <Icon className="size-3" aria-hidden="true" />
      {productStatusLabels[status]}
    </Badge>
  );
}
