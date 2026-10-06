import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Images, Upload } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { EmptyState } from "@/components/admin/empty-state";
import { PaginationBar } from "@/components/admin/pagination-bar";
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
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { can } from "@/lib/auth/actions";
import { useAuth } from "@/lib/auth/use-auth";
import { formatBytes } from "@/lib/media/limits";
import { listMedia, listMediaFolders } from "@/lib/media/media.functions";
import { folderTrail, type MediaItem } from "@/lib/media/types";
import { cn } from "@/lib/utils";

import { FolderTile, FolderTrail } from "./media-folder-parts";
import { MediaThumb } from "./media-thumb";
import { UploadPanel } from "./upload-panel";

const PAGE_SIZE = 12;
const GRID = "grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4";

/**
 * Shared chooser of library images, laid out like the library page (folders, image cards with
 * a checkbox, page selection, pagination). Uploading is a second tab. Cancelling associates
 * nothing; the caller decides what to do with the confirmed files.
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

  const [tab, setTab] = useState<"library" | "upload">("library");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [folderId, setFolderId] = useState<string | null>(null);
  const debounced = useDebouncedValue(search.trim(), 300);
  const searching = debounced !== "";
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

  const { data: foldersData } = useQuery({
    queryKey: ["media-folders"],
    queryFn: () => listMediaFolders(),
    enabled: open,
  });
  const folders = useMemo(() => (foldersData?.ok ? foldersData.folders : []), [foldersData]);
  const current = folderId ? folders.find((folder) => folder.id === folderId) : undefined;
  const trail = useMemo(() => folderTrail(folders, current), [folders, current]);
  const children = folders.filter((folder) => (folder.parentId ?? null) === folderId);

  const { data, isLoading, isFetching } = useQuery({
    queryKey: ["media-picker", debounced, page, folderId],
    queryFn: () =>
      listMedia({
        data: {
          page,
          pageSize: PAGE_SIZE,
          status: "active",
          usage: "all",
          search: debounced || undefined,
          folderId,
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
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90vh] max-w-4xl flex-col gap-4 overflow-hidden">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {max === 1 ? "Escolha uma imagem." : `Escolha até ${max} imagens.`} Cancelar não guarda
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
                Carregar imagens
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
                <FolderTrail trail={trail} searching={searching} onOpen={openFolder} />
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

              {!searching && children.length > 0 ? (
                <ul className={GRID}>
                  {children.map((folder) => (
                    <li key={folder.id}>
                      <FolderTile folder={folder} onOpen={() => openFolder(folder.id)} />
                    </li>
                  ))}
                </ul>
              ) : null}

              {isLoading ? (
                <ul className={GRID} role="status" aria-label="A carregar a biblioteca">
                  {Array.from({ length: PAGE_SIZE }, (_, index) => (
                    <li key={index} className="space-y-1.5">
                      <Skeleton className="aspect-square w-full rounded-lg" />
                      <Skeleton className="h-4 w-3/4" />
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
                />
              ) : items.length === 0 ? (
                children.length > 0 && !searching ? (
                  <p className="py-6 text-center text-sm text-muted-foreground">
                    Sem imagens diretamente nesta pasta. Abra uma subpasta.
                  </p>
                ) : (
                  <EmptyState
                    icon={Images}
                    title={searching ? "Nenhum resultado" : "Sem imagens aqui"}
                    description={
                      searching
                        ? "Tente outro termo."
                        : "Carregue imagens no separador «Carregar imagens»."
                    }
                  />
                )
              ) : (
                <ul className={cn(GRID, isFetching && "opacity-70 transition-opacity")}>
                  {items.map((item) => (
                    <PickCard
                      key={item.id}
                      item={item}
                      selected={isSelected(item)}
                      excluded={isExcluded(item)}
                      full={max > 1 && selected.length >= max}
                      onToggle={(checked) => toggle(item, checked)}
                    />
                  ))}
                </ul>
              )}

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
                onUploaded={async (outcomes) => {
                  setJustUploaded(outcomes.map((outcome) => outcome.versionId));
                  await queryClient.invalidateQueries({ queryKey: ["media"] });
                  await queryClient.invalidateQueries({ queryKey: ["media-picker"] });
                  await queryClient.invalidateQueries({ queryKey: ["media-folders"] });
                  setSearch("");
                  setPage(1);
                  setFolderId(null);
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
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={selected.length === 0}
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

/** An image of the library: the whole card toggles its checkbox. */
function PickCard({
  item,
  selected,
  excluded,
  full,
  onToggle,
}: {
  item: MediaItem;
  selected: boolean;
  excluded: boolean;
  /** The maximum was reached: unselected cards cannot be added. */
  full: boolean;
  onToggle: (checked: boolean) => void;
}) {
  const inputId = `pick-${item.id}`;
  const disabled = excluded || (full && !selected);

  return (
    <li className="relative">
      <label
        htmlFor={inputId}
        className={cn(
          "block overflow-hidden rounded-lg border bg-card transition-colors",
          disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer hover:bg-accent",
          selected ? "border-primary ring-2 ring-primary" : "border-border",
        )}
      >
        <MediaThumb url={item.version?.thumbUrl} alt="" className="aspect-square w-full" />
        <span className="block space-y-0.5 px-2 py-1.5">
          <span className="block truncate text-sm text-foreground">{item.title}</span>
          <span className="block truncate text-xs text-muted-foreground">
            {excluded
              ? "Já adicionada"
              : item.version
                ? formatBytes(item.version.sizeBytes)
                : "Sem ficheiro"}
          </span>
        </span>
      </label>
      <Checkbox
        id={inputId}
        className="absolute left-2 top-2 size-5 rounded-sm border-2 bg-background"
        checked={selected}
        disabled={disabled}
        onCheckedChange={(checked) => onToggle(checked === true)}
        aria-label={`Selecionar ${item.title}`}
      />
    </li>
  );
}
