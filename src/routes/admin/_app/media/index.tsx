import { DndContext } from "@dnd-kit/core";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { BrushCleaning, FolderInput, FolderPlus, Images, Upload } from "lucide-react";
import { useState } from "react";

import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { IconButton } from "@/components/admin/icon-button";
import { ListToolbar } from "@/components/admin/list-content";
import { ListFilters } from "@/components/admin/list-filters";
import { PageHeader } from "@/components/admin/page-header";
import { PaginationBar } from "@/components/admin/pagination-bar";
import { EmptyState } from "@/components/admin/empty-state";
import { FolderNameDialog, type FolderDialogState } from "@/components/media/folder-name-dialog";
import { MediaAssetCard } from "@/components/media/media-asset-card";
import { DraggableAsset, MediaDragOverlay } from "@/components/media/media-dnd";
import { FolderTrail } from "@/components/media/media-folder-parts";
import { MediaFolderGrid } from "@/components/media/media-folder-grid";
import { MediaGrid } from "@/components/media/media-grid";
import { MediaUploadDialog } from "@/components/media/media-upload-dialog";
import { MoveMediaDialog } from "@/components/media/move-media-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { useIdSelection } from "@/hooks/use-id-selection";
import { useListState } from "@/hooks/use-list-state";
import { useMediaDragMove } from "@/hooks/use-media-drag-move";
import { useMediaFolders } from "@/hooks/use-media-folders";
import { useServerAction } from "@/hooks/use-server-action";
import { can } from "@/lib/auth/actions";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import { useAuth } from "@/lib/auth/use-auth";
import type { MediaKind } from "@/lib/media/limits";
import { cleanupAbandonedUploads, deleteMediaFolder, listMedia } from "@/lib/media/media.functions";
import type { MediaFolder } from "@/lib/media/types";

export const Route = createFileRoute("/admin/_app/media/")({
  head: adminHead("Multimédia"),
  beforeLoad: ({ context }) => requireAction(context, "media.view"),
  // The open folder lives in the URL: it can be shared and survives a refresh.
  validateSearch: (search: Record<string, unknown>): { folder?: string | undefined } => ({
    folder:
      typeof search["folder"] === "string" && /^[0-9a-f-]{36}$/i.test(search["folder"])
        ? (search["folder"] as string)
        : undefined,
  }),
  component: MediaPage,
});

const PAGE_SIZE = 24;
const GRID = "grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6";
type Tab = "active" | "archived" | "all";
type KindFilter = MediaKind | "all";

function MediaPage() {
  const auth = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate({ from: Route.fullPath });
  const { folder: folderId } = Route.useSearch();
  const canUpdate = can(auth, "media.update");
  const canDelete = can(auth, "media.delete");

  const list = useListState<Tab>("active");
  const [usage, setUsage] = useState<"all" | "unused">("all");
  const [kind, setKind] = useState<KindFilter>("all");
  const selection = useIdSelection();
  const searching = list.debouncedSearch !== "";

  const [uploading, setUploading] = useState(false);
  const [moving, setMoving] = useState(false);
  const [confirmCleanup, setConfirmCleanup] = useState(false);
  const [folderDialog, setFolderDialog] = useState<FolderDialogState>(null);
  const [removingFolder, setRemovingFolder] = useState<MediaFolder | null>(null);

  const { folders, current, trail, children } = useMediaFolders(folderId);

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: [
      "media",
      list.status,
      usage,
      kind,
      list.debouncedSearch,
      list.page,
      folderId ?? null,
    ],
    queryFn: () =>
      listMedia({
        data: {
          page: list.page,
          pageSize: PAGE_SIZE,
          status: list.status,
          usage,
          search: list.debouncedSearch || undefined,
          folderId: folderId ?? null,
          ...(kind !== "all" ? { kind } : {}),
        },
      }),
    placeholderData: keepPreviousData,
  });
  const items = data?.ok ? data.rows : [];
  const pageIds = items.map((item) => item.id);
  const allSelected = pageIds.length > 0 && pageIds.every(selection.has);

  const refreshAll = async () => {
    await queryClient.invalidateQueries({ queryKey: ["media"] });
    await queryClient.invalidateQueries({ queryKey: ["media-folders"] });
    await queryClient.invalidateQueries({ queryKey: ["media-picker"] });
  };

  const openFolder = (id: string | undefined) => {
    selection.clear();
    list.setPage(1);
    void navigate({ search: { folder: id }, replace: false });
  };

  const drag = useMediaDragMove({
    items,
    selected: selection.selected,
    folders,
    currentFolderId: current?.id ?? null,
    onMoved: async () => {
      selection.clear();
      await refreshAll();
    },
  });

  const cleanup = useServerAction();
  const folderRemoval = useServerAction();

  return (
    <div className="flex min-h-[calc(100vh-9rem)] flex-col gap-6">
      <PageHeader
        title="Multimédia"
        description="As imagens e os PDF da marca, num só sítio: carregue uma vez e use em produtos, coleções e variações."
        breadcrumbs={[{ label: "Catálogo" }, { label: "Multimédia" }]}
        actions={
          <>
            {canDelete ? (
              <IconButton
                variant="outline"
                label="Limpar uploads abandonados"
                icon={BrushCleaning}
                disabled={cleanup.busy}
                onClick={() => setConfirmCleanup(true)}
              />
            ) : null}
            {selection.selected.length > 0 && canUpdate ? (
              <Button size="sm" onClick={() => setMoving(true)}>
                <FolderInput aria-hidden="true" />
                Mover para…
              </Button>
            ) : null}
            {canUpdate ? (
              <Button variant="outline" onClick={() => setFolderDialog({ mode: "create" })}>
                <FolderPlus aria-hidden="true" />
                Nova pasta
              </Button>
            ) : null}
            {can(auth, "media.upload") ? (
              <Button onClick={() => setUploading(true)}>
                <Upload aria-hidden="true" />
                Carregar ficheiros
              </Button>
            ) : null}
          </>
        }
      />

      <ListToolbar<Tab>
        tabs={[
          { value: "active", label: "Ativos" },
          { value: "archived", label: "Arquivados" },
          { value: "all", label: "Todos" },
        ]}
        status={list.status}
        onStatusChange={list.setStatus}
        search={list.search}
        onSearchChange={list.setSearch}
        placeholder="Pesquisar por título ou etiqueta"
        extra={
          <ListFilters
            groups={[
              {
                id: "kind",
                label: "Tipo",
                value: kind,
                defaultValue: "all",
                options: [
                  { value: "all", label: "Imagens e PDF" },
                  { value: "image", label: "Só imagens" },
                  { value: "document", label: "Só PDF" },
                ],
                onChange: (value) => {
                  setKind(value as KindFilter);
                  list.setPage(1);
                },
              },
              {
                id: "usage",
                label: "Utilização",
                value: usage,
                defaultValue: "all",
                options: [
                  { value: "all", label: "Com ou sem utilização" },
                  { value: "unused", label: "Sem utilização" },
                ],
                onChange: (value) => {
                  setUsage(value as "all" | "unused");
                  list.setPage(1);
                },
              },
            ]}
          />
        }
      />

      <DndContext
        sensors={drag.sensors}
        onDragStart={drag.onDragStart}
        onDragEnd={drag.onDragEnd}
        onDragCancel={drag.onDragCancel}
      >
        <section
          aria-label="Ficheiros"
          className="flex flex-1 flex-col gap-4 rounded-2xl border border-border bg-muted/40 p-4 sm:p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <FolderTrail
              trail={trail}
              searching={searching}
              onOpen={openFolder}
              droppable={canUpdate}
            />
            {canUpdate && items.length > 0 ? (
              <label className="flex items-center gap-2 text-sm text-muted-foreground">
                <Checkbox
                  checked={allSelected}
                  onCheckedChange={(checked) => selection.toggleMany(pageIds, checked === true)}
                  aria-label="Selecionar todos os ficheiros desta página"
                />
                Selecionar página
              </label>
            ) : null}
          </div>

          {!searching ? (
            <MediaFolderGrid
              folders={children}
              onOpen={openFolder}
              droppable={canUpdate}
              {...(canUpdate
                ? { onRename: (folder: MediaFolder) => setFolderDialog({ mode: "rename", folder }) }
                : {})}
              {...(canDelete ? { onDelete: setRemovingFolder } : {})}
            />
          ) : null}

          <MediaGrid
            data={data}
            isLoading={isLoading}
            isFetching={isFetching}
            columns={GRID}
            skeletons={12}
            onRetry={() => void refetch()}
            empty={
              children.length > 0 && !searching ? (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  Sem ficheiros diretamente nesta pasta. Abra uma subpasta ou carregue ficheiros.
                </p>
              ) : (
                <EmptyState
                  icon={Images}
                  title={
                    searching
                      ? "Nenhum resultado"
                      : current
                        ? "A pasta está vazia"
                        : "A biblioteca está vazia"
                  }
                  description={
                    searching
                      ? "Tente outro termo ou outro separador."
                      : current
                        ? "Carregue ficheiros aqui ou mova-os de outra pasta."
                        : "Carregue as primeiras imagens para as poder usar nos produtos."
                  }
                />
              )
            }
            renderItem={(item) => (
              <DraggableAsset assetId={item.id} disabled={!canUpdate}>
                <MediaAssetCard
                  item={item}
                  selectable={canUpdate}
                  selected={selection.has(item.id)}
                  onSelectedChange={(checked) => selection.toggle(item.id, checked)}
                />
              </DraggableAsset>
            )}
          />

          {data?.ok && data.total > 0 ? (
            <div className="mt-auto pt-2">
              <PaginationBar
                page={list.page}
                pageSize={PAGE_SIZE}
                total={data.total}
                onPageChange={list.setPage}
                disabled={isFetching}
              />
            </div>
          ) : null}
        </section>
        <MediaDragOverlay dragging={drag.dragging} />
      </DndContext>

      <MediaUploadDialog
        open={uploading}
        onOpenChange={setUploading}
        folder={current}
        canMove={canUpdate}
        onUploaded={refreshAll}
      />

      <FolderNameDialog
        state={folderDialog}
        parent={current}
        onClose={() => setFolderDialog(null)}
        onDone={refreshAll}
      />

      <MoveMediaDialog
        open={moving}
        onOpenChange={setMoving}
        assetIds={selection.selected}
        currentId={current?.id ?? null}
        onDone={async () => {
          selection.clear();
          await refreshAll();
        }}
      />

      <ConfirmDialog
        open={confirmCleanup}
        onOpenChange={setConfirmCleanup}
        destructive
        busy={cleanup.busy}
        title="Limpar uploads abandonados?"
        description="Os ficheiros temporários que não foram associados a um registo serão removidos."
        confirmLabel="Limpar uploads"
        onConfirm={() =>
          cleanup.run(() => cleanupAbandonedUploads(), {
            success: (result) =>
              result.removed === 0
                ? "Não há uploads abandonados."
                : `${result.removed} uploads abandonados removidos.`,
            failure: "Não foi possível limpar os uploads abandonados. Tente novamente.",
          })
        }
      />

      <ConfirmDialog
        open={removingFolder !== null}
        onOpenChange={(open) => {
          if (!open) setRemovingFolder(null);
        }}
        destructive
        busy={folderRemoval.busy}
        title="Eliminar pasta?"
        description={`A pasta «${removingFolder?.name ?? ""}» é eliminada. Só é possível se estiver vazia; os ficheiros nunca se apagam com a pasta.`}
        confirmLabel="Eliminar pasta"
        onConfirm={() =>
          removingFolder
            ? folderRemoval.run(() => deleteMediaFolder({ data: { id: removingFolder.id } }), {
                success: `Pasta «${removingFolder.name}» eliminada.`,
                after: refreshAll,
              })
            : false
        }
      />
    </div>
  );
}
