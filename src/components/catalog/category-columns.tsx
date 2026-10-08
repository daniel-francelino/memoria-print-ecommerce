import { Link } from "@tanstack/react-router";

import { ActiveStatusBadge } from "@/components/admin/active-status-badge";
import type { DataTableColumn } from "@/components/admin/data-table";
import { RecordCell } from "@/components/admin/record-cell";
import { activeStatusLabels, type ActiveStatus, type Category } from "@/lib/catalog/types";

export const CATEGORY_PAGE_SIZE = 10;

export type CategoryTab = ActiveStatus | "all";

export const categoryTabs: { value: CategoryTab; label: string }[] = [
  { value: "active", label: "Ativas" },
  { value: "inactive", label: "Inativas" },
  { value: "all", label: "Todas" },
];

/** Columns of the categories table; the products column needs `products.view`. */
export const categoryColumns = (canSeeProducts: boolean): DataTableColumn<Category>[] => [
  {
    id: "name",
    sortable: true,
    label: "Categoria",
    cell: (category) => (
      <RecordCell subtitle={category.description}>
        <Link to="/admin/categories/$categoryId" params={{ categoryId: category.id }}>
          {category.name}
        </Link>
      </RecordCell>
    ),
  },
  { id: "attributes", label: "Atributos", cell: (category) => category.attributeCount },
  ...(canSeeProducts
    ? [
        {
          id: "products",
          label: "Produtos",
          cell: (category: Category) => category.productCount ?? "—",
        },
      ]
    : []),
  {
    id: "status",
    sortable: true,
    label: "Estado",
    cell: (category) => (
      <ActiveStatusBadge status={category.status} label={activeStatusLabels[category.status]} />
    ),
  },
];
