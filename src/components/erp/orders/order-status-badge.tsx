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
import { StatusBadge, type StatusTone } from "@/components/shared/admin/status-badge";

const styles: Record<OrderStatus, { icon: LucideIcon; tone: StatusTone }> = {
  [OrderStatus.Draft]: {
    icon: PencilLine,
    tone: "neutral",
  },
  [OrderStatus.Confirmed]: { icon: CircleCheck, tone: "info" },
  [OrderStatus.InProgress]: {
    icon: Hammer,
    tone: "warning",
  },
  [OrderStatus.Ready]: { icon: PackageCheck, tone: "success" },
  [OrderStatus.Delivering]: { icon: Truck, tone: "info" },
  [OrderStatus.Completed]: {
    icon: CheckCheck,
    tone: "success",
  },
  [OrderStatus.Cancelled]: {
    icon: Ban,
    tone: "negative",
  },
};

/** The state of an order, with an icon and a colour that follow where it is in its life. */
export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  const { icon: Icon, tone } = styles[status];
  return (
    <StatusBadge tone={tone} icon={Icon}>
      {orderStatusLabels[status]}
    </StatusBadge>
  );
}
