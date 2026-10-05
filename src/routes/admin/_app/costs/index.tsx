import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { Calculator } from "lucide-react";

import { ListContent, ListToolbar, listFailure } from "@/components/admin/list-content";
import { PageHeader } from "@/components/admin/page-header";
import { PaginationBar } from "@/components/admin/pagination-bar";
import { Badge } from "@/components/ui/badge";
import { useListState } from "@/hooks/use-list-state";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import { listOrderCosts, listSaleMargins } from "@/lib/costs/costs.functions";
import { formatDate, formatMoney } from "@/lib/format";
import { costQualityLabels } from "@/lib/sales/types";

export const Route = createFileRoute("/admin/_app/costs/")({
  head: adminHead("Custos"),
  beforeLoad: ({ context }) => requireAction(context, "costs.view"),
  component: CostsPage,
});

const PAGE_SIZE = 10;
type Tab = "orders" | "margins";

function CostsPage() {
  const list = useListState<Tab>("orders");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Custos"
        description="Custo estimado e apurado por encomenda, e a margem de cada venda. Valores provisórios até o custo estar fechado."
        breadcrumbs={[{ label: "Finanças" }, { label: "Custos" }]}
      />

      <ListToolbar<Tab>
        tabs={[
          { value: "orders", label: "Encomendas" },
          { value: "margins", label: "Margem das vendas" },
        ]}
        status={list.status}
        onStatusChange={list.setStatus}
        search={list.search}
        onSearchChange={list.setSearch}
        placeholder="Pesquisar por número ou cliente"
      />

      {list.status === "orders" ? <OrderCosts list={list} /> : <Margins list={list} />}
    </div>
  );
}

type ListState = ReturnType<typeof useListState<Tab>>;

function OrderCosts({ list }: { list: ListState }) {
  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["order-costs", list.debouncedSearch, list.page],
    queryFn: () =>
      listOrderCosts({
        data: { page: list.page, pageSize: PAGE_SIZE, search: list.debouncedSearch || undefined },
      }),
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <ListContent
        isLoading={isLoading}
        isStale={isFetching}
        failure={listFailure(data, isLoading)}
        onRetry={() => void refetch()}
        rows={data?.ok ? data.rows : []}
        search={list.debouncedSearch}
        onClearSearch={() => list.setSearch("")}
        emptyIcon={Calculator}
        emptyTitle="Ainda não há custos"
        emptyDescription="As encomendas confirmadas aparecem aqui com o custo estimado."
        renderRow={(item) => (
          <li key={item.orderId}>
            <Link
              to="/admin/costs/$orderId"
              params={{ orderId: item.orderId }}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card p-4 transition-colors hover:bg-accent"
            >
              <span className="min-w-0">
                <span className="block font-medium text-foreground">
                  {item.number} · {item.customerName ?? "Sem cliente"}
                </span>
                <span className="block text-sm text-muted-foreground">
                  Estimado{" "}
                  {item.estimatedCents === null ? "por apurar" : formatMoney(item.estimatedCents)}
                  {item.estimateIncomplete && item.estimatedCents !== null ? " (incompleto)" : ""} ·
                  apurado {formatMoney(item.actualCents)} · linhas fechadas {item.closedLines}/
                  {item.lines}
                </span>
              </span>
              <span className="flex flex-wrap items-center gap-2 text-sm">
                <Badge variant={item.quality === "actual" ? "outline" : "secondary"}>
                  {costQualityLabels[item.quality]}
                </Badge>
                <span className="text-foreground">
                  {item.effectiveCents === null ? "—" : formatMoney(item.effectiveCents)}
                </span>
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
    </>
  );
}

function Margins({ list }: { list: ListState }) {
  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["sale-margins", list.page],
    queryFn: () => listSaleMargins({ data: { page: list.page, pageSize: PAGE_SIZE } }),
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <ListContent
        isLoading={isLoading}
        isStale={isFetching}
        failure={listFailure(data, isLoading)}
        onRetry={() => void refetch()}
        rows={data?.ok ? data.rows : []}
        search=""
        onClearSearch={() => undefined}
        emptyIcon={Calculator}
        emptyTitle="Ainda não há vendas"
        emptyDescription="A margem de cada venda confirmada aparece aqui."
        renderRow={(item) => (
          <li key={item.saleId}>
            <Link
              to="/admin/sales/$saleId"
              params={{ saleId: item.saleId }}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card p-4 transition-colors hover:bg-accent"
            >
              <span className="min-w-0">
                <span className="block font-medium text-foreground">{item.number}</span>
                <span className="block text-sm text-muted-foreground">
                  {formatDate(item.saleDate)} · líquido {formatMoney(item.netCents)} · custo{" "}
                  {item.costCents === null ? "por apurar" : formatMoney(item.costCents)}
                </span>
              </span>
              <span className="flex items-center gap-2 text-sm">
                {item.provisional ? <Badge variant="secondary">Provisória</Badge> : null}
                <span className="text-foreground">{formatMoney(item.marginCents)}</span>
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
    </>
  );
}
