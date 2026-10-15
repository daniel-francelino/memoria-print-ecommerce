import { ArrowLeft, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { TextField } from "@/components/shared/admin/form-fields";
import { Button } from "@/components/shared/ui/button";
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/shared/ui/dialog";
import { removeOrderAttachment } from "@/lib/erp/orders/attachments.functions";
import { type OrderAttachment } from "@/lib/erp/orders/attachments-types";

export function RemoveForm({
  attachment,
  needsReason,
  onClose,
  onRemoved,
}: {
  attachment: OrderAttachment;
  needsReason: boolean;
  onClose: () => void;
  onRemoved: () => Promise<unknown>;
}) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    if (busy) return;
    if (needsReason && !reason.trim()) {
      setError("Indique o motivo.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await removeOrderAttachment({
        data: { id: attachment.id, ...(reason.trim() ? { reason } : {}) },
      });
      if (!result.ok) {
        setError(result.message);
        return;
      }
      toast.success("Referência removida.");
      await onRemoved();
      onClose();
    } catch {
      setError("Não foi possível remover. Tente de novo.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <Trash2 className="size-5 text-muted-foreground" aria-hidden="true" />
          Remover referência
        </DialogTitle>
        <DialogDescription>
          «{attachment.title}» deixa de aparecer na encomenda.
          {needsReason ? " Como a encomenda já foi confirmada, o motivo fica no histórico." : ""}
        </DialogDescription>
      </DialogHeader>
      <form
        id="reference-remove-form"
        onSubmit={(event) => {
          event.preventDefault();
          void remove();
        }}
      >
        {needsReason ? (
          <TextField
            id="reference-reason"
            label="Motivo"
            required
            maxLength={300}
            value={reason}
            disabled={busy}
            error={error ?? undefined}
            onValueChange={setReason}
          />
        ) : error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
      </form>
      <DialogFooter>
        <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
          <ArrowLeft aria-hidden="true" />
          Voltar
        </Button>
        <Button type="submit" form="reference-remove-form" variant="destructive" loading={busy} loadingLabel="Removendo…">
          <Trash2 aria-hidden="true" />
          Remover
        </Button>
      </DialogFooter>
    </>
  );
}
