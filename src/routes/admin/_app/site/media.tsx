import { useQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ExternalLink, ImageOff, Search, SearchX, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { EmptyState } from "@/components/admin/empty-state";
import { PageHeader } from "@/components/admin/page-header";
import { PaginationBar } from "@/components/admin/pagination-bar";
import { ListSkeleton } from "@/components/admin/skeletons";
import { PublishButton } from "@/components/cms/publish-dialog";
import { MediaThumb } from "@/components/media/media-thumb";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useServerAction } from "@/hooks/use-server-action";
import { can } from "@/lib/auth/actions";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import { formatDateTime } from "@/lib/format";
import { listSiteMedia, revokeSiteMedia } from "@/lib/site/media.functions";
import type { SiteMediaItem } from "@/lib/site/types";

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

export const Route = createFileRoute("/admin/_app/site/media")({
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

/** Where an image stands, in words. */
function statusOf(item: SiteMediaItem) {
  if (item.status === "pending")
    return { label: "Entra na próxima publicação", tone: "border border-azul text-azul" };
  if (item.status === "revoked")
    return { label: "Retirada do espaço público", tone: "bg-areia-escura text-muted-foreground" };
  if (item.inLatest) return { label: "No ar", tone: "bg-cacto text-primary-foreground" };
  if (item.inDraft)
    return { label: "Entra na próxima publicação", tone: "border border-azul text-azul" };
  return { label: "Pública · sem uso", tone: "bg-argila/15 text-terracota-escura" };
}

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

  return (
    <div className="space-y-6">
      <PageHeader
        title="Imagens do site"
        description="Cópias para a web das imagens que o site usa. O original fica sempre na biblioteca, privado."
        breadcrumbs={[{ label: "Site", to: "/admin/site" }, { label: "Imagens do site" }]}
        actions={<PublishButton />}
      />

      <details className="rounded-2xl border border-border bg-card p-4 text-sm text-muted-foreground">
        <summary className="cursor-pointer font-medium text-foreground">Como funciona</summary>
        <p className="mt-2">
          As imagens escolhidas no site (vitrine, blocos, imagem de compartilhamento) só ficam
          visíveis para o público ao publicar. Cada uma ganha uma cópia leve para a web, sem dados
          de localização. O original fica sempre privado na biblioteca. Uma imagem que já não é
          usada pode ser retirada; quem a baixou antes continua com ela.
        </p>
      </details>

      {isLoading ? (
        <ListSkeleton rows={4} height="h-20" />
      ) : !data?.ok ? (
        <EmptyState
          title="Não foi possível carregar as imagens"
          description={data?.message ?? "Tente novamente."}
          action={<Button onClick={() => void refetch()}>Tentar novamente</Button>}
        />
      ) : data.items.length === 0 ? (
        <EmptyState
          icon={ImageOff}
          title="O site ainda não usa imagens da biblioteca"
          description="Escolha imagens na vitrine, nos blocos das páginas ou no SEO."
        />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative w-full sm:max-w-xs">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden
              />
              <Input
                type="search"
                aria-label="Pesquisar imagens"
                placeholder="Nome da imagem"
                className="h-11 pl-9 md:h-10"
                value={text}
                onChange={(event) => setText(event.target.value)}
              />
            </div>
            <div role="group" aria-label="Filtrar por estado" className="flex flex-wrap gap-2">
              {FILTERS.map((item) => (
                <Button
                  key={item}
                  type="button"
                  size="sm"
                  variant={filter === item ? "default" : "outline"}
                  className="min-h-10 rounded-full"
                  aria-pressed={filter === item}
                  onClick={() =>
                    void navigate({
                      search: (current) => ({
                        ...current,
                        state: item === "all" ? undefined : item,
                        page: undefined,
                      }),
                      replace: true,
                    })
                  }
                >
                  {filterLabels[item]}
                </Button>
              ))}
            </div>
          </div>
          {unused.length > 0 && canRetire ? (
            <p className="text-sm text-muted-foreground">
              {unused.length === 1
                ? "1 imagem pública já não é usada pelo site."
                : `${unused.length} imagens públicas já não são usadas pelo site.`}
            </p>
          ) : null}
          <ul className="space-y-3" aria-busy={isFetching}>
            {visible.map((item) => {
              const status = statusOf(item);
              const retirable = item.status === "active" && !item.inDraft && !item.inLatest;
              return (
                <li
                  key={item.versionId}
                  className="flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-card p-3"
                >
                  <MediaThumb
                    url={item.status === "active" ? item.smallUrl : item.thumbUrl}
                    alt=""
                    className="size-16 shrink-0 rounded-xl"
                  />
                  <div className="min-w-0 flex-1 basis-56 space-y-1">
                    <p className="truncate font-medium text-foreground">{item.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {item.width && item.height ? `${item.width} × ${item.height} px` : ""}
                      {item.publishedAt
                        ? ` · publicada em ${formatDateTime(item.publishedAt)}${item.publishedByName ? ` por ${item.publishedByName}` : ""}`
                        : ""}
                    </p>
                    <span
                      className={`inline-block rounded-full px-2 py-0.5 text-xs ${status.tone}`}
                    >
                      {status.label}
                    </span>
                  </div>
                  <div className="ml-auto flex items-center gap-2">
                    {item.status === "active" && item.smallUrl ? (
                      <Button asChild variant="ghost" size="sm">
                        <a href={item.smallUrl} target="_blank" rel="noopener noreferrer">
                          <ExternalLink aria-hidden />
                          Endereço público
                        </a>
                      </Button>
                    ) : null}
                    {canRetire && retirable ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={busy}
                        onClick={() => setRetiring(item)}
                      >
                        <Trash2 aria-hidden />
                        Retirar
                      </Button>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
          {filtered.length === 0 ? (
            <EmptyState
              icon={SearchX}
              title="Nenhuma imagem encontrada"
              description="Nenhuma imagem corresponde à pesquisa e ao filtro."
              action={
                <Button
                  variant="outline"
                  onClick={() => {
                    setText("");
                    void navigate({ search: {}, replace: true });
                  }}
                >
                  Limpar filtros
                </Button>
              }
            />
          ) : (
            <PaginationBar
              page={page}
              pageSize={PAGE_SIZE}
              total={filtered.length}
              onPageChange={(next) =>
                void navigate({
                  search: (current) => ({ ...current, page: next > 1 ? next : undefined }),
                })
              }
            />
          )}
        </>
      )}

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
