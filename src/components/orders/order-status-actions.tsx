import { useRouter } from "@tanstack/react-router";
import { Ban, CalendarClock, Check, Lock, LockOpen } from "lucide-react";
import { useState } from "react";

import { RecordActions } from "@/components/admin/record-actions";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useServerAction } from "@/hooks/use-server-action";
import { can } from "@/lib/auth/actions";
import { useAuth } from "@/lib/auth/use-auth";
import {
  cancelOrder,
  confirmOrder,
  setOrderBlocked,
  updateOrder,
} from "@/lib/orders/orders.functions";
import type { OrderDetail } from "@/lib/orders/types";
import { OrderStatus } from "@/lib/orders/types";

/**
 * Header buttons of an order: confirm it, change the due date, block or unblock it and cancel it,
 * with the reasons the server requires.
 */
export function OrderStatusActions({ order }: { order: OrderDetail }) {
  const auth = useAuth();
  const router = useRouter();
  const action = useServerAction();
  const [cancelling, setCancelling] = useState(false);
  const [blocking, setBlocking] = useState(false);
  const [editing, setEditing] = useState(false);
  const [reason, setReason] = useState("");
  const [dueDate, setDueDate] = useState(order.dueDate ?? "");
  const [fieldError, setFieldError] = useState<string | null>(null);

  const closed = order.status === OrderStatus.Completed || order.status === OrderStatus.Cancelled;
  const draft = order.status === OrderStatus.Draft;
  const canStatus = can(auth, "orders.change_status");
  const refresh = () => router.invalidate();

  const open = (setter: (value: boolean) => void) => () => {
    setReason("");
    setFieldError(null);
    setter(true);
    return Promise.resolve(true);
  };

  async function saveDueDate() {
    if (!reason.trim()) {
      setFieldError("Indique o motivo da alteração.");
      return;
    }
    setFieldError(null);
    const ok = await action.run(
      () =>
        updateOrder({
          data: {
            id: order.id,
            version: order.version,
            customerId: order.customer?.id ?? null,
            channel: order.channel,
            dueDate: dueDate || null,
            responsibleId: order.responsibleId,
            priority: order.priority,
            notes: order.notes ?? undefined,
            deliveryMethod: order.deliveryMethod,
            depositCents: order.depositCents,
            paymentTerms: order.paymentTerms,
            reason,
          },
        }),
      { success: "Prazo atualizado.", after: refresh },
    );
    if (ok) setEditing(false);
  }

  async function submitCancel() {
    if (!reason.trim()) {
      setFieldError("Indique o motivo.");
      return;
    }
    const ok = await action.run(
      () => cancelOrder({ data: { id: order.id, reason, version: order.version } }),
      { success: "Encomenda cancelada.", after: refresh },
    );
    if (ok) setCancelling(false);
  }

  async function submitBlock() {
    const ok = await action.run(
      () => setOrderBlocked({ data: { id: order.id, reason: reason.trim() || "Em espera" } }),
      { success: "Encomenda bloqueada.", after: refresh },
    );
    if (ok) setBlocking(false);
  }

  return (
    <>
      <RecordActions
        busy={action.busy}
        actions={[
          {
            label: "Confirmar encomenda",
            icon: Check,
            show: draft && canStatus,
            confirm: {
              title: `Confirmar ${order.number}?`,
              description: (
                <p>
                  Os artigos de stock ficam reservados e a produção por encomenda arranca. Se faltar
                  alguma coisa, nada é reservado.
                </p>
              ),
              confirmLabel: "Confirmar",
            },
            run: () =>
              action.run(() => confirmOrder({ data: { id: order.id, version: order.version } }), {
                success: "Encomenda confirmada.",
                after: refresh,
              }),
          },
          {
            label: "Alterar prazo",
            icon: CalendarClock,
            show: !closed && !draft && can(auth, "orders.update"),
            run: open(setEditing),
          },
          {
            label: order.blockedReason ? "Desbloquear encomenda" : "Bloquear encomenda",
            icon: order.blockedReason ? LockOpen : Lock,
            show: !closed && !draft && canStatus,
            run: () =>
              order.blockedReason
                ? action.run(() => setOrderBlocked({ data: { id: order.id, reason: null } }), {
                    success: "Desbloqueada.",
                    after: refresh,
                  })
                : open(setBlocking)(),
          },
          {
            label: "Cancelar encomenda",
            icon: Ban,
            show: !closed && can(auth, "orders.cancel"),
            run: open(setCancelling),
          },
        ]}
      />

      <Dialog open={cancelling} onOpenChange={(next) => !action.busy && setCancelling(next)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Cancelar {order.number}</DialogTitle>
            <DialogDescription>
              As reservas de stock são libertadas. O que já foi entregue mantém-se registado.
            </DialogDescription>
          </DialogHeader>
          <ReasonField id="cancel-reason" value={reason} onChange={setReason} error={fieldError} />
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={action.busy}
              onClick={() => setCancelling(false)}
            >
              Voltar
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={action.busy}
              onClick={() => void submitCancel()}
            >
              {action.busy ? "A cancelar…" : "Cancelar encomenda"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={blocking} onOpenChange={(next) => !action.busy && setBlocking(next)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Bloquear {order.number}</DialogTitle>
            <DialogDescription>Indique o que está a impedir o avanço (opcional).</DialogDescription>
          </DialogHeader>
          <ReasonField id="block-reason" value={reason} onChange={setReason} error={null} />
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={action.busy}
              onClick={() => setBlocking(false)}
            >
              Voltar
            </Button>
            <Button type="button" disabled={action.busy} onClick={() => void submitBlock()}>
              Bloquear
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={editing} onOpenChange={(next) => !action.busy && setEditing(next)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Alterar prazo</DialogTitle>
            <DialogDescription>A alteração fica no histórico com o motivo.</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="due-edit">Novo prazo</Label>
            <Input
              id="due-edit"
              type="date"
              value={dueDate}
              onChange={(event) => setDueDate(event.target.value)}
            />
          </div>
          <ReasonField id="due-reason" value={reason} onChange={setReason} error={fieldError} />
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={action.busy}
              onClick={() => setEditing(false)}
            >
              Voltar
            </Button>
            <Button type="button" disabled={action.busy} onClick={() => void saveDueDate()}>
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function ReasonField({
  id,
  value,
  onChange,
  error,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  error: string | null;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>Motivo</Label>
      <Textarea
        id={id}
        rows={3}
        maxLength={300}
        value={value}
        aria-invalid={error ? true : undefined}
        onChange={(event) => onChange(event.target.value)}
      />
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
    </div>
  );
}
