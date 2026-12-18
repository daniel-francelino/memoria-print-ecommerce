import { Link, createFileRoute, useNavigate, useRouter } from "@tanstack/react-router";
import {
  ClipboardList,
  FileDown,
  Link2,
  MessageCircle,
  PackageMinus,
  ReceiptText,
  Settings2,
} from "lucide-react";
import { useState } from "react";
import { IconButton } from "@/components/shared/admin/icon-button";
import { PageHeader } from "@/components/shared/admin/page-header";
import { RecordUnavailable } from "@/components/shared/admin/record-unavailable";
import { PageSkeleton } from "@/components/shared/admin/skeletons";
import { ConsumeMaterialDialog } from "@/components/erp/costs/consume-dialog";
import { OrderEditor } from "@/components/erp/orders/order-editor";
import { OrderArtPanel } from "@/components/erp/orders/order-art-panel";
import { OrderChatPanel } from "@/components/erp/orders/order-chat-panel";
import { OrderDocumentDialog } from "@/components/erp/orders/order-document-dialog";
import { OrderPortalDialog } from "@/components/erp/orders/order-portal-dialog";
import { OrderCustomLink } from "@/components/erp/orders/order-custom-link";
import { OrderDisputesPanel } from "@/components/erp/orders/order-disputes-panel";
import { OrderPodReprint } from "@/components/erp/orders/order-pod-reprint";
import { OrderReturnsPanel } from "@/components/erp/orders/order-returns-panel";
import { OrderQuotePanel } from "@/components/erp/orders/order-quote-panel";
import { OrderReferencesPanel } from "@/components/erp/orders/order-references-panel";
import { ReceivablePanel } from "@/components/erp/payments/receivable-panel";
import {
  FulfillmentPanel,
  HistoryPanel,
  OrderLines,
  TasksPanel,
} from "@/components/erp/orders/order-panels";
import { OrderUnpaidView } from "@/components/erp/orders/order-unpaid-view";
import { OrderStatusActions } from "@/components/erp/orders/order-status-actions";
import { OrderStatusBadge } from "@/components/erp/orders/order-status-badge";
import { Badge } from "@/components/shared/ui/badge";
import { Button } from "@/components/shared/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/shared/ui/tabs";
import { useOrderChatUnread } from "@/hooks/erp/orders/use-order-chat-unread";
import { Action, can } from "@/lib/shared/auth/actions";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { formatDate, formatMoney } from "@/lib/shared/format";
import { getReceivable } from "@/lib/erp/payments/payments.functions";
import { receivableStatusLabels } from "@/lib/erp/payments/types";
import { getOrder, listAssignees } from "@/lib/erp/orders/orders.functions";
import {
  activeQuantity,
  channelLabels,
  deliveryMethodLabels,
  deliveryState,
  priorityLabels,
  isUnpaidOrderStatus,
  type OrderDetail,
  OrderStatus,
} from "@/lib/erp/orders/types";
import { SectionCard } from "@/components/shared/admin/section-card";

export const Route = createFileRoute("/admin/_app/(erp)/orders/$orderId")({
  head: adminHead("Encomenda"),
  validateSearch: (
    search: Record<string, unknown>,
  ): { aba?: "cliente" | "gestao" | undefined } => ({
    aba: search["aba"] === "cliente" || search["aba"] === "gestao" ? search["aba"] : undefined,
  }),
  beforeLoad: ({ context }) => requireAction(context, Action.Orders.View),
  loader: async ({ params }) => {
    const order = await getOrder({ data: { id: params.orderId } });
    if (order.ok && isUnpaidOrderStatus(order.order.status)) {
      return { order, assignees: null, receivable: null };
    }
    return {
      order,
      assignees: await listAssignees(),
      receivable: await getReceivable({ data: { orderId: params.orderId } }),
    };
  },
  pendingComponent: () => <PageSkeleton />,
  component: OrderPage,
});

function OrderPage() {
  const { order: result, assignees: assigneesResult, receivable } = Route.useLoaderData();
  const auth = useAuth();
  const { aba } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const [sharing, setSharing] = useState(false);
  const unread = useOrderChatUnread(
    result.ok ? result.order.id : "",
    result.ok && can(auth, Action.Orders.Chat),
  );
  const [exporting, setExporting] = useState(false);
  const assignees = assigneesResult?.ok ? assigneesResult.assignees : [];

  if (!result.ok) {
    return (
      <RecordUnavailable
        title="Encomenda indisponível"
        message={result.message}
        backTo="/admin/orders"
        backLabel="Voltar às encomendas"
      />
    );
  }

  const { order } = result;
  if (isUnpaidOrderStatus(order.status)) return <OrderUnpaidView order={order} />;
  const active = order.lines.reduce((sum, line) => sum + activeQuantity(line), 0);
  const prepared = order.lines.reduce((sum, line) => sum + line.prepared, 0);
  const isDraft = order.status === OrderStatus.Draft;
  const account = receivable?.ok ? receivable.receivable : null;
  const paymentIndicator = account
    ? `${receivableStatusLabels[account.status]}${account.overdue ? " · em atraso" : ""}`
    : "Sem acesso aos valores";

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6">
      <PageHeader
        title={`${order.number} · ${order.customer?.name ?? "Sem cliente"}`}
        description={
          order.blockedReason
            ? `Bloqueada: ${order.blockedReason}`
            : "Estado da encomenda, trabalho e entregas."
        }
        breadcrumbs={[
          { label: "Operação" },
          { label: "Encomendas", to: "/admin/orders" },
          { label: order.number },
        ]}
        actions={
          <>
            <OrderStatusBadge status={order.status} />
            <OrderStatusActions order={order} />
            <IconButton
              label="Exportar em PDF"
              icon={FileDown}
              variant="outline"
              onClick={() => setExporting(true)}
            />
            {can(auth, Action.Orders.Share) ? (
              <IconButton
                label="Compartilhar com o cliente"
                icon={Link2}
                variant="outline"
                onClick={() => setSharing(true)}
              />
            ) : null}
          </>
        }
      />

      {can(auth, Action.Orders.Share) ? (
        <OrderPortalDialog orderId={order.id} open={sharing} onOpenChange={setSharing} />
      ) : null}
      <OrderDocumentDialog order={order} open={exporting} onOpenChange={setExporting} />

      {!isDraft ? (
        <SectionCard className="grid gap-3 text-sm sm:grid-cols-4">
          <Indicator label="Trabalho" value={`${prepared}/${active} preparados`} />
          <Indicator label="Entrega" value={deliveryState(order.lines)} />
          <Indicator label="Pagamento" value={paymentIndicator} />
          <Indicator
            label="Total acordado"
            value={formatMoney(order.agreedCents, order.currency)}
          />
          <Indicator label="Prazo" value={order.dueDate ? formatDate(order.dueDate) : "—"} />
          <Indicator label="Responsável" value={order.responsibleName ?? "—"} />
          <Indicator label="Canal" value={channelLabels[order.channel]} />
          <Indicator
            label="Entrega / prioridade"
            value={`${deliveryMethodLabels[order.deliveryMethod]} · ${priorityLabels[order.priority]}`}
          />
        </SectionCard>
      ) : null}

      <Tabs
        value={aba ?? "order"}
        onValueChange={(next) =>
          void navigate({
            search: { aba: next === "cliente" || next === "gestao" ? next : undefined },
            replace: true,
          })
        }
        className="space-y-4"
      >
        <TabsList className="w-full sm:w-auto">
          <TabsTrigger value="order" className="flex-1 gap-2 sm:flex-none">
            <ClipboardList className="size-4" aria-hidden="true" />
            Encomenda
          </TabsTrigger>
          <TabsTrigger value="cliente" className="flex-1 gap-2 sm:flex-none">
            <MessageCircle className="size-4" aria-hidden="true" />
            Cliente
            {unread > 0 ? <Badge aria-label={`${unread} mensagens novas`}>{unread}</Badge> : null}
          </TabsTrigger>
          <TabsTrigger value="gestao" className="flex-1 gap-2 sm:flex-none">
            <Settings2 className="size-4" aria-hidden="true" />
            Gestão
          </TabsTrigger>
        </TabsList>

        <TabsContent value="order" className="mt-0 space-y-6">
          {isDraft ? (
            can(auth, Action.Orders.Update) ? (
              <OrderEditor order={order} assignees={assignees} defaultResponsibleId={null} />
            ) : (
              <p className="text-sm text-muted-foreground">
                Sem permissão para editar este rascunho.
              </p>
            )
          ) : (
            <>
              <OrderLines order={order} />
              <OrderArtPanel order={order} />
              <FulfillmentPanel order={order} />
            </>
          )}
          {order.notes && !isDraft ? (
            <SectionCard as="p" className="text-sm text-foreground">
              <span className="font-medium">Notas: </span>
              {order.notes}
            </SectionCard>
          ) : null}
          {order.cancelReason ? (
            <p className="text-sm text-muted-foreground">
              Motivo do cancelamento: {order.cancelReason}
            </p>
          ) : null}
        </TabsContent>

        <TabsContent value="cliente" className="mt-0 space-y-6">
          <OrderQuotePanel order={order} />
          <OrderCustomLink order={order} />
          <OrderReturnsPanel order={order} />
          <OrderPodReprint orderId={order.id} />
          <OrderChatPanel order={order} />
          <OrderReferencesPanel order={order} />
        </TabsContent>

        <TabsContent value="gestao" className="mt-0 space-y-6">
          {!isDraft ? <TasksPanel order={order} assignees={assignees} /> : null}
          {!isDraft && account ? (
            <ReceivablePanel receivable={account} title={order.number} />
          ) : null}
          {!isDraft ? <MaterialsPanel order={order} /> : null}
          <OrderDisputesPanel orderId={order.id} />
          <HistoryPanel order={order} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function Indicator({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-foreground">{value}</p>
    </div>
  );
}

function MaterialsPanel({ order }: { order: OrderDetail }) {
  const auth = useAuth();
  const router = useRouter();
  const [open, setOpen] = useState(false);

  if (!can(auth, Action.Stock.Adjust) && !can(auth, Action.Costs.View)) return null;
  if (order.status === OrderStatus.Cancelled) return null;

  return (
    <SectionCard className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="space-y-1">
        <h2 className="flex items-center gap-2 heading-card text-foreground">
          <PackageMinus className="size-5 text-muted-foreground" aria-hidden="true" />
          Materiais e custos
        </h2>
        <p className="max-w-xl text-sm text-muted-foreground">
          Registre as embalagens e os materiais usados: eles saem do estoque e ficam ligados às
          linhas desta encomenda.
        </p>
      </div>
      <div className="flex flex-wrap gap-2 sm:shrink-0">
        {can(auth, Action.Stock.Adjust) ? (
          <Button type="button" onClick={() => setOpen(true)}>
            <PackageMinus aria-hidden="true" />
            Consumir material
          </Button>
        ) : null}
        {can(auth, Action.Costs.View) ? (
          <Button asChild variant="outline">
            <Link to="/admin/costs/$orderId" params={{ orderId: order.id }}>
              <ReceiptText aria-hidden="true" />
              Ver custos
            </Link>
          </Button>
        ) : null}
      </div>
      <ConsumeMaterialDialog
        open={open}
        onOpenChange={setOpen}
        lines={order.lines.map((line) => ({
          id: line.id,
          label: `${line.lineNo}. ${line.productName} · ${line.description}`,
        }))}
        showCost={can(auth, Action.Costs.View)}
        onDone={() => router.invalidate()}
      />
    </SectionCard>
  );
}
