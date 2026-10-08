import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { Contact } from "lucide-react";
import { useState } from "react";

import { DataTable } from "@/components/admin/data-table";
import { DeleteRecordDialogs } from "@/components/admin/delete-record-dialogs";
import { EditorSheet } from "@/components/admin/editor-sheet";
import { ListFilters } from "@/components/admin/list-filters";
import { ListHeaderActions } from "@/components/admin/list-header-actions";
import { ListToolbar } from "@/components/admin/list-content";
import { PageHeader } from "@/components/admin/page-header";
import { SearchableEmptyState } from "@/components/admin/searchable-empty-state";
import {
  CUSTOMER_PAGE_SIZE,
  customerColumns,
  customerTabs,
  type CustomerTab,
} from "@/components/customers/customer-columns";
import { CustomerForm } from "@/components/customers/customer-form";
import { useDeleteRecords } from "@/hooks/use-delete-records";
import { useEditorSheet } from "@/hooks/use-editor-sheet";
import { useListState } from "@/hooks/use-list-state";
import { can } from "@/lib/auth/actions";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import { useAuth } from "@/lib/auth/use-auth";
import {
  deleteCustomer,
  listCustomerSources,
  listCustomers,
} from "@/lib/customers/customers.functions";
import type { CustomerListItem } from "@/lib/customers/types";
import { listTableProps, rowActionsFor } from "@/lib/list-table";
import { CustomerStatus } from "@/lib/customers/types";

export const Route = createFileRoute("/admin/_app/customers/")({
  head: adminHead("Clientes"),
  beforeLoad: ({ context }) => requireAction(context, "customers.view"),
  component: CustomersPage,
});

const ALL = "all";

function CustomersPage() {
  const router = useRouter();
  const auth = useAuth();
  const canDelete = can(auth, "customers.delete");

  const list = useListState<CustomerTab>(CustomerStatus.Active);
  const sheet = useEditorSheet<CustomerListItem>(["customers"]);
  const [sourceId, setSourceId] = useState(ALL);

  const { data: sources } = useQuery({
    queryKey: ["customer-sources"],
    queryFn: () => listCustomerSources(),
  });

  const query = useQuery({
    queryKey: ["customers", list.status, sourceId, list.debouncedSearch, list.page],
    queryFn: () =>
      listCustomers({
        data: {
          page: list.page,
          pageSize: CUSTOMER_PAGE_SIZE,
          status: list.status,
          search: list.debouncedSearch || undefined,
          ...(sourceId !== ALL ? { sourceId } : {}),
        },
      }),
    placeholderData: keepPreviousData,
  });
  const table = listTableProps({ query, list, pageSize: CUSTOMER_PAGE_SIZE });

  const records = useDeleteRecords<CustomerListItem>({
    queryKey: ["customers"],
    deleteRecord: (id) => deleteCustomer({ data: { id } }),
    list: { ...list, pageSize: CUSTOMER_PAGE_SIZE, total: table.pagination.total },
    messages: {
      removed: (customer) => `Cliente «${customer.name}» eliminado.`,
      removedMany: (count) =>
        count === 1 ? "1 cliente eliminado." : `${count} clientes eliminados.`,
      failed: "Não foi possível eliminar. Verifique a ligação e tente novamente.",
      failedMany: (count) =>
        `${count} cliente(s) não eliminado(s). Clientes com encomendas têm de ser arquivados.`,
    },
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Clientes"
        description="Os contactos de quem compra ou encomenda. O cliente não tem acesso ao backoffice."
        breadcrumbs={[{ label: "Operação" }, { label: "Clientes" }]}
        actions={
          <ListHeaderActions
            createLabel="Novo cliente"
            canCreate={can(auth, "customers.create")}
            onCreate={() => sheet.open()}
            canDelete={canDelete}
            selectedCount={records.selectedIds.length}
            deleting={records.deleting}
            onDeleteSelected={() => records.setConfirmBulk(true)}
          />
        }
      />

      <ListToolbar<CustomerTab>
        tabs={customerTabs}
        status={list.status}
        onStatusChange={list.setStatus}
        search={list.search}
        onSearchChange={list.setSearch}
        placeholder="Pesquisar por nome, email ou telefone"
        extra={
          <ListFilters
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

      <DataTable
        {...table}
        refreshing={table.refreshing || records.deleting}
        caption="Clientes"
        columns={customerColumns}
        rowKey={(customer) => customer.id}
        rowLabel={(customer) => customer.name}
        actions={rowActionsFor<CustomerListItem>({
          onEdit: can(auth, "customers.update")
            ? (customer) =>
                void router.navigate({
                  to: "/admin/customers/$customerId",
                  params: { customerId: customer.id },
                })
            : undefined,
          onDelete: canDelete ? records.setRemoving : undefined,
        })}
        selection={
          canDelete
            ? {
                selectedIds: records.selectedIds,
                onChange: records.setSelectedIds,
                disabled: records.deleting,
              }
            : undefined
        }
        empty={
          <SearchableEmptyState
            icon={Contact}
            search={list.debouncedSearch}
            onClearSearch={() => list.setSearch("")}
            emptyTitle={
              list.status === CustomerStatus.Archived
                ? "Não há clientes arquivados"
                : "Ainda não há clientes"
            }
            emptyDescription="Crie a primeira ficha. Só o nome é obrigatório."
            noResultsDescription="Tente outro nome, email ou telefone, ou altere os filtros."
          />
        }
      />

      <EditorSheet
        open={sheet.editor !== null}
        onClose={() => void sheet.close()}
        restoreFocus={sheet.restoreFocus}
        title="Novo cliente"
        description="Só o nome é obrigatório. Se já existir alguém com o mesmo email ou telemóvel, mostramos antes de criar."
        formId="customer-editor-form"
        busy={sheet.formState.busy}
      >
        {sheet.editor ? (
          <CustomerForm
            id="customer-editor-form"
            sources={sources?.ok ? sources.sources : []}
            onSaved={sheet.saved}
            onStateChange={sheet.setFormState}
          />
        ) : null}
      </EditorSheet>

      <DeleteRecordDialogs
        records={records}
        single={{
          title: "Eliminar cliente?",
          confirmLabel: "Eliminar cliente",
          description: (customer) =>
            `A ficha de «${customer.name}» será eliminada de forma definitiva. Clientes com encomendas não podem ser eliminados; nesse caso, arquive a ficha.`,
        }}
        bulk={{
          title: "Eliminar clientes selecionados?",
          confirmLabel: "Eliminar selecionados",
          description: (count) => (
            <p>
              Serão processados {count} clientes. Os que tiverem encomendas não serão eliminados e
              continuarão selecionados para que possa arquivá-los na respetiva ficha.
            </p>
          ),
        }}
      />
    </div>
  );
}
