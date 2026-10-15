import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Check, FolderOpen, Images, Upload } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { EmptyState } from "@/components/shared/admin/empty-state";
import { PaginationBar } from "@/components/shared/admin/pagination-bar";
import { Button } from "@/components/shared/ui/button";
import { Checkbox } from "@/components/shared/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/shared/ui/dialog";
import { Input } from "@/components/shared/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/shared/ui/tabs";
import { useDebouncedValue } from "@/hooks/shared/use-debounced-value";
import { useMediaFolders } from "@/hooks/shared/media/use-media-folders";
import { can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { listMedia, moveMedia } from "@/lib/shared/media/media.functions";
import type { MediaItem } from "@/lib/shared/media/types";

import { MediaAssetCard } from "./media-asset-card";
import { MediaFolderGrid } from "./media-folder-grid";
import { FolderTrail } from "./media-folder-parts";
import { MediaGrid } from "./media-grid";
import { UploadPanel } from "./upload-panel";
import { MediaStatus } from "@/lib/shared/media/types";
import { MediaKind } from "@/lib/shared/media/limits";
import { ALL } from "@/lib/shared/enums";

const PAGE_SIZE = 12;

/**
 * Shared chooser of library images, laid out like the library page (folders, file cards with a
 * checkbox, page selection, pagination). Uploading is a second tab. Only images can be chosen
 * here (documents are not used as pictures). Cancelling associates nothing; the caller decides
 * what to do with the confirmed files.
 */
export function MediaPicker({
  open,
  onOpenChange,
  max,
  excludeVersionIds = [],
  title = "Escolher imagens",
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** How many images may be chosen (1 = single choice). */
  max: number;
  /** Versions that cannot be chosen again (already in the place being edited). */
  excludeVersionIds?: string[];
  title?: string;
  onConfirm: (items: MediaItem[]) => void;
}) {
  const auth = useAuth();
  const queryClient = useQueryClient();
  const canUpload = can(auth, "media.upload");
  const canMove = can(auth, "media.update");
  const [uploading, setUploading] = useState(false);

  const [tab, setTab] = useState<"library" | "upload">("library");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [folderId, setFolderId] = useState<string | null>(null);
  const debounced = useDebouncedValue(search.trim(), 300);
  const searching = debounced !== "";
  // Folders are hidden the moment something is typed, not only when the (delayed) search starts.
  const typing = search.trim() !== "";
  const [selected, setSelected] = useState<MediaItem[]>([]);
  const [justUploaded, setJustUploaded] = useState<string[]>([]);

  // Start clean every time the picker opens.
  useEffect(() => {
    if (open) {
      setSelected([]);
      setJustUploaded([]);
      setTab("library");
      setSearch("");
      setPage(1);
      setFolderId(null);
    }
  }, [open]);

  const { trail, children, isLoading: foldersLoading } = useMediaFolders(folderId, open);

  const { data, isLoading, isFetching, isPlaceholderData } = useQuery({
    queryKey: ["media-picker", debounced, page, folderId],
    queryFn: () =>
      listMedia({
        data: {
          page,
          pageSize: PAGE_SIZE,
          status: MediaStatus.Active,
          usage: ALL,
          search: debounced || undefined,
          folderId,
          kind: "image",
        },
      }),
    enabled: open,
    placeholderData: keepPreviousData,
  });

  const items = useMemo(() => (data?.ok ? data.rows : []), [data]);
  const isExcluded = (item: MediaItem) =>
    !item.version || excludeVersionIds.includes(item.version.id);
  const selectable = items.filter((item) => !isExcluded(item));
  const isSelected = (item: MediaItem) => selected.some((existing) => existing.id === item.id);
  const pageSelected = selectable.length > 0 && selectable.every(isSelected);

  // Files that were just uploaded start out selected (once the refreshed library has them).
  useEffect(() => {
    if (justUploaded.length === 0 || items.length === 0) return;
    const fresh = items.filter(
      (item) =>
        item.version &&
        justUploaded.includes(item.version.id) &&
        !excludeVersionIds.includes(item.version.id),
    );
    if (fresh.length === 0) return;
    setSelected((current) => {
      const merged = [...current];
      for (const item of fresh) {
        if (!merged.some((existing) => existing.id === item.id)) merged.push(item);
      }
      return merged.slice(0, max);
    });
    setJustUploaded([]);
  }, [items, justUploaded, excludeVersionIds, max]);

  function toggle(item: MediaItem, checked: boolean) {
    setSelected((current) => {
      if (!checked) return current.filter((existing) => existing.id !== item.id);
      if (current.some((existing) => existing.id === item.id)) return current;
      return max === 1 ? [item] : current.length >= max ? current : [...current, item];
    });
  }

  function togglePage(checked: boolean) {
    setSelected((current) => {
      if (!checked) return current.filter((item) => !selectable.some((row) => row.id === item.id));
      const merged = [...current];
      for (const item of selectable) {
        if (merged.length >= max) break;
        if (!merged.some((existing) => existing.id === item.id)) merged.push(item);
      }
      return merged;
    });
  }

  function openFolder(id: string | undefined) {
    setFolderId(id ?? null);
    setPage(1);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        // Closing mid-upload would lose the files that are still being sent.
        if (!next && uploading) return;
        onOpenChange(next);
      }}
    >
      <DialogContent className="flex max-h-[90vh] max-w-4xl flex-col gap-4 overflow-hidden">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Images className="size-5 text-muted-foreground" aria-hidden="true" />
            {title}
          </DialogTitle>
          <DialogDescription>
            {max === 1 ? "Escolha uma imagem." : `Escolha até ${max} imagens.`} Cancelar não salva
            nada.
          </DialogDescription>
        </DialogHeader>

        <Tabs
          value={tab}
          onValueChange={(value) => setTab(value as "library" | "upload")}
          className="flex min-h-0 flex-1 flex-col"
        >
          <TabsList className="self-start">
            <TabsTrigger value="library" className="gap-1.5">
              <Images className="size-3.5" aria-hidden="true" />
              Biblioteca
            </TabsTrigger>
            {canUpload ? (
              <TabsTrigger value="upload" className="gap-1.5">
                <Upload className="size-3.5" aria-hidden="true" />
                Enviar imagens
              </TabsTrigger>
            ) : null}
          </TabsList>

          <TabsContent value="library" className="min-h-0 flex-1 space-y-3 overflow-y-auto">
            <Input
              type="search"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
              placeholder="Pesquisar por título ou etiqueta"
              aria-label="Pesquisar na biblioteca"
              maxLength={80}
              className="sm:max-w-sm"
            />

            <section
              aria-label="Imagens"
              className="flex min-h-80 flex-col gap-4 rounded-2xl border border-border bg-muted/40 p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <FolderTrail
                  trail={trail}
                  searching={searching || typing}
                  isLoading={foldersLoading}
                  onOpen={openFolder}
                />
                {canUpload ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setTab("upload")}
                  >
                    <Upload aria-hidden="true" />
                    Enviar imagem
                  </Button>
                ) : null}
                {max > 1 && selectable.length > 0 ? (
                  <label className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Checkbox
                      checked={pageSelected}
                      onCheckedChange={(checked) => togglePage(checked === true)}
                      aria-label="Selecionar as imagens desta página"
                    />
                    Selecionar página
                  </label>
                ) : null}
              </div>

              {!searching && !typing ? (
                <MediaFolderGrid
                  folders={children}
                  isLoading={foldersLoading}
                  onOpen={openFolder}
                />
              ) : null}

              <MediaGrid
                data={data}
                // A new search, folder or page keeps the old images on screen while it loads; show the
                // skeleton instead (also while the person is still typing), so it is clear that it is loading.
                isLoading={
                  isLoading ||
                  foldersLoading ||
                  (isFetching && isPlaceholderData) ||
                  search.trim() !== debounced
                }
                isFetching={isFetching}
                columns="grid-cols-2 sm:grid-cols-3 md:grid-cols-4"
                skeletons={PAGE_SIZE}
                empty={
                  children.length > 0 && !searching ? (
                    <EmptyState
                      icon={FolderOpen}
                      title={
                        trail.length > 0
                          ? "Esta pasta só tem subpastas"
                          : "As imagens estão dentro das pastas"
                      }
                      description="Abra uma das pastas acima para escolher a imagem."
                    />
                  ) : (
                    <EmptyState
                      icon={Images}
                      title={searching ? "Nenhum resultado" : "Sem imagens aqui"}
                      description={
                        searching
                          ? "Tente outro termo."
                          : canUpload
                            ? "Esqueceu-se de adicionar a imagem? Carregue-a agora."
                            : "Peça a quem gerencia a biblioteca para enviar imagens."
                      }
                      action={
                        canUpload && !searching ? (
                          <Button type="button" size="sm" onClick={() => setTab("upload")}>
                            <Upload aria-hidden="true" />
                            Enviar imagem
                          </Button>
                        ) : undefined
                      }
                    />
                  )
                }
                renderItem={(item) => {
                  const excluded = isExcluded(item);
                  const picked = isSelected(item);
                  return (
                    <MediaAssetCard
                      item={item}
                      link={false}
                      selected={picked}
                      disabled={excluded || (max > 1 && selected.length >= max && !picked)}
                      {...(excluded ? { note: "Já adicionada" } : {})}
                      onSelectedChange={(checked) => toggle(item, checked)}
                    />
                  );
                }}
              />

              {data?.ok && data.total > 0 ? (
                <div className="mt-auto pt-2">
                  <PaginationBar
                    page={page}
                    pageSize={PAGE_SIZE}
                    total={data.total}
                    onPageChange={setPage}
                    disabled={isFetching}
                  />
                </div>
              ) : null}
            </section>
          </TabsContent>

          {canUpload ? (
            <TabsContent value="upload" className="min-h-0 flex-1 overflow-y-auto">
              <UploadPanel
                kinds={[MediaKind.Image]}
                onBusyChange={setUploading}
                onUploaded={async (outcomes) => {
                  // New files go to the folder that was open; a duplicate keeps its place.
                  if (folderId && canMove) {
                    const fresh = outcomes
                      .filter((outcome) => !outcome.reused)
                      .map((outcome) => outcome.assetId);
                    if (fresh.length > 0) {
                      const moved = await moveMedia({ data: { assetIds: fresh, folderId } });
                      if (!moved.ok) toast.error(moved.message);
                    }
                  }
                  setJustUploaded(outcomes.map((outcome) => outcome.versionId));
                  await queryClient.invalidateQueries({ queryKey: ["media"] });
                  await queryClient.invalidateQueries({ queryKey: ["media-picker"] });
                  await queryClient.invalidateQueries({ queryKey: ["media-folders"] });
                  setSearch("");
                  setPage(1);
                  setTab("library");
                }}
              />
            </TabsContent>
          ) : null}
        </Tabs>

        <DialogFooter className="items-center gap-2 sm:justify-between sm:space-x-0">
          <span className="text-sm text-muted-foreground" aria-live="polite">
            {max > 1 ? `${selected.length} de ${max} selecionadas` : ""}
          </span>
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={uploading}
              onClick={() => onOpenChange(false)}
            >
              <ArrowLeft aria-hidden="true" /> Voltar{" "}
            </Button>
            <Button
              type="button"
              disabled={selected.length === 0 || uploading}
              onClick={() => {
                onConfirm(selected);
                onOpenChange(false);
              }}
            >
              <Check aria-hidden="true" />
              Usar {selected.length > 1 ? "imagens" : "imagem"}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
