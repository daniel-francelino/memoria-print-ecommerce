import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, useNavigate, useRouter } from "@tanstack/react-router";
import { Ban, Check, ClipboardList } from "lucide-react";
import { useState } from "react";
import { DataTable } from "@/components/shared/admin/data-table";
import { ListHeaderActions } from "@/components/shared/admin/list-header-actions";
import { ListToolbar } from "@/components/shared/admin/list-content";
import { ListFilters } from "@/components/shared/admin/list-filters";
import { PageHeader } from "@/components/shared/admin/page-header";
import { SearchableEmptyState } from "@/components/shared/admin/searchable-empty-state";
import {
  ORDER_PAGE_SIZE,
  orderColumns,
  orderTabs,
  type OrderTab,
} from "@/components/erp/orders/order-columns";
import { OrderInvoiceQueue } from "@/components/erp/orders/order-invoice-queue";
import { OrderOpsPanels } from "@/components/erp/orders/order-ops-panels";
import { OrderPodCancel } from "@/components/erp/orders/order-pod-cancel";
import { OrderPodExceptions } from "@/components/erp/orders/order-pod-exceptions";
import { OrderPodSendQueue } from "@/components/erp/orders/order-pod-send-queue";
import { ShopFunnelPanel } from "@/components/erp/orders/shop-funnel-panel";
import { FocusChip } from "@/components/shared/admin/focus-chip";
import {
  OrderCancelDialog,
  OrderConfirmDialog,
  type OrderRef,
} from "@/components/erp/orders/order-list-dialogs";
import { DateRangePicker } from "@/components/shared/ui/date-range-picker";
import { useListState } from "@/hooks/shared/use-list-state";
import { Action, can } from "@/lib/shared/auth/actions";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { orderFocusLabels, orderFocusSchema, type OrderFocus } from "@/lib/erp/dashboard/focus";
import { listTableProps, rowActionsFor } from "@/lib/shared/list-table";
import { listAssignees, listOrders } from "@/lib/erp/orders/orders.functions";
import {
  OrderStatus,
  channelLabels,
  priorityLabels,
  type OrderListItem,
} from "@/lib/erp/orders/types";
import { ALL } from "@/lib/shared/enums";
import { sortRequest } from "@/lib/shared/list-sort";
import { QueryKey } from "@/lib/shared/query-keys";

export const Route = createFileRoute("/admin/_app/(erp)/orders/")({
  head: adminHead("Encomendas"),
  beforeLoad: ({ context }) => requireAction(context, Action.Orders.View),
  loader: () => listAssignees(),
  validateSearch: (search: Record<string, unknown>): { focus?: OrderFocus | undefined } => {
    const parsed = orderFocusSchema.safeParse(search["focus"]);
    return parsed.success ? { focus: parsed.data } : {};
  },
  component: OrdersPage,
});

function OrdersPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const auth = useAuth();
  const navigate = useNavigate({ from: Route.fullPath });
  const { focus } = Route.useSearch();
  const assigneesResult = Route.useLoaderData();
  const assignees = assigneesResult.ok ? assigneesResult.assignees : [];
  const list = useListState<OrderTab>(focus === "stale" ? "draft" : ALL);
  const [channel, setChannel] = useState(ALL);
  const [responsibleId, setResponsibleId] = useState(ALL);
  const [blocked, setBlocked] = useState(ALL);
  const [priority, setPriority] = useState(ALL);
  const [dueFrom, setDueFrom] = useState("");
  const [dueTo, setDueTo] = useState("");

  const query = useQuery({
    queryKey: [
      QueryKey.Orders,
      list.status,
      focus,
      channel,
      responsibleId,
      blocked,
      priority,
      dueFrom,
      dueTo,
      list.debouncedSearch,
      list.page,
      list.sort,
    ],
    queryFn: () =>
      listOrders({
        data: {
          page: list.page,
          pageSize: ORDER_PAGE_SIZE,
          status: list.status,
          search: list.debouncedSearch || undefined,
          ...(channel !== ALL ? { channel: channel as keyof typeof channelLabels } : {}),
          ...(responsibleId !== ALL ? { responsibleId } : {}),
          ...(blocked === "blocked" ? { blockedOnly: true } : {}),
          ...(priority !== ALL ? { priority: priority as keyof typeof priorityLabels } : {}),
          ...(dueFrom ? { dueFrom } : {}),
          ...(dueTo ? { dueTo } : {}),
          ...(focus ? { focus } : {}),
          ...sortRequest(list.sort),
        },
      }),
    placeholderData: keepPreviousData,
  });
  const table = listTableProps({ query, list, pageSize: ORDER_PAGE_SIZE });

  const [confirming, setConfirming] = useState<OrderRef | null>(null);
  const [cancelling, setCancelling] = useState<OrderRef | null>(null);
  const canConfirm = can(auth, Action.Orders.ChangeStatus);
  const canCancel = can(auth, Action.Orders.Cancel);
  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: [QueryKey.Orders] }),
      router.invalidate(),
    ]);
  };
  const baseActions = rowActionsFor<OrderListItem>({
    onEdit: (order) =>
      void router.navigate({ to: "/admin/orders/$orderId", params: { orderId: order.id } }),
  });
  const actions = (order: OrderListItem) => {
    const ref = { id: order.id, number: order.number };
    const closed = order.status === OrderStatus.Completed || order.status === OrderStatus.Cancelled;
    return [
      ...(baseActions?.(order) ?? []),
      ...(canConfirm && order.status === OrderStatus.Draft
        ? [
            {
              id: "confirm",
              label: "Confirmar",
              icon: Check,
              onSelect: () => setConfirming(ref),
            },
          ]
        : []),
      ...(canCancel && !closed
        ? [
            {
              id: "cancel",
              label: "Cancelar",
              icon: Ban,
              destructive: true,
              onSelect: () => setCancelling(ref),
            },
          ]
        : []),
    ];
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Encomendas"
        description="Ordens de serviço: do pedido à entrega, com o prazo prometido sempre à vista."
        breadcrumbs={[{ label: "Operação" }, { label: "Encomendas" }]}
        actions={
          <ListHeaderActions
            createLabel="Nova encomenda"
            canCreate={can(auth, Action.Orders.Create)}
            onCreate={() => void router.navigate({ to: "/admin/orders/new" })}
            canDelete={false}
            selectedCount={0}
            deleting={false}
            onDeleteSelected={() => undefined}
          />
        }
      />

      <OrderPodSendQueue />
      <OrderPodExceptions />
      <OrderPodCancel />
      <OrderOpsPanels />
      <ShopFunnelPanel />

      <OrderInvoiceQueue />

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
        extra={
          <ListFilters
            groups={[
              {
                id: "channel",
                label: "Canal",
                value: channel,
                defaultValue: ALL,
                options: [
                  { value: ALL, label: "Todos os canais" },
                  ...Object.entries(channelLabels).map(([value, label]) => ({ value, label })),
                ],
                onChange: (value) => {
                  setChannel(value);
                  list.setPage(1);
                },
              },
              {
                id: "responsible",
                label: "Responsável",
                value: responsibleId,
                defaultValue: ALL,
                options: [
                  { value: ALL, label: "Todas as pessoas" },
                  ...assignees.map((person) => ({ value: person.id, label: person.name })),
                ],
                onChange: (value) => {
                  setResponsibleId(value);
                  list.setPage(1);
                },
              },
              {
                id: "blocked",
                label: "Situação",
                value: blocked,
                defaultValue: ALL,
                options: [
                  { value: ALL, label: "Todas" },
                  { value: "blocked", label: "Bloqueadas" },
                ],
                onChange: (value) => {
                  setBlocked(value);
                  list.setPage(1);
                },
              },
              {
                id: "priority",
                label: "Prioridade",
                value: priority,
                defaultValue: ALL,
                options: [
                  { value: ALL, label: "Todas as prioridades" },
                  ...Object.entries(priorityLabels).map(([value, label]) => ({ value, label })),
                ],
                onChange: (value) => {
                  setPriority(value);
                  list.setPage(1);
                },
              },
            ]}
            extraActive={(dueFrom ? 1 : 0) + (dueTo ? 1 : 0)}
            onClear={() => {
              setDueFrom("");
              setDueTo("");
              list.setPage(1);
            }}
          >
            <DateRangePicker
              id="orders-due-range"
              label="Prazo prometido"
              value={{ from: dueFrom, to: dueTo }}
              onChange={(range) => {
                setDueFrom(range.from);
                setDueTo(range.to);
                list.setPage(1);
              }}
            />
          </ListFilters>
        }
      />

      <DataTable
        {...table}
        caption="Encomendas"
        columns={orderColumns}
        rowKey={(order) => order.id}
        rowLabel={(order) => order.number}
        actions={actions}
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

      <OrderConfirmDialog order={confirming} onClose={() => setConfirming(null)} onDone={refresh} />
      <OrderCancelDialog order={cancelling} onClose={() => setCancelling(null)} onDone={refresh} />
    </div>
  );
}
