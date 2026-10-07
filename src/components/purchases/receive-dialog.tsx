import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";

import { FormError } from "@/components/admin/auth-shell";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DatePickerField } from "@/components/ui/date-picker-field";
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
import { centsToEurosInput, parseEurosToCents } from "@/lib/format";
import { receivePurchase } from "@/lib/purchases/purchases.functions";
import { receivePurchaseSchema } from "@/lib/purchases/schemas";
import type { PurchaseDetail } from "@/lib/purchases/types";
import { todayLisbon } from "@/lib/reports/dates";

const decimal = (text: string) => Number(text.trim().replace(",", "."));
const openOf = (line: PurchaseDetail["lines"][number]) =>
  Math.max(line.quantity - line.cancelled - line.received, 0);

/**
 * What arrived: one quantity per line still to arrive (the whole remainder by default), the real
 * price when it differs, and the date. A counted item goes into the stock, once.
 */
export function ReceiveDialog({
  purchase,
  open,
  onOpenChange,
}: {
  purchase: PurchaseDetail;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const pending = purchase.lines.filter((line) => openOf(line) > 0);
  const [receivedOn, setReceivedOn] = useState(todayLisbon());
  const [note, setNote] = useState("");
  const [allowOver, setAllowOver] = useState(false);
  const [quantities, setQuantities] = useState<Record<string, string>>(() =>
    Object.fromEntries(pending.map((line) => [line.id, String(openOf(line)).replace(".", ",")])),
  );
  const [prices, setPrices] = useState<Record<string, string>>(() =>
    Object.fromEntries(pending.map((line) => [line.id, centsToEurosInput(line.unitPriceCents)])),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(() => crypto.randomUUID());

  const over = pending.some((line) => {
    const qty = decimal(quantities[line.id] ?? "0");
    return Number.isFinite(qty) && qty > openOf(line);
  });

  async function submit() {
    if (busy) return;
    setError(null);
    const lines = pending
      .map((line) => ({
        lineId: line.id,
        quantity: decimal(quantities[line.id] ?? "0"),
        unitPriceCents:
          (prices[line.id] ?? "").trim() === ""
            ? null
            : (parseEurosToCents(prices[line.id] ?? "") ?? Number.NaN),
      }))
      .filter((line) => line.quantity !== 0);
    const parsed = receivePurchaseSchema.safeParse({
      id: purchase.id,
      receivedOn,
      note,
      lines,
      allowOver,
      idempotencyKey: attempt,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Verifique os valores.");
      return;
    }
    setBusy(true);
    const result = await receivePurchase({ data: parsed.data });
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    toast.success("Receção registada.");
    setAttempt(crypto.randomUUID());
    onOpenChange(false);
    await router.invalidate();
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Registar o que chegou</DialogTitle>
          <DialogDescription>
            Indique a quantidade recebida de cada linha. O que for item de stock com contagem entra
            no stock; deixe a 0 o que ainda não chegou.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <DatePickerField
            id="receipt-date"
            label="Data de receção"
            required
            value={receivedOn}
            onChange={setReceivedOn}
          />

          <ul className="space-y-3">
            {pending.map((line) => (
              <li
                key={line.id}
                className="grid gap-3 rounded-xl border border-border bg-background p-3 sm:grid-cols-[1fr_8rem_8rem]"
              >
                <div className="text-sm">
                  <p className="font-medium text-foreground">{line.description}</p>
                  <p className="text-xs text-muted-foreground">
                    Faltam {String(openOf(line)).replace(".", ",")} {line.unitLabel}
                    {line.tracked && line.unitFactor !== 1
                      ? ` · cada um vale ${line.unitFactor} no stock`
                      : ""}
                    {line.stockItemId && !line.tracked ? " · sem contagem de stock" : ""}
                  </p>
                </div>
                <div className="space-y-1">
                  <Label htmlFor={`rq-${line.id}`} className="text-xs">
                    Chegou ({line.unitLabel})
                  </Label>
                  <Input
                    id={`rq-${line.id}`}
                    inputMode="decimal"
                    value={quantities[line.id] ?? ""}
                    disabled={busy}
                    onChange={(event) =>
                      setQuantities((current) => ({ ...current, [line.id]: event.target.value }))
                    }
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor={`rp-${line.id}`} className="text-xs">
                    Preço unit. (€)
                  </Label>
                  <Input
                    id={`rp-${line.id}`}
                    inputMode="decimal"
                    value={prices[line.id] ?? ""}
                    disabled={busy}
                    onChange={(event) =>
                      setPrices((current) => ({ ...current, [line.id]: event.target.value }))
                    }
                  />
                </div>
              </li>
            ))}
          </ul>

          {over ? (
            <label className="flex items-start gap-2 rounded-xl border border-amarelo/50 bg-amarelo/10 p-3 text-sm text-foreground">
              <Checkbox
                checked={allowOver}
                onCheckedChange={(checked) => setAllowOver(checked === true)}
              />
              Chegou mais do que foi pedido: confirmo a receção a mais.
            </label>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="receipt-note">Nota</Label>
            <Input
              id="receipt-note"
              value={note}
              maxLength={300}
              disabled={busy}
              onChange={(event) => setNote(event.target.value)}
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
            Cancelar
          </Button>
          <Button type="button" disabled={busy} onClick={() => void submit()}>
            {busy ? "A registar…" : "Confirmar receção"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
