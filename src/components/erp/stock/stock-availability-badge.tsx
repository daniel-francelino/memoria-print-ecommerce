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

const availabilityStyle = (
  item: Pick<StockItem, "isEmpty" | "isLow" | "status" | "tracked" | "buyFlaggedAt">,
) => {
  const style: { icon: LucideIcon; className: string } =
    item.status === StockStatus.Inactive
      ? { icon: CircleOff, className: "border-border bg-muted text-muted-foreground" }
      : !item.tracked
        ? item.buyFlaggedAt
          ? { icon: ShoppingCart, className: "border-amarelo/50 bg-amarelo/10 text-foreground" }
          : { icon: Eye, className: "border-border bg-muted text-muted-foreground" }
        : item.isEmpty
          ? {
              icon: PackageX,
              className: "border-terracota/40 bg-terracota/10 text-terracota-escura",
            }
          : item.isLow
            ? { icon: TriangleAlert, className: "border-amarelo/50 bg-amarelo/10 text-foreground" }
            : { icon: CircleCheck, className: "border-cacto/40 bg-cacto/10 text-cacto" };
  return style;
};

/** Availability as text and colour: available, low, empty or inactive. */
export function StockAvailabilityBadge({
  item,
}: {
  item: Pick<StockItem, "isEmpty" | "isLow" | "status" | "tracked" | "buyFlaggedAt">;
}) {
  const { icon: Icon, className } = availabilityStyle(item);
  return (
    <Badge variant="outline" className={`gap-1.5 ${className}`}>
      <Icon className="size-3" aria-hidden="true" />
      {availabilityLabel(item)}
    </Badge>
  );
}
