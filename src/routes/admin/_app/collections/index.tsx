import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { Layers } from "lucide-react";

import { DataTable } from "@/components/admin/data-table";
import { DeleteRecordDialogs } from "@/components/admin/delete-record-dialogs";
import { EditorSheet } from "@/components/admin/editor-sheet";
import { ListToolbar } from "@/components/admin/list-content";
import { ListHeaderActions } from "@/components/admin/list-header-actions";
import { PageHeader } from "@/components/admin/page-header";
import { SearchableEmptyState } from "@/components/admin/searchable-empty-state";
import {
  COLLECTION_PAGE_SIZE,
  collectionColumns,
  collectionDeleteBlock,
  collectionTabs,
  type CollectionTab,
} from "@/components/catalog/collection-columns";
import { CollectionForm } from "@/components/catalog/collection-form";
import { useDeleteRecords } from "@/hooks/use-delete-records";
import { useEditorSheet } from "@/hooks/use-editor-sheet";
import { useListState } from "@/hooks/use-list-state";
import { useCollectionThumbs } from "@/hooks/use-thumbs";
import { can } from "@/lib/auth/actions";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import { useAuth } from "@/lib/auth/use-auth";
import { deleteCollection, listCollections } from "@/lib/catalog/collections.functions";
import type { Collection } from "@/lib/catalog/types";
import { sortRequest } from "@/lib/list-sort";
import { listTableProps, rowActionsFor } from "@/lib/list-table";

export const Route = createFileRoute("/admin/_app/collections/")({
  head: adminHead("Coleções"),
  beforeLoad: ({ context }) => requireAction(context, "collections.view"),
  component: CollectionsPage,
});

function CollectionsPage() {
  const auth = useAuth();
  const router = useRouter();
  const canDelete = can(auth, "collections.delete");

  const list = useListState<CollectionTab>("active");
  const sheet = useEditorSheet<Collection>(["collections"]);

  const query = useQuery({
    queryKey: ["collections", list.status, list.debouncedSearch, list.page, list.sort],
    queryFn: () =>
      listCollections({
        data: {
          page: list.page,
          pageSize: COLLECTION_PAGE_SIZE,
          status: list.status,
          search: list.debouncedSearch || undefined,
          ...sortRequest(list.sort),
        },
      }),
    placeholderData: keepPreviousData,
  });
  const table = listTableProps({ query, list, pageSize: COLLECTION_PAGE_SIZE });
  const thumbs = useCollectionThumbs(table.rows.map((row) => row.id));

  const records = useDeleteRecords<Collection>({
    queryKey: ["collections"],
    deleteRecord: (id) => deleteCollection({ data: { id } }),
    list: { ...list, pageSize: COLLECTION_PAGE_SIZE, total: table.pagination.total },
    messages: {
      removed: (collection) => `Coleção «${collection.name}» eliminada.`,
      removedMany: (count) =>
        count === 1 ? "1 coleção eliminada." : `${count} coleções eliminadas.`,
      failed: "Não foi possível eliminar. Verifique a ligação e tente novamente.",
      failedMany: (count) =>
        `${count} coleção(ões) não eliminada(s). Coleções com produtos associados têm de ser arquivadas.`,
    },
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Coleções"
        description="Agrupamentos criativos das suas peças, que podem juntar prints, postais e outros produtos."
        breadcrumbs={[{ label: "Catálogo" }, { label: "Coleções" }]}
        actions={
          <ListHeaderActions
            createLabel="Nova coleção"
            canCreate={can(auth, "collections.create")}
            onCreate={() => sheet.open()}
            canDelete={canDelete}
            selectedCount={records.selectedIds.length}
            deleting={records.deleting}
            onDeleteSelected={() => records.setConfirmBulk(true)}
          />
        }
      />

      <ListToolbar<CollectionTab>
        tabs={collectionTabs}
        status={list.status}
        onStatusChange={list.setStatus}
        search={list.search}
        onSearchChange={list.setSearch}
        placeholder="Pesquisar por nome"
      />

      <DataTable
        {...table}
        refreshing={table.refreshing || records.deleting}
        caption="Coleções do catálogo"
        columns={collectionColumns(thumbs)}
        rowKey={(collection) => collection.id}
        rowLabel={(collection) => collection.name}
        actions={rowActionsFor<Collection>({
          onEdit: can(auth, "collections.update")
            ? (collection) =>
                void router.navigate({
                  to: "/admin/collections/$collectionId",
                  params: { collectionId: collection.id },
                })
            : undefined,
          onDelete: canDelete ? records.setRemoving : undefined,
          deleteBlockedReason: collectionDeleteBlock,
        })}
        selection={
          canDelete
            ? {
                selectedIds: records.selectedIds,
                onChange: records.setSelectedIds,
                disabled: records.deleting,
                rowDisabledReason: collectionDeleteBlock,
              }
            : undefined
        }
        empty={
          <SearchableEmptyState
            icon={Layers}
            search={list.debouncedSearch}
            onClearSearch={() => list.setSearch("")}
            emptyTitle="Ainda não há coleções"
            emptyDescription="Crie uma coleção para agrupar peças ligadas por um lugar, uma história ou um tema."
          />
        }
      />

      <EditorSheet
        open={sheet.editor !== null}
        onClose={() => void sheet.close()}
        restoreFocus={sheet.restoreFocus}
        title="Nova coleção"
        description="Agrupe peças ligadas por um lugar, uma história ou um tema."
        formId="collection-editor-form"
        busy={sheet.formState.busy}
      >
        {sheet.editor ? (
          <CollectionForm
            id="collection-editor-form"
            onSaved={() => sheet.saved()}
            onStateChange={sheet.setFormState}
          />
        ) : null}
      </EditorSheet>

      <DeleteRecordDialogs
        records={records}
        single={{
          title: "Eliminar coleção?",
          confirmLabel: "Eliminar coleção",
          description: (collection) =>
            `A coleção «${collection.name}» será eliminada. Coleções com produtos associados não podem ser eliminadas; nesse caso, arquive a coleção.`,
        }}
        bulk={{
          title: "Eliminar coleções selecionadas?",
          confirmLabel: "Eliminar selecionadas",
          description: (count) => (
            <p>
              Serão processadas {count} coleções. As que tiverem produtos associados não serão
              eliminadas e continuarão selecionadas para que possa arquivá-las na respetiva ficha.
            </p>
          ),
        }}
      />
    </div>
  );
}
