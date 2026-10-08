import { Link } from "@tanstack/react-router";

import type { DataTableColumn } from "@/components/admin/data-table";
import { RecordCell } from "@/components/admin/record-cell";
import { SaleStatusBadge } from "@/components/sales/sale-status-badge";
import { Badge } from "@/components/ui/badge";
import { formatDate, formatMoney } from "@/lib/format";
import type { SaleListItem } from "@/lib/sales/types";
import { SaleStatus } from "@/lib/sales/types";
import { ALL } from "@/lib/enums";

export const SALE_PAGE_SIZE = 10;

export type SaleTab = "confirmed" | "voided" | "all";

export const saleTabs: { value: SaleTab; label: string }[] = [
  { value: SaleStatus.Confirmed, label: "Confirmadas" },
  { value: SaleStatus.Voided, label: "Anuladas" },
  { value: ALL, label: "Todas" },
];

/** Columns of the sales table; `channelName` turns a channel key into its name. */
export const saleColumns = (
  channelName: (key: string) => string,
): DataTableColumn<SaleListItem>[] => [
  {
    id: "number",
    label: "Venda",
    cell: (sale) => (
      <RecordCell
        subtitle={[
          `${channelName(sale.channel)}${sale.channelRef ? ` (${sale.channelRef})` : ""}`,
          sale.orderNumber,
        ]
          .filter(Boolean)
          .join(" · ")}
        truncateSubtitle
      >
        <Link to="/admin/sales/$saleId" params={{ saleId: sale.id }}>
          {sale.number} · {sale.customerName ?? "Venda anónima"}
        </Link>
      </RecordCell>
    ),
  },
  { id: "date", label: "Data", cell: (sale) => formatDate(sale.saleDate) },
  {
    id: "status",
    label: "Estado",
    cell: (sale) => (
      <div className="flex flex-wrap items-center gap-1.5">
        <SaleStatusBadge status={sale.status} />
        {sale.returnedCents > 0 ? (
          <Badge variant="secondary">
            {sale.returnedCents >= sale.totalCents ? "Devolvida" : "Devolução parcial"}
          </Badge>
        ) : null}
      </div>
    ),
  },
  {
    id: "total",
    label: "Total",
    cell: (sale) => formatMoney(sale.totalCents - sale.returnedCents),
  },
];
