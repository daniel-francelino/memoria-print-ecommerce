import { Link } from "@tanstack/react-router";

import { ActiveStatusBadge } from "@/components/erp/catalog/active-status-badge";
import type { DataTableColumn } from "@/components/shared/admin/data-table";
import { RecordCell } from "@/components/shared/admin/record-cell";
import {
  activeStatusLabels,
  supplyLabels,
  ActiveStatus,
  Supply,
  type Variant,
} from "@/lib/erp/catalog/types";
import { formatMoney } from "@/lib/shared/format";
import { ALL } from "@/lib/shared/enums";

export const VARIANT_PAGE_SIZE = 10;

export type VariantTab = ActiveStatus | "all";
export type SupplyFilter = Supply | "all";

export const variantTabs: { value: VariantTab; label: string }[] = [
  { value: ALL, label: "Todas" },
  { value: ActiveStatus.Active, label: "Ativas" },
  { value: ActiveStatus.Inactive, label: "Inativas" },
];

export const supplyFilterOptions: { value: SupplyFilter; label: string }[] = [
  { value: ALL, label: "Todo o fornecimento" },
  { value: Supply.Stock, label: supplyLabels.stock },
  { value: Supply.MadeToOrder, label: supplyLabels.made_to_order },
];

/** Columns of the variations table; the cost column only exists for who may see costs. */
export const variantColumns = ({
  thumbs,
  seeCosts,
}: {
  thumbs: Record<string, string>;
  seeCosts: boolean;
}): DataTableColumn<Variant>[] => [
  {
    id: "name",
    label: "Variação",
    cell: (variant) => (
      <RecordCell
        showThumb
        thumbUrl={thumbs[variant.id]}
        thumbTitle={`${variant.productName} · ${variant.label}`}
        subtitle={variant.sku}
      >
        <Link to="/admin/variants/$variantId" params={{ variantId: variant.id }}>
          {variant.productName} · {variant.label}
        </Link>
      </RecordCell>
    ),
  },
  {
    id: "supply",
    label: "Fornecimento",
    cell: (variant) =>
      `${supplyLabels[variant.supply]}${
        variant.supply === Supply.MadeToOrder && variant.leadTimeDays
          ? ` (${variant.leadTimeDays} dias úteis)`
          : ""
      }`,
  },
  { id: "price", label: "Preço", cell: (variant) => formatMoney(variant.priceCents) },
  ...(seeCosts
    ? [
        {
          id: "cost",
          label: "Custo estimado",
          cell: (variant: Variant) =>
            variant.costCents === null || variant.costCents === undefined
              ? "Desconhecido"
              : formatMoney(variant.costCents),
        },
      ]
    : []),
  {
    id: "status",
    label: "Estado",
    cell: (variant) => (
      <ActiveStatusBadge status={variant.status} label={activeStatusLabels[variant.status]} />
    ),
  },
];
