import { Link } from "@tanstack/react-router";

import { ActiveStatusBadge } from "@/components/erp/catalog/active-status-badge";
import type { DataTableColumn } from "@/components/shared/admin/data-table";
import { RecordCell } from "@/components/shared/admin/record-cell";
import { activeStatusLabels, ActiveStatus, type Category } from "@/lib/erp/catalog/types";
import { ALL } from "@/lib/shared/enums";

export const CATEGORY_PAGE_SIZE = 10;

export type CategoryTab = ActiveStatus | "all";

export const categoryTabs: { value: CategoryTab; label: string }[] = [
  { value: ActiveStatus.Active, label: "Ativas" },
  { value: ActiveStatus.Inactive, label: "Inativas" },
  { value: ALL, label: "Todas" },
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
