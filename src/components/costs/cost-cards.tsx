import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { Coins, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { FormError } from "@/components/admin/auth-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { listMaterials, refreshSaleCosts, setStockItemCost } from "@/lib/costs/costs.functions";
import { refreshSaleSchema, stockCostSchema } from "@/lib/costs/schemas";
import { centsToEurosInput, formatMoney, parseEurosToCents } from "@/lib/format";

/** Reference unit cost of a material or packaging; each consumption keeps a copy of it. */
export function StockCostCard({ itemId }: { itemId: string }) {
  const queryClient = useQueryClient();
  const { data } = useQuery({ queryKey: ["materials"], queryFn: () => listMaterials() });
  const current = data?.ok
    ? (data.materials.find((item) => item.id === itemId)?.costCents ?? null)
    : null;

  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => setValue(centsToEurosInput(current)), [current]);

  async function save() {
    if (busy) return;
    setError(null);
    const cents = parseEurosToCents(value);
    const parsed = stockCostSchema.safeParse({
      itemId,
      costCents: cents === undefined ? Number.NaN : cents,
    });
    if (!parsed.success) {
      setError("Indique um valor válido ou deixe vazio para «por definir».");
      return;
    }
    setBusy(true);
    const result = await setStockItemCost({ data: parsed.data });
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    toast.success("Custo de referência salvo.");
    await queryClient.invalidateQueries({ queryKey: ["materials"] });
  }

  return (
    <section className="space-y-3 rounded-2xl border border-border bg-card p-5">
      <h2 className="flex items-center gap-2 font-display text-xl text-foreground">
<Coins className="size-5 text-muted-foreground" aria-hidden="true" />
Custo de referência
</h2>
      <p className="text-sm text-muted-foreground">
        Custo por unidade usado nos consumos. Alterá-lo não muda consumos anteriores.
        {current === null
          ? " Por definir: os consumos ficam com «custo por apurar»."
          : ` Atual: ${formatMoney(current)}.`}
      </p>
      <div className="flex flex-wrap items-end gap-2">
        <div className="space-y-1.5">
          <Label htmlFor="stock-cost">Custo por unidade (€)</Label>
          <Input
            id="stock-cost"
            inputMode="decimal"
            className="w-40"
            value={value}
            onChange={(event) => setValue(event.target.value)}
          />
        </div>
        <Button type="button" disabled={busy} onClick={() => void save()}>
          {busy ? "Salvando…" : "Salvar"}
        </Button>
      </div>
      <FormError message={error} />
    </section>
  );
}

/** Re-reads the cost accrued on the order into the sale; every change is kept as a revision. */
export function RefreshSaleCostsCard({ saleId }: { saleId: string }) {
  const router = useRouter();
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (busy) return;
    setError(null);
    const parsed = refreshSaleSchema.safeParse({ saleId, reason });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Indique o motivo.");
      return;
    }
    setBusy(true);
    const result = await refreshSaleCosts({ data: parsed.data });
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    toast.success(
      result.changed > 0
        ? `Custo revisto em ${result.changed} linha(s).`
        : "O custo já estava atualizado.",
    );
    setReason("");
    await router.invalidate();
  }

  return (
    <div className="mt-4 space-y-2 border-t border-border pt-4">
      <Label htmlFor="refresh-reason">Revisar custo com o apuramento mais recente</Label>
      <Textarea
        id="refresh-reason"
        rows={2}
        maxLength={300}
        value={reason}
        onChange={(event) => setReason(event.target.value)}
      />
      <FormError message={error} />
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={busy}
        onClick={() => void submit()}
      >
        <RefreshCw aria-hidden="true" />
        {busy ? "Revisando…" : "Revisar custo"}
      </Button>
    </div>
  );
}
