import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/shared/admin/confirm-dialog";
import { ListSkeleton } from "@/components/shared/admin/skeletons";
import { ReasonDialog } from "@/components/shared/admin/reason-dialog";
import { ReceiveDialog } from "@/components/erp/purchases/receive-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/shared/ui/dialog";
import { useServerAction } from "@/hooks/shared/use-server-action";
import {
  cancelPurchase,
  getPurchase,
  orderPurchase,
} from "@/lib/erp/purchases/purchases.functions";

/** The purchase a dialog works on: what the list already knows is enough to open it. */
export type PurchaseRef = {
  id: string;
  number: string;
  supplierName: string;
  expectedOn: string | null;
};

type DialogProps = {
  /** The purchase to act on; `null` keeps the dialog closed. */
  purchase: PurchaseRef | null;
  onClose: () => void;
  /** Runs after the server accepted the change (refresh the list). */
  onDone: () => void | Promise<void>;
};

/** Asks before marking a draft as ordered: from then on it is not edited, only received. */
export function PurchaseOrderDialog({ purchase, onClose, onDone }: DialogProps) {
  const action = useServerAction();

  return (
    <ConfirmDialog
      open={purchase !== null}
      onOpenChange={(open) => !open && onClose()}
      title="Marcar como pedida?"
      description={
        <p>
          Fica registrado que {purchase?.number} foi pedida a {purchase?.supplierName}. Não se edita
          mais; depois só se registra o que chega.
        </p>
      }
      confirmLabel="Marcar como pedida"
      busy={action.busy}
      onConfirm={() =>
        purchase
          ? action.run(
              () => orderPurchase({ data: { id: purchase.id, expectedOn: purchase.expectedOn } }),
              { success: "Compra pedida.", after: onDone },
            )
          : false
      }
    />
  );
}

/** Cancelling a purchase asks for the reason; what already arrived stays in the stock. */
export function PurchaseCancelDialog({ purchase, onClose, onDone }: DialogProps) {
  return (
    <ReasonDialog
      open={purchase !== null}
      onOpenChange={(open) => !open && onClose()}
      title="Cancelar compra?"
      description={
        <p>
          A compra {purchase?.number} fica cancelada e deixa de contar como material a chegar. O que
          já chegou continua no estoque.
        </p>
      }
      confirmLabel="Cancelar compra"
      onSubmit={async (reason) => {
        if (!purchase) return "Compra não encontrada.";
        const result = await cancelPurchase({ data: { id: purchase.id, reason } });
        if (!result.ok) return result.message;
        toast.success("Compra cancelada.");
        await onDone();
        return null;
      }}
    />
  );
}

/** Records what arrived. The lines of the purchase are read when the dialog opens. */
export function PurchaseReceiveDialog({ purchase, onClose, onDone }: DialogProps) {
  const detail = useQuery({
    queryKey: ["purchase-lines", purchase?.id],
    queryFn: () => getPurchase({ data: { id: purchase?.id ?? "" } }),
    enabled: purchase !== null,
    // The quantities still to arrive change with every receipt: always read them again.
    gcTime: 0,
  });

  if (purchase === null) return null;
  if (detail.data?.ok) {
    return (
      <ReceiveDialog
        purchase={detail.data.purchase}
        open
        onOpenChange={(open) => {
          if (open) return;
          onClose();
          void onDone();
        }}
      />
    );
  }
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Registrar o que chegou</DialogTitle>
          <DialogDescription>{purchase.number}</DialogDescription>
        </DialogHeader>
        {detail.data && !detail.data.ok ? (
          <p className="text-sm text-destructive">{detail.data.message}</p>
        ) : (
          <ListSkeleton rows={2} height="h-14" />
        )}
      </DialogContent>
    </Dialog>
  );
}
