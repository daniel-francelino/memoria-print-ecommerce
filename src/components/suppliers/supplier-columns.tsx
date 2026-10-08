import { Link } from "@tanstack/react-router";

import { ActiveStatusBadge } from "@/components/admin/active-status-badge";
import type { DataTableColumn } from "@/components/admin/data-table";
import { RecordCell } from "@/components/admin/record-cell";
import {
  supplierKindLabels,
  supplierStatusLabels,
  type SupplierListItem,
  SupplierStatus,
} from "@/lib/purchases/types";
import { ALL } from "@/lib/enums";

export const SUPPLIER_PAGE_SIZE = 10;

export type SupplierTab = SupplierStatus | "all";

export const supplierTabs: { value: SupplierTab; label: string }[] = [
  { value: SupplierStatus.Active, label: "Ativos" },
  { value: SupplierStatus.Inactive, label: "Inativos" },
  { value: ALL, label: "Todos" },
];

export const supplierColumns: DataTableColumn<SupplierListItem>[] = [
  {
    id: "name",
    label: "Fornecedor",
    cell: (supplier) => (
      <RecordCell
        subtitle={[supplier.email, supplier.phone].filter(Boolean).join(" · ") || "Sem contactos"}
        truncateSubtitle
      >
        <Link to="/admin/suppliers/$supplierId" params={{ supplierId: supplier.id }}>
          {supplier.name}
        </Link>
      </RecordCell>
    ),
  },
  { id: "kind", label: "Tipo", cell: (supplier) => supplierKindLabels[supplier.kind] },
  {
    id: "lead",
    label: "Prazo habitual",
    cell: (supplier) => (supplier.leadTimeDays === null ? "—" : `${supplier.leadTimeDays} dias`),
  },
  {
    id: "open",
    label: "Compras a chegar",
    cell: (supplier) => (supplier.openPurchases > 0 ? supplier.openPurchases : "—"),
  },
  {
    id: "status",
    label: "Estado",
    cell: (supplier) => (
      <ActiveStatusBadge status={supplier.status} label={supplierStatusLabels[supplier.status]} />
    ),
  },
];
