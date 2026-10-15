import { DndContext } from "@dnd-kit/core";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import {
  ArrowUpDown,
  BrushCleaning,
  Download,
  FolderInput,
  FolderPlus,
  Folders,
  HardDrive,
  Images,
  MoreHorizontal,
  Trash2,
  Upload,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/shared/admin/confirm-dialog";
import { ListToolbar } from "@/components/shared/admin/list-content";
import { ListFilters } from "@/components/shared/admin/list-filters";
import { PageHeader } from "@/components/shared/admin/page-header";
import { PaginationBar } from "@/components/shared/admin/pagination-bar";
import { EmptyState } from "@/components/shared/admin/empty-state";
import { AddToVirtualFolderDialog } from "@/components/shared/media/add-to-virtual-folder-dialog";
import { CollectBar } from "@/components/shared/media/collect-bar";
import { FolderNameDialog, type FolderDialogState } from "@/components/shared/media/folder-name-dialog";
import { MediaAssetCard } from "@/components/shared/media/media-asset-card";
import { MediaAssetMenu } from "@/components/shared/media/media-asset-menu";
import { MediaPreviewDialog } from "@/components/shared/media/media-preview-dialog";
import { DraggableAsset, MediaDragOverlay } from "@/components/shared/media/media-dnd";
import { FolderTrail } from "@/components/shared/media/media-folder-parts";
import { MediaFolderGrid } from "@/components/shared/media/media-folder-grid";
import { MediaGrid } from "@/components/shared/media/media-grid";
import { MediaUploadDialog } from "@/components/shared/media/media-upload-dialog";
import { MoveMediaDialog } from "@/components/shared/media/move-media-dialog";
import { ShareDialog, type ShareDialogState } from "@/components/shared/media/share-dialog";
import { StorageMeter, STORAGE_USAGE_KEY } from "@/components/shared/media/storage-meter";
import { Checkbox } from "@/components/shared/ui/checkbox";
import { Button } from "@/components/shared/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/shared/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/shared/ui/dropdown-menu";
import { useIdSelection } from "@/hooks/shared/use-id-selection";
import { useListState } from "@/hooks/shared/use-list-state";
import { useBatchDownload } from "@/hooks/shared/media/use-batch-download";
import { useFileDrop } from "@/hooks/shared/media/use-file-drop";
import { useMediaDragMove } from "@/hooks/shared/media/use-media-drag-move";
import { useMediaFolders } from "@/hooks/shared/media/use-media-folders";
import { useServerAction } from "@/hooks/shared/use-server-action";
import { SHARE_TARGETS_KEY, useShareTargets } from "@/hooks/shared/media/use-share-targets";
import { VIRTUAL_FOLDERS_KEY, useVirtualFolders } from "@/hooks/shared/media/use-virtual-folders";
import { can } from "@/lib/shared/auth/actions";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { MAX_FILES_PER_UPLOAD, type MediaKind } from "@/lib/shared/media/limits";
import { mediaSortLabels, type MediaSort } from "@/lib/shared/media/schemas";
import {
  cleanupAbandonedUploads,
  deleteMedia,
  deleteMediaFolder,
  listMedia,
} from "@/lib/shared/media/media.functions";
import { addToVirtualFolder, getVirtualFolder } from "@/lib/shared/media/sharing.functions";
import type { MediaFolder, MediaItem } from "@/lib/shared/media/types";
import { MediaStatus } from "@/lib/shared/media/types";
import { ShareKind } from "@/lib/shared/media/sharing-types";
import { ALL } from "@/lib/shared/enums";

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

const PAGE_SIZE = 24;
const GRID = "grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6";
type Tab = "active" | "archived" | "all";
type KindFilter = MediaKind | "all";

function MediaPage() {
  const auth = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate({ from: Route.fullPath });
  const { folder: folderId, collect: collectId } = Route.useSearch();
  const canShare = can(auth, "media.share");
  const canUpdate = can(auth, "media.update");
  const canDelete = can(auth, "media.delete");

  const list = useListState<Tab>(MediaStatus.Active);
  const [usage, setUsage] = useState<"all" | "unused">("all");
  const [kind, setKind] = useState<KindFilter>("all");
  const [sort, setSort] = useState<MediaSort>("recent");
  const selection = useIdSelection();
  const searching = list.debouncedSearch !== "";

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
  const { folders: virtualFolders } = useVirtualFolders();

  // Collecting: a virtual folder is open for adding files with the + button.
  const collecting = collectId
    ? virtualFolders.find((folder) => folder.id === collectId)
    : undefined;
  const collected = useQuery({
    queryKey: ["media-virtual-folder", collectId],
    queryFn: () => getVirtualFolder({ data: { id: collectId ?? "" } }),
    enabled: collecting !== undefined,
  });
  const collectedIds = new Set(
    collected.data?.ok ? collected.data.items.map((item) => item.id) : [],
  );
  const exposure = folderExposure(folders, current?.id);

  const { data, isLoading, isFetching, isPlaceholderData, refetch } = useQuery({
    queryKey: [
      "media",
      list.status,
      usage,
      kind,
      sort,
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
          sort,
          ...(kind !== ALL ? { kind } : {}),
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
    await queryClient.invalidateQueries({ queryKey: STORAGE_USAGE_KEY });
    await queryClient.invalidateQueries({ queryKey: SHARE_TARGETS_KEY });
  };

  const refreshVirtual = async () => {
    await queryClient.invalidateQueries({ queryKey: VIRTUAL_FOLDERS_KEY });
    await queryClient.invalidateQueries({ queryKey: ["media-virtual-folder"] });
    await queryClient.invalidateQueries({ queryKey: SHARE_TARGETS_KEY });
  };

  const openFolder = (id: string | undefined) => {
    selection.clear();
    list.setPage(1);
    void navigate({ search: (previous) => ({ ...previous, folder: id }), replace: false });
  };

  const openDetails = (item: MediaItem) =>
    void navigate({ to: "/admin/media/$assetId", params: { assetId: item.id } });

  const canUpload = can(auth, "media.upload");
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
  const deletion = useServerAction();
  const selected = selection.selected.length;
  const cleanup = useServerAction();
  const folderRemoval = useServerAction();

  return (
    <div className="flex min-h-[calc(100vh-9rem)] flex-col gap-6">
      <PageHeader
        title="Mídia"
        description="As imagens e os PDF da marca, num só lugar: envie uma vez e use em produtos, coleções e variações."
        breadcrumbs={[{ label: "Catálogo" }, { label: "Mídia" }]}
        actions={
          <>
            {canUpdate ? (
              <Button variant="outline" onClick={() => setFolderDialog({ mode: "create" })}>
                <FolderPlus aria-hidden="true" />
                Nova pasta
              </Button>
            ) : null}
            {can(auth, "media.upload") ? (
              <Button onClick={() => setUploading(true)}>
                <Upload aria-hidden="true" />
                Enviar arquivos
              </Button>
            ) : null}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button type="button" variant="outline" size="icon" aria-label="Mais ações">
                  <MoreHorizontal aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-64">
                <DropdownMenuItem onSelect={() => setStorageOpen(true)}>
                  <HardDrive className="size-4" aria-hidden="true" />
                  Ver armazenamento
                </DropdownMenuItem>
                {selected > 0 || canDelete ? <DropdownMenuSeparator /> : null}
                {selected > 0 ? (
                  <>
                    <DropdownMenuItem
                      disabled={download.busy}
                      onSelect={() => void download.run({ assetIds: selection.selected })}
                    >
                      <Download className="size-4" aria-hidden="true" />
                      {download.progress && download.progress.total > 0
                        ? `Baixando ${download.progress.done}/${download.progress.total}`
                        : "Baixar"}
                    </DropdownMenuItem>
                    {canUpdate ? (
                      <DropdownMenuItem onSelect={() => setAddingToVirtual(selection.selected)}>
                        <Folders className="size-4" aria-hidden="true" />
                        Adicionar a pasta virtual…
                      </DropdownMenuItem>
                    ) : null}
                    {canUpdate ? (
                      <DropdownMenuItem onSelect={() => setMovingIds(selection.selected)}>
                        <FolderInput className="size-4" aria-hidden="true" />
                        Mover para…
                      </DropdownMenuItem>
                    ) : null}
                    {canDelete ? (
                      <DropdownMenuItem
                        className="text-destructive focus:text-destructive"
                        onSelect={() => setDeleteIds(selection.selected)}
                      >
                        <Trash2 className="size-4" aria-hidden="true" />
                        Excluir
                      </DropdownMenuItem>
                    ) : null}
                  </>
                ) : null}
                {selected > 0 && canDelete ? <DropdownMenuSeparator /> : null}
                {canDelete ? (
                  <DropdownMenuItem
                    disabled={cleanup.busy}
                    onSelect={() => setConfirmCleanup(true)}
                  >
                    <BrushCleaning className="size-4" aria-hidden="true" />
                    Limpar uploads abandonados
                  </DropdownMenuItem>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        }
      />

      <StorageMeter open={storageOpen} onOpenChange={setStorageOpen} />

      <ListToolbar<Tab>
        tabs={[
          { value: MediaStatus.Active, label: "Ativos" },
          { value: MediaStatus.Archived, label: "Arquivados" },
          { value: ALL, label: "Todos" },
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
          aria-label="Arquivos"
          {...fileDrop.handlers}
          className="relative flex flex-1 flex-col gap-4 rounded-2xl border border-border bg-muted/40 p-4 sm:p-5"
        >
          {fileDrop.active ? (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-30 flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-primary bg-background/90 text-center"
            >
              <Upload className="size-10 text-primary" />
              <p className="font-medium text-foreground">Solte os arquivos para enviá-los</p>
              <p className="text-sm text-muted-foreground">
                {current ? `Ficam na pasta «${current.name}».` : "Ficam na raiz da biblioteca."}
              </p>
            </div>
          ) : null}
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
            <Select
              value={sort}
              onValueChange={(value) => {
                setSort(value as MediaSort);
                list.setPage(1);
              }}
            >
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
              children.length > 0 && !searching ? (
                <div className="flex min-h-0 flex-1 items-center justify-center">
                  <div className="w-full max-w-xl">
                    <EmptyState
                      icon={Images}
                      title="Sem arquivos nesta pasta"
                      description="Esta pasta ainda não tem arquivos próprios. Pode abrir uma subpasta ou enviar arquivos aqui."
                      action={
                        canUpload ? (
                          <Button onClick={() => setUploading(true)}>
                            <Upload aria-hidden="true" />
                            Enviar arquivos
                          </Button>
                        ) : undefined
                      }
                    />
                  </div>
                </div>
              ) : (
                <div className="flex min-h-0 flex-1 items-center justify-center">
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
                          ? "Envie arquivos aqui ou mova-os de outra pasta."
                          : "Envie as primeiras imagens para as poder usar nos produtos."
                    }
                  />
                </div>
              )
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

      <ConfirmDialog
        open={deleteIds !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteIds(null);
        }}
        destructive
        busy={deletion.busy}
        title={
          (deleteIds?.length ?? 0) === 1
            ? "Excluir 1 arquivo?"
            : `Excluir ${deleteIds?.length ?? 0} arquivos?`
        }
        description={
          <p>
            Os arquivos e todas as suas versões são excluídos do armazenamento de forma definitiva,
            e saem das pastas virtuais. Os que estão sendo usados em produtos, coleções ou variações
            não são excluídos. Os links de compartilhamento que os incluíam deixam de os mostrar.
          </p>
        }
        confirmLabel="Excluir"
        onConfirm={() =>
          deletion.run(
            async () => {
              const removed: string[] = [];
              let blocked = 0;
              for (const id of deleteIds ?? []) {
                const result = await deleteMedia({ data: { id } });
                if (result.ok) removed.push(id);
                else blocked += 1;
              }
              selection.setSelected((current) => current.filter((id) => !removed.includes(id)));
              return removed.length > 0
                ? { ok: true as const, removed: removed.length, blocked }
                : {
                    ok: false as const,
                    message:
                      "Não foi possível excluir: os arquivos estão sendo usados ou ocorreu um erro.",
                  };
            },
            {
              success: (result) =>
                `${result.removed === 1 ? "1 arquivo excluído" : `${result.removed} arquivos excluídos`}${result.blocked > 0 ? `; ${result.blocked} em uso ou com erro, mantidos` : ""}.`,
              after: refreshAll,
            },
          )
        }
      />

      <ConfirmDialog
        open={confirmCleanup}
        onOpenChange={setConfirmCleanup}
        destructive
        busy={cleanup.busy}
        title="Limpar uploads abandonados?"
        description="Os arquivos temporários que não foram associados a um registro serão removidos."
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
        title="Excluir pasta?"
        description={`A pasta «${removingFolder?.name ?? ""}» é excluída. Só é possível se estiver vazia; os arquivos nunca se apagam com a pasta.`}
        confirmLabel="Excluir pasta"
        onConfirm={() =>
          removingFolder
            ? folderRemoval.run(() => deleteMediaFolder({ data: { id: removingFolder.id } }), {
                success: `Pasta «${removingFolder.name}» excluída.`,
                after: refreshAll,
              })
            : false
        }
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
