import { ArrowLeft, ListTodo, Plus } from "lucide-react";
import { useState } from "react";
import { FormError } from "@/components/shared/admin/auth-shell";
import { EmptyState } from "@/components/shared/admin/empty-state";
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
import { can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { formatDate } from "@/lib/shared/format";
import { addOrderTask, setOrderTaskStatus } from "@/lib/erp/orders/orders.functions";
import {
  taskStatusLabels,
  type Assignee,
  type OrderDetail,
  TaskStatus,
  OrderStatus,
} from "@/lib/erp/orders/types";
import { SectionCard } from "@/components/shared/admin/section-card";
import { PanelTitle, useRun } from "./order-panels-shared";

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
    <SectionCard className="space-y-3">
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
            <Button type="submit" form="task-form" loading={busy}>
              <Plus aria-hidden="true" />
              Adicionar tarefa
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </SectionCard>
  );
}
