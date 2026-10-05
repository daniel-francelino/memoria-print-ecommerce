import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { ClipboardList } from "lucide-react";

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
import { formatDate, formatMoney } from "@/lib/format";
import { listOrders } from "@/lib/orders/orders.functions";
import { channelLabels, orderStatusLabels } from "@/lib/orders/types";

export const Route = createFileRoute("/admin/_app/orders/")({
  head: adminHead("Encomendas"),
  beforeLoad: ({ context }) => requireAction(context, "orders.view"),
  component: OrdersPage,
});

const PAGE_SIZE = 10;
type Tab = "open" | "draft" | "completed" | "cancelled" | "all";

function OrdersPage() {
  const auth = useAuth();
  const list = useListState<Tab>("open");

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["orders", list.status, list.debouncedSearch, list.page],
    queryFn: () =>
      listOrders({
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
        title="Encomendas"
        description="Ordens de serviço: do pedido à entrega, com o prazo prometido sempre à vista."
        breadcrumbs={[{ label: "Operação" }, { label: "Encomendas" }]}
        actions={
          can(auth, "orders.create") ? (
            <Button asChild>
              <Link to="/admin/orders/new">Nova encomenda</Link>
            </Button>
          ) : null
        }
      />

      <ListToolbar<Tab>
        tabs={[
          { value: "open", label: "Em curso" },
          { value: "draft", label: "Rascunhos" },
          { value: "completed", label: "Concluídas" },
          { value: "cancelled", label: "Canceladas" },
          { value: "all", label: "Todas" },
        ]}
        status={list.status}
        onStatusChange={list.setStatus}
        search={list.search}
        onSearchChange={list.setSearch}
        placeholder="Pesquisar por número ou cliente"
      />

      <ListContent
        isLoading={isLoading}
        isStale={isFetching}
        failure={listFailure(data, isLoading)}
        onRetry={() => void refetch()}
        rows={data?.ok ? data.rows : []}
        search={list.debouncedSearch}
        onClearSearch={() => list.setSearch("")}
        emptyIcon={ClipboardList}
        emptyTitle="Ainda não há encomendas"
        emptyDescription="Comece um rascunho com o cliente e os artigos pedidos."
        renderRow={(order) => (
          <li key={order.id}>
            <Link
              to="/admin/orders/$orderId"
              params={{ orderId: order.id }}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card p-4 transition-colors hover:bg-accent"
            >
              <span className="min-w-0">
                <span className="block font-medium text-foreground">
                  {order.number} · {order.customerName ?? "Sem cliente"}
                </span>
                <span className="block text-sm text-muted-foreground">
                  {channelLabels[order.channel]}
                  {order.dueDate ? ` · prazo ${formatDate(order.dueDate)}` : ""}
                  {order.responsibleName ? ` · ${order.responsibleName}` : ""}
                </span>
              </span>
              <span className="flex flex-wrap items-center gap-2 text-sm">
                {order.priority === "high" ? (
                  <Badge variant="secondary">Prioridade alta</Badge>
                ) : null}
                {order.blockedReason ? <Badge variant="destructive">Bloqueada</Badge> : null}
                <Badge variant="outline">{orderStatusLabels[order.status]}</Badge>
                <span className="text-foreground">{formatMoney(order.totalCents)}</span>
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
