import { Link, createFileRoute } from "@tanstack/react-router";

import { EmptyState } from "@/components/admin/empty-state";
import { PageHeader } from "@/components/admin/page-header";
import { PageSkeleton } from "@/components/admin/skeletons";
import { OrderEditor } from "@/components/orders/order-editor";
import {
  FulfillmentPanel,
  HistoryPanel,
  OrderActions,
  OrderLines,
  TasksPanel,
} from "@/components/orders/order-panels";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { can } from "@/lib/auth/actions";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import { useAuth } from "@/lib/auth/use-auth";
import { formatDate, formatMoney } from "@/lib/format";
import { getOrder, listAssignees } from "@/lib/orders/orders.functions";
import {
  activeQuantity,
  channelLabels,
  deliveryMethodLabels,
  deliveryState,
  orderStatusLabels,
  priorityLabels,
} from "@/lib/orders/types";

export const Route = createFileRoute("/admin/_app/orders/$orderId")({
  head: adminHead("Encomenda"),
  beforeLoad: ({ context }) => requireAction(context, "orders.view"),
  loader: async ({ params }) => ({
    order: await getOrder({ data: { id: params.orderId } }),
    assignees: await listAssignees(),
  }),
  pendingComponent: () => <PageSkeleton />,
  component: OrderPage,
});

function OrderPage() {
  const { order: result, assignees: assigneesResult } = Route.useLoaderData();
  const auth = useAuth();
  const assignees = assigneesResult.ok ? assigneesResult.assignees : [];

  if (!result.ok) {
    return (
      <EmptyState
        title="Encomenda indisponível"
        description={result.message}
        action={
          <Button asChild>
            <Link to="/admin/orders">Voltar às encomendas</Link>
          </Button>
        }
      />
    );
  }

  const { order } = result;
  const active = order.lines.reduce((sum, line) => sum + activeQuantity(line), 0);
  const prepared = order.lines.reduce((sum, line) => sum + line.prepared, 0);
  const isDraft = order.status === "draft";

  return (
    <div className="max-w-4xl space-y-6">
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
        actions={<Badge variant="outline">{orderStatusLabels[order.status]}</Badge>}
      />

      {!isDraft ? (
        <section className="grid gap-3 rounded-2xl border border-border bg-card p-5 text-sm sm:grid-cols-4">
          <Indicator label="Trabalho" value={`${prepared}/${active} preparados`} />
          <Indicator label="Entrega" value={deliveryState(order.lines)} />
          <Indicator label="Pagamento" value="Módulo ainda não disponível" />
          <Indicator label="Total acordado" value={formatMoney(order.agreedCents)} />
          <Indicator label="Prazo" value={order.dueDate ? formatDate(order.dueDate) : "—"} />
          <Indicator label="Responsável" value={order.responsibleName ?? "—"} />
          <Indicator label="Canal" value={channelLabels[order.channel]} />
          <Indicator
            label="Entrega / prioridade"
            value={`${deliveryMethodLabels[order.deliveryMethod]} · ${priorityLabels[order.priority]}`}
          />
        </section>
      ) : null}

      <OrderActions order={order} />

      {isDraft ? (
        can(auth, "orders.update") ? (
          <OrderEditor order={order} assignees={assignees} defaultResponsibleId={null} />
        ) : (
          <p className="text-sm text-muted-foreground">Sem permissão para editar este rascunho.</p>
        )
      ) : (
        <>
          <OrderLines order={order} />
          <FulfillmentPanel order={order} />
          <TasksPanel order={order} assignees={assignees} />
        </>
      )}

      {order.notes && !isDraft ? (
        <p className="rounded-2xl border border-border bg-card p-5 text-sm text-foreground">
          <span className="font-medium">Notas: </span>
          {order.notes}
        </p>
      ) : null}
      {order.cancelReason ? (
        <p className="text-sm text-muted-foreground">
          Motivo do cancelamento: {order.cancelReason}
        </p>
      ) : null}

      <HistoryPanel order={order} />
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
