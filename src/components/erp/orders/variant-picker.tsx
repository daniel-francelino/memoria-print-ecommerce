import { PackagePlus, X } from "lucide-react";
import { useEffect, useState } from "react";

import { SaleCatalog } from "@/components/erp/sales/sale-catalog";
import { Button } from "@/components/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/shared/ui/dialog";
import { orderCatalogSource } from "@/lib/erp/sales/catalog-sources";
import type { VariantChoice } from "@/lib/erp/orders/types";
import { Supply } from "@/lib/erp/catalog/types";

/**
 * Searches every active variation and adds one to the order. It is the catalog of the sales screen
 * (picture, filters, sort, infinite scroll), over what an order can hold: stocked or made to order.
 */
export function VariantPicker({
  open,
  onOpenChange,
  onPick,
  inOrder = {},
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPick: (choice: VariantChoice) => void;
  /** Quantity of each variation already on the order. */
  inOrder?: Record<string, number>;
}) {
  const [search, setSearch] = useState("");

  useEffect(() => {
    if (open) setSearch("");
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90vh] max-w-3xl flex-col gap-4">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <PackagePlus className="size-5 text-muted-foreground" aria-hidden="true" />
            Adicionar artigo
          </DialogTitle>
          <DialogDescription>
            Pesquise por produto ou SKU, ou filtre pelas opções.
          </DialogDescription>
        </DialogHeader>
        <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1">
          {open ? (
            <SaleCatalog
              source={orderCatalogSource}
              search={search}
              onSearchChange={setSearch}
              inCart={inOrder}
              inCartLabel="na encomenda"
              allowOutOfStock
              className="border-0 bg-transparent p-0"
              onAdd={(variant) => {
                onPick({
                  id: variant.id,
                  sku: variant.sku,
                  productName: variant.productName,
                  label: variant.label,
                  priceCents: variant.priceCents,
                  supply: variant.supply ?? Supply.Stock,
                  offer: variant.offer ?? "authorial",
                  available: variant.available,
                });
                onOpenChange(false);
              }}
            />
          ) : null}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            <X aria-hidden="true" />
            Fechar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
