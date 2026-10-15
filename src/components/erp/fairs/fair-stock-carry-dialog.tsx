import { CheckCheck, PackageCheck, X } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { FormError } from "@/components/shared/admin/auth-shell";
import { NumberField } from "@/components/shared/admin/form-fields";
import { Button } from "@/components/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/shared/ui/dialog";
import { carryFairStock } from "@/lib/erp/fairs/fairs.functions";
import type { PackingItem } from "@/lib/erp/fairs/types";

import { parseQty, qty } from "./fair-stock-shared";

/** Confirms how much of each reserved item was really taken to the stand. */
export function FairStockCarryDialog({
  fairId,
  items,
  open,
  onOpenChange,
  busy,
  onDone,
}: {
  fairId: string;
  /** The reserved items not confirmed yet. */
  items: PackingItem[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  busy: boolean;
  onDone: () => Promise<unknown>;
}) {
  const [carry, setCarry] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(() => crypto.randomUUID());
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setCarry(
        Object.fromEntries(items.map((item) => [item.id, String(item.atFair || item.planned)])),
      );
      setAttempt(crypto.randomUUID());
      setError(null);
    }
    // The values start when the dialog opens, not each time the list is refreshed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  async function confirm() {
    setError(null);
    const lines = items.map((item) => ({
      itemId: item.id,
      quantity: parseQty(carry[item.id] ?? ""),
    }));
    if (lines.some((line) => !(line.quantity >= 0))) {
      setError("Indique uma quantidade válida em cada linha.");
      return;
    }
    setSaving(true);
    const result = await carryFairStock({
      data: { fairId, items: lines, idempotencyKey: attempt },
    });
    setSaving(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    toast.success("Quantidades levadas confirmadas.");
    onOpenChange(false);
    await onDone();
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && !saving && onOpenChange(next)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <PackageCheck className="size-5 text-muted-foreground" aria-hidden="true" />
            Quantidades levadas
          </DialogTitle>
          <DialogDescription>
            Menos do que o reservado liberta a diferença; mais reserva o adicional (se houver
            estoque). Só se confirma uma vez por artigo.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          {items.map((item) => (
            <div
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-2 text-sm"
            >
              <span>
                {item.name} (reservado {qty(item.atFair)})
              </span>
              <NumberField
                id={`carry-${item.id}`}
                ariaLabel={`Quantidade levada de ${item.name}`}
                className="h-8 pointer-coarse:h-11 w-24"
                value={carry[item.id] ?? ""}
                onValueChange={(value) => setCarry((current) => ({ ...current, [item.id]: value }))}
              />
            </div>
          ))}
          <FormError message={error} />
        </div>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={busy || saving}
            onClick={() => onOpenChange(false)}
          >
            <X aria-hidden="true" />
            Cancelar
          </Button>
          <Button type="button" disabled={busy} loading={saving} onClick={() => void confirm()}>
            <CheckCheck aria-hidden="true" />
            Confirmar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
