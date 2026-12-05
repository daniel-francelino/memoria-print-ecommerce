import { Plus, X } from "lucide-react";
import { Button } from "@/components/shared/ui/button";
import { MoneyField, SelectField, TextField } from "@/components/shared/admin/form-fields";
import { Checkbox } from "@/components/shared/ui/checkbox";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/shared/ui/tooltip";
import { paymentMethodLabels, PaymentMethod } from "@/lib/erp/payments/types";
import { centsText, newLine, linesTotal } from "@/lib/erp/payments/payment-lines";
import type { DraftLine } from "@/lib/erp/payments/payment-lines";

const MAX_LINES = 6;

export function PaymentLinesEditor({
  lines,
  onChange,
  toCollectCents,
  idPrefix,
  askTendered = true,
  allowEmpty = false,
}: {
  lines: DraftLine[];
  onChange: (lines: DraftLine[]) => void;
  toCollectCents: number;
  idPrefix: string;
  askTendered?: boolean;
  allowEmpty?: boolean;
}) {
  const update = (key: string, patch: Partial<DraftLine>) =>
    onChange(lines.map((line) => (line.key === key ? { ...line, ...patch } : line)));
  const total = linesTotal(lines);

  return (
    <div className="space-y-3">
      {lines.length < MAX_LINES ? (
        <div className="flex justify-end">
          <TooltipProvider delayDuration={150}>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  size="icon"
                  variant="outline"
                  aria-label="Dividir por outro meio"
                  onClick={() => {
                    const left = Math.max(toCollectCents - total, 0);
                    onChange([...lines, newLine(left > 0 ? centsText(left) : "")]);
                  }}
                >
                  <Plus aria-hidden="true" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Dividir por outro meio</TooltipContent>
            </Tooltip>
          </TooltipProvider>
        </div>
      ) : null}

      {lines.map((line, index) => {
        return (
          <div key={line.key} className="relative space-y-3 rounded-xl border border-border p-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <SelectField
                id={`${idPrefix}-method-${line.key}`}
                label="Meio"
                value={line.method}
                onValueChange={(value) => update(line.key, { method: value as PaymentMethod })}
                options={(Object.keys(paymentMethodLabels) as PaymentMethod[]).map((key) => ({
                  value: key,
                  label: paymentMethodLabels[key],
                }))}
              />
              <MoneyField
                id={`${idPrefix}-amount-${line.key}`}
                label="Valor "
                value={line.amount}
                onValueChange={(value) => update(line.key, { amount: value })}
              />
            </div>

            {line.method === PaymentMethod.Cash ? (
              askTendered ? (
                <MoneyField
                  id={`${idPrefix}-tendered-${line.key}`}
                  label="Valor entregue (€, opcional)"
                  value={line.tendered}
                  onValueChange={(value) => update(line.key, { tendered: value })}
                />
              ) : null
            ) : (
              <div className="space-y-2">
                <TextField
                  id={`${idPrefix}-ref-${line.key}`}
                  label="Refer?ncia "
                  maxLength={120}
                  value={line.reference}
                  onValueChange={(value) => update(line.key, { reference: value })}
                />
                <label className="flex items-center gap-2 text-sm text-foreground">
                  <Checkbox
                    checked={line.verified}
                    onCheckedChange={(checked) => update(line.key, { verified: checked === true })}
                  />
                  Verifiquei que o valor foi recebido
                </label>
              </div>
            )}

            {lines.length > 1 || allowEmpty ? (
              <button
                type="button"
                aria-label={`Remover pagamento ${index + 1}`}
                title="Remover este meio de pagamento"
                onClick={() => onChange(lines.filter((item) => item.key !== line.key))}
                className="absolute right-1.5 top-1.5 flex size-6 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
