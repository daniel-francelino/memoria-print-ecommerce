import { Link } from "@tanstack/react-router";

import type { DataTableColumn } from "@/components/admin/data-table";
import { RecordCell } from "@/components/admin/record-cell";
import { CustomerSourceBadge } from "@/components/customers/customer-source-badge";
import { CustomerStatusBadge } from "@/components/customers/customer-status-badge";
import type { CustomerListItem } from "@/lib/customers/types";
import { CustomerStatus } from "@/lib/customers/types";
import { formatDate } from "@/lib/format";
import { formatPhone } from "@/lib/phone";
import { ALL } from "@/lib/enums";

export const CUSTOMER_PAGE_SIZE = 10;

export type CustomerTab = CustomerStatus | "all";

export const customerTabs: { value: CustomerTab; label: string }[] = [
  { value: CustomerStatus.Active, label: "Ativos" },
  { value: CustomerStatus.Archived, label: "Arquivados" },
  { value: ALL, label: "Todos" },
];

export const customerColumns: DataTableColumn<CustomerListItem>[] = [
  {
    id: "name",
    label: "Cliente",
    cell: (customer) => (
      <RecordCell
        subtitle={
          [
            customer.email,
            formatPhone(customer.phone),
            customer.instagram ? `@${customer.instagram}` : null,
          ].filter(Boolean).join(" · ") ||
          "Sem contatos"
        }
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
    cell: (customer) =>
      customer.sourceName ? <CustomerSourceBadge name={customer.sourceName} /> : "—",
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
