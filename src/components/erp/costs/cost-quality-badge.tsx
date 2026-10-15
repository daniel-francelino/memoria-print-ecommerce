import { CircleCheck, CircleDashed, CircleDot, type LucideIcon } from "lucide-react";

import { Badge } from "@/components/shared/ui/badge";
import { costQualityLabels } from "@/lib/erp/sales/types";
import { StatusBadge, type StatusTone } from "@/components/shared/admin/status-badge";

type Quality = keyof typeof costQualityLabels;

const styles: Record<Quality, { icon: LucideIcon; tone: StatusTone }> = {
  actual: { icon: CircleCheck, tone: "success" },
  partial: { icon: CircleDot, tone: "warning" },
  estimated: { icon: CircleDot, tone: "info" },
  missing: { icon: CircleDashed, tone: "neutral" },
};

/** How reliable a cost is: worked out (actual), estimated, partly known or still missing. */
export function CostQualityBadge({ quality }: { quality: Quality }) {
  const { icon: Icon, tone } = styles[quality];
  return (
    <StatusBadge tone={tone} icon={Icon}>
      {costQualityLabels[quality]}
    </StatusBadge>
  );
}
