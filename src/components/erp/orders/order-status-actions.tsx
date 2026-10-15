import { useRouter } from "@tanstack/react-router";
import { ArrowLeft, Ban, CalendarClock, Check, Lock, LockOpen, Save } from "lucide-react";
import { useState } from "react";

import { RecordActions } from "@/components/shared/admin/record-actions";
import { OrderCancelDialog } from "@/components/erp/orders/order-list-dialogs";
import { Button } from "@/components/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/shared/ui/dialog";
import { DatePickerField } from "@/components/shared/ui/date-picker-field";
import { Label } from "@/components/shared/ui/label";
import { Textarea } from "@/components/shared/ui/textarea";
import { useServerAction } from "@/hooks/shared/use-server-action";
import { can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { formatDate } from "@/lib/shared/format";
import { confirmOrder, setOrderBlocked, updateOrder } from "@/lib/erp/orders/orders.functions";
import type { OrderDetail } from "@/lib/erp/orders/types";
import { OrderStatus } from "@/lib/erp/orders/types";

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
    setDueDate(order.dueDate ?? "");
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
                  Os artigos de estoque ficam reservados e a produção por encomenda arranca. Se
                  faltar alguma coisa, nada é reservado.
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

      <OrderCancelDialog
        order={cancelling ? { id: order.id, number: order.number, version: order.version } : null}
        onClose={() => setCancelling(false)}
        onDone={refresh}
      />

      <Dialog open={blocking} onOpenChange={(next) => !action.busy && setBlocking(next)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Lock className="size-5 text-muted-foreground" aria-hidden="true" />
              Bloquear {order.number}
            </DialogTitle>
            <DialogDescription>Indique o que está impedindo o avanço .</DialogDescription>
          </DialogHeader>
          <ReasonField id="block-reason" value={reason} onChange={setReason} error={null} />
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={action.busy}
              onClick={() => setBlocking(false)}
            >
              <ArrowLeft aria-hidden="true" />
              Voltar
            </Button>
            <Button type="button" disabled={action.busy} onClick={() => void submitBlock()}>
              <Lock aria-hidden="true" />
              {action.busy ? "Bloqueando…" : "Bloquear"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={editing} onOpenChange={(next) => !action.busy && setEditing(next)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <CalendarClock className="size-5 text-muted-foreground" aria-hidden="true" />
              Alterar prazo
            </DialogTitle>
            <DialogDescription>A alteração fica no histórico com o motivo.</DialogDescription>
          </DialogHeader>
          <DatePickerField
            id="due-edit"
            label="Novo prazo"
            value={dueDate}
            onChange={setDueDate}
            clearable
            hint={
              order.dueDate
                ? `Prazo atual: ${formatDate(order.dueDate)}`
                : "A encomenda está sem prazo."
            }
          />
          <ReasonField id="due-reason" value={reason} onChange={setReason} error={fieldError} />
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={action.busy}
              onClick={() => setEditing(false)}
            >
              <ArrowLeft aria-hidden="true" />
              Voltar
            </Button>
            <Button type="button" disabled={action.busy} onClick={() => void saveDueDate()}>
              <Save aria-hidden="true" />
              {action.busy ? "Salvando…" : "Salvar"}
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
        placeholder="Ex.: o cliente pediu mais tempo para aprovar a arte"
        value={value}
        aria-invalid={error ? true : undefined}
        onChange={(event) => onChange(event.target.value)}
      />
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
    </div>
  );
}
