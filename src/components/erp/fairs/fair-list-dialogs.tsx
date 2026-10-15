import { ArrowLeft, Ban } from "lucide-react";
import { useState } from "react";

import { ConfirmDialog } from "@/components/shared/admin/confirm-dialog";
import { TextAreaField } from "@/components/shared/admin/form-fields";
import { Button } from "@/components/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/shared/ui/dialog";
import { useServerAction } from "@/hooks/shared/use-server-action";
import { setFairStatus } from "@/lib/erp/fairs/fairs.functions";
import { FairStatus } from "@/lib/erp/fairs/types";

/** The fair a dialog works on: only its id and its title are needed to open it. */
export type FairRef = { id: string; title: string };

type DialogProps = {
  /** The fair to act on; `null` keeps the dialog closed. */
  fair: FairRef | null;
  onClose: () => void;
  /** Runs after the server accepted the change (refresh the list). */
  onDone: () => void | Promise<void>;
};

/** Asks before confirming the participation: it opens the stock planning and the sales mode. */
export function FairConfirmDialog({ fair, onClose, onDone }: DialogProps) {
  const action = useServerAction();

  return (
    <ConfirmDialog
      open={fair !== null}
      onOpenChange={(open) => !open && onClose()}
      title={`Confirmar ${fair?.title ?? ""}?`}
      description={
        <p>
          A participação passa a confirmada. Para confirmar são precisos início, fim, local e
          responsável; se faltar algum, a feira continua como está.
        </p>
      }
      confirmLabel="Confirmar"
      busy={action.busy}
      onConfirm={() =>
        fair
          ? action.run(
              () => setFairStatus({ data: { id: fair.id, status: FairStatus.Confirmed } }),
              { success: "Participação confirmada.", after: onDone },
            )
          : false
      }
    />
  );
}

/** Cancelling a participation asks for the reason, which stays in the history of the edition. */
export function FairCancelDialog({ fair, onClose, onDone }: DialogProps) {
  const action = useServerAction();
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  function close() {
    setReason("");
    setError(null);
    onClose();
  }

  async function submit() {
    if (!fair) return;
    if (!reason.trim()) {
      setError("Indique o motivo.");
      return;
    }
    const ok = await action.run(
      () =>
        setFairStatus({
          data: { id: fair.id, status: FairStatus.Cancelled, reason: reason.trim() },
        }),
      { success: "Participação cancelada.", after: onDone },
    );
    if (ok) close();
  }

  return (
    <Dialog open={fair !== null} onOpenChange={(next) => !next && !action.busy && close()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Ban className="size-5 text-muted-foreground" aria-hidden="true" />
            Cancelar {fair?.title}
          </DialogTitle>
          <DialogDescription>
            As reservas de estoque não usadas são libertadas. Vendas e despesas já registradas não
            se alteram: uma taxa paga continua registrada e não se presume reembolso.
          </DialogDescription>
        </DialogHeader>
        <TextAreaField
          id="fair-list-cancel-reason"
          label="Motivo"
          rows={3}
          maxLength={300}
          value={reason}
          error={error ?? undefined}
          disabled={action.busy}
          onValueChange={setReason}
        />
        <DialogFooter>
          <Button type="button" variant="outline" disabled={action.busy} onClick={close}>
            <ArrowLeft aria-hidden="true" />
            Voltar
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={action.busy}
            onClick={() => void submit()}
          >
            <Ban aria-hidden="true" />
            {action.busy ? "Cancelando…" : "Cancelar participação"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
