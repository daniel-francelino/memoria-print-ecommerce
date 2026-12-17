import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Clock } from "lucide-react";
import { DataTable } from "@/components/shared/admin/data-table";
import { ListToolbar } from "@/components/shared/admin/list-content";
import { PageHeader } from "@/components/shared/admin/page-header";
import { SearchableEmptyState } from "@/components/shared/admin/searchable-empty-state";
import { awaitingColumns } from "@/components/erp/orders/awaiting-columns";
import { AwaitingReviewPanel } from "@/components/erp/orders/awaiting-review-panel";
import { useListState } from "@/hooks/shared/use-list-state";
import { Action } from "@/lib/shared/auth/actions";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import {
  AWAITING_PAGE_SIZE,
  awaitingTabs,
  type AwaitingTab,
} from "@/lib/erp/orders/awaiting-types";
import { listAwaitingOrders } from "@/lib/erp/orders/awaiting.functions";
import { listTableProps } from "@/lib/shared/list-table";
import { QueryKey } from "@/lib/shared/query-keys";

export const Route = createFileRoute("/admin/_app/(erp)/orders/awaiting")({
  head: adminHead("Aguardando pagamento"),
  beforeLoad: ({ context }) => requireAction(context, Action.Orders.ViewAwaiting),
  component: AwaitingPage,
});

function AwaitingPage() {
  const list = useListState<AwaitingTab>("all");
  const query = useQuery({
    queryKey: [QueryKey.AwaitingOrders, list.status, list.debouncedSearch, list.page],
    queryFn: () =>
      listAwaitingOrders({
        data: {
          page: list.page,
          pageSize: AWAITING_PAGE_SIZE,
          status: list.status,
          search: list.debouncedSearch || undefined,
        },
      }),
    placeholderData: keepPreviousData,
  });
  const table = listTableProps({ query, list, pageSize: AWAITING_PAGE_SIZE });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Aguardando pagamento"
        description="Encomendas do site ainda não pagas. Não entram em faturamento, produção nem relatórios."
        breadcrumbs={[
          { label: "Operação" },
          { label: "Encomendas", to: "/admin/orders" },
          { label: "Aguardando pagamento" },
        ]}
      />

      <AwaitingReviewPanel />

      <ListToolbar<AwaitingTab>
        tabs={awaitingTabs}
        status={list.status}
        onStatusChange={list.setStatus}
        search={list.search}
        onSearchChange={list.setSearch}
        placeholder="Pesquisar por código da encomenda"
      />

      <DataTable
        {...table}
        caption="Encomendas aguardando pagamento"
        columns={awaitingColumns}
        rowKey={(order) => order.id}
        rowLabel={(order) => order.number ?? order.publicCode}
        empty={
          <SearchableEmptyState
            icon={Clock}
            search={list.debouncedSearch}
            onClearSearch={() => list.setSearch("")}
            emptyTitle="Nenhuma encomenda aguardando pagamento"
            emptyDescription="As encomendas do site aparecem aqui até serem pagas ou expirarem."
            noResultsDescription="Tente outro código ou outro separador."
          />
        }
      />
    </div>
  );
}
