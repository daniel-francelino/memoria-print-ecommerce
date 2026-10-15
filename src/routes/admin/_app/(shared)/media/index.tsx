import { DndContext } from "@dnd-kit/core";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ArrowUpDown, Images, Upload } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/shared/admin/confirm-dialog";
import { EmptyState } from "@/components/shared/admin/empty-state";
import { PageHeader } from "@/components/shared/admin/page-header";
import { PaginationBar } from "@/components/shared/admin/pagination-bar";
import { AddToVirtualFolderDialog } from "@/components/shared/media/add-to-virtual-folder-dialog";
import { CollectBar } from "@/components/shared/media/collect-bar";
import {
  FolderNameDialog,
  type FolderDialogState,
} from "@/components/shared/media/folder-name-dialog";
import { MediaAssetCard } from "@/components/shared/media/media-asset-card";
import { MediaAssetMenu } from "@/components/shared/media/media-asset-menu";
import {
  CleanupUploadsDialog,
  DeleteMediaDialog,
  RemoveMediaFolderDialog,
} from "@/components/shared/media/media-delete-dialogs";
import { DraggableAsset, MediaDragOverlay } from "@/components/shared/media/media-dnd";
import { MediaFolderGrid } from "@/components/shared/media/media-folder-grid";
import { FolderTrail } from "@/components/shared/media/media-folder-parts";
import { MediaGrid } from "@/components/shared/media/media-grid";
import { MediaLibraryActions } from "@/components/shared/media/media-library-actions";
import { MediaLibraryFilters } from "@/components/shared/media/media-library-filters";
import { MediaPreviewDialog } from "@/components/shared/media/media-preview-dialog";
import { MediaUploadDialog } from "@/components/shared/media/media-upload-dialog";
import { MoveMediaDialog } from "@/components/shared/media/move-media-dialog";
import { ShareDialog, type ShareDialogState } from "@/components/shared/media/share-dialog";
import { StorageMeter } from "@/components/shared/media/storage-meter";
import { Button } from "@/components/shared/ui/button";
import { Checkbox } from "@/components/shared/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/shared/ui/select";
import { useBatchDownload } from "@/hooks/shared/media/use-batch-download";
import { useFileDrop } from "@/hooks/shared/media/use-file-drop";
import {
  MEDIA_PAGE_SIZE,
  useCollectedFolder,
  useMediaLibrary,
} from "@/hooks/shared/media/use-media-library";
import { useMediaDragMove } from "@/hooks/shared/media/use-media-drag-move";
import { useMediaFolders } from "@/hooks/shared/media/use-media-folders";
import { useShareTargets } from "@/hooks/shared/media/use-share-targets";
import { useServerAction } from "@/hooks/shared/use-server-action";
import { can } from "@/lib/shared/auth/actions";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { MAX_FILES_PER_UPLOAD } from "@/lib/shared/media/limits";
import { mediaSortLabels, type MediaSort } from "@/lib/shared/media/schemas";
import { addToVirtualFolder } from "@/lib/shared/media/sharing.functions";
import { ShareKind } from "@/lib/shared/media/sharing-types";
import type { MediaFolder, MediaItem } from "@/lib/shared/media/types";
import { MediaStatus } from "@/lib/shared/media/types";

const idOf = (value: unknown) =>
  typeof value === "string" && /^[0-9a-f-]{36}$/i.test(value) ? value : undefined;

export const Route = createFileRoute("/admin/_app/(shared)/media/")({
  head: adminHead("Mídia"),
  beforeLoad: ({ context }) => requireAction(context, "media.view"),
  // The open folder lives in the URL: it can be shared and survives a refresh. So does the
  // virtual folder files are being collected into (`collect`).
  validateSearch: (
    search: Record<string, unknown>,
  ): { folder?: string | undefined; collect?: string | undefined } => ({
    folder: idOf(search["folder"]),
    collect: idOf(search["collect"]),
  }),
  component: MediaPage,
});

const GRID = "grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6";

function MediaPage() {
  const auth = useAuth();
  const navigate = useNavigate({ from: Route.fullPath });
  const { folder: folderId, collect: collectId } = Route.useSearch();
  const canShare = can(auth, "media.share");
  const canUpdate = can(auth, "media.update");
  const canDelete = can(auth, "media.delete");
  const canUpload = can(auth, "media.upload");

  const library = useMediaLibrary(folderId);
  const { list, selection, searching, query, items, pageIds, allSelected } = library;
  const { data, isLoading, isFetching, isPlaceholderData, refetch } = query;
  const { refreshAll, refreshVirtual } = library;

  const [uploading, setUploading] = useState(false);
  // Files dropped on the library; the key restarts the upload dialog for each drop.
  const [dropped, setDropped] = useState<{ files: File[]; key: number } | null>(null);
  const [movingIds, setMovingIds] = useState<string[] | null>(null);
  const [previewing, setPreviewing] = useState<MediaItem | null>(null);
  const [confirmCleanup, setConfirmCleanup] = useState(false);
  const [deleteIds, setDeleteIds] = useState<string[] | null>(null);
  const [folderDialog, setFolderDialog] = useState<FolderDialogState>(null);
  const [removingFolder, setRemovingFolder] = useState<MediaFolder | null>(null);
  const [sharing, setSharing] = useState<ShareDialogState>(null);
  const [addingToVirtual, setAddingToVirtual] = useState<string[] | null>(null);
  const [storageOpen, setStorageOpen] = useState(false);

  const {
    folders,
    current,
    trail,
    children,
    isLoading: foldersLoading,
  } = useMediaFolders(folderId);
  const { find, folderExposure } = useShareTargets();
  // Collecting: a virtual folder is open for adding files with the + button.
  const { collecting, collectedIds } = useCollectedFolder(collectId);
  const exposure = folderExposure(folders, current?.id);

  const openFolder = (id: string | undefined) => {
    selection.clear();
    list.setPage(1);
    void navigate({ search: (previous) => ({ ...previous, folder: id }), replace: false });
  };

  const openDetails = (item: MediaItem) =>
    void navigate({ to: "/admin/media/$assetId", params: { assetId: item.id } });

  const fileDrop = useFileDrop({
    disabled: !canUpload,
    onFiles: (files) => {
      if (files.length > MAX_FILES_PER_UPLOAD) {
        toast.info(
          `Só se carregam ${MAX_FILES_PER_UPLOAD} arquivos de cada vez: os restantes ficaram de fora.`,
        );
      }
      setDropped((previous) => ({ files, key: (previous?.key ?? 0) + 1 }));
      setUploading(true);
    },
  });

  const drag = useMediaDragMove({
    items,
    selected: selection.selected,
    folders,
    currentFolderId: current?.id ?? null,
    isExposed: (id) => folderExposure(folders, id) !== undefined,
    onMoved: async () => {
      selection.clear();
      await refreshAll();
    },
  });

  const download = useBatchDownload();
  const addCollected = useServerAction();

  return (
    <div className="flex min-h-[calc(100vh-9rem)] flex-col gap-6">
      <PageHeader
        title="Mídia"
        description="As imagens e os PDF da marca, num só lugar: envie uma vez e use em produtos, coleções e variações."
        breadcrumbs={[{ label: "Catálogo" }, { label: "Mídia" }]}
        actions={
          <MediaLibraryActions
            can={{ upload: canUpload, update: canUpdate, delete: canDelete }}
            selected={selection.selected}
            download={download}
            on={{
              newFolder: () => setFolderDialog({ mode: "create" }),
              upload: () => setUploading(true),
              storage: () => setStorageOpen(true),
              addToVirtual: () => setAddingToVirtual(selection.selected),
              move: () => setMovingIds(selection.selected),
              remove: () => setDeleteIds(selection.selected),
              cleanup: () => setConfirmCleanup(true),
            }}
          />
        }
      />

      <StorageMeter open={storageOpen} onOpenChange={setStorageOpen} />

      <MediaLibraryFilters library={library} />

      <DndContext
        sensors={drag.sensors}
        onDragStart={drag.onDragStart}
        onDragEnd={drag.onDragEnd}
        onDragCancel={drag.onDragCancel}
      >
        <section
          aria-label="Arquivos"
          {...fileDrop.handlers}
          className="relative flex flex-1 flex-col gap-4 rounded-2xl border border-border bg-muted/40 p-4 sm:p-5"
        >
          {fileDrop.active ? <DropOverlay folderName={current?.name} /> : null}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-3">
              {canUpdate && items.length > 0 ? (
                <Checkbox
                  checked={allSelected}
                  onCheckedChange={(checked) => selection.toggleMany(pageIds, checked === true)}
                  aria-label="Selecionar todos os arquivos desta página"
                />
              ) : null}
              <FolderTrail
                trail={trail}
                searching={searching}
                isLoading={foldersLoading}
                onOpen={openFolder}
                droppable={canUpdate}
              />
            </div>
            <SortSelect
              value={library.sort}
              onChange={(value) => {
                library.setSort(value);
                list.setPage(1);
              }}
            />
          </div>

          {!searching ? (
            <MediaFolderGrid
              folders={children}
              isLoading={foldersLoading}
              onOpen={openFolder}
              droppable={canUpdate}
              onDownload={(folder) => void download.run({ folderId: folder.id })}
              sharedOf={(folder) => find(ShareKind.Folder, folder.id)}
              {...(canShare
                ? {
                    onShare: (folder: MediaFolder) =>
                      setSharing({
                        mode: "create",
                        kind: ShareKind.Folder,
                        id: folder.id,
                        name: folder.name,
                      }),
                  }
                : {})}
              {...(canUpdate
                ? { onRename: (folder: MediaFolder) => setFolderDialog({ mode: "rename", folder }) }
                : {})}
              {...(canDelete ? { onDelete: setRemovingFolder } : {})}
            />
          ) : null}

          <MediaGrid
            data={data}
            isLoading={isLoading || foldersLoading || (isFetching && isPlaceholderData)}
            isFetching={isFetching}
            columns={GRID}
            skeletons={12}
            onRetry={() => void refetch()}
            empty={
              <MediaEmpty
                searching={searching}
                inFolder={Boolean(current)}
                hasSubfolders={children.length > 0}
                {...(canUpload ? { onUpload: () => setUploading(true) } : {})}
              />
            }
            renderItem={(item) => (
              <DraggableAsset assetId={item.id} disabled={!canUpdate}>
                <MediaAssetCard
                  item={item}
                  selectable={canUpdate}
                  selected={selection.has(item.id)}
                  onSelectedChange={(checked) => selection.toggle(item.id, checked)}
                  shared={find(ShareKind.Asset, item.id)}
                  onOpen={() => setPreviewing(item)}
                  menu={
                    <MediaAssetMenu
                      title={item.title}
                      onDetails={() => openDetails(item)}
                      onDownload={() => void download.run({ assetIds: [item.id] })}
                      {...(canShare && item.status === MediaStatus.Active
                        ? {
                            onShare: () =>
                              setSharing({
                                mode: "create",
                                kind: ShareKind.Asset,
                                id: item.id,
                                name: item.title,
                              }),
                          }
                        : {})}
                      {...(canUpdate
                        ? {
                            onAddToVirtual: () => setAddingToVirtual([item.id]),
                            onMove: () => setMovingIds([item.id]),
                          }
                        : {})}
                      {...(canDelete ? { onDelete: () => setDeleteIds([item.id]) } : {})}
                    />
                  }
                  collect={
                    collecting && item.status === MediaStatus.Active
                      ? {
                          added: collectedIds.has(item.id),
                          busy: addCollected.busy,
                          onAdd: () =>
                            void addCollected.run(
                              () =>
                                addToVirtualFolder({
                                  data: { id: collecting.id, assetIds: [item.id] },
                                }),
                              { success: "Adicionado à pasta.", after: refreshVirtual },
                            ),
                        }
                      : undefined
                  }
                />
              </DraggableAsset>
            )}
          />

          {data?.ok && data.total > 0 ? (
            <div className="mt-auto pt-2">
              <PaginationBar
                page={list.page}
                pageSize={MEDIA_PAGE_SIZE}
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
        key={dropped?.key ?? 0}
        open={uploading}
        onOpenChange={(open) => {
          setUploading(open);
          if (!open) setDropped(null);
        }}
        initialFiles={dropped?.files}
        folder={current}
        canMove={canUpdate}
        exposed={exposure !== undefined}
        onUploaded={refreshAll}
      />

      <FolderNameDialog
        state={folderDialog}
        parent={current}
        exposed={exposure?.includeSubfolders === true}
        onClose={() => setFolderDialog(null)}
        onDone={refreshAll}
      />

      <MoveMediaDialog
        open={movingIds !== null}
        onOpenChange={(open) => {
          if (!open) setMovingIds(null);
        }}
        assetIds={movingIds ?? []}
        currentId={current?.id ?? null}
        onDone={async () => {
          selection.clear();
          await refreshAll();
        }}
      />

      <MediaPreviewDialog
        item={previewing}
        onClose={() => setPreviewing(null)}
        onDetails={(item) => {
          setPreviewing(null);
          openDetails(item);
        }}
      />

      <ShareDialog state={sharing} onClose={() => setSharing(null)} onChanged={refreshAll} />

      <AddToVirtualFolderDialog
        open={addingToVirtual !== null}
        onOpenChange={(open) => {
          if (!open) setAddingToVirtual(null);
        }}
        assetIds={addingToVirtual ?? []}
        onDone={async ({ id, collect }) => {
          selection.clear();
          await refreshVirtual();
          if (collect) {
            void navigate({ search: (previous) => ({ ...previous, collect: id }) });
          }
        }}
      />

      <ConfirmDialog
        open={drag.pending !== null}
        onOpenChange={(open) => {
          if (!open) drag.cancelPending();
        }}
        title="Mover para uma pasta compartilhada?"
        description={
          <p>
            A pasta «{drag.pending?.name}» tem uma link de compartilhamento ativa: os arquivos
            movidos para lá ficam acessíveis a quem a tiver.
          </p>
        }
        confirmLabel="Mover"
        onConfirm={async () => {
          await drag.confirmPending();
          return true;
        }}
      />

      <DeleteMediaDialog
        ids={deleteIds}
        onClose={() => setDeleteIds(null)}
        onDeleted={async (removed) => {
          selection.setSelected((current) => current.filter((id) => !removed.includes(id)));
          await refreshAll();
        }}
      />

      <CleanupUploadsDialog open={confirmCleanup} onOpenChange={setConfirmCleanup} />

      <RemoveMediaFolderDialog
        folder={removingFolder}
        onClose={() => setRemovingFolder(null)}
        onDone={refreshAll}
      />

      {collecting ? (
        <CollectBar
          folder={collecting}
          count={collectedIds.size}
          exposed={find(ShareKind.VirtualFolder, collecting.id) !== undefined}
          {...(canShare
            ? {
                onShare: () =>
                  setSharing({
                    mode: "create",
                    kind: ShareKind.VirtualFolder,
                    id: collecting.id,
                    name: collecting.name,
                  }),
              }
            : {})}
          onDone={() =>
            void navigate({ search: (previous) => ({ ...previous, collect: undefined }) })
          }
        />
      ) : null}
    </div>
  );
}

/** What shows over the library while files are dragged onto it. */
function DropOverlay({ folderName }: { folderName: string | undefined }) {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-30 flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-primary bg-background/90 text-center"
    >
      <Upload className="size-10 text-primary" />
      <p className="font-medium text-foreground">Solte os arquivos para enviá-los</p>
      <p className="text-sm text-muted-foreground">
        {folderName ? `Ficam na pasta «${folderName}».` : "Ficam na raiz da biblioteca."}
      </p>
    </div>
  );
}

/** The sort order of the files. */
function SortSelect({
  value,
  onChange,
}: {
  value: MediaSort;
  onChange: (value: MediaSort) => void;
}) {
  return (
    <Select value={value} onValueChange={(next) => onChange(next as MediaSort)}>
      <SelectTrigger
        className="h-8 pointer-coarse:h-11 w-auto gap-2 text-sm"
        aria-label="Ordenar por"
      >
        <ArrowUpDown className="size-3.5 text-muted-foreground" aria-hidden="true" />
        <SelectValue />
      </SelectTrigger>
      <SelectContent align="end">
        {(Object.keys(mediaSortLabels) as MediaSort[]).map((key) => (
          <SelectItem key={key} value={key}>
            {mediaSortLabels[key]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** The empty state of the grid: no results, an empty folder or an empty library. */
function MediaEmpty({
  searching,
  inFolder,
  hasSubfolders,
  onUpload,
}: {
  searching: boolean;
  inFolder: boolean;
  hasSubfolders: boolean;
  /** Present when the person may upload. */
  onUpload?: () => void;
}) {
  if (hasSubfolders && !searching) {
    return (
      <div className="flex min-h-0 flex-1 items-center justify-center">
        <div className="w-full max-w-xl">
          <EmptyState
            icon={Images}
            title="Sem arquivos nesta pasta"
            description="Esta pasta ainda não tem arquivos próprios. Pode abrir uma subpasta ou enviar arquivos aqui."
            action={
              onUpload ? (
                <Button onClick={onUpload}>
                  <Upload aria-hidden="true" />
                  Enviar arquivos
                </Button>
              ) : undefined
            }
          />
        </div>
      </div>
    );
  }
  return (
    <div className="flex min-h-0 flex-1 items-center justify-center">
      <EmptyState
        icon={Images}
        title={
          searching
            ? "Nenhum resultado"
            : inFolder
              ? "A pasta está vazia"
              : "A biblioteca está vazia"
        }
        description={
          searching
            ? "Tente outro termo ou outro separador."
            : inFolder
              ? "Envie arquivos aqui ou mova-os de outra pasta."
              : "Envie as primeiras imagens para as poder usar nos produtos."
        }
      />
    </div>
  );
}
