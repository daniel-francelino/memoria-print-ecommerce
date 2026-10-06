import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate, useRouter } from "@tanstack/react-router";
import { ClipboardList } from "lucide-react";

import { DataTable } from "@/components/admin/data-table";
import { ListHeaderActions } from "@/components/admin/list-header-actions";
import { ListToolbar } from "@/components/admin/list-content";
import { PageHeader } from "@/components/admin/page-header";
import { SearchableEmptyState } from "@/components/admin/searchable-empty-state";
import {
  ORDER_PAGE_SIZE,
  orderColumns,
  orderTabs,
  type OrderTab,
} from "@/components/orders/order-columns";
import { FocusChip } from "@/components/admin/focus-chip";
import { useListState } from "@/hooks/use-list-state";
import { can } from "@/lib/auth/actions";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import { useAuth } from "@/lib/auth/use-auth";
import { orderFocusLabels, orderFocusSchema, type OrderFocus } from "@/lib/dashboard/focus";
import { listTableProps, rowActionsFor } from "@/lib/list-table";
import { listOrders } from "@/lib/orders/orders.functions";
import type { OrderListItem } from "@/lib/orders/types";

export const Route = createFileRoute("/admin/_app/orders/")({
  head: adminHead("Encomendas"),
  beforeLoad: ({ context }) => requireAction(context, "orders.view"),
  // Situation the dashboard narrowed the list to.
  validateSearch: (search: Record<string, unknown>): { focus?: OrderFocus | undefined } => {
    const parsed = orderFocusSchema.safeParse(search["focus"]);
    return parsed.success ? { focus: parsed.data } : {};
  },
  component: OrdersPage,
});

function OrdersPage() {
  const router = useRouter();
  const auth = useAuth();
  const navigate = useNavigate({ from: Route.fullPath });
  const { focus } = Route.useSearch();
  const list = useListState<OrderTab>(focus === "stale" ? "draft" : "open");

  const query = useQuery({
    queryKey: ["orders", list.status, focus, list.debouncedSearch, list.page],
    queryFn: () =>
      listOrders({
        data: {
          page: list.page,
          pageSize: ORDER_PAGE_SIZE,
          status: list.status,
          search: list.debouncedSearch || undefined,
          ...(focus ? { focus } : {}),
        },
      }),
    placeholderData: keepPreviousData,
  });
  const table = listTableProps({ query, list, pageSize: ORDER_PAGE_SIZE });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Encomendas"
        description="Ordens de serviço: do pedido à entrega, com o prazo prometido sempre à vista."
        breadcrumbs={[{ label: "Operação" }, { label: "Encomendas" }]}
        actions={
          <ListHeaderActions
            createLabel="Nova encomenda"
            canCreate={can(auth, "orders.create")}
            onCreate={() => void router.navigate({ to: "/admin/orders/new" })}
            canDelete={false}
            selectedCount={0}
            deleting={false}
            onDeleteSelected={() => undefined}
          />
        }
      />

      {focus ? (
        <FocusChip
          label={orderFocusLabels[focus]}
          onClear={() => void navigate({ search: {}, replace: true })}
        />
      ) : null}

      <ListToolbar<OrderTab>
        tabs={orderTabs}
        status={list.status}
        onStatusChange={list.setStatus}
        search={list.search}
        onSearchChange={list.setSearch}
        placeholder="Pesquisar por número ou cliente"
      />

      <DataTable
        {...table}
        caption="Encomendas"
        columns={orderColumns}
        rowKey={(order) => order.id}
        rowLabel={(order) => order.number}
        actions={rowActionsFor<OrderListItem>({
          onEdit: (order) =>
            void router.navigate({ to: "/admin/orders/$orderId", params: { orderId: order.id } }),
        })}
        empty={
          <SearchableEmptyState
            icon={ClipboardList}
            search={list.debouncedSearch}
            onClearSearch={() => list.setSearch("")}
            emptyTitle="Ainda não há encomendas"
            emptyDescription="Comece um rascunho com o cliente e os artigos pedidos."
            noResultsDescription="Tente outro número ou cliente, ou outro separador."
          />
        }
      />
    </div>
  );
}
