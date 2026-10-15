import {
  CircleCheck,
  CircleOff,
  Eye,
  PackageX,
  ShoppingCart,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";

import { Badge } from "@/components/shared/ui/badge";
import { StockStatus, availabilityLabel, type StockItem } from "@/lib/erp/stock/types";
import { StatusBadge, type StatusTone } from "@/components/shared/admin/status-badge";

const availabilityStyle = (
  item: Pick<StockItem, "isEmpty" | "isLow" | "status" | "tracked" | "buyFlaggedAt">,
) => {
  const style: { icon: LucideIcon; tone: StatusTone } =
    item.status === StockStatus.Inactive
      ? { icon: CircleOff, tone: "neutral" }
      : !item.tracked
        ? item.buyFlaggedAt
          ? { icon: ShoppingCart, tone: "warning" }
          : { icon: Eye, tone: "neutral" }
        : item.isEmpty
          ? {
              icon: PackageX,
              tone: "negative",
            }
          : item.isLow
            ? { icon: TriangleAlert, tone: "warning" }
            : { icon: CircleCheck, tone: "success" };
  return style;
};

/** Availability as text and colour: available, low, empty or inactive. */
export function StockAvailabilityBadge({
  item,
}: {
  item: Pick<StockItem, "isEmpty" | "isLow" | "status" | "tracked" | "buyFlaggedAt">;
}) {
  const { icon: Icon, tone } = availabilityStyle(item);
  return (
    <StatusBadge tone={tone} icon={Icon}>
      {availabilityLabel(item)}
    </StatusBadge>
  );
}
