import { PackagePlus, Plus, ShoppingBag } from "lucide-react";
import { useState } from "react";

import { EmptyState } from "@/components/shared/admin/empty-state";
import {
  linesTotal,
  lineFromChoice,
  type EditorLine,
} from "@/components/erp/orders/order-editor-lines";
import { OrderLineCard, type LinePermissions } from "@/components/erp/orders/order-line-card";
import { VariantPicker } from "@/components/erp/orders/variant-picker";
import { Button } from "@/components/shared/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/shared/ui/tooltip";
import { formatMoney } from "@/lib/shared/format";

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
      <legend className="sr-only">Linhas</legend>
      <div className="flex items-center justify-between gap-2">
        <h2
          className="flex items-center gap-2 font-display text-xl text-foreground"
          aria-hidden="true"
        >
          <ShoppingBag className="size-5 text-argila" />
          Linhas
        </h2>
        <TooltipProvider delayDuration={150}>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                size="icon"
                variant="outline"
                aria-label="Adicionar artigo"
                onClick={() => setPicking(true)}
              >
                <Plus aria-hidden="true" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Adicionar artigo</TooltipContent>
          </Tooltip>
        </TooltipProvider>
      </div>

      {lines.length === 0 ? (
        <EmptyState
          icon={PackagePlus}
          title="Nenhum artigo na encomenda"
          description="Escolha o que o cliente pediu. Dá para pesquisar por nome ou SKU e filtrar por categoria, coleção e opções."
          action={
            <Button type="button" onClick={() => setPicking(true)}>
              <Plus aria-hidden="true" />
              Adicionar artigo
            </Button>
          }
        />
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

      {lines.length > 0 ? (
        <div className="flex justify-end">
          <p className="text-sm text-foreground" aria-live="polite">
            Total do acordo: <strong>{formatMoney(linesTotal(lines))}</strong>
          </p>
        </div>
      ) : null}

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
