import { useQuery } from "@tanstack/react-query";
import { Link, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";

import { FormError } from "@/components/admin/auth-shell";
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
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { can } from "@/lib/auth/actions";
import { useAuth } from "@/lib/auth/use-auth";
import {
  addFairTask,
  archiveFair,
  carryFairStock,
  closeFairBalance,
  deleteFair,
  deleteFairBudgetItem,
  deleteFairTask,
  duplicateFair,
  getFairActivity,
  getFairBalance,
  reinforceFairStock,
  removeFairPackingItem,
  reserveFairStock,
  returnFairStock,
  saveFairBudgetItem,
  saveFairPackingItem,
  searchStockForFair,
  setFairStatus,
  setFairTaskDone,
  unarchiveFair,
} from "@/lib/fairs/fairs.functions";
import { budgetSchema, duplicateSchema } from "@/lib/fairs/schemas";
import {
  eventLabels,
  fairStatusLabels,
  packingDifference,
  type FairDetail,
  type PackingItem,
} from "@/lib/fairs/types";
import { formatDate, formatDateTime, formatMoney, parseEurosToCents } from "@/lib/format";

type Outcome = { ok: true } | { ok: false; message: string };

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

const qty = (value: number) =>
  new Intl.NumberFormat("pt-PT", { maximumFractionDigits: 3 }).format(value);
const parseQty = (text: string) => Number(text.trim().replace(",", "."));

const Section = ({
  title,
  children,
  action,
}: {
  title: string;
  children: React.ReactNode;
  action?: React.ReactNode;
}) => (
  <section className="space-y-3 rounded-2xl border border-border bg-card p-5">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="font-display text-xl text-foreground">{title}</h2>
      {action}
    </div>
    {children}
  </section>
);

/** Status changes, duplicate, archive and delete. Cancelling asks for a reason and needs fairs.delete. */
export function FairActions({ fair }: { fair: FairDetail }) {
  const auth = useAuth();
  const router = useRouter();
  const { busy, run } = useRun();
  const [cancelling, setCancelling] = useState<"cancelled" | "rejected" | null>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [duplicating, setDuplicating] = useState(false);
  const [edition, setEdition] = useState("");
  const [starts, setStarts] = useState("");
  const [ends, setEnds] = useState("");
  const [deleting, setDeleting] = useState(false);

  const canUpdate = can(auth, "fairs.update");
  const canDelete = can(auth, "fairs.delete");
  const change = (status: "applied" | "confirmed" | "held") =>
    run(
      () => setFairStatus({ data: { id: fair.id, status, version: fair.version } }),
      "Estado atualizado.",
    );

  async function submitDuplicate() {
    setError(null);
    const parsed = duplicateSchema.safeParse({
      id: fair.id,
      edition,
      startsOn: starts,
      endsOn: ends,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Indique as novas datas.");
      return;
    }
    const result = await duplicateFair({ data: parsed.data });
    if (!result.ok) {
      setError(result.message);
      return;
    }
    toast.success("Edição criada como rascunho.");
    setDuplicating(false);
    await router.navigate({ to: "/admin/fairs/$fairId", params: { fairId: result.id } });
  }

  return (
    <div className="flex flex-wrap gap-2">
      {canUpdate && fair.status === "evaluating" ? (
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={() => void change("applied")}
        >
          Candidatura enviada
        </Button>
      ) : null}
      {canUpdate && (fair.status === "evaluating" || fair.status === "applied") ? (
        <Button type="button" disabled={busy} onClick={() => void change("confirmed")}>
          Confirmar participação
        </Button>
      ) : null}
      {canUpdate && fair.status === "confirmed" ? (
        <Button type="button" disabled={busy} onClick={() => void change("held")}>
          Marcar como realizada
        </Button>
      ) : null}
      {canUpdate && (fair.status === "evaluating" || fair.status === "applied") ? (
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            setReason("");
            setCancelling("rejected");
          }}
        >
          Candidatura recusada
        </Button>
      ) : null}
      {canDelete && ["evaluating", "applied", "confirmed"].includes(fair.status) ? (
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            setReason("");
            setError(null);
            setCancelling("cancelled");
          }}
        >
          Cancelar participação
        </Button>
      ) : null}
      {can(auth, "fairs.create") ? (
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            setEdition("");
            setStarts("");
            setEnds("");
            setError(null);
            setDuplicating(true);
          }}
        >
          Duplicar edição
        </Button>
      ) : null}
      {canDelete &&
      (fair.status === "held" || fair.status === "cancelled" || fair.status === "rejected") ? (
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={() =>
            void run(
              () =>
                fair.archived
                  ? unarchiveFair({ data: { id: fair.id } })
                  : archiveFair({ data: { id: fair.id } }),
              fair.archived ? "Feira reposta." : "Feira arquivada.",
            )
          }
        >
          {fair.archived ? "Repor" : "Arquivar"}
        </Button>
      ) : null}
      {canDelete && fair.status === "evaluating" ? (
        <Button type="button" variant="outline" onClick={() => setDeleting(true)}>
          Eliminar rascunho
        </Button>
      ) : null}

      <Dialog
        open={cancelling !== null}
        onOpenChange={(next) => !busy && !next && setCancelling(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {cancelling === "rejected" ? "Candidatura recusada" : "Cancelar participação"}
            </DialogTitle>
            <DialogDescription>
              {cancelling === "cancelled"
                ? "As reservas de stock não usadas são libertadas. Vendas e despesas já registadas não se alteram: uma taxa paga continua registada e não se presume reembolso."
                : "O estado fica registado com o motivo."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="fair-reason">
              Motivo{cancelling === "rejected" ? " (opcional)" : ""}
            </Label>
            <Textarea
              id="fair-reason"
              rows={3}
              maxLength={300}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </div>
          <FormError message={error} />
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => setCancelling(null)}
            >
              Voltar
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={busy}
              onClick={async () => {
                if (cancelling === "cancelled" && !reason.trim()) {
                  setError("Indique o motivo.");
                  return;
                }
                const ok = await run(
                  () =>
                    setFairStatus({
                      data: {
                        id: fair.id,
                        status: cancelling ?? "cancelled",
                        ...(reason.trim() ? { reason } : {}),
                        version: fair.version,
                      },
                    }),
                  "Estado atualizado.",
                );
                if (ok) setCancelling(null);
              }}
            >
              Confirmar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={duplicating} onOpenChange={setDuplicating}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Duplicar edição</DialogTitle>
            <DialogDescription>
              Copia condições, checklist, custos previstos e lista de artigos como rascunho. Não
              copia vendas, reservas, movimentos nem despesas.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="dup-edition">Edição</Label>
              <Input
                id="dup-edition"
                value={edition}
                onChange={(event) => setEdition(event.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="dup-start">Início</Label>
              <Input
                id="dup-start"
                type="date"
                value={starts}
                onChange={(event) => setStarts(event.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="dup-end">Fim</Label>
              <Input
                id="dup-end"
                type="date"
                value={ends}
                onChange={(event) => setEnds(event.target.value)}
              />
            </div>
          </div>
          <FormError message={error} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setDuplicating(false)}>
              Cancelar
            </Button>
            <Button type="button" onClick={() => void submitDuplicate()}>
              Duplicar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title="Eliminar rascunho?"
        description={`A edição «${fair.name}» é eliminada definitivamente. Só é possível sem vendas, encomendas, despesas nem movimentos.`}
        confirmLabel="Eliminar"
        destructive
        busy={busy}
        onConfirm={async () => {
          const ok = await run(() => deleteFair({ data: { id: fair.id } }), "Rascunho eliminado.");
          if (ok) await router.navigate({ to: "/admin/fairs" });
          return ok;
        }}
      />
    </div>
  );
}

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
  const names = new Map(assignees.map((person) => [person.id, person.name]));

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
    if (ok) {
      setTitle("");
      setDue("");
    }
  }

  return (
    <Section title="Tarefas e equipamento">
      {fair.tasks.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Sem tarefas. Use esta lista também para o equipamento de apoio (banca, expositor,
          terminal).
        </p>
      ) : (
        <ul className="space-y-1">
          {fair.tasks.map((task) => (
            <li key={task.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={task.done}
                  disabled={!canEdit || busy}
                  onChange={(event) =>
                    void run(() =>
                      setFairTaskDone({ data: { taskId: task.id, done: event.target.checked } }),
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
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => void run(() => deleteFairTask({ data: { taskId: task.id } }))}
                >
                  Retirar
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {canEdit ? (
        <div className="grid gap-2 sm:grid-cols-[1fr_10rem_9rem_auto] sm:items-end">
          <div className="space-y-1.5">
            <Label htmlFor="ftask-title">Nova tarefa</Label>
            <Input
              id="ftask-title"
              maxLength={160}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
          </div>
          <Select value={assignee} onValueChange={setAssignee}>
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
    </Section>
  );
}

/** Planned costs: no financial effect. Empty amount means unknown, which is different from zero. */
export function FairBudget({ fair }: { fair: FairDetail }) {
  const auth = useAuth();
  const { busy, run } = useRun();
  const canEdit = can(auth, "costs.manage") && can(auth, "fairs.update");
  const [category, setCategory] = useState("");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [error, setError] = useState<string | null>(null);

  if (fair.budget === null) return null;
  const known = fair.budget.reduce((sum, item) => sum + (item.amountCents ?? 0), 0);
  const unknown = fair.budget.filter((item) => item.amountCents === null).length;

  async function add() {
    setError(null);
    const cents = parseEurosToCents(amount);
    const parsed = budgetSchema.safeParse({
      fairId: fair.id,
      category,
      description,
      amountCents: cents === undefined ? Number.NaN : cents,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Verifique os dados.");
      return;
    }
    const ok = await run(
      () => saveFairBudgetItem({ data: parsed.data }),
      "Custo previsto guardado.",
    );
    if (ok) {
      setCategory("");
      setDescription("");
      setAmount("");
    }
  }

  return (
    <Section title="Custos previstos">
      <p className="text-xs text-muted-foreground">
        Previsões sem efeito financeiro: uma taxa prevista só vira despesa quando for registada em
        «Despesas».
      </p>
      {fair.budget.length === 0 ? (
        <p className="text-sm text-muted-foreground">Sem custos previstos.</p>
      ) : (
        <ul className="space-y-1 text-sm">
          {fair.budget.map((item) => (
            <li key={item.id} className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-foreground">
                {item.category}
                {item.description ? ` · ${item.description}` : ""}
              </span>
              <span className="flex items-center gap-2 text-muted-foreground">
                {item.amountCents === null ? "Por apurar" : formatMoney(item.amountCents)}
                {canEdit ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={busy}
                    onClick={() => void run(() => deleteFairBudgetItem({ data: { id: item.id } }))}
                  >
                    Retirar
                  </Button>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      )}
      <p className="text-sm text-foreground">
        Total conhecido: <strong>{formatMoney(known)}</strong>
        {unknown > 0 ? ` (+ ${unknown} por apurar)` : ""}
      </p>
      {canEdit ? (
        <div className="grid gap-2 sm:grid-cols-[1fr_1fr_8rem_auto] sm:items-end">
          <div className="space-y-1.5">
            <Label htmlFor="bud-cat">Categoria</Label>
            <Input
              id="bud-cat"
              maxLength={80}
              value={category}
              onChange={(event) => setCategory(event.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="bud-desc">Descrição</Label>
            <Input
              id="bud-desc"
              maxLength={200}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="bud-amount">Valor (€)</Label>
            <Input
              id="bud-amount"
              inputMode="decimal"
              placeholder="Por apurar"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
          </div>
          <Button type="button" disabled={busy} onClick={() => void add()}>
            Adicionar
          </Button>
          {error ? <p className="text-xs text-destructive sm:col-span-4">{error}</p> : null}
        </div>
      ) : null}
    </Section>
  );
}

/** Packing list, reservation, what was taken, reinforcements, return and reconciliation. */
export function FairStock({ fair }: { fair: FairDetail }) {
  const auth = useAuth();
  const { busy, run } = useRun();
  const canPlan = can(auth, "fairs.update") && !["cancelled", "rejected"].includes(fair.status);
  const canStock = can(auth, "stock.adjust");
  const [search, setSearch] = useState("");
  const debounced = useDebouncedValue(search.trim(), 300);
  const [picked, setPicked] = useState<{ id: string; name: string } | null>(null);
  const [planned, setPlanned] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [conflicts, setConflicts] = useState<
    { name: string; planned: number; available: number }[] | null
  >(null);
  const [carry, setCarry] = useState<Record<string, string> | null>(null);
  const [reinforce, setReinforce] = useState<PackingItem | null>(null);
  const [amount, setAmount] = useState("");
  const [ret, setRet] = useState<Record<string, { returned: string; lost: string }> | null>(null);
  const [note, setNote] = useState("");
  const [attempt, setAttempt] = useState(() => crypto.randomUUID());

  const found = useQuery({
    queryKey: ["fair-stock-search", debounced],
    queryFn: () => searchStockForFair({ data: { search: debounced || undefined } }),
    enabled: canPlan && search.length > 0,
  });

  const notReserved = fair.packing.some((item) => !item.isReserved);
  const notCarried = fair.packing.filter((item) => item.isReserved && !item.isCarried);
  const stand = fair.packing.filter((item) => item.isCarried && item.atFair > 0);

  async function addItem() {
    setError(null);
    const value = parseQty(planned);
    if (!picked || !(value > 0)) {
      setError("Escolha o artigo e indique a quantidade prevista.");
      return;
    }
    const ok = await run(
      () =>
        saveFairPackingItem({ data: { fairId: fair.id, stockItemId: picked.id, planned: value } }),
      "Lista atualizada.",
    );
    if (ok) {
      setPicked(null);
      setPlanned("");
      setSearch("");
    }
  }

  async function reserve() {
    const result = await reserveFairStock({
      data: { fairId: fair.id, idempotencyKey: crypto.randomUUID() },
    });
    if (!result.ok) {
      toast.error(result.message);
      return;
    }
    if ("conflicts" in result.outcome) {
      setConflicts(result.outcome.conflicts);
      return;
    }
    setConflicts(null);
    toast.success(`${result.outcome.reserved} linha(s) reservada(s).`);
    await run(async () => ({ ok: true }));
  }

  return (
    <Section title="Stock da feira">
      <p className="text-xs text-muted-foreground">
        Levar artigos para a banca não reduz o stock físico: a reserva só os tira da disponibilidade
        dos outros canais. O regresso liberta a reserva sem criar entradas.
      </p>

      {fair.packing.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Ainda não há artigos na lista. A lista prevista não reserva stock.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Lista de artigos e reconciliação</caption>
            <thead className="border-b border-border text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="px-3 py-2 font-medium">
                  Artigo
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  Previsto
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  Levado
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  Vendido
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  Dev. cliente
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  Regresso
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  Perdas
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  Na banca
                </th>
                <th scope="col" className="px-3 py-2 font-medium">
                  Reconciliação
                </th>
              </tr>
            </thead>
            <tbody>
              {fair.packing.map((item) => {
                const diff = packingDifference(item);
                return (
                  <tr key={item.id} className="border-t border-border">
                    <td className="px-3 py-2 text-foreground">
                      {item.name}
                      <span className="block text-xs text-muted-foreground">
                        {item.isCarried ? "Levado" : item.isReserved ? "Reservado" : "Só previsto"}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right">{qty(item.planned)}</td>
                    <td className="px-3 py-2 text-right">
                      {qty(item.carried)}
                      {item.reinforced > 0 ? (
                        <span className="block text-xs text-muted-foreground">
                          +{qty(item.reinforced)} reforço
                        </span>
                      ) : null}
                    </td>
                    <td className="px-3 py-2 text-right">{qty(item.sold)}</td>
                    <td className="px-3 py-2 text-right">{qty(item.customerReturns)}</td>
                    <td className="px-3 py-2 text-right">{qty(item.returned)}</td>
                    <td className="px-3 py-2 text-right">{qty(item.lost)}</td>
                    <td className="px-3 py-2 text-right">{qty(item.atFair)}</td>
                    <td className="px-3 py-2">
                      {!item.isCarried ? (
                        "—"
                      ) : diff === 0 ? (
                        <Badge variant="outline">Certo</Badge>
                      ) : (
                        <Badge variant="destructive">Diferença {qty(diff)}</Badge>
                      )}
                    </td>
                    {canPlan && !item.isReserved ? (
                      <td className="px-3 py-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={busy}
                          onClick={() =>
                            void run(() => removeFairPackingItem({ data: { packId: item.id } }))
                          }
                        >
                          Retirar
                        </Button>
                      </td>
                    ) : null}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-xs text-muted-foreground">
        Levado + reforços + devoluções de clientes = vendido + regresso + perdas + ainda na banca.
      </p>

      {conflicts ? (
        <div
          className="rounded-xl border border-border bg-accent p-3 text-sm text-foreground"
          role="alert"
        >
          Nada foi reservado: não há stock para tudo.
          <ul className="mt-1 list-disc pl-5">
            {conflicts.map((item) => (
              <li key={item.name}>
                {item.name}: previsto {qty(item.planned)}, disponível {qty(item.available)}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="flex flex-wrap gap-2">
        {canStock && fair.status === "confirmed" && notReserved && fair.packing.length > 0 ? (
          <Button type="button" disabled={busy} onClick={() => void reserve()}>
            Reservar para a feira
          </Button>
        ) : null}
        {canStock && fair.status === "confirmed" && notCarried.length > 0 ? (
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setCarry(
                Object.fromEntries(
                  notCarried.map((item) => [item.id, String(item.atFair || item.planned)]),
                ),
              );
              setAttempt(crypto.randomUUID());
              setError(null);
            }}
          >
            Confirmar o que foi levado
          </Button>
        ) : null}
        {canStock &&
        stand.length > 0 &&
        ["confirmed", "held"].includes(fair.status) &&
        !fair.balanceClosedAt ? (
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setRet(
                Object.fromEntries(stand.map((item) => [item.id, { returned: "", lost: "" }])),
              );
              setNote("");
              setAttempt(crypto.randomUUID());
              setError(null);
            }}
          >
            Registar regresso e perdas
          </Button>
        ) : null}
      </div>

      {canStock && fair.status === "confirmed" && fair.packing.some((item) => item.isCarried) ? (
        <div className="flex flex-wrap gap-2">
          {fair.packing
            .filter((item) => item.isCarried)
            .map((item) => (
              <Button
                key={item.id}
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  setReinforce(item);
                  setAmount("");
                  setAttempt(crypto.randomUUID());
                  setError(null);
                }}
              >
                Reforço: {item.name}
              </Button>
            ))}
        </div>
      ) : null}

      {canPlan ? (
        <div className="space-y-2 rounded-xl border border-border bg-background p-3">
          <p className="text-sm font-medium text-foreground">Acrescentar à lista prevista</p>
          {picked ? (
            <p className="text-sm text-foreground">
              {picked.name}{" "}
              <Button type="button" size="sm" variant="ghost" onClick={() => setPicked(null)}>
                Trocar
              </Button>
            </p>
          ) : (
            <>
              <Input
                type="search"
                aria-label="Pesquisar artigo de stock"
                placeholder="Pesquisar artigo, embalagem ou material"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
              {found.data?.ok && found.data.items.length > 0 ? (
                <ul className="max-h-32 space-y-1 overflow-y-auto">
                  {found.data.items.map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        className="w-full rounded-md border border-border px-2 py-1 text-left text-xs hover:bg-accent"
                        onClick={() => setPicked({ id: item.id, name: item.name })}
                      >
                        {item.name}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </>
          )}
          <div className="flex flex-wrap items-end gap-2">
            <div className="space-y-1.5">
              <Label htmlFor="pack-planned">Quantidade prevista</Label>
              <Input
                id="pack-planned"
                inputMode="decimal"
                className="w-32"
                value={planned}
                onChange={(event) => setPlanned(event.target.value)}
              />
            </div>
            <Button type="button" disabled={busy} onClick={() => void addItem()}>
              Acrescentar
            </Button>
          </div>
          {error ? <p className="text-xs text-destructive">{error}</p> : null}
        </div>
      ) : null}

      <Dialog open={carry !== null} onOpenChange={(next) => !busy && !next && setCarry(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Quantidades levadas</DialogTitle>
            <DialogDescription>
              Menos do que o reservado liberta a diferença; mais reserva o adicional (se houver
              stock). Só se confirma uma vez por artigo.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            {notCarried.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 text-sm"
              >
                <span>
                  {item.name} (reservado {qty(item.atFair)})
                </span>
                <Input
                  aria-label={`Quantidade levada de ${item.name}`}
                  className="h-8 w-24"
                  inputMode="decimal"
                  value={carry?.[item.id] ?? ""}
                  onChange={(event) =>
                    setCarry((current) => ({ ...(current ?? {}), [item.id]: event.target.value }))
                  }
                />
              </div>
            ))}
            <FormError message={error} />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={() => setCarry(null)}>
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={busy}
              onClick={async () => {
                setError(null);
                const items = notCarried.map((item) => ({
                  itemId: item.id,
                  quantity: parseQty(carry?.[item.id] ?? ""),
                }));
                if (items.some((item) => !(item.quantity >= 0))) {
                  setError("Indique uma quantidade válida em cada linha.");
                  return;
                }
                const result = await carryFairStock({
                  data: { fairId: fair.id, items, idempotencyKey: attempt },
                });
                if (!result.ok) {
                  setError(result.message);
                  return;
                }
                toast.success("Quantidades levadas confirmadas.");
                setCarry(null);
                await run(async () => ({ ok: true }));
              }}
            >
              Confirmar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={reinforce !== null}
        onOpenChange={(next) => !busy && !next && setReinforce(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reforço de stock</DialogTitle>
            <DialogDescription>
              {reinforce?.name}: quantidade adicional levada para a banca (precisa de stock livre).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="reinforce-qty">Quantidade</Label>
            <Input
              id="reinforce-qty"
              inputMode="decimal"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
          </div>
          <FormError message={error} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setReinforce(null)}>
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={busy}
              onClick={async () => {
                setError(null);
                const value = parseQty(amount);
                if (!reinforce || !(value > 0)) {
                  setError("Indique uma quantidade superior a zero.");
                  return;
                }
                const result = await reinforceFairStock({
                  data: {
                    fairId: fair.id,
                    packId: reinforce.id,
                    quantity: value,
                    idempotencyKey: attempt,
                  },
                });
                if (!result.ok) {
                  setError(result.message);
                  return;
                }
                toast.success("Reforço registado.");
                setReinforce(null);
                await run(async () => ({ ok: true }));
              }}
            >
              Registar reforço
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={ret !== null} onOpenChange={(next) => !busy && !next && setRet(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Regresso e perdas</DialogTitle>
            <DialogDescription>
              O regresso à loja liberta a reserva (sem nova entrada). Perdas e danos saem do stock e
              consomem a reserva.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            {stand.map((item) => (
              <div
                key={item.id}
                className="grid grid-cols-[1fr_5rem_5rem] items-center gap-2 text-sm"
              >
                <span>
                  {item.name} (na banca {qty(item.atFair)})
                </span>
                <Input
                  aria-label={`Regresso de ${item.name}`}
                  placeholder="Regresso"
                  inputMode="decimal"
                  value={ret?.[item.id]?.returned ?? ""}
                  onChange={(event) =>
                    setRet((current) => ({
                      ...(current ?? {}),
                      [item.id]: {
                        returned: event.target.value,
                        lost: current?.[item.id]?.lost ?? "",
                      },
                    }))
                  }
                />
                <Input
                  aria-label={`Perdas de ${item.name}`}
                  placeholder="Perdas"
                  inputMode="decimal"
                  value={ret?.[item.id]?.lost ?? ""}
                  onChange={(event) =>
                    setRet((current) => ({
                      ...(current ?? {}),
                      [item.id]: {
                        returned: current?.[item.id]?.returned ?? "",
                        lost: event.target.value,
                      },
                    }))
                  }
                />
              </div>
            ))}
            <div className="space-y-1.5">
              <Label htmlFor="ret-note">Nota (danos, diferenças…)</Label>
              <Textarea
                id="ret-note"
                rows={2}
                maxLength={300}
                value={note}
                onChange={(event) => setNote(event.target.value)}
              />
            </div>
            <FormError message={error} />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={() => setRet(null)}>
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={busy}
              onClick={async () => {
                setError(null);
                const items = stand
                  .map((item) => ({
                    itemId: item.id,
                    returned: parseQty(ret?.[item.id]?.returned || "0"),
                    lost: parseQty(ret?.[item.id]?.lost || "0"),
                  }))
                  .filter((item) => item.returned > 0 || item.lost > 0);
                if (
                  items.length === 0 ||
                  items.some((item) => Number.isNaN(item.returned) || Number.isNaN(item.lost))
                ) {
                  setError("Indique pelo menos uma quantidade válida.");
                  return;
                }
                const result = await returnFairStock({
                  data: {
                    fairId: fair.id,
                    items,
                    ...(note.trim() ? { note } : {}),
                    idempotencyKey: attempt,
                  },
                });
                if (!result.ok) {
                  setError(result.message);
                  return;
                }
                toast.success("Regresso registado.");
                setRet(null);
                await run(async () => ({ ok: true }));
              }}
            >
              Registar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Section>
  );
}

/** Sales and orders of the edition, and the shortcuts that open them with the edition filled in. */
export function FairActivity({ fair }: { fair: FairDetail }) {
  const auth = useAuth();
  const activity = useQuery({
    queryKey: ["fair-activity", fair.id],
    queryFn: () => getFairActivity({ data: { id: fair.id } }),
  });
  const data = activity.data?.ok ? activity.data : null;

  return (
    <Section
      title="Vendas e encomendas"
      action={
        <div className="flex flex-wrap gap-2">
          {can(auth, "sales.create") && fair.status === "confirmed" ? (
            <Button asChild size="sm">
              <Link to="/admin/sales/new" search={{ fair: fair.id }}>
                Nova venda
              </Link>
            </Button>
          ) : null}
          {can(auth, "orders.create") && ["confirmed", "held"].includes(fair.status) ? (
            <Button asChild size="sm" variant="outline">
              <Link to="/admin/orders/new" search={{ fair: fair.id }}>
                Nova encomenda
              </Link>
            </Button>
          ) : null}
        </div>
      }
    >
      {!data ? (
        <p className="text-sm text-muted-foreground">
          {activity.data && !activity.data.ok ? activity.data.message : "A carregar…"}
        </p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1">
            <h3 className="text-sm font-medium text-foreground">Vendas ({data.sales.length})</h3>
            {data.sales.length === 0 ? (
              <p className="text-sm text-muted-foreground">Ainda sem vendas.</p>
            ) : null}
            <ul className="space-y-1 text-sm">
              {data.sales.map((sale) => (
                <li key={sale.id}>
                  <Link
                    to="/admin/sales/$saleId"
                    params={{ saleId: sale.id }}
                    className="flex justify-between gap-2 rounded-lg border border-border px-3 py-1.5 hover:bg-accent"
                  >
                    <span>
                      {sale.number} · {formatDate(sale.saleDate)}
                      {sale.fromOrder ? " · de encomenda" : ""}
                      {sale.status === "voided" ? " · anulada" : ""}
                    </span>
                    <span className="text-muted-foreground">{formatMoney(sale.totalCents)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <div className="space-y-1">
            <h3 className="text-sm font-medium text-foreground">
              Encomendas captadas ({data.orders.length})
            </h3>
            {data.orders.length === 0 ? (
              <p className="text-sm text-muted-foreground">Ainda sem encomendas.</p>
            ) : null}
            <ul className="space-y-1 text-sm">
              {data.orders.map((order) => (
                <li key={order.id}>
                  <Link
                    to="/admin/orders/$orderId"
                    params={{ orderId: order.id }}
                    className="flex justify-between gap-2 rounded-lg border border-border px-3 py-1.5 hover:bg-accent"
                  >
                    <span>
                      {order.number} · {order.customerName ?? "Sem cliente"}
                    </span>
                    <span className="text-muted-foreground">{order.status}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </Section>
  );
}

/** Whole-edition balance (not limited to the days of the stand), always labelled as provisional when it is. */
export function FairBalancePanel({ fair }: { fair: FairDetail }) {
  const auth = useAuth();
  const { busy, run } = useRun();
  const { data, isLoading } = useQuery({
    queryKey: ["fair-balance", fair.id, fair.version, fair.packing],
    queryFn: () => getFairBalance({ data: { id: fair.id } }),
  });

  if (isLoading) return <p className="text-sm text-muted-foreground">A calcular…</p>;
  if (!data?.ok)
    return (
      <p className="text-sm text-destructive">
        {data?.message ?? "Não foi possível calcular o balanço."}
      </p>
    );
  const b = data.balance;

  const pendingStock = fair.packing.some((item) => item.atFair > 0);

  return (
    <Section title="Balanço">
      {!b.commercial ? (
        <p className="text-sm text-muted-foreground">
          Sem permissão para ver os valores comerciais desta feira.
        </p>
      ) : (
        <>
          <p className="text-xs text-muted-foreground">
            Toda a edição, mesmo vendas registadas fora dos dias da banca. Calculado em{" "}
            {formatDateTime(b.generatedAt)}; valores posteriores continuam a atualizar esta vista.
          </p>
          <dl className="grid gap-3 text-sm sm:grid-cols-3">
            <Fig
              label="Vendas líquidas"
              value={formatMoney(b.sales.netCents)}
              note={`${b.sales.count} venda(s) · ${b.sales.units} un.`}
            />
            <Fig
              label="Durante o evento (banca)"
              value={formatMoney(b.sales.duringEventCents)}
              note={`${b.sales.duringEventCount} venda(s); não é o resultado completo`}
            />
            <Fig
              label="Posteriores de encomendas"
              value={formatMoney(b.sales.fromOrdersCents)}
              note={`${b.sales.fromOrdersCount} venda(s)`}
            />
            {b.openOrders ? (
              <Fig
                label="Encomendas em curso"
                value={String(b.openOrders.count)}
                note={`${formatMoney(b.openOrders.agreedCents)} — ainda não são vendas`}
              />
            ) : null}
            {b.sales.averageCents !== null ? (
              <Fig label="Valor médio" value={formatMoney(b.sales.averageCents)} />
            ) : null}
            {b.payments ? (
              <Fig
                label="Por receber"
                value={formatMoney(b.payments.toCollectCents)}
                note={`recebido ${formatMoney(b.payments.receivedCents)}`}
              />
            ) : null}
          </dl>

          {b.topItems.length > 0 ? (
            <p className="text-sm text-foreground">
              Mais vendidos: {b.topItems.map((item) => `${item.label} (${item.units})`).join(" · ")}
            </p>
          ) : null}

          {b.profit ? (
            <div className="space-y-2 rounded-xl border border-border bg-background p-3 text-sm">
              {b.profit.provisional ? (
                <p className="text-foreground" role="note">
                  Resultado provisório: há encomendas abertas, custos estimados ou por apurar.
                </p>
              ) : null}
              <dl className="grid gap-3 sm:grid-cols-4">
                <Fig label="Custo vendido" value={formatMoney(b.profit.costCents)} />
                <Fig label="Margem" value={formatMoney(b.profit.marginCents)} />
                <Fig
                  label="Despesas da feira"
                  value={
                    b.profit.fairExpensesCents === null
                      ? "—"
                      : formatMoney(b.profit.fairExpensesCents)
                  }
                  note={
                    b.profit.deliveryExpensesCents
                      ? `+ ${formatMoney(b.profit.deliveryExpensesCents)} de venda/entrega`
                      : undefined
                  }
                />
                <Fig
                  label={
                    b.profit.costState === "pending"
                      ? "Resultado por apurar"
                      : b.profit.provisional
                        ? "Resultado estimado"
                        : "Resultado de gestão"
                  }
                  value={
                    b.profit.resultCents === null ? "Por apurar" : formatMoney(b.profit.resultCents)
                  }
                />
              </dl>
            </div>
          ) : null}

          {fair.status === "held" ? (
            <div className="flex flex-wrap items-center gap-2">
              {fair.balanceClosedAt ? (
                <Badge variant="outline">
                  Balanço concluído a {formatDate(fair.balanceClosedAt)}
                </Badge>
              ) : (
                <>
                  <Badge variant="secondary">Balanço pendente</Badge>
                  {can(auth, "fairs.update") ? (
                    <Button
                      type="button"
                      size="sm"
                      disabled={busy || pendingStock}
                      onClick={() =>
                        void run(
                          () => closeFairBalance({ data: { id: fair.id } }),
                          "Balanço concluído.",
                        )
                      }
                    >
                      Concluir balanço
                    </Button>
                  ) : null}
                  {pendingStock ? (
                    <span className="text-xs text-muted-foreground">Ainda há stock na banca.</span>
                  ) : null}
                </>
              )}
            </div>
          ) : null}
        </>
      )}
    </Section>
  );
}

function Fig({ label, value, note }: { label: string; value: string; note?: string | undefined }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-foreground">{value}</dd>
      {note ? <dd className="text-xs text-muted-foreground">{note}</dd> : null}
    </div>
  );
}

export function FairHistory({ fair }: { fair: FairDetail }) {
  return (
    <Section title="Histórico">
      {fair.status === "cancelled" || fair.status === "rejected" ? (
        <p className="text-sm text-foreground">
          {fairStatusLabels[fair.status]}
          {fair.cancelReason ? `: ${fair.cancelReason}` : ""}
        </p>
      ) : null}
      <ul className="space-y-1 text-sm">
        {fair.events.map((event) => (
          <li key={event.id} className="flex flex-wrap justify-between gap-2">
            <span className="text-foreground">
              {eventLabels[event.action] ?? event.action}
              {event.detail ? (
                <span className="text-muted-foreground"> — {event.detail}</span>
              ) : null}
            </span>
            <span className="text-xs text-muted-foreground">{formatDateTime(event.createdAt)}</span>
          </li>
        ))}
      </ul>
    </Section>
  );
}
