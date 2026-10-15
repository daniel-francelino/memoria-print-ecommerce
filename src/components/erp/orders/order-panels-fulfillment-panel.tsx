import { ArrowLeft, Plus, Truck } from "lucide-react";
import { useState } from "react";
import { NumberField, SelectField, TextField } from "@/components/shared/admin/form-fields";
import { EmptyState } from "@/components/shared/admin/empty-state";
import { ZoomableThumb } from "@/components/shared/media/zoomable-thumb";
import { Badge } from "@/components/shared/ui/badge";
import { Button } from "@/components/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/shared/ui/dialog";
import { useVariantThumbs } from "@/hooks/erp/catalog/use-thumbs";
import { can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { formatDate, formatDateTime } from "@/lib/shared/format";
import { confirmReceipt, fulfillOrder } from "@/lib/erp/orders/orders.functions";
import { deliveryMethodLabels, type OrderDetail, DeliveryMethod, OrderStatus } from "@/lib/erp/orders/types";
import { SectionCard } from "@/components/shared/admin/section-card";
import { PanelTitle, useRun } from "./order-panels-shared";

/** Deliveries: new fulfillment (pickup delivers at once, shipping waits for the receipt) and history. */
export function FulfillmentPanel({ order }: { order: OrderDetail }) {
  const auth = useAuth();
  const { busy, run } = useRun();
  const canDeliver =
    can(auth, "orders.change_status") &&
    order.status !== OrderStatus.Draft &&
    order.status !== OrderStatus.Cancelled;
  const [method, setMethod] = useState(order.deliveryMethod);
  const [tracking, setTracking] = useState("");
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [attempt, setAttempt] = useState(() => crypto.randomUUID());
  const [open, setOpen] = useState(false);
  const thumbs = useVariantThumbs(order.lines.map((line) => line.variantId));

  const deliverable = order.lines
    .map((line) => ({ line, ready: line.prepared - line.shipped }))
    .filter((entry) => entry.ready > 0);

  async function submit() {
    const items = deliverable
      .map(({ line, ready }) => ({
        itemId: line.id,
        quantity: Number(quantities[line.id] ?? ready),
      }))
      .filter((item) => item.quantity > 0);
    const ok = await run(
      () =>
        fulfillOrder({
          data: {
            orderId: order.id,
            method,
            tracking: tracking || undefined,
            items,
            idempotencyKey: attempt,
          },
        }),
      "Entrega registrada.",
    );
    if (ok) {
      setAttempt(crypto.randomUUID());
      setQuantities({});
      setTracking("");
      setOpen(false);
    }
  }

  return (
    <SectionCard className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <PanelTitle icon={Truck}>Entregas</PanelTitle>
        {canDeliver && deliverable.length > 0 ? (
          <Button type="button" size="sm" onClick={() => setOpen(true)}>
            <Plus aria-hidden="true" />
            Registrar entrega
          </Button>
        ) : null}
      </div>

      {order.fulfillments.length === 0 ? (
        <EmptyState
          icon={Truck}
          title="Nenhuma entrega registrada"
          description={
            order.status === OrderStatus.Draft
              ? "Confirme a encomenda para começar a preparar e entregar os itens."
              : order.status === OrderStatus.Cancelled
                ? "Esta encomenda foi cancelada, então não há o que entregar."
                : "Quando um item estiver preparado, ele aparece aqui para você registrar a retirada ou o envio."
          }
        />
      ) : (
        <ul className="space-y-2">
          {order.fulfillments.map((fulfillment) => (
            <li
              key={fulfillment.id}
              className="space-y-1 rounded-xl border border-border bg-background p-3 text-sm"
            >
              <p className="text-foreground">
                {deliveryMethodLabels[fulfillment.method]} · {formatDateTime(fulfillment.shippedAt)}
                {fulfillment.tracking ? ` · ${fulfillment.tracking}` : ""}
              </p>
              <p className="text-xs text-muted-foreground">
                {fulfillment.items
                  .map((item) => `${item.quantity}× ${item.description}`)
                  .join(", ")}
              </p>
              {fulfillment.receivedAt ? (
                <p className="text-xs text-muted-foreground">
                  Recepção confirmada em {formatDate(fulfillment.receivedAt)}.
                </p>
              ) : canDeliver ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() =>
                    void run(
                      () => confirmReceipt({ data: { fulfillmentId: fulfillment.id } }),
                      "Recepção confirmada.",
                    )
                  }
                >
                  Confirmar recepção
                </Button>
              ) : (
                <Badge variant="outline">Em transporte</Badge>
              )}
            </li>
          ))}
        </ul>
      )}

      <Dialog open={open} onOpenChange={(next) => !busy && setOpen(next)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Truck className="size-5 text-muted-foreground" aria-hidden="true" />
              Registrar entrega
            </DialogTitle>
            <DialogDescription>
              Confirme a quantidade de cada item que sai agora e a forma de entrega.
            </DialogDescription>
          </DialogHeader>
          <form
            id="fulfil-form"
            className="max-h-[60vh] space-y-4 overflow-y-auto"
            onSubmit={(event) => {
              event.preventDefault();
              void submit();
            }}
          >
            <ul className="space-y-3">
              {deliverable.map(({ line, ready }) => (
                <li
                  key={line.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-background p-3"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <ZoomableThumb
                      url={thumbs[line.variantId]}
                      title={`${line.productName} · ${line.description}`}
                      className="size-14 rounded-lg"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-foreground">
                        {line.productName} · {line.description}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {line.sku} · pronto para entregar: {ready}
                      </p>
                    </div>
                  </div>
                  <div className="w-28">
                    <NumberField
                      id={`fulfil-qty-${line.id}`}
                      label="Quantidade"
                      value={quantities[line.id] ?? String(ready)}
                      onValueChange={(value) =>
                        setQuantities((current) => ({
                          ...current,
                          [line.id]: value.replace(/\D/g, ""),
                        }))
                      }
                    />
                  </div>
                </li>
              ))}
            </ul>
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField
                id="fulfil-method"
                label="Forma"
                value={method}
                onValueChange={(value) => setMethod(value as typeof method)}
                options={(
                  Object.keys(deliveryMethodLabels) as (keyof typeof deliveryMethodLabels)[]
                ).map((key) => ({ value: key, label: deliveryMethodLabels[key] }))}
              />
              {method === DeliveryMethod.Shipping ? (
                <TextField
                  id="fulfil-tracking"
                  label="Código de seguimento"
                  maxLength={120}
                  value={tracking}
                  onValueChange={setTracking}
                />
              ) : null}
            </div>
          </form>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={() => setOpen(false)}>
              <ArrowLeft aria-hidden="true" />
              Voltar
            </Button>
            <Button type="submit" form="fulfil-form" disabled={busy}>
              <Truck aria-hidden="true" />
              {busy
                ? "Registrando…"
                : method === DeliveryMethod.Pickup
                  ? "Registrar entrega"
                  : "Registrar envio"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </SectionCard>
  );
}
