import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { Contact } from "lucide-react";
import { useState } from "react";

import { FilterPopover } from "@/components/admin/filter-popover";
import { ListContent, ListToolbar, listFailure } from "@/components/admin/list-content";
import { PageHeader } from "@/components/admin/page-header";
import { PaginationBar } from "@/components/admin/pagination-bar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useListState } from "@/hooks/use-list-state";
import { can } from "@/lib/auth/actions";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import { useAuth } from "@/lib/auth/use-auth";
import { listCustomerSources, listCustomers } from "@/lib/customers/customers.functions";
import { customerStatusLabels } from "@/lib/customers/types";

export const Route = createFileRoute("/admin/_app/customers/")({
  head: adminHead("Clientes"),
  beforeLoad: ({ context }) => requireAction(context, "customers.view"),
  component: CustomersPage,
});

const PAGE_SIZE = 10;
const ALL = "all";
type Tab = "active" | "archived" | "all";

function CustomersPage() {
  const auth = useAuth();
  const list = useListState<Tab>("active");
  const [sourceId, setSourceId] = useState(ALL);

  const { data: sources } = useQuery({
    queryKey: ["customer-sources"],
    queryFn: () => listCustomerSources(),
  });

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["customers", list.status, sourceId, list.debouncedSearch, list.page],
    queryFn: () =>
      listCustomers({
        data: {
          page: list.page,
          pageSize: PAGE_SIZE,
          status: list.status,
          search: list.debouncedSearch || undefined,
          ...(sourceId !== ALL ? { sourceId } : {}),
        },
      }),
    placeholderData: keepPreviousData,
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Clientes"
        description="Os contactos de quem compra ou encomenda. O cliente não tem acesso ao backoffice."
        breadcrumbs={[{ label: "Operação" }, { label: "Clientes" }]}
        actions={
          can(auth, "customers.create") ? (
            <Button asChild>
              <Link to="/admin/customers/new">Novo cliente</Link>
            </Button>
          ) : null
        }
      />

      <ListToolbar<Tab>
        tabs={[
          { value: "active", label: "Ativos" },
          { value: "archived", label: "Arquivados" },
          { value: "all", label: "Todos" },
        ]}
        status={list.status}
        onStatusChange={list.setStatus}
        search={list.search}
        onSearchChange={list.setSearch}
        placeholder="Pesquisar por nome, email ou telefone"
        extra={
          <FilterPopover
            groups={[
              {
                id: "source",
                label: "Origem",
                value: sourceId,
                defaultValue: ALL,
                options: [
                  { value: ALL, label: "Todas as origens" },
                  ...(sources?.ok ? sources.sources : []).map((item) => ({
                    value: item.id,
                    label: item.name,
                  })),
                ],
                onChange: (value) => {
                  setSourceId(value);
                  list.setPage(1);
                },
              },
            ]}
          />
        }
      />

      <ListContent
        isLoading={isLoading}
        isStale={isFetching}
        failure={listFailure(data, isLoading)}
        onRetry={() => void refetch()}
        rows={data?.ok ? data.rows : []}
        search={list.debouncedSearch}
        onClearSearch={() => list.setSearch("")}
        emptyIcon={Contact}
        emptyTitle="Ainda não há clientes"
        emptyDescription="Crie a primeira ficha. Só o nome é obrigatório."
        renderRow={(customer) => (
          <li key={customer.id}>
            <Link
              to="/admin/customers/$customerId"
              params={{ customerId: customer.id }}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card p-4 transition-colors hover:bg-accent"
            >
              <span className="min-w-0">
                <span className="block font-medium text-foreground">{customer.name}</span>
                <span className="block text-sm text-muted-foreground">
                  {[customer.email, customer.phone, customer.sourceName]
                    .filter(Boolean)
                    .join(" · ") || "Sem contactos"}
                </span>
              </span>
              <Badge variant="outline">{customerStatusLabels[customer.status]}</Badge>
            </Link>
          </li>
        )}
      />

      {data?.ok && data.total > 0 ? (
        <PaginationBar
          page={list.page}
          pageSize={PAGE_SIZE}
          total={data.total}
          onPageChange={list.setPage}
          disabled={isFetching}
        />
      ) : null}
    </div>
  );
}
