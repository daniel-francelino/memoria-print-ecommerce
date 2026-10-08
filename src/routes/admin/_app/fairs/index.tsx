import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate, useRouter } from "@tanstack/react-router";
import { Tent } from "lucide-react";

import { DataTable } from "@/components/admin/data-table";
import { DeleteRecordDialogs } from "@/components/admin/delete-record-dialogs";
import { EditorSheet } from "@/components/admin/editor-sheet";
import { FocusChip } from "@/components/admin/focus-chip";
import { ListHeaderActions } from "@/components/admin/list-header-actions";
import { ListToolbar } from "@/components/admin/list-content";
import { PageHeader } from "@/components/admin/page-header";
import { SearchableEmptyState } from "@/components/admin/searchable-empty-state";
import {
  FAIR_PAGE_SIZE,
  fairColumns,
  fairDeleteBlock,
  fairTabs,
  type FairTab,
} from "@/components/fairs/fair-columns";
import { FairForm } from "@/components/fairs/fair-form";
import { useDeleteRecords } from "@/hooks/use-delete-records";
import { useEditorSheet } from "@/hooks/use-editor-sheet";
import { useListState } from "@/hooks/use-list-state";
import { can } from "@/lib/auth/actions";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import { useAuth } from "@/lib/auth/use-auth";
import { fairFocusLabels, fairFocusSchema, type FairFocus } from "@/lib/dashboard/focus";
import { deleteFair, listFairs } from "@/lib/fairs/fairs.functions";
import type { FairListItem } from "@/lib/fairs/types";
import { listTableProps, rowActionsFor } from "@/lib/list-table";
import { listAssignees } from "@/lib/orders/orders.functions";
import { ALL } from "@/lib/enums";

export const Route = createFileRoute("/admin/_app/fairs/")({
  head: adminHead("Feiras"),
  beforeLoad: ({ context }) => requireAction(context, "fairs.view"),
  // Situation the dashboard narrowed the list to.
  validateSearch: (search: Record<string, unknown>): { focus?: FairFocus | undefined } => {
    const parsed = fairFocusSchema.safeParse(search["focus"]);
    return parsed.success ? { focus: parsed.data } : {};
  },
  component: FairsPage,
});

function FairsPage() {
  const router = useRouter();
  const auth = useAuth();
  const canDelete = can(auth, "fairs.delete");

  const navigate = useNavigate({ from: Route.fullPath });
  const { focus } = Route.useSearch();
  const list = useListState<FairTab>(focus === "balance" ? "held" : "active");
  // A new fair opens its own page, where the rest of the preparation is done.
  const sheet = useEditorSheet<FairListItem>(["fairs"], {
    onCreated: (id) => router.navigate({ to: "/admin/fairs/$fairId", params: { fairId: id } }),
  });

  const { data: assignees } = useQuery({
    queryKey: ["assignees"],
    queryFn: () => listAssignees(),
  });

  const query = useQuery({
    queryKey: ["fairs", list.status, focus, list.debouncedSearch, list.page],
    queryFn: () =>
      listFairs({
        data: {
          page: list.page,
          pageSize: FAIR_PAGE_SIZE,
          status: list.status,
          search: list.debouncedSearch || undefined,
          includeArchived: list.status === ALL,
          ...(focus ? { focus } : {}),
        },
      }),
    placeholderData: keepPreviousData,
  });
  const table = listTableProps({ query, list, pageSize: FAIR_PAGE_SIZE });

  const records = useDeleteRecords<FairListItem>({
    queryKey: ["fairs"],
    deleteRecord: (id) => deleteFair({ data: { id } }),
    list: { ...list, pageSize: FAIR_PAGE_SIZE, total: table.pagination.total },
    messages: {
      removed: (fair) => `Feira «${fair.name}» eliminada.`,
      removedMany: (count) => (count === 1 ? "1 feira eliminada." : `${count} feiras eliminadas.`),
      failed: "Não foi possível eliminar. Verifique a ligação e tente novamente.",
      failedMany: (count) =>
        `${count} feira(s) não eliminada(s). Só se eliminam edições sem vendas, encomendas, despesas nem movimentos.`,
    },
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Feiras"
        description="Cada edição é um registo próprio: candidatura, preparação, stock levado, vendas, despesas e balanço."
        breadcrumbs={[{ label: "Operação" }, { label: "Feiras" }]}
        actions={
          <ListHeaderActions
            createLabel="Nova feira"
            canCreate={can(auth, "fairs.create")}
            onCreate={() => sheet.open()}
            canDelete={canDelete}
            selectedCount={records.selectedIds.length}
            deleting={records.deleting}
            onDeleteSelected={() => records.setConfirmBulk(true)}
          />
        }
      />

      {focus ? (
        <FocusChip
          label={fairFocusLabels[focus]}
          onClear={() => void navigate({ search: {}, replace: true })}
        />
      ) : null}

      <ListToolbar<FairTab>
        tabs={fairTabs}
        status={list.status}
        onStatusChange={list.setStatus}
        search={list.search}
        onSearchChange={list.setSearch}
        placeholder="Pesquisar por nome, edição ou local"
      />

      <DataTable
        {...table}
        refreshing={table.refreshing || records.deleting}
        caption="Feiras"
        columns={fairColumns}
        rowKey={(fair) => fair.id}
        rowLabel={(fair) => fair.name}
        actions={rowActionsFor<FairListItem>({
          onEdit: can(auth, "fairs.update")
            ? (fair) =>
                void router.navigate({ to: "/admin/fairs/$fairId", params: { fairId: fair.id } })
            : undefined,
          onDelete: canDelete ? records.setRemoving : undefined,
          deleteBlockedReason: fairDeleteBlock,
        })}
        selection={
          canDelete
            ? {
                selectedIds: records.selectedIds,
                onChange: records.setSelectedIds,
                disabled: records.deleting,
                rowDisabledReason: fairDeleteBlock,
              }
            : undefined
        }
        empty={
          <SearchableEmptyState
            icon={Tent}
            search={list.debouncedSearch}
            onClearSearch={() => list.setSearch("")}
            emptyTitle="Ainda não há feiras"
            emptyDescription="Registe uma feira para preparar o stock, vender no modo feira e fazer o balanço."
            noResultsDescription="Tente outro nome, edição ou local, ou outro separador."
          />
        }
      />

      <EditorSheet
        open={sheet.editor !== null}
        onClose={() => void sheet.close()}
        restoreFocus={sheet.restoreFocus}
        title="Nova feira"
        description="Pode começar só com o nome. Para confirmar a participação são precisos datas, local e responsável."
        formId="fair-editor-form"
        busy={sheet.formState.busy}
      >
        {sheet.editor ? (
          <FairForm
            id="fair-editor-form"
            assignees={assignees?.ok ? assignees.assignees : []}
            onSaved={sheet.saved}
            onStateChange={sheet.setFormState}
          />
        ) : null}
      </EditorSheet>

      <DeleteRecordDialogs
        records={records}
        single={{
          title: "Eliminar feira?",
          confirmLabel: "Eliminar feira",
          description: (fair) =>
            `A edição «${fair.name}» é eliminada definitivamente. Só é possível sem vendas, encomendas, despesas nem movimentos.`,
        }}
        bulk={{
          title: "Eliminar feiras selecionadas?",
          confirmLabel: "Eliminar selecionadas",
          description: (count) => (
            <p>
              Serão processadas {count} feiras. As que tiverem vendas, encomendas, despesas ou
              movimentos não serão eliminadas e continuarão selecionadas.
            </p>
          ),
        }}
      />
    </div>
  );
}
