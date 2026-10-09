import { useRouter } from "@tanstack/react-router";
import { ArrowLeft, Ban, Undo2, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { FormError } from "@/components/admin/auth-shell";
import { RecordActions } from "@/components/admin/record-actions";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { can } from "@/lib/auth/actions";
import { useAuth } from "@/lib/auth/use-auth";
import { returnSchema, voidSaleSchema } from "@/lib/sales/schemas";
import { registerSaleReturn, voidSale } from "@/lib/sales/sales.functions";
import type { SaleDetail } from "@/lib/sales/types";
import { SaleStatus } from "@/lib/sales/types";

/** Header buttons of a confirmed sale: register a return, and void it (both ask for a reason). */
export function SaleStatusActions({ sale }: { sale: SaleDetail }) {
  const auth = useAuth();
  const router = useRouter();
  const [returning, setReturning] = useState(false);
  const [voiding, setVoiding] = useState(false);
  const [reason, setReason] = useState("");
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [restock, setRestock] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(() => crypto.randomUUID());

  const returnable = sale.items.filter((item) => item.quantity - item.returned > 0);
  const canVoid = sale.status === SaleStatus.Confirmed && can(auth, "sales.void");

  async function submitReturn() {
    if (busy) return;
    setError(null);
    const items = returnable
      .map((item) => ({ itemId: item.id, quantity: Number(quantities[item.id] ?? 0) }))
      .filter((item) => item.quantity > 0);
    const parsed = returnSchema.safeParse({
      saleId: sale.id,
      items,
      reason,
      restock,
      idempotencyKey: attempt,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Verifique os dados.");
      return;
    }
    setBusy(true);
    const result = await registerSaleReturn({ data: parsed.data });
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    toast.success("Devolução registada.");
    setReturning(false);
    setAttempt(crypto.randomUUID());
    await router.invalidate();
  }

  async function submitVoid() {
    if (busy) return;
    setError(null);
    const parsed = voidSaleSchema.safeParse({ id: sale.id, reason });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Indique o motivo.");
      return;
    }
    setBusy(true);
    const result = await voidSale({ data: parsed.data });
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    toast.success("Venda anulada.");
    setVoiding(false);
    await router.invalidate();
  }

  return (
    <>
      <RecordActions
        busy={busy}
        actions={[
          {
            label: "Registar devolução",
            icon: Undo2,
            show: canVoid && returnable.length > 0,
            run: () => {
              setReason("");
              setQuantities({});
              setRestock(false);
              setError(null);
              setReturning(true);
              return Promise.resolve(true);
            },
          },
          {
            label: "Anular venda",
            icon: Ban,
            show: canVoid,
            run: () => {
              setReason("");
              setError(null);
              setVoiding(true);
              return Promise.resolve(true);
            },
          },
        ]}
      />

      <Dialog open={returning} onOpenChange={(next) => !busy && setReturning(next)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Devolução em {sale.number}</DialogTitle>
            <DialogDescription>
              A devolução reduz o valor devido. Só volta ao stock o que for recebido fisicamente e
              puder ser vendido de novo.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            {returnable.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 text-sm"
              >
                <span>
                  {item.description} (devolvíveis: {item.quantity - item.returned})
                </span>
                <Input
                  aria-label={`Quantidade a devolver de ${item.description}`}
                  className="h-8 pointer-coarse:h-11 w-20"
                  inputMode="numeric"
                  value={quantities[item.id] ?? ""}
                  onChange={(event) =>
                    setQuantities((current) => ({ ...current, [item.id]: event.target.value }))
                  }
                />
              </div>
            ))}
            <div className="space-y-1.5">
              <Label htmlFor="return-reason">Motivo</Label>
              <Textarea
                id="return-reason"
                rows={2}
                maxLength={300}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
            </div>
            {can(auth, "stock.adjust") ? (
              <label className="flex items-center gap-2 text-sm text-foreground">
                <Checkbox
                  checked={restock}
                  onCheckedChange={(checked) => setRestock(checked === true)}
                />
                Recebi os artigos e podem voltar ao stock
              </label>
            ) : null}
            <FormError message={error} />
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => setReturning(false)}
            >
              <X aria-hidden="true" />
              Cancelar
            </Button>
            <Button type="button" disabled={busy} onClick={() => void submitReturn()}>
              <Undo2 aria-hidden="true" />
              {busy ? "A registar…" : "Registar devolução"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={voiding} onOpenChange={(next) => !busy && setVoiding(next)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Anular {sale.number}</DialogTitle>
            <DialogDescription>
              O registo fica preservado. O dinheiro já recebido continua registado e passa a «por
              devolver». O stock não é reposto: se os artigos voltarem, registe uma devolução.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="void-reason">Motivo</Label>
            <Textarea
              id="void-reason"
              rows={3}
              maxLength={300}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </div>
          <FormError message={error} />
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => setVoiding(false)}
            >
              <ArrowLeft aria-hidden="true" />
              Voltar
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={busy}
              onClick={() => void submitVoid()}
            >
              <Ban aria-hidden="true" />
              {busy ? "A anular…" : "Anular venda"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
