import { Link } from "@tanstack/react-router";
import type { DataTableColumn } from "@/components/shared/admin/data-table";
import { RecordCell } from "@/components/shared/admin/record-cell";
import { OrderStatusBadge } from "@/components/erp/orders/order-status-badge";
import type { AwaitingOrder } from "@/lib/erp/orders/awaiting-types";
import { formatDateTime, formatMoney } from "@/lib/shared/format";

const EMPTY = "—";

export const awaitingColumns: DataTableColumn<AwaitingOrder>[] = [
  {
    id: "code",
    label: "Encomenda",
    cell: (order) => (
      <RecordCell subtitle={order.marketName ?? undefined} truncateSubtitle>
        <Link to="/admin/orders/$orderId" params={{ orderId: order.id }}>
          {order.number ?? order.publicCode}
        </Link>
      </RecordCell>
    ),
  },
  { id: "status", label: "Estado", cell: (order) => <OrderStatusBadge status={order.status} /> },
  { id: "created", label: "Criada em", cell: (order) => formatDateTime(order.createdAt) },
  {
    id: "expires",
    label: "Expira em",
    cell: (order) => (order.expiresAt ? formatDateTime(order.expiresAt) : EMPTY),
  },
  { id: "total", label: "Total", cell: (order) => formatMoney(order.totalCents, order.currency) },
];
