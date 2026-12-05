import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate, useRouter } from "@tanstack/react-router";
import { HandCoins } from "lucide-react";
import { useState } from "react";
import { DataTable } from "@/components/shared/admin/data-table";
import { DeleteRecordDialogs } from "@/components/shared/admin/delete-record-dialogs";
import { FocusChip } from "@/components/shared/admin/focus-chip";
import { ListFilters } from "@/components/shared/admin/list-filters";
import { ListHeaderActions } from "@/components/shared/admin/list-header-actions";
import { ListToolbar } from "@/components/shared/admin/list-content";
import { PageHeader } from "@/components/shared/admin/page-header";
import { SearchableEmptyState } from "@/components/shared/admin/searchable-empty-state";
import {
  EXPENSE_PAGE_SIZE,
  expenseColumns,
  expenseDeleteBlock,
  expenseTabs,
  type ExpenseTab,
} from "@/components/erp/costs/expense-columns";
import { useDeleteRecords } from "@/hooks/shared/use-delete-records";
import { useListState } from "@/hooks/shared/use-list-state";
import { Action, can } from "@/lib/shared/auth/actions";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { deleteExpenseDraft, listExpenses } from "@/lib/erp/costs/costs.functions";
import {
  expenseNatureLabels,
  settlementLabels,
  type Expense,
  type ExpenseNature,
  type Settlement,
  ExpenseStatus,
} from "@/lib/erp/costs/types";
import {
  expenseFocusLabels,
  expenseFocusSchema,
  type ExpenseFocus,
} from "@/lib/erp/dashboard/focus";
import { listTableProps, rowActionsFor } from "@/lib/shared/list-table";
import { QueryKey } from "@/lib/shared/query-keys";

export const Route = createFileRoute("/admin/_app/(erp)/expenses/")({
  head: adminHead("Despesas"),
  beforeLoad: ({ context }) => requireAction(context, Action.Expenses.View),
  validateSearch: (search: Record<string, unknown>): { focus?: ExpenseFocus | undefined } => {
    const parsed = expenseFocusSchema.safeParse(search["focus"]);
    return parsed.success ? { focus: parsed.data } : {};
  },
  component: ExpensesPage,
});

const ALL = "all";

function ExpensesPage() {
  const router = useRouter();
  const auth = useAuth();
  const canDelete = can(auth, Action.Expenses.Delete);

  const navigate = useNavigate({ from: Route.fullPath });
  const { focus } = Route.useSearch();
  const list = useListState<ExpenseTab>(focus ? ExpenseStatus.Draft : ExpenseStatus.Confirmed);
  const [nature, setNature] = useState<"all" | ExpenseNature>(ALL);
  const [settlement, setSettlement] = useState<"all" | Settlement>(ALL);

  const query = useQuery({
    queryKey: [
      QueryKey.Expenses,
      list.status,
      nature,
      settlement,
      focus,
      list.debouncedSearch,
      list.page,
    ],
    queryFn: () =>
      listExpenses({
        data: {
          page: list.page,
          pageSize: EXPENSE_PAGE_SIZE,
          status: list.status,
          search: list.debouncedSearch || undefined,
          ...(nature !== ALL ? { nature } : {}),
          ...(settlement !== ALL ? { settlement } : {}),
          ...(focus ? { focus } : {}),
        },
      }),
    placeholderData: keepPreviousData,
  });
  const table = listTableProps({ query, list, pageSize: EXPENSE_PAGE_SIZE });

  const records = useDeleteRecords<Expense>({
    queryKey: [QueryKey.Expenses],
    deleteRecord: (id) => deleteExpenseDraft({ data: { id } }),
    list: { ...list, pageSize: EXPENSE_PAGE_SIZE, total: table.pagination.total },
    messages: {
      removed: (expense) => `Rascunho «${expense.description}» excluído.`,
      removedMany: (count) =>
        count === 1 ? "1 rascunho excluído." : `${count} rascunhos excluídos.`,
      failed: "Não foi possível excluir. Verifique sua conexão e tente novamente.",
      failedMany: (count) => `${count} despesa(s) não excluída(s).`,
    },
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Despesas"
        description="Documentos de despesa, a que dizem respeito e se já foram pagos ao fornecedor."
        breadcrumbs={[{ label: "Finanças" }, { label: "Despesas" }]}
        actions={
          <ListHeaderActions
            createLabel="Nova despesa"
            canCreate={can(auth, Action.Expenses.Create)}
            onCreate={() => void router.navigate({ to: "/admin/expenses/new" })}
            canDelete={canDelete}
            selectedCount={records.selectedIds.length}
            deleting={records.deleting}
            onDeleteSelected={() => records.setConfirmBulk(true)}
          />
        }
      />

      {focus ? (
        <FocusChip
          label={expenseFocusLabels[focus]}
          onClear={() => void navigate({ search: {}, replace: true })}
        />
      ) : null}

      <ListToolbar<ExpenseTab>
        tabs={expenseTabs}
        status={list.status}
        onStatusChange={list.setStatus}
        search={list.search}
        onSearchChange={list.setSearch}
        placeholder="Pesquisar por descrição, fornecedor ou referência"
        extra={
          <ListFilters
            groups={[
              {
                id: "nature",
                label: "Natureza",
                value: nature,
                defaultValue: ALL,
                options: [
                  { value: ALL, label: "Todas as naturezas" },
                  ...(Object.keys(expenseNatureLabels) as ExpenseNature[]).map((item) => ({
                    value: item,
                    label: expenseNatureLabels[item],
                  })),
                ],
                onChange: (value) => {
                  setNature(value as "all" | ExpenseNature);
                  list.setPage(1);
                },
              },
              {
                id: "settlement",
                label: "Liquidação",
                value: settlement,
                defaultValue: ALL,
                options: [
                  { value: ALL, label: "Toda a liquidação" },
                  ...(Object.keys(settlementLabels) as Settlement[]).map((item) => ({
                    value: item,
                    label: settlementLabels[item],
                  })),
                ],
                onChange: (value) => {
                  setSettlement(value as "all" | Settlement);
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
        caption="Despesas"
        columns={expenseColumns}
        rowKey={(expense) => expense.id}
        rowLabel={(expense) => expense.description}
        actions={rowActionsFor<Expense>({
          onEdit: (expense) =>
            void router.navigate({
              to: "/admin/expenses/$expenseId",
              params: { expenseId: expense.id },
            }),
          onDelete: canDelete ? records.setRemoving : undefined,
          deleteBlockedReason: expenseDeleteBlock,
        })}
        selection={
          canDelete
            ? {
                selectedIds: records.selectedIds,
                onChange: records.setSelectedIds,
                disabled: records.deleting,
                rowDisabledReason: expenseDeleteBlock,
              }
            : undefined
        }
        empty={
          <SearchableEmptyState
            icon={HandCoins}
            search={list.debouncedSearch}
            onClearSearch={() => list.setSearch("")}
            emptyTitle="Ainda não há despesas"
            emptyDescription="Registre materiais, impressões, feiras e outras despesas."
            noResultsDescription="Tente outra descrição, fornecedor ou referência, ou altere os filtros."
          />
        }
      />

      <DeleteRecordDialogs
        records={records}
        single={{
          title: "Excluir rascunho?",
          confirmLabel: "Excluir rascunho",
          description: (expense) =>
            `O rascunho «${expense.description}» é excluído definitivamente.`,
        }}
        bulk={{
          title: "Excluir rascunhos selecionados?",
          confirmLabel: "Excluir selecionados",
          description: (count) => <p>Serão excluídos {count} rascunhos de despesa.</p>,
        }}
      />
    </div>
  );
}
