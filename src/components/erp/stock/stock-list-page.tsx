import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { ArrowLeftRight, Boxes } from "lucide-react";
import { useState } from "react";

import { DataTable } from "@/components/shared/admin/data-table";
import { DeleteRecordDialogs } from "@/components/shared/admin/delete-record-dialogs";
import { EditorSheet } from "@/components/shared/admin/editor-sheet";
import { ListFilters } from "@/components/shared/admin/list-filters";
import { ListHeaderActions } from "@/components/shared/admin/list-header-actions";
import { ListToolbar } from "@/components/shared/admin/list-content";
import { PageHeader } from "@/components/shared/admin/page-header";
import { SearchableEmptyState } from "@/components/shared/admin/searchable-empty-state";
import { StockItemForm } from "@/components/erp/stock/item-form";
import { StockAdjustDialog } from "@/components/erp/stock/stock-adjust-dialog";
import {
  STOCK_PAGE_SIZE,
  stockColumns,
  stockDeleteBlock,
  stockTabs,
  type StockTab,
} from "@/components/erp/stock/stock-columns";
import { useDeleteRecords } from "@/hooks/shared/use-delete-records";
import { useEditorSheet } from "@/hooks/shared/use-editor-sheet";
import { useListState } from "@/hooks/shared/use-list-state";
import { useVariantThumbs } from "@/hooks/erp/catalog/use-thumbs";
import { can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { ALL, type All } from "@/lib/shared/enums";
import { sortRequest } from "@/lib/shared/list-sort";
import { listTableProps, rowActionsFor } from "@/lib/shared/list-table";
import { deleteStockItem, listStock, listStockCollections } from "@/lib/erp/stock/stock.functions";
import {
  MATERIALS,
  StockAvailability,
  StockKind,
  StockStatus,
  stockKindLabels,
  type StockItem,
} from "@/lib/erp/stock/types";

/** The two stock screens: finished products (from variations) and materials/packaging (made here). */
export type StockScope = "products" | "materials";

type Availability = All | StockAvailability;

/**
 * Stock list of one scope. Products have no «new item» (they come from variations that are supplied
 * from stock) and filter by collection; materials and packaging are created here and filter by type.
 */
export function StockListPage({
  scope,
  availability: initialAvailability,
}: {
  scope: StockScope;
  /** Availability the dashboard narrowed the list to. */
  availability?: typeof StockAvailability.Low | typeof StockAvailability.Empty | undefined;
}) {
  const products = scope === "products";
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
  const [materialKind, setMaterialKind] = useState<typeof MATERIALS | StockKind>(MATERIALS);
  const kind = products ? StockKind.FinishedProduct : materialKind;
  const [availability, setAvailability] = useState<Availability>(initialAvailability ?? ALL);

  const [collectionId, setCollectionId] = useState<string>(ALL);
  const collectionsQuery = useQuery({
    queryKey: ["stock-collections"],
    queryFn: () => listStockCollections(),
    staleTime: 5 * 60_000,
    enabled: products,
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
        title={products ? "Stock de produtos" : "Stock de materiais"}
        description={
          products
            ? "Quanto há, quanto está reservado e quanto está disponível de cada produto acabado."
            : "Embalagens e materiais usados para produzir e entregar: saldo, mínimo e avisos de reposição."
        }
        breadcrumbs={[
          { label: "Operação" },
          { label: "Stock" },
          { label: products ? "Produtos" : "Materiais" },
        ]}
        actions={
          <ListHeaderActions
            createLabel="Novo item"
            canCreate={canManage && !products}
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
              ...(products
                ? [
                    {
                      id: "collection",
                      label: "Coleção",
                      value: collectionId,
                      defaultValue: ALL,
                      options: [
                        { value: ALL, label: "Todas as coleções" },
                        ...collections.map((item) => ({ value: item.id, label: item.name })),
                      ],
                      onChange: (value: string) => {
                        setCollectionId(value);
                        list.setPage(1);
                      },
                    },
                  ]
                : [
                    {
                      id: "kind",
                      label: "Tipo",
                      value: materialKind,
                      defaultValue: MATERIALS,
                      options: [
                        { value: MATERIALS, label: "Materiais e embalagens" },
                        { value: StockKind.Material, label: stockKindLabels[StockKind.Material] },
                        {
                          value: StockKind.Packaging,
                          label: stockKindLabels[StockKind.Packaging],
                        },
                      ],
                      onChange: (value: string) => {
                        setMaterialKind(value as typeof MATERIALS | StockKind);
                        list.setPage(1);
                      },
                    },
                  ]),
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
        caption={products ? "Produtos em estoque" : "Materiais em estoque"}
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
                : products
                  ? "Ainda não há produtos em estoque"
                  : "Ainda não há materiais"
            }
            emptyDescription={
              products
                ? "Os produtos acabados aparecem aqui quando uma variação é fornecida por estoque."
                : "Crie as embalagens e os materiais que usa para produzir e entregar."
            }
            noResultsDescription="Tente outro nome ou SKU, ou altere os filtros."
          />
        }
      />

      <EditorSheet
        open={sheet.editor !== null}
        onClose={() => void sheet.close()}
        restoreFocus={sheet.restoreFocus}
        title="Novo material"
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
