import { Link } from "@tanstack/react-router";

import type { DataTableColumn } from "@/components/admin/data-table";
import { RecordCell } from "@/components/admin/record-cell";
import { CustomerStatusBadge } from "@/components/customers/customer-status-badge";
import type { CustomerListItem, CustomerStatus } from "@/lib/customers/types";
import { formatDate } from "@/lib/format";

export const CUSTOMER_PAGE_SIZE = 10;

export type CustomerTab = CustomerStatus | "all";

export const customerTabs: { value: CustomerTab; label: string }[] = [
  { value: "active", label: "Ativos" },
  { value: "archived", label: "Arquivados" },
  { value: "all", label: "Todos" },
];

export const customerColumns: DataTableColumn<CustomerListItem>[] = [
  {
    id: "name",
    label: "Cliente",
    cell: (customer) => (
      <RecordCell
        subtitle={[customer.email, customer.phone].filter(Boolean).join(" · ") || "Sem contactos"}
        truncateSubtitle
      >
        <Link to="/admin/customers/$customerId" params={{ customerId: customer.id }}>
          {customer.name}
        </Link>
      </RecordCell>
    ),
  },
  {
    id: "source",
    label: "Origem",
    cell: (customer) => customer.sourceName ?? "—",
  },
  {
    id: "createdAt",
    label: "Cliente desde",
    cell: (customer) => formatDate(customer.createdAt),
  },
  {
    id: "status",
    label: "Estado",
    cell: (customer) => <CustomerStatusBadge status={customer.status} />,
  },
];
