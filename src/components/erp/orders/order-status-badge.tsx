import {
  Ban,
  CheckCheck,
  CircleCheck,
  Hammer,
  PackageCheck,
  PencilLine,
  Truck,
  type LucideIcon,
} from "lucide-react";

import { Badge } from "@/components/shared/ui/badge";
import { orderStatusLabels, OrderStatus } from "@/lib/erp/orders/types";

const styles: Record<OrderStatus, { icon: LucideIcon; className: string }> = {
  [OrderStatus.Draft]: {
    icon: PencilLine,
    className: "border-border bg-muted text-muted-foreground",
  },
  [OrderStatus.Confirmed]: { icon: CircleCheck, className: "border-azul/40 bg-azul/10 text-azul" },
  [OrderStatus.InProgress]: {
    icon: Hammer,
    className: "border-amarelo/50 bg-amarelo/10 text-foreground",
  },
  [OrderStatus.Ready]: { icon: PackageCheck, className: "border-cacto/40 bg-cacto/10 text-cacto" },
  [OrderStatus.Delivering]: { icon: Truck, className: "border-azul/40 bg-azul/10 text-azul" },
  [OrderStatus.Completed]: {
    icon: CheckCheck,
    className: "border-cacto/40 bg-cacto/10 text-cacto",
  },
  [OrderStatus.Cancelled]: {
    icon: Ban,
    className: "border-terracota/40 bg-terracota/10 text-terracota-escura",
  },
};

/** The state of an order, with an icon and a colour that follow where it is in its life. */
export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  const { icon: Icon, className } = styles[status];
  return (
    <Badge variant="outline" className={`gap-1.5 ${className}`}>
      <Icon className="size-3" aria-hidden="true" />
      {orderStatusLabels[status]}
    </Badge>
  );
}
