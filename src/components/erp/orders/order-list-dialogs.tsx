import { ArrowLeft, Ban } from "lucide-react";
import { useState } from "react";

import { ConfirmDialog } from "@/components/shared/admin/confirm-dialog";
import { Button } from "@/components/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/shared/ui/dialog";
import { Label } from "@/components/shared/ui/label";
import { Textarea } from "@/components/shared/ui/textarea";
import { useServerAction } from "@/hooks/shared/use-server-action";
import { cancelOrder, confirmOrder } from "@/lib/erp/orders/orders.functions";

/** The order a dialog works on: only its id and number are needed to open it. */
export type OrderRef = {
  id: string;
  number: string;
  /** The version the person saw: with it, a change made meanwhile by someone else is refused. */
  version?: number;
};

type DialogProps = {
  /** The order to act on; `null` keeps the dialog closed. */
  order: OrderRef | null;
  onClose: () => void;
  /** Runs after the server accepted the change (refresh the list or the page). */
  onDone: () => void | Promise<void>;
};

/** Asks before confirming an order: stock gets reserved and made-to-order production starts. */
export function OrderConfirmDialog({ order, onClose, onDone }: DialogProps) {
  const action = useServerAction();

  return (
    <ConfirmDialog
      open={order !== null}
      onOpenChange={(open) => !open && onClose()}
      title={`Confirmar ${order?.number ?? ""}?`}
      description={
        <p>
          Os artigos de estoque ficam reservados e a produção por encomenda arranca. Se faltar
          alguma coisa, nada é reservado.
        </p>
      }
      confirmLabel="Confirmar"
      busy={action.busy}
      onConfirm={() =>
        order
          ? action.run(() => confirmOrder({ data: { id: order.id } }), {
              success: "Encomenda confirmada.",
              after: onDone,
            })
          : false
      }
    />
  );
}

/** Cancelling an order asks for the reason, which stays in its history. */
export function OrderCancelDialog({ order, onClose, onDone }: DialogProps) {
  const action = useServerAction();
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  function close() {
    setReason("");
    setError(null);
    onClose();
  }

  async function submit() {
    if (!order) return;
    if (!reason.trim()) {
      setError("Indique o motivo.");
      return;
    }
    const ok = await action.run(
      () =>
        cancelOrder({
          data: {
            id: order.id,
            reason: reason.trim(),
            ...(order.version !== undefined ? { version: order.version } : {}),
          },
        }),
      { success: "Encomenda cancelada.", after: onDone },
    );
    if (ok) close();
  }

  return (
    <Dialog open={order !== null} onOpenChange={(next) => !next && !action.busy && close()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Ban className="size-5 text-muted-foreground" aria-hidden="true" />
            Cancelar {order?.number}
          </DialogTitle>
          <DialogDescription>
            As reservas de estoque são libertadas. O que já foi entregue mantém-se registrado.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5">
          <Label htmlFor="cancel-order-reason">Motivo</Label>
          <Textarea
            id="cancel-order-reason"
            rows={3}
            maxLength={300}
            value={reason}
            aria-invalid={error ? true : undefined}
            onChange={(event) => setReason(event.target.value)}
          />
          {error ? <p className="text-xs text-destructive">{error}</p> : null}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" disabled={action.busy} onClick={close}>
            <ArrowLeft aria-hidden="true" />
            Voltar
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={action.busy}
            onClick={() => void submit()}
          >
            <Ban aria-hidden="true" />
            {action.busy ? "Cancelando…" : "Cancelar encomenda"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
