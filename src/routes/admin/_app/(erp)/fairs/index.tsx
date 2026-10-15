import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, useNavigate, useRouter } from "@tanstack/react-router";
import { Ban, CircleCheck, Tent } from "lucide-react";
import { useState } from "react";

import { DataTable } from "@/components/shared/admin/data-table";
import { DeleteRecordDialogs } from "@/components/shared/admin/delete-record-dialogs";
import { EditorSheet } from "@/components/shared/admin/editor-sheet";
import { FocusChip } from "@/components/shared/admin/focus-chip";
import { ListFilters } from "@/components/shared/admin/list-filters";
import { ListHeaderActions } from "@/components/shared/admin/list-header-actions";
import { ListToolbar } from "@/components/shared/admin/list-content";
import { PageHeader } from "@/components/shared/admin/page-header";
import { SearchableEmptyState } from "@/components/shared/admin/searchable-empty-state";
import {
  FAIR_PAGE_SIZE,
  fairColumns,
  fairDeleteBlock,
  fairTabs,
  type FairTab,
} from "@/components/erp/fairs/fair-columns";
import { FairForm } from "@/components/erp/fairs/fair-form";
import {
  FairCancelDialog,
  FairConfirmDialog,
  type FairRef,
} from "@/components/erp/fairs/fair-list-dialogs";
import { useDeleteRecords } from "@/hooks/shared/use-delete-records";
import { useEditorSheet } from "@/hooks/shared/use-editor-sheet";
import { useListState } from "@/hooks/shared/use-list-state";
import { can } from "@/lib/shared/auth/actions";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { fairFocusLabels, fairFocusSchema, type FairFocus } from "@/lib/erp/dashboard/focus";
import { deleteFair, listFairs } from "@/lib/erp/fairs/fairs.functions";
import {
  fairKindLabels,
  fairTitle,
  FairStatus,
  type FairKind,
  type FairListItem,
} from "@/lib/erp/fairs/types";
import { sortRequest } from "@/lib/shared/list-sort";
import { listTableProps, rowActionsFor } from "@/lib/shared/list-table";
import { listAssignees } from "@/lib/erp/orders/orders.functions";
import { ALL } from "@/lib/shared/enums";

export const Route = createFileRoute("/admin/_app/(erp)/fairs/")({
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
  const queryClient = useQueryClient();
  const auth = useAuth();
  const canDelete = can(auth, "fairs.delete");

  const navigate = useNavigate({ from: Route.fullPath });
  const { focus } = Route.useSearch();
  const list = useListState<FairTab>(focus === "balance" ? "held" : "active");
  const [kind, setKind] = useState<FairKind | typeof ALL>(ALL);
  // A new fair opens its own page, where the rest of the preparation is done.
  const sheet = useEditorSheet<FairListItem>(["fairs"], {
    onCreated: (id) => router.navigate({ to: "/admin/fairs/$fairId", params: { fairId: id } }),
  });

  const { data: assignees } = useQuery({
    queryKey: ["assignees"],
    queryFn: () => listAssignees(),
  });

  const query = useQuery({
    queryKey: ["fairs", list.status, focus, kind, list.debouncedSearch, list.page, list.sort],
    queryFn: () =>
      listFairs({
        data: {
          page: list.page,
          pageSize: FAIR_PAGE_SIZE,
          status: list.status,
          search: list.debouncedSearch || undefined,
          includeArchived: list.status === ALL,
          ...(focus ? { focus } : {}),
          ...(kind !== ALL ? { kind } : {}),
          ...sortRequest(list.sort),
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
      removed: (fair) => `Feira «${fair.name}» excluída.`,
      removedMany: (count) => (count === 1 ? "1 feira excluída." : `${count} feiras excluídas.`),
      failed: "Não foi possível excluir. Verifique sua conexão e tente novamente.",
      failedMany: (count) =>
        `${count} feira(s) não excluída(s). Só se excluem edições sem vendas, encomendas, despesas nem movimentos.`,
    },
  });

  // Confirm (still being evaluated or applied for) and cancel (not finished yet), as on the page.
  const [confirming, setConfirming] = useState<FairRef | null>(null);
  const [cancelling, setCancelling] = useState<FairRef | null>(null);
  const canUpdate = can(auth, "fairs.update");
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["fairs"] });
  const baseActions = rowActionsFor<FairListItem>({
    onEdit: canUpdate
      ? (fair) => void router.navigate({ to: "/admin/fairs/$fairId", params: { fairId: fair.id } })
      : undefined,
    onDelete: canDelete ? records.setRemoving : undefined,
    deleteBlockedReason: fairDeleteBlock,
  });
  const actions = (fair: FairListItem) => {
    const ref = { id: fair.id, title: fairTitle(fair) };
    const open = fair.status === FairStatus.Evaluating || fair.status === FairStatus.Applied;
    return [
      ...(baseActions?.(fair) ?? []),
      ...(canUpdate && open
        ? [
            {
              id: "confirm",
              label: "Confirmar",
              icon: CircleCheck,
              onSelect: () => setConfirming(ref),
            },
          ]
        : []),
      ...(canDelete && (open || fair.status === FairStatus.Confirmed)
        ? [
            {
              id: "cancel",
              label: "Cancelar",
              icon: Ban,
              destructive: true,
              onSelect: () => setCancelling(ref),
            },
          ]
        : []),
    ];
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Feiras"
        description="Cada edição é um registro próprio: candidatura, preparação, estoque levado, vendas, despesas e balanço."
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
        extra={
          <ListFilters
            groups={[
              {
                id: "kind",
                label: "Tipo",
                value: kind,
                defaultValue: ALL,
                options: [
                  { value: ALL, label: "Todos os tipos" },
                  ...(Object.keys(fairKindLabels) as FairKind[]).map((item) => ({
                    value: item,
                    label: fairKindLabels[item],
                  })),
                ],
                onChange: (value) => {
                  setKind(value as FairKind | typeof ALL);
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
        caption="Feiras"
        columns={fairColumns}
        rowKey={(fair) => fair.id}
        rowLabel={(fair) => fair.name}
        actions={actions}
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
            emptyDescription="Registre uma feira para preparar o estoque, vender no modo feira e fazer o balanço."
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

      <FairConfirmDialog fair={confirming} onClose={() => setConfirming(null)} onDone={refresh} />
      <FairCancelDialog fair={cancelling} onClose={() => setCancelling(null)} onDone={refresh} />

      <DeleteRecordDialogs
        records={records}
        single={{
          title: "Excluir feira?",
          confirmLabel: "Excluir feira",
          description: (fair) =>
            `A edição «${fair.name}» é excluída definitivamente. Só é possível sem vendas, encomendas, despesas nem movimentos.`,
        }}
        bulk={{
          title: "Excluir feiras selecionadas?",
          confirmLabel: "Excluir selecionadas",
          description: (count) => (
            <p>
              Serão processadas {count} feiras. As que tiverem vendas, encomendas, despesas ou
              movimentos não serão excluídas e continuarão selecionadas.
            </p>
          ),
        }}
      />
    </div>
  );
}
