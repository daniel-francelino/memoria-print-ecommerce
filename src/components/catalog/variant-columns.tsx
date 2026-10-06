import { Link } from "@tanstack/react-router";

import { ActiveStatusBadge } from "@/components/admin/active-status-badge";
import type { DataTableColumn } from "@/components/admin/data-table";
import { RecordCell } from "@/components/admin/record-cell";
import {
  activeStatusLabels,
  supplyLabels,
  type ActiveStatus,
  type Supply,
  type Variant,
} from "@/lib/catalog/types";
import { formatMoney } from "@/lib/format";

export const VARIANT_PAGE_SIZE = 10;

export type VariantTab = ActiveStatus | "all";
export type SupplyFilter = Supply | "all";

export const variantTabs: { value: VariantTab; label: string }[] = [
  { value: "all", label: "Todas" },
  { value: "active", label: "Ativas" },
  { value: "inactive", label: "Inativas" },
];

export const supplyFilterOptions: { value: SupplyFilter; label: string }[] = [
  { value: "all", label: "Todo o fornecimento" },
  { value: "stock", label: supplyLabels.stock },
  { value: "made_to_order", label: supplyLabels.made_to_order },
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
      <RecordCell showThumb thumbUrl={thumbs[variant.id]} subtitle={variant.sku}>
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
        variant.supply === "made_to_order" && variant.leadTimeDays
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
