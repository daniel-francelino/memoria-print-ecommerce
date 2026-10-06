import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import {
  BrushCleaning,
  Folder,
  FolderInput,
  FolderPlus,
  Upload,
  Images,
  MoreHorizontal,
  Pencil,
  Trash2,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { IconButton } from "@/components/admin/icon-button";
import { EmptyState } from "@/components/admin/empty-state";
import { ListFilters } from "@/components/admin/list-filters";
import { ListToolbar } from "@/components/admin/list-content";
import { PageHeader } from "@/components/admin/page-header";
import { PaginationBar } from "@/components/admin/pagination-bar";
import { DraggableAsset, FolderDropZone } from "@/components/media/media-dnd";
import { parseAssetDrag, parseFolderDrop } from "@/lib/media/dnd-ids";
import { FolderTile, FolderTrail } from "@/components/media/media-folder-parts";
import { MediaThumb } from "@/components/media/media-thumb";
import { UploadPanel } from "@/components/media/upload-panel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { useListState } from "@/hooks/use-list-state";
import { can } from "@/lib/auth/actions";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import { useAuth } from "@/lib/auth/use-auth";
import { formatBytes } from "@/lib/media/limits";
import {
  cleanupAbandonedUploads,
  createMediaFolder,
  deleteMediaFolder,
  listMedia,
  listMediaFolders,
  moveMedia,
  renameMediaFolder,
} from "@/lib/media/media.functions";
import {
  folderPath,
  folderTrail,
  mediaStatusLabels,
  type MediaFolder,
  type MediaItem,
} from "@/lib/media/types";
import { cn } from "@/lib/utils";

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
type Tab = "active" | "archived" | "all";

function MediaPage() {
  const auth = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate({ from: Route.fullPath });
  const { folder: folderId } = Route.useSearch();
  const list = useListState<Tab>("active");
  const [usage, setUsage] = useState<"all" | "unused">("all");
  const [uploading, setUploading] = useState(false);
  const [confirmCleanup, setConfirmCleanup] = useState(false);
  const [uploadBusy, setUploadBusy] = useState(false);
  const [cleaning, setCleaning] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [folderDialog, setFolderDialog] = useState<{
    mode: "create" | "rename";
    folder?: MediaFolder;
  } | null>(null);
  const [removingFolder, setRemovingFolder] = useState<MediaFolder | null>(null);
  const [moving, setMoving] = useState(false);

  const canUpdate = can(auth, "media.update");
  const canDelete = can(auth, "media.delete");
  const searching = list.debouncedSearch !== "";

  const { data: foldersData } = useQuery({
    queryKey: ["media-folders"],
    queryFn: () => listMediaFolders(),
  });
  const folders = useMemo(() => (foldersData?.ok ? foldersData.folders : []), [foldersData]);
  const current = folderId ? folders.find((folder) => folder.id === folderId) : undefined;
  const children = folders.filter((folder) => (folder.parentId ?? null) === (current?.id ?? null));

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["media", list.status, usage, list.debouncedSearch, list.page, folderId ?? null],
    queryFn: () =>
      listMedia({
        data: {
          page: list.page,
          pageSize: PAGE_SIZE,
          status: list.status,
          usage,
          search: list.debouncedSearch || undefined,
          folderId: folderId ?? null,
        },
      }),
    placeholderData: keepPreviousData,
  });

  const refreshAll = async () => {
    await queryClient.invalidateQueries({ queryKey: ["media"] });
    await queryClient.invalidateQueries({ queryKey: ["media-folders"] });
    await queryClient.invalidateQueries({ queryKey: ["media-picker"] });
  };

  const openFolder = (id: string | undefined) => {
    setSelected([]);
    list.setPage(1);
    void navigate({ search: { folder: id }, replace: false });
  };

  const trail = useMemo(() => folderTrail(folders, current), [current, folders]);

  async function cleanup() {
    setCleaning(true);
    try {
      const res = await cleanupAbandonedUploads();
      if (!res.ok) {
        toast.error(res.message);
        return false;
      }
      toast.success(
        res.removed === 0
          ? "Não há uploads abandonados."
          : `${res.removed} uploads abandonados removidos.`,
      );
      return true;
    } catch {
      toast.error("Não foi possível limpar os uploads abandonados. Tente novamente.");
      return false;
    } finally {
      setCleaning(false);
    }
  }

  async function removeFolder() {
    if (!removingFolder) return false;
    const result = await deleteMediaFolder({ data: { id: removingFolder.id } });
    if (!result.ok) {
      toast.error(result.message);
      return false;
    }
    toast.success(`Pasta «${removingFolder.name}» eliminada.`);
    await refreshAll();
    return true;
  }

  const items = data?.ok ? data.rows : [];

  // Drag images onto a folder (or a breadcrumb) to move them; a selected image takes the whole
  // selection along.
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 5 } }),
  );
  const [dragging, setDragging] = useState<{ ids: string[]; item: MediaItem } | null>(null);

  function onDragStart({ active }: DragStartEvent) {
    const assetId = parseAssetDrag(String(active.id));
    const item = items.find((row) => row.id === assetId);
    if (!assetId || !item) return;
    setDragging({ ids: selected.includes(assetId) ? selected : [assetId], item });
  }

  async function onDragEnd({ over }: DragEndEvent) {
    const moving = dragging;
    setDragging(null);
    const target = over ? parseFolderDrop(String(over.id)) : undefined;
    if (!moving || target === undefined || target === (current?.id ?? null)) return;

    const result = await moveMedia({ data: { assetIds: moving.ids, folderId: target } });
    if (!result.ok) {
      toast.error(result.message);
      return;
    }
    const name = target ? (folders.find((folder) => folder.id === target)?.name ?? "") : "";
    toast.success(
      `${moving.ids.length === 1 ? "Imagem movida" : `${moving.ids.length} imagens movidas`} para ${
        target ? `«${name}»` : "a raiz da biblioteca"
      }.`,
    );
    setSelected([]);
    await refreshAll();
  }
  const pageIds = items.map((item) => item.id);
  const allSelected = pageIds.length > 0 && pageIds.every((id) => selected.includes(id));
  const toggle = (id: string, checked: boolean) =>
    setSelected((currentIds) =>
      checked ? [...new Set([...currentIds, id])] : currentIds.filter((item) => item !== id),
    );

  return (
    <div className="flex min-h-[calc(100vh-9rem)] flex-col gap-6">
      <PageHeader
        title="Multimédia"
        description="As imagens da marca, num só sítio: carregue uma vez e use em produtos, coleções e variações."
        breadcrumbs={[{ label: "Catálogo" }, { label: "Multimédia" }]}
        actions={
          <>
            {canDelete ? (
              <IconButton
                variant="outline"
                label="Limpar uploads abandonados"
                icon={BrushCleaning}
                disabled={cleaning}
                onClick={() => setConfirmCleanup(true)}
              />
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
                Carregar imagens
              </Button>
            ) : null}
          </>
        }
      />

      <Dialog
        open={uploading}
        onOpenChange={(open) => {
          if (!open && uploadBusy) return;
          setUploading(open);
        }}
      >
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Carregar imagens</DialogTitle>
            <DialogDescription>
              {current
                ? `As imagens novas ficam na pasta «${current.name}».`
                : "Adicione imagens à biblioteca para as usar em produtos, coleções e variações."}
            </DialogDescription>
          </DialogHeader>
          <UploadPanel
            onBusyChange={setUploadBusy}
            onUploaded={async (outcomes) => {
              // New files go to the open folder; a duplicate keeps the place it already had.
              if (current && canUpdate) {
                const fresh = outcomes
                  .filter((outcome) => !outcome.reused)
                  .map((outcome) => outcome.assetId);
                if (fresh.length > 0) {
                  const moved = await moveMedia({
                    data: { assetIds: fresh, folderId: current.id },
                  });
                  if (!moved.ok) toast.error(moved.message);
                }
              }
              await refreshAll();
            }}
          />
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirmCleanup}
        onOpenChange={setConfirmCleanup}
        destructive
        busy={cleaning}
        title="Limpar uploads abandonados?"
        description="Os ficheiros temporários que não foram associados a um registo serão removidos."
        confirmLabel="Limpar uploads"
        onConfirm={cleanup}
      />

      <ConfirmDialog
        open={removingFolder !== null}
        onOpenChange={(open) => {
          if (!open) setRemovingFolder(null);
        }}
        destructive
        title="Eliminar pasta?"
        description={`A pasta «${removingFolder?.name ?? ""}» é eliminada. Só é possível se estiver vazia; as imagens nunca se apagam com a pasta.`}
        confirmLabel="Eliminar pasta"
        onConfirm={removeFolder}
      />

      <FolderNameDialog
        state={folderDialog}
        parent={current}
        onClose={() => setFolderDialog(null)}
        onDone={refreshAll}
      />

      <MoveDialog
        open={moving}
        onOpenChange={setMoving}
        folders={folders}
        assetIds={selected}
        currentId={current?.id ?? null}
        onDone={async () => {
          setSelected([]);
          await refreshAll();
        }}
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
        sensors={sensors}
        onDragStart={onDragStart}
        onDragEnd={(event) => void onDragEnd(event)}
        onDragCancel={() => setDragging(null)}
      >
        <section
          aria-label="Imagens"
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
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <label className="flex items-center gap-2 text-muted-foreground">
                  <Checkbox
                    checked={allSelected}
                    onCheckedChange={(checked) =>
                      setSelected((currentIds) =>
                        checked === true
                          ? [...new Set([...currentIds, ...pageIds])]
                          : currentIds.filter((id) => !pageIds.includes(id)),
                      )
                    }
                    aria-label="Selecionar todas as imagens desta página"
                  />
                  Selecionar página
                </label>
                {selected.length > 0 ? (
                  <>
                    <span className="text-foreground">{selected.length} selecionada(s)</span>
                    <Button size="sm" onClick={() => setMoving(true)}>
                      <FolderInput aria-hidden="true" />
                      Mover para…
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setSelected([])}>
                      Limpar
                    </Button>
                  </>
                ) : null}
              </div>
            ) : null}
          </div>

          {!searching && children.length > 0 ? (
            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
              {children.map((folder) => (
                <li key={folder.id} className="group relative">
                  {canUpdate ? (
                    <FolderDropZone folderId={folder.id}>
                      <FolderTile folder={folder} onOpen={() => openFolder(folder.id)} />
                    </FolderDropZone>
                  ) : (
                    <FolderTile folder={folder} onOpen={() => openFolder(folder.id)} />
                  )}
                  {canUpdate || canDelete ? (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="absolute right-1 top-1 size-8"
                          aria-label={`Ações da pasta ${folder.name}`}
                        >
                          <MoreHorizontal aria-hidden="true" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        {canUpdate ? (
                          <DropdownMenuItem
                            onSelect={() => setFolderDialog({ mode: "rename", folder })}
                          >
                            <Pencil className="size-4" aria-hidden="true" />
                            Renomear
                          </DropdownMenuItem>
                        ) : null}
                        {canDelete ? (
                          <DropdownMenuItem
                            className="text-destructive focus:text-destructive"
                            onSelect={() => setRemovingFolder(folder)}
                          >
                            <Trash2 className="size-4" aria-hidden="true" />
                            Eliminar
                          </DropdownMenuItem>
                        ) : null}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}

          {isLoading ? (
            <ul
              className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6"
              role="status"
              aria-label="A carregar"
            >
              {Array.from({ length: 12 }, (_, index) => (
                <li key={index}>
                  <Skeleton className="aspect-square w-full rounded-lg" />
                </li>
              ))}
            </ul>
          ) : !data || !data.ok ? (
            <EmptyState
              icon={Images}
              title="Não foi possível carregar a biblioteca"
              description={
                data?.ok === false ? data.message : "Verifique a ligação e tente de novo."
              }
              action={<Button onClick={() => void refetch()}>Tentar novamente</Button>}
            />
          ) : items.length === 0 ? (
            children.length > 0 && !searching ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                Sem imagens diretamente nesta pasta. Abra uma subpasta ou carregue imagens.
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
                      ? "Carregue imagens aqui ou mova-as de outra pasta."
                      : "Carregue as primeiras imagens para as poder usar nos produtos."
                }
              />
            )
          ) : (
            <ul
              className={cn(
                "grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6",
                isFetching && "opacity-70 transition-opacity",
              )}
            >
              {items.map((item) => (
                <li key={item.id} className="group relative">
                  <DraggableAsset assetId={item.id} disabled={!canUpdate}>
                    <Link
                      to="/admin/media/$assetId"
                      params={{ assetId: item.id }}
                      className="block overflow-hidden rounded-lg border border-border bg-card transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <MediaThumb
                        url={item.version?.thumbUrl}
                        alt=""
                        className="aspect-square w-full"
                      />
                      <span className="block space-y-0.5 px-2 py-1.5">
                        <span className="block truncate text-sm text-foreground">{item.title}</span>
                        <span className="flex items-center justify-between gap-1 text-xs text-muted-foreground">
                          <span>{item.version ? formatBytes(item.version.sizeBytes) : ""}</span>
                          {item.status !== "active" ? (
                            <Badge variant="outline">{mediaStatusLabels[item.status]}</Badge>
                          ) : null}
                        </span>
                      </span>
                    </Link>
                    {canUpdate ? (
                      <Checkbox
                        className="absolute left-2 top-2 size-5 rounded-sm border-2 bg-background"
                        checked={selected.includes(item.id)}
                        onCheckedChange={(checked) => toggle(item.id, checked === true)}
                        aria-label={`Selecionar ${item.title}`}
                      />
                    ) : null}
                  </DraggableAsset>
                </li>
              ))}
            </ul>
          )}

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
        <DragOverlay dropAnimation={null}>
          {dragging ? (
            <div className="relative size-24 overflow-hidden rounded-lg border border-border bg-card shadow-lg">
              <MediaThumb url={dragging.item.version?.thumbUrl} alt="" className="size-full" />
              {dragging.ids.length > 1 ? (
                <span className="absolute right-1 top-1 flex size-6 items-center justify-center rounded-full bg-primary text-xs font-medium text-primary-foreground">
                  {dragging.ids.length}
                </span>
              ) : null}
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>
    </div>
  );
}

/** Creates a folder inside the open one, or renames an existing folder. */
function FolderNameDialog({
  state,
  parent,
  onClose,
  onDone,
}: {
  state: { mode: "create" | "rename"; folder?: MediaFolder } | null;
  parent: MediaFolder | undefined;
  onClose: () => void;
  onDone: () => void | Promise<void>;
}) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [seenState, setSeenState] = useState<typeof state>(null);

  // Start from the folder's own name whenever the dialog opens.
  if (state !== seenState) {
    setSeenState(state);
    setName(state?.mode === "rename" ? (state.folder?.name ?? "") : "");
    setError(null);
  }

  async function submit() {
    if (!state || busy) return;
    const clean = name.trim();
    if (!clean) {
      setError("Indique o nome da pasta.");
      return;
    }
    setBusy(true);
    const result =
      state.mode === "create"
        ? await createMediaFolder({ data: { parentId: parent?.id ?? null, name: clean } })
        : await renameMediaFolder({ data: { id: state.folder?.id ?? "", name: clean } });
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    toast.success(state.mode === "create" ? "Pasta criada." : "Pasta renomeada.");
    onClose();
    await onDone();
  }

  return (
    <Dialog open={state !== null} onOpenChange={(open) => !busy && !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{state?.mode === "rename" ? "Renomear pasta" : "Nova pasta"}</DialogTitle>
          <DialogDescription>
            {state?.mode === "create"
              ? parent
                ? `Fica dentro de «${parent.name}».`
                : "Fica na raiz da biblioteca."
              : "Os ficheiros e as utilizações não mudam."}
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
          className="space-y-1.5"
        >
          <Label htmlFor="folder-name">Nome</Label>
          <Input
            id="folder-name"
            autoFocus
            maxLength={60}
            value={name}
            aria-invalid={error ? true : undefined}
            onChange={(event) => setName(event.target.value)}
          />
          <p className={error ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>
            {error ?? `${name.length}/60 caracteres`}
          </p>
        </form>
        <DialogFooter>
          <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
            Cancelar
          </Button>
          <Button type="button" disabled={busy} onClick={() => void submit()}>
            {busy ? "A guardar…" : "Guardar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Chooses where the selected images go: the root or any folder (shown with its full path). */
function MoveDialog({
  open,
  onOpenChange,
  folders,
  assetIds,
  currentId,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  folders: MediaFolder[];
  assetIds: string[];
  currentId: string | null;
  onDone: () => void | Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const options = [...folders]
    .map((folder) => ({ id: folder.id, label: folderPath(folders, folder.id) }))
    .sort((a, b) => a.label.localeCompare(b.label, "pt"));

  async function move(target: string | null) {
    if (busy) return;
    setBusy(true);
    const result = await moveMedia({ data: { assetIds, folderId: target } });
    setBusy(false);
    if (!result.ok) {
      toast.error(result.message);
      return;
    }
    toast.success(result.moved === 1 ? "1 imagem movida." : `${result.moved} imagens movidas.`);
    onOpenChange(false);
    await onDone();
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            Mover {assetIds.length === 1 ? "1 imagem" : `${assetIds.length} imagens`}
          </DialogTitle>
          <DialogDescription>
            As imagens mantêm as utilizações em produtos, coleções e variações.
          </DialogDescription>
        </DialogHeader>
        <ul className="max-h-72 space-y-1 overflow-y-auto">
          <li>
            <Button
              type="button"
              variant="ghost"
              className="w-full justify-start"
              disabled={busy || currentId === null}
              onClick={() => void move(null)}
            >
              <Images aria-hidden="true" />
              Raiz da biblioteca
            </Button>
          </li>
          {options.map((option) => (
            <li key={option.id}>
              <Button
                type="button"
                variant="ghost"
                className="w-full justify-start"
                disabled={busy || option.id === currentId}
                onClick={() => void move(option.id)}
              >
                <Folder aria-hidden="true" />
                {option.label}
              </Button>
            </li>
          ))}
          {options.length === 0 ? (
            <li className="px-2 py-3 text-sm text-muted-foreground">
              Ainda não há pastas. Crie uma com «Nova pasta».
            </li>
          ) : null}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
