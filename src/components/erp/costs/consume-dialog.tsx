import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, PackageMinus } from "lucide-react";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/shared/ui/select";
import { consumeMaterial, listMaterials } from "@/lib/erp/costs/costs.functions";
import { consumeSchema } from "@/lib/erp/costs/schemas";
import { formatMoney } from "@/lib/shared/format";

/**
 * Takes a material or packaging from stock for an order line. The cost (when the person may see it)
 * is recorded once with the movement; whoever only has stock access just records the quantity.
 */
export function ConsumeMaterialDialog({
  open,
  onOpenChange,
  lines,
  showCost,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  lines: { id: string; label: string }[];
  showCost: boolean;
  onDone: () => void | Promise<void>;
}) {
  const [itemId, setItemId] = useState("");
  const [stockItemId, setStockItemId] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(() => crypto.randomUUID());

  const materials = useQuery({
    queryKey: ["materials"],
    queryFn: () => listMaterials(),
    enabled: open,
  });

  useEffect(() => {
    if (open) {
      setItemId(lines[0]?.id ?? "");
      setStockItemId("");
      setQuantity("1");
      setError(null);
      setAttempt(crypto.randomUUID());
    }
  }, [open, lines]);

  const list = materials.data?.ok ? materials.data.materials : [];
  const chosen = list.find((item) => item.id === stockItemId);

  async function submit() {
    if (busy) return;
    setError(null);
    const parsed = consumeSchema.safeParse({
      orderItemId: itemId,
      stockItemId,
      quantity: Number(quantity.replace(",", ".")),
      idempotencyKey: attempt,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Verifique os dados.");
      return;
    }
    setBusy(true);
    const result = await consumeMaterial({ data: parsed.data });
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    toast.success("Consumo registrado.");
    onOpenChange(false);
    await onDone();
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <PackageMinus className="size-5 text-muted-foreground" aria-hidden="true" />
            Consumir material
          </DialogTitle>
          <DialogDescription>
            Sai do estoque e fica associado à linha da encomenda. Repetir o pedido não consome duas
            vezes.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="consume-line">Linha</Label>
            <Select value={itemId} onValueChange={setItemId}>
              <SelectTrigger id="consume-line">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {lines.map((line) => (
                  <SelectItem key={line.id} value={line.id}>
                    {line.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="consume-material">Material ou embalagem</Label>
            <Select value={stockItemId} onValueChange={setStockItemId}>
              <SelectTrigger id="consume-material">
                <SelectValue placeholder="Escolher" />
              </SelectTrigger>
              <SelectContent>
                {list.map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {item.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="consume-qty">Quantidade</Label>
            <Input
              id="consume-qty"
              inputMode="decimal"
              value={quantity}
              onChange={(event) => setQuantity(event.target.value)}
            />
            {showCost && chosen ? (
              <p className="text-xs text-muted-foreground">
                {chosen.costCents === null
                  ? "Custo de referência por definir: o custo fica por apurar."
                  : `Custo de referência ${formatMoney(chosen.costCents)} por unidade.`}
              </p>
            ) : null}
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
            <ArrowLeft aria-hidden="true" />
            Voltar
          </Button>
          <Button type="button" disabled={busy} onClick={() => void submit()}>
            <PackageMinus aria-hidden="true" />
            {busy ? "Registrando…" : "Registrar consumo"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
