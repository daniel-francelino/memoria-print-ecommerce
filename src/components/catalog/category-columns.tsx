import { Link } from "@tanstack/react-router";

import { ActiveStatusBadge } from "@/components/admin/active-status-badge";
import type { DataTableColumn } from "@/components/admin/data-table";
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
    label: "Categoria",
    cell: (category) => (
      <div className="min-w-40">
        <Link
          to="/admin/categories/$categoryId"
          params={{ categoryId: category.id }}
          className="font-medium text-azul underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {category.name}
        </Link>
        {category.description ? (
          <p className="mt-1 max-w-md whitespace-normal text-sm text-muted-foreground">
            {category.description}
          </p>
        ) : null}
      </div>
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
    label: "Estado",
    cell: (category) => (
      <ActiveStatusBadge status={category.status} label={activeStatusLabels[category.status]} />
    ),
  },
];
