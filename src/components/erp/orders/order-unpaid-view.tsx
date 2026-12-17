import { Clock } from "lucide-react";
import { OrderLines, HistoryPanel } from "@/components/erp/orders/order-panels";
import { OrderStatusBadge } from "@/components/erp/orders/order-status-badge";
import { PageHeader } from "@/components/shared/admin/page-header";
import { SectionCard } from "@/components/shared/admin/section-card";
import { Alert, AlertDescription, AlertTitle } from "@/components/shared/ui/alert";
import type { OrderDetail } from "@/lib/erp/orders/types";
import { formatDateTime, formatMoney } from "@/lib/shared/format";

const NUMBER_PENDING = "gerado no pagamento";

export function OrderUnpaidView({ order }: { order: OrderDetail }) {
  return (
    <div className="mx-auto w-full max-w-4xl space-y-6">
      <PageHeader
        title={order.publicCode}
        description="Encomenda do site ainda não paga. Apenas leitura."
        breadcrumbs={[
          { label: "Operação" },
          { label: "Encomendas", to: "/admin/orders" },
          { label: "Aguardando pagamento", to: "/admin/orders/awaiting" },
          { label: order.publicCode },
        ]}
        actions={<OrderStatusBadge status={order.status} />}
      />

      <Alert>
        <Clock className="size-4" aria-hidden="true" />
        <div>
          <AlertTitle>Ainda não paga</AlertTitle>
          <AlertDescription>
            Não entra em faturamento, produção nem relatórios. O pagamento é confirmado só pelo
            gateway.
          </AlertDescription>
        </div>
      </Alert>

      <SectionCard className="grid gap-3 text-sm sm:grid-cols-3">
        <Indicator label="Código" value={order.publicCode} />
        <Indicator label="Número" value={order.number || NUMBER_PENDING} />
        <Indicator label="Total" value={formatMoney(order.agreedCents, order.currency)} />
        <Indicator label="Criada em" value={formatDateTime(order.createdAt)} />
        {order.cancelReason ? <Indicator label="Motivo" value={order.cancelReason} /> : null}
      </SectionCard>

      <OrderLines order={order} />
      <HistoryPanel order={order} />
    </div>
  );
}

function Indicator({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="break-words text-foreground">{value}</p>
    </div>
  );
}
