import { useQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import {
  CircleCheck,
  CircleOff,
  Clock,
  ExternalLink,
  ImageOff,
  List,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/shared/admin/confirm-dialog";
import { DataTable, type DataTableColumn } from "@/components/shared/admin/data-table";
import { ListToolbar } from "@/components/shared/admin/list-content";
import { PageHeader } from "@/components/shared/admin/page-header";
import { RecordCell } from "@/components/shared/admin/record-cell";
import { SearchableEmptyState } from "@/components/shared/admin/searchable-empty-state";
import { PublishButton } from "@/components/cms/publishing/publish-dialog";
import { Badge } from "@/components/shared/ui/badge";
import { Button } from "@/components/shared/ui/button";
import { useDebouncedValue } from "@/hooks/shared/use-debounced-value";
import { useServerAction } from "@/hooks/shared/use-server-action";
import { can } from "@/lib/shared/auth/actions";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { formatDateTime } from "@/lib/shared/format";
import { listTableProps } from "@/lib/shared/list-table";
import { cn } from "@/lib/shared/utils";
import { listSiteMedia, revokeSiteMedia } from "@/lib/cms/media/media.functions";
import type { SiteMediaItem } from "@/lib/shared/content/types";

const PAGE_SIZE = 20;
const FILTERS = ["all", "live", "next", "unused"] as const;
type Filter = (typeof FILTERS)[number];
const filterLabels: Record<Filter, string> = {
  all: "Todas",
  live: "No ar",
  next: "Entram na próxima publicação",
  unused: "Sem uso",
};

type Search = {
  q?: string | undefined;
  state?: Exclude<Filter, "all"> | undefined;
  page?: number | undefined;
};

export const Route = createFileRoute("/admin/_app/(cms)/site/media")({
  head: adminHead("Imagens do site"),
  validateSearch: (search: Record<string, unknown>): Search => {
    const page = Number(search["page"]);
    const state = FILTERS.find((item) => item !== "all" && item === search["state"]);
    return {
      q:
        typeof search["q"] === "string" && search["q"].trim()
          ? search["q"].trim().slice(0, 80)
          : undefined,
      state: state === "all" ? undefined : state,
      page: Number.isInteger(page) && page > 1 ? page : undefined,
    };
  },
  beforeLoad: ({ context }) => requireAction(context, "site.view"),
  component: SiteMediaPage,
});

const STATE_BADGES = {
  live: { icon: CircleCheck, label: "No ar", tone: "border-cacto/40 bg-cacto/10 text-cacto" },
  next: {
    icon: Clock,
    label: "Entra na próxima publicação",
    tone: "border-azul/40 bg-azul/10 text-azul",
  },
  revoked: {
    icon: CircleOff,
    label: "Retirada do espaço público",
    tone: "border-border bg-muted text-muted-foreground",
  },
  unused: {
    icon: ImageOff,
    label: "Pública · sem uso",
    tone: "border-argila/40 bg-argila/10 text-terracota-escura",
  },
} as const;

/** Where an image stands, in words. */
function statusOf(item: SiteMediaItem) {
  if (item.status === "pending") return STATE_BADGES.next;
  if (item.status === "revoked") return STATE_BADGES.revoked;
  if (item.inLatest) return STATE_BADGES.live;
  if (item.inDraft) return STATE_BADGES.next;
  return STATE_BADGES.unused;
}

function StatusBadge({ item }: { item: SiteMediaItem }) {
  const { icon: Icon, label, tone } = statusOf(item);
  return (
    <Badge variant="outline" className={cn("gap-1.5", tone)}>
      <Icon className="size-3" aria-hidden="true" />
      {label}
    </Badge>
  );
}

const mediaColumns: DataTableColumn<SiteMediaItem>[] = [
  {
    id: "image",
    label: "Imagem",
    cell: (item) => (
      <RecordCell
        showThumb
        thumbUrl={(item.status === "active" ? item.smallUrl : item.thumbUrl) ?? undefined}
        thumbTitle={item.title}
        subtitle={item.width && item.height ? `${item.width} × ${item.height} px` : undefined}
        truncateSubtitle
      >
        <span className="font-medium text-foreground">{item.title}</span>
      </RecordCell>
    ),
  },
  { id: "status", label: "Estado", cell: (item) => <StatusBadge item={item} /> },
  {
    id: "publishedAt",
    label: "Publicada em",
    cell: (item) =>
      item.publishedAt
        ? `${formatDateTime(item.publishedAt)}${item.publishedByName ? ` · ${item.publishedByName}` : ""}`
        : "—",
  },
];

const FILTER_ICONS: Record<Filter, LucideIcon> = {
  all: List,
  live: CircleCheck,
  next: Clock,
  unused: ImageOff,
};

/** The filter an image belongs to (see statusOf for the words). */
function filterOf(item: SiteMediaItem): Exclude<Filter, "all"> | null {
  if (item.status === "revoked") return null;
  if (item.status === "pending" || (!item.inLatest && item.inDraft)) return "next";
  if (item.inLatest) return "live";
  return "unused";
}

function SiteMediaPage() {
  const { auth } = Route.useRouteContext();
  const canRetire = can(auth, "media.publish");
  const { busy, run } = useServerAction();
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const [text, setText] = useState(search.q ?? "");
  const debounced = useDebouncedValue(text.trim(), 300);
  const filter: Filter = search.state ?? "all";
  const page = search.page ?? 1;
  const [retiring, setRetiring] = useState<SiteMediaItem | null>(null);

  // A new search always starts on page 1.
  useEffect(() => {
    if ((search.q ?? "") !== debounced) {
      void navigate({
        search: (current) => ({ ...current, q: debounced || undefined, page: undefined }),
        replace: true,
      });
    }
    // Only the debounced text drives the address.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced]);
  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["site-media"],
    queryFn: () => listSiteMedia(),
  });

  const unused = data?.ok
    ? data.items.filter((item) => item.status === "active" && !item.inDraft && !item.inLatest)
    : [];

  // The list comes whole (the images the site uses are few); it is filtered and paged here.
  const filtered = useMemo(() => {
    if (!data?.ok) return [];
    const needle = (search.q ?? "").toLowerCase();
    return data.items.filter(
      (item) =>
        (filter === "all" || filterOf(item) === filter) &&
        (!needle || item.title.toLowerCase().includes(needle)),
    );
  }, [data, filter, search.q]);
  const visible = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  async function retire(item: SiteMediaItem) {
    return run(() => revokeSiteMedia({ data: { versionId: item.versionId } }), {
      success: (result) => {
        if (result.warning) toast.warning(result.warning);
        return `«${item.title}» saiu do espaço público.`;
      },
      after: () => void refetch(),
    });
  }

  const tabs = FILTERS.map((item) => ({
    value: item,
    label: filterLabels[item],
    icon: FILTER_ICONS[item],
  }));
  const table = listTableProps({
    query: {
      data: data?.ok ? { ok: true as const, rows: visible, total: filtered.length } : data,
      isLoading,
      isFetching,
      // The list is one query, filtered and paged here: a retry reloads that query.
      refetch: refetch as never,
    },
    list: {
      page,
      setPage: (next) =>
        void navigate({
          search: (current) => ({ ...current, page: next > 1 ? next : undefined }),
        }),
    },
    pageSize: PAGE_SIZE,
    busy: busy,
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Imagens do site"
        description="Cópias para a web das imagens que o site usa. O original fica sempre na biblioteca, privado. As imagens só ficam visíveis ao público depois de publicar; uma imagem que já não é usada pode ser retirada."
        breadcrumbs={[{ label: "Site", to: "/admin/site" }, { label: "Imagens do site" }]}
        actions={<PublishButton />}
      />

      <ListToolbar<Filter>
        tabs={tabs}
        status={filter}
        onStatusChange={(item) =>
          void navigate({
            search: (current) => ({
              ...current,
              state: item === "all" ? undefined : item,
              page: undefined,
            }),
            replace: true,
          })
        }
        search={text}
        onSearchChange={setText}
        placeholder="Pesquisar pelo nome da imagem"
      />

      {unused.length > 0 && canRetire ? (
        <p className="text-sm text-muted-foreground">
          {unused.length === 1
            ? "1 imagem pública já não é usada pelo site."
            : `${unused.length} imagens públicas já não são usadas pelo site.`}
        </p>
      ) : null}

      <DataTable
        {...table}
        caption="Imagens do site"
        columns={mediaColumns}
        rowKey={(item) => item.versionId}
        rowLabel={(item) => item.title}
        actions={(item) => [
          ...(item.status === "active" && item.smallUrl
            ? [
                {
                  id: "open",
                  label: "Abrir endereço público",
                  icon: ExternalLink,
                  onSelect: () => {
                    window.open(item.smallUrl ?? "", "_blank", "noopener,noreferrer");
                  },
                },
              ]
            : []),
          ...(canRetire
            ? [
                {
                  id: "retire",
                  label: "Retirar do espaço público",
                  icon: Trash2,
                  destructive: true,
                  onSelect: setRetiring,
                  disabledReason:
                    item.status === "active" && !item.inDraft && !item.inLatest
                      ? undefined
                      : item.status === "revoked"
                        ? "Esta imagem já foi retirada."
                        : "A imagem está em uso pelo site.",
                },
              ]
            : []),
        ]}
        empty={
          <SearchableEmptyState
            icon={ImageOff}
            search={search.q ?? (filter !== "all" ? filterLabels[filter] : "")}
            onClearSearch={() => {
              setText("");
              void navigate({ search: {}, replace: true });
            }}
            emptyTitle="O site ainda não usa imagens da biblioteca"
            emptyDescription="Escolha imagens na vitrine, nos blocos das páginas ou no SEO."
            noResultsDescription="Nenhuma imagem corresponde à pesquisa e ao filtro."
          />
        }
      />

      <ConfirmDialog
        open={retiring !== null}
        onOpenChange={(open) => !open && setRetiring(null)}
        title={`Retirar «${retiring?.title ?? ""}» do espaço público?`}
        description="As cópias para a web são apagadas do espaço público. O original continua na biblioteca. Se uma versão antiga que a usava for restaurada, a imagem volta a ser copiada."
        confirmLabel="Retirar"
        destructive
        busy={busy}
        onConfirm={() => (retiring ? retire(retiring) : false)}
      />
    </div>
  );
}
