import { Link } from "@tanstack/react-router";
import { Clock, Truck } from "lucide-react";

import { ActiveStatusBadge } from "@/components/erp/catalog/active-status-badge";
import type { DataTableColumn } from "@/components/shared/admin/data-table";
import { RecordCell } from "@/components/shared/admin/record-cell";
import { SupplierKindBadge } from "@/components/erp/suppliers/supplier-kind-badge";
import { Badge } from "@/components/shared/ui/badge";
import { formatPhone } from "@/lib/shared/phone";
import {
  supplierStatusLabels,
  type SupplierListItem,
  SupplierStatus,
} from "@/lib/erp/purchases/types";
import { ALL } from "@/lib/shared/enums";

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
    sortable: true,
    label: "Fornecedor",
    cell: (supplier) => (
      <RecordCell
        subtitle={
          [supplier.email, formatPhone(supplier.phone)].filter(Boolean).join(" · ") ||
          "Sem contatos"
        }
        truncateSubtitle
      >
        <Link to="/admin/suppliers/$supplierId" params={{ supplierId: supplier.id }}>
          {supplier.name}
        </Link>
      </RecordCell>
    ),
  },
  {
    id: "kind",
    sortable: true,
    label: "Tipo",
    cell: (supplier) => <SupplierKindBadge kind={supplier.kind} />,
  },
  {
    id: "lead",
    sortable: true,
    label: "Prazo habitual",
    cell: (supplier) =>
      supplier.leadTimeDays === null ? (
        "—"
      ) : (
        <span className="flex items-center gap-1.5">
          <Clock className="size-3.5 shrink-0 text-argila" aria-hidden="true" />
          {supplier.leadTimeDays} dias
        </span>
      ),
  },
  {
    id: "open",
    label: "Compras a chegar",
    cell: (supplier) =>
      supplier.openPurchases > 0 ? (
        <Badge variant="outline" className="gap-1.5 border-azul/40 bg-azul/10 text-azul">
          <Truck className="size-3" aria-hidden="true" />
          {supplier.openPurchases}
        </Badge>
      ) : (
        "—"
      ),
  },
  {
    id: "status",
    label: "Estado",
    cell: (supplier) => (
      <ActiveStatusBadge status={supplier.status} label={supplierStatusLabels[supplier.status]} />
    ),
  },
];
