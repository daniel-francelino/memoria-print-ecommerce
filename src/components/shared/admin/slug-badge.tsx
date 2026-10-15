import { Tag } from "lucide-react";

import { Badge } from "@/components/shared/ui/badge";

/** The identifier (slug) of a record, shown in the page header. */
export function SlugBadge({ slug }: { slug: string }) {
  return (
    <Badge variant="outline" className="gap-1.5 font-mono text-xs">
      <Tag className="size-3" aria-hidden="true" />
      <span className="sr-only">Identificador: </span>
      {slug}
    </Badge>
  );
}
