import { useRouter } from "@tanstack/react-router";
import {
  ArrowLeft,
  CheckCircle2,
  History,
  ListOrdered,
  ListTodo,
  PackageCheck,
  Palette,
  Plus,
  Send,
  Truck,
  Undo2,
  type LucideIcon,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { FormError } from "@/components/shared/admin/auth-shell";
import { NumberField, SelectField, TextField } from "@/components/shared/admin/form-fields";
import { EmptyState } from "@/components/shared/admin/empty-state";
import { IconButton } from "@/components/shared/admin/icon-button";
import { ZoomableThumb } from "@/components/shared/media/zoomable-thumb";
import { Badge } from "@/components/shared/ui/badge";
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
import { Input } from "@/components/shared/ui/input";
import { Label } from "@/components/shared/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/shared/ui/select";
import { useVariantThumbs } from "@/hooks/erp/catalog/use-thumbs";
import { can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { formatDate, formatDateTime, formatMoney } from "@/lib/shared/format";
import {
  addOrderTask,
  advanceOrderItem,
  confirmReceipt,
  fulfillOrder,
  prepareOrderItem,
  setOrderTaskStatus,
} from "@/lib/erp/orders/orders.functions";
import {
  activeQuantity,
  deliveryMethodLabels,
  lineTotalCents,
  orderStatusLabels,
  stageLabels,
  taskStatusLabels,
  type Assignee,
  type OrderDetail,
  type OrderLine,
  TaskStatus,
  DeliveryMethod,
  OrderStatus,
  Stage,
} from "@/lib/erp/orders/types";
import { Supply } from "@/lib/erp/catalog/types";
import type { Failure } from "@/lib/shared/server-utils";

type Outcome = { ok: true } | Failure;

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

/** Title of a section card: the icon sits before the text and is decorative. */
function PanelTitle({ icon: Icon, children }: { icon: LucideIcon; children: string }) {
  return (
    <h2 className="flex items-center gap-2 heading-card text-foreground">
      <Icon className="size-5 text-muted-foreground" aria-hidden="true" />
      {children}
    </h2>
  );
}

const lineActions = (line: OrderLine) => {
  const actions: {
    action: Parameters<typeof advanceOrderItem>[0]["data"]["action"];
    label: string;
    icon: LucideIcon;
  }[] = [];
  if (line.stage === Stage.Briefing)
    actions.push({ action: "start_creation", label: "Iniciar criação", icon: Palette });
  if (line.stage === Stage.Creation)
    actions.push({ action: "request_approval", label: "Pedir aprovação", icon: Send });
  if (line.stage === Stage.Approval) {
    actions.push({ action: "approve", label: "Aprovar", icon: CheckCircle2 });
    actions.push({ action: "reject", label: "Pedir ajustes", icon: Undo2 });
  }
  if (line.stage === Stage.Production)
    actions.push({
      action: "complete_production",
      label: "Produção concluída",
      icon: PackageCheck,
    });
  return actions;
};

/** Lines of a confirmed order: stage, quantities and the next step of each one. */
export function OrderLines({ order }: { order: OrderDetail }) {
  const auth = useAuth();
  const { busy, run } = useRun();
  const canWork =
    can(auth, "orders.change_status") &&
    order.status !== OrderStatus.Completed &&
    order.status !== OrderStatus.Cancelled;
  const [qty, setQty] = useState<Record<string, string>>({});
  const thumbs = useVariantThumbs(order.lines.map((line) => line.variantId));

  return (
    <section className="space-y-3 rounded-2xl border border-border bg-card p-5">
      <PanelTitle icon={ListOrdered}>Linhas</PanelTitle>
      <ul className="space-y-3">
        {order.lines.map((line) => {
          const toPrepare = activeQuantity(line) - line.prepared;
          return (
            <li
              key={line.id}
              className="space-y-2 rounded-xl border border-border bg-background p-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex min-w-0 items-start gap-3">
                  <ZoomableThumb
                    url={thumbs[line.variantId]}
                    title={`${line.productName} · ${line.description}`}
                    className="size-14 rounded-lg"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-foreground">
                      {line.lineNo}. {line.productName} · {line.description}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {line.sku} · {line.supply === Supply.Stock ? "Em estoque" : "Por encomenda"} ·{" "}
                      {formatMoney(lineTotalCents(line))}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <Badge variant="outline">{stageLabels[line.stage]}</Badge>
                  {canWork
                    ? lineActions(line).map((item) => (
                        <IconButton
                          key={item.action}
                          label={item.label}
                          icon={item.icon}
                          variant="outline"
                          disabled={busy}
                          onClick={() =>
                            void run(() =>
                              advanceOrderItem({ data: { itemId: line.id, action: item.action } }),
                            )
                          }
                        />
                      ))
                    : null}
                </div>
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
                  {line.stage === Stage.Preparation && toPrepare > 0 ? (
                    <div className="flex items-end gap-2">
                      <div className="space-y-1">
                        <Label htmlFor={`prep-${line.id}`} className="text-xs">
                          Preparar
                        </Label>
                        <Input
                          id={`prep-${line.id}`}
                          className="h-8 pointer-coarse:h-11 w-20"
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
                            "Preparação registrada.",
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
    <section className="space-y-3 rounded-2xl border border-border bg-card p-5">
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
    </section>
  );
}

const nextTaskStatus: Record<TaskStatus, TaskStatus> = {
  [TaskStatus.Todo]: TaskStatus.Doing,
  [TaskStatus.Doing]: TaskStatus.Done,
  [TaskStatus.Done]: TaskStatus.Todo,
};

/** Internal tasks of the order (briefing, art, packaging, …). */
export function TasksPanel({ order, assignees }: { order: OrderDetail; assignees: Assignee[] }) {
  const auth = useAuth();
  const { busy, run } = useRun();
  const canEdit = can(auth, "orders.update") && order.status !== OrderStatus.Cancelled;
  const [title, setTitle] = useState("");
  const [assigneeId, setAssigneeId] = useState("none");
  const [due, setDue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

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
      setAssigneeId("none");
      setDue("");
      setOpen(false);
    }
  }

  function openDialog() {
    setTitle("");
    setAssigneeId("none");
    setDue("");
    setError(null);
    setOpen(true);
  }

  return (
    <section className="space-y-3 rounded-2xl border border-border bg-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <PanelTitle icon={ListTodo}>Tarefas</PanelTitle>
        {canEdit ? (
          <Button type="button" size="sm" onClick={openDialog}>
            <Plus aria-hidden="true" />
            Nova tarefa
          </Button>
        ) : null}
      </div>
      {order.tasks.length === 0 ? (
        <EmptyState
          icon={ListTodo}
          title="Nenhuma tarefa ainda"
          description="Anote o que precisa acontecer nesta encomenda, como confirmar a arte ou separar o material, e escolha quem cuida e até quando."
        />
      ) : (
        <ul className="space-y-2">
          {order.tasks.map((task) => (
            <li
              key={task.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-background p-3 text-sm"
            >
              <span
                className={
                  task.status === TaskStatus.Done
                    ? "text-muted-foreground line-through"
                    : "text-foreground"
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

      <Dialog open={open} onOpenChange={(next) => !busy && setOpen(next)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ListTodo className="size-5 text-muted-foreground" aria-hidden="true" />
              Nova tarefa
            </DialogTitle>
            <DialogDescription>
              Anote o que precisa acontecer nesta encomenda. Responsável e prazo são opcionais.
            </DialogDescription>
          </DialogHeader>
          <form
            id="task-form"
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              void add();
            }}
          >
            <div className="space-y-1.5">
              <Label htmlFor="task-title">Tarefa</Label>
              <Input
                id="task-title"
                maxLength={160}
                value={title}
                placeholder="Ex.: Enviar a arte para aprovação"
                aria-invalid={error ? true : undefined}
                onChange={(event) => setTitle(event.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="task-assignee">Responsável</Label>
              <Select value={assigneeId} onValueChange={setAssigneeId}>
                <SelectTrigger id="task-assignee">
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
            </div>
            <DatePickerField id="task-due" label="Prazo" value={due} onChange={setDue} clearable />
            <FormError message={error} />
          </form>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={() => setOpen(false)}>
              <ArrowLeft aria-hidden="true" />
              Voltar
            </Button>
            <Button type="submit" form="task-form" disabled={busy}>
              <Plus aria-hidden="true" />
              {busy ? "Adicionando…" : "Adicionar tarefa"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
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
  fulfilled: "Entrega registrada",
  reference_added: "Referência adicionada",
  reference_removed: "Referência removida",
  reference_link_added: "Link de referência adicionado",
  reference_link_removed: "Link de referência removido",
  received: "Recepção confirmada",
  completed: "Encomenda concluída",
  line_start_creation: "Criação iniciada",
  status_changed: "Status alterado",
};

function logActionLabel(entry: OrderDetail["log"][number]) {
  if (entry.action === "status_changed" && entry.fromStatus && entry.toStatus) {
    const from = orderStatusLabels[entry.fromStatus as OrderStatus] ?? entry.fromStatus;
    const to = orderStatusLabels[entry.toStatus as OrderStatus] ?? entry.toStatus;
    return `Status alterado: ${from} → ${to}`;
  }
  return logLabels[entry.action] ?? entry.action;
}

export function HistoryPanel({ order }: { order: OrderDetail }) {
  return (
    <section className="space-y-3 rounded-2xl border border-border bg-card p-5">
      <PanelTitle icon={History}>Histórico</PanelTitle>
      <ul className="space-y-2 text-sm">
        {order.log.map((entry) => (
          <li key={entry.id} className="flex flex-wrap justify-between gap-2">
            <span className="text-foreground">
              {logActionLabel(entry)}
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
