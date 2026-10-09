import { Link } from "@tanstack/react-router";

import type { DataTableColumn } from "@/components/admin/data-table";
import { RecordCell } from "@/components/admin/record-cell";
import { OrderStatusBadge } from "@/components/orders/order-status-badge";
import { Badge } from "@/components/ui/badge";
import { formatDate, formatMoney } from "@/lib/format";
import { channelLabels, type OrderListItem, Priority } from "@/lib/orders/types";
import { ALL } from "@/lib/enums";

export const ORDER_PAGE_SIZE = 10;

export type OrderTab = "open" | "draft" | "completed" | "cancelled" | "all";

export const orderTabs: { value: OrderTab; label: string }[] = [
  { value: "open", label: "Em andamento" },
  { value: "draft", label: "Rascunhos" },
  { value: "completed", label: "Concluídas" },
  { value: "cancelled", label: "Canceladas" },
  { value: ALL, label: "Todas" },
];

export const orderColumns: DataTableColumn<OrderListItem>[] = [
  {
    id: "number",
    label: "Encomenda",
    cell: (order) => (
      <RecordCell
        subtitle={[channelLabels[order.channel], order.responsibleName].filter(Boolean).join(" · ")}
        truncateSubtitle
      >
        <Link to="/admin/orders/$orderId" params={{ orderId: order.id }}>
          {order.number} · {order.customerName ?? "Sem cliente"}
        </Link>
      </RecordCell>
    ),
  },
  {
    id: "due",
    label: "Prazo",
    cell: (order) => (order.dueDate ? formatDate(order.dueDate) : "—"),
  },
  {
    id: "status",
    label: "Estado",
    cell: (order) => (
      <div className="flex flex-wrap items-center gap-1.5">
        <OrderStatusBadge status={order.status} />
        {order.priority === Priority.High ? (
          <Badge variant="secondary">Prioridade alta</Badge>
        ) : null}
        {order.blockedReason ? <Badge variant="destructive">Bloqueada</Badge> : null}
      </div>
    ),
  },
  { id: "total", label: "Total", cell: (order) => formatMoney(order.totalCents) },
];
