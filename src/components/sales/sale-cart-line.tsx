import { Minus, Plus, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { CartLine } from "@/lib/sales/cart";

/** A line of the cart: quantity stepper, price (editable by who may) and a way to take it out. */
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
  return (
    <li className="space-y-2 rounded-xl border border-border bg-background p-3">
      <p className="text-sm font-medium text-foreground">
        {line.productName} · {line.label}
      </p>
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
        <Button type="button" size="sm" variant="ghost" onClick={() => onQuantity(0)}>
          <Trash2 aria-hidden="true" />
          Retirar
        </Button>
      </div>
      {line.quantity > line.available ? (
        <p className="text-xs text-destructive">
          Só há {line.available} disponíveis: o servidor vai recusar esta venda.
        </p>
      ) : null}
    </li>
  );
}
