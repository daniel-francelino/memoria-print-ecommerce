import { Link } from "@tanstack/react-router";
import type { DataTableColumn } from "@/components/shared/admin/data-table";
import { RecordCell } from "@/components/shared/admin/record-cell";
import { CostQualityBadge } from "@/components/erp/costs/cost-quality-badge";
import { Badge } from "@/components/shared/ui/badge";
import type { OrderCostSummary, SaleMarginRow } from "@/lib/erp/costs/types";
import { formatDate, formatMoney } from "@/lib/shared/format";

export const COST_PAGE_SIZE = 10;

export type CostTab = "orders" | "margins";

export const costTabs: { value: CostTab; label: string }[] = [
  { value: "orders", label: "Encomendas" },
  { value: "margins", label: "Margem das vendas" },
];

export const orderCostColumns: DataTableColumn<OrderCostSummary>[] = [
  {
    id: "order",
    label: "Encomenda",
    cell: (item) => (
      <RecordCell
        subtitle={`Estimado ${
          item.estimatedCents === null ? "por apurar" : formatMoney(item.estimatedCents)
        }${item.estimateIncomplete && item.estimatedCents !== null ? " (incompleto)" : ""} · apurado ${formatMoney(item.actualCents)}`}
        truncateSubtitle
      >
        <Link to="/admin/costs/$orderId" params={{ orderId: item.orderId }}>
          {item.number} · {item.customerName ?? "Sem cliente"}
        </Link>
      </RecordCell>
    ),
  },
  {
    id: "lines",
    label: "Linhas fechadas",
    cell: (item) => `${item.closedLines}/${item.lines}`,
  },
  { id: "quality", label: "Custo", cell: (item) => <CostQualityBadge quality={item.quality} /> },
  {
    id: "effective",
    label: "Valor",
    cell: (item) => (item.effectiveCents === null ? "—" : formatMoney(item.effectiveCents)),
  },
];

export const marginColumns: DataTableColumn<SaleMarginRow>[] = [
  {
    id: "sale",
    label: "Venda",
    cell: (item) => (
      <RecordCell
        subtitle={`Líquido ${formatMoney(item.netCents)} · custo ${
          item.costCents === null ? "por apurar" : formatMoney(item.costCents)
        }`}
        truncateSubtitle
      >
        <Link to="/admin/sales/$saleId" params={{ saleId: item.saleId }}>
          {item.number}
        </Link>
      </RecordCell>
    ),
  },
  { id: "date", label: "Data", cell: (item) => formatDate(item.saleDate) },
  {
    id: "status",
    label: "Estado",
    cell: (item) =>
      item.provisional ? (
        <Badge variant="secondary">Provisória</Badge>
      ) : (
        <Badge variant="outline">Final</Badge>
      ),
  },
  {
    id: "margin",
    label: "Margem",
    cell: (item) => (item.marginCents === null ? "—" : formatMoney(item.marginCents)),
  },
];
