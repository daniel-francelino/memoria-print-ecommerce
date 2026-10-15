import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { ClipboardList, ExternalLink, ImagePlus, Search } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { EmptyState } from "@/components/shared/admin/empty-state";
import { PageHeader } from "@/components/shared/admin/page-header";
import { MediaThumb } from "@/components/shared/media/media-thumb";
import { ZoomableThumb } from "@/components/shared/media/zoomable-thumb";
import { Badge } from "@/components/shared/ui/badge";
import { Button } from "@/components/shared/ui/button";
import { Input } from "@/components/shared/ui/input";
import { Skeleton } from "@/components/shared/ui/skeleton";
import { useDebouncedValue } from "@/hooks/shared/use-debounced-value";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { formatDate } from "@/lib/shared/format";
import { formatBytes, isDocumentMime } from "@/lib/shared/media/limits";
import { getOrderAttachmentLink } from "@/lib/erp/orders/attachments.functions";
import { listOrderLibrary, type OrderLibraryItem } from "@/lib/erp/orders/order-library.functions";

export const Route = createFileRoute("/admin/_app/(shared)/media/orders")({
  head: adminHead("Referências das encomendas"),
  beforeLoad: ({ context }) => requireAction(context, "media.view"),
  component: OrderReferencesPage,
});

const PAGE_SIZE = 24;

/** The reference files of the orders, next to the library but apart from it: read only. */
function OrderReferencesPage() {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const term = useDebouncedValue(search.trim(), 300);

  const query = useQuery({
    queryKey: ["order-library", term, page],
    queryFn: () =>
      listOrderLibrary({
        data: { page, pageSize: PAGE_SIZE, ...(term ? { search: term } : {}) },
      }),
    placeholderData: keepPreviousData,
  });
  const result = query.data?.ok ? query.data : null;
  const items = result?.rows ?? [];
  const pages = Math.max(1, Math.ceil((result?.total ?? 0) / PAGE_SIZE));

  async function open(item: OrderLibraryItem) {
    // A tab opened by the click itself is not taken for a pop-up, even if the link comes later.
    const tab = window.open("", "_blank");
    if (tab) tab.opener = null;
    const link = await getOrderAttachmentLink({ data: { id: item.id } });
    if (!link.ok) {
      tab?.close();
      toast.error(link.message);
      return;
    }
    if (tab) tab.location.href = link.url;
    else window.location.assign(link.url);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Referências das encomendas"
        description="Imagens e PDFs anexados às encomendas. Ficam privados da encomenda a que pertencem: aqui só se veem e se abrem."
        breadcrumbs={[{ label: "Catálogo" }, { label: "Mídia" }, { label: "Encomendas" }]}
      />

      <div className="relative max-w-sm">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <Input
          type="search"
          aria-label="Buscar por título ou número da encomenda"
          placeholder="Título ou número da encomenda"
          className="pl-9"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            setPage(1);
          }}
        />
      </div>

      {query.isLoading ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }, (_, index) => (
            <Skeleton key={index} className="h-24 w-full" />
          ))}
        </div>
      ) : query.data && !query.data.ok ? (
        <p role="alert" className="text-sm text-destructive">
          {query.data.message}
        </p>
      ) : items.length === 0 ? (
        <EmptyState
          icon={ImagePlus}
          title={term ? "Nada encontrado" : "Nenhuma referência de encomenda ainda"}
          description={
            term
              ? "Tente outro título ou o número da encomenda."
              : "As imagens e os PDFs anexados na ficha de uma encomenda aparecem aqui."
          }
        />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => (
            <li
              key={item.id}
              className="flex items-start gap-3 rounded-xl border border-border bg-card p-3"
            >
              {isDocumentMime(item.mime) ? (
                <MediaThumb url={null} alt="" document className="size-16 shrink-0 rounded-lg" />
              ) : (
                <ZoomableThumb
                  url={item.displayUrl ?? item.thumbUrl}
                  title={item.title}
                  className="size-16 rounded-lg"
                />
              )}
              <div className="min-w-0 flex-1 space-y-1">
                <p className="truncate text-sm font-medium text-foreground">{item.title}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {item.customerName ?? "Sem cliente"} · {formatBytes(item.sizeBytes)} ·{" "}
                  {formatDate(item.createdAt)}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <Button asChild variant="outline" size="sm">
                    <Link to="/admin/orders/$orderId" params={{ orderId: item.orderId }}>
                      <ClipboardList aria-hidden="true" />
                      {item.orderNumber}
                    </Link>
                  </Button>
                  <Button type="button" variant="ghost" size="sm" onClick={() => void open(item)}>
                    <ExternalLink aria-hidden="true" />
                    Abrir
                  </Button>
                  {item.source === "customer" ? (
                    <Badge variant="outline">Enviada pelo cliente</Badge>
                  ) : null}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      {pages > 1 ? (
        <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
          <span>
            Página {page} de {pages}
          </span>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={page <= 1}
              onClick={() => setPage((current) => current - 1)}
            >
              Anterior
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={page >= pages}
              onClick={() => setPage((current) => current + 1)}
            >
              Próxima
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
