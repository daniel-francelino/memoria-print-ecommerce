import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { Package } from "lucide-react";
import { useState } from "react";

import { ListContent, ListToolbar, listFailure } from "@/components/admin/list-content";
import { PageHeader } from "@/components/admin/page-header";
import { PaginationBar } from "@/components/admin/pagination-bar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { MediaThumb } from "@/components/media/media-thumb";
import { useListState } from "@/hooks/use-list-state";
import { getProductThumbs } from "@/lib/media/links.functions";

import { can } from "@/lib/auth/actions";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import { useAuth } from "@/lib/auth/use-auth";
import { listProductFilters, listProducts } from "@/lib/catalog/products.functions";
import { offerLabels, productStatusLabels, type Offer } from "@/lib/catalog/types";
import { formatMoney } from "@/lib/format";

export const Route = createFileRoute("/admin/_app/products/")({
  head: adminHead("Produtos"),
  beforeLoad: ({ context }) => requireAction(context, "products.view"),
  component: ProductsPage,
});

const PAGE_SIZE = 10;
type Tab = "all" | "draft" | "active" | "archived";
const ALL = "all";

const priceText = (range: { min: number; max: number } | null) =>
  range === null
    ? null
    : range.min === range.max
      ? formatMoney(range.min)
      : `${formatMoney(range.min)} – ${formatMoney(range.max)}`;

function ProductsPage() {
  const auth = useAuth();
  const list = useListState<Tab>("all");
  const [categoryId, setCategoryId] = useState(ALL);
  const [collectionId, setCollectionId] = useState(ALL);
  const [offer, setOffer] = useState(ALL);

  const { data: filters } = useQuery({
    queryKey: ["product-filters"],
    queryFn: () => listProductFilters(),
  });

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: [
      "products",
      list.status,
      categoryId,
      collectionId,
      offer,
      list.debouncedSearch,
      list.page,
    ],
    queryFn: () =>
      listProducts({
        data: {
          page: list.page,
          pageSize: PAGE_SIZE,
          status: list.status,
          search: list.debouncedSearch || undefined,
          ...(categoryId !== ALL ? { categoryId } : {}),
          ...(collectionId !== ALL ? { collectionId } : {}),
          ...(offer !== ALL ? { offer: offer as Offer } : {}),
        },
      }),
    placeholderData: keepPreviousData,
  });

  const { data: thumbs } = useQuery({
    queryKey: ["product-thumbs", data?.ok ? data.rows.map((row) => row.id) : []],
    queryFn: () =>
      getProductThumbs({ data: { productIds: data?.ok ? data.rows.map((row) => row.id) : [] } }),
    enabled: !!data?.ok && data.rows.length > 0,
  });
  const thumbOf = (id: string) => (thumbs?.ok ? thumbs.thumbs[id] : undefined);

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
        placeholder="Pesquisar por nome ou SKU"
        extra={
          <div className="flex flex-wrap gap-2">
            <FilterSelect
              label="Categoria"
              all="Todas as categorias"
              value={categoryId}
              onChange={(value) => {
                setCategoryId(value);
                list.setPage(1);
              }}
              options={filters?.ok ? filters.categories : []}
            />
            <FilterSelect
              label="Coleção"
              all="Todas as coleções"
              value={collectionId}
              onChange={(value) => {
                setCollectionId(value);
                list.setPage(1);
              }}
              options={filters?.ok ? filters.collections : []}
            />
            <FilterSelect
              label="Oferta"
              all="Toda a oferta"
              value={offer}
              onChange={(value) => {
                setOffer(value);
                list.setPage(1);
              }}
              options={(Object.keys(offerLabels) as Offer[]).map((key) => ({
                id: key,
                name: offerLabels[key],
              }))}
            />
          </div>
        }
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
              <span className="flex min-w-0 items-center gap-3">
                <MediaThumb
                  url={thumbOf(product.id)}
                  alt=""
                  className="size-14 shrink-0 rounded-md"
                />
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
                      priceText(product.priceRange),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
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

/** Compact select used for the list filters. */
function FilterSelect({
  label,
  all,
  value,
  onChange,
  options,
}: {
  label: string;
  all: string;
  value: string;
  onChange: (value: string) => void;
  options: { id: string; name: string }[];
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="w-full sm:w-44" aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL}>{all}</SelectItem>
        {options.map((option) => (
          <SelectItem key={option.id} value={option.id}>
            {option.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
