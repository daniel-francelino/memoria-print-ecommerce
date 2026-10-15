import { ListChecks, ListTodo, Plus, X } from "lucide-react";
import { useState } from "react";
import { EmptyState } from "@/components/shared/admin/empty-state";
import { SelectField, TextField } from "@/components/shared/admin/form-fields";
import { Button } from "@/components/shared/ui/button";
import { Checkbox } from "@/components/shared/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/shared/ui/dialog";
import { DatePickerField } from "@/components/shared/ui/date-picker-field";
import { can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { addFairTask, deleteFairTask, setFairTaskDone } from "@/lib/erp/fairs/fairs.functions";
import { type FairDetail } from "@/lib/erp/fairs/types";
import { formatDate } from "@/lib/shared/format";
import { AddButton, RemoveButton, Section, useRun } from "./fair-panels-shared";

export function FairTasks({
  fair,
  assignees,
}: {
  fair: FairDetail;
  assignees: { id: string; name: string }[];
}) {
  const auth = useAuth();
  const { busy, run } = useRun();
  const canEdit = can(auth, "fairs.update") && !["cancelled", "rejected"].includes(fair.status);
  const [title, setTitle] = useState("");
  const [assignee, setAssignee] = useState("none");
  const [due, setDue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const names = new Map(assignees.map((person) => [person.id, person.name]));

  function openAdd() {
    setTitle("");
    setAssignee("none");
    setDue("");
    setError(null);
    setAdding(true);
  }

  async function add() {
    if (!title.trim()) {
      setError("Indique a tarefa.");
      return;
    }
    setError(null);
    const ok = await run(
      () =>
        addFairTask({
          data: {
            fairId: fair.id,
            title,
            assigneeId: assignee === "none" ? null : assignee,
            dueDate: due || null,
          },
        }),
      "Tarefa adicionada.",
    );
    if (ok) setAdding(false);
  }

  return (
    <Section
      title="Tarefas e equipamento"
      icon={ListChecks}
      action={canEdit ? <AddButton label="Adicionar tarefa" onClick={openAdd} /> : undefined}
    >
      {fair.tasks.length === 0 ? (
        <EmptyState
          icon={ListChecks}
          title="Nenhuma tarefa ainda"
          description="Use a lista para o que falta fazer e também para o equipamento de apoio: banca, expositor, terminal."
          action={
            canEdit ? (
              <Button type="button" onClick={openAdd}>
                <Plus aria-hidden="true" />
                Adicionar tarefa
              </Button>
            ) : undefined
          }
        />
      ) : (
        <ul className="space-y-1">
          {fair.tasks.map((task) => (
            <li key={task.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <label className="flex items-center gap-2">
                <Checkbox
                  checked={task.done}
                  disabled={!canEdit || busy}
                  onCheckedChange={(checked) =>
                    void run(() =>
                      setFairTaskDone({ data: { taskId: task.id, done: checked === true } }),
                    )
                  }
                />
                <span
                  className={task.done ? "text-muted-foreground line-through" : "text-foreground"}
                >
                  {task.title}
                  <span className="block text-xs text-muted-foreground">
                    {[
                      task.assigneeId ? names.get(task.assigneeId) : null,
                      task.dueDate ? `até ${formatDate(task.dueDate)}` : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </span>
              </label>
              {canEdit ? (
                <RemoveButton
                  label={`Remover a tarefa ${task.title}`}
                  disabled={busy}
                  onClick={() => void run(() => deleteFairTask({ data: { taskId: task.id } }))}
                />
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <Dialog open={adding} onOpenChange={(next) => !busy && setAdding(next)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ListTodo className="size-5 text-muted-foreground" aria-hidden="true" />
              Nova tarefa
            </DialogTitle>
            <DialogDescription>
              O que falta fazer ou levar para a feira, com quem fica e até quando.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <TextField
              id="ftask-title"
              label="Tarefa"
              maxLength={160}
              value={title}
              onValueChange={setTitle}
              error={error ?? undefined}
              disabled={busy}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField
                id="ftask-assignee"
                label="Responsável"
                value={assignee}
                onValueChange={setAssignee}
                disabled={busy}
                options={[
                  { value: "none", label: "Sem responsável" },
                  ...assignees.map((person) => ({ value: person.id, label: person.name })),
                ]}
              />
              <DatePickerField
                id="ftask-due"
                label="Prazo"
                value={due}
                onChange={setDue}
                clearable
                disabled={busy}
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => setAdding(false)}
            >
              <X aria-hidden="true" />
              Cancelar
            </Button>
            <Button type="button" disabled={busy} onClick={() => void add()}>
              <Plus aria-hidden="true" />
              Adicionar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Section>
  );
}
