import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { Images } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { EmptyState } from "@/components/admin/empty-state";
import { FilterPopover } from "@/components/admin/filter-popover";
import { ListToolbar } from "@/components/admin/list-content";
import { PageHeader } from "@/components/admin/page-header";
import { PaginationBar } from "@/components/admin/pagination-bar";
import { Skeleton } from "@/components/ui/skeleton";
import { MediaThumb } from "@/components/media/media-thumb";
import { UploadPanel } from "@/components/media/upload-panel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useListState } from "@/hooks/use-list-state";
import { can } from "@/lib/auth/actions";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import { useAuth } from "@/lib/auth/use-auth";
import { cleanupAbandonedUploads, listMedia } from "@/lib/media/media.functions";
import { mediaStatusLabels } from "@/lib/media/types";
import { formatBytes } from "@/lib/media/limits";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/admin/_app/media/")({
  head: adminHead("Biblioteca multimédia"),
  beforeLoad: ({ context }) => requireAction(context, "media.view"),
  component: MediaPage,
});

const PAGE_SIZE = 24;
type Tab = "active" | "archived" | "all";

function MediaPage() {
  const auth = useAuth();
  const queryClient = useQueryClient();
  const list = useListState<Tab>("active");
  const [usage, setUsage] = useState<"all" | "unused">("all");
  const [uploading, setUploading] = useState(false);
  const [cleaning, setCleaning] = useState(false);

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["media", list.status, usage, list.debouncedSearch, list.page],
    queryFn: () =>
      listMedia({
        data: {
          page: list.page,
          pageSize: PAGE_SIZE,
          status: list.status,
          usage,
          search: list.debouncedSearch || undefined,
        },
      }),
    placeholderData: keepPreviousData,
  });

  async function cleanup() {
    setCleaning(true);
    const res = await cleanupAbandonedUploads();
    setCleaning(false);
    if (!res.ok) {
      toast.error(res.message);
      return;
    }
    toast.success(
      res.removed === 0
        ? "Não há uploads abandonados."
        : `${res.removed} uploads abandonados removidos.`,
    );
  }

  const items = data?.ok ? data.rows : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Biblioteca multimédia"
        description="As imagens da marca, num só sítio: carregue uma vez e use em produtos, coleções e variações."
        breadcrumbs={[{ label: "Catálogo" }, { label: "Biblioteca multimédia" }]}
        actions={
          <>
            {can(auth, "media.delete") ? (
              <Button variant="outline" disabled={cleaning} onClick={() => void cleanup()}>
                {cleaning ? "A limpar…" : "Limpar uploads abandonados"}
              </Button>
            ) : null}
            {can(auth, "media.upload") ? (
              <Button onClick={() => setUploading((open) => !open)}>
                {uploading ? "Fechar carregamento" : "Carregar imagens"}
              </Button>
            ) : null}
          </>
        }
      />

      {uploading ? (
        <div className="rounded-2xl border border-border bg-card p-5">
          <UploadPanel
            onUploaded={async () => {
              await queryClient.invalidateQueries({ queryKey: ["media"] });
              await queryClient.invalidateQueries({ queryKey: ["media-picker"] });
            }}
          />
        </div>
      ) : null}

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
          <FilterPopover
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
      />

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
          description={data?.ok === false ? data.message : "Verifique a ligação e tente de novo."}
          action={<Button onClick={() => void refetch()}>Tentar novamente</Button>}
        />
      ) : items.length === 0 ? (
        <EmptyState
          icon={Images}
          title={list.debouncedSearch ? "Nenhum resultado" : "A biblioteca está vazia"}
          description={
            list.debouncedSearch
              ? "Tente outro termo ou outro separador."
              : "Carregue as primeiras imagens para as poder usar nos produtos."
          }
        />
      ) : (
        <ul
          className={cn(
            "grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6",
            isFetching && "opacity-70 transition-opacity",
          )}
        >
          {items.map((item) => (
            <li key={item.id}>
              <Link
                to="/admin/media/$assetId"
                params={{ assetId: item.id }}
                className="block overflow-hidden rounded-lg border border-border bg-card transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <MediaThumb url={item.version?.thumbUrl} alt="" className="aspect-square w-full" />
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
            </li>
          ))}
        </ul>
      )}

      {data?.ok && data.total > 0 ? (
        <PaginationBar
          page={list.page}
          pageSize={PAGE_SIZE}
          total={data.total}
          onPageChange={list.setPage}
          disabled={isFetching}
        />
      ) : null}
    </div>
  );
}
