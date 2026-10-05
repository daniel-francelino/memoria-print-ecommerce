import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { Boxes } from "lucide-react";
import { useState } from "react";

import { ListContent, ListToolbar, listFailure } from "@/components/admin/list-content";
import { ActiveStatusBadge } from "@/components/admin/active-status-badge";
import { PageHeader } from "@/components/admin/page-header";
import { PaginationBar } from "@/components/admin/pagination-bar";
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
import { getVariantThumbs } from "@/lib/media/links.functions";

import { can } from "@/lib/auth/actions";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import { useAuth } from "@/lib/auth/use-auth";
import { activeStatusLabels, supplyLabels, type Supply } from "@/lib/catalog/types";
import { listVariants } from "@/lib/catalog/variants.functions";
import { formatMoney } from "@/lib/format";

export const Route = createFileRoute("/admin/_app/variants/")({
  head: adminHead("Variações"),
  beforeLoad: ({ context }) => requireAction(context, "variants.view"),
  component: VariantsPage,
});

const PAGE_SIZE = 10;
type Tab = "all" | "active" | "inactive";
type SupplyFilter = "all" | Supply;

function VariantsPage() {
  const auth = useAuth();
  const list = useListState<Tab>("all");
  const [supply, setSupply] = useState<SupplyFilter>("all");

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["variants", list.status, supply, list.debouncedSearch, list.page],
    queryFn: () =>
      listVariants({
        data: {
          page: list.page,
          pageSize: PAGE_SIZE,
          status: list.status,
          supply,
          search: list.debouncedSearch || undefined,
        },
      }),
    placeholderData: keepPreviousData,
  });

  const { data: thumbs } = useQuery({
    queryKey: ["variant-thumbs", data?.ok ? data.rows.map((row) => row.id) : []],
    queryFn: () =>
      getVariantThumbs({ data: { variantIds: data?.ok ? data.rows.map((row) => row.id) : [] } }),
    enabled: !!data?.ok && data.rows.length > 0,
  });
  const thumbOf = (id: string) => (thumbs?.ok ? thumbs.thumbs[id] : undefined);

  const seeCosts = data?.ok ? data.canSeeCosts : false;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Variações"
        description="Tudo o que se vende em concreto: cada combinação de opções, com SKU, preço e fornecimento."
        breadcrumbs={[{ label: "Catálogo" }, { label: "Variações" }]}
        actions={
          can(auth, "variants.create") ? (
            <Button asChild>
              <Link to="/admin/variants/new" search={{}}>
                Nova variação
              </Link>
            </Button>
          ) : null
        }
      />

      <ListToolbar<Tab>
        tabs={[
          { value: "all", label: "Todas" },
          { value: "active", label: "Ativas" },
          { value: "inactive", label: "Inativas" },
        ]}
        status={list.status}
        onStatusChange={list.setStatus}
        search={list.search}
        onSearchChange={list.setSearch}
        placeholder="Pesquisar por SKU"
        extra={
          <Select
            value={supply}
            onValueChange={(value) => {
              setSupply(value as SupplyFilter);
              list.setPage(1);
            }}
          >
            <SelectTrigger className="sm:w-44" aria-label="Fornecimento">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todo o fornecimento</SelectItem>
              <SelectItem value="stock">{supplyLabels.stock}</SelectItem>
              <SelectItem value="made_to_order">{supplyLabels.made_to_order}</SelectItem>
            </SelectContent>
          </Select>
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
        emptyIcon={Boxes}
        emptyTitle="Ainda não há variações"
        emptyDescription="As variações criam-se a partir de um produto, com o SKU e o preço de cada combinação."
        renderRow={(variant) => (
          <li key={variant.id}>
            <Link
              to="/admin/variants/$variantId"
              params={{ variantId: variant.id }}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card p-4 transition-colors hover:bg-accent"
            >
              <span className="flex min-w-0 items-center gap-3">
                <MediaThumb
                  url={thumbOf(variant.id)}
                  alt=""
                  className="size-14 shrink-0 rounded-md"
                />
                <span className="min-w-0">
                  <span className="block font-medium text-foreground">
                    {variant.productName} · {variant.label}
                  </span>
                  <span className="block text-sm text-muted-foreground">
                    {variant.sku} · {supplyLabels[variant.supply]}
                    {variant.supply === "made_to_order" && variant.leadTimeDays
                      ? ` (${variant.leadTimeDays} dias úteis)`
                      : ""}
                  </span>
                </span>
              </span>
              <span className="flex items-center gap-3">
                <span className="text-right text-sm">
                  <span className="block text-foreground">{formatMoney(variant.priceCents)}</span>
                  {seeCosts ? (
                    <span className="block text-xs text-muted-foreground">
                      Custo{" "}
                      {variant.costCents === null || variant.costCents === undefined
                        ? "desconhecido"
                        : formatMoney(variant.costCents)}
                    </span>
                  ) : null}
                </span>
                <ActiveStatusBadge
                  status={variant.status}
                  label={activeStatusLabels[variant.status]}
                />
              </span>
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
