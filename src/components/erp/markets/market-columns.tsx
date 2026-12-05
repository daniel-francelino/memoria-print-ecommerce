import type { DataTableColumn } from "@/components/shared/admin/data-table";
import { RecordCell } from "@/components/shared/admin/record-cell";
import { MarketStateBadge } from "@/components/erp/markets/market-state-badge";
import type { MarketListItem } from "@/lib/erp/markets/types";
import { formatDate } from "@/lib/shared/format";

export const marketColumns: DataTableColumn<MarketListItem>[] = [
  {
    id: "market",
    label: "Mercado",
    cell: (item) => (
      <RecordCell subtitle={`${item.countryCode} · ${item.currency}`}>
        <span>{item.name}</span>
      </RecordCell>
    ),
  },
  { id: "state", label: "Estado", cell: (item) => <MarketStateBadge state={item.state} /> },
  {
    id: "criteria",
    label: "Critérios",
    cell: (item) => `${item.criteriaDone} de ${item.criteriaTotal}`,
  },
  { id: "updated", label: "Atualizado", cell: (item) => formatDate(item.updatedAt) },
];
