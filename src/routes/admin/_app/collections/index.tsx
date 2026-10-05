import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute, useRouter } from "@tanstack/react-router";
import { Layers, Pencil, Plus, Save, Shapes, Trash2, X } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import {
  DataTable,
  type DataTableAction,
  type DataTableColumn,
} from "@/components/admin/data-table";
import { EmptyState } from "@/components/admin/empty-state";
import { ListToolbar, listFailure } from "@/components/admin/list-content";
import { PageHeader } from "@/components/admin/page-header";
import { CollectionForm } from "@/components/catalog/collection-form";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { MediaThumb } from "@/components/media/media-thumb";
import { useListState } from "@/hooks/use-list-state";
import { UNSAVED_MESSAGE } from "@/hooks/use-unsaved-changes";
import { getCollectionThumbs } from "@/lib/media/links.functions";

import { can } from "@/lib/auth/actions";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import { useAuth } from "@/lib/auth/use-auth";
import { deleteCollection, listCollections } from "@/lib/catalog/collections.functions";
import { collectionStatusLabels, type Collection } from "@/lib/catalog/types";
import { formatDate } from "@/lib/format";

export const Route = createFileRoute("/admin/_app/collections/")({
  head: adminHead("Coleções"),
  beforeLoad: ({ context }) => requireAction(context, "collections.view"),
  component: CollectionsPage,
});

const PAGE_SIZE = 10;
type Tab = "all" | "draft" | "active" | "archived";

function CollectionsPage() {
  const auth = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();
  const list = useListState<Tab>("all");
  const [editorOpen, setEditorOpen] = useState(false);
  const [formState, setFormState] = useState({ dirty: false, busy: false });
  const [removing, setRemoving] = useState<Collection | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const deleteLock = useRef(false);
  const bulkDeleteLock = useRef(false);
  const editorTrigger = useRef<HTMLElement | null>(null);

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["collections", list.status, list.debouncedSearch, list.page],
    queryFn: () =>
      listCollections({
        data: {
          page: list.page,
          pageSize: PAGE_SIZE,
          status: list.status,
          search: list.debouncedSearch || undefined,
        },
      }),
    placeholderData: keepPreviousData,
  });

  const { data: thumbs } = useQuery({
    queryKey: ["collection-thumbs", data?.ok ? data.rows.map((row) => row.id) : []],
    queryFn: () =>
      getCollectionThumbs({
        data: { collectionIds: data?.ok ? data.rows.map((row) => row.id) : [] },
      }),
    enabled: !!data?.ok && data.rows.length > 0,
  });
  const thumbOf = (id: string) => (thumbs?.ok ? thumbs.thumbs[id] : undefined);

  function openEditor() {
    editorTrigger.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setFormState({ dirty: false, busy: false });
    setEditorOpen(true);
  }

  function closeEditor() {
    if (formState.busy) return;
    if (formState.dirty && !window.confirm(UNSAVED_MESSAGE)) return;
    setEditorOpen(false);
  }

  async function saved() {
    setEditorOpen(false);
    await queryClient.invalidateQueries({ queryKey: ["collections"] });
  }

  async function remove() {
    if (!removing || deleteLock.current) return false;
    deleteLock.current = true;
    setDeleting(true);
    try {
      const result = await deleteCollection({ data: { id: removing.id } });
      if (!result.ok) {
        toast.error(result.message);
        return false;
      }
      toast.success(`Coleção «${removing.name}» eliminada.`);
      setSelectedIds((current) => current.filter((id) => id !== removing.id));
      if (data?.ok && data.rows.length === 1 && list.page > 1) list.setPage(list.page - 1);
      await queryClient.invalidateQueries({ queryKey: ["collections"] });
      return true;
    } catch {
      toast.error("Não foi possível eliminar. Verifique a ligação e tente novamente.");
      return false;
    } finally {
      deleteLock.current = false;
      setDeleting(false);
    }
  }

  async function removeSelected() {
    if (selectedIds.length === 0 || bulkDeleteLock.current) return false;
    bulkDeleteLock.current = true;
    setDeleting(true);
    const failedIds: string[] = [];
    let removedCount = 0;
    try {
      for (const id of selectedIds) {
        try {
          const result = await deleteCollection({ data: { id } });
          if (result.ok) removedCount += 1;
          else failedIds.push(id);
        } catch {
          failedIds.push(id);
        }
      }

      setSelectedIds(failedIds);
      if (removedCount > 0) {
        toast.success(
          removedCount === 1 ? "1 coleção eliminada." : `${removedCount} coleções eliminadas.`,
        );
      }
      if (failedIds.length > 0) {
        toast.error(
          `${failedIds.length} coleção(ões) não eliminada(s). Coleções com produtos associados têm de ser arquivadas.`,
        );
      }
      if (data?.ok && removedCount > 0) {
        const lastPage = Math.max(1, Math.ceil((data.total - removedCount) / PAGE_SIZE));
        if (list.page > lastPage) list.setPage(lastPage);
      }
      if (removedCount === 0) return false;
      await queryClient.invalidateQueries({ queryKey: ["collections"] });
      return true;
    } finally {
      bulkDeleteLock.current = false;
      setDeleting(false);
    }
  }

  function rowActions(): DataTableAction<Collection>[] {
    const actions: DataTableAction<Collection>[] = [];
    if (can(auth, "collections.update")) {
      actions.push({
        id: "edit",
        label: "Editar",
        icon: Pencil,
        onSelect: (collection) =>
          void router.navigate({
            to: "/admin/collections/$collectionId",
            params: { collectionId: collection.id },
          }),
      });
    }
    if (can(auth, "collections.delete")) {
      actions.push({
        id: "delete",
        label: "Eliminar",
        icon: Trash2,
        destructive: true,
        onSelect: setRemoving,
      });
    }
    return actions;
  }

  const columns: DataTableColumn<Collection>[] = [
    {
      id: "name",
      label: "Coleção",
      cell: (collection) => (
        <div className="flex min-w-56 items-center gap-3">
          <MediaThumb
            url={thumbOf(collection.id)}
            alt=""
            className="size-12 shrink-0 rounded-md"
          />
          <div className="min-w-0">
            <Link
              to="/admin/collections/$collectionId"
              params={{ collectionId: collection.id }}
              className="font-medium text-azul underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {collection.name}
            </Link>
            {collection.description ? (
              <p className="mt-1 max-w-md truncate text-sm text-muted-foreground">
                {collection.description}
              </p>
            ) : null}
          </div>
        </div>
      ),
    },
    {
      id: "products",
      label: "Produtos",
      cell: (collection) =>
        collection.productCount === null
          ? "—"
          : collection.productCount === 1
            ? "1 produto"
            : `${collection.productCount} produtos`,
    },
    {
      id: "launchDate",
      label: "Lançamento",
      cell: (collection) => (collection.launchDate ? formatDate(collection.launchDate) : "—"),
    },
    {
      id: "status",
      label: "Estado",
      cell: (collection) => (
        <Badge variant="outline">{collectionStatusLabels[collection.status]}</Badge>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Coleções"
        description="Agrupamentos criativos das suas peças, que podem juntar prints, postais e outros produtos."
        breadcrumbs={[{ label: "Catálogo" }, { label: "Coleções" }]}
        actions={
          can(auth, "collections.create") ? (
            <Button onClick={openEditor}>
              <Plus aria-hidden="true" />
              Nova coleção
            </Button>
          ) : null
        }
      />

      <ListToolbar<Tab>
        tabs={[
          { value: "all", label: "Todas" },
          { value: "draft", label: "Rascunho" },
          { value: "active", label: "Ativas" },
          { value: "archived", label: "Arquivadas" },
        ]}
        status={list.status}
        onStatusChange={list.setStatus}
        search={list.search}
        onSearchChange={list.setSearch}
        placeholder="Pesquisar por nome"
      />

      <ListContent
        isLoading={isLoading}
        isStale={isFetching}
        failure={listFailure(data, isLoading)}
        onRetry={() => void refetch()}
        rows={data?.ok ? data.rows : []}
        search={list.debouncedSearch}
        onClearSearch={() => list.setSearch("")}
        emptyIcon={Layers}
        emptyTitle="Ainda não há coleções"
        emptyDescription="Crie uma coleção para agrupar peças ligadas por um lugar, uma história ou um tema."
        renderRow={(collection) => (
          <li key={collection.id}>
            <Link
              to="/admin/collections/$collectionId"
              params={{ collectionId: collection.id }}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card p-4 transition-colors hover:bg-accent"
            >
              <span className="flex min-w-0 items-center gap-3">
                <MediaThumb
                  url={thumbOf(collection.id)}
                  alt=""
                  className="size-14 shrink-0 rounded-md"
                />
                <span className="min-w-0">
                  <span className="block font-medium text-foreground">{collection.name}</span>
                  <span className="block text-sm text-muted-foreground">
                    {collection.productCount === null
                      ? "Produtos indisponíveis para o seu perfil"
                      : collection.productCount === 1
                        ? "1 produto"
                        : `${collection.productCount} produtos`}
                    {collection.launchDate
                      ? ` · Lançamento ${formatDate(collection.launchDate)}`
                      : ""}
                  </span>
                </span>
              </span>
              <Badge variant="outline">{collectionStatusLabels[collection.status]}</Badge>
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
      <Sheet
        open={editorOpen}
        onOpenChange={(open) => {
          if (!open) closeEditor();
        }}
      >
        <SheetContent
          overlayClassName="bg-argila/40"
          className="flex h-full w-full flex-col gap-0 p-0 sm:max-w-xl"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            editorTrigger.current?.focus();
          }}
        >
          <SheetHeader className="shrink-0 px-6 pb-6 pt-6 pr-14 text-left">
            <SheetTitle>Nova coleção</SheetTitle>
            <SheetDescription>
              Agrupe peças ligadas por um lugar, uma história ou um tema.
            </SheetDescription>
          </SheetHeader>
          <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-6">
            {editorOpen ? (
              <CollectionForm
                id="collection-editor-form"
                onSaved={saved}
                onStateChange={setFormState}
              />
            ) : null}
          </div>
          <SheetFooter className="shrink-0 border-t border-border px-6 py-4 sm:justify-end sm:space-x-0">
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" onClick={closeEditor} disabled={formState.busy}>
                <X aria-hidden="true" />
                Cancelar
              </Button>
              <Button type="submit" form="collection-editor-form" disabled={formState.busy}>
                <Save aria-hidden="true" />
                {formState.busy ? "A salvar…" : "Salvar"}
              </Button>
            </div>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </div>
  );
}
