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

import { Badge } from "@/components/ui/badge";
import { orderStatusLabels, type OrderStatus } from "@/lib/orders/types";

const styles: Record<OrderStatus, { icon: LucideIcon; className: string }> = {
  draft: { icon: PencilLine, className: "border-border bg-muted text-muted-foreground" },
  confirmed: { icon: CircleCheck, className: "border-azul/40 bg-azul/10 text-azul" },
  in_progress: { icon: Hammer, className: "border-amarelo/50 bg-amarelo/10 text-foreground" },
  ready: { icon: PackageCheck, className: "border-cacto/40 bg-cacto/10 text-cacto" },
  delivering: { icon: Truck, className: "border-azul/40 bg-azul/10 text-azul" },
  completed: { icon: CheckCheck, className: "border-cacto/40 bg-cacto/10 text-cacto" },
  cancelled: { icon: Ban, className: "border-terracota/40 bg-terracota/10 text-terracota-escura" },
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
