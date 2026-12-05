import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { Contact } from "lucide-react";
import { useState } from "react";
import { DataTable } from "@/components/shared/admin/data-table";
import { DeleteRecordDialogs } from "@/components/shared/admin/delete-record-dialogs";
import { EditorSheet } from "@/components/shared/admin/editor-sheet";
import { ListFilters } from "@/components/shared/admin/list-filters";
import { ListHeaderActions } from "@/components/shared/admin/list-header-actions";
import { ListToolbar } from "@/components/shared/admin/list-content";
import { PageHeader } from "@/components/shared/admin/page-header";
import { SearchableEmptyState } from "@/components/shared/admin/searchable-empty-state";
import {
  CUSTOMER_PAGE_SIZE,
  customerColumns,
  customerTabs,
  type CustomerTab,
} from "@/components/erp/customers/customer-columns";
import { CustomerForm } from "@/components/erp/customers/customer-form";
import { useDeleteRecords } from "@/hooks/shared/use-delete-records";
import { useEditorSheet } from "@/hooks/shared/use-editor-sheet";
import { useListState } from "@/hooks/shared/use-list-state";
import { Action, can } from "@/lib/shared/auth/actions";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { useAuth } from "@/lib/shared/auth/use-auth";
import {
  deleteCustomer,
  listCustomerSources,
  listCustomers,
} from "@/lib/erp/customers/customers.functions";
import type { CustomerListItem } from "@/lib/erp/customers/types";
import { listTableProps, rowActionsFor } from "@/lib/shared/list-table";
import { CustomerStatus } from "@/lib/erp/customers/types";
import { QueryKey } from "@/lib/shared/query-keys";

export const Route = createFileRoute("/admin/_app/(erp)/customers/")({
  head: adminHead("Clientes"),
  beforeLoad: ({ context }) => requireAction(context, Action.Customers.View),
  component: CustomersPage,
});

const ALL = "all";

function CustomersPage() {
  const router = useRouter();
  const auth = useAuth();
  const canDelete = can(auth, Action.Customers.Delete);

  const list = useListState<CustomerTab>(CustomerStatus.Active);
  const sheet = useEditorSheet<CustomerListItem>([QueryKey.Customers]);
  const [sourceId, setSourceId] = useState(ALL);

  const { data: sources } = useQuery({
    queryKey: [QueryKey.CustomerSources],
    queryFn: () => listCustomerSources(),
  });

  const query = useQuery({
    queryKey: [QueryKey.Customers, list.status, sourceId, list.debouncedSearch, list.page],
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
    queryKey: [QueryKey.Customers],
    deleteRecord: (id) => deleteCustomer({ data: { id } }),
    list: { ...list, pageSize: CUSTOMER_PAGE_SIZE, total: table.pagination.total },
    messages: {
      removed: (customer) => `Cliente «${customer.name}» excluído.`,
      removedMany: (count) =>
        count === 1 ? "1 cliente excluído." : `${count} clientes excluídos.`,
      failed: "Não foi possível excluir. Verifique sua conexão e tente novamente.",
      failedMany: (count) =>
        `${count} cliente(s) não excluído(s). Clientes com encomendas precisam ser arquivados.`,
    },
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Clientes"
        description="Os contatos de quem compra ou encomenda. O cliente não tem acesso ao backoffice."
        breadcrumbs={[{ label: "Operação" }, { label: "Clientes" }]}
        actions={
          <ListHeaderActions
            createLabel="Novo cliente"
            canCreate={can(auth, Action.Customers.Create)}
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
          onEdit: can(auth, Action.Customers.Update)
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
          title: "Excluir cliente?",
          confirmLabel: "Excluir cliente",
          description: (customer) =>
            `A ficha de «${customer.name}» será excluída de forma definitiva. Clientes com encomendas não podem ser excluídos; nesse caso, arquive a ficha.`,
        }}
        bulk={{
          title: "Excluir clientes selecionados?",
          confirmLabel: "Excluir selecionados",
          description: (count) => (
            <p>
              Serão processados {count} clientes. Os que tiverem encomendas não serão excluídos e
              continuarão selecionados para que possa arquivá-los na respectiva ficha.
            </p>
          ),
        }}
      />
    </div>
  );
}
