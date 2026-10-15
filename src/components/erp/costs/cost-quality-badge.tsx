import { CircleCheck, CircleDashed, CircleDot, type LucideIcon } from "lucide-react";

import { Badge } from "@/components/shared/ui/badge";
import { costQualityLabels } from "@/lib/erp/sales/types";

type Quality = keyof typeof costQualityLabels;

const styles: Record<Quality, { icon: LucideIcon; className: string }> = {
  actual: { icon: CircleCheck, className: "border-cacto/40 bg-cacto/10 text-cacto" },
  partial: { icon: CircleDot, className: "border-amarelo/50 bg-amarelo/10 text-foreground" },
  estimated: { icon: CircleDot, className: "border-azul/40 bg-azul/10 text-azul" },
  missing: { icon: CircleDashed, className: "border-border bg-muted text-muted-foreground" },
};

/** How reliable a cost is: worked out (actual), estimated, partly known or still missing. */
export function CostQualityBadge({ quality }: { quality: Quality }) {
  const { icon: Icon, className } = styles[quality];
  return (
    <Badge variant="outline" className={`gap-1.5 ${className}`}>
      <Icon className="size-3" aria-hidden="true" />
      {costQualityLabels[quality]}
    </Badge>
  );
}
