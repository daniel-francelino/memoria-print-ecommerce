import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { Shapes } from "lucide-react";

import { ListContent, ListToolbar, listFailure } from "@/components/admin/list-content";
import { PageHeader } from "@/components/admin/page-header";
import { PaginationBar } from "@/components/admin/pagination-bar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useListState } from "@/hooks/use-list-state";
import { can } from "@/lib/auth/actions";
import { adminHead } from "@/lib/auth/head";
import { requireAction } from "@/lib/auth/guards";
import { listCategories } from "@/lib/catalog/categories.functions";
import { activeStatusLabels } from "@/lib/catalog/types";
import { useAuth } from "@/lib/auth/use-auth";

export const Route = createFileRoute("/admin/_app/categories/")({
  head: adminHead("Categorias"),
  beforeLoad: ({ context }) => requireAction(context, "categories.view"),
  component: CategoriesPage,
});

const PAGE_SIZE = 10;
type Tab = "active" | "inactive" | "all";

function CategoriesPage() {
  const auth = useAuth();
  const list = useListState<Tab>("active");

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["categories", list.status, list.debouncedSearch, list.page],
    queryFn: () =>
      listCategories({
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
        title="Categorias"
        description="Os tipos de objeto que vende e as opções que os distinguem (tamanho, cor, papel…)."
        breadcrumbs={[{ label: "Catálogo" }, { label: "Categorias" }]}
        actions={
          can(auth, "categories.create") ? (
            <Button asChild>
              <Link to="/admin/categories/new">Nova categoria</Link>
            </Button>
          ) : null
        }
      />

      <ListToolbar<Tab>
        tabs={[
          { value: "active", label: "Ativas" },
          { value: "inactive", label: "Inativas" },
          { value: "all", label: "Todas" },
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
        emptyIcon={Shapes}
        emptyTitle={
          list.status === "inactive" ? "Não há categorias inativas" : "Ainda não há categorias"
        }
        emptyDescription="Crie uma categoria para começar a organizar os produtos."
        renderRow={(category) => (
          <li key={category.id}>
            <Link
              to="/admin/categories/$categoryId"
              params={{ categoryId: category.id }}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card p-4 transition-colors hover:bg-accent"
            >
              <span className="min-w-0">
                <span className="block font-medium text-foreground">{category.name}</span>
                <span className="block text-sm text-muted-foreground">
                  {category.attributeCount === 1
                    ? "1 atributo"
                    : `${category.attributeCount} atributos`}
                  {category.productCount === null
                    ? ""
                    : ` · ${category.productCount === 1 ? "1 produto" : `${category.productCount} produtos`}`}
                </span>
              </span>
              <Badge variant="outline">{activeStatusLabels[category.status]}</Badge>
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
