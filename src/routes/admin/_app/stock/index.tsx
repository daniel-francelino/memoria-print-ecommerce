import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { ArrowLeftRight, Boxes } from "lucide-react";
import { useState } from "react";

import { DataTable } from "@/components/admin/data-table";
import { DeleteRecordDialogs } from "@/components/admin/delete-record-dialogs";
import { EditorSheet } from "@/components/admin/editor-sheet";
import { ListFilters } from "@/components/admin/list-filters";
import { ListHeaderActions } from "@/components/admin/list-header-actions";
import { ListToolbar } from "@/components/admin/list-content";
import { PageHeader } from "@/components/admin/page-header";
import { SearchableEmptyState } from "@/components/admin/searchable-empty-state";
import { StockItemForm } from "@/components/stock/item-form";
import { StockAdjustDialog } from "@/components/stock/stock-adjust-dialog";
import {
  STOCK_PAGE_SIZE,
  stockColumns,
  stockDeleteBlock,
  stockTabs,
  type StockTab,
} from "@/components/stock/stock-columns";
import { useDeleteRecords } from "@/hooks/use-delete-records";
import { useEditorSheet } from "@/hooks/use-editor-sheet";
import { useListState } from "@/hooks/use-list-state";
import { useVariantThumbs } from "@/hooks/use-thumbs";
import { can } from "@/lib/auth/actions";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import { useAuth } from "@/lib/auth/use-auth";
import { ALL, type All } from "@/lib/enums";
import { sortRequest } from "@/lib/list-sort";
import { listTableProps, rowActionsFor } from "@/lib/list-table";
import { deleteStockItem, listStock, listStockCollections } from "@/lib/stock/stock.functions";
import {
  StockAvailability,
  StockStatus,
  stockKindLabels,
  type StockItem,
  type StockKind,
} from "@/lib/stock/types";

export const Route = createFileRoute("/admin/_app/stock/")({
  head: adminHead("Stock"),
  beforeLoad: ({ context }) => requireAction(context, "stock.view"),
  // Availability the dashboard narrowed the list to.
  validateSearch: (
    search: Record<string, unknown>,
  ): {
    availability?: typeof StockAvailability.Low | typeof StockAvailability.Empty | undefined;
  } => ({
    availability:
      search["availability"] === StockAvailability.Low ||
      search["availability"] === StockAvailability.Empty
        ? search["availability"]
        : undefined,
  }),
  component: StockPage,
});

type Availability = All | StockAvailability;

function StockPage() {
  const router = useRouter();
  const auth = useAuth();
  const canManage = can(auth, "stock.manage_items");
  const canAdjust = can(auth, "stock.adjust");

  const list = useListState<StockTab>(StockStatus.Active);
  // A new item opens its own page, where the first entry is registered.
  const sheet = useEditorSheet<StockItem>(["stock"], {
    onCreated: (id) =>
      router.navigate({ to: "/admin/stock/$stockItemId", params: { stockItemId: id } }),
  });
  const [kind, setKind] = useState<All | StockKind>(ALL);
  const initial = Route.useSearch().availability;
  const [availability, setAvailability] = useState<Availability>(initial ?? ALL);

  const [collectionId, setCollectionId] = useState<string>(ALL);
  const collectionsQuery = useQuery({
    queryKey: ["stock-collections"],
    queryFn: () => listStockCollections(),
    staleTime: 5 * 60_000,
  });
  const collections = collectionsQuery.data?.ok ? collectionsQuery.data.collections : [];

  const query = useQuery({
    queryKey: [
      "stock",
      list.status,
      kind,
      availability,
      collectionId,
      list.debouncedSearch,
      list.page,
      list.sort,
    ],
    queryFn: () =>
      listStock({
        data: {
          page: list.page,
          pageSize: STOCK_PAGE_SIZE,
          status: list.status,
          kind,
          availability,
          collectionId,
          search: list.debouncedSearch || undefined,
          ...sortRequest(list.sort),
        },
      }),
    placeholderData: keepPreviousData,
  });
  const table = listTableProps({ query, list, pageSize: STOCK_PAGE_SIZE });
  // Finished products show the image of their variation; packaging and materials have none.
  const thumbs = useVariantThumbs(
    table.rows.flatMap((row) => (row.variantId ? [row.variantId] : [])),
  );

  const records = useDeleteRecords<StockItem>({
    queryKey: ["stock"],
    deleteRecord: (id) => deleteStockItem({ data: { id } }),
    list: { ...list, pageSize: STOCK_PAGE_SIZE, total: table.pagination.total },
    messages: {
      removed: (item) => `Item «${item.name}» excluído.`,
      removedMany: (count) => (count === 1 ? "1 item excluído." : `${count} itens excluídos.`),
      failed: "Não foi possível excluir. Verifique sua conexão e tente novamente.",
      failedMany: (count) =>
        `${count} item(ns) não excluído(s). Itens com movimentos ou reservas precisam ser inativados.`,
    },
  });

  // Quick adjustment: counted items that are active, for who may register movements.
  const [adjusting, setAdjusting] = useState<StockItem | null>(null);
  const baseActions = rowActionsFor<StockItem>({
    onEdit: (item) =>
      void router.navigate({
        to: "/admin/stock/$stockItemId",
        params: { stockItemId: item.id },
      }),
    onDelete: canManage ? records.setRemoving : undefined,
    deleteBlockedReason: stockDeleteBlock,
  });
  const actions = canAdjust
    ? (item: StockItem) => [
        ...(item.tracked && item.status === StockStatus.Active
          ? [
              {
                id: "adjust",
                label: "Ajustar estoque",
                icon: ArrowLeftRight,
                onSelect: setAdjusting,
              },
            ]
          : []),
        ...(baseActions?.(item) ?? []),
      ]
    : baseActions;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Stock"
        description="Quanto há, quanto está reservado e quanto está disponível: produtos acabados, embalagens e materiais."
        breadcrumbs={[{ label: "Operação" }, { label: "Stock" }]}
        actions={
          <ListHeaderActions
            createLabel="Novo item"
            canCreate={canManage}
            onCreate={() => sheet.open()}
            canDelete={canManage}
            selectedCount={records.selectedIds.length}
            deleting={records.deleting}
            onDeleteSelected={() => records.setConfirmBulk(true)}
          />
        }
      />

      <ListToolbar<StockTab>
        tabs={stockTabs}
        status={list.status}
        onStatusChange={list.setStatus}
        search={list.search}
        onSearchChange={list.setSearch}
        placeholder="Pesquisar por nome ou SKU"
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
                  ...(Object.keys(stockKindLabels) as StockKind[]).map((item) => ({
                    value: item,
                    label: stockKindLabels[item],
                  })),
                ],
                onChange: (value) => {
                  setKind(value as All | StockKind);
                  list.setPage(1);
                },
              },
              {
                id: "collection",
                label: "Coleção",
                value: collectionId,
                defaultValue: ALL,
                options: [
                  { value: ALL, label: "Todas as coleções" },
                  ...collections.map((item) => ({ value: item.id, label: item.name })),
                ],
                onChange: (value) => {
                  setCollectionId(value);
                  list.setPage(1);
                },
              },
              {
                id: "availability",
                label: "Disponibilidade",
                value: availability,
                defaultValue: ALL,
                options: [
                  { value: ALL, label: "Toda a disponibilidade" },
                  { value: StockAvailability.Low, label: "Estoque baixo" },
                  { value: StockAvailability.Empty, label: "Sem disponibilidade" },
                  { value: StockAvailability.Ok, label: "Disponível" },
                ],
                onChange: (value) => {
                  setAvailability(value as Availability);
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
        caption="Itens de estoque"
        columns={stockColumns(thumbs)}
        rowKey={(item) => item.id}
        rowLabel={(item) => item.name}
        actions={actions}
        selection={
          canManage
            ? {
                selectedIds: records.selectedIds,
                onChange: records.setSelectedIds,
                disabled: records.deleting,
                rowDisabledReason: stockDeleteBlock,
              }
            : undefined
        }
        empty={
          <SearchableEmptyState
            icon={Boxes}
            search={list.debouncedSearch}
            onClearSearch={() => list.setSearch("")}
            emptyTitle={
              list.status === StockStatus.Inactive
                ? "Não há itens inativos"
                : "Ainda não há itens de estoque"
            }
            emptyDescription="Os produtos acabados aparecem quando uma variação é fornecida por estoque; crie aqui embalagens e materiais."
            noResultsDescription="Tente outro nome ou SKU, ou altere os filtros."
          />
        }
      />

      <EditorSheet
        open={sheet.editor !== null}
        onClose={() => void sheet.close()}
        restoreFocus={sheet.restoreFocus}
        title="Novo item de estoque"
        description="Embalagens e materiais. O item nasce sem quantidade: a primeira entrada é um movimento."
        formId="stock-editor-form"
        busy={sheet.formState.busy}
      >
        {sheet.editor ? (
          <StockItemForm
            id="stock-editor-form"
            onSaved={sheet.saved}
            onStateChange={sheet.setFormState}
          />
        ) : null}
      </EditorSheet>

      <StockAdjustDialog item={adjusting} onClose={() => setAdjusting(null)} />

      <DeleteRecordDialogs
        records={records}
        single={{
          title: "Excluir item?",
          confirmLabel: "Excluir item",
          description: (item) =>
            `O item «${item.name}» será excluído de forma definitiva. Só é possível se nunca teve movimentos nem reservas; caso contrário, inative-o na ficha.`,
        }}
        bulk={{
          title: "Excluir itens selecionados?",
          confirmLabel: "Excluir selecionados",
          description: (count) => (
            <p>
              Serão processados {count} itens. Os que já tiveram movimentos ou reservas não serão
              excluídos e continuarão selecionados para que possa inativá-los na respectiva ficha.
            </p>
          ),
        }}
      />
    </div>
  );
}
