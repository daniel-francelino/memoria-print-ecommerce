import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { useEffect, useState } from "react";

import { PaginationBar } from "@/components/admin/pagination-bar";
import { Button } from "@/components/ui/button";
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
import { listMedia } from "@/lib/media/media.functions";
import type { MediaItem } from "@/lib/media/types";
import { cn } from "@/lib/utils";

import { MediaThumb } from "./media-thumb";
import { UploadPanel } from "./upload-panel";

const PAGE_SIZE = 12;

/**
 * Shared chooser of library images: pick existing ones or upload new ones without leaving the
 * page. Cancelling associates nothing; the caller decides what to do with the confirmed files.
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
  const debounced = useDebouncedValue(search.trim(), 300);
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
    }
  }, [open]);

  const { data, isLoading, isFetching } = useQuery({
    queryKey: ["media-picker", debounced, page],
    queryFn: () =>
      listMedia({
        data: {
          page,
          pageSize: PAGE_SIZE,
          status: "active",
          usage: "all",
          search: debounced || undefined,
        },
      }),
    enabled: open,
    placeholderData: keepPreviousData,
  });

  const items = data?.ok ? data.rows : [];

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

  function toggle(item: MediaItem) {
    setSelected((current) => {
      if (current.some((existing) => existing.id === item.id)) {
        return current.filter((existing) => existing.id !== item.id);
      }
      return max === 1 ? [item] : current.length >= max ? current : [...current, item];
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {max === 1 ? "Escolha uma imagem." : `Escolha até ${max} imagens.`} Cancelar não guarda
            nada.
          </DialogDescription>
        </DialogHeader>

        <Tabs value={tab} onValueChange={(value) => setTab(value as "library" | "upload")}>
          <TabsList>
            <TabsTrigger value="library">Biblioteca</TabsTrigger>
            {canUpload ? <TabsTrigger value="upload">Carregar ficheiros</TabsTrigger> : null}
          </TabsList>

          <TabsContent value="library" className="space-y-3">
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
            />

            {isLoading ? (
              <ul
                className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4"
                role="status"
                aria-label="A carregar a biblioteca"
              >
                {Array.from({ length: PAGE_SIZE }, (_, index) => (
                  <li key={index} className="space-y-1.5">
                    <Skeleton className="aspect-square w-full rounded-lg" />
                    <Skeleton className="h-4 w-3/4" />
                  </li>
                ))}
              </ul>
            ) : !data || !data.ok ? (
              <p className="py-8 text-center text-sm text-destructive">
                {data?.ok === false ? data.message : "Não foi possível carregar a biblioteca."}
              </p>
            ) : items.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                {debounced
                  ? "Nenhuma imagem encontrada."
                  : "A biblioteca ainda está vazia. Carregue as primeiras imagens."}
              </p>
            ) : (
              <ul
                className={cn(
                  "grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4",
                  isFetching && "opacity-70",
                )}
              >
                {items.map((item) => {
                  const versionId = item.version?.id ?? "";
                  const excluded = excludeVersionIds.includes(versionId);
                  const isSelected = selected.some((existing) => existing.id === item.id);
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        disabled={excluded || !item.version}
                        aria-pressed={isSelected}
                        onClick={() => toggle(item)}
                        className={cn(
                          "relative block w-full overflow-hidden rounded-lg border text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50",
                          isSelected ? "border-primary ring-2 ring-primary" : "border-border",
                        )}
                      >
                        <MediaThumb
                          url={item.version?.thumbUrl}
                          alt=""
                          className="aspect-square w-full"
                        />
                        {isSelected ? (
                          <span className="absolute right-1.5 top-1.5 flex size-6 items-center justify-center rounded-full bg-primary text-primary-foreground">
                            <Check className="size-4" aria-hidden />
                          </span>
                        ) : null}
                        <span className="block truncate bg-card px-2 py-1.5 text-xs text-foreground">
                          {item.title}
                          {excluded ? " (já adicionada)" : ""}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}

            {data?.ok && data.total > PAGE_SIZE ? (
              <PaginationBar
                page={page}
                pageSize={PAGE_SIZE}
                total={data.total}
                onPageChange={setPage}
                disabled={isFetching}
              />
            ) : null}
          </TabsContent>

          {canUpload ? (
            <TabsContent value="upload">
              <UploadPanel
                onUploaded={async (outcomes) => {
                  setJustUploaded(outcomes.map((outcome) => outcome.versionId));
                  await queryClient.invalidateQueries({ queryKey: ["media"] });
                  await queryClient.invalidateQueries({ queryKey: ["media-picker"] });
                  setSearch("");
                  setPage(1);
                  setTab("library");
                }}
              />
            </TabsContent>
          ) : null}
        </Tabs>

        <DialogFooter className="gap-2">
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
            Usar {selected.length > 1 ? "imagens" : "imagem"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
