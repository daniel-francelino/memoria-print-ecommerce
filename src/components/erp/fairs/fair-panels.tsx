import { useQuery } from "@tanstack/react-query";
import { Link, useRouter } from "@tanstack/react-router";
import {
  Boxes,
  CheckCheck,
  CircleCheck,
  ClipboardList,
  HandCoins,
  History,
  Hourglass,
  ListChecks,
  ListTodo,
  type LucideIcon,
  PackageCheck,
  PackageMinus,
  PackagePlus,
  Plus,
  Receipt,
  Scale,
  ShoppingBag,
  Sigma,
  Tent,
  TrendingUp,
  TriangleAlert,
  Truck,
  Undo2,
  Wallet,
  X,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";

import { FormError } from "@/components/shared/admin/auth-shell";
import { EmptyState } from "@/components/shared/admin/empty-state";
import {
  NumberField,
  SelectField,
  TextAreaField,
  TextField,
} from "@/components/shared/admin/form-fields";
import { InfoTip } from "@/components/shared/admin/info-tip";
import { ListSkeleton } from "@/components/shared/admin/skeletons";
import { BalancePendingBadge } from "@/components/erp/fairs/fair-status-badge";
import { ZoomableThumb } from "@/components/shared/media/zoomable-thumb";
import { OrderStatusBadge } from "@/components/erp/orders/order-status-badge";
import { SaleStatusBadge } from "@/components/erp/sales/sale-status-badge";
import type { SaleStatus } from "@/lib/erp/sales/types";
import { Badge } from "@/components/shared/ui/badge";
import { Button } from "@/components/shared/ui/button";
import { Checkbox } from "@/components/shared/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/shared/ui/dialog";
import { Input } from "@/components/shared/ui/input";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/shared/ui/tooltip";
import { DatePickerField } from "@/components/shared/ui/date-picker-field";
import { useDebouncedValue } from "@/hooks/shared/use-debounced-value";
import { useVariantThumbs } from "@/hooks/erp/catalog/use-thumbs";
import { can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import {
  addFairTask,
  carryFairStock,
  closeFairBalance,
  deleteFairBudgetItem,
  deleteFairTask,
  getFairActivity,
  getFairBalance,
  reinforceFairStock,
  removeFairPackingItem,
  reserveFairStock,
  returnFairStock,
  saveFairBudgetItem,
  saveFairPackingItem,
  searchStockForFair,
  setFairTaskDone,
} from "@/lib/erp/fairs/fairs.functions";
import { budgetSchema } from "@/lib/erp/fairs/schemas";
import {
  eventLabels,
  fairStatusLabels,
  packingDifference,
  type FairDetail,
  type PackingItem,
  FairStatus,
} from "@/lib/erp/fairs/types";
import { formatDate, formatDateTime, formatMoney, parseEurosToCents } from "@/lib/shared/format";
import { orderStatusLabels, type OrderStatus } from "@/lib/erp/orders/types";
import { CostState } from "@/lib/erp/reports/types";
import type { Failure } from "@/lib/shared/server-utils";

type Outcome = { ok: true } | Failure;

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
  icon: Icon,
  tip,
  children,
  action,
}: {
  title: string;
  icon: LucideIcon;
  /** An explanation that does not need a paragraph of its own. */
  tip?: { label: string; content: ReactNode };
  children: ReactNode;
  action?: ReactNode;
}) => (
  <section className="space-y-3 rounded-2xl border border-border bg-card p-5">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="flex items-center gap-2 heading-card text-foreground">
        <Icon className="size-5 text-argila" aria-hidden="true" />
        {title}
        {tip ? <InfoTip label={tip.label}>{tip.content}</InfoTip> : null}
      </h2>
      {action}
    </div>
    {children}
  </section>
);

/** The "+" beside the title of a section: it opens the dialog that adds a line. */
function AddButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <TooltipProvider delayDuration={150}>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button type="button" size="icon" variant="outline" aria-label={label} onClick={onClick}>
            <Plus aria-hidden="true" />
          </Button>
        </TooltipTrigger>
        <TooltipContent>{label}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

/** Takes a line out of a list: only an ×, named for screen readers. */
function RemoveButton({
  label,
  disabled,
  onClick,
}: {
  label: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      type="button"
      size="icon"
      variant="ghost"
      aria-label={label}
      title="Remover"
      disabled={disabled ?? false}
      onClick={onClick}
    >
      <X aria-hidden="true" />
    </Button>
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

/** Planned costs: no financial effect. Empty amount means unknown, which is different from zero. */
export function FairBudget({ fair }: { fair: FairDetail }) {
  const auth = useAuth();
  const { busy, run } = useRun();
  const canEdit = can(auth, "costs.manage") && can(auth, "fairs.update");
  const [category, setCategory] = useState("");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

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
      amountCents: cents === undefined ? null : cents,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Verifique os dados.");
      return;
    }
    const ok = await run(() => saveFairBudgetItem({ data: parsed.data }), "Custo previsto salvo.");
    if (ok) {
      setCategory("");
      setDescription("");
      setAmount("");
      setAdding(false);
    }
  }

  function openAdd() {
    setCategory("");
    setDescription("");
    setAmount("");
    setError(null);
    setAdding(true);
  }

  return (
    <Section
      title="Custos previstos"
      icon={Wallet}
      action={canEdit ? <AddButton label="Adicionar custo" onClick={openAdd} /> : undefined}
      tip={{
        label: "Sobre os custos previstos",
        content:
          "Previsões sem efeito financeiro: uma taxa prevista só vira despesa quando for registrada em «Despesas».",
      }}
    >
      {fair.budget.length === 0 ? (
        <EmptyState
          icon={Wallet}
          title="Nenhum custo previsto"
          description="Acrescente a taxa de inscrição, o transporte ou o material para ver quanto a feira deve custar."
          action={
            canEdit ? (
              <Button type="button" onClick={openAdd}>
                <Plus aria-hidden="true" />
                Adicionar custo
              </Button>
            ) : undefined
          }
        />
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
                  <RemoveButton
                    label={`Remover o custo ${item.category}`}
                    disabled={busy}
                    onClick={() => void run(() => deleteFairBudgetItem({ data: { id: item.id } }))}
                  />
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
      <Dialog open={adding} onOpenChange={(next) => !busy && setAdding(next)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Wallet className="size-5 text-muted-foreground" aria-hidden="true" />
              Novo custo previsto
            </DialogTitle>
            <DialogDescription>
              Sem efeito financeiro: deixe o valor vazio se ainda não souber quanto vai custar.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField
                id="bud-cat"
                label="Categoria"
                maxLength={80}
                placeholder="Ex.: Inscrição"
                value={category}
                onValueChange={setCategory}
                disabled={busy}
              />
              <NumberField
                id="bud-amount"
                label="Valor "
                placeholder="Por apurar"
                value={amount}
                onValueChange={setAmount}
                disabled={busy}
              />
            </div>
            <TextField
              id="bud-desc"
              label="Descrição"
              maxLength={200}
              value={description}
              onValueChange={setDescription}
              disabled={busy}
            />
            {error ? <p className="text-xs text-destructive">{error}</p> : null}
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

/** Packing list, reservation, what was taken, reinforcements, return and reconciliation. */
export function FairStock({ fair }: { fair: FairDetail }) {
  const auth = useAuth();
  const { busy, run } = useRun();
  const thumbs = useVariantThumbs(
    fair.packing.flatMap((item) => (item.variantId ? [item.variantId] : [])),
  );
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
  const [adding, setAdding] = useState(false);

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
      setAdding(false);
    }
  }

  function openAdd() {
    setPicked(null);
    setPlanned("");
    setSearch("");
    setError(null);
    setAdding(true);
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
    <Section
      title="Estoque da feira"
      icon={Boxes}
      action={canPlan ? <AddButton label="Acrescentar artigo" onClick={openAdd} /> : undefined}
      tip={{
        label: "Sobre o estoque da feira",
        content:
          "Levar artigos para a banca não reduz o estoque físico: a reserva só os tira da disponibilidade dos outros canais. O regresso libera a reserva sem criar entradas.",
      }}
    >
      {fair.packing.length === 0 ? (
        <EmptyState
          icon={Boxes}
          title="Nenhum artigo na lista"
          description="Acrescente o que pretende levar. A lista prevista não reserva estoque: a reserva é um passo à parte."
          action={
            canPlan ? (
              <Button type="button" onClick={openAdd}>
                <Plus aria-hidden="true" />
                Acrescentar artigo
              </Button>
            ) : undefined
          }
        />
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
                      <span className="flex items-center gap-3">
                        {item.variantId ? (
                          <ZoomableThumb
                            url={thumbs[item.variantId]}
                            title={item.name}
                            className="size-10 rounded-md"
                          />
                        ) : null}
                        <span>
                          {item.name}
                          <span className="block text-xs text-muted-foreground">
                            {item.isCarried
                              ? "Levado"
                              : item.isReserved
                                ? "Reservado"
                                : "Só previsto"}
                          </span>
                        </span>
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
                        <Badge
                          variant="outline"
                          className="gap-1.5 border-cacto/40 bg-cacto/10 text-cacto"
                        >
                          <CircleCheck className="size-3" aria-hidden="true" />
                          Certo
                        </Badge>
                      ) : (
                        <Badge
                          variant="outline"
                          className="gap-1.5 border-terracota/40 bg-terracota/10 text-terracota-escura"
                        >
                          <TriangleAlert className="size-3" aria-hidden="true" />
                          Diferença {qty(diff)}
                        </Badge>
                      )}
                    </td>
                    {canPlan && !item.isReserved ? (
                      <td className="px-3 py-2">
                        <RemoveButton
                          label={`Remover ${item.name} da lista`}
                          disabled={busy}
                          onClick={() =>
                            void run(() => removeFairPackingItem({ data: { packId: item.id } }))
                          }
                        />
                      </td>
                    ) : null}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {fair.packing.length > 0 ? (
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          Como se confere a reconciliação
          <InfoTip label="Como se confere a reconciliação">
            Levado + reforços + devoluções de clientes = vendido + regresso + perdas + ainda na
            banca.
          </InfoTip>
        </p>
      ) : null}

      {conflicts ? (
        <div
          className="rounded-xl border border-border bg-accent p-3 text-sm text-foreground"
          role="alert"
        >
          Nada foi reservado: não há estoque para tudo.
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
        {canStock &&
        fair.status === FairStatus.Confirmed &&
        notReserved &&
        fair.packing.length > 0 ? (
          <Button type="button" disabled={busy} onClick={() => void reserve()}>
            <PackageCheck aria-hidden="true" />
            Reservar para a feira
          </Button>
        ) : null}
        {canStock && fair.status === FairStatus.Confirmed && notCarried.length > 0 ? (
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
            <Truck aria-hidden="true" />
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
            <Undo2 aria-hidden="true" />
            Registrar regresso e perdas
          </Button>
        ) : null}
      </div>

      {canStock &&
      fair.status === FairStatus.Confirmed &&
      fair.packing.some((item) => item.isCarried) ? (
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
                <Plus aria-hidden="true" />
                Reforço: {item.name}
              </Button>
            ))}
        </div>
      ) : null}

      <Dialog open={adding} onOpenChange={(next) => !busy && setAdding(next)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <PackagePlus className="size-5 text-muted-foreground" aria-hidden="true" />
              Acrescentar à lista prevista
            </DialogTitle>
            <DialogDescription>
              Escolha o artigo, a embalagem ou o material e a quantidade que pretende levar.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            {picked ? (
              <p className="flex items-center justify-between gap-2 rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground">
                {picked.name}
                <Button type="button" size="sm" variant="ghost" onClick={() => setPicked(null)}>
                  <X aria-hidden="true" />
                  Trocar
                </Button>
              </p>
            ) : (
              <div className="space-y-2">
                <Input
                  type="search"
                  aria-label="Pesquisar artigo de estoque"
                  placeholder="Pesquisar artigo, embalagem ou material"
                  value={search}
                  autoFocus
                  onChange={(event) => setSearch(event.target.value)}
                />
                {found.isFetching && search.length > 0 ? (
                  <ListSkeleton rows={2} height="h-9" />
                ) : found.data?.ok && found.data.items.length > 0 ? (
                  <ul className="max-h-48 space-y-1 overflow-y-auto">
                    {found.data.items.map((item) => (
                      <li key={item.id}>
                        <button
                          type="button"
                          className="w-full rounded-lg border border-border px-3 py-2 text-left text-sm transition-colors hover:bg-accent"
                          onClick={() => setPicked({ id: item.id, name: item.name })}
                        >
                          {item.name}
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : search.length > 0 && found.data?.ok ? (
                  <p className="text-sm text-muted-foreground">Nenhum artigo encontrado.</p>
                ) : null}
              </div>
            )}
            <NumberField
              id="pack-planned"
              label="Quantidade prevista"
              className="w-32"
              value={planned}
              onValueChange={setPlanned}
              disabled={busy}
            />
            {error ? <p className="text-xs text-destructive">{error}</p> : null}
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
            <Button type="button" disabled={busy} onClick={() => void addItem()}>
              <Plus aria-hidden="true" />
              Acrescentar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={carry !== null} onOpenChange={(next) => !busy && !next && setCarry(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <PackageCheck className="size-5 text-muted-foreground" aria-hidden="true" />
              Quantidades levadas
            </DialogTitle>
            <DialogDescription>
              Menos do que o reservado liberta a diferença; mais reserva o adicional (se houver
              estoque). Só se confirma uma vez por artigo.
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
                <NumberField
                  id={`carry-${item.id}`}
                  ariaLabel={`Quantidade levada de ${item.name}`}
                  className="h-8 pointer-coarse:h-11 w-24"
                  value={carry?.[item.id] ?? ""}
                  onValueChange={(value) =>
                    setCarry((current) => ({ ...(current ?? {}), [item.id]: value }))
                  }
                />
              </div>
            ))}
            <FormError message={error} />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={() => setCarry(null)}>
              <X aria-hidden="true" />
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
              <CheckCheck aria-hidden="true" />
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
            <DialogTitle className="flex items-center gap-2">
              <PackagePlus className="size-5 text-muted-foreground" aria-hidden="true" />
              Reforço de estoque
            </DialogTitle>
            <DialogDescription>
              {reinforce?.name}: quantidade adicional levada para a banca (precisa de estoque
              livre).
            </DialogDescription>
          </DialogHeader>
          <NumberField
            id="reinforce-qty"
            label="Quantidade"
            value={amount}
            onValueChange={setAmount}
          />
          <FormError message={error} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setReinforce(null)}>
              <X aria-hidden="true" />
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
                toast.success("Reforço registrado.");
                setReinforce(null);
                await run(async () => ({ ok: true }));
              }}
            >
              <Plus aria-hidden="true" />
              Registrar reforço
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={ret !== null} onOpenChange={(next) => !busy && !next && setRet(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Undo2 className="size-5 text-muted-foreground" aria-hidden="true" />
              Regresso e perdas
            </DialogTitle>
            <DialogDescription>
              O regresso à loja liberta a reserva (sem nova entrada). Perdas e danos saem do estoque
              e consomem a reserva.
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
                <NumberField
                  id={`return-${item.id}`}
                  ariaLabel={`Regresso de ${item.name}`}
                  placeholder="Regresso"
                  value={ret?.[item.id]?.returned ?? ""}
                  onValueChange={(value) =>
                    setRet((current) => ({
                      ...(current ?? {}),
                      [item.id]: { returned: value, lost: current?.[item.id]?.lost ?? "" },
                    }))
                  }
                />
                <NumberField
                  id={`loss-${item.id}`}
                  ariaLabel={`Perdas de ${item.name}`}
                  placeholder="Perdas"
                  value={ret?.[item.id]?.lost ?? ""}
                  onValueChange={(value) =>
                    setRet((current) => ({
                      ...(current ?? {}),
                      [item.id]: { returned: current?.[item.id]?.returned ?? "", lost: value },
                    }))
                  }
                />
              </div>
            ))}
            <TextAreaField
              id="ret-note"
              label="Nota (danos, diferenças…)"
              rows={2}
              maxLength={300}
              value={note}
              onValueChange={setNote}
            />
            <FormError message={error} />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={() => setRet(null)}>
              <X aria-hidden="true" />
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
                toast.success("Regresso registrado.");
                setRet(null);
                await run(async () => ({ ok: true }));
              }}
            >
              <Undo2 aria-hidden="true" />
              Registrar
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
      icon={ShoppingBag}
      action={
        <div className="flex flex-wrap gap-2">
          {can(auth, "sales.create") && fair.status === FairStatus.Confirmed ? (
            <Button asChild size="sm">
              <Link to="/admin/sales/new" search={{ fair: fair.id }}>
                <Plus aria-hidden="true" />
                Nova venda
              </Link>
            </Button>
          ) : null}
          {can(auth, "orders.create") && ["confirmed", "held"].includes(fair.status) ? (
            <Button asChild size="sm" variant="outline">
              <Link to="/admin/orders/new" search={{ fair: fair.id }}>
                <Plus aria-hidden="true" />
                Nova encomenda
              </Link>
            </Button>
          ) : null}
        </div>
      }
    >
      {!data ? (
        activity.data && !activity.data.ok ? (
          <p className="text-sm text-destructive">{activity.data.message}</p>
        ) : (
          <ListSkeleton rows={2} height="h-10" />
        )
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1">
            <h3 className="text-sm font-medium text-foreground">Vendas ({data.sales.length})</h3>
            {data.sales.length === 0 ? (
              <EmptyState
                icon={ShoppingBag}
                title="Ainda sem vendas"
                description="As vendas feitas nesta edição aparecem aqui."
              />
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
                    </span>
                    <span className="flex items-center gap-2">
                      <span className="text-muted-foreground">{formatMoney(sale.totalCents)}</span>
                      <SaleStatusBadge status={sale.status as SaleStatus} />
                    </span>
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
              <EmptyState
                icon={ShoppingBag}
                title="Ainda sem encomendas"
                description="As encomendas captadas nesta edição aparecem aqui."
              />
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
                    {order.status in orderStatusLabels ? (
                      <OrderStatusBadge status={order.status as OrderStatus} />
                    ) : (
                      <span className="text-muted-foreground">{order.status}</span>
                    )}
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

  if (isLoading) return <ListSkeleton rows={3} height="h-16" />;
  if (!data?.ok)
    return (
      <p className="text-sm text-destructive">
        {data?.message ?? "Não foi possível calcular o balanço."}
      </p>
    );
  const b = data.balance;

  const pendingStock = fair.packing.some((item) => item.atFair > 0);

  return (
    <Section
      title="Balanço"
      icon={Scale}
      {...(b.commercial
        ? {
            tip: {
              label: "Sobre o balanço",
              content: `Toda a edição, mesmo vendas registradas fora dos dias da banca. Calculado em ${formatDateTime(b.generatedAt)}; valores posteriores continuam atualizando esta vista.`,
            },
          }
        : {})}
    >
      {!b.commercial ? (
        <EmptyState
          icon={Scale}
          title="Sem acesso aos valores"
          description="Sem permissão para ver os valores comerciais desta feira."
        />
      ) : (
        <>
          <dl className="grid gap-3 text-sm sm:grid-cols-3">
            <Fig
              icon={ShoppingBag}
              label="Vendas líquidas"
              value={formatMoney(b.sales.netCents)}
              note={`${b.sales.count} venda(s) · ${b.sales.units} un.`}
            />
            <Fig
              icon={Tent}
              label="Durante o evento (banca)"
              value={formatMoney(b.sales.duringEventCents)}
              note={`${b.sales.duringEventCount} venda(s); não é o resultado completo`}
            />
            <Fig
              icon={ClipboardList}
              label="Posteriores de encomendas"
              value={formatMoney(b.sales.fromOrdersCents)}
              note={`${b.sales.fromOrdersCount} venda(s)`}
            />
            {b.openOrders ? (
              <Fig
                icon={Hourglass}
                label="Encomendas em andamento"
                value={String(b.openOrders.count)}
                note={`${formatMoney(b.openOrders.agreedCents)} — ainda não são vendas`}
              />
            ) : null}
            {b.sales.averageCents !== null ? (
              <Fig icon={Sigma} label="Valor médio" value={formatMoney(b.sales.averageCents)} />
            ) : null}
            {b.payments ? (
              <Fig
                icon={HandCoins}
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
                <Fig
                  icon={PackageMinus}
                  label="Custo vendido"
                  value={formatMoney(b.profit.costCents)}
                />
                <Fig icon={TrendingUp} label="Margem" value={formatMoney(b.profit.marginCents)} />
                <Fig
                  icon={Receipt}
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
                  icon={Scale}
                  label={
                    b.profit.costState === CostState.Pending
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

          {fair.status === FairStatus.Held ? (
            <div className="flex flex-wrap items-center gap-2">
              {fair.balanceClosedAt ? (
                <Badge variant="outline" className="gap-1.5 border-cacto/40 bg-cacto/10 text-cacto">
                  <CircleCheck className="size-3" aria-hidden="true" />
                  Balanço concluído a {formatDate(fair.balanceClosedAt)}
                </Badge>
              ) : (
                <>
                  <BalancePendingBadge />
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
                      <CheckCheck aria-hidden="true" />
                      Concluir balanço
                    </Button>
                  ) : null}
                  {pendingStock ? (
                    <span className="text-xs text-muted-foreground">
                      Ainda há estoque na banca.
                    </span>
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

function Fig({
  icon: Icon,
  label,
  value,
  note,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  note?: string | undefined;
}) {
  return (
    <div className="flex items-start gap-3">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-argila">
        <Icon className="size-4" aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <dt className="text-xs text-muted-foreground">{label}</dt>
        <dd className="text-foreground">{value}</dd>
        {note ? <dd className="text-xs text-muted-foreground">{note}</dd> : null}
      </div>
    </div>
  );
}

export function FairHistory({ fair }: { fair: FairDetail }) {
  return (
    <Section title="Histórico" icon={History}>
      {fair.status === FairStatus.Cancelled || fair.status === FairStatus.Rejected ? (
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
