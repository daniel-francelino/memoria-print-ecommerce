import { PackagePlus, Plus, X } from "lucide-react";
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
import { reinforceFairStock } from "@/lib/erp/fairs/fairs.functions";
import type { PackingItem } from "@/lib/erp/fairs/types";

import { parseQty } from "./fair-stock-shared";

/** Takes more of an item already carried to the stand. */
export function FairStockReinforceDialog({
  fairId,
  item,
  onClose,
  busy,
  onDone,
}: {
  fairId: string;
  /** The item to reinforce; `null` keeps the dialog closed. */
  item: PackingItem | null;
  onClose: () => void;
  busy: boolean;
  onDone: () => Promise<unknown>;
}) {
  const [amount, setAmount] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(() => crypto.randomUUID());
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (item) {
      setAmount("");
      setError(null);
      setAttempt(crypto.randomUUID());
    }
  }, [item]);

  async function register() {
    setError(null);
    const value = parseQty(amount);
    if (!item || !(value > 0)) {
      setError("Indique uma quantidade superior a zero.");
      return;
    }
    setSaving(true);
    const result = await reinforceFairStock({
      data: { fairId, packId: item.id, quantity: value, idempotencyKey: attempt },
    });
    setSaving(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    toast.success("Reforço registrado.");
    onClose();
    await onDone();
  }

  return (
    <Dialog open={item !== null} onOpenChange={(next) => !busy && !saving && !next && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <PackagePlus className="size-5 text-muted-foreground" aria-hidden="true" />
            Reforço de estoque
          </DialogTitle>
          <DialogDescription>
            {item?.name}: quantidade adicional levada para a banca (precisa de estoque livre).
          </DialogDescription>
        </DialogHeader>
        <NumberField
          id="reinforce-qty"
          label="Quantidade"
          value={amount}
          onValueChange={setAmount}
        />
        <FormError message={error} />
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            <X aria-hidden="true" />
            Cancelar
          </Button>
          <Button type="button" disabled={busy} loading={saving} onClick={() => void register()}>
            <Plus aria-hidden="true" />
            Registrar reforço
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
