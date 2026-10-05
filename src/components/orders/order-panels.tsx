import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { Badge } from "@/components/ui/badge";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { can } from "@/lib/auth/actions";
import { useAuth } from "@/lib/auth/use-auth";
import { formatDate, formatDateTime, formatMoney } from "@/lib/format";
import {
  addOrderTask,
  advanceOrderItem,
  cancelOrder,
  confirmOrder,
  confirmReceipt,
  fulfillOrder,
  prepareOrderItem,
  setOrderBlocked,
  setOrderTaskStatus,
  updateOrder,
} from "@/lib/orders/orders.functions";
import {
  activeQuantity,
  deliveryMethodLabels,
  lineTotalCents,
  stageLabels,
  taskStatusLabels,
  type Assignee,
  type OrderDetail,
  type OrderLine,
  type TaskStatus,
} from "@/lib/orders/types";

type Outcome = { ok: true } | { ok: false; message: string };

/** Runs a server action, shows its message on failure and refreshes the order on success. */
function useRun() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<Outcome>, success?: string) {
    if (busy) return false;
    setBusy(true);
    const result = await action();
    setBusy(false);
    if (!result.ok) {
      toast.error(result.message);
      return false;
    }
    if (success) toast.success(success);
    await router.invalidate();
    return true;
  }

  return { busy, run };
}

const lineActions = (line: OrderLine) => {
  const actions: {
    action: Parameters<typeof advanceOrderItem>[0]["data"]["action"];
    label: string;
  }[] = [];
  if (line.stage === "briefing")
    actions.push({ action: "start_creation", label: "Iniciar criação" });
  if (line.stage === "creation")
    actions.push({ action: "request_approval", label: "Pedir aprovação" });
  if (line.stage === "approval") {
    actions.push({ action: "approve", label: "Aprovar" });
    actions.push({ action: "reject", label: "Pedir ajustes" });
  }
  if (line.stage === "production")
    actions.push({ action: "complete_production", label: "Produção concluída" });
  return actions;
};

/** Lines of a confirmed order: stage, quantities and the next step of each one. */
export function OrderLines({ order }: { order: OrderDetail }) {
  const auth = useAuth();
  const { busy, run } = useRun();
  const canWork =
    can(auth, "orders.change_status") &&
    order.status !== "completed" &&
    order.status !== "cancelled";
  const [qty, setQty] = useState<Record<string, string>>({});

  return (
    <section className="space-y-3 rounded-2xl border border-border bg-card p-5">
      <h2 className="font-display text-xl text-foreground">Linhas</h2>
      <ul className="space-y-3">
        {order.lines.map((line) => {
          const toPrepare = activeQuantity(line) - line.prepared;
          return (
            <li
              key={line.id}
              className="space-y-2 rounded-xl border border-border bg-background p-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-foreground">
                    {line.lineNo}. {line.productName} · {line.description}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {line.sku} · {line.supply === "stock" ? "Em stock" : "Por encomenda"} ·{" "}
                    {formatMoney(lineTotalCents(line))}
                  </p>
                </div>
                <Badge variant="outline">{stageLabels[line.stage]}</Badge>
              </div>
              <p className="text-xs text-muted-foreground">
                Pedido {line.quantity}
                {line.cancelled ? ` (cancelado ${line.cancelled})` : ""} · preparado {line.prepared}{" "}
                · enviado {line.shipped} · entregue {line.delivered}
              </p>
              {line.briefing ? (
                <p className="text-sm text-foreground">Briefing: {line.briefing}</p>
              ) : null}
              {line.personalization ? (
                <p className="text-sm text-foreground">Personalização: {line.personalization}</p>
              ) : null}

              {canWork ? (
                <div className="flex flex-wrap items-end gap-2">
                  {lineActions(line).map((item) => (
                    <Button
                      key={item.action}
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() =>
                        void run(() =>
                          advanceOrderItem({ data: { itemId: line.id, action: item.action } }),
                        )
                      }
                    >
                      {item.label}
                    </Button>
                  ))}
                  {line.stage === "preparation" && toPrepare > 0 ? (
                    <div className="flex items-end gap-2">
                      <div className="space-y-1">
                        <Label htmlFor={`prep-${line.id}`} className="text-xs">
                          Preparar
                        </Label>
                        <Input
                          id={`prep-${line.id}`}
                          className="h-8 w-20"
                          inputMode="numeric"
                          value={qty[line.id] ?? String(toPrepare)}
                          onChange={(event) =>
                            setQty((current) => ({ ...current, [line.id]: event.target.value }))
                          }
                        />
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        disabled={busy}
                        onClick={() =>
                          void run(
                            () =>
                              prepareOrderItem({
                                data: {
                                  itemId: line.id,
                                  quantity: Number(qty[line.id] ?? toPrepare),
                                },
                              }),
                            "Preparação registada.",
                          )
                        }
                      >
                        Marcar preparado
                      </Button>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Deliveries: new fulfillment (pickup delivers at once, shipping waits for the receipt) and history. */
export function FulfillmentPanel({ order }: { order: OrderDetail }) {
  const auth = useAuth();
  const { busy, run } = useRun();
  const canDeliver =
    can(auth, "orders.change_status") && order.status !== "draft" && order.status !== "cancelled";
  const [method, setMethod] = useState(order.deliveryMethod);
  const [tracking, setTracking] = useState("");
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [attempt, setAttempt] = useState(() => crypto.randomUUID());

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
      "Entrega registada.",
    );
    if (ok) {
      setAttempt(crypto.randomUUID());
      setQuantities({});
      setTracking("");
    }
  }

  return (
    <section className="space-y-3 rounded-2xl border border-border bg-card p-5">
      <h2 className="font-display text-xl text-foreground">Entregas</h2>

      {canDeliver && deliverable.length > 0 ? (
        <div className="space-y-3 rounded-xl border border-border bg-background p-3">
          {deliverable.map(({ line, ready }) => (
            <div
              key={line.id}
              className="flex flex-wrap items-center justify-between gap-2 text-sm"
            >
              <span>
                {line.productName} · {line.description} (pronto: {ready})
              </span>
              <Input
                aria-label={`Quantidade a entregar de ${line.description}`}
                className="h-8 w-20"
                inputMode="numeric"
                value={quantities[line.id] ?? String(ready)}
                onChange={(event) =>
                  setQuantities((current) => ({ ...current, [line.id]: event.target.value }))
                }
              />
            </div>
          ))}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="fulfil-method">Forma</Label>
              <Select value={method} onValueChange={(value) => setMethod(value as typeof method)}>
                <SelectTrigger id="fulfil-method">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(deliveryMethodLabels) as (keyof typeof deliveryMethodLabels)[]).map(
                    (key) => (
                      <SelectItem key={key} value={key}>
                        {deliveryMethodLabels[key]}
                      </SelectItem>
                    ),
                  )}
                </SelectContent>
              </Select>
            </div>
            {method === "shipping" ? (
              <div className="space-y-1.5">
                <Label htmlFor="fulfil-tracking">Código de seguimento</Label>
                <Input
                  id="fulfil-tracking"
                  maxLength={120}
                  value={tracking}
                  onChange={(event) => setTracking(event.target.value)}
                />
              </div>
            ) : null}
          </div>
          <Button type="button" disabled={busy} onClick={() => void submit()}>
            {busy ? "A registar…" : method === "pickup" ? "Registar entrega" : "Registar envio"}
          </Button>
        </div>
      ) : null}

      {order.fulfillments.length === 0 ? (
        <p className="text-sm text-muted-foreground">Ainda não há entregas registadas.</p>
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
                  Receção confirmada a {formatDate(fulfillment.receivedAt)}.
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
                      "Receção confirmada.",
                    )
                  }
                >
                  Confirmar receção
                </Button>
              ) : (
                <Badge variant="outline">Em transporte</Badge>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const nextTaskStatus: Record<TaskStatus, TaskStatus> = {
  todo: "doing",
  doing: "done",
  done: "todo",
};

/** Internal tasks of the order (briefing, art, packaging, …). */
export function TasksPanel({ order, assignees }: { order: OrderDetail; assignees: Assignee[] }) {
  const auth = useAuth();
  const { busy, run } = useRun();
  const canEdit = can(auth, "orders.update") && order.status !== "cancelled";
  const [title, setTitle] = useState("");
  const [assigneeId, setAssigneeId] = useState("none");
  const [due, setDue] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function add() {
    if (!title.trim()) {
      setError("Indique a tarefa.");
      return;
    }
    setError(null);
    const ok = await run(
      () =>
        addOrderTask({
          data: {
            orderId: order.id,
            itemId: null,
            title,
            assigneeId: assigneeId === "none" ? null : assigneeId,
            dueDate: due || null,
          },
        }),
      "Tarefa adicionada.",
    );
    if (ok) {
      setTitle("");
      setDue("");
    }
  }

  return (
    <section className="space-y-3 rounded-2xl border border-border bg-card p-5">
      <h2 className="font-display text-xl text-foreground">Tarefas</h2>
      {order.tasks.length === 0 ? (
        <p className="text-sm text-muted-foreground">Sem tarefas.</p>
      ) : (
        <ul className="space-y-2">
          {order.tasks.map((task) => (
            <li
              key={task.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-background p-3 text-sm"
            >
              <span
                className={
                  task.status === "done" ? "text-muted-foreground line-through" : "text-foreground"
                }
              >
                {task.title}
                <span className="block text-xs text-muted-foreground">
                  {[task.assigneeName, task.dueDate ? formatDate(task.dueDate) : null]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy || !canEdit}
                onClick={() =>
                  void run(() =>
                    setOrderTaskStatus({
                      data: { taskId: task.id, status: nextTaskStatus[task.status] },
                    }),
                  )
                }
              >
                {taskStatusLabels[task.status]}
              </Button>
            </li>
          ))}
        </ul>
      )}

      {canEdit ? (
        <div className="grid gap-2 sm:grid-cols-[1fr_10rem_9rem_auto] sm:items-end">
          <div className="space-y-1.5">
            <Label htmlFor="task-title">Nova tarefa</Label>
            <Input
              id="task-title"
              maxLength={160}
              value={title}
              aria-invalid={error ? true : undefined}
              onChange={(event) => setTitle(event.target.value)}
            />
          </div>
          <Select value={assigneeId} onValueChange={setAssigneeId}>
            <SelectTrigger aria-label="Responsável da tarefa">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Sem responsável</SelectItem>
              {assignees.map((person) => (
                <SelectItem key={person.id} value={person.id}>
                  {person.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Input
            type="date"
            aria-label="Prazo da tarefa"
            value={due}
            onChange={(event) => setDue(event.target.value)}
          />
          <Button type="button" disabled={busy} onClick={() => void add()}>
            Adicionar
          </Button>
          {error ? <p className="text-xs text-destructive sm:col-span-4">{error}</p> : null}
        </div>
      ) : null}
    </section>
  );
}

const logLabels: Record<string, string> = {
  created: "Rascunho criado",
  updated: "Encomenda atualizada",
  confirmed: "Encomenda confirmada",
  cancelled: "Encomenda cancelada",
  blocked: "Bloqueada",
  unblocked: "Desbloqueada",
  fulfilled: "Entrega registada",
  received: "Receção confirmada",
  completed: "Encomenda concluída",
};

export function HistoryPanel({ order }: { order: OrderDetail }) {
  return (
    <section className="space-y-3 rounded-2xl border border-border bg-card p-5">
      <h2 className="font-display text-xl text-foreground">Histórico</h2>
      <ul className="space-y-2 text-sm">
        {order.log.map((entry) => (
          <li key={entry.id} className="flex flex-wrap justify-between gap-2">
            <span className="text-foreground">
              {logLabels[entry.action] ?? entry.action}
              {entry.reason ? (
                <span className="text-muted-foreground"> — {entry.reason}</span>
              ) : null}
            </span>
            <span className="text-xs text-muted-foreground">{formatDateTime(entry.createdAt)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Confirm / cancel / block / change due date, with the reasons the server requires. */
export function OrderActions({ order }: { order: OrderDetail }) {
  const auth = useAuth();
  const router = useRouter();
  const { busy, run } = useRun();
  const [confirming, setConfirming] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [blocking, setBlocking] = useState(false);
  const [editing, setEditing] = useState(false);
  const [reason, setReason] = useState("");
  const [dueDate, setDueDate] = useState(order.dueDate ?? "");
  const [fieldError, setFieldError] = useState<string | null>(null);

  const closed = order.status === "completed" || order.status === "cancelled";
  const canStatus = can(auth, "orders.change_status");

  async function saveDueDate() {
    if (!reason.trim()) {
      setFieldError("Indique o motivo da alteração.");
      return false;
    }
    setFieldError(null);
    return run(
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
      "Prazo atualizado.",
    );
  }

  return (
    <div className="flex flex-wrap gap-2">
      {order.status === "draft" && canStatus ? (
        <Button type="button" disabled={busy} onClick={() => setConfirming(true)}>
          Confirmar encomenda
        </Button>
      ) : null}
      {!closed && order.status !== "draft" && can(auth, "orders.update") ? (
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            setReason("");
            setFieldError(null);
            setEditing(true);
          }}
        >
          Alterar prazo
        </Button>
      ) : null}
      {!closed && order.status !== "draft" && canStatus ? (
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={() => {
            if (order.blockedReason)
              void run(
                () => setOrderBlocked({ data: { id: order.id, reason: null } }),
                "Desbloqueada.",
              );
            else {
              setReason("");
              setBlocking(true);
            }
          }}
        >
          {order.blockedReason ? "Desbloquear" : "Bloquear"}
        </Button>
      ) : null}
      {!closed && can(auth, "orders.cancel") ? (
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            setReason("");
            setFieldError(null);
            setCancelling(true);
          }}
        >
          Cancelar encomenda
        </Button>
      ) : null}

      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={`Confirmar ${order.number}?`}
        description="Os artigos de stock ficam reservados e a produção por encomenda arranca. Se faltar alguma coisa, nada é reservado."
        confirmLabel="Confirmar"
        busy={busy}
        onConfirm={() =>
          run(
            () => confirmOrder({ data: { id: order.id, version: order.version } }),
            "Encomenda confirmada.",
          )
        }
      />

      <Dialog open={cancelling} onOpenChange={(next) => !busy && setCancelling(next)}>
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
              disabled={busy}
              onClick={() => setCancelling(false)}
            >
              Voltar
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={busy}
              onClick={async () => {
                if (!reason.trim()) return setFieldError("Indique o motivo.");
                if (
                  await run(
                    () => cancelOrder({ data: { id: order.id, reason, version: order.version } }),
                    "Encomenda cancelada.",
                  )
                ) {
                  setCancelling(false);
                }
              }}
            >
              {busy ? "A cancelar…" : "Cancelar encomenda"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={blocking} onOpenChange={(next) => !busy && setBlocking(next)}>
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
              disabled={busy}
              onClick={() => setBlocking(false)}
            >
              Voltar
            </Button>
            <Button
              type="button"
              disabled={busy}
              onClick={async () => {
                if (
                  await run(
                    () =>
                      setOrderBlocked({
                        data: { id: order.id, reason: reason.trim() || "Em espera" },
                      }),
                    "Encomenda bloqueada.",
                  )
                ) {
                  setBlocking(false);
                }
              }}
            >
              Bloquear
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={editing} onOpenChange={(next) => !busy && setEditing(next)}>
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
              disabled={busy}
              onClick={() => setEditing(false)}
            >
              Voltar
            </Button>
            <Button
              type="button"
              disabled={busy}
              onClick={async () => {
                if (await saveDueDate()) {
                  setEditing(false);
                  await router.invalidate();
                }
              }}
            >
              Guardar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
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
