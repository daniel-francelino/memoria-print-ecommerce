import { HandCoins, RotateCcw, Undo2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { FormError } from "@/components/shared/admin/auth-shell";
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
import { formatMoney, parseEurosToCents } from "@/lib/shared/format";
import { refundPayment, registerPayments, reversePayment } from "@/lib/erp/payments/payments.functions";
import { refundSchema, registerPaymentsSchema, reverseSchema } from "@/lib/erp/payments/schemas";
import { paymentMethodLabels, type PaymentMethod } from "@/lib/erp/payments/types";

import {
  PaymentLinesEditor,
  centsText,
  linesTotal,
  needsVerification,
  newLine,
  toPayloadLines,
  type DraftLine,
} from "./payment-lines";

/**
 * Records one or more receipts for an account. Splitting between methods creates one movement per
 * line in a single transaction. Cash can carry the amount handed over, to show the change; only
 * the amount kept is recorded as received.
 */
export function RegisterPaymentDialog({
  open,
  onOpenChange,
  receivableId,
  toCollectCents,
  title,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  receivableId: string;
  toCollectCents: number;
  title: string;
  onDone: () => void | Promise<void>;
}) {
  const [lines, setLines] = useState<DraftLine[]>([newLine()]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(() => crypto.randomUUID());

  useEffect(() => {
    if (open) {
      setLines([newLine(centsText(toCollectCents))]);
      setError(null);
      setAttempt(crypto.randomUUID());
    }
  }, [open, toCollectCents]);

  const total = linesTotal(lines);

  async function submit() {
    if (busy) return;
    setError(null);

    const payload = { receivableId, idempotencyKey: attempt, lines: toPayloadLines(lines) };

    const parsed = registerPaymentsSchema.safeParse(payload);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Verifique os valores.");
      return;
    }
    if (needsVerification(lines)) {
      setError("Confirme que verificou a recepção do valor (exceto dinheiro).");
      return;
    }
    if (total > toCollectCents) {
      setError(`O valor ultrapassa o que falta receber (${formatMoney(toCollectCents)}).`);
      return;
    }

    setBusy(true);
    const result = await registerPayments({ data: parsed.data });
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    toast.success("Pagamento registrado.");
    onOpenChange(false);
    await onDone();
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <HandCoins className="size-5 text-muted-foreground" aria-hidden="true" />
            Registrar pagamento
          </DialogTitle>
          <DialogDescription>
            {title} · falta receber {formatMoney(toCollectCents)}.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <PaymentLinesEditor
            lines={lines}
            onChange={setLines}
            toCollectCents={toCollectCents}
            idPrefix="pay"
          />

          <p className="text-sm text-foreground" aria-live="polite">
            Total a registrar: <strong>{formatMoney(total)}</strong> · ficará por receber{" "}
            <strong>{formatMoney(Math.max(toCollectCents - total, 0))}</strong>
          </p>
          <FormError message={error} />
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => onOpenChange(false)}
          >
            <X aria-hidden="true" />
            Cancelar
          </Button>
          <Button type="button" disabled={busy} onClick={() => void submit()}>
            <HandCoins aria-hidden="true" />
            {busy ? "Registrando…" : "Registrar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Money given back to the customer. Records only what was really returned. */
export function RefundDialog({
  open,
  onOpenChange,
  receivableId,
  toRefundCents,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  receivableId: string;
  toRefundCents: number;
  onDone: () => void | Promise<void>;
}) {
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("transfer");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(() => crypto.randomUUID());

  useEffect(() => {
    if (open) {
      setAmount(centsText(toRefundCents));
      setReason("");
      setError(null);
      setAttempt(crypto.randomUUID());
    }
  }, [open, toRefundCents]);

  async function submit() {
    if (busy) return;
    setError(null);
    const parsed = refundSchema.safeParse({
      receivableId,
      amountCents: parseEurosToCents(amount) ?? Number.NaN,
      method,
      reason,
      idempotencyKey: attempt,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Verifique os valores.");
      return;
    }
    setBusy(true);
    const result = await refundPayment({ data: parsed.data });
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    toast.success("Reembolso registrado.");
    onOpenChange(false);
    await onDone();
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Undo2 className="size-5 text-muted-foreground" aria-hidden="true" />
            Registrar reembolso
          </DialogTitle>
          <DialogDescription>
            Por devolver ao cliente: {formatMoney(toRefundCents)}. Registre só o dinheiro que foi
            mesmo devolvido.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="refund-amount">Valor </Label>
              <Input
                id="refund-amount"
                inputMode="decimal"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="refund-method">Meio</Label>
              <Select value={method} onValueChange={(value) => setMethod(value as PaymentMethod)}>
                <SelectTrigger id="refund-method">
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
          <div className="space-y-1.5">
            <Label htmlFor="refund-reason">Motivo</Label>
            <Textarea
              id="refund-reason"
              rows={2}
              maxLength={300}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </div>
          <FormError message={error} />
        </div>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => onOpenChange(false)}
          >
            <X aria-hidden="true" />
            Cancelar
          </Button>
          <Button type="button" disabled={busy} onClick={() => void submit()}>
            <Undo2 aria-hidden="true" />
            {busy ? "Registrando…" : "Registrar reembolso"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** "The entry was wrong": keeps the original and adds the compensation, with the reason. */
export function ReverseDialog({
  paymentId,
  onClose,
  onDone,
}: {
  paymentId: string | null;
  onClose: () => void;
  onDone: () => void | Promise<void>;
}) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (paymentId) {
      setReason("");
      setError(null);
    }
  }, [paymentId]);

  async function submit() {
    if (busy || !paymentId) return;
    setError(null);
    const parsed = reverseSchema.safeParse({ paymentId, reason });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Indique o motivo.");
      return;
    }
    setBusy(true);
    const result = await reversePayment({ data: parsed.data });
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    toast.success("Movimento estornado.");
    onClose();
    await onDone();
  }

  return (
    <Dialog open={paymentId !== null} onOpenChange={(next) => !busy && !next && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <RotateCcw className="size-5 text-muted-foreground" aria-hidden="true" />
            Estornar movimento
          </DialogTitle>
          <DialogDescription>
            Use quando o lançamento estava errado. O original fica preservado e é criada a
            compensação. Não significa que o dinheiro foi devolvido.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5">
          <Label htmlFor="reverse-reason">Motivo</Label>
          <Textarea
            id="reverse-reason"
            rows={3}
            maxLength={300}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
        </div>
        <FormError message={error} />
        <DialogFooter>
          <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
            <X aria-hidden="true" />
            Cancelar
          </Button>
          <Button type="button" variant="destructive" disabled={busy} onClick={() => void submit()}>
            <RotateCcw aria-hidden="true" />
            {busy ? "Estornando…" : "Estornar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
