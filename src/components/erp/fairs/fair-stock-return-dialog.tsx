import { Undo2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { FormError } from "@/components/shared/admin/auth-shell";
import { NumberField, TextAreaField } from "@/components/shared/admin/form-fields";
import { Button } from "@/components/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/shared/ui/dialog";
import { returnFairStock } from "@/lib/erp/fairs/fairs.functions";
import type { PackingItem } from "@/lib/erp/fairs/types";

import { parseQty, qty } from "./fair-stock-shared";
import { FormDialog } from "@/components/shared/admin/form-dialog";

type Entry = { returned: string; lost: string };

/** Registers what comes back from the stand and what was lost or damaged. */
export function FairStockReturnDialog({
  fairId,
  items,
  open,
  onOpenChange,
  busy,
  onDone,
}: {
  fairId: string;
  /** The items still at the stand. */
  items: PackingItem[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  busy: boolean;
  onDone: () => Promise<unknown>;
}) {
  const [entries, setEntries] = useState<Record<string, Entry>>({});
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(() => crypto.randomUUID());
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setEntries(Object.fromEntries(items.map((item) => [item.id, { returned: "", lost: "" }])));
      setNote("");
      setError(null);
      setAttempt(crypto.randomUUID());
    }
    // The values start when the dialog opens, not each time the list is refreshed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const setEntry = (id: string, patch: Partial<Entry>) =>
    setEntries((current) => ({
      ...current,
      [id]: { returned: "", lost: "", ...current[id], ...patch },
    }));

  async function register() {
    setError(null);
    const lines = items
      .map((item) => ({
        itemId: item.id,
        returned: parseQty(entries[item.id]?.returned || "0"),
        lost: parseQty(entries[item.id]?.lost || "0"),
      }))
      .filter((line) => line.returned > 0 || line.lost > 0);
    if (
      lines.length === 0 ||
      lines.some((line) => Number.isNaN(line.returned) || Number.isNaN(line.lost))
    ) {
      setError("Indique pelo menos uma quantidade válida.");
      return;
    }
    setSaving(true);
    const result = await returnFairStock({
      data: { fairId, items: lines, ...(note.trim() ? { note } : {}), idempotencyKey: attempt },
    });
    setSaving(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    toast.success("Regresso registrado.");
    onOpenChange(false);
    await onDone();
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onOpenChange(false);
      }}
      icon={Undo2}
      title="Regresso e perdas"
      description="O regresso à loja liberta a reserva (sem nova entrada). Perdas e danos saem do estoque e consomem a reserva."
      size="max-h-[90vh] overflow-y-auto"
      busy={saving}
      submitLabel="Registrar"
      submitIcon={Undo2}
      submitDisabled={busy}
      cancelIcon={X}
      cancelLabel="Cancelar"
      onSubmit={() => void register()}
    >
      <div className="space-y-2">
        {items.map((item) => (
          <div key={item.id} className="grid grid-cols-[1fr_5rem_5rem] items-center gap-2 text-sm">
            <span>
              {item.name} (na banca {qty(item.atFair)})
            </span>
            <NumberField
              id={`return-${item.id}`}
              ariaLabel={`Regresso de ${item.name}`}
              placeholder="Regresso"
              value={entries[item.id]?.returned ?? ""}
              onValueChange={(value) => setEntry(item.id, { returned: value })}
            />
            <NumberField
              id={`loss-${item.id}`}
              ariaLabel={`Perdas de ${item.name}`}
              placeholder="Perdas"
              value={entries[item.id]?.lost ?? ""}
              onValueChange={(value) => setEntry(item.id, { lost: value })}
            />
          </div>
        ))}
        <TextAreaField
          id="ret-note"
          label="Nota (danos, diferenças…)"
          rows={2}
          maxLength={300}
          value={note}
          onValueChange={setNote}
        />
        <FormError message={error} />
      </div>
    </FormDialog>
  );
}
