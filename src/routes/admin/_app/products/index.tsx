import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { Package } from "lucide-react";

import { ListContent, ListToolbar, listFailure } from "@/components/admin/list-content";
import { PageHeader } from "@/components/admin/page-header";
import { PaginationBar } from "@/components/admin/pagination-bar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useListState } from "@/hooks/use-list-state";
import { can } from "@/lib/auth/actions";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import { useAuth } from "@/lib/auth/use-auth";
import { listProducts } from "@/lib/catalog/products.functions";
import { offerLabels, productStatusLabels } from "@/lib/catalog/types";

export const Route = createFileRoute("/admin/_app/products/")({
  head: adminHead("Produtos"),
  beforeLoad: ({ context }) => requireAction(context, "products.view"),
  component: ProductsPage,
});

const PAGE_SIZE = 10;
type Tab = "all" | "draft" | "active" | "archived";

function ProductsPage() {
  const auth = useAuth();
  const list = useListState<Tab>("all");

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["products", list.status, list.debouncedSearch, list.page],
    queryFn: () =>
      listProducts({
        data: {
          page: list.page,
          pageSize: PAGE_SIZE,
          status: list.status,
          search: list.debouncedSearch || undefined,
        },
      }),
    placeholderData: keepPreviousData,
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Produtos"
        description="As fichas do que vende. Os preços e os SKUs ficam nas variações de cada produto."
        breadcrumbs={[{ label: "Catálogo" }, { label: "Produtos" }]}
        actions={
          can(auth, "products.create") ? (
            <Button asChild>
              <Link to="/admin/products/new">Novo produto</Link>
            </Button>
          ) : null
        }
      />

      <ListToolbar<Tab>
        tabs={[
          { value: "all", label: "Todos" },
          { value: "draft", label: "Rascunho" },
          { value: "active", label: "Ativos" },
          { value: "archived", label: "Arquivados" },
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
        emptyIcon={Package}
        emptyTitle="Ainda não há produtos"
        emptyDescription="Crie um produto e depois as suas variações."
        renderRow={(product) => (
          <li key={product.id}>
            <Link
              to="/admin/products/$productId"
              params={{ productId: product.id }}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card p-4 transition-colors hover:bg-accent"
            >
              <span className="min-w-0">
                <span className="block font-medium text-foreground">{product.name}</span>
                <span className="block text-sm text-muted-foreground">
                  {[
                    product.category?.name,
                    product.collection?.name,
                    offerLabels[product.offer],
                    product.variantCount === null
                      ? null
                      : product.variantCount === 1
                        ? "1 variação"
                        : `${product.variantCount} variações`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </span>
              <Badge variant="outline">{productStatusLabels[product.status]}</Badge>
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
