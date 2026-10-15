import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Ban, Undo2, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { FormError } from "@/components/shared/admin/auth-shell";
import { ListSkeleton } from "@/components/shared/admin/skeletons";
import { Button } from "@/components/shared/ui/button";
import { Checkbox } from "@/components/shared/ui/checkbox";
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
import { Textarea } from "@/components/shared/ui/textarea";
import { can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { returnSchema, voidSaleSchema } from "@/lib/erp/sales/schemas";
import { getSale, registerSaleReturn, voidSale } from "@/lib/erp/sales/sales.functions";
import type { SaleItem } from "@/lib/erp/sales/types";

/** The sale a dialog works on: only its id and number are needed to open it. */
export type SaleRef = { id: string; number: string };

type DialogProps = {
  /** The sale to act on; `null` keeps the dialog closed. */
  sale: SaleRef | null;
  onClose: () => void;
  /** Runs after the server accepted the change (refresh the page or the list). */
  onDone: () => void | Promise<void>;
};

/** Return form of an open dialog; mounted only while the dialog is open, so it always starts empty. */
function ReturnForm({
  sale,
  items,
  busy,
  setBusy,
  onClose,
  onDone,
}: Omit<DialogProps, "sale"> & {
  sale: SaleRef;
  items: SaleItem[];
  busy: boolean;
  setBusy: (busy: boolean) => void;
}) {
  const auth = useAuth();
  const [reason, setReason] = useState("");
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [restock, setRestock] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(() => crypto.randomUUID());

  const returnable = items.filter((item) => item.quantity - item.returned > 0);

  async function submit() {
    if (busy) return;
    setError(null);
    const lines = returnable
      .map((item) => ({ itemId: item.id, quantity: Number(quantities[item.id] ?? 0) }))
      .filter((item) => item.quantity > 0);
    const parsed = returnSchema.safeParse({
      saleId: sale.id,
      items: lines,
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
    toast.success("Devolução registrada.");
    setAttempt(crypto.randomUUID());
    onClose();
    await onDone();
  }

  return (
    <>
      <div className="space-y-3">
        {returnable.map((item) => (
          <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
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
            Recebi os artigos e podem voltar ao estoque
          </label>
        ) : null}
        <FormError message={error} />
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
          <X aria-hidden="true" />
          Cancelar
        </Button>
        <Button type="button" disabled={busy} onClick={() => void submit()}>
          <Undo2 aria-hidden="true" />
          {busy ? "Registrando…" : "Registrar devolução"}
        </Button>
      </DialogFooter>
    </>
  );
}

/**
 * Return of some of the articles of a sale. The lines come from `items` (the sale page already has
 * them) or, when only the id is known (a list row), from the server once the dialog opens.
 */
export function SaleReturnDialog({
  sale,
  items,
  onClose,
  onDone,
}: DialogProps & { items?: SaleItem[] | undefined }) {
  const [busy, setBusy] = useState(false);
  const detail = useQuery({
    queryKey: ["sale-lines", sale?.id],
    queryFn: () => getSale({ data: { id: sale?.id ?? "" } }),
    enabled: sale !== null && !items,
    // The quantities already returned change with every return: always read them again.
    gcTime: 0,
  });
  const lines = items ?? (detail.data?.ok ? detail.data.sale.items : undefined);

  return (
    <Dialog open={sale !== null} onOpenChange={(next) => !next && !busy && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Undo2 className="size-5 text-muted-foreground" aria-hidden="true" />
            Devolução em {sale?.number}
          </DialogTitle>
          <DialogDescription>
            A devolução reduz o valor devido. Só volta ao estoque o que for recebido fisicamente e
            puder ser vendido de novo.
          </DialogDescription>
        </DialogHeader>
        {sale && lines ? (
          <ReturnForm
            key={sale.id}
            sale={sale}
            items={lines}
            busy={busy}
            setBusy={setBusy}
            onClose={onClose}
            onDone={onDone}
          />
        ) : detail.data && !detail.data.ok ? (
          <p className="text-sm text-destructive">{detail.data.message}</p>
        ) : (
          <ListSkeleton rows={2} height="h-10" />
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Void form of an open dialog (mounted only while it is open). */
function VoidForm({
  sale,
  busy,
  setBusy,
  onClose,
  onDone,
}: Omit<DialogProps, "sale"> & {
  sale: SaleRef;
  busy: boolean;
  setBusy: (busy: boolean) => void;
}) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (busy) return;
    setError(null);
    const parsed = voidSaleSchema.safeParse({ id: sale.id, reason });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Informe o motivo.");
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
    onClose();
    await onDone();
  }

  return (
    <>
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
        <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
          <ArrowLeft aria-hidden="true" />
          Voltar
        </Button>
        <Button type="button" variant="destructive" disabled={busy} onClick={() => void submit()}>
          <Ban aria-hidden="true" />
          {busy ? "Anulando…" : "Anular venda"}
        </Button>
      </DialogFooter>
    </>
  );
}

/** Voiding a sale, with the reason it asks for. */
export function SaleVoidDialog({ sale, onClose, onDone }: DialogProps) {
  const [busy, setBusy] = useState(false);

  return (
    <Dialog open={sale !== null} onOpenChange={(next) => !next && !busy && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Ban className="size-5 text-muted-foreground" aria-hidden="true" />
            Anular {sale?.number}
          </DialogTitle>
          <DialogDescription>
            O registro fica preservado. O dinheiro já recebido continua registrado e passa a «por
            devolver». O estoque não é reposto: se os artigos voltarem, registre uma devolução.
          </DialogDescription>
        </DialogHeader>
        {sale ? (
          <VoidForm
            key={sale.id}
            sale={sale}
            busy={busy}
            setBusy={setBusy}
            onClose={onClose}
            onDone={onDone}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
