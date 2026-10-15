import { ConfirmDialog } from "@/components/shared/admin/confirm-dialog";
import { useServerAction } from "@/hooks/shared/use-server-action";
import { cancelOrder, confirmOrder } from "@/lib/erp/orders/orders.functions";
import { ReasonDialog } from "@/components/shared/admin/reason-dialog";

export type OrderRef = {
  id: string;
  number: string;
  version?: number;
};

type DialogProps = {
  order: OrderRef | null;
  onClose: () => void;
  onDone: () => void | Promise<void>;
};

export function OrderConfirmDialog({ order, onClose, onDone }: DialogProps) {
  const action = useServerAction();

  return (
    <ConfirmDialog
      open={order !== null}
      onOpenChange={(open) => !open && onClose()}
      title={`Confirmar ${order?.number ?? ""}?`}
      description={
        <p>
          Os artigos de estoque ficam reservados e a produção por encomenda arranca. Se faltar
          alguma coisa, nada é reservado.
        </p>
      }
      confirmLabel="Confirmar"
      busy={action.busy}
      onConfirm={() =>
        order
          ? action.run(() => confirmOrder({ data: { id: order.id } }), {
              success: "Encomenda confirmada.",
              after: onDone,
            })
          : false
      }
    />
  );
}

export function OrderCancelDialog({ order, onClose, onDone }: DialogProps) {
  const action = useServerAction();

  return (
    <ReasonDialog
      open={order !== null}
      onOpenChange={(open) => !open && onClose()}
      title={`Cancelar ${order?.number ?? ""}`}
      description="As reservas de estoque são libertadas. O que já foi entregue mantém-se registrado."
      confirmLabel="Cancelar encomenda"

      minLength={1}
      onSubmit={async (reason) => {
        if (!order) return false;
        const ok = await action.run(
          () =>
            cancelOrder({
              data: {
                id: order.id,
                reason,
                ...(order.version !== undefined ? { version: order.version } : {}),
              },
            }),
          { success: "Encomenda cancelada.", after: onDone },
        );
        return ok ? null : false;
      }}
    />
  );
}
