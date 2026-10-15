import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ClipboardCheck, ClipboardList } from "lucide-react";
import { useState } from "react";

import { FormError } from "@/components/shared/admin/auth-shell";
import { CustomerPicker, type PickedCustomer } from "@/components/erp/customers/customer-picker";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/shared/ui/select";
import { Textarea } from "@/components/shared/ui/textarea";
import { can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { formatMoney, parseEurosToCents } from "@/lib/shared/format";
import { listAssignees } from "@/lib/erp/orders/orders.functions";
import { createPosOrder } from "@/lib/pdv/sell/pos.functions";
import { posOrderSchema } from "@/lib/pdv/sell/schemas";
import type { PosSession } from "@/lib/pdv/sell/types";
import { Offer } from "@/lib/erp/catalog/types";

export type OrderCartLine = {
  id: string;
  label: string;
  quantity: number;
  priceCents: number;
  price: string;
  offer: Offer;
};

/** The cart-level discount spread over the lines, to the cent (the same rule as direct sales). */
function spreadDiscount(lines: { gross: number }[], discount: number) {
  const subtotal = lines.reduce((sum, line) => sum + line.gross, 0);
  if (discount <= 0 || subtotal <= 0) return lines.map(() => 0);
  const shares = lines.map((line) => Math.floor((discount * line.gross) / subtotal));
  let residual = discount - shares.reduce((sum, share) => sum + share, 0);
  return shares.map((share, index) => {
    const room = (lines[index]?.gross ?? 0) - share;
    if (residual > 0 && room > 0) {
      residual -= 1;
      return share + 1;
    }
    return share;
  });
}

/**
 * Order from the cart: customer, promised date, who is responsible and, if the customer pays something now,
 * the deposit. Nothing leaves the stock: stock lines are only reserved by the confirmation.
 */
export function PosOrderDialog({
  session,
  lines,
  discountCents,
  customer: initialCustomer,
  open,
  onClose,
  onCreated,
}: {
  session: PosSession;
  lines: OrderCartLine[];
  discountCents: number;
  customer: PickedCustomer | null;
  open: boolean;
  onClose: () => void;
  onCreated: (orderId: string) => void;
}) {
  const auth = useAuth();
  const canPrice = can(auth, "prices.update");
  const canPay = can(auth, "payments.register");

  const [customer, setCustomer] = useState<PickedCustomer | null>(initialCustomer);
  const [dueDate, setDueDate] = useState("");
  const [responsibleId, setResponsibleId] = useState(auth.user?.id ?? "");
  const [delivery, setDelivery] = useState<"pickup" | "shipping">("pickup");
  const [terms, setTerms] = useState<"on_delivery" | "deferred">("on_delivery");
  const [notes, setNotes] = useState("");
  const [briefings, setBriefings] = useState<Record<string, string>>({});
  const [deposit, setDeposit] = useState<DraftLine[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(() => crypto.randomUUID());

  // The customer picked in the cart is the starting point each time the dialog opens.
  const [wasOpen, setWasOpen] = useState(false);
  if (open && !wasOpen) {
    setWasOpen(true);
    setCustomer(initialCustomer);
    setError(null);
  }
  if (!open && wasOpen) setWasOpen(false);

  const { data: assignees } = useQuery({
    queryKey: ["pos-assignees"],
    queryFn: () => listAssignees(),
    enabled: open,
    staleTime: 5 * 60_000,
  });

  const gross = lines.map((line) => {
    const price = parseEurosToCents(line.price);
    return line.quantity * (typeof price === "number" ? price : line.priceCents);
  });
  const subtotal = gross.reduce((sum, value) => sum + value, 0);
  const total = Math.max(subtotal - discountCents, 0);
  const received = linesTotal(deposit);

  async function submit() {
    if (busy) return;
    setError(null);
    if (needsVerification(deposit)) {
      setError("Confirme que recebeu o valor do sinal (exceto dinheiro).");
      return;
    }
    if (received > total) {
      setError("O sinal não pode ultrapassar o total da encomenda.");
      return;
    }

    const shares = spreadDiscount(
      gross.map((value) => ({ gross: value })),
      discountCents,
    );
    const parsed = posOrderSchema.safeParse({
      sessionId: session.id,
      customerId: customer?.id,
      dueDate,
      responsibleId,
      deliveryMethod: delivery,
      paymentTerms: terms,
      ...(notes.trim() ? { notes: notes.trim() } : {}),
      items: lines.map((line, index) => {
        const price = parseEurosToCents(line.price);
        const text = briefings[line.id]?.trim();
        return {
          variantId: line.id,
          quantity: line.quantity,
          ...(canPrice && price !== line.priceCents ? { unitPriceCents: price ?? Number.NaN } : {}),
          ...((shares[index] ?? 0) > 0 ? { discountCents: shares[index] } : {}),
          ...(text ? { briefing: text } : {}),
        };
      }),
      payments: toPayloadLines(deposit),
      idempotencyKey: attempt,
    });
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      setError(
        issue?.path[0] === "customerId"
          ? "Escolha o cliente: a encomenda precisa de ficar associada a alguém."
          : (issue?.message ?? "Verifique os dados da encomenda."),
      );
      return;
    }

    setBusy(true);
    let result: Awaited<ReturnType<typeof createPosOrder>>;
    try {
      result = await createPosOrder({ data: parsed.data });
    } catch {
      setBusy(false);
      // The same key is kept: repeating returns the order if it did go through.
      setError("Encomenda não criada: não foi possível falar com o servidor. Tente de novo.");
      return;
    }
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setAttempt(crypto.randomUUID());
    setDeposit([]);
    setNotes("");
    setBriefings({});
    setDueDate("");
    onCreated(result.id);
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && !next && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-display text-xl">
            <ClipboardList className="size-5 text-muted-foreground" aria-hidden="true" />
            Criar encomenda
          </DialogTitle>
          <DialogDescription>
            A encomenda fica confirmada e o estoque dos artigos em armazém fica reservado. Nada sai
            do estoque agora.
          </DialogDescription>
        </DialogHeader>

        <ul className="space-y-1 rounded-xl border border-border p-3 text-sm">
          {lines.map((line) => (
            <li key={line.id} className="flex justify-between gap-3">
              <span>
                {line.quantity}× {line.label}
              </span>
              <span className="shrink-0">{line.offer === Offer.Custom ? "Personalizado" : ""}</span>
            </li>
          ))}
          <li className="flex justify-between border-t border-border pt-1 font-medium">
            <span>Total</span>
            <span>{formatMoney(total)}</span>
          </li>
        </ul>

        <CustomerPicker value={customer} onChange={setCustomer} disabled={busy} />

        <DatePickerField
          id="pos-order-due"
          label="Prazo prometido"
          value={dueDate}
          onChange={setDueDate}
          disabled={busy}
          required
        />

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="pos-order-responsible">Responsável</Label>
            <Select value={responsibleId} onValueChange={setResponsibleId}>
              <SelectTrigger id="pos-order-responsible">
                <SelectValue placeholder="Escolher" />
              </SelectTrigger>
              <SelectContent>
                {assignees?.ok
                  ? assignees.assignees.map((person) => (
                      <SelectItem key={person.id} value={person.id}>
                        {person.name}
                      </SelectItem>
                    ))
                  : null}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pos-order-delivery">Entrega</Label>
            <Select
              value={delivery}
              onValueChange={(value) => setDelivery(value as "pickup" | "shipping")}
            >
              <SelectTrigger id="pos-order-delivery">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="pickup">Levantamento</SelectItem>
                <SelectItem value="shipping">Envio</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="pos-order-terms">Pagamento do resto</Label>
          <Select
            value={terms}
            onValueChange={(value) => setTerms(value as "on_delivery" | "deferred")}
          >
            <SelectTrigger id="pos-order-terms">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="on_delivery">Na entrega</SelectItem>
              <SelectItem value="deferred">Diferido</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {lines
          .filter((line) => line.offer === Offer.Custom)
          .map((line) => (
            <div key={line.id} className="space-y-1.5">
              <Label htmlFor={`pos-briefing-${line.id}`}>Briefing: {line.label}</Label>
              <Textarea
                id={`pos-briefing-${line.id}`}
                rows={2}
                maxLength={2000}
                placeholder="O que o cliente pediu"
                value={briefings[line.id] ?? ""}
                onChange={(event) =>
                  setBriefings((current) => ({ ...current, [line.id]: event.target.value }))
                }
              />
            </div>
          ))}

        <div className="space-y-1.5">
          <Label htmlFor="pos-order-notes">Notas </Label>
          <Textarea
            id="pos-order-notes"
            rows={2}
            maxLength={2000}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
          />
        </div>

        {canPay ? (
          deposit.length === 0 ? (
            <Button
              type="button"
              variant="outline"
              onClick={() => setDeposit([newLine(centsText(Math.round(total / 2)))])}
            >
              Receber sinal agora
            </Button>
          ) : (
            <div className="space-y-2">
              <p className="text-sm font-medium text-foreground">Sinal recebido agora</p>
              <PaymentLinesEditor
                lines={deposit}
                onChange={setDeposit}
                toCollectCents={total}
                idPrefix="pos-deposit"
              />
              <Button type="button" variant="ghost" size="sm" onClick={() => setDeposit([])}>
                Sem sinal
              </Button>
            </div>
          )
        ) : null}

        <FormError message={error} />

        <DialogFooter>
          <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
            <ArrowLeft aria-hidden="true" /> Voltar{" "}
          </Button>
          <Button type="button" size="lg" disabled={busy} onClick={() => void submit()}>
            <ClipboardCheck aria-hidden="true" />
            {busy ? "Criando…" : "Criar encomenda"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
