import {
  Ban,
  CheckCheck,
  CircleCheck,
  Clock,
  Hammer,
  PackageCheck,
  PencilLine,
  TimerOff,
  TriangleAlert,
  Truck,
  type LucideIcon,
} from "lucide-react";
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
  [OrderStatus.AwaitingPayment]: { icon: Clock, tone: "warning" },
  [OrderStatus.Expired]: { icon: TimerOff, tone: "neutral" },
  [OrderStatus.Failed]: { icon: TriangleAlert, tone: "negative" },
};

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  const { icon: Icon, tone } = styles[status];
  return (
    <StatusBadge tone={tone} icon={Icon}>
      {orderStatusLabels[status]}
    </StatusBadge>
  );
}
