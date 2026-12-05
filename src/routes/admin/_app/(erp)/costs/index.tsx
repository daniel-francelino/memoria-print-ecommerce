import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { Calculator } from "lucide-react";
import { DataTable } from "@/components/shared/admin/data-table";
import { ListToolbar } from "@/components/shared/admin/list-content";
import { PageHeader } from "@/components/shared/admin/page-header";
import { SearchableEmptyState } from "@/components/shared/admin/searchable-empty-state";
import {
  COST_PAGE_SIZE,
  costTabs,
  marginColumns,
  orderCostColumns,
  type CostTab,
} from "@/components/erp/costs/cost-columns";
import { useListState } from "@/hooks/shared/use-list-state";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { listOrderCosts, listSaleMargins } from "@/lib/erp/costs/costs.functions";
import type { OrderCostSummary, SaleMarginRow } from "@/lib/erp/costs/types";
import { listTableProps, rowActionsFor } from "@/lib/shared/list-table";
import { QueryKey } from "@/lib/shared/query-keys";
import { Action } from "@/lib/shared/auth/actions";

export const Route = createFileRoute("/admin/_app/(erp)/costs/")({
  head: adminHead("Custos"),
  beforeLoad: ({ context }) => requireAction(context, Action.Costs.View),
  component: CostsPage,
});

function CostsPage() {
  const list = useListState<CostTab>("orders");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Custos"
        description="Custo estimado e apurado por encomenda, e a margem de cada venda. Valores provisórios até o custo estar fechado."
        breadcrumbs={[{ label: "Finanças" }, { label: "Custos" }]}
      />

      <ListToolbar<CostTab>
        tabs={costTabs}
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

type ListState = ReturnType<typeof useListState<CostTab>>;

function OrderCosts({ list }: { list: ListState }) {
  const router = useRouter();
  const query = useQuery({
    queryKey: [QueryKey.OrderCosts, list.debouncedSearch, list.page],
    queryFn: () =>
      listOrderCosts({
        data: {
          page: list.page,
          pageSize: COST_PAGE_SIZE,
          search: list.debouncedSearch || undefined,
        },
      }),
    placeholderData: keepPreviousData,
  });
  const table = listTableProps({ query, list, pageSize: COST_PAGE_SIZE });

  return (
    <DataTable
      {...table}
      caption="Custos por encomenda"
      columns={orderCostColumns}
      rowKey={(item) => item.orderId}
      rowLabel={(item) => item.number}
      actions={rowActionsFor<OrderCostSummary>({
        onEdit: (item) =>
          void router.navigate({ to: "/admin/costs/$orderId", params: { orderId: item.orderId } }),
      })}
      empty={
        <SearchableEmptyState
          icon={Calculator}
          search={list.debouncedSearch}
          onClearSearch={() => list.setSearch("")}
          emptyTitle="Ainda não há custos"
          emptyDescription="As encomendas confirmadas aparecem aqui com o custo estimado."
          noResultsDescription="Tente outro número ou cliente."
        />
      }
    />
  );
}

function Margins({ list }: { list: ListState }) {
  const router = useRouter();
  const query = useQuery({
    queryKey: [QueryKey.SaleMargins, list.debouncedSearch, list.page],
    queryFn: () =>
      listSaleMargins({
        data: {
          page: list.page,
          pageSize: COST_PAGE_SIZE,
          search: list.debouncedSearch || undefined,
        },
      }),
    placeholderData: keepPreviousData,
  });
  const table = listTableProps({ query, list, pageSize: COST_PAGE_SIZE });

  return (
    <DataTable
      {...table}
      caption="Margem das vendas"
      columns={marginColumns}
      rowKey={(item) => item.saleId}
      rowLabel={(item) => item.number}
      actions={rowActionsFor<SaleMarginRow>({
        onEdit: (item) =>
          void router.navigate({ to: "/admin/sales/$saleId", params: { saleId: item.saleId } }),
      })}
      empty={
        <SearchableEmptyState
          icon={Calculator}
          search={list.debouncedSearch}
          onClearSearch={() => list.setSearch("")}
          emptyTitle="Ainda não há vendas"
          emptyDescription="A margem de cada venda confirmada aparece aqui."
        />
      }
    />
  );
}
