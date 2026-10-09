import { useState } from "react";

import {
  linesTotal,
  lineFromChoice,
  type EditorLine,
} from "@/components/orders/order-editor-lines";
import { OrderLineCard, type LinePermissions } from "@/components/orders/order-line-card";
import { VariantPicker } from "@/components/orders/variant-picker";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/format";

/** The articles of the order, the button to add more and the agreed total. */
export function OrderLinesSection({
  lines,
  onChange,
  permissions,
  error,
  disabled,
}: {
  lines: EditorLine[];
  onChange: (lines: EditorLine[]) => void;
  permissions: LinePermissions;
  error?: string | undefined;
  disabled: boolean;
}) {
  const [picking, setPicking] = useState(false);

  return (
    <fieldset disabled={disabled} className="space-y-3">
      <legend className="font-display text-xl text-foreground">Linhas</legend>

      {lines.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">
          Ainda não há linhas. Acrescente os artigos pedidos.
        </p>
      ) : (
        <ul className="space-y-3">
          {lines.map((line) => (
            <OrderLineCard
              key={line.key}
              line={line}
              permissions={permissions}
              error={error}
              onChange={(patch) =>
                onChange(
                  lines.map((item) => (item.key === line.key ? { ...item, ...patch } : item)),
                )
              }
              onRemove={() => onChange(lines.filter((item) => item.key !== line.key))}
            />
          ))}
        </ul>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button type="button" variant="outline" onClick={() => setPicking(true)}>
          Adicionar artigo
        </Button>
        <p className="text-sm text-foreground" aria-live="polite">
          Total do acordo: <strong>{formatMoney(linesTotal(lines))}</strong>
        </p>
      </div>

      <VariantPicker
        open={picking}
        onOpenChange={setPicking}
        onPick={(choice) => onChange([...lines, lineFromChoice(choice)])}
        inOrder={lines.reduce<Record<string, number>>((sum, line) => {
          sum[line.variantId] = (sum[line.variantId] ?? 0) + (Number(line.quantity) || 0);
          return sum;
        }, {})}
      />
    </fieldset>
  );
}
