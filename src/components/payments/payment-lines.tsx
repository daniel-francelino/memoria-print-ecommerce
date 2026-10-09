import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatMoney, parseEurosToCents } from "@/lib/format";
import { paymentMethodLabels, PaymentMethod } from "@/lib/payments/types";

export type DraftLine = {
  key: string;
  method: PaymentMethod;
  amount: string;
  tendered: string;
  verified: boolean;
  reference: string;
};

export const centsText = (cents: number) => (cents / 100).toFixed(2).replace(".", ",");

export const newLine = (amount = ""): DraftLine => ({
  key: crypto.randomUUID(),
  method: PaymentMethod.Cash,
  amount,
  tendered: "",
  verified: false,
  reference: "",
});

export const linesTotal = (lines: DraftLine[]) =>
  lines.reduce((sum, line) => {
    const cents = parseEurosToCents(line.amount);
    return sum + (typeof cents === "number" ? cents : 0);
  }, 0);

/** Lines as the server functions expect them (invalid amounts become NaN so zod rejects them). */
export const toPayloadLines = (lines: DraftLine[]) =>
  lines.map((line) => {
    const amount = parseEurosToCents(line.amount);
    const tendered = parseEurosToCents(line.tendered);
    return {
      method: line.method,
      amountCents: amount ?? Number.NaN,
      verified: line.verified,
      ...(line.method === PaymentMethod.Cash && typeof tendered === "number"
        ? { tenderedCents: tendered }
        : {}),
      ...(line.reference ? { reference: line.reference } : {}),
    };
  });

/** Non-cash receipts must be confirmed by whoever checked that the money arrived. */
export const needsVerification = (lines: DraftLine[]) =>
  lines.some((line) => line.method !== PaymentMethod.Cash && !line.verified);

/** Rows for splitting one payment between methods; cash can show the change. */
export function PaymentLinesEditor({
  lines,
  onChange,
  toCollectCents,
  idPrefix,
  askTendered = true,
}: {
  lines: DraftLine[];
  onChange: (lines: DraftLine[]) => void;
  toCollectCents: number;
  idPrefix: string;
  /** Cash lines ask for the amount handed over, to show the change. */
  askTendered?: boolean;
}) {
  const update = (key: string, patch: Partial<DraftLine>) =>
    onChange(lines.map((line) => (line.key === key ? { ...line, ...patch } : line)));
  const total = linesTotal(lines);

  return (
    <div className="space-y-3">
      {lines.map((line, index) => {
        const amount = parseEurosToCents(line.amount);
        const tendered = parseEurosToCents(line.tendered);
        const change =
          line.method === PaymentMethod.Cash &&
          typeof amount === "number" &&
          typeof tendered === "number" &&
          tendered > amount
            ? tendered - amount
            : 0;
        return (
          <div key={line.key} className="space-y-3 rounded-xl border border-border p-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor={`${idPrefix}-method-${line.key}`}>Meio</Label>
                <Select
                  value={line.method}
                  onValueChange={(value) => update(line.key, { method: value as PaymentMethod })}
                >
                  <SelectTrigger id={`${idPrefix}-method-${line.key}`}>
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
              <div className="space-y-1.5">
                <Label htmlFor={`${idPrefix}-amount-${line.key}`}>Valor (€)</Label>
                <Input
                  id={`${idPrefix}-amount-${line.key}`}
                  inputMode="decimal"
                  value={line.amount}
                  onChange={(event) => update(line.key, { amount: event.target.value })}
                />
              </div>
            </div>

            {line.method === PaymentMethod.Cash ? (
              askTendered ? (
                <div className="space-y-1.5">
                  <Label htmlFor={`${idPrefix}-tendered-${line.key}`}>
                    Valor entregue (€, opcional)
                  </Label>
                  <Input
                    id={`${idPrefix}-tendered-${line.key}`}
                    inputMode="decimal"
                    value={line.tendered}
                    onChange={(event) => update(line.key, { tendered: event.target.value })}
                  />
                  {change > 0 ? (
                    <p className="text-sm text-foreground" aria-live="polite">
                      Troco: <strong>{formatMoney(change)}</strong> (só{" "}
                      {formatMoney(amount as number)} fica registado)
                    </p>
                  ) : null}
                </div>
              ) : null
            ) : (
              <div className="space-y-2">
                <div className="space-y-1.5">
                  <Label htmlFor={`${idPrefix}-ref-${line.key}`}>Referência (opcional)</Label>
                  <Input
                    id={`${idPrefix}-ref-${line.key}`}
                    maxLength={120}
                    value={line.reference}
                    onChange={(event) => update(line.key, { reference: event.target.value })}
                  />
                </div>
                <label className="flex items-center gap-2 text-sm text-foreground">
                  <input
                    type="checkbox"
                    checked={line.verified}
                    onChange={(event) => update(line.key, { verified: event.target.checked })}
                  />
                  Verifiquei que o valor foi recebido
                </label>
              </div>
            )}

            {lines.length > 1 ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => onChange(lines.filter((item) => item.key !== line.key))}
              >
                Retirar pagamento {index + 1}
              </Button>
            ) : null}
          </div>
        );
      })}

      {lines.length < 6 ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            const left = Math.max(toCollectCents - total, 0);
            onChange([...lines, newLine(left > 0 ? centsText(left) : "")]);
          }}
        >
          Dividir por outro meio
        </Button>
      ) : null}
    </div>
  );
}
