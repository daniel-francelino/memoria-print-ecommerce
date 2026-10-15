import { useRouter } from "@tanstack/react-router";
import { Check, CircleOff, ShoppingCart, Trash2 } from "lucide-react";

import { RecordActions } from "@/components/shared/admin/record-actions";
import { stockDeleteBlock } from "@/components/erp/stock/stock-columns";
import { useServerAction } from "@/hooks/shared/use-server-action";
import { can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { setBuyFlag } from "@/lib/erp/purchases/purchases.functions";
import { deleteStockItem, setStockItemStatus } from "@/lib/erp/stock/stock.functions";
import { StockKind, StockStatus, type StockItem } from "@/lib/erp/stock/types";

/** Header buttons of a stock item: inactivate or reactivate it, and delete it. */
export function StockItemActions({
  item,
  hasMovements,
}: {
  item: StockItem;
  hasMovements: boolean;
}) {
  const auth = useAuth();
  const router = useRouter();
  const action = useServerAction();
  const canManage = can(auth, "stock.manage_items");
  const inactive = item.status === StockStatus.Inactive;
  const canFlag =
    (can(auth, "supply.manage") || can(auth, "stock.adjust")) &&
    item.kind !== StockKind.FinishedProduct &&
    !inactive;
  const flagged = item.buyFlaggedAt !== null;

  return (
    <RecordActions
      busy={action.busy}
      actions={[
        {
          label: flagged ? "Não preciso mais comprar" : "Preciso de comprar",
          icon: ShoppingCart,
          show: canFlag,
          run: () =>
            action.run(() => setBuyFlag({ data: { itemId: item.id, flag: !flagged } }), {
              success: flagged ? "Marca removida." : "Marcado para comprar.",
              after: () => router.invalidate(),
            }),
        },
        {
          label: "Reativar item",
          icon: Check,
          show: inactive && canManage,
          run: () =>
            action.run(
              () => setStockItemStatus({ data: { id: item.id, status: StockStatus.Active } }),
              {
                success: "Item reativado.",
                after: () => router.invalidate(),
              },
            ),
        },
        {
          label: "Inativar item",
          icon: CircleOff,
          show: !inactive && canManage,
          blockedReason:
            item.physical !== 0 || item.reserved !== 0
              ? "Só se inativa um item sem estoque físico nem reservas."
              : undefined,
          confirm: {
            title: "Inativar item?",
            description: (
              <p>
                «{item.name}» deixa de aceitar movimentos e o aviso de estoque baixo é encerrado.
              </p>
            ),
            confirmLabel: "Inativar",
            destructive: true,
          },
          run: () =>
            action.run(
              () => setStockItemStatus({ data: { id: item.id, status: StockStatus.Inactive } }),
              {
                success: "Item inativado.",
                after: () => router.invalidate(),
              },
            ),
        },
        {
          label: "Excluir item",
          icon: Trash2,
          show: canManage && item.kind !== StockKind.FinishedProduct,
          blockedReason: hasMovements
            ? "Este item já teve movimentos ou reservas. Inative-o em vez de o excluir."
            : (stockDeleteBlock(item) ?? undefined),
          confirm: {
            title: "Excluir item?",
            description: <p>«{item.name}» será excluído de forma definitiva.</p>,
            confirmLabel: "Excluir item",
            destructive: true,
          },
          run: () =>
            action.run(() => deleteStockItem({ data: { id: item.id } }), {
              success: `Item «${item.name}» excluído.`,
              after: () => router.navigate({ to: "/admin/stock/materials" }),
            }),
        },
      ]}
    />
  );
}
