import { Link } from "@tanstack/react-router";
import { CalendarClock, CalendarDays } from "lucide-react";

import type { DataTableColumn } from "@/components/shared/admin/data-table";
import { RecordCell } from "@/components/shared/admin/record-cell";
import { PurchaseStatusBadge } from "@/components/erp/purchases/purchase-status-badge";
import { formatDate, formatMoney } from "@/lib/shared/format";
import type { PurchaseListItem } from "@/lib/erp/purchases/types";
import { ALL } from "@/lib/shared/enums";

export const PURCHASE_PAGE_SIZE = 10;

export type PurchaseTab = "open" | "draft" | "received" | "cancelled" | "all";

export const purchaseTabs: { value: PurchaseTab; label: string }[] = [
  { value: "open", label: "A chegar" },
  { value: "draft", label: "Rascunhos" },
  { value: "received", label: "Recebidas" },
  { value: "cancelled", label: "Canceladas" },
  { value: ALL, label: "Todas" },
];

export const purchaseColumns: DataTableColumn<PurchaseListItem>[] = [
  {
    id: "number",
    sortable: true,
    label: "Compra",
    cell: (purchase) => (
      <RecordCell
        subtitle={`${purchase.supplierName} · ${purchase.lineCount} ${purchase.lineCount === 1 ? "linha" : "linhas"}`}
        truncateSubtitle
      >
        <Link to="/admin/purchases/$purchaseId" params={{ purchaseId: purchase.id }}>
          {purchase.number}
        </Link>
      </RecordCell>
    ),
  },
  {
    id: "ordered",
    sortable: true,
    label: "Pedida em",
    cell: (purchase) =>
      purchase.orderedOn ? (
        <span className="flex items-center gap-1.5">
          <CalendarDays className="size-3.5 shrink-0 text-argila" aria-hidden="true" />
          {formatDate(purchase.orderedOn)}
        </span>
      ) : (
        "—"
      ),
  },
  {
    id: "expected",
    sortable: true,
    label: "Prevista",
    cell: (purchase) => (
      <span className="flex items-center gap-1.5">
        <CalendarClock className="size-3.5 shrink-0 text-argila" aria-hidden="true" />
        {purchase.expectedOn ? formatDate(purchase.expectedOn) : "Por confirmar"}
      </span>
    ),
  },
  {
    id: "total",
    sortable: true,
    label: "Total previsto",
    cell: (purchase) => formatMoney(purchase.totalCents),
  },
  {
    id: "status",
    label: "Estado",
    cell: (purchase) => <PurchaseStatusBadge state={purchase.state} overdue={purchase.overdue} />,
  },
];
