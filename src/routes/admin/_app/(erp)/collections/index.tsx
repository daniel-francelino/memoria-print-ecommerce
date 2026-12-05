import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { Layers } from "lucide-react";
import { DataTable } from "@/components/shared/admin/data-table";
import { DeleteRecordDialogs } from "@/components/shared/admin/delete-record-dialogs";
import { EditorSheet } from "@/components/shared/admin/editor-sheet";
import { ListToolbar } from "@/components/shared/admin/list-content";
import { ListHeaderActions } from "@/components/shared/admin/list-header-actions";
import { PageHeader } from "@/components/shared/admin/page-header";
import { SearchableEmptyState } from "@/components/shared/admin/searchable-empty-state";
import {
  COLLECTION_PAGE_SIZE,
  collectionColumns,
  collectionDeleteBlock,
  collectionTabs,
  type CollectionTab,
} from "@/components/erp/catalog/collection-columns";
import { CollectionForm } from "@/components/erp/catalog/collection-form";
import { useDeleteRecords } from "@/hooks/shared/use-delete-records";
import { useEditorSheet } from "@/hooks/shared/use-editor-sheet";
import { useListState } from "@/hooks/shared/use-list-state";
import { useCollectionThumbs } from "@/hooks/erp/catalog/use-thumbs";
import { Action, can } from "@/lib/shared/auth/actions";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { deleteCollection, listCollections } from "@/lib/erp/catalog/collections.functions";
import type { Collection } from "@/lib/erp/catalog/types";
import { sortRequest } from "@/lib/shared/list-sort";
import { listTableProps, rowActionsFor } from "@/lib/shared/list-table";
import { QueryKey } from "@/lib/shared/query-keys";

export const Route = createFileRoute("/admin/_app/(erp)/collections/")({
  head: adminHead("Coleções"),
  beforeLoad: ({ context }) => requireAction(context, Action.Collections.View),
  component: CollectionsPage,
});

function CollectionsPage() {
  const auth = useAuth();
  const router = useRouter();
  const canDelete = can(auth, Action.Collections.Delete);

  const list = useListState<CollectionTab>("active");
  const sheet = useEditorSheet<Collection>([QueryKey.Collections]);

  const query = useQuery({
    queryKey: [QueryKey.Collections, list.status, list.debouncedSearch, list.page, list.sort],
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
    queryKey: [QueryKey.Collections],
    deleteRecord: (id) => deleteCollection({ data: { id } }),
    list: { ...list, pageSize: COLLECTION_PAGE_SIZE, total: table.pagination.total },
    messages: {
      removed: (collection) => `Coleção «${collection.name}» excluída.`,
      removedMany: (count) =>
        count === 1 ? "1 coleção excluída." : `${count} coleções excluídas.`,
      failed: "Não foi possível excluir. Verifique sua conexão e tente novamente.",
      failedMany: (count) =>
        `${count} coleção(ões) não excluída(s). Coleções com produtos associados precisam ser arquivadas.`,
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
            canCreate={can(auth, Action.Collections.Create)}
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
          onEdit: can(auth, Action.Collections.Update)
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
          title: "Excluir coleção?",
          confirmLabel: "Excluir coleção",
          description: (collection) =>
            `A coleção «${collection.name}» será excluída. Coleções com produtos associados não podem ser excluídas; nesse caso, arquive a coleção.`,
        }}
        bulk={{
          title: "Excluir coleções selecionadas?",
          confirmLabel: "Excluir selecionadas",
          description: (count) => (
            <p>
              Serão processadas {count} coleções. As que tiverem produtos associados não serão
              excluídas e continuarão selecionadas para que possa arquivá-las na respectiva ficha.
            </p>
          ),
        }}
      />
    </div>
  );
}
