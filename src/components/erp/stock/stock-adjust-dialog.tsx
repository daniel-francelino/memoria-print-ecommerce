import { MovementForm } from "@/components/erp/stock/movement-form";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/shared/ui/dialog";
import { formatQuantity, type StockItem } from "@/lib/erp/stock/types";

/** Quick stock adjustment from the list: the movement form in a dialog, for one item. */
export function StockAdjustDialog({
  item,
  onClose,
}: {
  item: StockItem | null;
  onClose: () => void;
}) {
  return (
    <Dialog open={item !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Ajustar estoque</DialogTitle>
          <DialogDescription>
            {item
              ? `${item.name} · físico ${formatQuantity(item.physical, item.unit)}, disponível ${formatQuantity(item.available, item.unit)}.`
              : ""}
          </DialogDescription>
        </DialogHeader>
        {item ? <MovementForm key={item.id} item={item} embedded onSaved={onClose} /> : null}
      </DialogContent>
    </Dialog>
  );
}
