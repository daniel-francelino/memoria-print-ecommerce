import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, PackagePlus } from "lucide-react";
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
import { reinforceFairStock } from "@/lib/erp/fairs/fairs.functions";
import type { PosVariant } from "@/lib/pdv/sell/types";

/** Adds units of a piece to the stand of the fair from the point of sale (they leave the free stock). */
export function PosReinforceDialog({
  fairId,
  variant,
  onClose,
}: {
  fairId: string | null;
  /** The piece to reinforce; `null` keeps the dialog closed. */
  variant: PosVariant | null;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [quantity, setQuantity] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Same key while retrying the same reinforcement: a lost answer never adds the units twice.
  const [key, setKey] = useState(() => crypto.randomUUID());

  useEffect(() => {
    if (variant) {
      setError(null);
      setQuantity("");
    }
  }, [variant]);

  async function save() {
    if (!variant?.packId || !fairId || busy) return;
    const units = Number(quantity.replace(",", "."));
    if (!Number.isInteger(units) || units < 1) {
      setError("Indique um número inteiro de unidades, por exemplo 5.");
      return;
    }
    setError(null);
    setBusy(true);
    let result: Awaited<ReturnType<typeof reinforceFairStock>>;
    try {
      result = await reinforceFairStock({
        data: { fairId, packId: variant.packId, quantity: units, idempotencyKey: key },
      });
    } catch {
      setError("Não foi possível falar com o servidor. Tente de novo.");
      return;
    } finally {
      setBusy(false);
    }
    if (!result.ok) {
      setError(result.message);
      return;
    }
    toast.success("Reforço registrado na banca.");
    setKey(crypto.randomUUID());
    setQuantity("");
    onClose();
    await queryClient.invalidateQueries({ queryKey: ["pos-variants"] });
    await queryClient.invalidateQueries({ queryKey: ["pos-menu"] });
  }

  return (
    <Dialog open={variant !== null} onOpenChange={(open) => !busy && !open && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 heading-card">
            <PackagePlus className="size-5 text-muted-foreground" aria-hidden="true" />
            Reforçar a banca
          </DialogTitle>
          <DialogDescription>
            {variant
              ? `${variant.productName} · ${variant.label}: acrescenta unidades à banca desta feira (sai do estoque livre).`
              : ""}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5">
          <Label htmlFor="pos-reinforce-qty">Unidades a acrescentar</Label>
          <Input
            id="pos-reinforce-qty"
            inputMode="numeric"
            value={quantity}
            onChange={(event) => setQuantity(event.target.value)}
          />
        </div>
        <FormError message={error} />
        <DialogFooter>
          <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
            <ArrowLeft aria-hidden="true" /> Voltar
          </Button>
          <Button type="button" loading={busy} onClick={() => void save()}>
            <PackagePlus aria-hidden="true" />
            Reforçar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
