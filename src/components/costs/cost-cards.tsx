import { useRouter } from "@tanstack/react-router";
import { RefreshCw } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { FormError } from "@/components/admin/auth-shell";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { refreshSaleCosts } from "@/lib/costs/costs.functions";
import { refreshSaleSchema } from "@/lib/costs/schemas";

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
