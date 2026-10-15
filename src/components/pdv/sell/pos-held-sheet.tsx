import { Trash2 } from "lucide-react";

import { Button } from "@/components/shared/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/shared/ui/sheet";

import type { Draft } from "./pos-sell-draft";

/** The sales put on hold on this device, to take back or discard. */
export function PosHeldSheet({
  open,
  onOpenChange,
  held,
  onResume,
  onDiscard,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  held: Draft[];
  onResume: (index: number) => void;
  onDiscard: (index: number) => void;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        className="max-h-[80dvh] overflow-y-auto rounded-t-2xl pb-[max(1.5rem,env(safe-area-inset-bottom))]"
      >
        <SheetHeader>
          <SheetTitle className="heading-card">Vendas em espera</SheetTitle>
          <SheetDescription>
            Ficam neste dispositivo e não reservam estoque: a disponibilidade volta a ser validada
            ao concluir.
          </SheetDescription>
        </SheetHeader>
        <ul className="mt-3 space-y-2">
          {held.map((item, index) => (
            <li
              key={item.attempt}
              className="flex items-center gap-3 rounded-xl border border-border p-3"
            >
              <div className="min-w-0 flex-1 text-sm">
                <p className="font-medium text-foreground">
                  {item.cart.reduce((sum, line) => sum + line.quantity, 0)} artigo(s)
                  {item.customer ? ` · ${item.customer.name}` : ""}
                </p>
                <p className="truncate text-muted-foreground">
                  {item.cart.map((line) => line.productName).join(", ")}
                </p>
              </div>
              <Button type="button" onClick={() => onResume(index)}>
                Retomar
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Descartar venda em espera"
                onClick={() => onDiscard(index)}
              >
                <Trash2 aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      </SheetContent>
    </Sheet>
  );
}
