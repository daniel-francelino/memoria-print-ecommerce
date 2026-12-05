import { useQueryClient } from "@tanstack/react-query";
import { PackagePlus } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { FormError } from "@/components/shared/admin/auth-shell";
import { Input } from "@/components/shared/ui/input";
import { Label } from "@/components/shared/ui/label";
import { reinforceFairStock } from "@/lib/erp/fairs/fairs.functions";
import type { PosVariant } from "@/lib/pdv/sell/types";
import { FormDialog } from "@/components/shared/admin/form-dialog";
import { QueryKey } from "@/lib/shared/query-keys";

export function PosReinforceDialog({
  fairId,
  variant,
  onClose,
}: {
  fairId: string | null;
  variant: PosVariant | null;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [quantity, setQuantity] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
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
    await queryClient.invalidateQueries({ queryKey: [QueryKey.PosVariants] });
    await queryClient.invalidateQueries({ queryKey: [QueryKey.PosMenu] });
  }

  return (
    <FormDialog
      open={variant !== null}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      icon={PackagePlus}
      title="Reforçar a banca"
      description={
        <>
          {variant
            ? `${variant.productName} · ${variant.label}: acrescenta unidades à banca desta feira (sai do estoque livre).`
            : ""}
        </>
      }
      size="max-w-md"
      busy={busy}
      submitLabel="Reforçar"
      submitIcon={PackagePlus}
      onSubmit={() => void save()}
    >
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
    </FormDialog>
  );
}
