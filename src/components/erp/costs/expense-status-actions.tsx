import { useRouter } from "@tanstack/react-router";
import { ArrowLeft, Ban, Check, HandCoins, Trash2, Undo2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { FormError } from "@/components/shared/admin/auth-shell";
import { RecordActions } from "@/components/shared/admin/record-actions";
import { Button } from "@/components/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/shared/ui/dialog";
import { Input } from "@/components/shared/ui/input";
import { Label } from "@/components/shared/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/shared/ui/select";
import { Textarea } from "@/components/shared/ui/textarea";
import { useServerAction } from "@/hooks/shared/use-server-action";
import { can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import {
  confirmExpense,
  deleteExpenseDraft,
  payExpense,
  voidExpense,
} from "@/lib/erp/costs/costs.functions";
import { payExpenseSchema, voidExpenseSchema } from "@/lib/erp/costs/schemas";
import type { ExpenseDetail } from "@/lib/erp/costs/types";
import { parseEurosToCents } from "@/lib/shared/format";
import { paymentMethodLabels, type PaymentMethod } from "@/lib/erp/payments/types";
import { ExpenseStatus } from "@/lib/erp/costs/types";

/**
 * Header buttons of an expense: confirm or delete a draft; once confirmed, register a payment or a
 * refund from the supplier, or void it (the last two ask for details).
 */
export function ExpenseStatusActions({ expense }: { expense: ExpenseDetail }) {
  const auth = useAuth();
  const router = useRouter();
  const action = useServerAction();
  const [paying, setPaying] = useState<"payment" | "refund" | null>(null);
  const [voiding, setVoiding] = useState(false);
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("transfer");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(() => crypto.randomUUID());

  const draft = expense.status === ExpenseStatus.Draft;
  const confirmed = expense.status === ExpenseStatus.Confirmed;
  const toPay = Math.max(expense.amountCents - expense.paidCents, 0);
  const canPay = can(auth, "expenses.pay");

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
    toast.success(paying === "payment" ? "Pagamento registrado." : "Devolução registrada.");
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

  const open = (start: () => void) => () => {
    setReason("");
    setError(null);
    start();
    return Promise.resolve(true);
  };

  return (
    <>
      <RecordActions
        busy={action.busy || busy}
        actions={[
          {
            label: "Confirmar despesa",
            icon: Check,
            show: draft && can(auth, "expenses.update"),
            confirm: {
              title: "Confirmar despesa?",
              description: (
                <p>
                  Depois de confirmada não se mais edita. Confirme que as parcelas salvas estão
                  certas.
                </p>
              ),
              confirmLabel: "Confirmar",
            },
            run: () =>
              action.run(() => confirmExpense({ data: { id: expense.id } }), {
                success: "Despesa confirmada.",
                after: () => router.invalidate(),
              }),
          },
          {
            label: "Excluir rascunho",
            icon: Trash2,
            show: draft && can(auth, "expenses.delete"),
            confirm: {
              title: "Excluir rascunho?",
              description: <p>O rascunho «{expense.description}» é excluído definitivamente.</p>,
              confirmLabel: "Excluir",
              destructive: true,
            },
            run: () =>
              action.run(() => deleteExpenseDraft({ data: { id: expense.id } }), {
                success: "Rascunho excluído.",
                after: () => router.navigate({ to: "/admin/expenses" }),
              }),
          },
          {
            label: "Registrar pagamento",
            icon: HandCoins,
            show: canPay && confirmed && toPay > 0,
            run: open(() => {
              setAmount((toPay / 100).toFixed(2).replace(".", ","));
              setPaying("payment");
            }),
          },
          {
            label: "Registrar devolução do fornecedor",
            icon: Undo2,
            show: canPay && !draft && expense.paidCents > 0,
            run: open(() => {
              setAmount("");
              setPaying("refund");
            }),
          },
          {
            label: "Anular despesa",
            icon: Ban,
            show: confirmed && can(auth, "expenses.delete"),
            run: open(() => setVoiding(true)),
          },
        ]}
      />

      <Dialog open={paying !== null} onOpenChange={(next) => !busy && !next && setPaying(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <HandCoins className="size-5 text-muted-foreground" aria-hidden="true" />
              {paying === "refund" ? "Registrar devolução do fornecedor" : "Registrar pagamento"}
            </DialogTitle>
            <DialogDescription>
              Não cria uma nova despesa: altera só a liquidação desta.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="exp-amount">Valor </Label>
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
              <ArrowLeft aria-hidden="true" /> Voltar{" "}
            </Button>
            <Button type="button" disabled={busy} onClick={() => void submitPayment()}>
              <HandCoins aria-hidden="true" />
              {busy ? "Registrando…" : "Registrar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={voiding} onOpenChange={(next) => !busy && setVoiding(next)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Ban className="size-5 text-muted-foreground" aria-hidden="true" />
              Anular despesa
            </DialogTitle>
            <DialogDescription>
              O registro fica preservado e deixa de contar nos custos. Para corrigir, registre
              depois uma nova despesa.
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
              <ArrowLeft aria-hidden="true" /> Voltar{" "}
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={busy}
              onClick={() => void submitVoid()}
            >
              <Ban aria-hidden="true" />
              {busy ? "Anulando…" : "Anular despesa"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
