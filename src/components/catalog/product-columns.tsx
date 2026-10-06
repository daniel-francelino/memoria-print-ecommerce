import { Link } from "@tanstack/react-router";

import type { DataTableColumn } from "@/components/admin/data-table";
import { ProductStatusBadge } from "@/components/admin/product-status-badge";
import { RecordCell } from "@/components/admin/record-cell";
import { offerLabels, type ProductListItem, type ProductStatus } from "@/lib/catalog/types";
import { formatMoney } from "@/lib/format";

export const PRODUCT_PAGE_SIZE = 10;

export type ProductTab = ProductStatus | "all";

export const productTabs: { value: ProductTab; label: string }[] = [
  { value: "all", label: "Todos" },
  { value: "draft", label: "Rascunho" },
  { value: "active", label: "Ativos" },
  { value: "archived", label: "Arquivados" },
];

const plural = (count: number, one: string, many: string) =>
  count === 1 ? `1 ${one}` : `${count} ${many}`;

/**
 * Why a product cannot be deleted, or `null` when it can: only drafts without variations go.
 * `variantCount` is `null` when the user cannot see variations (then the server decides).
 */
export const productDeleteBlock = (product: {
  status: ProductStatus;
  variantCount: number | null;
}) => {
  if (product.status !== "draft") {
    return "Só os rascunhos podem ser eliminados. Arquive este produto em vez de o eliminar.";
  }
  if (product.variantCount) {
    return `Este produto tem ${plural(product.variantCount, "variação", "variações")}. Elimine-as primeiro.`;
  }
  return null;
};

const priceText = (range: { min: number; max: number } | null) =>
  range === null
    ? "—"
    : range.min === range.max
      ? formatMoney(range.min)
      : `${formatMoney(range.min)} – ${formatMoney(range.max)}`;

/** Columns of the products table; `thumbs` maps a product id to its main image thumbnail. */
export const productColumns = (
  thumbs: Record<string, string>,
): DataTableColumn<ProductListItem>[] => [
  {
    id: "name",
    label: "Produto",
    cell: (product) => (
      <RecordCell
        showThumb
        thumbUrl={thumbs[product.id]}
        subtitle={product.description}
        truncateSubtitle
      >
        <Link to="/admin/products/$productId" params={{ productId: product.id }}>
          {product.name}
        </Link>
      </RecordCell>
    ),
  },
  { id: "category", label: "Categoria", cell: (product) => product.category?.name ?? "—" },
  { id: "collection", label: "Coleção", cell: (product) => product.collection?.name ?? "—" },
  { id: "offer", label: "Oferta", cell: (product) => offerLabels[product.offer] },
  {
    id: "variants",
    label: "Variações",
    cell: (product) =>
      product.variantCount === null ? "—" : plural(product.variantCount, "variação", "variações"),
  },
  { id: "price", label: "Preço", cell: (product) => priceText(product.priceRange) },
  {
    id: "status",
    label: "Estado",
    cell: (product) => <ProductStatusBadge status={product.status} />,
  },
];
