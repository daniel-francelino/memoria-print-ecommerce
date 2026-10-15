import { CheckCircle2, Copy, PackageCheck, Store, Truck, Hourglass } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/shared/ui/button";
import { formatDate, formatDateTime } from "@/lib/shared/format";
import { portalDeliveryLabels, type PortalOrder } from "@/lib/erp/orders/portal-types";
import { DeliveryMethod } from "@/lib/erp/orders/types";

/**
 * How the order reaches the customer, as cards: what is still to come while it is being prepared,
 * and each pickup or shipment with its date, the tracking code (with a copy button) and the receipt.
 */
export function PortalDelivery({ order }: { order: PortalOrder }) {
  const pickup = order.deliveryMethod === DeliveryMethod.Pickup;
  const MethodIcon = pickup ? Store : Truck;

  async function copy(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      toast.success("Código copiado.");
    } catch {
      toast.error("Não foi possível copiar. Selecione o código e copie manualmente.");
    }
  }

  if (order.fulfillments.length === 0) {
    return (
      <div className="flex items-start gap-3 rounded-xl border border-border bg-card p-4">
        <span
          aria-hidden="true"
          className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground"
        >
          <MethodIcon className="size-5" />
        </span>
        <div className="space-y-1">
          <p className="font-medium text-foreground">
            {portalDeliveryLabels[order.deliveryMethod]}
          </p>
          <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
            <Hourglass className="size-3.5 shrink-0" aria-hidden="true" />
            {pickup
              ? "Ainda estamos preparando. Avisamos por aqui quando estiver pronto para retirar."
              : "Ainda estamos preparando. Avisamos por aqui quando o pedido for enviado."}
          </p>
        </div>
      </div>
    );
  }

  return (
    <ul className="space-y-2">
      {order.fulfillments.map((item, index) => {
        const Icon = item.method === DeliveryMethod.Pickup ? PackageCheck : Truck;
        const received = item.receivedAt !== null;
        return (
          <li
            key={index}
            className="flex items-start gap-3 rounded-xl border border-border bg-card p-4"
          >
            <span
              aria-hidden="true"
              className={`flex size-10 shrink-0 items-center justify-center rounded-full ${
                received ? "bg-cacto text-areia-clara" : "bg-primary text-primary-foreground"
              }`}
            >
              <Icon className="size-5" />
            </span>
            <div className="min-w-0 flex-1 space-y-1">
              <p className="font-medium text-foreground">
                {item.method === DeliveryMethod.Pickup ? "Retirada realizada" : "Pedido enviado"}
              </p>
              <p className="text-sm text-muted-foreground">{formatDateTime(item.shippedAt)}</p>

              {item.tracking ? (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <span className="text-sm text-muted-foreground">Código de rastreio</span>
                  <code className="rounded-md bg-muted px-2 py-0.5 text-sm text-foreground">
                    {item.tracking}
                  </code>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => void copy(item.tracking ?? "")}
                  >
                    <Copy aria-hidden="true" />
                    Copiar
                  </Button>
                </div>
              ) : null}

              {received ? (
                <p className="flex items-center gap-1.5 text-sm text-foreground">
                  <CheckCircle2 className="size-4 shrink-0 text-cacto" aria-hidden="true" />
                  Recebido em {formatDate(item.receivedAt ?? item.shippedAt)}
                </p>
              ) : item.method === DeliveryMethod.Shipping ? (
                <p className="text-sm text-muted-foreground">A caminho.</p>
              ) : null}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
