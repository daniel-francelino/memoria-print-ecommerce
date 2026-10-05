import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { Layers } from "lucide-react";

import { ListContent, ListToolbar, listFailure } from "@/components/admin/list-content";
import { PageHeader } from "@/components/admin/page-header";
import { PaginationBar } from "@/components/admin/pagination-bar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { MediaThumb } from "@/components/media/media-thumb";
import { useListState } from "@/hooks/use-list-state";
import { getCollectionThumbs } from "@/lib/media/links.functions";

import { can } from "@/lib/auth/actions";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import { useAuth } from "@/lib/auth/use-auth";
import { listCollections } from "@/lib/catalog/collections.functions";
import { collectionStatusLabels } from "@/lib/catalog/types";
import { formatDate } from "@/lib/format";

export const Route = createFileRoute("/admin/_app/collections/")({
  head: adminHead("Coleções"),
  beforeLoad: ({ context }) => requireAction(context, "collections.view"),
  component: CollectionsPage,
});

const PAGE_SIZE = 10;
type Tab = "all" | "draft" | "active" | "archived";

function CollectionsPage() {
  const auth = useAuth();
  const list = useListState<Tab>("all");

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["collections", list.status, list.debouncedSearch, list.page],
    queryFn: () =>
      listCollections({
        data: {
          page: list.page,
          pageSize: PAGE_SIZE,
          status: list.status,
          search: list.debouncedSearch || undefined,
        },
      }),
    placeholderData: keepPreviousData,
  });

  const { data: thumbs } = useQuery({
    queryKey: ["collection-thumbs", data?.ok ? data.rows.map((row) => row.id) : []],
    queryFn: () =>
      getCollectionThumbs({
        data: { collectionIds: data?.ok ? data.rows.map((row) => row.id) : [] },
      }),
    enabled: !!data?.ok && data.rows.length > 0,
  });
  const thumbOf = (id: string) => (thumbs?.ok ? thumbs.thumbs[id] : undefined);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Coleções"
        description="Agrupamentos criativos das suas peças, que podem juntar prints, postais e outros produtos."
        breadcrumbs={[{ label: "Catálogo" }, { label: "Coleções" }]}
        actions={
          can(auth, "collections.create") ? (
            <Button asChild>
              <Link to="/admin/collections/new">Nova coleção</Link>
            </Button>
          ) : null
        }
      />

      <ListToolbar<Tab>
        tabs={[
          { value: "all", label: "Todas" },
          { value: "draft", label: "Rascunho" },
          { value: "active", label: "Ativas" },
          { value: "archived", label: "Arquivadas" },
        ]}
        status={list.status}
        onStatusChange={list.setStatus}
        search={list.search}
        onSearchChange={list.setSearch}
        placeholder="Pesquisar por nome"
      />

      <ListContent
        isLoading={isLoading}
        isStale={isFetching}
        failure={listFailure(data, isLoading)}
        onRetry={() => void refetch()}
        rows={data?.ok ? data.rows : []}
        search={list.debouncedSearch}
        onClearSearch={() => list.setSearch("")}
        emptyIcon={Layers}
        emptyTitle="Ainda não há coleções"
        emptyDescription="Crie uma coleção para agrupar peças ligadas por um lugar, uma história ou um tema."
        renderRow={(collection) => (
          <li key={collection.id}>
            <Link
              to="/admin/collections/$collectionId"
              params={{ collectionId: collection.id }}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card p-4 transition-colors hover:bg-accent"
            >
              <span className="flex min-w-0 items-center gap-3">
                <MediaThumb
                  url={thumbOf(collection.id)}
                  alt=""
                  className="size-14 shrink-0 rounded-md"
                />
                <span className="min-w-0">
                  <span className="block font-medium text-foreground">{collection.name}</span>
                  <span className="block text-sm text-muted-foreground">
                    {collection.productCount === null
                      ? "Produtos indisponíveis para o seu perfil"
                      : collection.productCount === 1
                        ? "1 produto"
                        : `${collection.productCount} produtos`}
                    {collection.launchDate
                      ? ` · Lançamento ${formatDate(collection.launchDate)}`
                      : ""}
                  </span>
                </span>
              </span>
              <Badge variant="outline">{collectionStatusLabels[collection.status]}</Badge>
            </Link>
          </li>
        )}
      />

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
