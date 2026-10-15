import { ArrowLeft, Banknote, Check } from "lucide-react";
import { useEffect, useState } from "react";

import { FormError } from "@/components/shared/admin/auth-shell";
import {
  PaymentLinesEditor,
  centsText,
  linesTotal,
  needsVerification,
  newLine,
  toPayloadLines,
  type DraftLine,
} from "@/components/erp/payments/payment-lines";
import { Button } from "@/components/shared/ui/button";
import { DatePickerField } from "@/components/shared/ui/date-picker-field";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/shared/ui/dialog";
import { Label } from "@/components/shared/ui/label";
import { Textarea } from "@/components/shared/ui/textarea";
import { PaymentMethod } from "@/lib/erp/payments/types";
import { createPosSale } from "@/lib/pdv/sell/pos.functions";
import { posSaleSchema } from "@/lib/pdv/sell/schemas";
import type { PosSession } from "@/lib/pdv/sell/types";
import { formatMoney, parseEurosToCents } from "@/lib/shared/format";

import { cashSuggestions, type CartTotals, type Draft, type SaleDone } from "./pos-sell-draft";

/** Charges the cart: the payment lines, the due date of what is left, and the sale itself. */
export function PosPayDialog({
  open,
  onOpenChange,
  session,
  draft,
  totals,
  can,
  online,
  markPending,
  onSold,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  session: PosSession;
  draft: Draft;
  totals: CartTotals;
  can: { price: boolean; discount: boolean; pay: boolean };
  online: boolean;
  /** Marks the sale as being sent (saved before sending, so a closed tab can be verified later). */
  markPending: (pending: boolean) => void;
  /** The server confirmed the sale: the screen starts a new one. */
  onSold: (done: SaleDone) => void;
}) {
  const { total, discountCents, percentValue } = totals;
  const { cart, customer, discountKind, attempt } = draft;
  const [payments, setPayments] = useState<DraftLine[]>([]);
  const [dueDate, setDueDate] = useState("");
  const [zeroReason, setZeroReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Opening the dialog starts a fresh charge for the total of the cart.
  useEffect(() => {
    if (open) {
      setError(null);
      setPayments(can.pay ? [newLine(centsText(total))] : []);
    }
    // The lines start when the dialog opens, not each time the cart changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const paid = linesTotal(payments);
  const remaining = Math.max(total - paid, 0);
  const cashLine = payments.find((line) => line.method === PaymentMethod.Cash);
  const tendered = cashLine ? parseEurosToCents(cashLine.tendered) : null;
  const cashAmount = cashLine ? parseEurosToCents(cashLine.amount) : null;
  const change =
    typeof tendered === "number" && typeof cashAmount === "number" && tendered > cashAmount
      ? tendered - cashAmount
      : 0;

  function setCashTendered(cents: number | null) {
    setPayments((lines) =>
      lines.map((line) =>
        line.method === PaymentMethod.Cash
          ? { ...line, tendered: cents === null ? "" : centsText(cents) }
          : line,
      ),
    );
  }

  async function confirm() {
    if (busy) return;
    setError(null);
    if (!online) {
      setError("Venda não concluída: sem conexão. O carrinho foi mantido.");
      return;
    }
    if (needsVerification(payments)) {
      setError("Confirme que recebeu o valor (exceto dinheiro).");
      return;
    }

    const parsed = posSaleSchema.safeParse({
      sessionId: session.id,
      customerId: customer?.id ?? null,
      items: cart.map((line) => {
        const price = parseEurosToCents(line.price);
        return {
          variantId: line.id,
          quantity: line.quantity,
          ...(can.price && price !== line.priceCents
            ? { unitPriceCents: price ?? Number.NaN }
            : {}),
        };
      }),
      ...(can.discount && discountKind === "amount" && discountCents > 0 ? { discountCents } : {}),
      ...(can.discount && discountKind === "percent" && percentValue > 0
        ? { discountPercent: percentValue }
        : {}),
      ...(total === 0 && zeroReason.trim() ? { zeroReason: zeroReason.trim() } : {}),
      payments: toPayloadLines(payments),
      dueDate: dueDate || null,
      idempotencyKey: attempt,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Verifique os dados da venda.");
      return;
    }
    if (paid > total) {
      setError("O pagamento ultrapassa o total da venda.");
      return;
    }
    if (typeof tendered === "number" && typeof cashAmount === "number" && tendered < cashAmount) {
      setError(
        `O dinheiro entregue (${formatMoney(tendered)}) é menor do que o valor a pagar em dinheiro (${formatMoney(cashAmount)}).`,
      );
      return;
    }
    if (remaining > 0 && !customer) {
      setError("Para deixar valor por receber, escolha o cliente.");
      return;
    }
    if (remaining > 0 && !dueDate) {
      setError("Indique o vencimento do valor que fica por receber.");
      return;
    }

    setBusy(true);
    markPending(true);
    let result: Awaited<ReturnType<typeof createPosSale>>;
    try {
      result = await createPosSale({ data: parsed.data });
    } catch {
      setBusy(false);
      // The same key is kept: repeating returns the sale if it did go through.
      setError("Venda não concluída: não foi possível falar com o servidor. Tente de novo.");
      return;
    }
    setBusy(false);
    if (!result.ok) {
      // A definite answer: the sale did not happen, the same cart can be tried again.
      markPending(false);
      setError(result.message);
      return;
    }

    onOpenChange(false);
    setPayments([]);
    setDueDate("");
    setZeroReason("");
    onSold({ id: result.id, total, change });
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 heading-card">
            <Banknote className="size-5 text-muted-foreground" aria-hidden="true" />
            Cobrar
          </DialogTitle>
          <DialogDescription>
            A venda só fica concluída quando o servidor confirmar.
          </DialogDescription>
        </DialogHeader>

        <p className="text-center font-display text-4xl text-foreground" aria-live="polite">
          {formatMoney(total)}
        </p>

        {total === 0 ? (
          <div className="space-y-1.5">
            <Label htmlFor="pos-zero">Justificação (venda a zero)</Label>
            <Textarea
              id="pos-zero"
              rows={2}
              maxLength={300}
              value={zeroReason}
              onChange={(event) => setZeroReason(event.target.value)}
            />
          </div>
        ) : can.pay ? (
          payments.length === 0 ? (
            <Button
              type="button"
              variant="outline"
              onClick={() => setPayments([newLine(centsText(total))])}
            >
              Receber agora
            </Button>
          ) : (
            <div className="space-y-3">
              {cashLine ? (
                <div className="space-y-2">
                  <p className="text-sm text-muted-foreground">Dinheiro recebido</p>
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" variant="outline" onClick={() => setCashTendered(null)}>
                      Valor certo
                    </Button>
                    {cashSuggestions(cashAmount ?? 0).map((cents) => (
                      <Button
                        key={cents}
                        type="button"
                        variant="outline"
                        aria-pressed={tendered === cents}
                        onClick={() => setCashTendered(cents)}
                      >
                        {formatMoney(cents)}
                      </Button>
                    ))}
                  </div>
                  {change > 0 ? (
                    <p
                      className="rounded-xl bg-areia-escura p-3 text-center text-lg"
                      aria-live="polite"
                    >
                      Troco a dar: <strong>{formatMoney(change)}</strong>
                    </p>
                  ) : null}
                </div>
              ) : null}
              <PaymentLinesEditor
                lines={payments}
                onChange={setPayments}
                toCollectCents={total}
                idPrefix="pos"
              />
              <Button type="button" variant="ghost" size="sm" onClick={() => setPayments([])}>
                Não receber agora
              </Button>
            </div>
          )
        ) : null}

        {total > 0 && remaining > 0 ? (
          <div className="space-y-1.5">
            <DatePickerField
              id="pos-due"
              label={`Por receber ${formatMoney(remaining)}: vencimento`}
              tip={{
                label: "Sobre o vencimento",
                content: "Escolha quando espera receber o valor em falta.",
              }}
              value={dueDate}
              onChange={setDueDate}
              clearable
            />
          </div>
        ) : null}

        <FormError message={error} />

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => onOpenChange(false)}
          >
            <ArrowLeft aria-hidden="true" /> Voltar
          </Button>
          <Button
            type="button"
            size="lg"
            disabled={!online}
            loading={busy}
            onClick={() => void confirm()}
          >
            <Check aria-hidden="true" />
            {!online ? "Sem conexão" : "Concluir venda"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
