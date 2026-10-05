import { Link, createFileRoute, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";

import { FormError } from "@/components/admin/auth-shell";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { EmptyState } from "@/components/admin/empty-state";
import { PageHeader } from "@/components/admin/page-header";
import { PageSkeleton } from "@/components/admin/skeletons";
import { ExpenseForm } from "@/components/costs/expense-form";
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
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import { useAuth } from "@/lib/auth/use-auth";
import {
  confirmExpense,
  deleteExpenseDraft,
  getExpense,
  payExpense,
  voidExpense,
} from "@/lib/costs/costs.functions";
import { payExpenseSchema, voidExpenseSchema } from "@/lib/costs/schemas";
import {
  costComponentLabels,
  expenseNatureLabels,
  expenseStatusLabels,
  settlementLabels,
  type ExpenseDetail,
} from "@/lib/costs/types";
import { formatDate, formatMoney, parseEurosToCents } from "@/lib/format";
import { paymentMethodLabels, type PaymentMethod } from "@/lib/payments/types";

export const Route = createFileRoute("/admin/_app/expenses/$expenseId")({
  head: adminHead("Despesa"),
  beforeLoad: ({ context }) => requireAction(context, "expenses.view"),
  loader: ({ params }) => getExpense({ data: { id: params.expenseId } }),
  pendingComponent: () => <PageSkeleton />,
  component: ExpensePage,
});

function ExpensePage() {
  const result = Route.useLoaderData();
  const auth = useAuth();

  if (!result.ok) {
    return (
      <EmptyState
        title="Despesa indisponível"
        description={result.message}
        action={
          <Button asChild>
            <Link to="/admin/expenses">Voltar às despesas</Link>
          </Button>
        }
      />
    );
  }

  const { expense } = result;
  const isDraft = expense.status === "draft";

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6">
      <PageHeader
        title={expense.description}
        description={`${formatDate(expense.occurredOn)} · ${expenseNatureLabels[expense.nature]}`}
        breadcrumbs={[
          { label: "Finanças" },
          { label: "Despesas", to: "/admin/expenses" },
          { label: expense.description },
        ]}
        actions={
          <Badge variant={expense.status === "voided" ? "destructive" : "outline"}>
            {expenseStatusLabels[expense.status]}
          </Badge>
        }
      />

      {isDraft ? (
        <>
          {can(auth, "expenses.update") ? (
            <ExpenseForm expense={expense} />
          ) : (
            <p className="text-sm text-muted-foreground">
              Sem permissão para editar este rascunho.
            </p>
          )}
          <DraftActions expense={expense} />
        </>
      ) : (
        <ConfirmedExpense expense={expense} />
      )}
    </div>
  );
}

function DraftActions({ expense }: { expense: ExpenseDetail }) {
  const auth = useAuth();
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);

  async function run(
    action: () => Promise<{ ok: true } | { ok: false; message: string }>,
    success: string,
  ) {
    setBusy(true);
    const result = await action();
    setBusy(false);
    if (!result.ok) {
      toast.error(result.message);
      return false;
    }
    toast.success(success);
    return true;
  }

  return (
    <div className="flex flex-wrap gap-2">
      {can(auth, "expenses.update") ? (
        <Button type="button" variant="outline" onClick={() => setConfirming(true)}>
          Confirmar despesa
        </Button>
      ) : null}
      {can(auth, "expenses.delete") ? (
        <Button type="button" variant="outline" onClick={() => setDeleting(true)}>
          Eliminar rascunho
        </Button>
      ) : null}

      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="Confirmar despesa?"
        description="Depois de confirmada já não se edita. Confirme que as parcelas guardadas estão certas."
        confirmLabel="Confirmar"
        busy={busy}
        onConfirm={async () => {
          const ok = await run(
            () => confirmExpense({ data: { id: expense.id } }),
            "Despesa confirmada.",
          );
          if (ok) await router.invalidate();
          return ok;
        }}
      />
      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title="Eliminar rascunho?"
        description={`O rascunho «${expense.description}» é eliminado definitivamente.`}
        confirmLabel="Eliminar"
        destructive
        busy={busy}
        onConfirm={async () => {
          const ok = await run(
            () => deleteExpenseDraft({ data: { id: expense.id } }),
            "Rascunho eliminado.",
          );
          if (ok) await router.navigate({ to: "/admin/expenses" });
          return ok;
        }}
      />
    </div>
  );
}

function ConfirmedExpense({ expense }: { expense: ExpenseDetail }) {
  const auth = useAuth();
  const router = useRouter();
  const [paying, setPaying] = useState<"payment" | "refund" | null>(null);
  const [voiding, setVoiding] = useState(false);
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("transfer");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(() => crypto.randomUUID());

  const toPay = Math.max(expense.amountCents - expense.paidCents, 0);

  async function submitPayment() {
    if (busy || !paying) return;
    setError(null);
    const parsed = payExpenseSchema.safeParse({
      id: expense.id,
      kind: paying,
      amountCents: parseEurosToCents(amount) ?? Number.NaN,
      method,
      ...(reason.trim() ? { reason } : {}),
      idempotencyKey: attempt,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Verifique os valores.");
      return;
    }
    setBusy(true);
    const result = await payExpense({ data: parsed.data });
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    toast.success(paying === "payment" ? "Pagamento registado." : "Devolução registada.");
    setPaying(null);
    setAttempt(crypto.randomUUID());
    await router.invalidate();
  }

  async function submitVoid() {
    if (busy) return;
    setError(null);
    const parsed = voidExpenseSchema.safeParse({ id: expense.id, reason });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Indique o motivo.");
      return;
    }
    setBusy(true);
    const result = await voidExpense({ data: parsed.data });
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    toast.success("Despesa anulada.");
    setVoiding(false);
    await router.invalidate();
  }

  return (
    <>
      <section className="space-y-3 rounded-2xl border border-border bg-card p-5 text-sm">
        <dl className="grid gap-3 sm:grid-cols-3">
          <Info label="Valor" value={formatMoney(expense.amountCents)} />
          <Info label="Pago ao fornecedor" value={formatMoney(expense.paidCents)} />
          <Info label="Liquidação" value={settlementLabels[expense.settlement]} />
          <Info label="Categoria" value={expense.categoryName ?? "—"} />
          <Info label="Fornecedor" value={expense.supplier ?? "—"} />
          <Info label="Referência" value={expense.reference ?? "—"} />
        </dl>
        {expense.voidReason ? (
          <p className="text-foreground">
            Anulada: {expense.voidReason}. A anulação não prova que o fornecedor devolveu o
            dinheiro: registe a devolução abaixo, se existir.
          </p>
        ) : null}
      </section>

      <section className="space-y-2 rounded-2xl border border-border bg-card p-5">
        <h2 className="font-display text-xl text-foreground">Parcelas</h2>
        <ul className="space-y-1 text-sm">
          {expense.allocations.map((item) => (
            <li key={item.id} className="flex flex-wrap justify-between gap-2">
              <span className="text-foreground">
                {expenseNatureLabels[item.nature]}
                {item.component ? ` · ${costComponentLabels[item.component]}` : ""}
                {item.orderNumber ? ` · ${item.orderNumber}` : ""}
                {item.targetLabel ? ` · ${item.targetLabel}` : ""}
              </span>
              <span className="text-muted-foreground">{formatMoney(item.amountCents)}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-3 rounded-2xl border border-border bg-card p-5">
        <h2 className="font-display text-xl text-foreground">Pagamentos ao fornecedor</h2>
        {expense.payments.length === 0 ? (
          <p className="text-sm text-muted-foreground">Ainda não há pagamentos.</p>
        ) : (
          <ul className="space-y-1 text-sm">
            {expense.payments.map((item) => (
              <li key={item.id} className="flex flex-wrap justify-between gap-2">
                <span className="text-foreground">
                  {item.kind === "payment" ? "Pagamento" : "Devolução do fornecedor"} ·{" "}
                  {paymentMethodLabels[item.method]} · {formatDate(item.paidOn)}
                  {item.reason ? ` — ${item.reason}` : ""}
                </span>
                <span className="text-muted-foreground">
                  {item.kind === "refund" ? "−" : ""}
                  {formatMoney(item.amountCents)}
                </span>
              </li>
            ))}
          </ul>
        )}
        {can(auth, "expenses.pay") ? (
          <div className="flex flex-wrap gap-2">
            {expense.status === "confirmed" && toPay > 0 ? (
              <Button
                type="button"
                onClick={() => {
                  setAmount((toPay / 100).toFixed(2).replace(".", ","));
                  setReason("");
                  setError(null);
                  setPaying("payment");
                }}
              >
                Registar pagamento
              </Button>
            ) : null}
            {expense.paidCents > 0 ? (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setAmount("");
                  setReason("");
                  setError(null);
                  setPaying("refund");
                }}
              >
                Registar devolução
              </Button>
            ) : null}
          </div>
        ) : null}
      </section>

      {expense.status === "confirmed" && can(auth, "expenses.delete") ? (
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            setReason("");
            setError(null);
            setVoiding(true);
          }}
        >
          Anular despesa
        </Button>
      ) : null}

      <Dialog open={paying !== null} onOpenChange={(next) => !busy && !next && setPaying(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {paying === "refund" ? "Registar devolução do fornecedor" : "Registar pagamento"}
            </DialogTitle>
            <DialogDescription>
              Não cria uma nova despesa: altera só a liquidação desta.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="exp-amount">Valor (€)</Label>
                <Input
                  id="exp-amount"
                  inputMode="decimal"
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="exp-method">Meio</Label>
                <Select value={method} onValueChange={(value) => setMethod(value as PaymentMethod)}>
                  <SelectTrigger id="exp-method">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.keys(paymentMethodLabels) as PaymentMethod[]).map((key) => (
                      <SelectItem key={key} value={key}>
                        {paymentMethodLabels[key]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            {paying === "refund" ? (
              <div className="space-y-1.5">
                <Label htmlFor="exp-reason">Motivo</Label>
                <Textarea
                  id="exp-reason"
                  rows={2}
                  maxLength={300}
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                />
              </div>
            ) : null}
            <FormError message={error} />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={() => setPaying(null)}>
              Cancelar
            </Button>
            <Button type="button" disabled={busy} onClick={() => void submitPayment()}>
              {busy ? "A registar…" : "Registar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={voiding} onOpenChange={(next) => !busy && setVoiding(next)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Anular despesa</DialogTitle>
            <DialogDescription>
              O registo fica preservado e deixa de contar nos custos. Para corrigir, registe depois
              uma nova despesa.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="exp-void-reason">Motivo</Label>
            <Textarea
              id="exp-void-reason"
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
              onClick={() => setVoiding(false)}
            >
              Voltar
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={busy}
              onClick={() => void submitVoid()}
            >
              {busy ? "A anular…" : "Anular despesa"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-foreground">{value}</dd>
    </div>
  );
}
