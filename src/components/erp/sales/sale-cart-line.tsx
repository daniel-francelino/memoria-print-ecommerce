import { Minus, Plus, X } from "lucide-react";

import { ZoomableThumb } from "@/components/shared/media/zoomable-thumb";
import { Button } from "@/components/shared/ui/button";
import { Input } from "@/components/shared/ui/input";
import { useVariantThumbs } from "@/hooks/erp/catalog/use-thumbs";
import type { CartLine } from "@/lib/erp/sales/cart";

/**
 * A line of the cart: the picture on the left (opens large), then the name, a quantity stepper, the
 * price (editable by who may). A small × in the top right corner takes the line out.
 */
export function SaleCartLine({
  line,
  canPrice,
  onQuantity,
  onPrice,
}: {
  line: CartLine;
  canPrice: boolean;
  onQuantity: (quantity: number) => void;
  onPrice: (price: string) => void;
}) {
  const thumb = useVariantThumbs([line.id])[line.id];
  const title = `${line.productName} · ${line.label}`;

  return (
    <li className="relative flex items-start gap-3 rounded-xl border border-border bg-background p-3">
      <button
        type="button"
        aria-label={`Remover ${title}`}
        title="Remover"
        onClick={() => onQuantity(0)}
        className="absolute right-1.5 top-1.5 flex size-6 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <X className="size-4" aria-hidden="true" />
      </button>
      <ZoomableThumb url={thumb} title={title} className="size-16 rounded-lg" />
      <div className="min-w-0 flex-1 space-y-2">
        <p className="pr-5 text-sm font-medium text-foreground">{title}</p>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="icon"
            variant="outline"
            aria-label="Menos uma unidade"
            onClick={() => onQuantity(line.quantity - 1)}
          >
            <Minus aria-hidden="true" />
          </Button>
          <span className="w-8 text-center text-base" aria-live="polite">
            {line.quantity}
          </span>
          <Button
            type="button"
            size="icon"
            variant="outline"
            aria-label="Mais uma unidade"
            onClick={() => onQuantity(line.quantity + 1)}
          >
            <Plus aria-hidden="true" />
          </Button>
          <Input
            aria-label={`Preço de ${line.label}`}
            className="w-24"
            inputMode="numeric"
            disabled={!canPrice}
            value={line.price}
            onChange={(event) => onPrice(event.target.value)}
          />
        </div>
        {line.available !== null && line.quantity > line.available ? (
          <p className="text-xs text-destructive">
            Só há {line.available} disponíveis: o servidor vai recusar esta venda.
          </p>
        ) : null}
      </div>
    </li>
  );
}
