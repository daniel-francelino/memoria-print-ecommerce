import { Link } from "@tanstack/react-router";

import { ALL, type All } from "@/lib/shared/enums";
import type { DataTableColumn } from "@/components/shared/admin/data-table";
import { RecordCell } from "@/components/shared/admin/record-cell";
import { StockAvailabilityBadge } from "@/components/erp/stock/stock-availability-badge";
import {
  StockKind,
  formatQuantity,
  stockKindLabels,
  type StockItem,
  StockStatus,
} from "@/lib/erp/stock/types";

export const STOCK_PAGE_SIZE = 10;

export type StockTab = StockStatus | All;

export const stockTabs: { value: StockTab; label: string }[] = [
  { value: StockStatus.Active, label: "Ativos" },
  { value: StockStatus.Inactive, label: "Inativos" },
  { value: ALL, label: "Todos" },
];

/** Why an item cannot be deleted, or `null` when it can (the server also checks its history). */
export const stockDeleteBlock = (item: Pick<StockItem, "kind">) =>
  item.kind === StockKind.FinishedProduct
    ? "Os produtos acabados nascem das variações e não se excluem aqui. Inative o item."
    : null;

/** Columns of the stock table; `thumbs` maps a variation id to its thumbnail (finished products). */
export const stockColumns = (thumbs: Record<string, string>): DataTableColumn<StockItem>[] => [
  {
    id: "name",
    sortable: true,
    label: "Item",
    cell: (item) => (
      <RecordCell
        showThumb
        thumbUrl={item.variantId ? thumbs[item.variantId] : undefined}
        thumbTitle={item.name}
        subtitle={
          item.tracked
            ? `${stockKindLabels[item.kind]} · mínimo ${formatQuantity(item.minQuantity, item.unit)}`
            : `${stockKindLabels[item.kind]} · sem contagem`
        }
        truncateSubtitle
      >
        <Link to="/admin/stock/$stockItemId" params={{ stockItemId: item.id }}>
          {item.name}
        </Link>
      </RecordCell>
    ),
  },
  {
    id: "physical",
    sortable: true,
    label: "Físico",
    cell: (item) => (item.tracked ? formatQuantity(item.physical, item.unit) : "—"),
  },
  {
    id: "reserved",
    sortable: true,
    label: "Reservado",
    cell: (item) => (item.tracked ? formatQuantity(item.reserved, item.unit) : "—"),
  },
  {
    id: "available",
    sortable: true,
    label: "Disponível",
    cell: (item) => (item.tracked ? formatQuantity(item.available, item.unit) : "—"),
  },
  { id: "status", label: "Estado", cell: (item) => <StockAvailabilityBadge item={item} /> },
];
